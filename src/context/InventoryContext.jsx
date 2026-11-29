import React, { createContext, useContext, useState, useEffect } from 'react';
import { INITIAL_PRODUCTS, INITIAL_CATEGORIES } from '../utils/mockData';
import { 
  isProductLowStock, 
  isSlitCoil, 
  isSheet, 
  isMasterCoil, 
  isScrap,
  hasMatchingMasterCoilInStock 
} from '../utils/formatters';
import { useDb } from './DbContext';

const InventoryContext = createContext();

export const isCoilProduct = (p) => {
  if (!p || isScrap(p)) return false;
  const cat = (p.category || '').toLowerCase();
  const sku = (p.sku || '').toUpperCase();
  const name = (p.name || '').toLowerCase();
  const coilNo = (p.coilNo || '').toUpperCase();
  
  if (cat === 'coils' || cat === 'slit coils' || cat.includes('coil')) return true;
  if (sku.startsWith('COIL-') || sku.startsWith('SLIT-')) return true;
  if (name.includes('coil')) return true;
  if (coilNo && (coilNo.startsWith('CL-') || coilNo.startsWith('SL-') || coilNo.startsWith('K-'))) return true;
  return false;
};

export const InventoryProvider = ({ children }) => {
  const { 
    logDbOperation, 
    fetchDbData, 
    dbStatus, 
    latestDbData,
    approvalQueue = [], 
    submitApprovalRequest, 
    approveApprovalRequest, 
    rejectApprovalRequest 
  } = useDb();
  const [products, setProducts] = useState(() => {
    const saved = localStorage.getItem('inventory_app_products_v4');
    if (saved) {
      try {
        const parsed = JSON.parse(saved);
        if (Array.isArray(parsed) && !parsed.some(p => p.sku && p.sku.startsWith('ELEC-'))) {
          return parsed
            .filter(p => {
              // Automatically remove any depleted coils from active stock
              if (isCoilProduct(p)) {
                return (parseFloat(p.quantity) || 0) > 0;
              }
              return (parseFloat(p.quantity) || 0) >= 0;
            })
            .map(p => ({
              ...p,
              quantity: Math.max(0, parseFloat(p.quantity) || 0),
              minThreshold: p.minThreshold || 5
            }));
        }
      } catch (e) {}
    }
    return INITIAL_PRODUCTS
      .filter(p => !isCoilProduct(p) || (parseFloat(p.quantity) || 0) > 0)
      .map(p => ({
        ...p,
        quantity: Math.max(0, parseFloat(p.quantity) || 0),
        minThreshold: 5
      }));
  });

  const [archivedCoils, setArchivedCoils] = useState(() => {
    const saved = localStorage.getItem('inventory_app_archived_coils_v1');
    if (saved) {
      try {
        const parsed = JSON.parse(saved);
        if (Array.isArray(parsed)) return parsed;
      } catch (e) {}
    }
    return [];
  });

  const [categories, setCategories] = useState(() => {
    const saved = localStorage.getItem('inventory_app_categories_v4');
    if (saved) {
      try {
        const parsed = JSON.parse(saved);
        if (Array.isArray(parsed) && (parsed.includes('Electronics') || parsed.includes('Long Products'))) {
          return INITIAL_CATEGORIES;
        }
        return Array.isArray(parsed)
          ? (parsed.includes('Scrap') ? parsed : [...parsed, 'Scrap'])
          : INITIAL_CATEGORIES;
      } catch (e) {}
    }
    return INITIAL_CATEGORIES;
  });

  const [inwardLogs, setInwardLogs] = useState(() => {
    const saved = localStorage.getItem('inventory_app_inward_logs_v4');
    if (saved) {
      try {
        return JSON.parse(saved);
      } catch (e) {}
    }
    return [];
  });

  // ── FULLY PROCESSED COILS DATABASE (Requirement 5) ───────────────────────────
  const [processedCoils, setProcessedCoils] = useState(() => {
    const saved = localStorage.getItem('inventory_app_fully_processed_coils_v1');
    if (saved) {
      try {
        const parsed = JSON.parse(saved);
        if (Array.isArray(parsed)) {
          // Strictly retain real user coils; filter out any legacy mock coils
          return parsed.filter(c => !String(c.id || '').startsWith('proc-coil-'));
        }
      } catch (e) {}
    }
    return [];
  });

  // ── DAILY PRODUCTION AUDIT LOGS (Requirements 3 & 4) ─────────────────────────
  const [dailyProductionLogs, setDailyProductionLogs] = useState(() => {
    const saved = localStorage.getItem('inventory_app_daily_production_logs_v1');
    if (saved) {
      try {
        const parsed = JSON.parse(saved);
        if (Array.isArray(parsed)) {
          // Strictly retain real user production logs; filter out any legacy mock logs
          return parsed.filter(l => !String(l.id || '').startsWith('prod-log-'));
        }
      } catch (e) {}
    }
    return [];
  });

  useEffect(() => {
    localStorage.setItem('inventory_app_products_v4', JSON.stringify(products));
  }, [products]);

  // Synchronize state directly with MongoDB Atlas whenever latestDbData updates
  useEffect(() => {
    if (!latestDbData || !latestDbData.isConnected) return;
    if (Array.isArray(latestDbData.products)) {
      setProducts(latestDbData.products.map(p => ({
        ...p,
        id: p.sku || p._id || p.id,
        quantity: Math.max(0, parseFloat(p.quantity) || 0),
        minThreshold: p.minThreshold || 5,
      })));
    }
    if (Array.isArray(latestDbData.inwardLogs)) {
      setInwardLogs(latestDbData.inwardLogs);
    }
    if (Array.isArray(latestDbData.productionLogs)) {
      setDailyProductionLogs(latestDbData.productionLogs);
    }
  }, [latestDbData]);

  useEffect(() => {
    localStorage.setItem('inventory_app_archived_coils_v1', JSON.stringify(archivedCoils));
  }, [archivedCoils]);

  useEffect(() => {
    localStorage.setItem('inventory_app_categories_v4', JSON.stringify(categories));
  }, [categories]);

  useEffect(() => {
    localStorage.setItem('inventory_app_inward_logs_v4', JSON.stringify(inwardLogs));
  }, [inwardLogs]);

  useEffect(() => {
    localStorage.setItem('inventory_app_fully_processed_coils_v1', JSON.stringify(processedCoils));
  }, [processedCoils]);

  useEffect(() => {
    localStorage.setItem('inventory_app_daily_production_logs_v1', JSON.stringify(dailyProductionLogs));
  }, [dailyProductionLogs]);

  // ── PENDING INWARD APPROVAL REQUESTS (MongoDB-Backed via approvalQueue) ───────
  const pendingInwards = React.useMemo(() => {
    return (approvalQueue || [])
      .filter((req) => req.requestType === 'INVENTORY_INWARD' && (req.status === 'pending' || req.status === 'PENDING_ADMIN_APPROVAL' || !req.status))
      .map((req) => {
        const reqData = req.requestData || {};
        return {
          id: req.requestId,
          requestId: req.requestId,
          mode: reqData.mode || 'DIRECT_ENTRY',
          status: 'Pending Approval',
          submittedAt: req.requestedAt,
          submittedBy: req.requestedBy,
          title: req.title,
          ...reqData,
        };
      });
  }, [approvalQueue]);

  const submitInwardForApproval = async (payload) => {
    const requestId = `INW-REQ-${Date.now()}-${Math.floor(100 + Math.random() * 900)}`;
    const referenceId = payload.coilNo || payload.poNumber || requestId;
    const requestTitle = payload.itemLabel || `Inward Stock (${payload.summaryWeightMT || 0} MT)`;

    await submitApprovalRequest({
      requestId,
      requestType: 'INVENTORY_INWARD',
      module: 'Inventory',
      referenceId,
      referenceModel: 'Product',
      title: requestTitle,
      description: payload.mode === 'PO_LINKED' ? `PO Inward (${payload.poNumber})` : 'Direct Inward Entry',
      requestData: payload,
    });

    return { id: requestId, requestId, ...payload };
  };

  const markPendingInwardProcessed = async (requestId) => {
    await approveApprovalRequest(requestId);
  };

  const rejectPendingInward = async (requestId, reason = 'Discrepancy in inward details') => {
    await rejectApprovalRequest(requestId, reason);
  };

  const addProductionLog = (logData) => {
    const entry = {
      id: logData.id || `prod-log-${Date.now()}`,
      completedAt: logData.completedAt || new Date().toISOString(),
      date: logData.date || new Date().toISOString().split('T')[0],
      ...logData
    };
    setDailyProductionLogs(prev => [entry, ...prev]);

    if (logDbOperation) {
      logDbOperation({
        entity: 'ProductionLog',
        operation: 'INSERT',
        identifier: entry.masterCoilNo || entry.id,
        name: 'Daily Production Run',
        payload: entry,
      });
    }

    return entry;
  };

  const recordProcessedCoil = (coilData) => {
    const entry = {
      id: coilData.id || `proc-coil-${Date.now()}`,
      processedDate: coilData.processedDate || new Date().toISOString(),
      processedDateStr: coilData.processedDateStr || new Date().toISOString().split('T')[0],
      status: 'Fully Processed',
      ...coilData
    };
    setProcessedCoils(prev => [entry, ...prev.filter(c => c.coilNo !== entry.coilNo)]);
    return entry;
  };

  const addProduct = (productData) => {
    const cleanQty = Math.max(0, parseFloat(productData.quantity) || 0);
    const newProduct = {
      ...productData,
      quantity: cleanQty,
      id: `prod-${Date.now()}-${Math.floor(100 + Math.random() * 900)}`,
      lastUpdated: new Date().toISOString()
    };

    if (isCoilProduct(newProduct) && cleanQty <= 0) {
      setArchivedCoils(prev => [{
        ...newProduct,
        depletedReason: 'Created with 0 MT stock',
        archivedAt: new Date().toISOString()
      }, ...prev]);
      return newProduct;
    }

    setProducts(prev => [newProduct, ...prev]);
    
    if (productData.category) {
      setCategories(prev => prev.includes(productData.category) ? prev : [...prev, productData.category]);
    }

    if (logDbOperation) {
      logDbOperation({
        entity: 'Product',
        operation: 'INSERT',
        identifier: newProduct.sku || newProduct.coilNo || newProduct.id,
        name: newProduct.name,
        payload: newProduct,
      });
    }

    return newProduct;
  };

  const updateProduct = (id, updatedData) => {
    let removedCoil = null;
    let savedUpdatedItem = null;

    setProducts(prev => {
      return prev.reduce((acc, item) => {
        if (item.id === id || item.sku === id) {
          const updatedItem = {
            ...item,
            ...updatedData,
            lastUpdated: new Date().toISOString()
          };

          if (updatedItem.quantity !== undefined) {
            updatedItem.quantity = Math.max(0, parseFloat(updatedItem.quantity) || 0);
          }

          if (isCoilProduct(updatedItem) && updatedItem.quantity <= 0) {
            removedCoil = {
              ...updatedItem,
              quantity: 0,
              depletedReason: 'Quantity updated to 0 MT',
              archivedAt: new Date().toISOString()
            };
            return acc; // remove depleted coil from active inventory
          }

          savedUpdatedItem = updatedItem;
          acc.push(updatedItem);
          return acc;
        }

        acc.push(item);
        return acc;
      }, []);
    });

    if (savedUpdatedItem && logDbOperation) {
      logDbOperation({
        entity: 'Product',
        operation: 'UPDATE',
        identifier: savedUpdatedItem.sku || savedUpdatedItem.coilNo || savedUpdatedItem.id || id,
        name: savedUpdatedItem.name,
        payload: savedUpdatedItem,
      });
    }

    if (removedCoil) {
      setArchivedCoils(prev => [removedCoil, ...prev.filter(c => c.id !== removedCoil.id)]);
      setInwardLogs(prev => [{
        id: `inw-rem-${Date.now()}`,
        productId: removedCoil.id,
        productName: removedCoil.name,
        sku: removedCoil.sku,
        type: 'COIL_REMOVED_FROM_STOCK',
        quantityMT: 0,
        supplierInvoice: 'UPDATED_TO_0',
        heatNumber: removedCoil.coilNo || 'N/A',
        location: removedCoil.location || 'Warehouse',
        receivedBy: 'Inventory Manager',
        date: new Date().toISOString()
      }, ...prev]);

      if (logDbOperation) {
        logDbOperation({
          entity: 'Product',
          operation: 'UPDATE',
          identifier: removedCoil.sku || removedCoil.coilNo || removedCoil.id || id,
          name: removedCoil.name,
          payload: { ...removedCoil, quantity: 0, isArchived: true },
        });
      }
    }
  };

  const deleteProduct = (id) => {
    const target = products.find(item => item.id === id || item.sku === id || item.coilNo === id);
    setProducts(prev => prev.filter(item => item.id !== id && item.sku !== id && item.coilNo !== id));

    if (logDbOperation && target) {
      logDbOperation({
        entity: 'Product',
        operation: 'DELETE',
        identifier: target.sku || target.coilNo || target.id || id,
        name: target.name,
      });
    }
  };

  // Manual Stock Inwarding
  const receiveStockInward = (inwardData) => {
    const { productId, quantityMT, supplierInvoice, heatNumber, location, receivedBy } = inwardData;
    const cleanAddQty = Math.max(0, parseFloat(quantityMT) || 0);

    let targetProduct = null;

    setProducts(prev => prev.map(item => {
      if (item.id === productId || item.sku === productId) {
        targetProduct = item;
        const newQty = parseFloat((item.quantity + cleanAddQty).toFixed(3));
        const updated = {
          ...item,
          quantity: newQty,
          location: location || item.location,
          lastUpdated: new Date().toISOString()
        };
        if (logDbOperation) {
          logDbOperation({
            entity: 'Product',
            operation: 'UPDATE',
            identifier: updated.sku || updated.coilNo || updated.id,
            name: updated.name,
            payload: updated,
          });
        }
        return updated;
      }
      return item;
    }));

    if (targetProduct) {
      const newLog = {
        id: `inw-${Date.now()}`,
        productId,
        productName: targetProduct.name,
        sku: targetProduct.sku,
        quantityMT: cleanAddQty,
        supplierInvoice: supplierInvoice || 'N/A',
        heatNumber: heatNumber || 'N/A',
        location: location || targetProduct.location,
        receivedBy: receivedBy || 'Factory Manager',
        date: new Date().toISOString()
      };
      setInwardLogs(prev => [newLog, ...prev]);
    }
  };

  // Adjust Stock: Non-negative invariant + auto-removal of fully processed or sold coils
  const adjustStock = (id, delta, reason = '', source = '') => {
    const numDelta = parseFloat(delta) || 0;
    let removedCoil = null;
    let adjustedItem = null;

    setProducts(prev => {
      return prev.reduce((acc, item) => {
        if (item.id === id || item.coilNo === id || item.sku === id) {
          // Strictly prevent negative stock: clamp at 0
          const newQty = Math.max(0, parseFloat((item.quantity + numDelta).toFixed(3)));

          if (isCoilProduct(item) && newQty <= 0) {
            // Coil is fully processed or sold: REMOVE from active inventory
            removedCoil = {
              ...item,
              quantity: 0,
              depletedReason: reason || 'Stock adjusted to 0 MT / fully processed or sold',
              archivedAt: new Date().toISOString()
            };
            return acc; // remove from stock
          }

          const updated = {
            ...item,
            quantity: newQty,
            lastUpdated: new Date().toISOString()
          };
          adjustedItem = updated;
          acc.push(updated);
          return acc;
        }

        acc.push(item);
        return acc;
      }, []);
    });

    if (adjustedItem && logDbOperation) {
      logDbOperation({
        entity: 'Product',
        operation: 'UPDATE',
        identifier: adjustedItem.sku || adjustedItem.coilNo || id,
        name: adjustedItem.name,
        payload: adjustedItem,
      });
    }

    if (removedCoil) {
      setArchivedCoils(prev => [removedCoil, ...prev.filter(c => c.id !== removedCoil.id)]);
      setInwardLogs(prev => [{
        id: `log-adj-rem-${Date.now()}`,
        productId: removedCoil.id,
        productName: `${removedCoil.name} (Depleted - Removed from Stock)`,
        sku: removedCoil.sku,
        type: 'COIL_DEPLETED_REMOVED',
        quantityMT: -removedCoil.quantity,
        supplierInvoice: reason || 'FULLY_PROCESSED_OR_SOLD',
        heatNumber: removedCoil.coilNo || 'N/A',
        location: removedCoil.location || 'Warehouse',
        receivedBy: source || 'Inventory Manager',
        date: new Date().toISOString()
      }, ...prev]);
    } else if (numDelta > 0) {
      // Check if this was a restoration of a previously archived coil
      setArchivedCoils(prevArchived => {
        const archivedTarget = prevArchived.find(c => c.id === id || c.coilNo === id);
        if (archivedTarget) {
          setProducts(prevProds => {
            if (prevProds.some(p => p.id === archivedTarget.id)) return prevProds;
            return [{
              ...archivedTarget,
              quantity: Math.max(0, parseFloat(numDelta.toFixed(3))),
              lastUpdated: new Date().toISOString()
            }, ...prevProds];
          });
          return prevArchived.filter(c => c.id !== archivedTarget.id);
        }
        return prevArchived;
      });
    }
  };

  // Deduct Stock For Order: Non-negative invariant + auto-removal of sold coils
  const deductStockForOrder = (items) => {
    const removedCoils = [];

    setProducts(prev => {
      return prev.reduce((acc, product) => {
        const orderItem = items.find(i => 
          i.productId === product.id || 
          i.sku === product.sku || 
          (i.coilNo && i.coilNo === product.coilNo)
        );
        if (orderItem) {
          const deductAmount = Math.max(0, parseFloat(orderItem.quantity) || 0);
          const newQty = Math.max(0, parseFloat((product.quantity - deductAmount).toFixed(3)));

          if (isCoilProduct(product) && newQty <= 0) {
            removedCoils.push({
              ...product,
              quantity: 0,
              depletedReason: 'Fully sold in Dealer Order',
              archivedAt: new Date().toISOString()
            });
            return acc; // remove coil from active inventory
          }

          acc.push({ ...product, quantity: newQty, lastUpdated: new Date().toISOString() });
          return acc;
        }

        acc.push(product);
        return acc;
      }, []);
    });

    if (removedCoils.length > 0) {
      setArchivedCoils(prev => [...removedCoils, ...prev.filter(c => !removedCoils.some(rc => rc.id === c.id))]);
    }
  };

  // Restore Stock For Order: Supports re-adding archived coils back to active stock
  const restoreStockForOrder = (items) => {
    items.forEach(orderItem => {
      const returnQty = Math.max(0, parseFloat(orderItem.quantity) || 0);
      if (returnQty <= 0) return;

      setProducts(prev => {
        const found = prev.find(p => 
          p.id === orderItem.productId || 
          p.sku === orderItem.sku || 
          (orderItem.coilNo && p.coilNo === orderItem.coilNo)
        );
        if (found) {
          return prev.map(p => p.id === found.id
            ? { ...p, quantity: parseFloat((p.quantity + returnQty).toFixed(3)), lastUpdated: new Date().toISOString() }
            : p
          );
        }

        // Check if item was archived upon full sale
        const archived = archivedCoils.find(c => 
          c.id === orderItem.productId || 
          c.sku === orderItem.sku || 
          (orderItem.coilNo && c.coilNo === orderItem.coilNo)
        );
        if (archived) {
          setArchivedCoils(aPrev => aPrev.filter(c => c.id !== archived.id));
          return [{
            ...archived,
            quantity: returnQty,
            lastUpdated: new Date().toISOString()
          }, ...prev];
        }

        return prev;
      });
    });
  };

  // ── PRODUCTION FLOWS ────────────────────────────────────────────────────────

  /**
   * Adds a scrap stock entry (e.g. full coil tail-end leftover < 0.2 MT) to Inventory.
   */
  const addScrapStock = ({ scrapMT, coilNo = '', coilName = '', grade = '', supplier = '', jobId = '', reason = '' } = {}) => {
    const cleanScrapMT = Math.max(0, parseFloat((parseFloat(scrapMT) || 0).toFixed(3)));
    if (cleanScrapMT <= 0.0001) return null;

    const sourceLabel = coilNo || coilName || 'COIL';
    const scrapItem = {
      sku: `SCRAP-${Date.now()}-${Math.floor(100 + Math.random() * 900)}`,
      name: `Tail-End Scrap (${sourceLabel})`,
      category: 'Scrap',
      coilNo: `SCRAP-${coilNo || 'COIL'}`,
      size: 'Tail-End Off-cut / Trim (< 0.2 MT)',
      grade: grade || 'IS 2062 Scrap',
      weight: `${cleanScrapMT.toFixed(3)} MT`,
      quantity: cleanScrapMT,
      minThreshold: 0,
      unitPrice: 32000,
      costPrice: 28000,
      supplier: supplier || 'Plant Scrap Yard',
      location: 'Scrap Yard / Recycling Bay',
      date: new Date().toISOString().slice(0, 10),
      jobId: jobId || '',
      remarks: reason || `Auto-generated scrap: remaining ${(cleanScrapMT * 1000).toFixed(0)} kg (< 0.2 MT) of coil ${sourceLabel} converted to scrap after processing in ${jobId || 'Production Job'}`
    };

    return addProduct(scrapItem);
  };

  // Deducts master coil weight for production. If fully processed or balance < 0.200 MT (< 200 Kg), removes coil from stock and routes balance to scrap!
  const deductStockForProduction = (coilId, weightMT, jobId = '', extraBalanceScrapMT = 0) => {
    const cleanWt = Math.max(0, parseFloat((weightMT || 0).toFixed(3)));
    const cleanExtraScrap = Math.max(0, parseFloat((extraBalanceScrapMT || 0).toFixed(3)));
    const currentTarget = products.find(p => p.id === coilId || p.coilNo === coilId);

    let removedCoil = null;
    let scrapAddedMT = 0;
    let scrapCoilRef = null;

    if (currentTarget && isCoilProduct(currentTarget)) {
      const deductedSync = Math.max(0, parseFloat((currentTarget.quantity - cleanWt).toFixed(3)));
      if (deductedSync <= 0.0001) {
        scrapAddedMT = cleanExtraScrap;
        scrapCoilRef = cleanExtraScrap > 0 ? currentTarget : null;
        removedCoil = {
          ...currentTarget,
          quantity: 0,
          depletedReason: cleanExtraScrap > 0
            ? `Fully processed with tail-end balance (${(cleanExtraScrap * 1000).toFixed(0)} kg) converted to scrap in Job: ${jobId || 'Planned Job'}`
            : `Fully processed in Production Job: ${jobId || 'Planned Job'}`,
          archivedAt: new Date().toISOString()
        };
      } else if (deductedSync < 0.2) {
        scrapAddedMT = parseFloat((deductedSync + cleanExtraScrap).toFixed(3));
        scrapCoilRef = currentTarget;
        removedCoil = {
          ...currentTarget,
          quantity: 0,
          depletedReason: `Fully processed with tail-end balance (${(scrapAddedMT * 1000).toFixed(0)} kg) converted to scrap in Job: ${jobId || 'Planned Job'}`,
          archivedAt: new Date().toISOString()
        };
      } else if (cleanExtraScrap > 0) {
        scrapAddedMT = cleanExtraScrap;
        scrapCoilRef = currentTarget;
      }
    } else if (cleanExtraScrap > 0) {
      scrapAddedMT = cleanExtraScrap;
      scrapCoilRef = currentTarget || { coilNo: coilId, name: coilId };
    }

    setProducts(prev => {
      return prev.reduce((acc, p) => {
        if (p.id === coilId || p.coilNo === coilId) {
          // Strictly prevent negative stock: clamp at 0
          const deducted = Math.max(0, parseFloat((p.quantity - cleanWt).toFixed(3)));

          // Check if coil is fully processed (<= 0) OR if < 0.200 MT (< 200 Kg) is left
          if (isCoilProduct(p)) {
            if (deducted <= 0.0001) {
              if (!removedCoil) {
                scrapAddedMT = cleanExtraScrap;
                scrapCoilRef = cleanExtraScrap > 0 ? p : null;
                removedCoil = {
                  ...p,
                  quantity: 0,
                  depletedReason: cleanExtraScrap > 0
                    ? `Fully processed with tail-end balance (${(cleanExtraScrap * 1000).toFixed(0)} kg) converted to scrap in Job: ${jobId || 'Planned Job'}`
                    : `Fully processed in Production Job: ${jobId || 'Planned Job'}`,
                  archivedAt: new Date().toISOString()
                };
              }
              return acc; // REMOVE master coil from active stock!
            } else if (deducted < 0.2) {
              if (!removedCoil) {
                scrapAddedMT = parseFloat((deducted + cleanExtraScrap).toFixed(3));
                scrapCoilRef = p;
                removedCoil = {
                  ...p,
                  quantity: 0,
                  depletedReason: `Fully processed with tail-end balance (${(scrapAddedMT * 1000).toFixed(0)} kg) converted to scrap in Job: ${jobId || 'Planned Job'}`,
                  archivedAt: new Date().toISOString()
                };
              }
              return acc; // REMOVE master coil from active stock as it is now converted to scrap!
            }
          }

          acc.push({ ...p, quantity: deducted, lastUpdated: new Date().toISOString() });
          return acc;
        }

        acc.push(p);
        return acc;
      }, []);
    });

    // If tail-end balance (< 0.2 MT) was converted to scrap, add a Scrap product entry to inventory
    if (scrapAddedMT > 0 && scrapCoilRef) {
      addScrapStock({
        scrapMT: scrapAddedMT,
        coilNo: scrapCoilRef.coilNo,
        coilName: scrapCoilRef.name,
        grade: scrapCoilRef.grade,
        supplier: scrapCoilRef.supplier,
        jobId
      });
    }

    if (removedCoil) {
      setArchivedCoils(prev => [removedCoil, ...prev.filter(c => c.id !== removedCoil.id)]);
      recordProcessedCoil({
        id: `proc-${removedCoil.id}-${Date.now()}`,
        coilId: removedCoil.id,
        coilNo: removedCoil.coilNo || removedCoil.sku || removedCoil.id,
        heatNumber: removedCoil.heatNumber || removedCoil.heatNo || 'HT-2026-X',
        grade: removedCoil.grade || 'HR Steel IS 2062',
        thickness: removedCoil.thickness || (removedCoil.size ? removedCoil.size.split('x')[0] : '2.50'),
        width: removedCoil.width || (removedCoil.size ? removedCoil.size.split('x')[1] : '1250'),
        initialWeightMT: (removedCoil.initialQuantity || removedCoil.originalWeight || cleanWt).toString(),
        processedWeightMT: cleanWt.toFixed(3),
        producedWeightMT: (cleanWt * 0.985).toFixed(3),
        scrapMT: (cleanWt * 0.015 + scrapAddedMT).toFixed(3),
        yieldPercent: '98.5',
        supplier: removedCoil.supplier || 'SAIL / Tata Steel',
        inwardDate: removedCoil.date || '2026-09-20',
        processedDate: new Date().toISOString(),
        processedDateStr: new Date().toISOString().split('T')[0],
        jobId: jobId || 'PRODUCTION_JOB',
        status: 'Fully Processed'
      });
    }

    setInwardLogs(prev => [{
      id: `prd-out-${Date.now()}`,
      productId: coilId,
      productName: removedCoil ? `${removedCoil.name} (Fully Processed - Removed from Stock)` : 'Coil Stock Deduction',
      type: removedCoil ? 'COIL_FULLY_PROCESSED' : 'PRODUCTION_DEDUCTION',
      quantityMT: -cleanWt,
      supplierInvoice: jobId || 'PRODUCTION',
      heatNumber: removedCoil?.coilNo || 'N/A',
      location: 'Factory Production Floor',
      receivedBy: 'Factory Manager',
      date: new Date().toISOString()
    }, ...prev]);
  };

  // Restore Master Coil Stock (e.g. if an uncompleted production job is cancelled/deleted)
  const restoreCoilStock = (coilId, coilNo, weightToRestore, details = {}) => {
    const restoreQty = Math.max(0, parseFloat(weightToRestore) || 0);
    if (restoreQty <= 0) return;

    let restoredItem = null;

    setProducts(prev => {
      const existing = prev.find(p => p.id === coilId || (coilNo && p.coilNo === coilNo));
      if (existing) {
        return prev.map(p => p.id === existing.id
          ? { ...p, quantity: parseFloat((p.quantity + restoreQty).toFixed(3)), lastUpdated: new Date().toISOString() }
          : p
        );
      }

      const archived = archivedCoils.find(c => c.id === coilId || (coilNo && c.coilNo === coilNo));
      restoredItem = archived ? {
        ...archived,
        quantity: restoreQty,
        lastUpdated: new Date().toISOString()
      } : {
        id: coilId || `prod-${Date.now()}`,
        sku: details.sku || `COIL-${coilNo || Date.now()}`,
        name: details.coilName || `Restored Master Coil ${coilNo || ''}`.trim(),
        category: 'Coils',
        coilNo: coilNo || `K-${Math.floor(1000 + Math.random() * 9000)}`,
        size: details.size || `${details.thickness || '3.0mm'} x ${details.width || '1250mm'} x C`,
        grade: details.grade || 'IS 2062 E250',
        unitPrice: 58500,
        costPrice: 47500,
        minThreshold: 5,
        quantity: restoreQty,
        location: 'Coil Yard Bay B-1',
        lastUpdated: new Date().toISOString()
      };

      return [restoredItem, ...prev];
    });

    setArchivedCoils(prev => prev.filter(c => c.id !== coilId && (!coilNo || c.coilNo !== coilNo)));

    setInwardLogs(prev => [{
      id: `log-res-${Date.now()}`,
      productId: coilId || restoredItem?.id || 'COIL',
      productName: restoredItem?.name || `Restored Master Coil ${coilNo || ''}`,
      sku: restoredItem?.sku || coilNo || 'COIL',
      type: 'COIL_RESTORED_TO_STOCK',
      quantityMT: restoreQty,
      supplierInvoice: details.reason || 'PLAN_CANCELLED_OR_RESTORED',
      heatNumber: coilNo || 'N/A',
      location: 'Coil Yard Bay B-1',
      receivedBy: 'Factory Manager',
      date: new Date().toISOString()
    }, ...prev]);
  };

  // Called after a production job COMPLETES — adds finished goods to inventory.
  const addProductionStock = (items) => {
    items.forEach(item => {
      const cleanQty = Math.max(0, parseFloat((item.quantity || 0).toFixed(3)));
      const normSize = (item.size || '').replace(/\s+/g, '').toLowerCase();
      const normGrade = (item.grade || '').replace(/\s+/g, '').toLowerCase();

      setProducts(prev => {
        const existingIndex = prev.findIndex(p => 
          p.category === item.category && 
          (p.size || '').replace(/\s+/g, '').toLowerCase() === normSize &&
          (p.grade || '').replace(/\s+/g, '').toLowerCase() === normGrade
        );

        if (existingIndex >= 0) {
          const updated = [...prev];
          const target = updated[existingIndex];
          updated[existingIndex] = {
            ...target,
            quantity: parseFloat((target.quantity + cleanQty).toFixed(3)),
            lastUpdated: new Date().toISOString()
          };
          return updated;
        } else {
          const newProduct = {
            ...item,
            quantity: cleanQty,
            id: item.id || `prod-${Date.now()}-${Math.floor(Math.random() * 9999)}`,
            minThreshold: 5,
            lastUpdated: new Date().toISOString()
          };
          return [newProduct, ...prev];
        }
      });

      setInwardLogs(prev => [{
        id: `prd-in-${Date.now()}-${Math.floor(Math.random() * 9999)}`,
        productId: item.id || item.sku,
        productName: item.name,
        sku: item.sku,
        category: item.category,
        size: item.size,
        grade: item.grade,
        thickness: item.thickness,
        width: item.width,
        length: item.length,
        type: 'PRODUCTION_OUTPUT',
        quantityMT: cleanQty,
        supplierInvoice: item.jobId || 'PRODUCTION',
        heatNumber: 'N/A',
        location: item.location || 'Factory Store',
        receivedBy: 'Factory Manager',
        date: new Date().toISOString()
      }, ...prev]);
    });
  };

  const clearAllInventory = () => {
    setProducts([]);
    setCategories(INITIAL_CATEGORIES);
    setArchivedCoils([]);
    setInwardLogs([]);
    setProcessedCoils([]);
    setDailyProductionLogs([]);
    localStorage.removeItem('inventory_app_products_v4');
    localStorage.removeItem('inventory_app_products');
    localStorage.removeItem('inventory_app_categories_v4');
    localStorage.removeItem('inventory_app_categories');
    localStorage.removeItem('inventory_app_inward_logs_v4');
    localStorage.removeItem('inventory_app_inward_logs');
    localStorage.removeItem('inventory_app_archived_coils_v1');
    localStorage.removeItem('inventory_app_fully_processed_coils_v1');
    localStorage.removeItem('inventory_app_daily_production_logs_v1');
    localStorage.removeItem('kashi_nath_steel_deleted_ledger_keys_v1');
    localStorage.removeItem('kashi_nath_steel_ledger_overrides_v1');
  };

  const resetToSampleData = () => {
    clearAllInventory();
  };

  // Helper Metrics & Stock Nearing Finish Items
  const totalProductsCount = products.length;
  const totalStockQuantity = products.reduce((sum, p) => sum + p.quantity, 0); // Total MT
  const totalStockRetailValue = products.reduce((sum, p) => sum + (p.quantity * p.unitPrice), 0);
  const totalStockCostValue = products.reduce((sum, p) => sum + (p.quantity * p.costPrice), 0);
  
  const lowStockItems = products.filter(p => isProductLowStock(p, products));
  const nearingFinishItems = lowStockItems;
  const outOfStockItems = products.filter(p => (parseFloat(p.quantity) || 0) === 0 && !isScrap(p) && !isSlitCoil(p) && !(isSheet(p) && hasMatchingMasterCoilInStock(p, products)));

  return (
    <InventoryContext.Provider value={{
      products,
      categories,
      inwardLogs,
      archivedCoils,
      processedCoils,
      recordProcessedCoil,
      dailyProductionLogs,
      addProductionLog,
      isCoilProduct,
      isSlitCoil,
      isSheet,
      isMasterCoil,
      isScrap,
      hasMatchingMasterCoilInStock,
      isProductLowStock,
      addProduct,
      updateProduct,
      deleteProduct,
      receiveStockInward,
      pendingInwards,
      submitInwardForApproval,
      markPendingInwardProcessed,
      rejectPendingInward,
      adjustStock,
      deductStockForOrder,
      restoreStockForOrder,
      deductStockForProduction,
      addScrapStock,
      restoreCoilStock,
      addProductionStock,
      clearAllInventory,
      resetToSampleData,
      metrics: {
        totalProductsCount,
        totalStockQuantity,
        totalStockRetailValue,
        totalStockCostValue,
        lowStockCount: lowStockItems.length,
        outOfStockCount: outOfStockItems.length,
        nearingFinishCount: nearingFinishItems.length,
        archivedCoilsCount: archivedCoils.length,
        processedCoilsCount: processedCoils.length,
        dailyProductionLogsCount: dailyProductionLogs.length,
        nearingFinishItems,
        lowStockItems,
        outOfStockItems
      }
    }}>
      {children}
    </InventoryContext.Provider>
  );
};

export const useInventory = () => {
  const context = useContext(InventoryContext);
  if (!context) {
    throw new Error('useInventory must be used within an InventoryProvider');
  }
  return context;
};
