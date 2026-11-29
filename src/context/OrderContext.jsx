import React, { createContext, useContext, useState, useEffect } from 'react';
import { INITIAL_ORDERS } from '../utils/mockData';
import { useInventory } from './InventoryContext';
import { useDb } from './DbContext';
import { getSheetsLedgerStock, checkSheetItemAvailability } from '../utils/sheetsLedger';
import { sanitizeGstNumber } from '../utils/formatters';
import {
  CUSTOMER_MASTER_DATA,
  MASTER_STATES,
  MASTER_REGISTRATION_TYPES,
  getMasterCustomerByCode,
  getMasterCustomerByName
} from '../data/customerMasterData';

const OrderContext = createContext(null);

export const ORDER_STATUSES = ['Pending Approval', 'Pending', 'Processing', 'Ready for Dispatch', 'Partially Dispatched', 'Completed', 'Cancelled'];

export const DEFAULT_CUSTOMERS = CUSTOMER_MASTER_DATA;

export const OrderProvider = ({ children }) => {
  const { 
    logDbOperation, 
    fetchDbData, 
    latestDbData,
    approvalQueue = [], 
    submitApprovalRequest, 
    approveApprovalRequest, 
    rejectApprovalRequest 
  } = useDb();
  const { products, inwardLogs, adjustStock, deductStockForProduction } = useInventory();

  // ── CUSTOMERS DIRECTORY WITH NUMBER, GST & ADDRESS PICKUP ────────────────────
  const [customers, setCustomers] = useState(() => {
    const saved = localStorage.getItem('inventory_app_customers_v2') || localStorage.getItem('inventory_app_customers_v1');
    if (saved) {
      try {
        const parsed = JSON.parse(saved);
        if (Array.isArray(parsed) && parsed.length >= 800) return parsed;
      } catch (e) {}
    }
    return CUSTOMER_MASTER_DATA;
  });

  const [orders, setOrders] = useState(() => {
    const saved = localStorage.getItem('kashi_nath_steel_orders_v5') || localStorage.getItem('ispat_steel_orders_v4');
    if (saved) {
      try {
        return JSON.parse(saved);
      } catch (e) {
        console.error('Failed to parse saved orders:', e);
      }
    }
    return INITIAL_ORDERS;
  });

  // Synchronize orders directly with MongoDB Atlas whenever latestDbData updates
  useEffect(() => {
    if (!latestDbData || !latestDbData.isConnected) return;
    if (Array.isArray(latestDbData.orders)) {
      setOrders(latestDbData.orders.map(o => ({
        ...o,
        id: o.orderId || o._id || o.id,
      })));
    }
    if (Array.isArray(latestDbData.customers) && latestDbData.customers.length > 0) {
      setCustomers(latestDbData.customers);
    } else {
      setCustomers(prev => (prev && prev.length >= 800 ? prev : CUSTOMER_MASTER_DATA));
    }
  }, [latestDbData]);

  // ── DAILY DISPATCH LOGS (Requirement 4) ──────────────────────────────────────
  const [dailyDispatchLogs, setDailyDispatchLogs] = useState(() => {
    const saved = localStorage.getItem('inventory_app_daily_dispatch_logs_v1');
    if (saved) {
      try {
        const parsed = JSON.parse(saved);
        if (Array.isArray(parsed)) {
          // Strictly retain real user dispatch records; filter out any legacy mock dispatches
          return parsed.filter(l => !String(l.id || '').startsWith('disp-log-'));
        }
      } catch (e) {}
    }
    return [];
  });

  useEffect(() => {
    localStorage.setItem('kashi_nath_steel_orders_v5', JSON.stringify(orders));
  }, [orders]);

  useEffect(() => {
    localStorage.setItem('inventory_app_customers_v2', JSON.stringify(customers));
    localStorage.setItem('inventory_app_customers_v1', JSON.stringify(customers));
  }, [customers]);

  useEffect(() => {
    localStorage.setItem('inventory_app_daily_dispatch_logs_v1', JSON.stringify(dailyDispatchLogs));
  }, [dailyDispatchLogs]);

  // ── CUSTOMER MANAGEMENT & AUTO-PICKUP HELPERS ────────────────────────────────
  const getCustomerByNumber = (customerNumber) => {
    if (!customerNumber) return null;
    const clean = String(customerNumber).trim().toUpperCase();
    return (customers || []).find(c => 
      String(c.customerNumber || '').trim().toUpperCase() === clean ||
      String(c.customerCode || '').trim().toUpperCase() === clean
    ) || getMasterCustomerByCode(clean) || null;
  };

  const getCustomerByName = (customerName) => {
    if (!customerName) return null;
    const clean = String(customerName).trim().toLowerCase();
    return (customers || []).find(c => 
      String(c.customerName || '').trim().toLowerCase() === clean
    ) || getMasterCustomerByName(clean) || null;
  };

  const addCustomer = (customerData) => {
    const custNum = customerData.customerNumber 
      ? String(customerData.customerNumber).trim().toUpperCase()
      : `CUST-${1000 + customers.length + 1}`;

    const newCustomer = {
      customerNumber: custNum,
      customerName: customerData.customerName || 'Registered Steel Dealer',
      gstNumber: sanitizeGstNumber(customerData.gstNumber || ''),
      billingAddress: customerData.billingAddress || '',
      shippingAddress: customerData.shippingAddress || customerData.billingAddress || '',
      customerPhone: customerData.customerPhone || '',
      customerEmail: customerData.customerEmail || '',
      creditPeriodDays: customerData.creditPeriodDays !== undefined ? parseInt(customerData.creditPeriodDays) : 30,
      createdAt: new Date().toISOString()
    };

    setCustomers(prev => {
      const idx = prev.findIndex(c => c.customerNumber === custNum);
      if (idx >= 0) {
        const copy = [...prev];
        copy[idx] = { ...copy[idx], ...newCustomer };
        return copy;
      }
      return [...prev, newCustomer];
    });

    return newCustomer;
  };

  const updateCustomer = (customerNumber, updatedData) => {
    let updatedCust = null;
    setCustomers(prev => prev.map(c => {
      if (c.customerNumber === customerNumber) {
        updatedCust = { ...c, ...updatedData };
        return updatedCust;
      }
      return c;
    }));

    if (logDbOperation && updatedCust) {
      logDbOperation({
        entity: 'Customer',
        operation: 'UPDATE',
        identifier: customerNumber,
        name: updatedCust.customerName,
        payload: updatedCust,
      });
    }
  };

  const deleteCustomer = (customerNumber) => {
    const target = customers.find(c => c.customerNumber === customerNumber);
    setCustomers(prev => prev.filter(c => c.customerNumber !== customerNumber));

    if (logDbOperation && target) {
      logDbOperation({
        entity: 'Customer',
        operation: 'DELETE',
        identifier: customerNumber,
        name: target.customerName,
      });
    }
  };

  // Assign Customer Number to an existing order (or assign later)
  const assignCustomerNumber = (orderId, customerNumber, extraDetails = {}) => {
    const cust = getCustomerByNumber(customerNumber) || {};
    const finalCustNumber = customerNumber || cust.customerNumber || '';
    const finalCustName = extraDetails.customerName || cust.customerName;
    const finalGst = sanitizeGstNumber(extraDetails.gstNumber || cust.gstNumber || '');
    const finalBilling = extraDetails.billingAddress || cust.billingAddress || '';
    const finalShipping = extraDetails.shippingAddress || cust.shippingAddress || finalBilling;
    const finalPhone = extraDetails.customerPhone || cust.customerPhone || '';
    const finalEmail = extraDetails.customerEmail || cust.customerEmail || '';

    // If new customer details provided with customerNumber, ensure it's recorded in master
    if (finalCustNumber && finalCustName) {
      addCustomer({
        customerNumber: finalCustNumber,
        customerName: finalCustName,
        gstNumber: finalGst,
        billingAddress: finalBilling,
        shippingAddress: finalShipping,
        customerPhone: finalPhone,
        customerEmail: finalEmail
      });
    }

    setOrders(prev => prev.map(o => {
      if (o.id === orderId) {
        return {
          ...o,
          customerNumber: finalCustNumber,
          customerName: finalCustName || o.customerName,
          gstNumber: finalGst || o.gstNumber,
          billingAddress: finalBilling || o.billingAddress,
          shippingAddress: finalShipping || o.shippingAddress,
          customerPhone: finalPhone || o.customerPhone,
          customerEmail: finalEmail || o.customerEmail
        };
      }
      return o;
    }));

    return { success: true, orderId, customerNumber: finalCustNumber };
  };

  const addDispatchLog = (dispatchData) => {
    const entry = {
      id: dispatchData.id || `disp-log-${Date.now()}`,
      dispatchedAt: dispatchData.dispatchedAt || new Date().toISOString(),
      date: dispatchData.date || new Date().toISOString().split('T')[0],
      ...dispatchData
    };
    setDailyDispatchLogs(prev => [entry, ...prev]);
    return entry;
  };

  // Auto-synchronize orders status with ledger availability:
  // If an order was previously saved as 'Ready for Dispatch' but materials are unavailable
  // and it has NOT been explicitly produced or marked readyForDO, normalize its status to 'Pending'!
  useEffect(() => {
    setOrders(prevOrders => {
      let hasChange = false;
      const ledgerRows = getSheetsLedgerStock(products, inwardLogs, prevOrders, 'All');

      const nextOrders = prevOrders.map(order => {
        if (
          order.status === 'Pending Approval' ||
          order.status === 'Completed' ||
          order.status === 'Dispatched' ||
          order.status === 'Delivered' ||
          order.status === 'Cancelled' ||
          order.status === 'Partially Dispatched' ||
          order.status === 'Processing'
        ) {
          return order;
        }

        if (order.readyForDO || order.produced) {
          if (order.status !== 'Ready for Dispatch') {
            hasChange = true;
            return { ...order, status: 'Ready for Dispatch' };
          }
          return order;
        }

        // Live availability check
        let orderAvailable = true;
        (order.items || []).forEach(item => {
          const reqQty = Math.max(0, (parseFloat(item.quantity) || 0) - (parseFloat(item.dispatchedQty) || 0));
          if (reqQty <= 0) return;
          const orderTypeLower = (item.orderType || '').toLowerCase();
          const nameLower = (item.name || '').toLowerCase();
          const catLower = (item.category || '').toLowerCase();
          const isSheetOrSlit = orderTypeLower.includes('sheet') || orderTypeLower.includes('slit') ||
            catLower.includes('sheet') || catLower.includes('slit') ||
            nameLower.includes('sheet') || nameLower.includes('slit');

          if (isSheetOrSlit) {
            const avail = checkSheetItemAvailability(item, ledgerRows);
            if (!avail || !avail.isAvailable) orderAvailable = false;
          } else {
            const prod = products.find(p => 
              (item.productId && p.id === item.productId) || 
              (item.sku && item.sku !== 'N/A' && p.sku === item.sku) || 
              (item.coilNo && p.coilNo && p.coilNo.toLowerCase() === item.coilNo.toLowerCase())
            );
            if (!prod || (parseFloat(prod.quantity) || 0) < reqQty) orderAvailable = false;
          }
        });

        if (order.status === 'Ready for Dispatch' && !orderAvailable) {
          hasChange = true;
          return { ...order, status: 'Pending' };
        }
        return order;
      });

      return hasChange ? nextOrders : prevOrders;
    });
  }, [products, inwardLogs]);

  // Evaluates item-level readiness status: 'Ready for Dispatch' | 'Under Processing' | 'Pending' | 'Dispatched'
  const checkOrderItemStatus = (item, order = {}) => {
    const totalQty = parseFloat(item.quantity) || 0;
    const dispatchedQty = parseFloat(item.dispatchedQty) || 0;
    const isOrderComplete = order.status === 'Completed' || order.status === 'Delivered';

    if (isOrderComplete || (dispatchedQty >= totalQty && totalQty > 0)) {
      return {
        status: 'Dispatched',
        isReady: false,
        isProcessing: false,
        isPending: false,
        isDispatched: true,
        availableMT: 0,
        shortageMT: 0,
        reason: 'Consignment fulfilled & dispatched'
      };
    }

    // Explicit readiness overrides (if order or item marked produced / readyForDO)
    const isOrderReadyOverride = (order.readyForDO || order.produced) && order.status !== 'Partially Dispatched';
    if (isOrderReadyOverride || item.produced || item.readyForDO || item.status === 'Ready for Dispatch') {
      const remainingQty = item.dispatchQty !== undefined 
        ? parseFloat(item.dispatchQty) || 0
        : Math.max(0, parseFloat((totalQty - dispatchedQty).toFixed(3)));
      return {
        status: 'Ready for Dispatch',
        isReady: true,
        isProcessing: false,
        isPending: false,
        isDispatched: false,
        availableMT: remainingQty,
        shortageMT: 0,
        reason: 'Produced & confirmed ready for dispatch'
      };
    }

    // Check live material availability from warehouse / sheets ledger
    const remainingQty = item.dispatchQty !== undefined 
      ? parseFloat(item.dispatchQty) || 0
      : Math.max(0, parseFloat((totalQty - dispatchedQty).toFixed(3)));

    const ledgerRows = getSheetsLedgerStock(products, inwardLogs, orders, 'All');

    const orderTypeLower = (item.orderType || '').toLowerCase();
    const nameLower = (item.name || '').toLowerCase();
    const catLower = (item.category || '').toLowerCase();
    const isSheetOrSlit = orderTypeLower.includes('sheet') || orderTypeLower.includes('slit') ||
      catLower.includes('sheet') || catLower.includes('slit') ||
      nameLower.includes('sheet') || nameLower.includes('slit');

    let isAvailable = false;
    let availableMT = 0;
    let availablePcs = 0;
    let shortageMT = remainingQty;
    let shortagePcs = parseInt(item.pieces) || 0;
    let shortageReason = '';

    if (isSheetOrSlit) {
      const sheetAvail = checkSheetItemAvailability(item, ledgerRows);
      if (sheetAvail && sheetAvail.isAvailable) {
        isAvailable = true;
        availableMT = sheetAvail.availableMT;
        availablePcs = sheetAvail.availablePcs;
      } else {
        availableMT = sheetAvail ? sheetAvail.availableMT : 0;
        availablePcs = sheetAvail ? sheetAvail.availablePcs : 0;
        shortageMT = sheetAvail ? sheetAvail.shortageMT : remainingQty;
        shortagePcs = sheetAvail ? sheetAvail.shortagePcs : (parseInt(item.pieces) || 0);
        shortageReason = sheetAvail && sheetAvail.found 
          ? `Shortage: Only ${sheetAvail.availablePcs} pcs (${sheetAvail.availableMT} MT) in Sheets Ledger` 
          : 'Specification Not in Sheets Ledger (Requires Production)';
      }
    } else {
      const prod = products.find(p => 
        (item.productId && p.id === item.productId) || 
        (item.sku && item.sku !== 'N/A' && p.sku === item.sku) ||
        (item.coilNo && p.coilNo && p.coilNo.toLowerCase() === item.coilNo.toLowerCase())
      );
      const prodStock = prod ? (parseFloat(prod.quantity) || 0) : 0;
      if (prod && prodStock >= remainingQty) {
        isAvailable = true;
        availableMT = prodStock;
      } else {
        availableMT = prodStock;
        shortageMT = Math.max(0, parseFloat((remainingQty - prodStock).toFixed(3)));
        shortageReason = prod 
          ? `Shortage: Only ${prodStock} MT master coil stock available` 
          : 'Coil not found in active inventory';
      }
    }

    if (isAvailable) {
      return {
        status: 'Ready for Dispatch',
        isReady: true,
        isProcessing: false,
        isPending: false,
        isDispatched: false,
        availableMT,
        availablePcs,
        shortageMT: 0,
        shortagePcs: 0,
        reason: 'Stock confirmed in factory ledger/inventory'
      };
    }

    // Material is not available in stock: check if under processing
    const isOrderInProcessing = order.sentToProduction || order.status === 'Processing' || order.status === 'In Production' || item.inProduction || item.status === 'Under Processing' || item.status === 'Processing';
    if (isOrderInProcessing) {
      return {
        status: 'Under Processing',
        isReady: false,
        isProcessing: true,
        isPending: false,
        isDispatched: false,
        availableMT,
        availablePcs,
        shortageMT,
        shortagePcs,
        reason: shortageReason ? `${shortageReason} (In Production)` : 'In Production Planning'
      };
    }

    // Otherwise it is Pending
    return {
      status: 'Pending',
      isReady: false,
      isProcessing: false,
      isPending: true,
      isDispatched: false,
      availableMT,
      availablePcs,
      shortageMT,
      shortagePcs,
      reason: shortageReason || 'Material shortage — awaiting production'
    };
  };

  // Summarizes ready vs processing vs pending items in numbers
  const getOrderItemsSummary = (order = {}) => {
    const items = order.items || [];
    let readyCount = 0;
    let processingCount = 0;
    let pendingCount = 0;
    let dispatchedCount = 0;

    const itemDetails = items.map(item => {
      const itemStatus = checkOrderItemStatus(item, order);
      if (itemStatus.status === 'Ready for Dispatch') readyCount++;
      else if (itemStatus.status === 'Under Processing') processingCount++;
      else if (itemStatus.status === 'Pending') pendingCount++;
      else if (itemStatus.status === 'Dispatched') dispatchedCount++;
      return {
        ...item,
        itemStatus
      };
    });

    return {
      totalItems: items.length,
      readyCount,
      processingCount,
      pendingCount,
      dispatchedCount,
      allReady: readyCount === items.length && items.length > 0,
      hasPending: pendingCount > 0,
      hasProcessing: processingCount > 0,
      itemDetails
    };
  };

  // Check overall material availability for order items
  const checkMaterialAvailability = (orderItems, order = {}) => {
    let isFullyAvailable = true;
    const missingItems = [];

    (orderItems || []).forEach(item => {
      const statusObj = checkOrderItemStatus(item, order);
      if (!statusObj.isReady && !statusObj.isDispatched) {
        isFullyAvailable = false;
        missingItems.push({
          productId: item.productId || '',
          name: item.name || `${item.materialType || ''} ${item.orderType || 'Sheet'} (${item.thickness || ''} × ${item.width || ''}${item.length ? ` × ${item.length}` : ''})`.trim(),
          sku: item.sku || 'N/A',
          requested: parseFloat(item.quantity) || 0,
          available: statusObj.availableMT || 0,
          shortage: statusObj.shortageMT,
          availablePcs: statusObj.availablePcs || 0,
          shortagePcs: statusObj.shortagePcs || 0,
          reason: statusObj.reason
        });
      }
    });

    return { isFullyAvailable, missingItems };
  };

  // Create new dealer order (handles Purchase submission for Admin approval vs Admin direct entry)
  const createOrder = (orderData, user = null) => {
    const newId = orderData.id || `KNS/SO/${new Date().getFullYear()}/${Math.floor(1000 + Math.random() * 9000)}`;

    const { isFullyAvailable } = checkMaterialAvailability(orderData.items || []);
    
    // Any order created by a non-Admin user (e.g. Sales) goes to Admin for approval
    const isPendingApproval = orderData.status === 'Pending Approval' || 
      orderData.approvalStatus === 'Pending Approval' || 
      (user && user.role !== 'Admin');

    const initialStatus = isPendingApproval ? 'Pending Approval' : (isFullyAvailable ? 'Ready for Dispatch' : 'Pending');
    const approvalStatus = isPendingApproval ? 'Pending Approval' : 'Approved';

    const creditDays = (orderData.creditPeriodDays !== undefined && orderData.creditPeriodDays !== null && !isNaN(parseInt(orderData.creditPeriodDays))) 
      ? parseInt(orderData.creditPeriodDays) 
      : 30;

    // Lookup customer or auto-assign customerNumber
    let custNum = orderData.customerNumber ? String(orderData.customerNumber).trim().toUpperCase() : '';
    let matchedCustomer = custNum ? getCustomerByNumber(custNum) : getCustomerByName(orderData.customerName);
    if (!custNum && matchedCustomer?.customerNumber) {
      custNum = matchedCustomer.customerNumber;
    }
    const finalGst = sanitizeGstNumber(orderData.gstNumber || matchedCustomer?.gstNumber || '');
    const finalBilling = orderData.billingAddress || matchedCustomer?.billingAddress || '';
    const finalShipping = orderData.shippingAddress || matchedCustomer?.shippingAddress || finalBilling;

    // If customer details provided, sync to customer master directory
    if (orderData.customerName) {
      addCustomer({
        customerNumber: custNum,
        customerName: orderData.customerName,
        gstNumber: finalGst,
        billingAddress: finalBilling,
        shippingAddress: finalShipping,
        customerPhone: orderData.customerPhone || matchedCustomer?.customerPhone || '',
        customerEmail: orderData.customerEmail || matchedCustomer?.customerEmail || '',
        creditPeriodDays: creditDays
      });
    }

    const newOrder = {
      id: newId,
      orderId: newId,
      customerNumber: custNum,
      customerName: orderData.customerName,
      gstNumber: finalGst,
      customerEmail: orderData.customerEmail || matchedCustomer?.customerEmail || '',
      customerPhone: orderData.customerPhone || matchedCustomer?.customerPhone || '',
      billingAddress: finalBilling,
      shippingAddress: finalShipping,
      creditPeriodDays: creditDays,
      dueDate: orderData.dueDate || (creditDays === 0 ? new Date().toISOString() : new Date(Date.now() + creditDays * 86400000).toISOString()),
      notes: orderData.notes || '',
      remarks: orderData.remarks || orderData.notes || '',
      status: initialStatus,
      approvalStatus,
      submittedBy: orderData.submittedBy || (user ? {
        id: user.id,
        name: user.name,
        role: user.role,
        at: new Date().toISOString()
      } : null),
      approvedBy: !isPendingApproval ? (user ? {
        id: user.id,
        name: user.name,
        role: user.role,
        at: new Date().toISOString()
      } : { name: 'Admin', role: 'Admin', at: new Date().toISOString() }) : null,
      items: (orderData.items || []).map(i => ({
        ...i,
        name: i.name || i.productName || 'Steel Item',
        productName: i.productName || i.name || 'Steel Item',
        quantity: i.quantity !== undefined ? (parseFloat(i.quantity) || 0) : (parseFloat(i.quantityMT) || 0),
        quantityMT: i.quantityMT !== undefined ? (parseFloat(i.quantityMT) || 0) : (parseFloat(i.quantity) || 0),
        dispatchedQty: 0
      })),
      dispatches: [],
      totalAmount: orderData.totalAmount || 0,
      createdAt: new Date().toISOString()
    };

    setOrders(prev => [newOrder, ...prev]);

    // Deduct master coil stock for production orders ONLY IF ALREADY APPROVED
    if (!isPendingApproval && orderData.items && orderData.items.length > 0) {
      orderData.items.forEach(item => {
        const needsProduction = item.orderType === 'Sheets' || item.orderType === 'Slit Coils';
        if (needsProduction && item.coilId && item.quantity) {
          deductStockForProduction(
            item.coilId,
            parseFloat(item.quantity) || 0,
            `Order ${newId}`
          );
        }
      });
    }

    if (!isPendingApproval && logDbOperation) {
      logDbOperation({
        entity: 'Order',
        operation: 'INSERT',
        identifier: newOrder.id,
        name: newOrder.customerName,
        payload: { ...newOrder, orderId: newOrder.id },
      });
    }

    // Submit to MongoDB approvalQueue if pending approval
    if (isPendingApproval && submitApprovalRequest) {
      submitApprovalRequest({
        requestId: `APPR-ORD-${Date.now()}-${Math.floor(100 + Math.random() * 900)}`,
        requestType: 'ORDER',
        module: 'Sales / Orders',
        referenceId: newOrder.id,
        referenceModel: 'Order',
        title: `Sale Order #${newOrder.id} - ${newOrder.customerName}`,
        description: `Sale Order for ${newOrder.customerName} (${(newOrder.items || []).length} items, total ₹${parseFloat(newOrder.totalAmount || 0).toLocaleString('en-IN')})`,
        requestData: newOrder,
        notes: newOrder.remarks || newOrder.notes || '',
      });
    }

    return newOrder;
  };

  // Approve Order (Admin only): Moves order from 'Pending Approval' into active Order Pipeline
  const approveOrder = async (orderId, adminNotes = '', adminUser = null) => {
    // If request exists in MongoDB approvalQueue, approve it through the API first
    const queueItem = (approvalQueue || []).find(
      r => (r.referenceId === orderId || r.requestData?.id === orderId || r.requestData?.orderId === orderId) && (r.status === 'pending' || r.status === 'PENDING_ADMIN_APPROVAL' || !r.status)
    );
    let handledByCentralQueue = false;
    if (queueItem && approveApprovalRequest) {
      const apiRes = await approveApprovalRequest(queueItem.requestId, adminNotes);
      if (!apiRes || !apiRes.success) {
        return {
          success: false,
          message: apiRes?.message || `Failed to approve Order ${orderId} in database.`
        };
      }
      handledByCentralQueue = true;
    }

    let approvedOrderObj = null;
    let nextStatus = 'Pending';

    setOrders(prev => prev.map(o => {
      if (o.id === orderId || o.orderId === orderId) {
        const { isFullyAvailable } = checkMaterialAvailability(o.items || []);
        nextStatus = isFullyAvailable ? 'Ready for Dispatch' : 'Pending';

        const updated = {
          ...o,
          status: nextStatus,
          approvalStatus: 'Approved',
          approvedAt: new Date().toISOString(),
          approvedBy: {
            name: adminUser?.name || 'Admin',
            role: 'Admin',
            notes: adminNotes || ''
          }
        };
        approvedOrderObj = updated;
        return updated;
      }
      return o;
    }));

    if (approvedOrderObj) {
      // Deduct master coil stock for production items now that it's approved
      if (approvedOrderObj.items && approvedOrderObj.items.length > 0) {
        approvedOrderObj.items.forEach(item => {
          const needsProduction = item.orderType === 'Sheets' || item.orderType === 'Slit Coils';
          if (needsProduction && item.coilId && item.quantity) {
            deductStockForProduction(
              item.coilId,
              parseFloat(item.quantity) || 0,
              `Order ${approvedOrderObj.id}`
            );
          }
        });
      }

      if (!handledByCentralQueue && logDbOperation) {
        await logDbOperation({
          entity: 'Order',
          operation: 'UPDATE',
          identifier: approvedOrderObj.id,
          name: approvedOrderObj.customerName,
          payload: { ...approvedOrderObj, orderId: approvedOrderObj.id }
        });
      }
    }

    return {
      success: !!approvedOrderObj,
      order: approvedOrderObj,
      status: nextStatus,
      message: approvedOrderObj 
        ? `Order ${orderId} approved by Admin and moved to active Order Pipeline (${nextStatus})!` 
        : `Order ${orderId} not found.`
    };
  };

  // Reject Order (Admin only)
  const rejectOrder = async (orderId, rejectionReason = '', adminUser = null) => {
    // If request exists in MongoDB approvalQueue, reject it through the API first
    const queueItem = (approvalQueue || []).find(
      r => (r.referenceId === orderId || r.requestData?.id === orderId || r.requestData?.orderId === orderId) && (r.status === 'pending' || r.status === 'PENDING_ADMIN_APPROVAL' || !r.status)
    );
    let handledByCentralQueue = false;
    if (queueItem && rejectApprovalRequest) {
      const apiRes = await rejectApprovalRequest(queueItem.requestId, rejectionReason);
      if (!apiRes || !apiRes.success) {
        return {
          success: false,
          message: apiRes?.message || `Failed to reject Order ${orderId} in database.`
        };
      }
      handledByCentralQueue = true;
    }

    let rejectedOrderObj = null;
    setOrders(prev => prev.map(o => {
      if (o.id === orderId || o.orderId === orderId) {
        const updated = {
          ...o,
          status: 'Cancelled',
          approvalStatus: 'Rejected',
          rejectionReason: rejectionReason || 'Rejected by Admin',
          rejectedAt: new Date().toISOString(),
          rejectedBy: {
            name: adminUser?.name || 'Admin',
            role: 'Admin'
          }
        };
        rejectedOrderObj = updated;
        return updated;
      }
      return o;
    }));

    if (!handledByCentralQueue && logDbOperation && rejectedOrderObj) {
      await logDbOperation({
        entity: 'Order',
        operation: 'UPDATE',
        identifier: rejectedOrderObj.id,
        name: rejectedOrderObj.customerName,
        payload: { ...rejectedOrderObj, orderId: rejectedOrderObj.id }
      });
    }

    return {
      success: !!rejectedOrderObj,
      order: rejectedOrderObj,
      message: rejectedOrderObj
        ? `Order ${orderId} has been rejected by Admin.`
        : `Order ${orderId} not found.`
    };
  };

  // Update existing dealer order
  const updateOrder = (orderId, updatedData) => {
    const creditDays = (updatedData.creditPeriodDays !== undefined && updatedData.creditPeriodDays !== null && !isNaN(parseInt(updatedData.creditPeriodDays))) 
      ? parseInt(updatedData.creditPeriodDays) 
      : 30;

    const { isFullyAvailable } = checkMaterialAvailability(updatedData.items || []);
    let updatedOrderObj = null;

    setOrders(prev => prev.map(o => {
      if (o.id === orderId) {
        let nextStatus = o.status;
        if (o.status !== 'Pending Approval' && !o.readyForDO && !o.produced && o.status !== 'Completed' && o.status !== 'Dispatched' && o.status !== 'Partially Dispatched') {
          nextStatus = isFullyAvailable ? 'Ready for Dispatch' : (o.status === 'Processing' ? 'Processing' : 'Pending');
        }

        const nextOrder = {
          ...o,
          customerNumber: updatedData.customerNumber !== undefined ? updatedData.customerNumber : (o.customerNumber || ''),
          customerName: updatedData.customerName || o.customerName,
          gstNumber: updatedData.gstNumber !== undefined ? sanitizeGstNumber(updatedData.gstNumber) : sanitizeGstNumber(o.gstNumber || ''),
          customerEmail: updatedData.customerEmail || '',
          customerPhone: updatedData.customerPhone || '',
          billingAddress: updatedData.billingAddress || '',
          shippingAddress: updatedData.shippingAddress || '',
          creditPeriodDays: creditDays,
          dueDate: updatedData.dueDate || (creditDays === 0 ? new Date().toISOString() : new Date(Date.now() + creditDays * 86400000).toISOString()),
          notes: updatedData.notes || updatedData.remarks || '',
          remarks: updatedData.remarks || updatedData.notes || '',
          items: updatedData.items || [],
          status: nextStatus,
          totalAmount: updatedData.totalAmount || 0
        };
        updatedOrderObj = nextOrder;
        return nextOrder;
      }
      return o;
    }));

    if (logDbOperation && updatedOrderObj) {
      logDbOperation({
        entity: 'Order',
        operation: 'UPDATE',
        identifier: orderId,
        name: updatedOrderObj.customerName,
        payload: { ...updatedOrderObj, orderId },
      });
    }
  };

  // Flag Order Dispatched: Handles Partial or Full Consignment Dispatch
  const flagOrderDispatched = (orderId, vehicleDetails = {}, consignmentItems = null) => {
    const targetOrder = orders.find(o => o.id === orderId);
    if (!targetOrder) return { success: false, message: 'Order not found' };

    if (targetOrder.status === 'Completed') {
      return { success: false, message: 'Order is already fully completed and dispatched' };
    }

    // Determine which items and quantities to dispatch in this consignment
    let itemsToDispatch = [];
    if (consignmentItems && Array.isArray(consignmentItems) && consignmentItems.length > 0) {
      itemsToDispatch = consignmentItems.filter(item => (parseFloat(item.dispatchQty) || 0) > 0);
    } else {
      // Default: dispatch remaining undispatched quantities of all items
      itemsToDispatch = targetOrder.items.map(item => {
        const alreadyDispatched = parseFloat(item.dispatchedQty) || 0;
        const remaining = Math.max(0, (parseFloat(item.quantity) || 0) - alreadyDispatched);
        return {
          ...item,
          dispatchQty: remaining
        };
      }).filter(item => item.dispatchQty > 0);
    }

    if (itemsToDispatch.length === 0) {
      return { success: false, message: 'Please select at least one item with a dispatch quantity greater than 0.' };
    }

    // Check material availability in inventory for these dispatch quantities
    const missingItems = [];
    itemsToDispatch.forEach(item => {
      const itemStatus = checkOrderItemStatus(item, targetOrder);
      const neededQty = parseFloat(item.dispatchQty) || 0;
      
      let availableQty = 0;
      if (itemStatus && itemStatus.isReady) {
        availableQty = itemStatus.availableMT !== undefined ? itemStatus.availableMT : neededQty;
      } else {
        const prod = products.find(p => p.id === item.productId || p.sku === item.sku);
        availableQty = prod ? (parseFloat(prod.quantity) || 0) : (itemStatus?.availableMT || 0);
      }

      if (availableQty < neededQty) {
        missingItems.push({
          name: item.name || 'Steel Item',
          requested: neededQty,
          available: availableQty,
          shortage: parseFloat((neededQty - availableQty).toFixed(3))
        });
      }
    });

    if (missingItems.length > 0) {
      const missingNames = missingItems.map(m => `${m.name} (Need: ${m.requested} MT, In Stock: ${m.available} MT)`).join('; ');
      return { 
        success: false, 
        message: `Cannot dispatch consignment! Insufficient warehouse stock: ${missingNames}` 
      };
    }

    const pastDispatches = targetOrder.dispatches || [];
    const consignmentIndex = pastDispatches.length + 1;
    const dispatchId = `DO-${orderId.replace(/^KNS\/SO\//, '').replace(/^ORD-/, '').replace(/[^a-zA-Z0-9]/g, '-')}-C${consignmentIndex}`;

    // Deduct stock only for the dispatched quantities
    itemsToDispatch.forEach(item => {
      let prod = products.find(p => p.id === item.productId || (item.sku && p.sku === item.sku));
      if (!prod) {
        const itemThk = parseFloat(String(item.thickness || '').replace(/[^\d.]/g, ''));
        const itemWidth = parseFloat(String(item.width || '').replace(/[^\d.]/g, ''));
        prod = products.find(p => {
          const pParts = (p.size || '').split('x').map(s => parseFloat(String(s).replace(/[^\d.]/g, '')));
          const isThkMatch = !isNaN(itemThk) && !isNaN(pParts[0]) && Math.abs(itemThk - pParts[0]) < 0.05;
          const isWidthMatch = !isNaN(itemWidth) && !isNaN(pParts[1]) && Math.abs(itemWidth - pParts[1]) < 2;
          return isThkMatch && isWidthMatch;
        });
      }
      if (prod) {
        adjustStock(
          prod.id,
          -parseFloat(item.dispatchQty),
          `Consignment ${dispatchId} for Order ${orderId}`,
          'Order Fulfillment'
        );
      }
    });

    const sanitizedVehicleDetails = {
      vehicleNo: (vehicleDetails.vehicleNo || '').trim().toUpperCase(),
      driverName: (vehicleDetails.driverName || '').trim(),
      driverPhone: (vehicleDetails.driverPhone || '').trim(),
      transporterName: (vehicleDetails.transporterName || '').trim(),
      ewayBillNo: (vehicleDetails.ewayBillNo || '').trim(),
      remarks: vehicleDetails.remarks || '',
      dispatchedAt: new Date().toISOString()
    };

    const consignmentTotalMT = itemsToDispatch.reduce((sum, i) => sum + parseFloat(i.dispatchQty), 0);
    const consignmentTotalValue = itemsToDispatch.reduce((sum, i) => {
      const rate = i.unitPrice || ((parseFloat(i.basicRate) || 0) + (parseFloat(i.loadingExpense) || 0) + (parseFloat(i.freight) || 0));
      return sum + (parseFloat(i.dispatchQty) * rate);
    }, 0);

    const newConsignment = {
      dispatchId,
      consignmentIndex,
      dispatchedAt: sanitizedVehicleDetails.dispatchedAt,
      vehicleDetails: sanitizedVehicleDetails,
      items: itemsToDispatch.map(i => ({
        productId: i.productId,
        sku: i.sku,
        name: i.name,
        orderType: i.orderType,
        thickness: i.thickness,
        width: i.width,
        length: i.length,
        size: i.size,
        coilNo: i.coilNo,
        dispatchQty: parseFloat(i.dispatchQty),
        unitPrice: i.unitPrice || ((parseFloat(i.basicRate) || 0) + (parseFloat(i.loadingExpense) || 0) + (parseFloat(i.freight) || 0)),
        lineTotal: parseFloat(i.dispatchQty) * (i.unitPrice || ((parseFloat(i.basicRate) || 0) + (parseFloat(i.loadingExpense) || 0) + (parseFloat(i.freight) || 0)))
      })),
      consignmentTotalMT: parseFloat(consignmentTotalMT.toFixed(3)),
      consignmentTotalValue: Math.round(consignmentTotalValue)
    };

    // Update order items with new cumulative dispatched quantities
    let allItemsFullyDispatched = true;
    const updatedItems = targetOrder.items.map((origItem, oIdx) => {
      const matchingDispatch = itemsToDispatch.find(d => 
        (d.itemIndex !== undefined && d.itemIndex === oIdx) ||
        (d.originalIndex !== undefined && d.originalIndex === oIdx) ||
        (d.productId && d.productId === origItem.productId) || 
        (d.sku && d.sku === origItem.sku) ||
        (d.coilNo && d.coilNo === origItem.coilNo)
      );
      const addedQty = matchingDispatch ? parseFloat(matchingDispatch.dispatchQty) : 0;
      const currentDispatched = parseFloat(origItem.dispatchedQty) || 0;
      const newDispatchedQty = parseFloat((currentDispatched + addedQty).toFixed(3));
      const totalRequired = parseFloat(origItem.quantity) || 0;

      if (newDispatchedQty < totalRequired) {
        allItemsFullyDispatched = false;
      }

      return {
        ...origItem,
        dispatchedQty: newDispatchedQty
      };
    });

    const newOrderStatus = allItemsFullyDispatched ? 'Completed' : 'Partially Dispatched';
    const updatedTotalAmount = Math.round(updatedItems.reduce((sum, it) => sum + ((parseFloat(it.dispatchedQty) || parseFloat(it.quantity) || 0) * (it.unitPrice || 60000)), 0));

    // Save into Daily Dispatch Logs for Reporting (Requirement 4)
    addDispatchLog({
      id: `disp-log-${Date.now()}`,
      dispatchId,
      orderId,
      customerName: targetOrder.customerName,
      vehicleNo: sanitizedVehicleDetails.vehicleNo,
      driverName: sanitizedVehicleDetails.driverName,
      driverPhone: sanitizedVehicleDetails.driverPhone,
      transporterName: sanitizedVehicleDetails.transporterName,
      ewayBillNo: sanitizedVehicleDetails.ewayBillNo,
      dispatchedAt: sanitizedVehicleDetails.dispatchedAt,
      date: sanitizedVehicleDetails.dispatchedAt.split('T')[0],
      items: newConsignment.items,
      totalMT: newConsignment.consignmentTotalMT,
      totalValue: newConsignment.consignmentTotalValue,
      remarks: sanitizedVehicleDetails.remarks
    });

    let dispatchedOrderObj = null;
    setOrders(prev => prev.map(o => {
      if (o.id === orderId) {
        const next = {
          ...o,
          status: newOrderStatus,
          totalAmount: updatedTotalAmount,
          items: updatedItems,
          vehicleDetails: sanitizedVehicleDetails,
          dispatches: [...pastDispatches, newConsignment],
          lastDispatchedAt: sanitizedVehicleDetails.dispatchedAt,
          readyForDO: false // Clear order-level readiness flag so remaining shortage items correctly show as Pending!
        };
        dispatchedOrderObj = next;
        return next;
      }
      return o;
    }));

    if (logDbOperation && dispatchedOrderObj) {
      logDbOperation({
        entity: 'Order',
        operation: 'UPDATE',
        identifier: orderId,
        name: dispatchedOrderObj.customerName,
        payload: { ...dispatchedOrderObj, orderId },
      });
    }

    return { 
      success: true, 
      dispatchId,
      status: newOrderStatus,
      consignment: newConsignment,
      isFullyDispatched: allItemsFullyDispatched,
      message: allItemsFullyDispatched
        ? `Order ${orderId} fully dispatched and completed! (${consignmentTotalMT.toFixed(2)} MT loaded).`
        : `Consignment ${dispatchId} dispatched! (${consignmentTotalMT.toFixed(2)} MT loaded). The remaining ${itemsToDispatch.length ? 'undispatched' : ''} portion remains Pending in the Order Pipeline.`
    };
  };

  const flagOrderCompleted = (orderId) => {
    return flagOrderDispatched(orderId);
  };

  // Update order status
  const updateOrderStatus = (orderId, newStatus) => {
    let updatedOrderObj = null;
    setOrders(prev => prev.map(o => {
      if (o.id === orderId) {
        const isReadyNow = newStatus === 'Ready for Dispatch';
        const next = { 
          ...o, 
          status: newStatus,
          readyForDO: isReadyNow ? true : o.readyForDO,
          produced: isReadyNow ? true : o.produced
        };
        updatedOrderObj = next;
        return next;
      }
      return o;
    }));

    if (logDbOperation && updatedOrderObj) {
      logDbOperation({
        entity: 'Order',
        operation: 'UPDATE',
        identifier: orderId,
        name: updatedOrderObj.customerName,
        payload: { ...updatedOrderObj, orderId },
      });
    }
  };

  // Delete dealer order
  const deleteOrder = (orderId) => {
    const target = orders.find(o => o.id === orderId || o.orderId === orderId);
    setOrders(prev => prev.filter(o => o.id !== orderId && o.orderId !== orderId));

    if (logDbOperation && target) {
      logDbOperation({
        entity: 'Order',
        operation: 'DELETE',
        identifier: target.orderId || target.id || orderId,
        name: target.customerName,
      });
    }
  };

  // Metrics
  const pendingApprovalCount = orders.filter(o => o.status === 'Pending Approval').length;
  const activeOrdersCount = orders.filter(o => o.status !== 'Completed' && o.status !== 'Cancelled' && o.status !== 'Pending Approval').length;
  const completedOrdersCount = orders.filter(o => o.status === 'Completed').length;
  const totalRevenue = orders
    .filter(o => o.status === 'Completed' || o.status === 'Partially Dispatched')
    .reduce((sum, o) => {
      if (o.status === 'Completed') return sum + (o.totalAmount || 0);
      // For partially dispatched orders, count dispatched consignment revenue
      const dispValue = (o.dispatches || []).reduce((dSum, d) => dSum + (d.consignmentTotalValue || 0), 0);
      return sum + dispValue;
    }, 0);

  const clearAllOrders = () => {
    setOrders([]);
    setCustomers([]);
    setDailyDispatchLogs([]);
    localStorage.removeItem('kashi_nath_steel_orders_v5');
    localStorage.removeItem('ispat_steel_orders_v4');
    localStorage.removeItem('pending_production_order');
    localStorage.removeItem('inventory_app_customers_v1');
    localStorage.removeItem('inventory_app_daily_dispatch_logs_v1');
  };

  return (
    <OrderContext.Provider value={{
      orders,
      customers,
      masterStates: MASTER_STATES,
      masterRegistrationTypes: MASTER_REGISTRATION_TYPES,
      masterCustomers: CUSTOMER_MASTER_DATA,
      addCustomer,
      updateCustomer,
      deleteCustomer,
      assignCustomerNumber,
      getCustomerByNumber,
      getCustomerByName,
      dailyDispatchLogs,
      addDispatchLog,
      createOrder,
      updateOrder,
      deleteOrder,
      clearAllOrders,
      flagOrderDispatched,
      flagOrderCompleted,
      updateOrderStatus,
      approveOrder,
      rejectOrder,
      checkMaterialAvailability,
      checkOrderItemStatus,
      getOrderItemsSummary,
      metrics: {
        totalOrdersCount: orders.length,
        pendingApprovalCount,
        activeOrdersCount,
        completedOrdersCount,
        totalRevenue,
        dailyDispatchLogsCount: dailyDispatchLogs.length,
        customersCount: customers.length
      }
    }}>
      {children}
    </OrderContext.Provider>
  );
};

export const useOrders = () => {
  const context = useContext(OrderContext);
  if (!context) throw new Error('useOrders must be used within OrderProvider');
  return context;
};
