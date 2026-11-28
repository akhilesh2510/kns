// Steel density = 7.85 g/cm³ (7850 kg/m³)
// Calculates 1 Sheet weight in Metric Tons (MT)
export const calculateSingleSheetWeightMT = (tStr, wStr, lStr) => {
  const t = parseFloat(tStr) || 0; // mm
  const w = parseFloat(wStr) || 0; // mm
  const l = parseFloat(lStr) || 0; // mm
  if (t <= 0 || w <= 0 || l <= 0) return 0;
  return (t * w * l * 7.85) / 1000000000;
};

// Baseline ledger rows for Factory Daily Stock & Movement Register (Empty by default for clean testing)
export const DEFAULT_LEDGER_ROWS = [];

// Helper to clear all sheets ledger saved overrides and deleted keys
export const clearLedgerData = () => {
  localStorage.removeItem('kashi_nath_steel_deleted_ledger_keys_v1');
  localStorage.removeItem('kashi_nath_steel_ledger_overrides_v1');
};

export const cleanDim = (val) => {
  if (val === null || val === undefined) return '';
  return String(val).replace(/[^\d.]/g, '').trim();
};

export const normalizeMaterialDesc = (matType = '', name = '', category = '') => {
  const combined = `${matType || ''} ${name || ''} ${category || ''}`.toUpperCase();
  if (combined.includes('SLIT')) return 'SLIT COIL';
  if (combined.includes('CRCA')) return 'CRCA SHEET';
  if (combined.includes('CR') || combined.includes('COLD')) return 'CR SHEET';
  if (combined.includes('GP') || combined.includes('GALV')) return 'GP SHEET';
  if (combined.includes('HR') || combined.includes('HOT')) return 'HR SHEET';
  return '';
};

// Helper to get deleted ledger keys from localStorage
export const getDeletedLedgerKeys = () => {
  try {
    const saved = localStorage.getItem('kashi_nath_steel_deleted_ledger_keys_v1');
    if (saved) return JSON.parse(saved);
  } catch (e) {}
  return [];
};

// Helper to save deleted ledger key
export const saveDeletedLedgerKey = (key) => {
  const keys = getDeletedLedgerKeys();
  if (!keys.includes(key)) {
    const updated = [...keys, key];
    localStorage.setItem('kashi_nath_steel_deleted_ledger_keys_v1', JSON.stringify(updated));
  }
};

// Helper to get ledger overrides from localStorage
export const getLedgerOverrides = () => {
  try {
    const saved = localStorage.getItem('kashi_nath_steel_ledger_overrides_v1');
    if (saved) return JSON.parse(saved);
  } catch (e) {}
  return {};
};

// Helper to save ledger override
export const saveLedgerOverride = (key, overrideData) => {
  const overrides = getLedgerOverrides();
  overrides[key] = {
    ...overrides[key],
    ...overrideData
  };
  localStorage.setItem('kashi_nath_steel_ledger_overrides_v1', JSON.stringify(overrides));
};

/**
 * Calculates live stock ledger across all factory specifications
 * Combines opening baseline + live products + production logs - dispatches
 */
