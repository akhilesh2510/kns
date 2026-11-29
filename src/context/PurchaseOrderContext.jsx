import React, { createContext, useContext, useState, useEffect } from 'react';
import { useInventory } from './InventoryContext';
import { useDb } from './DbContext';
import { inferMaterialTypeFromGrade } from '../utils/formatters';

const PurchaseOrderContext = createContext(null);

export const PO_STATUSES = ['Draft', 'Pending Approval', 'Issued', 'Partially Received', 'Completed', 'Expired', 'Cancelled'];

// No default purchase orders exists by default
export const INITIAL_PURCHASE_ORDERS = [];

// Helper to determine if vendor qualifies for extended expiry (last day of next month)
// Targets: "Steel Authority of India Limited" and "JSW Limited"
export const isSpecialExtendedExpiryVendor = (vendorName) => {
  if (!vendorName || typeof vendorName !== 'string') return false;
  const s = vendorName.trim().toLowerCase();

  // 1. Exact string matches
  if (s === 'steel authority of india limited' || s === 'jsw limited') {
    return true;
  }

  // 2. Variations of Steel Authority of India Limited (SAIL)
  const isSail = 
    s.includes('steel authority of india') ||
    s === 'sail' ||
    s.startsWith('sail ') ||
    s.startsWith('sail-') ||
    s.startsWith('sail -') ||
    s.includes('(sail)') ||
    s.includes('sail ');

  // 3. Variations of JSW Limited / JSW Steel
  const isJsw = 
    s.includes('jsw limited') ||
    s.includes('jsw steel') ||
    s === 'jsw' ||
    s.startsWith('jsw ') ||
    s.startsWith('jsw-') ||
    s.startsWith('jsw -') ||
    s.includes('(jsw)') ||
    s.includes('jsw ');

  return isSail || isJsw;
};

// Helper to compute PO Expiry Date
// If placed to "Steel Authority of India Limited" or "JSW Limited": expires on the last day of next month.
// Otherwise: expires on the last day of current month.
export const getPOExpiryDate = (dateInput, vendorName) => {
  let year, month;
  if (typeof dateInput === 'string' && /^\d{4}-\d{2}-\d{2}/.test(dateInput)) {
    const parts = dateInput.slice(0, 10).split('-');
    year = parseInt(parts[0], 10);
    month = parseInt(parts[1], 10) - 1; // 0-indexed month
  } else {
    const d = dateInput ? new Date(dateInput) : new Date();
    year = d.getFullYear();
    month = d.getMonth();
  }

  const isExtended = isSpecialExtendedExpiryVendor(vendorName);
  // Last day of next month (month + 2, day 0) for SAIL / JSW Limited
  // Last day of current month (month + 1, day 0) for other vendors
  const monthOffset = isExtended ? 2 : 1;
  const lastDay = new Date(year, month + monthOffset, 0, 23, 59, 59, 999);
  return lastDay.toISOString();
};

// Backward-compatible alias for getMonthEndDate
export const getMonthEndDate = (dateInput, vendorName) => {
  return getPOExpiryDate(dateInput, vendorName);
};

// Helper to get effective status of PO (checking for expiration)
export const getEffectivePOStatus = (po) => {
  if (!po) return 'Issued';
  if (po.status === 'Completed' || po.status === 'Cancelled' || po.status === 'Pending Approval' || po.approvalStatus === 'Pending Approval') {
    return po.status;
  }
  const expiryDateStr = po.expiryDate || getPOExpiryDate(po.issueDate, po.vendorName);
  const now = new Date();
  const exp = new Date(expiryDateStr);
  if (now > exp) {
    return 'Expired';
  }
  return po.status || 'Issued';
};

