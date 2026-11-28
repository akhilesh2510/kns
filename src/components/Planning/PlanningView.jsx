import React, { useState, useEffect, useMemo } from 'react';
import { useInventory } from '../../context/InventoryContext';
import { useOrders } from '../../context/OrderContext';
import { useDb } from '../../context/DbContext';
import { useDialog } from '../../context/DialogContext';
import { formatCurrency, formatDate, cleanDim, getOrderLineItemSKU, isMasterCoil, isScrap } from '../../utils/formatters';
import { useAuth } from '../../context/AuthContext';
import { 
  Scissors, 
  Layers, 
  AlertCircle, 
  Play, 
  CheckCircle2, 
  Sparkles,
  TrendingUp,
  Clock,
  Plus,
  Trash2,
  QrCode,
  Box,
  Lock,
  Activity,
  ShoppingBag,
  FileText,
  Printer,
  Eye,
  AlertTriangle,
  X
} from 'lucide-react';
import { PrintProductionPlanModal } from './PrintProductionPlanModal';

// Steel density = 7.85 g/cm³ (7850 kg/m³)
// Calculates 1 Sheet weight in Metric Tons (MT)
const calculateSingleSheetWeightMT = (tStr, wStr, lStr) => {
  const t = parseFloat(tStr) || 0; // mm
  const w = parseFloat(wStr) || 0; // mm
  const l = parseFloat(lStr) || 0; // mm
  if (t <= 0 || w <= 0 || l <= 0) return 0;
  return (t * w * l * 7.85) / 1000000000;
};