export const getSheetsLedgerStock = (products = [], inwardLogs = [], orders = [], tab = 'All') => {
  const deletedKeys = getDeletedLedgerKeys();
  const overrides = getLedgerOverrides();

  const ledgerItems = (products || []).filter(p => {
    if (tab === 'Sheets') return p.category === 'Sheets' || (p.name || '').toUpperCase().includes('SHEET');
    if (tab === 'Slit Coils') return p.category === 'Slit Coils' || (p.name || '').toUpperCase().includes('SLIT');
    return p.category === 'Sheets' || p.category === 'Slit Coils' || (p.name || '').toUpperCase().includes('SHEET') || (p.name || '').toUpperCase().includes('SLIT');
  });

  const groupedLedgerMap = {};

  // 1. Seed map with default baseline rows for the active tab (unless deleted)
  DEFAULT_LEDGER_ROWS
    .filter(r => tab === 'All' || r.category === tab)
    .forEach(row => {
      const groupKey = `${row.desc}_${row.thk}_${row.width}_${row.length}`;
      if (deletedKeys.includes(groupKey)) return;

      const override = overrides[groupKey] || {};

      groupedLedgerMap[groupKey] = {
        rowKey: groupKey,
        desc: override.desc || row.desc,
        thk: override.thk || row.thk,
        width: override.width || row.width,
        length: override.length || row.length,
        category: override.category || row.category,
        totalQuantityMT: 0,
        baselineOpeningPcs: override.openingPcs !== undefined ? override.openingPcs : row.openingPcs,
        isDefaultRow: true,
        itemIds: [],
        skus: []
      };
    });

  // 2. Merge live products from inventory into grouped map
  ledgerItems.forEach(item => {
    const sizeParts = (item.size || '1.6mm x 1250mm x 2500mm').split('x');
    const thk = cleanDim(sizeParts[0]) || '1.6';
    const width = cleanDim(sizeParts[1]) || '1250';
    const length = cleanDim(sizeParts[2]) || '2500';

    const desc = normalizeMaterialDesc(item.materialType, item.name, item.category) || 'HR SHEET';
    
    // Check if there is an existing matching key or dimension match
    const groupKey = `${desc}_${thk}_${width}_${length}`;
    const existingKey = Object.keys(groupedLedgerMap).find(k => {
      const r = groupedLedgerMap[k];
      return r.desc === desc &&
        Math.abs((parseFloat(r.thk) || 0) - (parseFloat(thk) || 0)) < 0.05 &&
        Math.abs((parseFloat(r.width) || 0) - (parseFloat(width) || 0)) < 1.0 &&
        (r.length === 'Coil' || length === 'Coil' || Math.abs((parseFloat(r.length) || 0) - (parseFloat(length) || 0)) < 5.0);
    });

    const targetKey = existingKey || groupKey;
    if (deletedKeys.includes(targetKey)) return;

    const override = overrides[targetKey] || overrides[groupKey] || {};

    if (!groupedLedgerMap[targetKey]) {
      groupedLedgerMap[targetKey] = {
        rowKey: targetKey,
        desc: override.desc || desc,
        thk: override.thk || thk,
        width: override.width || width,
        length: override.length || length,
        category: override.category || item.category || (desc === 'SLIT COIL' ? 'Slit Coils' : 'Sheets'),
        totalQuantityMT: 0,
        baselineOpeningPcs: override.openingPcs !== undefined ? override.openingPcs : null,
        isDefaultRow: false,
        itemIds: [],
        skus: []
      };
    }

    groupedLedgerMap[targetKey].totalQuantityMT += Math.max(0, parseFloat(item.quantity) || 0);
    if (item.id && !groupedLedgerMap[targetKey].itemIds.includes(item.id)) groupedLedgerMap[targetKey].itemIds.push(item.id);
    if (item.sku && !groupedLedgerMap[targetKey].skus.includes(item.sku)) groupedLedgerMap[targetKey].skus.push(item.sku);
  });

  // 3. Include any user-edited custom ledger overrides
  Object.keys(overrides).forEach(groupKey => {
    if (deletedKeys.includes(groupKey)) return;
    if (!groupedLedgerMap[groupKey]) {
      const override = overrides[groupKey];
      if (tab === 'All' || override.category === tab || (tab === 'Sheets' && override.category !== 'Slit Coils')) {
        groupedLedgerMap[groupKey] = {
          rowKey: groupKey,
          desc: override.desc,
          thk: override.thk,
          width: override.width,
          length: override.length,
          category: override.category || 'Sheets',
          totalQuantityMT: 0,
          baselineOpeningPcs: override.openingPcs !== undefined ? override.openingPcs : 0,
          isDefaultRow: false,
          itemIds: [],
          skus: []
        };
      }
    }
  });

  // 4. Map inventory & production logs dynamically to ledger rows
  return Object.values(groupedLedgerMap).map(row => {
    const { rowKey, desc, thk, width, length, category, totalQuantityMT, baselineOpeningPcs, isDefaultRow, itemIds, skus } = row;
    const isSlit = category === 'Slit Coils' || desc === 'SLIT COIL';
    const singleWtMT = isSlit 
      ? calculateSingleSheetWeightMT(thk, width, '1000') 
      : calculateSingleSheetWeightMT(thk, width, length);

    const targetThk = parseFloat(thk) || 0;
    const targetW = parseFloat(width) || 0;
    const targetL = isSlit ? 0 : (parseFloat(length) || 0);

    // Calculate Production (Pcs & Weight) from Production Module Logs
    const prodLogs = (inwardLogs || []).filter(log => {
      if (log.type !== 'PRODUCTION_OUTPUT') return false;
      const isIdMatch = itemIds.includes(log.productId) || skus.includes(log.sku);
      
      const logThk = parseFloat(cleanDim(log.thickness)) || 0;
      const logW = parseFloat(cleanDim(log.width)) || 0;
      const logL = parseFloat(cleanDim(log.length)) || 0;

      const isThkMatch = logThk > 0 
        ? Math.abs(logThk - targetThk) < 0.05 
        : (log.size && log.size.includes(thk));
      const isWidthMatch = logW > 0 
        ? Math.abs(logW - targetW) < 1.0 
        : (log.size && log.size.includes(width));
      const isLenMatch = isSlit || logL === 0 || targetL === 0 || Math.abs(logL - targetL) < 5.0;

      const isCategoryMatch = log.category === category || 
        (isSlit && (log.productName || log.category || '').toLowerCase().includes('slit')) ||
        (!isSlit && (log.productName || log.category || '').toLowerCase().includes('sheet'));

      return isIdMatch || (isThkMatch && isWidthMatch && isLenMatch && isCategoryMatch);
    });

    const productionMT = prodLogs.reduce((sum, l) => sum + (parseFloat(l.quantityMT) || 0), 0);
    const productionPcs = singleWtMT > 0 ? Math.round(productionMT / singleWtMT) : Math.round(productionMT * 10);

    // Calculate Dispatch (Pcs & Weight) from Orders
    let dispatchMT = 0;
    (orders || []).forEach(o => {
      (o.items || []).forEach(i => {
        const iType = `${i.orderType || ''} ${i.category || ''} ${i.name || ''}`.toLowerCase();
        const isItemSlit = iType.includes('slit');
        // Do not match slit coil orders to sheet rows, or sheet orders to slit coil rows, or coil orders to sheets
        if (isSlit && !isItemSlit) return;
        if (!isSlit && isItemSlit) return;
        if (!isSlit && (i.orderType === 'Coils' || (!iType.includes('sheet') && iType.includes('coil')))) return;

        const iThk = parseFloat(cleanDim(i.thickness)) || 0;
        const iW = parseFloat(cleanDim(i.width)) || 0;
        const iL = parseFloat(cleanDim(i.length)) || 0;

        const isIdMatch = itemIds.includes(i.productId) || skus.includes(i.sku);
        const isDimMatch = Math.abs(iThk - targetThk) < 0.05 && 
          Math.abs(iW - targetW) < 1.0 && 
          (isSlit || !targetL || !iL || Math.abs(iL - targetL) < 5.0);

        if (isIdMatch || isDimMatch) {
          const itemDisp = parseFloat(i.dispatchedQty) || 0;
          if (itemDisp > 0) {
            dispatchMT += itemDisp;
          } else if (o.status === 'Completed' || o.status === 'Dispatched' || o.status === 'Delivered') {
            dispatchMT += (parseFloat(i.quantity) || 0);
          }
        }
      });
    });
    const dispatchPcs = singleWtMT > 0 ? Math.round(dispatchMT / singleWtMT) : Math.round(dispatchMT * 10);

    // Calculate Booked (Pcs & Weight) from Active Orders (Pending, Processing, Ready for Dispatch)
    const activeOrders = (orders || []).filter(o => o.status !== 'Completed' && o.status !== 'Cancelled' && o.status !== 'Delivered');
    let bookedMT = 0;
    activeOrders.forEach(o => {
      (o.items || []).forEach(i => {
        const iType = `${i.orderType || ''} ${i.category || ''} ${i.name || ''}`.toLowerCase();
        const isItemSlit = iType.includes('slit');
        if (isSlit && !isItemSlit) return;
        if (!isSlit && isItemSlit) return;
        if (!isSlit && (i.orderType === 'Coils' || (!iType.includes('sheet') && iType.includes('coil')))) return;

        const iThk = parseFloat(cleanDim(i.thickness)) || 0;
        const iW = parseFloat(cleanDim(i.width)) || 0;
        const iL = parseFloat(cleanDim(i.length)) || 0;

        const isIdMatch = itemIds.includes(i.productId) || skus.includes(i.sku);
        const isDimMatch = Math.abs(iThk - targetThk) < 0.05 && 
          Math.abs(iW - targetW) < 1.0 && 
          (isSlit || !targetL || !iL || Math.abs(iL - targetL) < 5.0);

        if (isIdMatch || isDimMatch) {
          const totalQty = parseFloat(i.quantity) || 0;
          const dispQty = parseFloat(i.dispatchedQty) || 0;
          const pendingQty = Math.max(0, totalQty - dispQty);
          bookedMT += pendingQty;
        }
      });
    });
    const bookedPcs = singleWtMT > 0 ? Math.round(bookedMT / singleWtMT) : Math.round(bookedMT * 10);

    // Calculate Opening Stock:
    // Stock at start of day.
    // 1. If explicit baseline/override openingPcs exists, use it.
    // 2. Otherwise for newly produced/live items: opening was stock before today's production & dispatches:
    //    openingPcs = Math.max(0, currentProductPcs - productionPcs + dispatchPcs)
    const productPcs = singleWtMT > 0 ? Math.round(totalQuantityMT / singleWtMT) : 0;
    let openingPcs = 0;
    if (baselineOpeningPcs !== null && baselineOpeningPcs !== undefined) {
      openingPcs = Math.max(0, parseInt(baselineOpeningPcs) || 0);
    } else {
      openingPcs = Math.max(0, productPcs - productionPcs + dispatchPcs);
    }

    // Closing Stock formula:
    // Opening Stock + Production - booked quantity - dispatched quantity = closing quantity
    const closingPcs = Math.max(0, openingPcs + productionPcs - bookedPcs - dispatchPcs);
    const closingMT = singleWtMT > 0 
      ? parseFloat((closingPcs * singleWtMT).toFixed(3)) 
      : Math.max(0, parseFloat(((openingPcs + productionPcs - bookedPcs - dispatchPcs) * 0.1).toFixed(3)));

    return {
      rowKey,
      desc,
      thk,
      width,
      length,
      category,
      itemIds,
      skus,
      singleWtMT,
      openingPcs,
      productionPcs,
      dispatchPcs,
      bookedPcs,
      bookedMT: parseFloat(bookedMT.toFixed(3)),
      closingPcs,
      closingMT
    };
  });
};