export const PurchaseOrderProvider = ({ children }) => {
  const { addProduct } = useInventory();
  const { 
    logDbOperation, 
    fetchDbData, 
    latestDbData,
    approvalQueue = [], 
    submitApprovalRequest, 
    approveApprovalRequest, 
    rejectApprovalRequest 
  } = useDb();

  const [purchaseOrders, setPurchaseOrders] = useState(() => {
    const saved = localStorage.getItem('kashi_nath_steel_purchase_orders_v3');
    if (saved) {
      try {
        const parsed = JSON.parse(saved);
        if (Array.isArray(parsed)) {
          return parsed;
        }
      } catch (e) {
        console.error('Error loading purchase orders:', e);
      }
    }
    return INITIAL_PURCHASE_ORDERS;
  });

  // Synchronize purchase orders directly with MongoDB Atlas whenever latestDbData updates
  useEffect(() => {
    if (!latestDbData || !latestDbData.isConnected) return;
    if (Array.isArray(latestDbData.purchaseOrders)) {
      setPurchaseOrders(latestDbData.purchaseOrders.map(po => ({
        ...po,
        id: po.poNumber || po._id || po.id,
      })));
    }
  }, [latestDbData]);

  useEffect(() => {
    localStorage.setItem('kashi_nath_steel_purchase_orders_v3', JSON.stringify(purchaseOrders));
  }, [purchaseOrders]);

  // Issue new Purchase Order (expires on last day of next month for SAIL/JSW, month-end for others)
  const createPurchaseOrder = (poData) => {
    const issueDt = poData.issueDate || new Date().toISOString();
    const expiryDt = poData.expiryDate || getPOExpiryDate(issueDt, poData.vendorName);

    // Compute size-wise item details with pendingMT
    const itemsWithPending = (poData.items || []).map((item, idx) => {
      const qty = parseFloat(item.quantityMT) || 0;
      const rec = parseFloat(item.receivedMT) || 0;
      return {
        ...item,
        id: item.id || `po-item-${idx}-${Date.now()}`,
        quantityMT: qty,
        receivedMT: rec,
        pendingMT: Math.max(0, parseFloat((qty - rec).toFixed(3)))
      };
    });

    const initialStatus = poData.status || (poData.approvalStatus === 'Pending Approval' ? 'Pending Approval' : 'Issued');

    const newPo = {
      ...poData,
      id: poData.id || `KNS/PO/${new Date().getFullYear()}/${Math.floor(1000 + Math.random() * 9000)}`,
      poNumber: poData.poNumber || `KNS/PO/${new Date().getFullYear()}/${Math.floor(1000 + Math.random() * 9000)}`,
      issueDate: issueDt,
      expiryDate: expiryDt,
      status: initialStatus,
      approvalStatus: poData.approvalStatus || (initialStatus === 'Pending Approval' ? 'Pending Approval' : 'Approved'),
      items: itemsWithPending,
      createdAt: new Date().toISOString()
    };

    setPurchaseOrders(prev => [newPo, ...prev]);

    const isPendingApproval = newPo.status === 'Pending Approval' || newPo.approvalStatus === 'Pending Approval';

    if (!isPendingApproval && logDbOperation) {
      logDbOperation({
        entity: 'PurchaseOrder',
        operation: 'INSERT',
        identifier: newPo.poNumber || newPo.id,
        name: newPo.vendorName,
        payload: newPo,
      });
    }

    // Submit to MongoDB approval_orders if pending approval
    if (isPendingApproval && submitApprovalRequest) {
      const computedTotalMT = (newPo.items || []).reduce((s, i) => s + (parseFloat(i.quantityMT) || 0), 0);
      submitApprovalRequest({
        requestId: `APPR-PO-${Date.now()}-${Math.floor(100 + Math.random() * 900)}`,
        requestType: 'PURCHASE_ORDER',
        module: 'Purchase Orders',
        referenceId: newPo.poNumber,
        referenceModel: 'PurchaseOrder',
        title: `PO #${newPo.poNumber} - ${newPo.vendorName}`,
        description: `Purchase Order for ${newPo.vendorName} (${(newPo.items || []).length} items, total ${computedTotalMT.toFixed(3)} MT)`,
        requestData: newPo,
      });
    }

    return newPo;
  };

  // Update existing Purchase Order
  const updatePurchaseOrder = (id, updatedFields) => {
    let updatedPo = null;
    setPurchaseOrders(prev => prev.map(po => {
      if (po.id === id || po.poNumber === id) {
        const next = {
          ...po,
          ...updatedFields,
          lastUpdated: new Date().toISOString()
        };
        updatedPo = next;
        return next;
      }
      return po;
    }));

    if (logDbOperation && updatedPo) {
      logDbOperation({
        entity: 'PurchaseOrder',
        operation: 'UPDATE',
        identifier: updatedPo.poNumber || id,
        name: updatedPo.vendorName,
        payload: updatedPo,
      });
    }
  };

  // Approve Purchase Order (Admin approval)
  const approvePurchaseOrder = async (id, adminUser = null) => {
    // If request exists in MongoDB approvalQueue, approve it through the API first
    const queueItem = (approvalQueue || []).find(
      r => (r.referenceId === id || r.requestData?.poNumber === id || r.requestData?.id === id) && (r.status === 'pending' || r.status === 'PENDING_ADMIN_APPROVAL' || !r.status)
    );
    let handledByCentralQueue = false;
    if (queueItem && approveApprovalRequest) {
      const apiRes = await approveApprovalRequest(queueItem.requestId);
      if (!apiRes || !apiRes.success) {
        return {
          success: false,
          message: apiRes?.message || `Failed to approve PO ${id} in database.`
        };
      }
      handledByCentralQueue = true;
    }

    let approvedPo = null;
    setPurchaseOrders(prev => prev.map(po => {
      if (po.id === id || po.poNumber === id) {
        const next = {
          ...po,
          status: 'Issued',
          approvalStatus: 'Approved',
          approvedAt: new Date().toISOString(),
          approvedBy: adminUser ? {
            id: adminUser.id || 'usr-admin',
            name: adminUser.name || 'Admin',
            email: adminUser.email || 'admin@kashinathsteels.com',
            role: adminUser.role || 'Admin'
          } : { name: 'Admin', role: 'Admin' },
          lastUpdated: new Date().toISOString()
        };
        approvedPo = next;
        return next;
      }
      return po;
    }));

    if (!handledByCentralQueue && logDbOperation && approvedPo) {
      await logDbOperation({
        entity: 'PurchaseOrder',
        operation: 'UPDATE',
        identifier: approvedPo.poNumber || id,
        name: approvedPo.vendorName,
        payload: approvedPo,
      });
    }

    return { success: !!approvedPo, po: approvedPo };
  };

  // Reject Purchase Order (Admin rejection)
  const rejectPurchaseOrder = async (id, reason = 'Rejected by Admin', adminUser = null) => {
    // If request exists in MongoDB approvalQueue, reject it through the API first
    const queueItem = (approvalQueue || []).find(
      r => (r.referenceId === id || r.requestData?.poNumber === id || r.requestData?.id === id) && (r.status === 'pending' || r.status === 'PENDING_ADMIN_APPROVAL' || !r.status)
    );
    let handledByCentralQueue = false;
    if (queueItem && rejectApprovalRequest) {
      const apiRes = await rejectApprovalRequest(queueItem.requestId, reason);
      if (!apiRes || !apiRes.success) {
        return {
          success: false,
          message: apiRes?.message || `Failed to reject PO ${id} in database.`
        };
      }
      handledByCentralQueue = true;
    }

    let rejectedPo = null;
    setPurchaseOrders(prev => prev.map(po => {
      if (po.id === id || po.poNumber === id) {
        const next = {
          ...po,
          status: 'Cancelled',
          approvalStatus: 'Rejected',
          cancelReason: reason,
          rejectedAt: new Date().toISOString(),
          rejectedBy: adminUser ? {
            name: adminUser.name || 'Admin',
            role: adminUser.role || 'Admin'
          } : { name: 'Admin', role: 'Admin' },
          lastUpdated: new Date().toISOString()
        };
        rejectedPo = next;
        return next;
      }
      return po;
    }));

    if (!handledByCentralQueue && logDbOperation && rejectedPo) {
      await logDbOperation({
        entity: 'PurchaseOrder',
        operation: 'UPDATE',
        identifier: rejectedPo.poNumber || id,
        name: rejectedPo.vendorName,
        payload: rejectedPo,
      });
    }

    return { success: !!rejectedPo, po: rejectedPo };
  };

  // Cancel Purchase Order
  const cancelPurchaseOrder = (id, reason = '') => {
    let cancelledPo = null;
    setPurchaseOrders(prev => prev.map(po => {
      if (po.id === id || po.poNumber === id) {
        const next = {
          ...po,
          status: 'Cancelled',
          cancelReason: reason || 'Cancelled by Purchase Department',
          cancelledAt: new Date().toISOString()
        };
        cancelledPo = next;
        return next;
      }
      return po;
    }));

    if (logDbOperation && cancelledPo) {
      logDbOperation({
        entity: 'PurchaseOrder',
        operation: 'UPDATE',
        identifier: cancelledPo.poNumber || id,
        name: cancelledPo.vendorName,
        payload: cancelledPo,
      });
    }
  };

  // Delete Purchase Order
  const deletePurchaseOrder = (id) => {
    const target = purchaseOrders.find(po => po.id === id || po.poNumber === id);
    setPurchaseOrders(prev => prev.filter(po => po.id !== id && po.poNumber !== id));

    if (logDbOperation && target) {
      logDbOperation({
        entity: 'PurchaseOrder',
        operation: 'DELETE',
        identifier: target.poNumber || target.id || id,
        name: target.vendorName,
      });
    }
  };

  // Clear all Purchase Orders for testing
  const clearAllPurchaseOrders = () => {
    setPurchaseOrders([]);
    localStorage.removeItem('kashi_nath_steel_purchase_orders_v3');
  };

  // Receive stock from PO into active inventory on a size basis
  const receivePOItemStock = (poId, itemIndex, inwardDetails) => {
    const targetPo = purchaseOrders.find(p => p.id === poId || p.poNumber === poId);
    if (!targetPo) return { success: false, message: 'Purchase Order not found' };

    if (targetPo.status === 'Pending Approval' || targetPo.approvalStatus === 'Pending Approval') {
      return { success: false, message: 'Cannot receive stock: This Purchase Order is pending Admin approval and has not been added to active orders yet.' };
    }

    const item = targetPo.items[itemIndex];
    if (!item) return { success: false, message: 'PO Line Item not found' };

    const receivedMT = parseFloat(inwardDetails.receivedMT) || 0;
    if (receivedMT <= 0) return { success: false, message: 'Received weight must be greater than 0 MT' };

    // 1. Calculate updated item received and pending quantity ON A SIZE BASIS
    const updatedItems = targetPo.items.map((it, idx) => {
      if (idx === itemIndex) {
        const currentRec = parseFloat(it.receivedMT) || 0;
        const newRec = parseFloat((currentRec + receivedMT).toFixed(3));
        const ordQty = parseFloat(it.quantityMT) || 0;
        const pendingMT = Math.max(0, parseFloat((ordQty - newRec).toFixed(3)));
        return {
          ...it,
          receivedMT: newRec,
          pendingMT: pendingMT
        };
      }
      const ordQty = parseFloat(it.quantityMT) || 0;
      const currentRec = parseFloat(it.receivedMT) || 0;
      return {
        ...it,
        pendingMT: Math.max(0, parseFloat((ordQty - currentRec).toFixed(3)))
      };
    });

    // 2. Evaluate overall PO completion status
    const allCompleted = updatedItems.every(it => (it.receivedMT || 0) >= (it.quantityMT || 0));
    const anyReceived = updatedItems.some(it => (it.receivedMT || 0) > 0);
    const newStatus = allCompleted ? 'Completed' : (anyReceived ? 'Partially Received' : targetPo.status);

    // 3. Update PO in state and sync with DB
    setPurchaseOrders(prev => prev.map(p => (p.id === poId || p.poNumber === poId) ? { ...p, items: updatedItems, status: newStatus } : p));

    if (logDbOperation) {
      logDbOperation({
        entity: 'PurchaseOrder',
        operation: 'UPDATE',
        identifier: targetPo.poNumber || poId,
        name: targetPo.vendorName,
        payload: { ...targetPo, items: updatedItems, status: newStatus },
      });
    }

    // 4. Add received master coil / stock to active inventory!
    const effectiveGrade = inwardDetails.grade || item.grade || 'IS 2062 E250BR';
    const effectiveMatType = inwardDetails.materialType || item.materialType || inferMaterialTypeFromGrade(effectiveGrade, item.name);
    const category = inwardDetails.category || item.category || 'Coils';
    const cleanThk = (inwardDetails.thickness || item.thickness || '3.0').replace(/[^\d.]/g, '') || '3.0';
    const cleanWidth = (inwardDetails.width || item.width || '1250').replace(/[^\d.]/g, '') || '1250';
    const cleanLen = inwardDetails.length || item.length || (category === 'Sheets' ? '2500mm' : 'Continuous (C)');

    const coilNoStr = inwardDetails.coilNo || `CL-${effectiveGrade.replace(/\s+/g, '')}-${Math.floor(100 + Math.random() * 900)}`;
    const skuStr = `${category === 'Sheets' ? 'SHT' : 'COIL'}-${effectiveGrade.replace(/\s+/g, '')}-${cleanThk}MM`;

    const sizeStr = category === 'Sheets'
      ? `${cleanThk}mm x ${cleanWidth}mm x ${cleanLen}`
      : `${cleanThk}mm x ${cleanWidth}mm x Continuous (C)`;

    const newProduct = {
      sku: skuStr,
      name: `${effectiveMatType} ${category === 'Sheets' ? 'Sheets' : 'Steel Coil'} (${effectiveGrade})`,
      category: category,
      coilNo: coilNoStr,
      formFactor: category === 'Sheets' ? 'Sheet' : 'Coil',
      thickness: parseFloat(cleanThk) || 3.0,
      width: parseFloat(cleanWidth) || 1250,
      size: sizeStr,
      materialType: effectiveMatType,
      grade: effectiveGrade,
      weight: `${receivedMT.toFixed(3)} MT`,
      billedWeight: receivedMT,
      actualWeight: inwardDetails.actualWeight || receivedMT,
      deductedWeight: inwardDetails.deductedWeight || null,
      remarks: inwardDetails.remarks || `Inwarded against PO ${targetPo.poNumber}`,
      description: `Inwarded from Supplier "${targetPo.vendorName}" under PO ${targetPo.poNumber}. Steel Quality: ${effectiveMatType}, Grade: ${effectiveGrade}. Heat No: ${inwardDetails.heatNumber || 'N/A'}`,
      quantity: receivedMT,
      minThreshold: 5,
      unitPrice: Math.round((item.ratePerMT || 50000) * 1.15),
      costPrice: Math.round(item.ratePerMT || 50000),
      supplier: targetPo.vendorName,
      location: inwardDetails.location || targetPo.deliveryLocation || 'Coil Yard Bay A',
      date: new Date().toISOString().slice(0, 10),
      heatNumber: inwardDetails.heatNumber || 'HT-RAW-001',
      supplierInvoice: inwardDetails.supplierInvoice || targetPo.poNumber,
      poNumber: targetPo.poNumber,
      poId: targetPo.id
    };

    addProduct(newProduct);

    return {
      success: true,
      message: `✅ Received ${receivedMT.toFixed(3)} MT into Inventory for Size (${item.thickness} × ${item.width})!\nMaster Coil ${coilNoStr} created successfully.`
    };
  };

  return (
    <PurchaseOrderContext.Provider value={{
      purchaseOrders,
      createPurchaseOrder,
      updatePurchaseOrder,
      approvePurchaseOrder,
      rejectPurchaseOrder,
      cancelPurchaseOrder,
      deletePurchaseOrder,
      clearAllPurchaseOrders,
      receivePOItemStock,
      getEffectivePOStatus,
      getMonthEndDate,
      getPOExpiryDate,
      isSpecialExtendedExpiryVendor
    }}>
      {children}
    </PurchaseOrderContext.Provider>
  );
};

export const usePurchaseOrders = () => {
  const context = useContext(PurchaseOrderContext);
  if (!context) {
    throw new Error('usePurchaseOrders must be used within a PurchaseOrderProvider');
  }
  return context;
};