export const PlanningView = () => {
  const { products, addProduct, adjustStock, deductStockForProduction, addScrapStock, addProductionStock, restoreCoilStock, addProductionLog, recordProcessedCoil } = useInventory();
  const { orders, updateOrderStatus, updateOrder } = useOrders();
  const { showToast, submitApprovalRequest } = useDb();
  const { currentUser, isAdmin, isWorker, isManager } = useAuth();
  const { confirm, prompt } = useDialog();

  // Print Production Plan Modal State (Requirement 2)
  const [isPrintModalOpen, setIsPrintModalOpen] = useState(false);

  // Filter Master Coils with POSITIVE stock from inventory for cutting & slitting (excluding Scrap items)
  const masterCoils = products
    .filter(p => (p.category === 'Coils' || isMasterCoil(p)) && !isScrap(p) && (parseFloat(p.quantity) || 0) > 0)
    .map(p => ({
      ...p,
      coilNo: p.coilNo || p.sku || p.id
    }));

  // Master coils currently available in positive stock (empty if no inventory inwarded yet)
  const availableKCoils = masterCoils;

  // Specific Production Command Directive State
  const [productionCommandInput, setProductionCommandInput] = useState('CMD-PLN-2026-003');

  const [processingType, setProcessingType] = useState('Cutting'); // 'Cutting' (CTL) or 'Slitting'
  const [ctlMachine, setCtlMachine] = useState('Machine 1'); // 'Machine 1', 'Machine 3', 'Machine 4'
  const [lineViewTab, setLineViewTab] = useState('Cutting'); // Dedicated view tab for ranking Cutting vs Slitting
  const [selectedCoilId, setSelectedCoilId] = useState(availableKCoils[0]?.id || '');
  const [typedCoilNo, setTypedCoilNo] = useState(availableKCoils[0]?.coilNo || '');
  const [masterCoilWeightInput, setMasterCoilWeightInput] = useState(availableKCoils[0]?.quantity || 0);
  
  // Coil Weight Option & "Same as Master Coil" Checkbox State
  const [isSameAsMasterCoil, setIsSameAsMasterCoil] = useState(true);
  const [customCoilWeightInput, setCustomCoilWeightInput] = useState((availableKCoils[0]?.quantity || 0).toString());
  
  // Track job ID currently confirming execution start (inline Yes/No confirmation)
  const [confirmingStartJobId, setConfirmingStartJobId] = useState(null);
  
  // Direct Production Order Transfer Banner State
  const [directOrderBanner, setDirectOrderBanner] = useState(null);

  // Dealer Order Selection State for Processing
  const [selectedOrderId, setSelectedOrderId] = useState('');
  const [selectedOrderItemIndex, setSelectedOrderItemIndex] = useState('all');

  // Active / Processable Orders
  const processableOrders = useMemo(() => {
    return (orders || []).filter(o => o.status !== 'Completed' && o.status !== 'Cancelled');
  }, [orders]);

  const currentLinkedOrder = useMemo(() => {
    return processableOrders.find(o => o.id === selectedOrderId) || 
      (orders || []).find(o => o.id === selectedOrderId) || 
      (directOrderBanner?.orderId === selectedOrderId ? directOrderBanner : null);
  }, [processableOrders, orders, selectedOrderId, directOrderBanner]);

  const currentLinkedOrderItem = useMemo(() => {
    if (!currentLinkedOrder) return null;
    const items = directOrderBanner?.items || currentLinkedOrder.items || [];
    if (selectedOrderItemIndex === 'all') {
      return items[0] || null;
    }
    return items[selectedOrderItemIndex] || items[0] || null;
  }, [currentLinkedOrder, selectedOrderItemIndex, directOrderBanner]);

  // Multi-Size Cutting Rows for a single master coil!
  const [cutSizeRows, setCutSizeRows] = useState([
    {
      id: 'size-1',
      cutLength: '2500', // mm
      numPieces: '100',
      weight: '7.359',   // MT
      isFromOrder: false
    }
  ]);

  // Multi-Pattern Slitting Rows for a single master coil!
  const [slitSizeRows, setSlitSizeRows] = useState([
    {
      id: 'slit-1',
      numSlits: '6',
      slitWidth: '150',      // mm
      weightPerSlit: '',      // will be computed from formula
      totalWeight: '',        // will be computed
      numParts: '1',
      isFromOrder: false
    }
  ]);

  // Selected Master Coil Object & Spec Parsing (must have positive stock)
  const selectedCoil = products.find(p => p.id === selectedCoilId && (parseFloat(p.quantity) || 0) > 0) || availableKCoils[0] || {};
  
  const sizeParts = (selectedCoil.size || '3.0mm x 1250mm').split('x');
  const coilThickness = (sizeParts[0] || '3.0mm').replace(/[^\d.]/g, '').trim() || '3.0';
  const coilWidth = (sizeParts[1] || '1250mm').replace(/[^\d.]/g, '').trim() || '1250';
  const coilGrade = selectedCoil.grade || 'IS 2062 E250BR';
  const coilNoDisplay = typedCoilNo.trim() ? (typedCoilNo.toUpperCase().startsWith('K') ? typedCoilNo : `K-${typedCoilNo}`) : (selectedCoil.coilNo || 'None');

  // Auto-switch to next available positive-stock coil if current selection is depleted/removed
  useEffect(() => {
    if (selectedCoilId) {
      const activeItem = products.find(p => p.id === selectedCoilId);
      if (!activeItem || (parseFloat(activeItem.quantity) || 0) <= 0) {
        if (availableKCoils.length > 0) {
          const next = availableKCoils[0];
          setSelectedCoilId(next.id);
          setTypedCoilNo(next.coilNo || '');
          setMasterCoilWeightInput(next.quantity || 25);
          setCustomCoilWeightInput((next.quantity || 25).toString());
        }
      }
    }
  }, [products, selectedCoilId, availableKCoils]);

  // Sync Master Coil Weight when selection changes
  useEffect(() => {
    if (selectedCoil && (parseFloat(selectedCoil.quantity) || 0) > 0) {
      setMasterCoilWeightInput(selectedCoil.quantity);
      if (isSameAsMasterCoil) {
        setCustomCoilWeightInput(selectedCoil.quantity.toString());
      }
    }
  }, [selectedCoilId, isSameAsMasterCoil, selectedCoil]);

  // Helper: Apply order line item specifications to production form while ensuring ALL sizes are added
  const applyOrderSpecifications = (order, itemIdx = 'all', directPayload = null) => {
    if (!order) return;
    const itemsList = (directPayload && directPayload.items && directPayload.items.length > 0)
      ? directPayload.items
      : (order.items || []);
    if (itemsList.length === 0) return;

    const isAll = itemIdx === 'all' || typeof itemIdx !== 'number';
    const primaryItem = (!isAll && itemsList[itemIdx]) ? itemsList[itemIdx] : itemsList[0];

    // Detect processing type across items
    const sheetItems = itemsList.filter(it => it.orderType === 'Sheets' || (it.name || '').toLowerCase().includes('sheet'));
    const slitItems = itemsList.filter(it => it.orderType === 'Slit Coils' || (it.name || '').toLowerCase().includes('slit'));

    let targetProcessingType = 'Cutting';
    if (!isAll && itemsList[itemIdx]) {
      targetProcessingType = (itemsList[itemIdx].orderType === 'Sheets' || (itemsList[itemIdx].name || '').toLowerCase().includes('sheet')) ? 'Cutting' : 'Slitting';
    } else if (slitItems.length > 0 && sheetItems.length === 0) {
      targetProcessingType = 'Slitting';
    } else {
      targetProcessingType = 'Cutting';
    }

    setProcessingType(targetProcessingType);
    setLineViewTab(targetProcessingType);

    const reqThk = parseFloat(cleanDim(primaryItem.thickness)) || 0;
    const reqWidth = parseFloat(cleanDim(primaryItem.width)) || 0;

    // Automatic Coil Selection by matching thickness AND width for Sheets:
    let matchedCoil = null;

    if (reqThk > 0 && reqWidth > 0) {
      // 1. Exact match on BOTH thickness AND width in available master coils
      matchedCoil = availableKCoils.find(c => {
        const cParts = (c.size || '').split('x');
        const cThk = parseFloat(cleanDim(cParts[0])) || 0;
        const cWidth = parseFloat(cleanDim(cParts[1])) || 0;
        return (parseFloat(c.quantity) || 0) > 0 && Math.abs(cThk - reqThk) < 0.05 && Math.abs(cWidth - reqWidth) < 2;
      });

      // 2. Exact match in full products list if not yet mapped in availableKCoils
      if (!matchedCoil) {
        matchedCoil = products.find(p => {
          if (!isMasterCoil(p) && p.category !== 'Coils') return false;
          const pParts = (p.size || '').split('x');
          const pThk = parseFloat(cleanDim(pParts[0])) || 0;
          const pWidth = parseFloat(cleanDim(pParts[1])) || 0;
          return (parseFloat(p.quantity) || 0) > 0 && Math.abs(pThk - reqThk) < 0.05 && Math.abs(pWidth - reqWidth) < 2;
        });
      }
    }

    // Fallback: match by item.coilId or coilNo or grade + thickness
    if (!matchedCoil) {
      matchedCoil = availableKCoils.find(c => 
        (primaryItem.coilId && c.id === primaryItem.coilId) ||
        (primaryItem.coilNo && c.coilNo?.toLowerCase() === primaryItem.coilNo.toLowerCase()) ||
        ((c.grade || '').toLowerCase() === (primaryItem.grade || '').toLowerCase() && (c.size || '').includes(primaryItem.thickness || ''))
      );
    }

    if (matchedCoil) {
      setSelectedCoilId(matchedCoil.id);
      setTypedCoilNo(matchedCoil.coilNo || matchedCoil.sku || '');
      setMasterCoilWeightInput(matchedCoil.quantity || 25);
      if (isSameAsMasterCoil) {
        setCustomCoilWeightInput((matchedCoil.quantity || 25).toString());
      }
    }

    const effThickness = (matchedCoil?.size || `${reqThk}mm`).split('x')[0]?.replace(/[^\d.]/g, '') || coilThickness || `${reqThk}` || '3.0';
    const effWidth = (matchedCoil?.size || `${reqWidth}mm`).split('x')[1]?.replace(/[^\d.]/g, '') || coilWidth || `${reqWidth}` || '1250';
    const effMasterWeight = matchedCoil?.quantity || parseFloat(masterCoilWeightInput) || 24.5;

    // Items to populate into Cutting (CTL) Size Rows
    const cutSourceItems = isAll 
      ? (sheetItems.length > 0 ? sheetItems : itemsList)
      : [itemsList[itemIdx]];

    // Items to populate into Slitting Size Rows
    const slitSourceItems = isAll
      ? (slitItems.length > 0 ? slitItems : itemsList)
      : [itemsList[itemIdx]];

    if (targetProcessingType === 'Cutting') {
      const newCutRows = cutSourceItems.map((item, idx) => {
        const cutLen = (item.length || '2500').replace(/[^\d.]/g, '') || '2500';
        const targetWeightMT = parseFloat(item.pendingQuantity || item.quantity) || 5.0;
        const itemThk = parseFloat(cleanDim(item.thickness)) || parseFloat(effThickness) || 3.0;
        const itemW = parseFloat(cleanDim(item.width)) || parseFloat(effWidth) || 1250;
        const singleSheetWt = calculateSingleSheetWeightMT(itemThk, itemW, cutLen);
        const pcsNeeded = singleSheetWt > 0 ? Math.ceil(targetWeightMT / singleSheetWt) : (parseInt(item.pieces) || 100);
        const actualWt = singleSheetWt > 0 ? parseFloat((pcsNeeded * singleSheetWt).toFixed(3)).toString() : targetWeightMT.toFixed(3);
        const itemSKU = item.sku || getOrderLineItemSKU(item);
        const itemNum = (item.originalIndex !== undefined ? item.originalIndex : idx) + 1;

        return {
          id: `order-cut-${order.id || 'dir'}-${item.originalIndex ?? idx}-${Date.now() + idx}`,
          cutLength: cutLen,
          numPieces: pcsNeeded.toString(),
          weight: actualWt,
          isFromOrder: true,
          orderItemIndex: item.originalIndex ?? idx,
          orderItemLabel: `${item.name || 'Ordered Sheets'} (Size #${itemNum}: ${cutLen}mm • Pending: ${targetWeightMT} MT • SKU: ${itemSKU})`
        };
      });

      setCutSizeRows(prevRows => [
        ...newCutRows,
        ...prevRows.filter(r => !r.isFromOrder && r.id !== 'size-1')
      ]);

      // If order also contains slit coil items and loading all sizes, populate slitSizeRows as well
      if (slitItems.length > 0 && isAll) {
        const newSlitRows = slitItems.map((item, idx) => {
          const slitW = (item.width || '150').replace(/[^\d.]/g, '') || '150';
          const targetWeightMT = parseFloat(item.pendingQuantity || item.quantity) || 5.0;
          const masterW = parseFloat(effWidth) || 1250;
          const singleWt = computeWeightPerSlit(effMasterWeight, masterW, slitW, 1);
          const numSlitsCalc = singleWt > 0 ? Math.max(1, Math.round(targetWeightMT / singleWt)) : 4;
          const patternTotalWt = (numSlitsCalc * singleWt).toFixed(3);
          const itemSKU = item.sku || getOrderLineItemSKU(item);
          const itemNum = (item.originalIndex !== undefined ? item.originalIndex : idx) + 1;

          return {
            id: `order-slit-${order.id || 'dir'}-${item.originalIndex ?? idx}-${Date.now() + idx}`,
            numSlits: numSlitsCalc.toString(),
            slitWidth: slitW,
            numParts: '1',
            pieces: numSlitsCalc * 1,
            weightPerSlit: singleWt > 0 ? singleWt.toFixed(4) : '0',
            totalWeight: patternTotalWt,
            isFromOrder: true,
            orderItemIndex: item.originalIndex ?? idx,
            orderItemLabel: `${item.name || 'Ordered Slit Strip'} (Size #${itemNum}: ${slitW}mm • Pending: ${targetWeightMT} MT • SKU: ${itemSKU})`
          };
        });

        setSlitSizeRows(prevRows => [
          ...newSlitRows,
          ...prevRows.filter(r => !r.isFromOrder && r.id !== 'slit-1')
        ]);
      }

      // Update custom coil weight input if needed
      if (!isSameAsMasterCoil) {
        const totalWeightNeeded = newCutRows.reduce((sum, r) => sum + (parseFloat(r.weight) || 0), 0);
        if (totalWeightNeeded > 0) {
          setCustomCoilWeightInput(totalWeightNeeded.toFixed(3));
        }
      }
    } else {
      // Slitting Line is primary
      const newSlitRows = slitSourceItems.map((item, idx) => {
        const slitW = (item.width || '150').replace(/[^\d.]/g, '') || '150';
        const targetWeightMT = parseFloat(item.pendingQuantity || item.quantity) || 5.0;
        const masterW = parseFloat(effWidth) || 1250;
        const singleWt = computeWeightPerSlit(effMasterWeight, masterW, slitW, 1);
        const numSlitsCalc = singleWt > 0 ? Math.max(1, Math.round(targetWeightMT / singleWt)) : 4;
        const patternTotalWt = (numSlitsCalc * singleWt).toFixed(3);
        const itemSKU = item.sku || getOrderLineItemSKU(item);
        const itemNum = (item.originalIndex !== undefined ? item.originalIndex : idx) + 1;

        return {
          id: `order-slit-${order.id || 'dir'}-${item.originalIndex ?? idx}-${Date.now() + idx}`,
          numSlits: numSlitsCalc.toString(),
          slitWidth: slitW,
          numParts: '1',
          pieces: numSlitsCalc * 1,
          weightPerSlit: singleWt > 0 ? singleWt.toFixed(4) : '0',
          totalWeight: patternTotalWt,
          isFromOrder: true,
          orderItemIndex: item.originalIndex ?? idx,
          orderItemLabel: `${item.name || 'Ordered Slit Strip'} (Size #${itemNum}: ${slitW}mm • Pending: ${targetWeightMT} MT • SKU: ${itemSKU})`
        };
      });

      setSlitSizeRows(prevRows => [
        ...newSlitRows,
        ...prevRows.filter(r => !r.isFromOrder && r.id !== 'slit-1')
      ]);

      // If order also contains sheet items and loading all sizes, populate cutSizeRows as well
      if (sheetItems.length > 0 && isAll) {
        const newCutRows = sheetItems.map((item, idx) => {
          const cutLen = (item.length || '2500').replace(/[^\d.]/g, '') || '2500';
          const targetWeightMT = parseFloat(item.pendingQuantity || item.quantity) || 5.0;
          const itemThk = parseFloat(cleanDim(item.thickness)) || parseFloat(effThickness) || 3.0;
          const itemW = parseFloat(cleanDim(item.width)) || parseFloat(effWidth) || 1250;
          const singleSheetWt = calculateSingleSheetWeightMT(itemThk, itemW, cutLen);
          const pcsNeeded = singleSheetWt > 0 ? Math.ceil(targetWeightMT / singleSheetWt) : (parseInt(item.pieces) || 100);
          const actualWt = singleSheetWt > 0 ? parseFloat((pcsNeeded * singleSheetWt).toFixed(3)).toString() : targetWeightMT.toFixed(3);
          const itemSKU = item.sku || getOrderLineItemSKU(item);
          const itemNum = (item.originalIndex !== undefined ? item.originalIndex : idx) + 1;

          return {
            id: `order-cut-${order.id || 'dir'}-${item.originalIndex ?? idx}-${Date.now() + idx}`,
            cutLength: cutLen,
            numPieces: pcsNeeded.toString(),
            weight: actualWt,
            isFromOrder: true,
            orderItemIndex: item.originalIndex ?? idx,
            orderItemLabel: `${item.name || 'Ordered Sheets'} (Size #${itemNum}: ${cutLen}mm • Pending: ${targetWeightMT} MT • SKU: ${itemSKU})`
          };
        });

        setCutSizeRows(prevRows => [
          ...newCutRows,
          ...prevRows.filter(r => !r.isFromOrder && r.id !== 'size-1')
        ]);
      }

      // Update custom coil weight input if needed
      if (!isSameAsMasterCoil) {
        const totalWeightNeeded = newSlitRows.reduce((sum, r) => sum + (parseFloat(r.totalWeight) || 0), 0);
        if (totalWeightNeeded > 0) {
          setCustomCoilWeightInput(totalWeightNeeded.toFixed(3));
        }
      }
    }
  };

  const handleSelectOrder = (orderId, directPayload = null) => {
    setSelectedOrderId(orderId);
    setSelectedOrderItemIndex('all');
    if (directPayload && directPayload.command) {
      setProductionCommandInput(directPayload.command);
    } else if (orderId) {
      setProductionCommandInput(`CMD-ORD-${orderId}`);
    }
    if (orderId) {
      const ord = processableOrders.find(o => o.id === orderId) || (orders || []).find(o => o.id === orderId) || directPayload;
      if (ord) {
        applyOrderSpecifications(ord, 'all', directPayload);
      }
    }
  };

  const handleSelectOrderItem = (itemIdx) => {
    setSelectedOrderItemIndex(itemIdx);
    if (currentLinkedOrder) {
      applyOrderSpecifications(currentLinkedOrder, itemIdx, directOrderBanner);
    }
  };

  const handleClearSelectedOrder = () => {
    setSelectedOrderId('');
    setSelectedOrderItemIndex('all');
    setDirectOrderBanner(null);
    setProductionCommandInput(`CMD-PLN-${new Date().getFullYear()}-${Math.floor(100 + Math.random() * 900)}`);
  };

  // Check for Direct Production Planning request from Order Pipeline
  useEffect(() => {
    const rawOrder = localStorage.getItem('pending_production_order');
    if (rawOrder) {
      try {
        const orderData = JSON.parse(rawOrder);
        setDirectOrderBanner(orderData);
        if (orderData.orderId) {
          handleSelectOrder(orderData.orderId, orderData);
        }
      } catch (err) {
        console.error('Error parsing pending production order:', err);
      } finally {
        localStorage.removeItem('pending_production_order');
      }
    }
  }, [availableKCoils]);

  // Dynamically recompute cut size row weights when coil thickness or width changes to prevent weight hallucinations!
  useEffect(() => {
    setCutSizeRows(prev => prev.map(row => {
      const singleWtMT = calculateSingleSheetWeightMT(coilThickness, coilWidth, row.cutLength);
      const pcs = parseInt(row.numPieces) || 0;
      if (singleWtMT > 0 && pcs > 0) {
        return { ...row, weight: parseFloat((pcs * singleWtMT).toFixed(3)).toString() };
      }
      return row;
    }));
  }, [coilThickness, coilWidth]);

  // Helper: compute slit coil weight using formula:
  // slit coil weight = ((Master coil processed weight / master coil width) * slit coil width) / number of parts
  const computeWeightPerSlit = (masterWt, masterW, slitW, numParts = 1) => {
    const mWt = parseFloat(masterWt) || 0;
    const mW = parseFloat(masterW) || 1;
    const sW = parseFloat(slitW) || 0;
    const parts = Math.max(1, parseInt(numParts) || 1);
    if (mW <= 0 || parts <= 0) return 0;
    return ((mWt / mW) * sW) / parts;
  };

  // Master Coil Weight Change Handler: Recalculates ALL slit rows!
  const handleMasterCoilWeightInputChange = (val) => {
    setMasterCoilWeightInput(val);
    const coilWt = parseFloat(val) || 0;
    const masterW = parseFloat(coilWidth) || 1;

    if (coilWt > 0) {
      setSlitSizeRows(prev => prev.map(row => {
        const slits = parseInt(row.numSlits) || 1;
        const parts = Math.max(1, parseInt(row.numParts) || 1);
        const slitW = parseFloat(row.slitWidth) || 0;
        const singleWt = computeWeightPerSlit(coilWt, masterW, slitW, parts);
        const pieces = slits * parts;
        const totalWt = singleWt * pieces;
        return {
          ...row,
          weightPerSlit: singleWt > 0 ? singleWt.toFixed(4) : '0',
          pieces,
          totalWeight: totalWt > 0 ? totalWt.toFixed(3) : '0'
        };
      }));
    }
  };

  // Multi-Size Cutting Handlers
  const handleAddCutSizeRow = () => {
    const defaultLen = '2000';
    const defaultPcs = '50';
    const singleWt = calculateSingleSheetWeightMT(coilThickness, coilWidth, defaultLen);
    const defaultWt = singleWt > 0 ? parseFloat((50 * singleWt).toFixed(3)).toString() : '2.944';

    setCutSizeRows(prev => [
      ...prev,
      {
        id: `size-${Date.now()}`,
        cutLength: defaultLen,
        numPieces: defaultPcs,
        weight: defaultWt,
        isFromOrder: false
      }
    ]);
  };

  const handleRemoveCutSizeRow = (id) => {
    setCutSizeRows(prev => prev.filter(r => r.id !== id));
  };

  const handleCutSizeRowChange = (id, field, value) => {
    setCutSizeRows(prev => prev.map(row => {
      if (row.id === id) {
        const updated = { ...row, [field]: value };
        const singleWtMT = calculateSingleSheetWeightMT(coilThickness, coilWidth, updated.cutLength);

        if (singleWtMT > 0) {
          if (field === 'numPieces') {
            const pcs = parseInt(value) || 0;
            updated.weight = parseFloat((pcs * singleWtMT).toFixed(3)).toString();
          } else if (field === 'weight') {
            const wt = parseFloat(value) || 0;
            updated.numPieces = Math.round(wt / singleWtMT).toString();
          } else if (field === 'cutLength') {
            const pcs = parseInt(updated.numPieces) || 0;
            if (pcs > 0) {
              updated.weight = parseFloat((pcs * singleWtMT).toFixed(3)).toString();
            }
          }
        }

        return updated;
      }
      return row;
    }));
  };

  // Multi-Size Slitting Handlers
  const handleAddSlitSizeRow = () => {
    const defaultSlits = '4';
    const defaultWidth = '200';
    const defaultParts = '1';
    const masterWt = (isSameAsMasterCoil ? parseFloat(masterCoilWeightInput) : parseFloat(customCoilWeightInput)) || parseFloat(masterCoilWeightInput) || 0;
    const masterW = parseFloat(coilWidth) || 1250;
    const singleWt = computeWeightPerSlit(masterWt, masterW, defaultWidth, defaultParts);
    const pieces = parseInt(defaultSlits) * parseInt(defaultParts);
    const totalWt = singleWt * pieces;

    setSlitSizeRows(prev => [
      ...prev,
      {
        id: `slit-${Date.now()}`,
        numSlits: defaultSlits,
        slitWidth: defaultWidth,
        numParts: defaultParts,
        pieces,
        weightPerSlit: singleWt > 0 ? singleWt.toFixed(4) : '0',
        totalWeight: totalWt > 0 ? totalWt.toFixed(3) : '0',
        isFromOrder: false
      }
    ]);
  };

  const handleRemoveSlitSizeRow = (id) => {
    setSlitSizeRows(prev => prev.filter(r => r.id !== id));
  };

  const handleSlitSizeRowChange = (id, field, value) => {
    setSlitSizeRows(prev => prev.map(row => {
      if (row.id === id) {
        const updated = { ...row, [field]: value };
        const slits = parseInt(updated.numSlits) || 0;
        const parts = Math.max(1, parseInt(updated.numParts) || 1);
        const masterWt = (isSameAsMasterCoil ? parseFloat(masterCoilWeightInput) : parseFloat(customCoilWeightInput)) || parseFloat(masterCoilWeightInput) || 0;
        const masterW = parseFloat(coilWidth) || 1250;
        const pieces = slits * parts;

        if (field === 'slitWidth' || field === 'numParts' || field === 'numSlits') {
          // Re-derive slit coil weight from formula:
          // slit coil weight = ((Master coil processed weight / master coil width) * slit coil width) / number of parts
          const singleWt = computeWeightPerSlit(masterWt, masterW, updated.slitWidth, parts);
          updated.weightPerSlit = singleWt > 0 ? singleWt.toFixed(4) : '0';
          updated.pieces = pieces;
          updated.totalWeight = (singleWt * pieces).toFixed(3);
        } else if (field === 'weightPerSlit') {
          // Allow manual override of per-slit weight, recalculate total
          const singleWt = parseFloat(value) || 0;
          updated.pieces = pieces;
          updated.totalWeight = (singleWt * pieces).toFixed(3);
        } else if (field === 'totalWeight') {
          // Back-calculate per-slit weight from total
          const totalWt = parseFloat(value) || 0;
          updated.pieces = pieces;
          updated.weightPerSlit = pieces > 0 ? (totalWt / pieces).toFixed(4) : '0';
        }

        return updated;
      }
      return row;
    }));
  };

  const handleCoilInputChange = (typedVal) => {
    setTypedCoilNo(typedVal);
    const query = typedVal.trim().toLowerCase();
    
    const matchedCoil = availableKCoils.find(c => 
      (c.coilNo && c.coilNo.toLowerCase() === query) ||
      (c.sku && c.sku.toLowerCase() === query) ||
      (c.coilNo && c.coilNo.toLowerCase().includes(query))
    );

    if (matchedCoil) {
      setSelectedCoilId(matchedCoil.id);
      if (matchedCoil.quantity) {
        setMasterCoilWeightInput(matchedCoil.quantity);
      }
    }
  };

  // Total Cutting Job Weight & Pieces
  const totalCuttingWeight = cutSizeRows.reduce((sum, r) => sum + (parseFloat(r.weight) || 0), 0);
  const totalCuttingPieces = cutSizeRows.reduce((sum, r) => sum + (parseInt(r.numPieces) || 0), 0);

  // Total Slitting Width, Weight & Side Trim Scrap across all slit pattern rows
  const totalSlittingWidthMm = slitSizeRows.reduce((sum, r) => sum + ((parseInt(r.numSlits) || 0) * (parseFloat(r.slitWidth) || 0)), 0);
  const totalSlittingWeightMT = slitSizeRows.reduce((sum, r) => sum + (parseFloat(r.totalWeight) || 0), 0);
  const totalSlitsCount = slitSizeRows.reduce((sum, r) => sum + (parseInt(r.numSlits) || 0), 0);
  const totalSlitPieces = slitSizeRows.reduce((sum, r) => sum + ((parseInt(r.numSlits) || 0) * (parseInt(r.numParts) || 1)), 0);
  const sideTrimScrapMm = Math.max(0, (parseFloat(coilWidth) || 0) - totalSlittingWidthMm);

  // Balance Coil Remaining Calculations for Processing in a Single Size
  const masterCoilStockProd = products.find(p => p.id === selectedCoil.id || p.coilNo === coilNoDisplay);
  const activeAvailableCoilWeight = masterCoilStockProd ? parseFloat(masterCoilStockProd.quantity) : parseFloat(masterCoilWeightInput) || 0;
  const activeUsedCoilWeightMT = isSameAsMasterCoil
    ? activeAvailableCoilWeight
    : (parseFloat(customCoilWeightInput) || 0);

  const balanceCoilWeightMT = Math.max(0, parseFloat((activeUsedCoilWeightMT - totalCuttingWeight).toFixed(3)));
  const balanceSlitWidthMm = Math.max(0, (parseFloat(coilWidth) || 0) - totalSlittingWidthMm);
  const balanceSlitWeightMT = Math.max(0, parseFloat((activeUsedCoilWeightMT - totalSlittingWeightMT).toFixed(3)));
  const isFullCoilMode = isSameAsMasterCoil || (activeAvailableCoilWeight > 0 && activeUsedCoilWeightMT >= activeAvailableCoilWeight - 0.0001);
  const isCuttingAutoScrap = isFullCoilMode && balanceCoilWeightMT > 0.0001 && balanceCoilWeightMT < 0.2;
  const isSlittingAutoScrap = isFullCoilMode && balanceSlitWeightMT > 0.0001 && balanceSlitWeightMT < 0.2;

  const renderAutoScrapNotice = (balanceMT, detailText) => (
    <div style={{
      padding: '0.7rem 0.9rem',
      backgroundColor: 'var(--status-success-bg)',
      border: '1.5px dashed var(--status-success-border)',
      borderRadius: 'var(--radius-sm)',
      display: 'flex',
      alignItems: 'center',
      justifyContent: 'space-between',
      flexWrap: 'wrap',
      gap: '0.4rem'
    }}>
      <div>
        <span style={{ fontSize: '0.78rem', fontWeight: '800', color: 'var(--status-success-text)', display: 'flex', alignItems: 'center', gap: '0.35rem' }}>
          <Sparkles size={14} /> Balance Remaining: <strong>{balanceMT.toFixed(3)} MT ({(balanceMT * 1000).toFixed(0)} kg &lt; 0.2 MT)</strong>
        </span>
        <span style={{ fontSize: '0.7rem', color: 'var(--text-secondary)', display: 'block', marginTop: '0.15rem' }}>
          Full coil selected with less than 0.2 MT left — automatically routed to <strong>Scrap Stock</strong> (no balance size needed).
        </span>
      </div>
      <span style={{ fontSize: '0.7rem', color: 'var(--text-muted)', fontFamily: 'monospace' }}>
        {detailText}
      </span>
    </div>
  );

  const [balanceCutLengthInput, setBalanceCutLengthInput] = useState('2000');

  // Option to get balance coil processed in a single size for Cutting
  const handleProcessBalanceCoilSingleSize = () => {
    if (isCuttingAutoScrap) return;
    if (balanceCoilWeightMT <= 0) {
      showToast({
        type: 'info',
        title: 'Planning Notice',
        message: 'No balance coil weight remaining. The coil is already fully planned!'
      });
      return;
    }

    const cutLen = parseFloat(balanceCutLengthInput) || 2000;
    const singleSheetWt = calculateSingleSheetWeightMT(coilThickness, coilWidth, cutLen);
    const pcsNeeded = singleSheetWt > 0 ? Math.round(balanceCoilWeightMT / singleSheetWt) : 50;
    const weightPlanned = parseFloat((pcsNeeded * singleSheetWt).toFixed(3));

    setCutSizeRows(prev => [
      ...prev,
      {
        id: `size-balance-${Date.now()}`,
        cutLength: cutLen.toString(),
        numPieces: pcsNeeded.toString(),
        weight: weightPlanned.toString(),
        isFromOrder: false
      }
    ]);
  };

  // Option to get balance coil processed in a single slit size for Slitting
  const handleProcessBalanceSlitSingleSize = () => {
    if (isSlittingAutoScrap) return;
    if (balanceSlitWidthMm <= 0) {
      showToast({
        type: 'info',
        title: 'Planning Notice',
        message: 'No balance slit width remaining. The coil width is already fully planned!'
      });
      return;
    }

    const masterWt = (isSameAsMasterCoil ? parseFloat(masterCoilWeightInput) : parseFloat(customCoilWeightInput)) || parseFloat(masterCoilWeightInput) || 0;
    const masterW = parseFloat(coilWidth) || 1250;
    const singleWt = computeWeightPerSlit(masterWt, masterW, balanceSlitWidthMm, 1);
    const totalWt = singleWt * 1;

    setSlitSizeRows(prev => [
      ...prev,
      {
        id: `slit-balance-${Date.now()}`,
        numSlits: '1',
        slitWidth: balanceSlitWidthMm.toString(),
        numParts: '1',
        pieces: 1,
        weightPerSlit: singleWt > 0 ? singleWt.toFixed(4) : '0',
        totalWeight: totalWt > 0 ? totalWt.toFixed(3) : '0',
        isFromOrder: false
      }
    ]);
  };

  // Active Production Planning Queue (Default is empty []; persisted in localStorage)
  const [planningJobs, setPlanningJobs] = useState(() => {
    const saved = localStorage.getItem('kashi_nath_steel_planning_jobs_v5') || localStorage.getItem('ispat_steel_planning_jobs_v3');
    if (saved) {
      try {
        const parsed = JSON.parse(saved);
        if (Array.isArray(parsed)) return parsed;
      } catch (e) {
        console.error('Error loading planning jobs:', e);
      }
    }
    return [];
  });

  useEffect(() => {
    localStorage.setItem('kashi_nath_steel_planning_jobs_v5', JSON.stringify(planningJobs));
    localStorage.setItem('ispat_steel_planning_jobs_v3', JSON.stringify(planningJobs));
    window.dispatchEvent(new Event('planning_jobs_updated'));
  }, [planningJobs]);

  useEffect(() => {
    const handleDatabaseWiped = () => {
      setPlanningJobs([]);
      setDirectOrderBanner(null);
      setSelectedOrderId('');
    };
    window.addEventListener('app_database_wiped', handleDatabaseWiped);
    return () => window.removeEventListener('app_database_wiped', handleDatabaseWiped);
  }, []);

  const pendingPlanningJobs = useMemo(() => {
    return planningJobs.filter(j => j.status === 'Pending Approval' || j.approvalStatus === 'Pending Approval');
  }, [planningJobs]);

  // Priority Calculation & Order Auto-Association Engine
  const calculatePriority = (type, thickness, width) => {
    if (currentLinkedOrder) {
      const orderItem = selectedOrderItemIndex === 'all' 
        ? currentLinkedOrder.items?.[0] 
        : currentLinkedOrder.items?.[selectedOrderItemIndex];
      const orderType = orderItem?.orderType || currentLinkedOrder.orderType || 'All Sizes';
      return {
        priority: 'P1 - URGENT (ORDER LINKED)',
        orderInfo: `Order #${currentLinkedOrder.id} • ${currentLinkedOrder.customerName} (${orderType})`,
        color: 'var(--status-danger-text)'
      };
    }

    const urgentOrders = (orders || []).filter(o => o.status === 'Processing' || o.status === 'Pending');
    const matchedOrder = urgentOrders.find(o => 
      (o.items || []).some(item => {
        const itemThk = (item.thickness || '').replace(/[^\d.]/g, '');
        const itemWidth = (item.width || '').replace(/[^\d.]/g, '');
        return itemThk === thickness && (!width || itemWidth === width);
      })
    );

    if (matchedOrder) {
      return {
        priority: 'P1 - URGENT (ORDER LINKED)',
        orderInfo: `Order #${matchedOrder.id} • ${matchedOrder.customerName}`,
        color: 'var(--status-danger-text)'
      };
    }

    const stockItems = products.filter(p => p.category === (type === 'Cutting' ? 'Sheets' : 'Slit Coils'));
    const isLowStock = stockItems.some(p => p.quantity <= (p.minThreshold || 5));

    if (isLowStock) {
      return {
        priority: 'P2 - HIGH (STOCK REPLENISH)',
        orderInfo: 'Warehouse Stock Below Min Threshold',
        color: 'var(--cta-text)'
      };
    }

    return {
      priority: 'P3 - NORMAL (BUFFER)',
      orderInfo: 'Standard Buffer Inventory Run',
      color: 'var(--cta-text)'
    };
  };

  const handleAddJob = (e) => {
    e.preventDefault();

    if (!isAdmin && !isManager) {
      showToast({
        type: 'error',
        title: 'Access Restricted',
        message: 'Only Administrators and Purchase can create factory production planning jobs.'
      });
      return;
    }

    // STRICT MANDATORY PRODUCTION COMMAND DIRECTIVE VALIDATION
    if (!productionCommandInput || !productionCommandInput.trim()) {
      showToast({
        type: 'error',
        title: 'Production Directive Missing',
        message: 'No production can be planned without a specific command! Please enter a valid Production Command / Directive No.'
      });
      return;
    }

    const priorityObj = calculatePriority(processingType, coilThickness, coilWidth);

    const isCutting = processingType === 'Cutting';
    const finalWeight = isCutting ? totalCuttingWeight : totalSlittingWeightMT;
    const finalPieces = isCutting ? totalCuttingPieces : totalSlitPieces;

    // Check available coil weight in inventory
    const masterProd = products.find(p => p.id === selectedCoil.id || p.coilNo === coilNoDisplay);
    const availableWeight = masterProd ? parseFloat(masterProd.quantity) : parseFloat(masterCoilWeightInput) || 0;

    // Specified used coil weight to subtract from inventory
    const usedCoilWeightMT = isSameAsMasterCoil
      ? availableWeight
      : (parseFloat(customCoilWeightInput) || parseFloat(finalWeight.toFixed(3)));

    if (usedCoilWeightMT <= 0) {
      showToast({
        type: 'error',
        title: 'Validation Error',
        message: 'Specified used coil weight must be greater than 0 MT.'
      });
      return;
    }

    // STRICT VALIDATION: BLOCK JOB CREATION IF SPECIFIED USED WEIGHT EXCEEDS COIL STOCK!
    if (usedCoilWeightMT > availableWeight) {
      showToast({
        type: 'error',
        title: 'Weight Exceeded',
        message: `Cannot create job! Specified used coil weight (${usedCoilWeightMT.toFixed(3)} MT) exceeds available Master Coil weight (${availableWeight.toFixed(3)} MT) in Inventory.`
      });
      return;
    }

    if (finalWeight > usedCoilWeightMT) {
      showToast({
        type: 'error',
        title: 'Weight Exceeded',
        message: `Planned output weight (${finalWeight.toFixed(3)} MT) cannot exceed the specified used coil weight (${usedCoilWeightMT.toFixed(3)} MT).`
      });
      return;
    }

    if (finalWeight <= 0) {
      showToast({
        type: 'error',
        title: 'Validation Error',
        message: 'Total production weight must be greater than 0 MT.'
      });
      return;
    }

    // Prepare production job weights and automatic tail-end scrap (< 0.2 MT when processing full coil)
    const cleanUsedCoilWeight = parseFloat(usedCoilWeightMT.toFixed(3));
    const cleanJobWeight = parseFloat(finalWeight.toFixed(3));
    const remainingWeight = Math.max(0, parseFloat((availableWeight - cleanUsedCoilWeight).toFixed(3)));
    const isFullCoilProcessed = isSameAsMasterCoil || remainingWeight <= 0.0001;
    const fullCoilLeftoverMT = isFullCoilProcessed
      ? Math.max(0, parseFloat((cleanUsedCoilWeight - cleanJobWeight).toFixed(3)))
      : 0;
    const autoScrapMT = (fullCoilLeftoverMT > 0.0001 && fullCoilLeftoverMT < 0.2) ? fullCoilLeftoverMT : 0;

    const cleanCommand = productionCommandInput.trim();
    const requiresAdminApproval = isManager && !isAdmin;
    const newJobId = `JOB-PLN-${new Date().getFullYear()}-${Math.floor(100 + Math.random() * 900)}`;

    // Deduct stock immediately ONLY for Admin; Purchase plans deduct stock upon Admin approval
    let scrapAddedNow = false;
    if (!requiresAdminApproval) {
      if (masterProd) {
        deductStockForProduction(masterProd.id, cleanUsedCoilWeight, newJobId, autoScrapMT);
        setMasterCoilWeightInput(remainingWeight.toFixed(3));
        setCustomCoilWeightInput(remainingWeight.toFixed(3));
        if (autoScrapMT > 0 || remainingWeight < 0.2) {
          scrapAddedNow = true;
        }
      } else if (autoScrapMT > 0) {
        addScrapStock({
          scrapMT: autoScrapMT,
          coilNo: coilNoDisplay,
          coilName: selectedCoil.name || 'Master Steel Coil',
          grade: coilGrade,
          supplier: 'Plant Scrap Yard',
          jobId: newJobId
        });
        scrapAddedNow = true;
      }
    }

    const newJob = {
      id: newJobId,
      command: cleanCommand,
      processingType,
      machine: isCutting ? ctlMachine : 'Slitting Line 1',
      coilId: selectedCoil.id || 'CUSTOM',
      coilNo: coilNoDisplay,
      coilName: selectedCoil.name || 'Master Steel Coil',
      grade: coilGrade,
      thickness: `${coilThickness}mm`,
      width: `${coilWidth}mm`,
      cutSizes: isCutting ? cutSizeRows : [],
      slitSizes: !isCutting ? slitSizeRows : [],
      numPieces: finalPieces,
      numSlits: totalSlitsCount,
      totalSlitWidth: `${totalSlittingWidthMm}mm`,
      outputWeight: cleanJobWeight,
      usedCoilWeight: cleanUsedCoilWeight,
      isSameAsMasterCoil: isFullCoilProcessed,
      stockDeducted: !requiresAdminApproval,
      pendingScrapMT: autoScrapMT,
      scrapAddedToInventory: scrapAddedNow,
      priority: priorityObj.priority,
      linkedOrder: priorityObj.orderInfo,
      linkedOrderId: selectedOrderId || null,
      linkedCustomerName: currentLinkedOrder?.customerName || null,
      status: requiresAdminApproval ? 'Pending Approval' : 'Planned',
      approvalStatus: requiresAdminApproval ? 'Pending Approval' : 'Approved',
      createdBy: currentUser ? { id: currentUser.id, name: currentUser.name, role: currentUser.role } : null,
      createdAt: new Date().toISOString()
    };

    setPlanningJobs(prev => [newJob, ...prev]);

    // Reset command input to a new auto-generated next reference
    setProductionCommandInput(`CMD-PLN-${new Date().getFullYear()}-${Math.floor(100 + Math.random() * 900)}`);

    if (requiresAdminApproval) {
      if (submitApprovalRequest) {
        submitApprovalRequest({
          requestId: `APPR-PLN-${Date.now()}-${Math.floor(100 + Math.random() * 900)}`,
          requestType: 'PRODUCTION_PLAN',
          module: 'Production Planning',
          referenceId: newJob.id,
          referenceModel: 'ProductionLog',
          title: `Production Plan ${newJob.id} (${newJob.coilNo || 'Master Coil'})`,
          description: `${newJob.type || 'Production'} Run • ${cleanUsedCoilWeight.toFixed(3)} MT${newJob.linkedCustomerName ? ` • ${newJob.linkedCustomerName}` : ''}`,
          requestData: newJob,
        });
      }
      showToast({
        type: 'info',
        title: 'Plan Submitted for Admin Approval',
        message: autoScrapMT > 0
          ? `Production Plan ${newJob.id} (${cleanUsedCoilWeight.toFixed(3)} MT incl. ${(autoScrapMT * 1000).toFixed(0)} kg tail-end scrap) submitted by Purchase for Admin approval.`
          : `Production Plan ${newJob.id} created by Purchase and sent to Admin for approval.`
      });
      return;
    }

    // If linked to a dealer order, mark that production has been planned
    if (selectedOrderId) {
      const linkedOrd = orders.find(o => o.id === selectedOrderId);
      if (linkedOrd) {
        linkedOrd.sentToProduction = true;
      }
    }

    const selectNextAvailableCoil = () => {
      const remainingCoils = availableKCoils.filter(c => c.id !== masterProd?.id && c.coilNo !== masterProd?.coilNo);
      if (remainingCoils.length > 0) {
        const next = remainingCoils[0];
        setSelectedCoilId(next.id);
        setTypedCoilNo(next.coilNo || '');
        setMasterCoilWeightInput(next.quantity || 25);
        setCustomCoilWeightInput((next.quantity || 25).toString());
      } else {
        setSelectedCoilId('');
        setTypedCoilNo('');
        setMasterCoilWeightInput(0);
        setCustomCoilWeightInput('0');
      }
    };

    if (autoScrapMT > 0 || (remainingWeight > 0.0001 && remainingWeight < 0.2)) {
      const scrapAddedKg = ((autoScrapMT > 0 ? autoScrapMT : remainingWeight) * 1000).toFixed(0);
      showToast({
        type: 'warning',
        collection: 'products',
        title: 'Tail-End Converted to Scrap',
        message: `Master Coil ${newJob.coilNo} had ${scrapAddedKg} kg (< 0.2 MT) left after processing. This remaining balance has been automatically added to Scrap stock!`
      });
      selectNextAvailableCoil();
    } else if (remainingWeight <= 0.0001) {
      showToast({
        type: 'update',
        collection: 'products',
        title: 'Master Coil Fully Processed',
        message: `Job ${newJob.id} created under "${newJob.command}". Master Coil ${newJob.coilNo} (${cleanUsedCoilWeight.toFixed(3)} MT) processed & removed from active stock.`
      });
      selectNextAvailableCoil();
    } else {
      showToast({
        type: 'update',
        collection: 'products',
        title: 'Production Job Created',
        message: `Job ${newJob.id} created under "${newJob.command}". Master Coil ${newJob.coilNo} reduced by ${cleanUsedCoilWeight.toFixed(3)} MT (Remaining: ${remainingWeight.toFixed(3)} MT).`
      });
    }
  };

  // DELETE PRODUCTION JOB & RESTORE MASTER COIL STOCK
  const handleDeleteJob = async (jobToDelete) => {
    if (!isAdmin) {
      showToast({
        type: 'error',
        title: 'Access Restricted',
        message: 'Only Administrators can delete production jobs.'
      });
      return;
    }

    const isConfirmed = await confirm({
      title: 'Delete Production Plan',
      message: `Are you sure you want to delete production plan ${jobToDelete.id} (${jobToDelete.coilNo})?`,
      confirmText: 'Delete Plan',
      variant: 'danger'
    });

    if (isConfirmed) {
      // If job was planned/in-progress (not completed) and stock was already deducted, restore deducted used weight back to master coil
      if (jobToDelete.status !== 'Completed' && jobToDelete.coilId && jobToDelete.stockDeducted !== false) {
        const weightToRestore = parseFloat(jobToDelete.usedCoilWeight || jobToDelete.outputWeight || 0);
        const masterProd = products.find(p => p.id === jobToDelete.coilId || p.coilNo === jobToDelete.coilNo);
        if (weightToRestore > 0) {
          if (masterProd) {
            adjustStock(masterProd.id, weightToRestore);
          } else {
            // Master coil was removed upon reaching 0 MT: restore it back to inventory
            restoreCoilStock(jobToDelete.coilId, jobToDelete.coilNo, weightToRestore, {
              coilName: jobToDelete.coilName,
              grade: jobToDelete.grade,
              thickness: jobToDelete.thickness,
              width: jobToDelete.width,
              reason: `Deleted Job ${jobToDelete.id} restored coil stock`
            });
          }
        }
      }

      setPlanningJobs(prev => prev.filter(j => j.id !== jobToDelete.id));
      showToast({
        type: 'delete',
        title: 'Plan Deleted',
        message: `Production plan ${jobToDelete.id} deleted successfully.`
      });
    }
  };

  // MARK TASK READY & ADD FINISHED PRODUCTS TO INVENTORY
  const handleExecuteJob = (job) => {
    if (!isAdmin) {
      showToast({
        type: 'error',
        title: 'Access Restricted',
        message: 'Only Administrators can execute production jobs and add finished products to inventory.'
      });
      return;
    }

    const masterProd = products.find(p => p.id === job.coilId || p.coilNo === job.coilNo);
    const weightToProcess = parseFloat(job.outputWeight) || 5.0;

    // Build finished-goods list as NEW distinct inventory items
    const isCutting = job.processingType === 'Cutting';
    const finishedGoods = [];
    const timestamp = Date.now();

    if (isCutting && job.cutSizes && job.cutSizes.length > 0) {
      job.cutSizes.forEach((sizeItem, idx) => {
        const sizeWt = parseFloat(sizeItem.weight) || 1.0;
        const sku = `SHT-CUT-${timestamp}-${idx + 1}`;
        finishedGoods.push({
          sku,
          name: `${job.grade} Cut Steel Sheets (${job.thickness} × ${sizeItem.cutLength}mm)`,
          category: 'Sheets',
          coilNo: `SH-${job.grade.replace(/\s+/g, '')}-${Math.floor(100 + Math.random() * 900)}`,
          size: `${job.thickness} x ${job.width} x ${sizeItem.cutLength}mm`,
          grade: job.grade,
          description: `Factory cut (${sizeItem.numPieces} pcs @ ${sizeItem.cutLength}mm) produced from Master Coil ${job.coilNo} — Job ${job.id}`,
          quantity: sizeWt,
          unitPrice: (masterProd?.unitPrice || 60000) + 2000,
          costPrice: masterProd?.costPrice || 50000,
          supplier: `Factory CTL ${job.machine || 'Machine 1'}`,
          location: 'Sheet Rack Shed 2',
          jobId: job.id
        });
      });
    } else if (!isCutting && job.slitSizes && job.slitSizes.length > 0) {
      job.slitSizes.forEach((slitItem, idx) => {
        const patternWt = parseFloat(slitItem.totalWeight) || 1.0;
        const slitParts = parseInt(slitItem.numParts) || 1;
        const slitPieces = (parseInt(slitItem.numSlits) || 1) * slitParts;
        const sku = `SLIT-STP-${timestamp}-${idx + 1}`;
        finishedGoods.push({
          sku,
          name: `${job.grade} Slit Coil Strip (${slitItem.slitWidth}mm Width)`,
          category: 'Slit Coils',
          coilNo: `SL-${job.grade.replace(/\s+/g, '')}-${Math.floor(100 + Math.random() * 900)}`,
          size: `${job.thickness} x ${slitItem.slitWidth}mm x Continuous`,
          grade: job.grade,
          pieces: slitPieces,
          description: `Factory slitting (${slitPieces} pcs [${slitItem.numSlits} slits x ${slitParts} parts] @ ${slitItem.slitWidth}mm, ${slitItem.weightPerSlit} MT/slit coil) produced from Master Coil ${job.coilNo} — Job ${job.id}`,
          quantity: patternWt,
          unitPrice: (masterProd?.unitPrice || 60000) + 1500,
          costPrice: masterProd?.costPrice || 50000,
          supplier: 'Factory Slitting Line 1',
          location: 'Slit Storage Bay B',
          jobId: job.id
        });
      });
    } else {
      // Fallback generic entry
      finishedGoods.push({
        sku: `PROD-NEW-${timestamp}`,
        name: `${job.grade} Processed Stock`,
        category: isCutting ? 'Sheets' : 'Slit Coils',
        coilNo: `SL-${job.grade.replace(/\s+/g, '')}-${Math.floor(100 + Math.random() * 900)}`,
        size: `${job.thickness} x Continuous`,
        grade: job.grade,
        description: `Factory ${job.processingType} produced from Master Coil ${job.coilNo} — Job ${job.id}`,
        quantity: weightToProcess,
        unitPrice: (masterProd?.unitPrice || 60000) + 1500,
        costPrice: masterProd?.costPrice || 50000,
        supplier: `Factory ${job.processingType} Line 1`,
        jobId: job.id
      });
    }

    // 3. Add all finished goods to inventory (tagged with order & job)
    const taggedFinishedGoods = finishedGoods.map(g => ({
      ...g,
      jobId: job.id,
      linkedOrderId: job.linkedOrderId || '',
      customerName: job.customerName || (currentLinkedOrder?.customerName) || ''
    }));
    addProductionStock(taggedFinishedGoods);

    // 4. Calculate Wastage & Excess Production
    const plannedWeightMT = parseFloat(job.outputWeight) || 0;
    const totalProducedMT = parseFloat(taggedFinishedGoods.reduce((s, g) => s + g.quantity, 0).toFixed(3));
    const wastageMT = Math.max(0, parseFloat((plannedWeightMT - totalProducedMT).toFixed(3)));
    const excessProducedMT = Math.max(0, parseFloat((totalProducedMT - plannedWeightMT).toFixed(3)));

    // 5. REQUIREMENT 1: If excess stock is produced against an order, all excess stock is dispatched to the same customer!
    if (job.linkedOrderId) {
      const targetOrder = orders.find(o => o.id === job.linkedOrderId);
      if (targetOrder) {
        const updatedItems = (targetOrder.items || []).map(it => {
          const currentExcess = parseFloat(it.excessProducedMT) || 0;
          const addedExcess = excessProducedMT > 0 ? excessProducedMT : 0;
          const newDeliverable = parseFloat(((parseFloat(it.quantity) || 0) + currentExcess + addedExcess).toFixed(3));
          return {
            ...it,
            excessProducedMT: currentExcess + addedExcess,
            deliverableQuantity: newDeliverable,
            producedQty: newDeliverable
          };
        });

        updateOrder(targetOrder.id, {
          ...targetOrder,
          items: updatedItems,
          status: 'Ready for Dispatch',
          excessProductionNotice: excessProducedMT > 0 
            ? `+${excessProducedMT} MT excess stock produced from Master Coil ${job.coilNo} auto-allocated for dispatch` 
            : targetOrder.excessProductionNotice
        });
      } else {
        updateOrderStatus(job.linkedOrderId, 'Ready for Dispatch');
      }
    }

    // Ensure any pending full-coil tail-end scrap (< 0.2 MT) is reflected in Inventory Scrap Stock without duplicating
    const alreadyHasJobScrap = job.scrapAddedToInventory || products.some(
      p => isScrap(p) && (p.jobId === job.id || (p.remarks && p.remarks.includes(job.id)))
    );
    const usedCoilWt = parseFloat(job.usedCoilWeight) || 0;
    const fullCoilExecutionLeftover = usedCoilWt > 0
      ? Math.max(0, parseFloat((usedCoilWt - totalProducedMT).toFixed(3)))
      : 0;
    const isFullCoilRun = Boolean(
      job.isSameAsMasterCoil ||
      (masterProd && (parseFloat(masterProd.quantity) || 0) <= 0.0001)
    );
    let addedExecutionScrapMT = 0;
    if (!alreadyHasJobScrap) {
      const candidateScrapMT = parseFloat(job.pendingScrapMT) > 0
        ? parseFloat(job.pendingScrapMT)
        : (isFullCoilRun && fullCoilExecutionLeftover > 0.0001 && fullCoilExecutionLeftover < 0.2 ? fullCoilExecutionLeftover : 0);

      if (candidateScrapMT > 0.0001) {
        addScrapStock({
          scrapMT: candidateScrapMT,
          coilNo: job.coilNo,
          coilName: job.coilName,
          grade: job.grade,
          supplier: masterProd?.supplier || 'Plant Scrap Yard',
          jobId: job.id
        });
        addedExecutionScrapMT = candidateScrapMT;
      }
    }

    const totalScrapLoggedMT = parseFloat(
      Math.max(wastageMT, parseFloat(job.pendingScrapMT) || 0, addedExecutionScrapMT).toFixed(3)
    );

    // 6. REQUIREMENT 3 & 4: Maintain a log of daily production only for reporting purposes
    addProductionLog({
      id: `prod-log-${Date.now()}`,
      jobId: job.id,
      command: job.command || '',
      processingType: job.processingType,
      machine: job.machine || (job.processingType === 'Cutting' ? 'Machine 1' : 'Line 1'),
      coilNo: job.coilNo,
      grade: job.grade,
      thickness: job.thickness,
      width: job.width,
      inputWeightMT: job.usedCoilWeight || job.outputWeight,
      outputWeightMT: totalProducedMT,
      scrapMT: totalScrapLoggedMT,
      excessProducedMT,
      yieldPercent: job.usedCoilWeight ? ((totalProducedMT / job.usedCoilWeight) * 100).toFixed(1) : '98.5',
      linkedOrderId: job.linkedOrderId || '',
      linkedOrder: job.linkedOrder || '',
      customerName: job.customerName || (currentLinkedOrder?.customerName) || 'Stock Replenishment',
      cutSizes: job.cutSizes || [],
      slitSizes: job.slitSizes || [],
      completedAt: new Date().toISOString(),
      date: new Date().toISOString().split('T')[0],
      operator: 'Factory Production Team'
    });

    // 7. REQUIREMENT 5: If master coil is fully consumed, record in fully processed coils database
    if (job.isSameAsMasterCoil || (masterProd && (parseFloat(masterProd.quantity) || 0) <= totalProducedMT)) {
      recordProcessedCoil({
        id: `proc-${job.coilId || job.coilNo}-${Date.now()}`,
        coilId: job.coilId,
        coilNo: job.coilNo,
        heatNumber: masterProd?.heatNumber || masterProd?.heatNo || 'HT-2026-X',
        grade: job.grade,
        thickness: job.thickness,
        width: job.width,
        initialWeightMT: (job.usedCoilWeight || job.outputWeight).toString(),
        processedWeightMT: (job.usedCoilWeight || job.outputWeight).toString(),
        producedWeightMT: totalProducedMT.toString(),
        scrapMT: totalScrapLoggedMT.toString(),
        yieldPercent: job.usedCoilWeight ? ((totalProducedMT / job.usedCoilWeight) * 100).toFixed(1) : '98.5',
        processingType: job.processingType,
        machine: job.machine || 'Line 1',
        supplier: masterProd?.supplier || 'Tata Steel / SAIL',
        inwardDate: masterProd?.date || '2026-09-20',
        processedDate: new Date().toISOString(),
        processedDateStr: new Date().toISOString().split('T')[0],
        jobId: job.id,
        linkedOrder: job.linkedOrder,
        customerName: job.customerName || currentLinkedOrder?.customerName,
        status: 'Fully Processed'
      });
    }

    // 8. Mark job Completed and remove it from active Execution Sequence & Priority Queue
    setPlanningJobs(prev => prev.map(j => j.id === job.id ? {
      ...j,
      status: 'Completed',
      producedWeightMT: totalProducedMT,
      wastageMT: totalScrapLoggedMT,
      scrapAddedToInventory: Boolean(alreadyHasJobScrap || addedExecutionScrapMT > 0),
      completedAt: new Date().toISOString()
    } : j));

    if (confirmingStartJobId === job.id) {
      setConfirmingStartJobId(null);
    }

    showToast({
      type: 'update',
      collection: 'products',
      title: 'Production Completed & Stock Added',
      message: addedExecutionScrapMT > 0
        ? `Job ${job.id} completed! Added ${totalProducedMT.toFixed(3)} MT finished stock + ${addedExecutionScrapMT.toFixed(3)} MT scrap stock to Inventory.`
        : `Job ${job.id} completed! Added ${totalProducedMT.toFixed(3)} MT finished stock (${finishedGoods.length} products) to Inventory.`
    });
  };

  const handleConfirmStartJob = (jobId) => {
    if (!isAdmin) {
      showToast({
        type: 'error',
        title: 'Access Restricted',
        message: 'Only Administrators can start shop floor processing for jobs.'
      });
      return;
    }

    const job = planningJobs.find(j => j.id === jobId);
    if (job && (job.status === 'Pending Approval' || job.approvalStatus === 'Pending Approval')) {
      showToast({
        type: 'warning',
        title: 'Approval Required',
        message: 'This production plan is pending Admin approval. Please approve it before starting line execution.'
      });
      return;
    }

    if (job && job.linkedOrderId) {
      // Move linked dealer order from 'Pending' to 'Processing'
      updateOrderStatus(job.linkedOrderId, 'Processing');
    }
    setPlanningJobs(prev => prev.map(j => j.id === jobId ? { ...j, status: 'In Progress' } : j));
    setConfirmingStartJobId(null);
  };

  const handleApprovePlan = async (jobId) => {
    if (!isAdmin) return;
    const targetJob = planningJobs.find(j => j.id === jobId);
    if (!targetJob) return;

    const allocWt = parseFloat(targetJob.usedCoilWeight || targetJob.outputWeight || 0);
    const scrapAmt = parseFloat(targetJob.pendingScrapMT || 0);
    const masterProd = products.find(p => p.id === targetJob.coilId || p.coilNo === targetJob.coilNo);

    if (targetJob.stockDeducted === false && targetJob.coilId && allocWt > 0) {
      const availableQty = masterProd ? parseFloat(masterProd.quantity) : 0;
      if (!masterProd || allocWt > availableQty + 0.0001) {
        showToast({
          type: 'error',
          title: 'Insufficient Coil Stock',
          message: `Cannot approve ${jobId}: Coil ${targetJob.coilNo} only has ${availableQty.toFixed(3)} MT available (${allocWt.toFixed(3)} MT required).`
        });
        return;
      }
    }

    const detailsList = [
      { label: 'Job ID', value: jobId, highlight: true },
      { label: 'Directive / Command', value: targetJob.command || 'Standard Processing' },
      { label: 'Processing Line', value: `${targetJob.processingType || 'CTL'} (${targetJob.machine || 'Machine 1'})` },
      { label: 'Input Master Coil', value: targetJob.coilNo || 'N/A', color: 'var(--cta-text)' },
      { label: 'Allocated Weight', value: targetJob.usedCoilWeight ? `${parseFloat(targetJob.usedCoilWeight).toFixed(3)} MT` : 'N/A' },
      ...(scrapAmt > 0 ? [{ label: 'Auto Scrap Balance', value: `${scrapAmt.toFixed(3)} MT (${(scrapAmt * 1000).toFixed(0)} kg)` }] : []),
      { label: 'Planned By', value: targetJob.createdBy?.name ? `${targetJob.createdBy.name} (${targetJob.createdBy.role})` : 'Purchase' }
    ];

    const confirmed = await confirm({
      title: 'Approve Production Plan',
      message: 'Review production plan parameters before approving for shop-floor processing:',
      details: detailsList,
      confirmText: 'Approve Production Plan',
      variant: 'success'
    });
    if (!confirmed) return;

    // Deduct coil stock & add tail-end scrap upon Admin approval if deferred
    let scrapAddedOnApproval = Boolean(targetJob.scrapAddedToInventory);
    if (targetJob.stockDeducted === false && allocWt > 0) {
      if (masterProd) {
        deductStockForProduction(masterProd.id, allocWt, targetJob.id, scrapAmt);
        scrapAddedOnApproval = true;
      } else if (scrapAmt > 0) {
        addScrapStock({
          scrapMT: scrapAmt,
          coilNo: targetJob.coilNo,
          coilName: targetJob.coilName,
          grade: targetJob.grade,
          supplier: 'Plant Scrap Yard',
          jobId: targetJob.id
        });
        scrapAddedOnApproval = true;
      }
    }

    if (targetJob.linkedOrderId) {
      const linkedOrd = orders.find(o => o.id === targetJob.linkedOrderId);
      if (linkedOrd) {
        linkedOrd.sentToProduction = true;
      }
    }

    setPlanningJobs(prev => prev.map(j => j.id === jobId ? {
      ...j,
      status: 'Planned',
      approvalStatus: 'Approved',
      stockDeducted: true,
      scrapAddedToInventory: scrapAddedOnApproval,
      approvedAt: new Date().toISOString(),
      approvedBy: { name: currentUser.name, role: currentUser.role }
    } : j));

    showToast({
      type: 'update',
      title: 'Production Plan Approved',
      message: scrapAmt > 0
        ? `Production plan ${jobId} approved by Admin. Coil stock deducted & ${(scrapAmt * 1000).toFixed(0)} kg balance added to Scrap stock.`
        : `Production plan ${jobId} approved by Admin and moved to active queue.`
    });
  };

  const handleRejectPlan = async (jobId) => {
    if (!isAdmin) return;
    const targetJob = planningJobs.find(j => j.id === jobId);
    const reason = await prompt({
      title: 'Reject Production Plan',
      message: `Enter rejection reason for production plan ${jobId}:`,
      details: [
        { label: 'Job ID', value: jobId, highlight: true },
        { label: 'Command', value: targetJob?.command || 'N/A' },
        { label: 'Coil No', value: targetJob?.coilNo || 'N/A' }
      ],
      defaultValue: 'Parameters not approved',
      placeholder: 'Enter rejection reason...',
      confirmText: 'Reject Plan',
      variant: 'danger'
    });
    if (reason) {
      const jobToDelete = planningJobs.find(j => j.id === jobId);
      if (jobToDelete && jobToDelete.coilId && jobToDelete.stockDeducted !== false) {
        const weightToRestore = parseFloat(jobToDelete.usedCoilWeight || jobToDelete.outputWeight || 0);
        const masterProd = products.find(p => p.id === jobToDelete.coilId || p.coilNo === jobToDelete.coilNo);
        if (weightToRestore > 0) {
          if (masterProd) {
            adjustStock(masterProd.id, weightToRestore);
          } else {
            restoreCoilStock(jobToDelete.coilId, jobToDelete.coilNo, weightToRestore, {
              coilName: jobToDelete.coilName,
              grade: jobToDelete.grade,
              thickness: jobToDelete.thickness,
              width: jobToDelete.width,
              reason: `Rejected Job ${jobToDelete.id} restored coil stock`
            });
          }
        }
      }
      setPlanningJobs(prev => prev.filter(j => j.id !== jobId));
      showToast({
        type: 'delete',
        title: 'Plan Rejected',
        message: `Production plan ${jobId} rejected and removed.`
      });
    }
  };

  // DETERMINISTIC PRIORITY RANKING HELPERS (Only Approved Jobs)
  const getSortedQueuedJobs = (type) => {
    const lineJobs = planningJobs.filter(j => 
      j.processingType === type && 
      j.status !== 'In Progress' && 
      j.status !== 'Completed' &&
      j.status !== 'Pending Approval' &&
      j.approvalStatus !== 'Pending Approval'
    );
    return [...lineJobs].sort((a, b) => {
      const rA = a.manualRank !== undefined ? a.manualRank : 999;
      const rB = b.manualRank !== undefined ? b.manualRank : 999;
      if (rA !== rB) return rA - rB;
      return new Date(b.createdAt || 0) - new Date(a.createdAt || 0);
    });
  };

  const handleMoveRank = (jobToMove, direction) => {
    if (!isAdmin) {
      showToast({
        type: 'error',
        title: 'Access Restricted',
        message: 'Only Administrators can alter production priority ranking.'
      });
      return;
    }

    const sortedLineJobs = getSortedQueuedJobs(lineViewTab);
    const currentIdx = sortedLineJobs.findIndex(j => j.id === jobToMove.id);
    if (currentIdx < 0) return;

    const targetIdx = direction === 'up' ? currentIdx - 1 : currentIdx + 1;
    if (targetIdx < 0 || targetIdx >= sortedLineJobs.length) return;

    const temp = sortedLineJobs[currentIdx];
    sortedLineJobs[currentIdx] = sortedLineJobs[targetIdx];
    sortedLineJobs[targetIdx] = temp;

    const rankMap = {};
    sortedLineJobs.forEach((j, idx) => {
      rankMap[j.id] = idx + 1;
    });

    setPlanningJobs(prev => prev.map(j => {
      if (rankMap[j.id] !== undefined) {
        return { ...j, manualRank: rankMap[j.id] };
      }
      return j;
    }));
  };

  const handleSelectRank = (jobToMove, newRank) => {
    if (!isAdmin) {
      showToast({
        type: 'error',
        title: 'Access Restricted',
        message: 'Only Administrators can alter production priority ranking.'
      });
      return;
    }

    const sortedLineJobs = getSortedQueuedJobs(lineViewTab);
    const currentIdx = sortedLineJobs.findIndex(j => j.id === jobToMove.id);
    if (currentIdx < 0) return;

    const targetIdx = Math.max(0, Math.min(newRank - 1, sortedLineJobs.length - 1));
    if (currentIdx === targetIdx) return;

    const [removed] = sortedLineJobs.splice(currentIdx, 1);
    sortedLineJobs.splice(targetIdx, 0, removed);

    const rankMap = {};
    sortedLineJobs.forEach((j, idx) => {
      rankMap[j.id] = idx + 1;
    });

    setPlanningJobs(prev => prev.map(j => {
      if (rankMap[j.id] !== undefined) {
        return { ...j, manualRank: rankMap[j.id] };
      }
      return j;
    }));
  };

  return (
    <div style={{ display: 'flex', flexDirection: 'column', gap: '1.5rem' }}>
      {/* Top Banner */}
      <div 
        className="glass-card"
        style={{
          padding: '1.25rem 1.5rem',
          display: 'flex',
          alignItems: 'center',
          justifyContent: 'space-between',
          flexWrap: 'wrap',
          gap: '1rem',
          background: 'linear-gradient(135deg, var(--bg-subtle), var(--cta-bg))',
          borderColor: 'var(--bg-subtle-border)'
        }}
      >
        <div style={{ display: 'flex', alignItems: 'center', gap: '0.85rem', minWidth: 0, flex: '1 1 280px' }}>
          <div style={{
            width: '42px',
            height: '42px',
            borderRadius: 'var(--radius-md)',
            backgroundColor: 'var(--bg-subtle)',
            display: 'flex',
            alignItems: 'center',
            justifyContent: 'center',
            border: '1px solid var(--bg-subtle-border)',
            flexShrink: 0
          }}>
            <Scissors size={22} color="var(--accent-text)" />
          </div>
          <div style={{ minWidth: 0, flex: 1 }}>
            <h2 style={{ fontSize: '1.35rem', fontWeight: '800', color: 'var(--text-primary)', wordBreak: 'break-word', margin: 0 }}>
              Factory Production Planning & Coil Processing
            </h2>
            <p style={{ fontSize: '0.82rem', color: 'var(--text-secondary)', marginTop: '0.2rem' }}>
              Multi-Pattern Slitting & Multi-Size Cut-to-Length (CTL) lines with Order-Driven Priority Ranking
            </p>
          </div>
        </div>

        <div style={{ display: 'flex', gap: '0.6rem', alignItems: 'center', flexWrap: 'wrap' }}>
          <button
            type="button"
            onClick={() => setIsPrintModalOpen(true)}
            className="btn btn-outline"
            style={{
              padding: '0.45rem 0.85rem',
              fontSize: '0.8rem',
              fontWeight: '800',
              display: 'flex',
              alignItems: 'center',
              gap: '0.4rem',
              borderColor: 'var(--accent-border)',
              color: 'var(--accent-text)',
              backgroundColor: 'var(--bg-subtle)',
              whiteSpace: 'nowrap'
            }}
          >
            <Printer size={16} />
            <span>Print Production Plan</span>
          </button>

          <span 
            className="badge badge-info" 
            style={{ 
              fontSize: '0.78rem', 
              padding: '0.4rem 0.75rem',
              whiteSpace: 'nowrap'
            }}
          >
            <span className="hide-small-mobile">Master Coils:</span>
            <span className="show-small-mobile">Coils:</span> {masterCoils.length}
          </span>
        </div>
      </div>

      {/* Sales View-Only Banner */}
      {isWorker && (
        <div className="glass-card" style={{
          padding: '0.85rem 1.25rem',
          backgroundColor: 'var(--status-info-bg)',
          border: '1px solid var(--status-info-border)',
          display: 'flex',
          alignItems: 'center',
          gap: '0.75rem'
        }}>
          <Eye size={20} color="var(--status-info-text)" />
          <div>
            <strong style={{ color: 'var(--status-info-text)', fontSize: '0.88rem' }}>
              View-Only Access (Sales)
            </strong>
            <div style={{ fontSize: '0.78rem', color: 'var(--text-secondary)' }}>
              You have read-only visibility into production plans, coil allocations, and line status. Adding planning jobs, modifying line priorities, and executing production runs is reserved for Purchase and Administrators.
            </div>
          </div>
        </div>
      )}

      {/* Purchase Planning Mode Banner */}
      {isManager && !isAdmin && (
        <div className="glass-card" style={{
          padding: '0.85rem 1.25rem',
          backgroundColor: 'var(--bg-subtle)',
          border: '1px solid var(--bg-subtle-border)',
          display: 'flex',
          alignItems: 'center',
          gap: '0.75rem'
        }}>
          <Scissors size={20} color="var(--accent-text)" />
          <div>
            <strong style={{ color: 'var(--accent-text)', fontSize: '0.88rem' }}>
              Production Planning Mode (Purchase)
            </strong>
            <div style={{ fontSize: '0.78rem', color: 'var(--text-secondary)' }}>
              You can configure and submit factory production plans. All submitted plans are routed to the Administrator for approval before line execution.
            </div>
          </div>
        </div>
      )}

      {/* Direct Order Pipeline Alert Banner */}
      {directOrderBanner && (
        <div className="glass-card" style={{
          padding: '1rem 1.25rem',
          backgroundColor: 'var(--status-success-bg)',
          border: '1px solid var(--status-success-border)',
          display: 'flex',
          alignItems: 'center',
          justifyContent: 'space-between',
          flexWrap: 'wrap',
          gap: '0.8rem'
        }}>
          <div style={{ display: 'flex', alignItems: 'center', gap: '0.75rem' }}>
            <Sparkles size={20} color="var(--status-success-text)" />
            <div>
              <strong style={{ color: 'var(--status-success-text)', fontSize: '0.9rem' }}>
                ✂️ Direct Production Planning for Order #{directOrderBanner.orderId}
              </strong>
              <div style={{ fontSize: '0.78rem', color: 'var(--text-secondary)' }}>
                Customer: <strong>{directOrderBanner.customerName}</strong>
                {' '}• All <strong>{directOrderBanner.items?.length || directOrderBanner.totalPendingItems || 1} Size(s)</strong> Added to Production Plan
                {' '}• Total Planned: <strong>{directOrderBanner.quantityMT} MT</strong>
                {directOrderBanner.sku && <> • Primary SKU: <strong style={{ fontFamily: 'monospace', color: 'var(--accent-text)' }}>{directOrderBanner.sku}</strong></>}
              </div>
            </div>
          </div>
          <button
            type="button"
            onClick={() => setDirectOrderBanner(null)}
            className="btn btn-outline"
            style={{ padding: '0.2rem 0.5rem', fontSize: '0.72rem', borderColor: 'var(--status-success-border)', color: 'var(--status-success-text)' }}
          >
            Dismiss
          </button>
        </div>
      )}

      {/* Admin Action Required Banner for Pending Production Plans */}
      {isAdmin && pendingPlanningJobs.length > 0 && (
        <div 
          className="glass-card" 
          style={{
            padding: '1.1rem 1.35rem',
            backgroundColor: 'var(--cta-bg)',
            border: '1.5px solid var(--cta-border)',
            display: 'flex',
            alignItems: 'center',
            justifyContent: 'space-between',
            flexWrap: 'wrap',
            gap: '1rem',
            boxShadow: '0 4px 15px var(--cta-glow)'
          }}
        >
          <div style={{ display: 'flex', alignItems: 'center', gap: '0.85rem' }}>
            <div style={{
              width: '44px',
              height: '44px',
              borderRadius: '50%',
              backgroundColor: 'var(--cta-bg)',
              display: 'flex',
              alignItems: 'center',
              justifyContent: 'center',
              border: '1.5px solid var(--cta-border)'
            }}>
              <AlertTriangle size={24} color="var(--cta-text)" />
            </div>
            <div>
              <strong style={{ color: 'var(--cta-text)', fontSize: '1.02rem', display: 'block' }}>
                Action Required: {pendingPlanningJobs.length} Production Plan{pendingPlanningJobs.length > 1 ? 's' : ''} Awaiting Admin Approval
              </strong>
              <span style={{ fontSize: '0.82rem', color: 'var(--text-secondary)' }}>
                Production plans submitted by Purchase are held in queue and <strong>cannot be run on factory lines</strong> until reviewed and approved by the Administrator.
              </span>
            </div>
          </div>
          <span className="badge badge-warning" style={{ fontSize: '0.78rem', fontWeight: '800', padding: '0.35rem 0.75rem' }}>
            Review Approval Queue Below ↓
          </span>
        </div>
      )}

      {/* Manager Informational Banner for Submitted Plans */}
      {isManager && !isAdmin && pendingPlanningJobs.length > 0 && (
        <div 
          className="glass-card" 
          style={{
            padding: '1rem 1.25rem',
            backgroundColor: 'var(--bg-subtle)',
            border: '1.5px solid var(--bg-subtle-border)',
            display: 'flex',
            alignItems: 'center',
            justifyContent: 'space-between',
            flexWrap: 'wrap',
            gap: '1rem'
          }}
        >
          <div style={{ display: 'flex', alignItems: 'center', gap: '0.85rem' }}>
            <div style={{
              width: '42px',
              height: '42px',
              borderRadius: '50%',
              backgroundColor: 'var(--bg-subtle)',
              display: 'flex',
              alignItems: 'center',
              justifyContent: 'center',
              border: '1px solid var(--bg-subtle-border)'
            }}>
              <Clock size={22} color="var(--accent-text)" />
            </div>
            <div>
              <strong style={{ color: 'var(--accent-text)', fontSize: '0.98rem', display: 'block' }}>
                {pendingPlanningJobs.length} Production Plan{pendingPlanningJobs.length > 1 ? 's' : ''} Submitted for Admin Approval
              </strong>
              <span style={{ fontSize: '0.82rem', color: 'var(--text-secondary)' }}>
                Your configured production plans have been routed to the Administrator for approval before line execution begins.
              </span>
            </div>
          </div>
          <span className="badge badge-primary" style={{ fontSize: '0.78rem', fontWeight: '800', padding: '0.35rem 0.75rem' }}>
            Awaiting Admin Sign-off
          </span>
        </div>
      )}

      {/* DEDICATED ADMIN APPROVAL QUEUE SECTION */}
      {pendingPlanningJobs.length > 0 && (
        <div 
          className="glass-card" 
          style={{
            padding: '1.25rem',
            display: 'flex',
            flexDirection: 'column',
            gap: '1rem',
            backgroundColor: 'var(--cta-bg)',
            border: '1.5px solid var(--cta-border)',
            boxShadow: '0 4px 20px var(--cta-glow)'
          }}
        >
          <div style={{ display: 'flex', justifyContent: 'space-between', alignItems: 'center', flexWrap: 'wrap', gap: '0.75rem' }}>
            <div style={{ display: 'flex', alignItems: 'center', gap: '0.65rem' }}>
              <div style={{
                width: '36px',
                height: '36px',
                borderRadius: '8px',
                backgroundColor: 'var(--cta-bg)',
                display: 'flex',
                alignItems: 'center',
                justifyContent: 'center',
                border: '1px solid var(--cta-border)'
              }}>
                <Clock size={20} color="var(--cta-text)" />
              </div>
              <div>
                <h3 style={{ fontSize: '1.05rem', fontWeight: '800', color: 'var(--cta-text)', margin: 0 }}>
                  Production Plans Awaiting Admin Approval ({pendingPlanningJobs.length})
                </h3>
                <span style={{ fontSize: '0.78rem', color: 'var(--text-secondary)' }}>
                  {isAdmin 
                    ? 'Review parameters and click "Approve Production Plan" to release into the Priority Queue.'
                    : 'Plans configured by Purchase must be approved by Admin before shop floor execution.'}
                </span>
              </div>
            </div>
            <span className="badge badge-warning" style={{ fontSize: '0.78rem', fontWeight: '800', padding: '0.3rem 0.75rem' }}>
              {pendingPlanningJobs.length} Plan{pendingPlanningJobs.length > 1 ? 's' : ''} Pending
            </span>
          </div>

          <div style={{ display: 'grid', gridTemplateColumns: 'repeat(auto-fit, minmax(min(100%, 300px), 1fr))', gap: '1rem' }}>
            {pendingPlanningJobs.map((job) => {
              const isCutting = job.processingType === 'Cutting';
              return (
                <div 
                  key={job.id}
                  style={{
                    padding: '1.1rem',
                    borderRadius: 'var(--radius-md)',
                    backgroundColor: 'var(--bg-card-solid)',
                    border: '1.5px solid var(--cta-border)',
                    borderLeft: '4px solid var(--cta-primary)',
                    display: 'flex',
                    flexDirection: 'column',
                    gap: '0.75rem',
                    boxShadow: 'var(--shadow-sm)'
                  }}
                >
                  {/* Card Top */}
                  <div style={{ display: 'flex', justifyContent: 'space-between', alignItems: 'flex-start', gap: '0.5rem' }}>
                    <div>
                      <div style={{ display: 'flex', alignItems: 'center', gap: '0.5rem', flexWrap: 'wrap' }}>
                        <span style={{ fontSize: '0.95rem', fontWeight: '900', color: 'var(--text-primary)', fontFamily: 'monospace' }}>
                          {job.id}
                        </span>
                        <span className="badge badge-warning" style={{ fontSize: '0.7rem', padding: '0.15rem 0.5rem', fontWeight: '800' }}>
                          {isCutting ? '✂️ Cutting (CTL)' : '🥞 Slitting'}
                        </span>
                        <span style={{ fontSize: '0.72rem', color: 'var(--accent-secondary)', fontWeight: '700' }}>
                          {job.machine}
                        </span>
                      </div>
                      <div style={{ fontSize: '0.8rem', fontWeight: '800', color: 'var(--accent-primary)', marginTop: '0.2rem' }}>
                        Directive: {job.command}
                      </div>
                    </div>
                    <div style={{ textAlign: 'right' }}>
                      <div style={{ fontSize: '1.1rem', fontWeight: '900', color: 'var(--status-success-text)' }}>
                        {(parseFloat(job.outputWeight) || 0).toFixed(3)} MT
                      </div>
                      <span style={{ fontSize: '0.68rem', color: 'var(--text-muted)' }}>Planned Output</span>
                    </div>
                  </div>

                  {/* Submission Info */}
                  {job.createdBy && (
                    <div style={{ fontSize: '0.74rem', color: 'var(--cta-text)', fontWeight: '700', padding: '0.3rem 0.5rem', backgroundColor: 'var(--cta-bg)', borderRadius: '4px' }}>
                      👤 Prepared by Purchase: <strong>{job.createdBy.name || 'Purchase'}</strong> ({job.createdBy.role || 'Purchase'}) • {formatDate(job.createdAt)}
                    </div>
                  )}

                  {/* Specs Details */}
                  <div style={{
                    padding: '0.65rem 0.85rem',
                    borderRadius: 'var(--radius-sm)',
                    backgroundColor: 'var(--bg-surface-muted)',
                    border: '1px solid var(--border-color)',
                    display: 'grid',
                    gridTemplateColumns: 'repeat(auto-fit, minmax(140px, 1fr))',
                    gap: '0.4rem 0.8rem',
                    fontSize: '0.78rem'
                  }}>
                    <div>
                      <span style={{ color: 'var(--text-muted)', fontSize: '0.7rem', display: 'block' }}>Master Coil No</span>
                      <strong style={{ color: 'var(--text-primary)' }}>{job.coilNo}</strong>
                    </div>
                    <div>
                      <span style={{ color: 'var(--text-muted)', fontSize: '0.7rem', display: 'block' }}>Quality & Grade</span>
                      <strong style={{ color: 'var(--accent-text)' }}>{job.grade}</strong>
                    </div>
                    <div>
                      <span style={{ color: 'var(--text-muted)', fontSize: '0.7rem', display: 'block' }}>Input Dimensions</span>
                      <strong style={{ fontFamily: 'monospace', color: 'var(--text-primary)' }}>{job.thickness} × {job.width}</strong>
                    </div>
                    <div>
                      <span style={{ color: 'var(--text-muted)', fontSize: '0.7rem', display: 'block' }}>Allocated Coil Wt</span>
                      <strong style={{ color: 'var(--cta-text)' }}>{(parseFloat(job.usedCoilWeight) || 0).toFixed(3)} MT</strong>
                    </div>
                  </div>

                  {/* Cut/Slit line items breakdown */}
                  <div style={{ fontSize: '0.74rem', display: 'flex', flexDirection: 'column', gap: '0.2rem' }}>
                    <span style={{ fontSize: '0.68rem', color: 'var(--text-muted)', fontWeight: '700', textTransform: 'uppercase' }}>
                      {isCutting ? 'Planned Cut Outputs:' : 'Planned Slit Outputs:'}
                    </span>
                    {isCutting && job.cutSizes && job.cutSizes.length > 0 ? (
                      job.cutSizes.map((c, i) => (
                        <div key={i} style={{ display: 'flex', justifyContent: 'space-between', color: 'var(--text-secondary)', fontFamily: 'monospace', fontSize: '0.76rem' }}>
                          <span>• {c.numPieces} pcs @ {c.cutLength}mm</span>
                          <span style={{ color: 'var(--accent-primary)', fontWeight: '700' }}>{parseFloat(c.weight || 0).toFixed(3)} MT</span>
                        </div>
                      ))
                    ) : !isCutting && job.slitSizes && job.slitSizes.length > 0 ? (
                      job.slitSizes.map((s, i) => (
                        <div key={i} style={{ display: 'flex', justifyContent: 'space-between', color: 'var(--text-secondary)', fontFamily: 'monospace', fontSize: '0.76rem' }}>
                          <span>• {s.numSlits} slits @ {s.slitWidth}mm</span>
                          <span style={{ color: 'var(--accent-primary)', fontWeight: '700' }}>{parseFloat(s.totalWeight || 0).toFixed(3)} MT</span>
                        </div>
                      ))
                    ) : null}
                  </div>

                  {job.linkedOrder && (
                    <div style={{ fontSize: '0.73rem', color: 'var(--text-secondary)' }}>
                      Linked Order: <strong style={{ color: 'var(--accent-secondary)' }}>{job.linkedOrder}</strong>
                    </div>
                  )}

                  {parseFloat(job.pendingScrapMT) > 0 && (
                    <div style={{ fontSize: '0.73rem', color: 'var(--status-success-text)', fontWeight: '700' }}>
                      Tail-End Balance Auto-Scrap: {parseFloat(job.pendingScrapMT).toFixed(3)} MT ({(parseFloat(job.pendingScrapMT) * 1000).toFixed(0)} kg)
                    </div>
                  )}

                  {/* Action Buttons */}
                  <div style={{ display: 'flex', gap: '0.5rem', marginTop: '0.3rem', alignItems: 'center', flexWrap: 'wrap' }}>
                    {isAdmin ? (
                      <>
                        <button
                          type="button"
                          onClick={() => handleApprovePlan(job.id)}
                          className="btn btn-success"
                          style={{
                            flex: 1,
                            padding: '0.45rem 0.85rem',
                            fontSize: '0.8rem',
                            fontWeight: '800',
                            gap: '0.4rem',
                            justifyContent: 'center'
                          }}
                          title="Approve production plan for factory line execution"
                        >
                          <CheckCircle2 size={16} />
                          <span>Approve Production Plan</span>
                        </button>
                        <button
                          type="button"
                          onClick={() => handleRejectPlan(job.id)}
                          className="btn btn-outline"
                          style={{
                            padding: '0.45rem 0.75rem',
                            fontSize: '0.78rem',
                            fontWeight: '800',
                            color: 'var(--status-danger-text)',
                            borderColor: 'var(--status-danger-border)',
                            gap: '0.35rem'
                          }}
                          title="Reject this plan and restore coil stock"
                        >
                          <Trash2 size={15} />
                          <span>Reject</span>
                        </button>
                      </>
                    ) : (
                      <div style={{
                        width: '100%',
                        padding: '0.45rem 0.75rem',
                        borderRadius: 'var(--radius-sm)',
                        backgroundColor: 'var(--cta-bg)',
                        border: '1px solid var(--cta-border)',
                        color: 'var(--cta-text)',
                        fontSize: '0.78rem',
                        fontWeight: '700',
                        display: 'flex',
                        alignItems: 'center',
                        justifyContent: 'center',
                        gap: '0.4rem'
                      }}>
                        <Clock size={14} />
                        <span>Submitted to Admin for Approval</span>
                      </div>
                    )}
                  </div>
                </div>
              );
            })}
          </div>
        </div>
      )}

      {/* Main 3-Column Grid */}
      <div style={{
        display: 'grid',
        gridTemplateColumns: 'repeat(auto-fit, minmax(min(100%, 280px), 1fr))',
        gap: '1.25rem',
        alignItems: 'start'
      }}>
        {/* COLUMN 1: CREATE PRODUCTION PLANNING JOB FORM */}
        <div className="glass-card" style={{ padding: '1.25rem', display: 'flex', flexDirection: 'column', gap: '1.1rem' }}>
          <h3 style={{ fontSize: '1rem', fontWeight: '800', color: 'var(--text-primary)', display: 'flex', alignItems: 'center', gap: '0.45rem' }}>
            <Plus size={18} color="var(--accent-primary)" /> 1. Create Production Job
          </h3>

          <form onSubmit={handleAddJob} style={{ display: 'flex', flexDirection: 'column', gap: '0.95rem' }}>
            {/* PRODUCTION COMMAND / DIRECTIVE INPUT (MANDATORY) */}
            <div className="input-group" style={{ marginBottom: 0 }}>
              <label className="input-label" style={{ fontWeight: '800', color: 'var(--accent-primary)', display: 'flex', alignItems: 'center', gap: '0.4rem' }}>
                <FileText size={15} color="var(--accent-primary)" />
                <span>Production Command / Directive No. *</span>
              </label>
              <input
                type="text"
                value={productionCommandInput}
                onChange={(e) => setProductionCommandInput(e.target.value)}
                placeholder="e.g. CMD-2026-001 or Directive #45"
                className="input-field"
                style={{
                  fontWeight: '800',
                  fontFamily: 'monospace',
                  fontSize: '0.9rem',
                  borderColor: !productionCommandInput.trim() ? 'var(--status-danger-text)' : 'var(--accent-primary)',
                  backgroundColor: !productionCommandInput.trim() ? 'var(--status-danger-bg)' : 'var(--bg-input)',
                  color: !productionCommandInput.trim() ? 'var(--status-danger-text)' : 'var(--accent-text)'
                }}
                required
              />
              {!productionCommandInput.trim() ? (
                <span style={{ fontSize: '0.7rem', color: 'var(--status-danger-text)', fontWeight: '700', marginTop: '0.2rem' }}>
                  ⚠️ Specific production command directive required before production can be planned.
                </span>
              ) : (
                <span style={{ fontSize: '0.68rem', color: 'var(--text-muted)', marginTop: '0.15rem' }}>
                  Specific command code authorizing this production batch.
                </span>
              )}
            </div>

            {/* DEALER ORDER SELECTION (OPTIONAL) */}
            <div style={{
              padding: '0.85rem',
              borderRadius: 'var(--radius-sm)',
              backgroundColor: selectedOrderId ? 'var(--bg-subtle)' : 'var(--bg-surface-muted)',
              border: selectedOrderId ? '1px solid var(--bg-subtle-border)' : '1px dashed var(--border-color)',
              display: 'flex',
              flexDirection: 'column',
              gap: '0.65rem',
              transition: 'all 0.2s ease'
            }}>
              <div style={{ display: 'flex', alignItems: 'center', justifyContent: 'space-between' }}>
                <label className="input-label" style={{
                  margin: 0,
                  fontSize: '0.78rem',
                  fontWeight: '800',
                  color: selectedOrderId ? 'var(--accent-text)' : 'var(--text-secondary)',
                  display: 'flex',
                  alignItems: 'center',
                  gap: '0.4rem'
                }}>
                  <ShoppingBag size={15} color={selectedOrderId ? 'var(--accent-text)' : 'var(--text-secondary)'} />
                  <span>Select Dealer Order (Optional)</span>
                </label>

                {selectedOrderId && (
                  <button
                    type="button"
                    onClick={handleClearSelectedOrder}
                    className="btn btn-outline"
                    style={{ padding: '0.15rem 0.45rem', fontSize: '0.68rem', color: 'var(--status-danger-text)', borderColor: 'var(--status-danger-border)' }}
                    title="Clear linked order"
                  >
                    ✕ Unlink
                  </button>
                )}
              </div>

              {/* Order Dropdown */}
              <div className="input-group" style={{ marginBottom: 0 }}>
                <select
                  value={selectedOrderId}
                  onChange={(e) => handleSelectOrder(e.target.value)}
                  className="input-field"
                  style={{
                    fontSize: '0.82rem',
                    fontWeight: selectedOrderId ? '700' : 'normal',
                    backgroundColor: selectedOrderId ? 'var(--bg-subtle)' : 'var(--bg-input)',
                    borderColor: selectedOrderId ? 'var(--accent-primary)' : 'var(--border-color)',
                    color: selectedOrderId ? 'var(--text-primary)' : 'var(--text-secondary)',
                    cursor: 'pointer'
                  }}
                >
                  <option value="">-- No Order Linked (General Buffer / Stock Production) --</option>
                  {processableOrders.map(order => {
                    const totalQty = (order.items || []).reduce((sum, it) => sum + (parseFloat(it.quantity) || 0), 0);
                    const types = [...new Set((order.items || []).map(it => it.orderType || (it.name?.includes('Sheet') ? 'Sheets' : 'Slit Coils')))].join(', ');
                    return (
                      <option key={order.id} value={order.id}>
                        {order.id} — {order.customerName} ({types} • {totalQty.toFixed(1)} MT • {order.status})
                      </option>
                    );
                  })}
                </select>
              </div>

              {/* Multi-item order selector (if order has > 1 item) */}
              {currentLinkedOrder && currentLinkedOrder.items && currentLinkedOrder.items.length > 1 && (
                <div className="input-group" style={{ marginBottom: 0 }}>
                  <label className="input-label" style={{ fontSize: '0.7rem', color: 'var(--accent-secondary)' }}>
                    Order Sizes in Plan ({(directOrderBanner?.items || currentLinkedOrder.items).length} sizes):
                  </label>
                  <select
                    value={selectedOrderItemIndex}
                    onChange={(e) => {
                      const val = e.target.value;
                      if (val === 'all') {
                        handleSelectOrderItem('all');
                      } else {
                        handleSelectOrderItem(parseInt(val) || 0);
                      }
                    }}
                    className="input-field"
                    style={{ fontSize: '0.78rem', padding: '0.35rem 0.5rem', cursor: 'pointer', fontWeight: '700' }}
                  >
                    <option value="all">
                      ⚡ ALL SIZES INCLUDED ({(directOrderBanner?.items || currentLinkedOrder.items).length} sizes in Production Plan)
                    </option>
                    {(directOrderBanner?.items || currentLinkedOrder.items).map((item, idx) => (
                      <option key={idx} value={idx}>
                        Only Size #{idx + 1}: [{item.sku || getOrderLineItemSKU(item)}] {item.name || item.orderType} — {item.pendingQuantity !== undefined ? `Pending: ${item.pendingQuantity} MT` : `${item.quantity} MT`} ({item.thickness || ''} {item.width ? `× ${item.width}` : ''} {item.length ? `× ${item.length}` : ''})
                      </option>
                    ))}
                  </select>
                </div>
              )}

              {/* Linked Order Specs Card */}
              {currentLinkedOrder && (
                <div style={{
                  padding: '0.65rem 0.85rem',
                  backgroundColor: 'var(--status-success-bg)',
                  border: '1px solid var(--status-success-border)',
                  borderRadius: 'var(--radius-sm)',
                  fontSize: '0.75rem',
                  display: 'flex',
                  flexDirection: 'column',
                  gap: '0.4rem'
                }}>
                  <div style={{ display: 'flex', justifyContent: 'space-between', alignItems: 'center' }}>
                    <span style={{ color: 'var(--status-success-text)', fontWeight: '800', display: 'flex', alignItems: 'center', gap: '0.3rem' }}>
                      <CheckCircle2 size={13} color="var(--status-success-text)" />
                      Linked to {currentLinkedOrder.customerName}
                    </span>
                    <span className="badge badge-success" style={{ fontSize: '0.68rem', padding: '0.15rem 0.4rem' }}>
                      {currentLinkedOrder.status}
                    </span>
                  </div>
                  {selectedOrderItemIndex === 'all' ? (
                    <div style={{ color: 'var(--text-secondary)', fontSize: '0.72rem' }}>
                      Loaded Sizes: <strong style={{ color: 'var(--text-primary)' }}>{(directOrderBanner?.items || currentLinkedOrder.items || []).length} Order Sizes</strong>
                      {' '}• Total Planned: <strong style={{ color: 'var(--status-success-text)' }}>{(directOrderBanner?.items || currentLinkedOrder.items || []).reduce((s, i) => s + (parseFloat(i.pendingQuantity || i.quantity) || 0), 0).toFixed(3)} MT</strong>
                    </div>
                  ) : (
                    currentLinkedOrderItem && (
                      <div style={{ color: 'var(--text-secondary)', fontSize: '0.72rem' }}>
                        Item: <strong style={{ color: 'var(--text-primary)' }}>{currentLinkedOrderItem.name || currentLinkedOrderItem.orderType}</strong> ({currentLinkedOrderItem.pendingQuantity !== undefined ? `Pending: ${currentLinkedOrderItem.pendingQuantity} MT` : `${currentLinkedOrderItem.quantity} MT`})
                        • SKU: <strong style={{ color: 'var(--accent-text)', fontFamily: 'monospace' }}>{currentLinkedOrderItem.sku || getOrderLineItemSKU(currentLinkedOrderItem)}</strong>
                        {currentLinkedOrderItem.grade && <> • Grade: <strong style={{ color: 'var(--accent-text)' }}>{currentLinkedOrderItem.grade}</strong></>}
                      </div>
                    )
                  )}
                  <div style={{
                    fontSize: '0.7rem',
                    color: 'var(--status-success-text)',
                    fontWeight: '700',
                    paddingTop: '0.2rem',
                    borderTop: '1px dashed var(--status-success-border)',
                    display: 'flex',
                    alignItems: 'center',
                    gap: '0.35rem'
                  }}>
                    <Sparkles size={12} />
                    <span>
                      {selectedOrderItemIndex === 'all'
                        ? `All ${(directOrderBanner?.items || currentLinkedOrder.items || []).length} ordered sizes loaded into production plan rows below!`
                        : `Size #${(parseInt(selectedOrderItemIndex) || 0) + 1} loaded in plan. Select 'ALL SIZES INCLUDED' to load all sizes.`}
                    </span>
                  </div>
                </div>
              )}
            </div>

            {/* Processing Method Selector */}
            <div className="input-group">
              <label className="input-label">Select Processing Line *</label>
              <div style={{ display: 'grid', gridTemplateColumns: '1fr 1fr', gap: '0.4rem' }}>
                <button
                  type="button"
                  onClick={() => setProcessingType('Cutting')}
                  className={`btn ${processingType === 'Cutting' ? 'btn-primary' : 'btn-outline'}`}
                  style={{ display: 'flex', alignItems: 'center', justifyContent: 'center', gap: '0.35rem', padding: '0.5rem 0.4rem', fontSize: '0.8rem' }}
                >
                  <Scissors size={15} />
                  <span className="hide-mobile">Cutting (CTL Sheets)</span>
                  <span className="show-mobile">Cutting</span>
                </button>
                <button
                  type="button"
                  onClick={() => setProcessingType('Slitting')}
                  className={`btn ${processingType === 'Slitting' ? 'btn-primary' : 'btn-outline'}`}
                  style={{ display: 'flex', alignItems: 'center', justifyContent: 'center', gap: '0.35rem', padding: '0.5rem 0.4rem', fontSize: '0.8rem' }}
                >
                  <Layers size={15} />
                  <span className="hide-mobile">Slitting (Slit Coils)</span>
                  <span className="show-mobile">Slitting</span>
                </button>
              </div>

              {/* CTL Cutting Machine Selection (Requirement 9: Machine 1, 3, 4) */}
              {processingType === 'Cutting' && (
                <div style={{ marginTop: '0.65rem' }}>
                  <label className="input-label" style={{ fontSize: '0.74rem', color: 'var(--accent-primary)', fontWeight: '800', marginBottom: '0.35rem' }}>
                    Select CTL Machine *
                  </label>
                  <div style={{ display: 'grid', gridTemplateColumns: 'repeat(3, 1fr)', gap: '0.45rem' }}>
                    {['Machine 1', 'Machine 3', 'Machine 4'].map(m => (
                      <button
                        key={m}
                        type="button"
                        onClick={() => setCtlMachine(m)}
                        className={`btn ${ctlMachine === m ? 'btn-primary' : 'btn-outline'}`}
                        style={{
                          padding: '0.42rem 0.3rem',
                          fontSize: '0.78rem',
                          fontWeight: '800',
                          justifyContent: 'center',
                          gap: '0.3rem'
                        }}
                      >
                        ⚙️ {m}
                      </button>
                    ))}
                  </div>
                </div>
              )}
            </div>

            {/* Master Coil Number Input & Master Coil Weight Grid */}
            {(() => {
              const matchedExistingCoil = availableKCoils.find(c => c.id === selectedCoilId || c.coilNo?.toLowerCase() === typedCoilNo.trim().toLowerCase());
              const isCoilLocked = Boolean(matchedExistingCoil);

              return (
                <div style={{ display: 'grid', gridTemplateColumns: 'repeat(auto-fit, minmax(130px, 1fr))', gap: '0.75rem', alignItems: 'end' }}>
                  <div className="input-group" style={{ marginBottom: 0 }}>
                    <label className="input-label" style={{ color: 'var(--accent-secondary)', height: '1.4rem', display: 'flex', alignItems: 'center', margin: 0, whiteSpace: 'nowrap' }}>
                      Type / Select K Coil No *
                    </label>
                    <input
                      type="text"
                      list="planning-master-coils-list"
                      value={typedCoilNo}
                      onChange={(e) => handleCoilInputChange(e.target.value)}
                      placeholder="e.g. K-3183"
                      className="input-field"
                      style={{ fontWeight: '700', fontFamily: 'monospace', color: 'var(--accent-primary)', fontSize: '0.95rem', height: '38px' }}
                      required
                    />
                    <datalist id="planning-master-coils-list">
                      {availableKCoils.map(c => (
                        <option key={c.id} value={c.coilNo} />
                      ))}
                    </datalist>
                  </div>

                  {/* MASTER COIL WEIGHT INPUT - PERFECTLY ALIGNED & LOCKED WHEN PICKING EXISTING COIL */}
                  <div className="input-group" style={{ marginBottom: 0 }}>
                    <label className="input-label" style={{ color: isCoilLocked ? 'var(--cta-text)' : 'var(--accent-text)', height: '1.4rem', display: 'flex', alignItems: 'center', gap: '0.3rem', margin: 0, whiteSpace: 'nowrap' }}>
                      <span>Master Coil Wt (MT)</span>
                      {isCoilLocked && <span style={{ fontSize: '0.7rem', fontWeight: '800' }}>🔒</span>}
                    </label>
                    <input
                      type="number"
                      step="0.001"
                      min="0.001"
                      value={masterCoilWeightInput}
                      onChange={(e) => !isCoilLocked && handleMasterCoilWeightInputChange(e.target.value)}
                      readOnly={isCoilLocked}
                      disabled={isCoilLocked}
                      placeholder="e.g. 25.0"
                      className="input-field"
                      style={{
                        fontWeight: '800',
                        height: '38px',
                        backgroundColor: isCoilLocked ? 'var(--cta-bg)' : 'var(--bg-input)',
                        border: isCoilLocked ? '1px solid var(--cta-border)' : '1px solid var(--border-color)',
                        color: isCoilLocked ? 'var(--cta-text)' : 'var(--text-primary)',
                        cursor: isCoilLocked ? 'not-allowed' : 'text'
                      }}
                      title={isCoilLocked ? "Weight is locked to picked Master Coil stock balance" : "Enter master coil weight"}
                      required
                    />
                  </div>
                </div>
              );
            })()}

            {/* AUTO-PICKED COIL SPECIFICATIONS DISPLAY & LIVE STOCK WARNING BANNER */}
            {(() => {
              const masterProd = products.find(p => p.id === selectedCoil.id || p.coilNo === coilNoDisplay);
              const availStock = masterProd ? parseFloat(masterProd.quantity) : parseFloat(masterCoilWeightInput) || 0;
              const reqWeight = processingType === 'Cutting' ? totalCuttingWeight : totalSlittingWeightMT;
              const isExceeded = reqWeight > availStock;

              return (
                <div style={{ display: 'flex', flexDirection: 'column', gap: '0.5rem' }}>
                  <div style={{
                    padding: '0.7rem 0.85rem',
                    backgroundColor: 'var(--bg-subtle)',
                    border: '1px solid var(--bg-subtle-border)',
                    borderRadius: 'var(--radius-sm)',
                    display: 'grid',
                    gridTemplateColumns: 'repeat(2, 1fr)',
                    gap: '0.4rem',
                    fontSize: '0.78rem'
                  }}>
                    <div>
                      <span style={{ color: 'var(--text-muted)' }}>Thk:</span>{' '}
                      <strong style={{ color: 'var(--text-primary)' }}>{coilThickness} mm</strong>
                    </div>
                    <div>
                      <span style={{ color: 'var(--text-muted)' }}>Width:</span>{' '}
                      <strong style={{ color: 'var(--text-primary)' }}>{coilWidth} mm</strong>
                    </div>
                    <div>
                      <span style={{ color: 'var(--text-muted)' }}>Grade:</span>{' '}
                      <strong style={{ color: 'var(--accent-text)' }}>{coilGrade}</strong>
                    </div>
                    <div>
                      <span style={{ color: 'var(--text-muted)' }}>Stock:</span>{' '}
                      <strong style={{ color: availStock > 0 ? 'var(--status-success-text)' : 'var(--status-danger-text)' }}>{availStock.toFixed(3)} MT</strong>
                    </div>
                  </div>

                  {isExceeded && (
                    <div style={{
                      padding: '0.55rem 0.75rem',
                      backgroundColor: 'var(--status-danger-bg)',
                      border: '1px solid var(--status-danger-border)',
                      borderRadius: 'var(--radius-sm)',
                      fontSize: '0.75rem',
                      color: 'var(--status-danger-text)',
                      fontWeight: '700',
                      display: 'flex',
                      alignItems: 'center',
                      gap: '0.4rem'
                    }}>
                      <AlertCircle size={15} />
                      <span>
                        ⚠️ Exceeds coil stock ({availStock.toFixed(3)} MT)! Job blocked.
                      </span>
                    </div>
                  )}
                </div>
              );
            })()}

            {/* COIL WEIGHT OPTION & SAME AS MASTER COIL CHECKBOX */}
            <div style={{
              padding: '0.75rem 0.85rem',
              borderRadius: 'var(--radius-sm)',
              backgroundColor: 'var(--bg-surface-muted)',
              border: '1px solid var(--border-color)',
              display: 'flex',
              flexDirection: 'column',
              gap: '0.6rem'
            }}>
              <div style={{ display: 'flex', alignItems: 'center', justifyContent: 'space-between' }}>
                <label style={{
                  fontSize: '0.78rem',
                  fontWeight: '800',
                  color: 'var(--text-primary)',
                  display: 'flex',
                  alignItems: 'center',
                  gap: '0.45rem',
                  cursor: 'pointer'
                }}>
                  <input
                    type="checkbox"
                    checked={isSameAsMasterCoil}
                    onChange={(e) => {
                      const checked = e.target.checked;
                      setIsSameAsMasterCoil(checked);
                      if (checked) {
                        setCustomCoilWeightInput(masterCoilWeightInput.toString());
                      }
                    }}
                    style={{ width: '16px', height: '16px', accentColor: 'var(--accent-primary)', cursor: 'pointer' }}
                  />
                  <span>Same as Master Coil Weight</span>
                </label>

                <span style={{ fontSize: '0.7rem', color: isSameAsMasterCoil ? 'var(--status-success-text)' : 'var(--cta-text)', fontWeight: '800' }}>
                  {isSameAsMasterCoil ? '⚡ Full Coil Weight' : '✂️ Custom Used Weight'}
                </span>
              </div>

              <div className="input-group" style={{ marginBottom: 0 }}>
                <label className="input-label" style={{ fontSize: '0.72rem', color: 'var(--text-secondary)' }}>
                  {isSameAsMasterCoil ? 'Process Coil Weight (Same as Master Coil) *' : 'Custom Used Weight of Coil to Subtract (MT) *'}
                </label>
                <input
                  type="number"
                  step="0.001"
                  min="0.001"
                  value={isSameAsMasterCoil ? masterCoilWeightInput : customCoilWeightInput}
                  onChange={(e) => {
                    if (!isSameAsMasterCoil) {
                      setCustomCoilWeightInput(e.target.value);
                    }
                  }}
                  readOnly={isSameAsMasterCoil}
                  disabled={isSameAsMasterCoil}
                  placeholder="Enter weight in MT (e.g. 10.5)"
                  className="input-field"
                  style={{
                    fontWeight: '800',
                    fontSize: '0.85rem',
                    backgroundColor: isSameAsMasterCoil ? 'var(--status-success-bg)' : 'var(--bg-input)',
                    borderColor: isSameAsMasterCoil ? 'var(--status-success-border)' : 'var(--border-color)',
                    color: isSameAsMasterCoil ? 'var(--status-success-text)' : 'var(--accent-text)',
                    cursor: isSameAsMasterCoil ? 'not-allowed' : 'text'
                  }}
                  required
                />
              </div>
            </div>

            {/* MULTI-SIZE CUTTING FORM PARAMETERS */}
            {processingType === 'Cutting' ? (
              <div style={{ display: 'flex', flexDirection: 'column', gap: '0.6rem' }}>
                <div style={{ display: 'flex', justifyContent: 'space-between', alignItems: 'center' }}>
                  <span style={{ fontSize: '0.8rem', fontWeight: '800', color: 'var(--text-primary)' }}>
                    Sheet Cut Length Rows ({cutSizeRows.length})
                  </span>
                  <button
                    type="button"
                    onClick={handleAddCutSizeRow}
                    className="btn btn-outline"
                    style={{ padding: '0.25rem 0.55rem', fontSize: '0.73rem', gap: '0.25rem' }}
                  >
                    <Plus size={13} /> Add Cut Length
                  </button>
                </div>

                <div style={{ display: 'flex', flexDirection: 'column', gap: '0.5rem' }}>
                  {cutSizeRows.map((row, idx) => {
                    const singleWt = calculateSingleSheetWeightMT(coilThickness, coilWidth, row.cutLength);
                    const sizeStr = `${coilThickness}mm x ${coilWidth}mm x ${row.cutLength || '0'}mm`;

                    return (
                      <div 
                        key={row.id}
                        style={{
                          padding: '0.6rem',
                          borderRadius: 'var(--radius-sm)',
                          backgroundColor: row.isFromOrder ? 'var(--bg-subtle)' : 'var(--bg-surface-muted)',
                          border: row.isFromOrder ? '1px solid var(--bg-subtle-border)' : '1px solid var(--border-color)',
                          display: 'flex',
                          flexDirection: 'column',
                          gap: '0.5rem'
                        }}
                      >
                        <div style={{ display: 'flex', alignItems: 'center', justifyContent: 'space-between' }}>
                          <span style={{ fontSize: '0.75rem', fontWeight: '800', color: row.isFromOrder ? 'var(--accent-primary)' : 'var(--accent-secondary)', display: 'flex', alignItems: 'center', gap: '0.35rem', flexWrap: 'wrap' }}>
                            {row.isFromOrder ? (
                              <>
                                <span className="badge badge-primary" style={{ fontSize: '0.65rem', padding: '0.1rem 0.4rem' }}>
                                  📦 Ordered Size
                                </span>
                                <span style={{ fontFamily: 'monospace' }}>{sizeStr}</span>
                              </>
                            ) : (
                              <>
                                <span>Cut Size #{idx + 1}</span>
                                {selectedOrderId && (
                                  <span className="badge badge-info" style={{ fontSize: '0.65rem', padding: '0.1rem 0.35rem' }}>
                                    + Extra Custom
                                  </span>
                                )}
                                <span style={{ fontFamily: 'monospace' }}>— {sizeStr}</span>
                              </>
                            )}
                          </span>

                          {cutSizeRows.length > 1 && (
                            <button
                              type="button"
                              onClick={() => handleRemoveCutSizeRow(row.id)}
                              className="btn btn-danger"
                              style={{ padding: '0.2rem 0.4rem', fontSize: '0.7rem' }}
                              title="Remove cut size row"
                            >
                              <Trash2 size={13} />
                            </button>
                          )}
                        </div>

                        <div style={{ display: 'grid', gridTemplateColumns: '1fr 1fr 1fr', gap: '0.4rem', alignItems: 'end' }}>
                          <div className="input-group">
                            <label className="input-label" style={{ fontSize: '0.7rem' }}>Cut (mm) *</label>
                            <input
                              type="number"
                              value={row.cutLength}
                              onChange={(e) => handleCutSizeRowChange(row.id, 'cutLength', e.target.value)}
                              placeholder="e.g. 2500"
                              className="input-field"
                              style={{ fontSize: '0.75rem', padding: '0.3rem 0.4rem' }}
                              required
                            />
                          </div>

                          <div className="input-group">
                            <label className="input-label" style={{ fontSize: '0.7rem', color: 'var(--accent-primary)' }}>
                              Pcs
                            </label>
                            <input
                              type="number"
                              min="1"
                              value={row.numPieces}
                              onChange={(e) => handleCutSizeRowChange(row.id, 'numPieces', e.target.value)}
                              placeholder="e.g. 100"
                              className="input-field"
                              style={{ fontSize: '0.75rem', padding: '0.3rem 0.4rem', fontWeight: '700', color: 'var(--accent-text)' }}
                            />
                          </div>

                          <div className="input-group">
                            <label className="input-label" style={{ fontSize: '0.7rem', color: 'var(--status-success-text)' }}>
                              Wt (MT)
                            </label>
                            <input
                              type="number"
                              step="0.001"
                              min="0.001"
                              value={row.weight}
                              onChange={(e) => handleCutSizeRowChange(row.id, 'weight', e.target.value)}
                              placeholder="e.g. 7.359"
                              className="input-field"
                              style={{ fontSize: '0.75rem', padding: '0.3rem 0.4rem', fontWeight: '800', color: 'var(--status-success-text)' }}
                            />
                          </div>
                        </div>
                      </div>
                    );
                  })}
                </div>

                {/* OPTION: AUTO-SCRAP (< 0.2 MT ON FULL COIL) OR PROCESS BALANCE COIL IN A SINGLE SIZE */}
                {isCuttingAutoScrap ? (
                  renderAutoScrapNotice(
                    balanceCoilWeightMT,
                    `Planned: ${totalCuttingWeight.toFixed(3)} MT / Coil: ${activeUsedCoilWeightMT.toFixed(3)} MT`
                  )
                ) : balanceCoilWeightMT > 0.001 && (
                  <div style={{
                    padding: '0.75rem 0.9rem',
                    backgroundColor: 'var(--cta-bg)',
                    border: '1.5px dashed var(--cta-border)',
                    borderRadius: 'var(--radius-sm)',
                    display: 'flex',
                    flexDirection: 'column',
                    gap: '0.5rem'
                  }}>
                    <div style={{ display: 'flex', alignItems: 'center', justifyContent: 'space-between', flexWrap: 'wrap', gap: '0.4rem' }}>
                      <span style={{ fontSize: '0.78rem', fontWeight: '800', color: 'var(--cta-text)', display: 'flex', alignItems: 'center', gap: '0.35rem' }}>
                        <Sparkles size={14} /> Balance Coil Remaining: <strong>{balanceCoilWeightMT.toFixed(3)} MT</strong>
                      </span>
                      <span style={{ fontSize: '0.7rem', color: 'var(--text-muted)' }}>
                        Planned: {totalCuttingWeight.toFixed(3)} MT / Available: {activeUsedCoilWeightMT.toFixed(3)} MT
                      </span>
                    </div>

                    <div style={{ display: 'flex', alignItems: 'center', justifyContent: 'space-between', flexWrap: 'wrap', gap: '0.5rem' }}>
                      <div style={{ display: 'flex', alignItems: 'center', gap: '0.4rem' }}>
                        <label style={{ fontSize: '0.74rem', fontWeight: '700', color: 'var(--text-secondary)' }}>
                          Single Cut Length:
                        </label>
                        <input
                          type="number"
                          value={balanceCutLengthInput}
                          onChange={(e) => setBalanceCutLengthInput(e.target.value)}
                          placeholder="Length"
                          style={{
                            width: '85px',
                            padding: '0.25rem 0.45rem',
                            fontSize: '0.75rem',
                            borderRadius: 'var(--radius-sm)',
                            border: '1px solid var(--border-color)',
                            backgroundColor: 'var(--bg-input)',
                            color: 'var(--text-primary)',
                            fontWeight: '700'
                          }}
                        />
                        <span style={{ fontSize: '0.72rem', color: 'var(--text-muted)' }}>mm</span>
                      </div>

                      <button
                        type="button"
                        onClick={handleProcessBalanceCoilSingleSize}
                        className="btn btn-cta"
                        style={{
                          padding: '0.32rem 0.75rem',
                          fontSize: '0.75rem',
                          fontWeight: '800',
                          gap: '0.3rem',
                          cursor: 'pointer'
                        }}
                      >
                        <Plus size={13} />
                        <span>Process Balance ({balanceCoilWeightMT.toFixed(3)} MT) in Single Size</span>
                      </button>
                    </div>
                  </div>
                )}

                {/* TOTAL SUMMARY BADGE */}
                <div style={{ 
                  display: 'flex', 
                  alignItems: 'center', 
                  justifyContent: 'space-between',
                  padding: '0.6rem 0.85rem',
                  backgroundColor: 'var(--status-success-bg)',
                  borderRadius: 'var(--radius-sm)',
                  border: '1px solid var(--status-success-border)',
                  fontSize: '0.82rem',
                  flexWrap: 'wrap',
                  gap: '0.4rem'
                }}>
                  <div>
                    Total Output: <strong style={{ color: 'var(--accent-text)' }}>{totalCuttingPieces} Sheets</strong> ({cutSizeRows.length} Size Cuts)
                  </div>
                  <div>
                    Total Weight: <strong style={{ color: 'var(--status-success-text)', fontSize: '1rem', fontWeight: '800' }}>{totalCuttingWeight.toFixed(3)} MT</strong>
                  </div>
                </div>
              </div>
            ) : (
              /* MULTI-SIZE SLITTING FORM PARAMETERS WITH + ADD SIZE BUTTON */
              <div style={{
                padding: '1rem',
                backgroundColor: 'var(--bg-input)',
                borderRadius: 'var(--radius-md)',
                display: 'flex',
                flexDirection: 'column',
                gap: '1rem'
              }}>
                <div style={{ display: 'flex', alignItems: 'center', justifyContent: 'space-between' }}>
                  <label className="input-label" style={{ margin: 0, color: 'var(--text-primary)', fontWeight: '800' }}>
                    Slit Size Patterns to Produce from Master Coil
                  </label>

                  <button
                    type="button"
                    onClick={handleAddSlitSizeRow}
                    className="btn btn-secondary"
                    style={{ padding: '0.3rem 0.6rem', fontSize: '0.75rem' }}
                  >
                    + Add Size
                  </button>
                </div>

                {/* SLIT SIZE ROWS */}
                <div style={{ display: 'flex', flexDirection: 'column', gap: '0.75rem' }}>
                  {slitSizeRows.map((row, idx) => {
                    const rowSlits = parseInt(row.numSlits) || 0;
                    const rowWidth = parseFloat(row.slitWidth) || 0;
                    const rowTotalWidth = rowSlits * rowWidth;
                    const sizeStr = `${coilThickness}mm x ${rowWidth}mm x ${rowSlits} slits`;

                    return (
                      <div 
                        key={row.id}
                        style={{
                          padding: '0.75rem',
                          borderRadius: 'var(--radius-sm)',
                          backgroundColor: row.isFromOrder ? 'var(--bg-subtle)' : 'var(--bg-surface-muted)',
                          border: row.isFromOrder ? '1px solid var(--bg-subtle-border)' : '1px solid var(--border-color)',
                          display: 'flex',
                          flexDirection: 'column',
                          gap: '0.6rem'
                        }}
                      >
                        <div style={{ display: 'flex', alignItems: 'center', justifyContent: 'space-between' }}>
                          <span style={{ fontSize: '0.75rem', fontWeight: '800', color: row.isFromOrder ? 'var(--accent-primary)' : 'var(--accent-secondary)', display: 'flex', alignItems: 'center', gap: '0.35rem', flexWrap: 'wrap' }}>
                            {row.isFromOrder ? (
                              <>
                                <span className="badge badge-primary" style={{ fontSize: '0.65rem', padding: '0.1rem 0.4rem' }}>
                                  📦 Ordered Pattern
                                </span>
                                <span style={{ fontFamily: 'monospace' }}>{sizeStr}</span> (Total: {rowTotalWidth}mm)
                              </>
                            ) : (
                              <>
                                <span>Slit Pattern #{idx + 1}</span>
                                {selectedOrderId && (
                                  <span className="badge badge-info" style={{ fontSize: '0.65rem', padding: '0.1rem 0.35rem' }}>
                                    + Extra Custom
                                  </span>
                                )}
                                <span style={{ fontFamily: 'monospace' }}>— {sizeStr}</span> (Total: {rowTotalWidth}mm)
                              </>
                            )}
                          </span>

                          {slitSizeRows.length > 1 && (
                            <button
                              type="button"
                              onClick={() => handleRemoveSlitSizeRow(row.id)}
                              className="btn btn-danger"
                              style={{ padding: '0.25rem 0.45rem', fontSize: '0.7rem' }}
                              title="Remove slit pattern row"
                            >
                              <Trash2 size={13} />
                            </button>
                          )}
                        </div>

                        <div style={{ display: 'grid', gridTemplateColumns: 'repeat(auto-fit, minmax(100px, 1fr))', gap: '0.5rem', alignItems: 'end' }}>
                          <div className="input-group">
                            <label className="input-label" style={{ fontSize: '0.7rem', color: 'var(--accent-primary)' }}>No. of Slits *</label>
                            <input
                              type="number"
                              min="1"
                              value={row.numSlits}
                              onChange={(e) => handleSlitSizeRowChange(row.id, 'numSlits', e.target.value)}
                              placeholder="e.g. 6"
                              className="input-field"
                              style={{ fontWeight: '700', color: 'var(--accent-primary)' }}
                              required
                            />
                          </div>

                          <div className="input-group">
                            <label className="input-label" style={{ fontSize: '0.7rem' }}>Slit Width (mm) *</label>
                            <input
                              type="number"
                              value={row.slitWidth}
                              onChange={(e) => handleSlitSizeRowChange(row.id, 'slitWidth', e.target.value)}
                              placeholder="e.g. 150"
                              className="input-field"
                              required
                            />
                          </div>

                          <div className="input-group">
                            <label className="input-label" style={{ fontSize: '0.7rem', color: 'var(--cta-text)' }}>No. of Parts *</label>
                            <input
                              type="number"
                              min="1"
                              value={row.numParts || '1'}
                              onChange={(e) => handleSlitSizeRowChange(row.id, 'numParts', e.target.value)}
                              placeholder="e.g. 1"
                              className="input-field"
                              style={{ fontWeight: '700', color: 'var(--cta-text)' }}
                              required
                            />
                          </div>
                        </div>

                        {/* NO OF PIECES & SLIT COIL WEIGHT & TOTAL WEIGHT */}
                        {(() => {
                          const slits = parseInt(row.numSlits) || 0;
                          const parts = Math.max(1, parseInt(row.numParts) || 1);
                          const pieces = slits * parts;
                          const slitWeight = row.weightPerSlit ? parseFloat(row.weightPerSlit) : 0;
                          return (
                            <div style={{ display: 'grid', gridTemplateColumns: 'repeat(auto-fit, minmax(130px, 1fr))', gap: '0.5rem', alignItems: 'end' }}>
                              <div className="input-group">
                                <label className="input-label" style={{ fontSize: '0.7rem', color: 'var(--accent-text)' }}>
                                  No. of Pieces 🔒
                                </label>
                                <input
                                  type="text"
                                  value={pieces > 0 ? pieces : '—'}
                                  readOnly disabled
                                  className="input-field"
                                  style={{ fontWeight: '800', color: 'var(--accent-text)', backgroundColor: 'var(--bg-subtle)', border: '1px solid var(--bg-subtle-border)', cursor: 'not-allowed' }}
                                />
                                <span style={{ fontSize: '0.67rem', color: 'var(--text-muted)' }}>= No. of Slits × No. of Parts</span>
                              </div>

                              <div className="input-group">
                                <label className="input-label" style={{ fontSize: '0.7rem', color: 'var(--accent-text)' }}>
                                  Slit Coil Weight (MT) 🔒
                                </label>
                                <input
                                  type="text"
                                  value={slitWeight > 0 ? slitWeight.toFixed(4) : (row.weightPerSlit || '—')}
                                  readOnly disabled
                                  className="input-field"
                                  style={{
                                    fontWeight: '800',
                                    color: 'var(--accent-text)',
                                    backgroundColor: 'var(--bg-subtle)',
                                    border: '1px solid var(--bg-subtle-border)',
                                    cursor: 'not-allowed'
                                  }}
                                />
                                <span style={{ fontSize: '0.67rem', color: 'var(--text-muted)' }}>= ((Master Wt / Width) × Slit W) / Parts</span>
                              </div>

                              <div className="input-group">
                                <label className="input-label" style={{ fontSize: '0.7rem', color: 'var(--status-success-text)' }}>Total Wt (MT) *</label>
                                <input
                                  type="number"
                                  step="0.001"
                                  min="0.001"
                                  value={row.totalWeight}
                                  onChange={(e) => handleSlitSizeRowChange(row.id, 'totalWeight', e.target.value)}
                                  placeholder="auto-calculated"
                                  className="input-field"
                                  style={{ fontWeight: '800', color: 'var(--status-success-text)' }}
                                  required
                                />
                                <span style={{ fontSize: '0.67rem', color: 'var(--text-muted)' }}>= Slit Coil Wt × No. of Pieces</span>
                              </div>
                            </div>
                          );
                        })()}
                      </div>
                    );
                  })}
                </div>

                {/* OPTION: AUTO-SCRAP (< 0.2 MT ON FULL COIL) OR PROCESS BALANCE WIDTH IN A SINGLE SLIT */}
                {isSlittingAutoScrap ? (
                  renderAutoScrapNotice(
                    balanceSlitWeightMT,
                    `Slitting: ${totalSlittingWidthMm}mm / ${coilWidth}mm • Planned: ${totalSlittingWeightMT.toFixed(3)} MT`
                  )
                ) : balanceSlitWidthMm > 0 && (
                  <div style={{
                    padding: '0.65rem 0.85rem',
                    backgroundColor: 'var(--cta-bg)',
                    border: '1.5px dashed var(--cta-border)',
                    borderRadius: 'var(--radius-sm)',
                    display: 'flex',
                    alignItems: 'center',
                    justifyContent: 'space-between',
                    flexWrap: 'wrap',
                    gap: '0.5rem'
                  }}>
                    <div>
                      <span style={{ fontSize: '0.78rem', fontWeight: '800', color: 'var(--cta-text)', display: 'flex', alignItems: 'center', gap: '0.35rem' }}>
                        <Sparkles size={14} /> Balance Coil Width Remaining: <strong>{balanceSlitWidthMm} mm</strong>
                      </span>
                      <span style={{ fontSize: '0.7rem', color: 'var(--text-muted)' }}>
                        Master Coil Width: {coilWidth}mm • Used: {totalSlittingWidthMm}mm
                      </span>
                    </div>

                    <button
                      type="button"
                      onClick={handleProcessBalanceSlitSingleSize}
                      className="btn btn-cta"
                      style={{
                        padding: '0.32rem 0.75rem',
                        fontSize: '0.75rem',
                        fontWeight: '800',
                        gap: '0.3rem',
                        cursor: 'pointer'
                      }}
                    >
                      <Plus size={13} />
                      <span>Process Balance ({balanceSlitWidthMm}mm) as Single Slit</span>
                    </button>
                  </div>
                )}

                <div style={{
                  padding: '0.55rem 0.75rem',
                  backgroundColor: 'var(--bg-subtle)',
                  borderRadius: 'var(--radius-sm)',
                  border: '1px solid var(--bg-subtle-border)',
                  fontSize: '0.78rem',
                  display: 'flex',
                  justifyContent: 'space-between',
                  alignItems: 'center'
                }}>
                  <span>Slitting Width: {totalSlittingWidthMm}mm (Scrap: {sideTrimScrapMm}mm)</span>
                  <strong style={{ color: 'var(--status-success-text)', fontSize: '0.9rem' }}>{totalSlittingWeightMT.toFixed(3)} MT</strong>
                </div>
              </div>
            )}

            {isAdmin || isManager ? (
              <button type="submit" className="btn btn-primary" style={{ marginTop: '0.3rem', padding: '0.55rem 1rem' }}>
                <Sparkles size={16} />
                <span>{isAdmin ? 'Rank Priority & Add Job' : 'Submit Production Plan for Admin Approval'}</span>
              </button>
            ) : (
              <div style={{
                padding: '0.6rem 0.9rem',
                borderRadius: 'var(--radius-md)',
                backgroundColor: 'var(--status-info-bg)',
                border: '1px solid var(--status-info-border)',
                color: 'var(--status-info-text)',
                fontSize: '0.8rem',
                fontWeight: '600',
                display: 'flex',
                alignItems: 'center',
                justifyContent: 'center',
                gap: '0.45rem',
                marginTop: '0.3rem'
              }}>
                <Eye size={15} />
                <span>Adding Planning Jobs Disabled (Sales)</span>
              </div>
            )}
          </form>
        </div>

        {/* COLUMN 2: PRIORITY QUEUE + LIVE EXECUTION SEQUENCE STACKED BELOW */}
        <div style={{ display: 'flex', flexDirection: 'column', gap: '1.25rem' }}>
          {/* 2. PRIORITY PLANNING QUEUE */}
          {(() => {
            const queuedJobs = getSortedQueuedJobs(lineViewTab);

            return (
              <div className="glass-card" style={{ padding: '1.25rem', display: 'flex', flexDirection: 'column', gap: '1.1rem' }}>
                <div style={{ display: 'flex', alignItems: 'center', justifyContent: 'space-between', flexWrap: 'wrap', gap: '0.5rem' }}>
                  <h3 style={{ fontSize: '1rem', fontWeight: '800', color: 'var(--text-primary)', display: 'flex', alignItems: 'center', gap: '0.45rem' }}>
                    <Clock size={18} color="var(--accent-secondary)" /> 2. Priority Queue ({queuedJobs.length})
                  </h3>
                  
                  {/* Line View Switcher & Print Plan Button */}
                  <div style={{ display: 'flex', gap: '0.4rem', alignItems: 'center' }}>
                    <button
                      type="button"
                      onClick={() => setIsPrintModalOpen(true)}
                      className="btn btn-outline"
                      title="Print Priority Production Plan"
                      style={{
                        padding: '0.25rem 0.6rem',
                        fontSize: '0.72rem',
                        fontWeight: '800',
                        gap: '0.3rem',
                        color: 'var(--accent-primary)',
                        borderColor: 'var(--accent-glow)',
                        backgroundColor: 'var(--bg-subtle)'
                      }}
                    >
                      <Printer size={13} /> Print Plan
                    </button>

                    <button
                      type="button"
                      onClick={() => setLineViewTab('Cutting')}
                      className={`btn ${lineViewTab === 'Cutting' ? 'btn-primary' : 'btn-outline'}`}
                      style={{ padding: '0.25rem 0.55rem', fontSize: '0.72rem', fontWeight: '800', gap: '0.25rem' }}
                    >
                      <Scissors size={12} /> Cutting Line
                    </button>
                    <button
                      type="button"
                      onClick={() => setLineViewTab('Slitting')}
                      className={`btn ${lineViewTab === 'Slitting' ? 'btn-primary' : 'btn-outline'}`}
                      style={{ padding: '0.25rem 0.55rem', fontSize: '0.72rem', fontWeight: '800', gap: '0.25rem' }}
                    >
                      <Layers size={12} /> Slitting Line
                    </button>
                  </div>
                </div>

                <div style={{ fontSize: '0.75rem', color: 'var(--accent-text)', fontWeight: '700', padding: '0.35rem 0.65rem', backgroundColor: 'var(--bg-subtle)', borderRadius: 'var(--radius-sm)', border: '1px solid var(--bg-subtle-border)', display: 'flex', justifyContent: 'space-between', alignItems: 'center' }}>
                  <span>Active Line: {lineViewTab === 'Cutting' ? '✂️ CTL Cutting Queue & Ranking' : '🥞 Coil Slitting Queue & Ranking'}</span>
                  <span style={{ fontSize: '0.68rem', color: 'var(--text-muted)' }}>{queuedJobs.length} Jobs Queued</span>
                </div>

                {queuedJobs.length === 0 ? (
                  <div style={{ padding: '2rem 1rem', textAlign: 'center', color: 'var(--text-muted)', fontSize: '0.82rem', backgroundColor: 'var(--bg-surface-muted)', borderRadius: 'var(--radius-md)', border: '1px solid var(--border-color)' }}>
                    🎉 No queued tasks for {lineViewTab} Line!
                  </div>
                ) : (
                  <div style={{ display: 'flex', flexDirection: 'column', gap: '0.85rem' }}>
                    {queuedJobs.map((job, idx) => {
                      const isUrgent = job.priority && job.priority.includes('P1');
                      const isCutting = job.processingType === 'Cutting';

                      return (
                        <div 
                          key={job.id}
                          style={{
                            padding: '0.95rem',
                            borderRadius: 'var(--radius-md)',
                            backgroundColor: 'var(--bg-card-solid)',
                            border: `1.5px solid ${isUrgent ? 'var(--status-danger-border)' : 'var(--border-color)'}`,
                            boxShadow: isUrgent ? '0 4px 16px rgba(239, 68, 68, 0.12)' : 'none',
                            display: 'flex',
                            flexDirection: 'column',
                            gap: '0.65rem'
                          }}
                        >
                          {/* Job Header & Priority Badge */}
                          <div style={{ display: 'flex', justifyContent: 'space-between', alignItems: 'center' }}>
                            <div style={{ display: 'flex', alignItems: 'center', gap: '0.45rem' }}>
                              <span style={{
                                display: 'inline-flex', alignItems: 'center', justifyContent: 'center',
                                width: '1.6rem', height: '1.6rem', borderRadius: '50%',
                                background: 'var(--accent-primary)',
                                color: 'var(--btn-primary-text)', fontWeight: '900', fontSize: '0.72rem', flexShrink: 0
                              }}>
                                #{idx + 1}
                              </span>
                              <span style={{ fontWeight: '800', fontFamily: 'monospace', color: 'var(--accent-text)', fontSize: '0.82rem' }}>
                                {job.id}
                              </span>
                              {job.command && (
                                <span className="badge badge-warning" style={{ fontSize: '0.66rem', padding: '0.15rem 0.45rem', fontFamily: 'monospace', fontWeight: '800' }}>
                                  📜 Cmd: {job.command}
                                </span>
                              )}
                            </div>

                            <div style={{ display: 'flex', alignItems: 'center', gap: '0.4rem' }}>
                              {job.status === 'Pending Approval' || job.approvalStatus === 'Pending Approval' ? (
                                <span className="badge badge-warning" style={{ fontSize: '0.68rem', padding: '0.2rem 0.55rem', fontWeight: '800' }}>
                                  ⏳ Needs Admin Approval
                                </span>
                              ) : null}
                              {isCutting && (
                                <span className="badge badge-primary" style={{ fontSize: '0.66rem', padding: '0.15rem 0.45rem', fontWeight: '800' }}>
                                  ⚙️ {job.machine || 'Machine 1'}
                                </span>
                              )}
                              <span className={`badge ${
                                isUrgent ? 'badge-danger' : 'badge-info'
                              }`} style={{ fontSize: '0.68rem', padding: '0.2rem 0.55rem', fontWeight: '800' }}>
                                {job.priority}
                              </span>
                            </div>
                          </div>

                          {/* Master Coil & Spec Summary */}
                          <div style={{
                            padding: '0.5rem 0.65rem',
                            backgroundColor: 'var(--bg-surface-muted)',
                            borderRadius: 'var(--radius-sm)',
                            fontSize: '0.78rem',
                            display: 'flex',
                            flexDirection: 'column',
                            gap: '0.25rem',
                            border: '1px solid var(--border-color)'
                          }}>
                            <div style={{ display: 'flex', justifyContent: 'space-between' }}>
                              <span style={{ color: 'var(--text-muted)' }}>Coil No &amp; Grade:</span>
                              <strong style={{ color: 'var(--text-primary)' }}>{job.coilNo} ({job.grade})</strong>
                            </div>
                            <div style={{ display: 'flex', justifyContent: 'space-between' }}>
                              <span style={{ color: 'var(--text-muted)' }}>Dimensions:</span>
                              <strong style={{ color: 'var(--accent-text)', fontFamily: 'monospace' }}>{job.thickness} × {job.width}</strong>
                            </div>
                            <div style={{ display: 'flex', justifyContent: 'space-between' }}>
                              <span style={{ color: 'var(--text-muted)' }}>Planned Output Weight:</span>
                              <strong style={{ color: 'var(--status-success-text)' }}>{job.outputWeight.toFixed(3)} MT</strong>
                            </div>
                            {job.usedCoilWeight !== undefined && (
                              <div style={{ display: 'flex', justifyContent: 'space-between' }}>
                                <span style={{ color: 'var(--text-muted)' }}>Subtracted Coil Stock:</span>
                                <strong style={{ color: 'var(--cta-text)' }}>
                                  {job.usedCoilWeight.toFixed(3)} MT {job.isSameAsMasterCoil ? '(Full Coil)' : '(Custom Used)'}
                                </strong>
                              </div>
                            )}
                          </div>

                          {/* Planned Cut/Slit Items Detailed Output */}
                          <div style={{ fontSize: '0.74rem', display: 'flex', flexDirection: 'column', gap: '0.2rem' }}>
                            <span style={{ fontSize: '0.68rem', color: 'var(--text-muted)', fontWeight: '700', textTransform: 'uppercase' }}>
                              {isCutting ? 'Sheet Cut Outputs:' : 'Slit Pattern Outputs:'}
                            </span>
                            {isCutting && job.cutSizes && job.cutSizes.length > 0 ? (
                              job.cutSizes.map((c, i) => (
                                <div key={i} style={{ display: 'flex', justifyContent: 'space-between', color: 'var(--text-secondary)', fontFamily: 'monospace' }}>
                                  <span>• {c.numPieces} pcs @ {c.cutLength}mm</span>
                                  <span style={{ color: 'var(--accent-primary)', fontWeight: '700' }}>{parseFloat(c.weight || 0).toFixed(3)} MT</span>
                                </div>
                              ))
                            ) : !isCutting && job.slitSizes && job.slitSizes.length > 0 ? (
                              job.slitSizes.map((s, i) => (
                                <div key={i} style={{ display: 'flex', justifyContent: 'space-between', color: 'var(--text-secondary)', fontFamily: 'monospace' }}>
                                  <span>• {s.numSlits} slits @ {s.slitWidth}mm</span>
                                  <span style={{ color: 'var(--accent-primary)', fontWeight: '700' }}>{parseFloat(s.totalWeight || 0).toFixed(3)} MT</span>
                                </div>
                              ))
                            ) : (
                              <span style={{ color: 'var(--text-muted)', fontStyle: 'italic' }}>Standard processing</span>
                            )}
                          </div>

                          <div style={{ fontSize: '0.72rem', color: 'var(--text-muted)' }}>
                            Linked Order: <strong style={{ color: 'var(--accent-secondary)' }}>{job.linkedOrder}</strong>
                          </div>

                          {/* Priority Rank Selector & Up/Down Arrows + Delete */}
                          <div style={{ display: 'flex', alignItems: 'center', justifyContent: 'space-between', paddingTop: '0.4rem', borderTop: '1px solid var(--border-color)' }}>
                            {isAdmin ? (
                              <>
                                <div style={{ display: 'flex', alignItems: 'center', gap: '0.3rem' }}>
                                  <span style={{ fontSize: '0.73rem', color: 'var(--text-muted)', fontWeight: '700' }}>Rank:</span>
                                  
                                  {/* Up/Down Reordering Arrow Buttons */}
                                  <button
                                    type="button"
                                    onClick={() => handleMoveRank(job, 'up')}
                                    disabled={idx === 0}
                                    className="btn btn-outline"
                                    title="Move Up in Priority Queue"
                                    style={{ padding: '0.15rem 0.35rem', fontSize: '0.7rem', opacity: idx === 0 ? 0.4 : 1 }}
                                  >
                                    ▲
                                  </button>
                                  <button
                                    type="button"
                                    onClick={() => handleMoveRank(job, 'down')}
                                    disabled={idx === queuedJobs.length - 1}
                                    className="btn btn-outline"
                                    title="Move Down in Priority Queue"
                                    style={{ padding: '0.15rem 0.35rem', fontSize: '0.7rem', opacity: idx === queuedJobs.length - 1 ? 0.4 : 1 }}
                                  >
                                    ▼
                                  </button>

                                  <select
                                    value={job.manualRank || (idx + 1)}
                                    onChange={(e) => handleSelectRank(job, parseInt(e.target.value))}
                                    className="input-field"
                                    style={{
                                      padding: '0.15rem 0.35rem',
                                      fontSize: '0.75rem',
                                      fontWeight: '800',
                                      color: 'var(--accent-primary)',
                                      width: '64px',
                                      cursor: 'pointer'
                                    }}
                                  >
                                    {queuedJobs.map((_, i) => (
                                      <option key={i + 1} value={i + 1}>#{i + 1}</option>
                                    ))}
                                  </select>
                                </div>

                                <button
                                  type="button"
                                  onClick={() => handleDeleteJob(job)}
                                  className="btn btn-outline"
                                  title="Delete Production Plan"
                                  style={{
                                    padding: '0.2rem 0.5rem',
                                    fontSize: '0.72rem',
                                    fontWeight: '800',
                                    borderColor: 'var(--status-danger-border)',
                                    color: 'var(--status-danger-text)',
                                    gap: '0.25rem'
                                  }}
                                >
                                  <Trash2 size={13} />
                                  <span>Delete</span>
                                </button>
                              </>
                            ) : (
                              <div style={{ display: 'flex', alignItems: 'center', justifyContent: 'space-between', width: '100%' }}>
                                <span style={{
                                  fontSize: '0.75rem',
                                  fontWeight: '800',
                                  color: 'var(--accent-text)',
                                  backgroundColor: 'var(--bg-subtle)',
                                  padding: '0.2rem 0.5rem',
                                  borderRadius: 'var(--radius-sm)'
                                }}>
                                  Queue Rank: #{job.manualRank || (idx + 1)}
                                </span>
                                <span style={{ fontSize: '0.72rem', color: 'var(--text-muted)' }}>
                                  Managed by Admin
                                </span>
                              </div>
                            )}
                          </div>
                        </div>
                      );
                    })}
                  </div>
                )}
              </div>
            );
          })()}

          {/* 3. LIVE EXECUTION SEQUENCE TRACKER (STACKED DIRECTLY BELOW PRIORITY QUEUE) */}
          {(() => {
            const lineExecutionJobs = planningJobs.filter(j => 
              j.processingType === lineViewTab && 
              j.status !== 'Completed' &&
              j.status !== 'Pending Approval' &&
              j.approvalStatus !== 'Pending Approval'
            );
            return (
              <div className="glass-card" style={{ padding: '1.25rem', display: 'flex', flexDirection: 'column', gap: '1.1rem' }}>
                <div style={{ display: 'flex', alignItems: 'center', justifyContent: 'space-between', flexWrap: 'wrap', gap: '0.5rem' }}>
                  <h3 style={{ fontSize: '1rem', fontWeight: '800', color: 'var(--text-primary)', display: 'flex', alignItems: 'center', gap: '0.45rem' }}>
                    <Play size={18} color="var(--status-success-text)" /> 3. Execution Sequence ({lineExecutionJobs.length})
                  </h3>
                  
                  {/* Line View Switcher */}
                  <div style={{ display: 'flex', gap: '0.3rem' }}>
                    <button
                      type="button"
                      onClick={() => setLineViewTab('Cutting')}
                      className={`btn ${lineViewTab === 'Cutting' ? 'btn-primary' : 'btn-outline'}`}
                      style={{ padding: '0.25rem 0.55rem', fontSize: '0.72rem', fontWeight: '800', gap: '0.25rem' }}
                    >
                      <Scissors size={12} /> Cutting Line
                    </button>
                    <button
                      type="button"
                      onClick={() => setLineViewTab('Slitting')}
                      className={`btn ${lineViewTab === 'Slitting' ? 'btn-primary' : 'btn-outline'}`}
                      style={{ padding: '0.25rem 0.55rem', fontSize: '0.72rem', fontWeight: '800', gap: '0.25rem' }}
                    >
                      <Layers size={12} /> Slitting Line
                    </button>
                  </div>
                </div>

                <div style={{ fontSize: '0.75rem', color: 'var(--status-success-text)', fontWeight: '700', padding: '0.35rem 0.65rem', backgroundColor: 'var(--status-success-bg)', borderRadius: 'var(--radius-sm)', border: '1px solid var(--status-success-border)' }}>
                  Live Line Sequence: {lineViewTab === 'Cutting' ? '✂️ CTL Cutting Line 1 Flow' : '🥞 Coil Slitting Line 1 Flow'}
                </div>

                {lineExecutionJobs.length === 0 ? (
                  <div style={{ padding: '1.5rem', textAlign: 'center', color: 'var(--text-muted)', fontSize: '0.82rem', backgroundColor: 'var(--bg-surface-muted)', borderRadius: 'var(--radius-md)', border: '1px solid var(--border-color)' }}>
                    🎉 No tasks in execution flow for {lineViewTab} Line!
                  </div>
                ) : (
                  <div style={{ display: 'flex', flexDirection: 'column', gap: '0.9rem' }}>
                    {lineExecutionJobs.map((job, idx) => {
                      const isDone = job.status === 'Completed';
                      const isInProgress = job.status === 'In Progress';

                      return (
                        <div 
                          key={job.id}
                          style={{
                            padding: '0.9rem',
                            borderRadius: 'var(--radius-md)',
                            backgroundColor: isDone 
                              ? 'var(--status-success-bg)' 
                              : isInProgress 
                                ? 'var(--cta-bg)' 
                                : 'var(--bg-subtle)',
                            border: `1.5px solid ${
                              isDone 
                                ? 'var(--status-success-border)' 
                                : isInProgress 
                                  ? 'var(--cta-primary)' 
                                  : 'var(--bg-subtle-border)'
                            }`,
                            boxShadow: isInProgress ? '0 0 15px var(--cta-glow)' : 'none',
                            display: 'flex',
                            flexDirection: 'column',
                            gap: '0.65rem'
                          }}
                        >
                          {/* Sequence Position & Status Banner */}
                          <div style={{ display: 'flex', justifyContent: 'space-between', alignItems: 'center' }}>
                            <span style={{
                              fontSize: '0.72rem',
                              fontWeight: '800',
                              padding: '0.2rem 0.55rem',
                              borderRadius: 'var(--radius-sm)',
                              background: isDone 
                                ? 'var(--brand-green)' 
                                : isInProgress 
                                  ? 'var(--cta-primary)' 
                                  : 'var(--accent-primary)',
                              color: isDone ? '#ffffff' : 'var(--btn-primary-text)',
                              boxShadow: 'var(--shadow-sm)',
                              display: 'flex',
                              alignItems: 'center',
                              gap: '0.3rem'
                            }}>
                              {isInProgress && <Activity size={12} className="spin-slow" />}
                              {isDone ? 'COMPLETED' : isInProgress ? 'UNDER EXECUTION' : `EXECUTION STEP #${idx + 1}`}
                            </span>

                            <span style={{ fontSize: '0.72rem', color: 'var(--text-muted)', fontFamily: 'monospace' }}>
                              {job.processingType === 'Cutting' ? `CTL ${job.machine || 'Machine 1'}` : 'Slitting Line 1'}
                            </span>
                          </div>

                          {/* Task Summary */}
                          <div>
                            <div style={{ fontSize: '0.85rem', fontWeight: '800', color: 'var(--text-primary)', display: 'flex', justifyContent: 'space-between', alignItems: 'center' }}>
                              <span>{job.coilNo} ({job.outputWeight.toFixed(3)} MT)</span>
                              {job.command && (
                                <span className="badge badge-warning" style={{ fontSize: '0.66rem', padding: '0.15rem 0.45rem', fontFamily: 'monospace', fontWeight: '800' }}>
                                  📜 Cmd: {job.command}
                                </span>
                              )}
                            </div>
                            <div style={{ fontSize: '0.76rem', color: 'var(--accent-secondary)', marginTop: '0.1rem' }}>
                              {job.grade} • {job.processingType === 'Cutting' ? 'Sheet Cuts' : 'Slit Coils'}
                            </div>
                          </div>

                          {/* Action Execution Button */}
                          {isDone ? (
                            <div style={{ display: 'flex', flexDirection: 'column', gap: '0.4rem', paddingTop: '0.2rem' }}>
                              <div style={{ fontSize: '0.78rem', color: 'var(--status-success-text)', fontWeight: '800', display: 'flex', alignItems: 'center', gap: '0.35rem' }}>
                                <CheckCircle2 size={16} /> Task Completed &amp; Stock Added
                              </div>
                              {job.wastageMT !== undefined && job.wastageMT > 0 && (
                                <div style={{ fontSize: '0.73rem', color: 'var(--cta-text)', fontWeight: '800', backgroundColor: 'var(--cta-bg)', padding: '0.3rem 0.5rem', borderRadius: 'var(--radius-sm)', border: '1px solid var(--cta-border)' }}>
                                  ♻️ Scrap/Wastage: {job.wastageMT.toFixed(3)} MT (Planned {job.outputWeight.toFixed(3)} - Produced {(job.producedWeightMT || 0).toFixed(3)} MT)
                                </div>
                              )}
                              {isAdmin && (
                                <button
                                  type="button"
                                  onClick={() => handleDeleteJob(job)}
                                  className="btn btn-outline"
                                  style={{
                                    padding: '0.25rem 0.5rem',
                                    fontSize: '0.72rem',
                                    fontWeight: '800',
                                    borderColor: 'var(--status-danger-border)',
                                    color: 'var(--status-danger-text)',
                                    gap: '0.3rem',
                                    justifyContent: 'center'
                                  }}
                                >
                                  <Trash2 size={12} />
                                  <span>Remove Completed Log</span>
                                </button>
                              )}
                            </div>
                          ) : isInProgress ? (
                            <div style={{ display: 'flex', flexDirection: 'column', gap: '0.4rem' }}>
                              {isAdmin ? (
                                <>
                                  <button
                                    onClick={() => handleExecuteJob(job)}
                                    className="btn btn-success"
                                    title="Click when processing completes to add finished items to inventory"
                                    style={{
                                      padding: '0.45rem 0.75rem',
                                      fontSize: '0.78rem',
                                      fontWeight: '800',
                                      marginTop: '0.1rem',
                                      width: '100%',
                                      justifyContent: 'center'
                                    }}
                                  >
                                    <CheckCircle2 size={15} />
                                    <span>Mark Task Ready &amp; Add Stock</span>
                                  </button>
                                  <button
                                    type="button"
                                    onClick={() => handleDeleteJob(job)}
                                    className="btn btn-outline"
                                    style={{
                                      padding: '0.3rem 0.5rem',
                                      fontSize: '0.72rem',
                                      fontWeight: '800',
                                      borderColor: 'var(--status-danger-border)',
                                      color: 'var(--status-danger-text)',
                                      gap: '0.3rem',
                                      justifyContent: 'center'
                                    }}
                                  >
                                    <Trash2 size={12} />
                                    <span>Cancel &amp; Delete Plan</span>
                                  </button>
                                </>
                              ) : (
                                <div style={{
                                  padding: '0.45rem 0.75rem',
                                  fontSize: '0.78rem',
                                  fontWeight: '800',
                                  backgroundColor: 'var(--cta-bg)',
                                  border: '1px solid var(--cta-border)',
                                  borderRadius: 'var(--radius-sm)',
                                  color: 'var(--cta-text)',
                                  display: 'flex',
                                  alignItems: 'center',
                                  justifyContent: 'center',
                                  gap: '0.4rem'
                                }}>
                                  <Activity size={14} className="spin-slow" />
                                  <span>Active Line Processing (Admin Finalization)</span>
                                </div>
                              )}
                            </div>
                          ) : isAdmin && (job.status === 'Pending Approval' || job.approvalStatus === 'Pending Approval') ? (
                            <div style={{ display: 'flex', flexDirection: 'column', gap: '0.4rem', marginTop: '0.1rem' }}>
                              <div style={{ fontSize: '0.74rem', color: 'var(--cta-text)', fontWeight: '800', textAlign: 'center' }}>
                                ⏳ Plan Created by Purchase — Pending Approval
                              </div>
                              <div style={{ display: 'flex', gap: '0.4rem' }}>
                                <button
                                  type="button"
                                  onClick={() => handleApprovePlan(job.id)}
                                  className="btn btn-success"
                                  style={{
                                    flex: 1,
                                    padding: '0.4rem 0.6rem',
                                    fontSize: '0.75rem',
                                    fontWeight: '800',
                                    justifyContent: 'center',
                                    gap: '0.3rem'
                                  }}
                                  title="Approve production plan for shop floor execution"
                                >
                                  <CheckCircle2 size={14} />
                                  <span>Approve Plan</span>
                                </button>
                                <button
                                  type="button"
                                  onClick={() => handleRejectPlan(job.id)}
                                  className="btn btn-outline"
                                  style={{
                                    flex: 1,
                                    padding: '0.4rem 0.6rem',
                                    fontSize: '0.75rem',
                                    fontWeight: '800',
                                    borderColor: 'var(--status-danger-border)',
                                    color: 'var(--status-danger-text)',
                                    justifyContent: 'center',
                                    gap: '0.3rem'
                                  }}
                                  title="Reject and discard plan"
                                >
                                  <Trash2 size={13} />
                                  <span>Reject</span>
                                </button>
                              </div>
                            </div>
                          ) : !isAdmin ? (
                            <div style={{
                              padding: '0.45rem 0.75rem',
                              fontSize: '0.78rem',
                              fontWeight: '700',
                              backgroundColor: 'var(--bg-subtle)',
                              border: '1px solid var(--bg-subtle-border)',
                              borderRadius: 'var(--radius-sm)',
                              color: 'var(--accent-text)',
                              display: 'flex',
                              alignItems: 'center',
                              justifyContent: 'center',
                              gap: '0.4rem'
                            }}>
                              <Clock size={14} />
                              <span>{job.status === 'Pending Approval' || job.approvalStatus === 'Pending Approval' ? 'Pending Admin Approval' : 'Scheduled in Queue (Admin Starts Line)'}</span>
                            </div>
                          ) : confirmingStartJobId === job.id ? (
                            <div style={{
                              padding: '0.65rem',
                              borderRadius: 'var(--radius-md)',
                              backgroundColor: 'var(--cta-bg)',
                              border: '1px solid var(--cta-border)',
                              display: 'flex',
                              flexDirection: 'column',
                              gap: '0.5rem',
                              marginTop: '0.1rem'
                            }}>
                              <div style={{ fontSize: '0.78rem', fontWeight: '800', color: 'var(--cta-text)', textAlign: 'center' }}>
                                ⚡ Start execution for Job {job.id}?
                              </div>

                              <div style={{ display: 'flex', gap: '0.4rem' }}>
                                <button
                                  type="button"
                                  onClick={() => handleConfirmStartJob(job.id)}
                                  className="btn btn-success"
                                  style={{
                                    flex: 1,
                                    padding: '0.38rem 0.5rem',
                                    fontSize: '0.75rem',
                                    fontWeight: '800',
                                    justifyContent: 'center'
                                  }}
                                >
                                  Yes, Start
                                </button>

                                <button
                                  type="button"
                                  onClick={() => setConfirmingStartJobId(null)}
                                  className="btn btn-outline"
                                  style={{
                                    flex: 1,
                                    padding: '0.38rem 0.5rem',
                                    fontSize: '0.75rem',
                                    fontWeight: '800',
                                    borderColor: 'var(--status-danger-border)',
                                    color: 'var(--status-danger-text)',
                                    justifyContent: 'center'
                                  }}
                                >
                                  No, Cancel
                                </button>
                              </div>
                            </div>
                          ) : (
                            <div style={{ display: 'flex', gap: '0.4rem', marginTop: '0.1rem' }}>
                              <button
                                onClick={() => setConfirmingStartJobId(job.id)}
                                className="btn btn-cta"
                                style={{
                                  flex: 2,
                                  padding: '0.45rem 0.75rem',
                                  fontSize: '0.78rem',
                                  fontWeight: '800',
                                  justifyContent: 'center',
                                  gap: '0.35rem'
                                }}
                              >
                                <Play size={15} />
                                <span>Start Processing</span>
                              </button>

                              <button
                                type="button"
                                onClick={() => handleDeleteJob(job)}
                                className="btn btn-outline"
                                title="Delete Plan"
                                style={{
                                  flex: 1,
                                  padding: '0.45rem 0.5rem',
                                  fontSize: '0.72rem',
                                  fontWeight: '800',
                                  borderColor: 'var(--status-danger-border)',
                                  color: 'var(--status-danger-text)',
                                  justifyContent: 'center',
                                  gap: '0.25rem'
                                }}
                              >
                                <Trash2 size={13} />
                                <span>Delete</span>
                              </button>
                            </div>
                          )}
                        </div>
                      );
                    })}
                  </div>
                )}
              </div>
            );
          })()}
        </div>
      </div>

      {/* Printable Production Plan Modal (Requirement 2) */}
      <PrintProductionPlanModal
        isOpen={isPrintModalOpen}
        onClose={() => setIsPrintModalOpen(false)}
        jobs={planningJobs}
      />
    </div>
  );
};