/**
 * Validates whether an order line item for Cut Sheets or Slit Coils is available in the Sheets Ledger
 */
export const checkSheetItemAvailability = (orderItem, ledgerRows = []) => {
  const reqThk = cleanDim(orderItem.thickness);
  const reqWidth = cleanDim(orderItem.width);
  const reqLength = cleanDim(orderItem.length);
  const reqQtyMT = parseFloat(orderItem.quantity) || 0;
  const reqPcs = parseInt(orderItem.pieces) || 0;

  const orderTypeLower = (orderItem.orderType || '').toLowerCase();
  const nameLower = (orderItem.name || '').toLowerCase();
  const catLower = (orderItem.category || '').toLowerCase();
  const isSheet = orderTypeLower.includes('sheet') || catLower.includes('sheet') || nameLower.includes('sheet');
  const isSlit = orderTypeLower.includes('slit') || catLower.includes('slit') || nameLower.includes('slit');

  if (!isSheet && !isSlit) return null;

  // If core dimensions are missing or non-positive, specification is not ready/available
  if (!reqThk || !reqWidth || parseFloat(reqThk) <= 0 || parseFloat(reqWidth) <= 0) {
    return {
      found: false,
      isAvailable: false,
      availableMT: 0,
      availablePcs: 0,
      shortageMT: reqQtyMT,
      shortagePcs: reqPcs,
      matchedRow: null
    };
  }

  const targetDesc = normalizeMaterialDesc(orderItem.materialType, orderItem.name, orderItem.orderType);

  // Match row in ledger
  const matchedRow = ledgerRows.find(row => {
    const thkVal = parseFloat(row.thk);
    const reqThkVal = parseFloat(reqThk);
    if (isNaN(thkVal) || isNaN(reqThkVal) || Math.abs(thkVal - reqThkVal) >= 0.05) {
      return false;
    }

    const widthVal = parseFloat(row.width);
    const reqWidthVal = parseFloat(reqWidth);
    if (isNaN(widthVal) || isNaN(reqWidthVal) || Math.abs(widthVal - reqWidthVal) >= 5) {
      return false;
    }

    // For cut sheets, check length match if length was entered
    if (isSheet && reqLength && row.length !== 'Coil') {
      const lenVal = parseFloat(row.length);
      const reqLenVal = parseFloat(reqLength);
      if (!isNaN(lenVal) && !isNaN(reqLenVal) && Math.abs(lenVal - reqLenVal) >= 10) {
        return false;
      }
    }

    // Check material descriptor match only if targetDesc is defined
    if (targetDesc && row.desc) {
      if (targetDesc.includes('CR') && !row.desc.includes('CR')) return false;
      if (targetDesc.includes('HR') && !row.desc.includes('HR')) return false;
      if (targetDesc.includes('GP') && !row.desc.includes('GP')) return false;
      if (targetDesc.includes('SLIT') && !row.desc.includes('SLIT')) return false;
    }

    return true;
  });

  if (!matchedRow) {
    // The requested sheet specification is NOT present in the Sheets Ledger!
    return {
      found: false,
      isAvailable: false,
      availableMT: 0,
      availablePcs: 0,
      shortageMT: reqQtyMT,
      shortagePcs: reqPcs,
      matchedRow: null
    };
  }

  const availablePcs = matchedRow.closingPcs || 0;
  const availableMT = matchedRow.closingMT || 0;

  let isAvailable = false;
  if (reqPcs > 0) {
    isAvailable = availablePcs >= reqPcs;
  } else if (reqQtyMT > 0) {
    isAvailable = availableMT >= reqQtyMT;
  } else {
    isAvailable = availablePcs > 0 || availableMT > 0;
  }

  const shortageMT = isAvailable ? 0 : Math.max(0, parseFloat((reqQtyMT - availableMT).toFixed(3)));
  const shortagePcs = isAvailable ? 0 : Math.max(0, reqPcs - availablePcs);

  return {
    found: true,
    isAvailable,
    availableMT,
    availablePcs,
    shortageMT,
    shortagePcs,
    matchedRow
  };
};
