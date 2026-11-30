export const formatCurrency = (amount) => {
  const num = typeof amount === 'number' ? amount : (parseFloat(amount) || 0);
  return new Intl.NumberFormat('en-IN', {
    style: 'currency',
    currency: 'INR',
    maximumFractionDigits: 2
  }).format(num);
};

export const formatDate = (dateString) => {
  if (!dateString) return 'N/A';
  try {
    const date = new Date(dateString);
    if (isNaN(date.getTime())) return 'N/A';
    return new Intl.DateTimeFormat('en-IN', {
      year: 'numeric',
      month: 'short',
      day: 'numeric',
      hour: '2-digit',
      minute: '2-digit'
    }).format(date);
  } catch (e) {
    return 'N/A';
  }
};

export const cleanDim = (val) => {
  if (val === null || val === undefined) return '';
  return String(val).replace(/[^\d.]/g, '').trim();
};

/**
 * Identifies Scrap stock items (e.g. tail-end coil balances < 0.2 MT).
 */
export const isScrap = (p) => {
  if (!p) return false;
  const cat = (p.category || '').toLowerCase();
  const name = (p.name || '').toLowerCase();
  const sku = (p.sku || '').toUpperCase();
  const coilNo = (p.coilNo || '').toUpperCase();
  return cat.includes('scrap') || sku.startsWith('SCRAP-') || coilNo.startsWith('SCRAP-') || name.includes('scrap');
};

export const isSlitCoil = (p) => {
  if (!p || isScrap(p)) return false;
  const cat = (p.category || '').toLowerCase();
  const name = (p.name || '').toLowerCase();
  const sku = (p.sku || '').toUpperCase();
  return cat.includes('slit') || name.includes('slit') || sku.startsWith('SLIT-');
};

export const isSheet = (p) => {
  if (!p || isScrap(p)) return false;
  const cat = (p.category || '').toLowerCase();
  const name = (p.name || '').toLowerCase();
  const sku = (p.sku || '').toUpperCase();
  return cat.includes('sheet') || name.includes('sheet') || sku.startsWith('SHT-');
};

export const isMasterCoil = (p) => {
  if (!p || isScrap(p)) return false;
  if (isSlitCoil(p) || isSheet(p)) return false;
  const cat = (p.category || '').toLowerCase();
  const name = (p.name || '').toLowerCase();
  const sku = (p.sku || '').toUpperCase();
  const coilNo = (p.coilNo || '').toUpperCase();
  return cat.includes('coil') || name.includes('coil') || sku.startsWith('COIL-') || coilNo.startsWith('CL-') || coilNo.startsWith('K-');
};

export const extractDimensions = (p) => {
  if (!p) return { thk: 0, width: 0, length: 0 };
  const sizeStr = p.size || '';
  const parts = sizeStr.split('x');
  const thk = parseFloat(cleanDim(p.thickness || parts[0])) || 0;
  const width = parseFloat(cleanDim(p.width || parts[1])) || 0;
  const length = parseFloat(cleanDim(p.length || parts[2])) || 0;
  return { thk, width, length };
};

/**
 * Checks if a master coil matching the sheet's thickness and width is available in active inventory
 */
export const hasMatchingMasterCoilInStock = (sheetProduct, allProducts = []) => {
  const { thk: sheetThk, width: sheetWidth } = extractDimensions(sheetProduct);
  if (sheetThk <= 0 || sheetWidth <= 0) return false;

  return (allProducts || []).some(p => {
    if (!isMasterCoil(p) && p.category !== 'Coils') return false;
    if ((parseFloat(p.quantity) || 0) <= 0) return false;
    const { thk: coilThk, width: coilWidth } = extractDimensions(p);
    return Math.abs(coilThk - sheetThk) < 0.05 && Math.abs(coilWidth - sheetWidth) < 2;
  });
};

/**
 * Low stock warning evaluator:
 * 1. Slit coils: NEVER show low stock warning
 * 2. Sheets: DO NOT show low stock warning if a master coil of the same thickness & width is available in stock!
 * 3. Coils & Sheets (without matching coil in stock): show low stock warning when qty <= minThreshold
 */
export const isProductLowStock = (product, allProducts = []) => {
  if (!product) return false;

  // Slit coils & Scrap never trigger factory reorder low stock warnings
  if (isSlitCoil(product) || isScrap(product)) {
    return false;
  }

  const qty = parseFloat(product.quantity) || 0;
  const minThreshold = parseFloat(product.minThreshold) || 5;
  if (qty > minThreshold) {
    return false;
  }

  // Sheets: if coil of same thickness and width is available in stock, don't show low stock warning
  if (isSheet(product)) {
    if (hasMatchingMasterCoilInStock(product, allProducts)) {
      return false;
    }
  }

  return true;
};

export const getStockStatus = (quantity, minThreshold = 5, product = null, allProducts = []) => {
  const qty = parseFloat(quantity) || 0;

  // Slit coils & Scrap never show low stock warnings
  if (product && (isSlitCoil(product) || isScrap(product))) {
    if (qty === 0) return { label: 'Out of Stock', color: 'danger', badgeClass: 'badge-danger' };
    return { label: 'In Stock', color: 'success', badgeClass: 'badge-success' };
  }

  // Sheets with matching master coil in stock
  if (product && isSheet(product) && hasMatchingMasterCoilInStock(product, allProducts)) {
    if (qty === 0) {
      return { label: 'Coil in Stock (Ready to Cut)', color: 'success', badgeClass: 'badge-success' };
    }
    return { label: 'In Stock', color: 'success', badgeClass: 'badge-success' };
  }

  if (qty === 0) {
    return { label: 'Out of Stock', color: 'danger', badgeClass: 'badge-danger' };
  }
  if (qty <= minThreshold) {
    return { label: 'Low Stock', color: 'warning', badgeClass: 'badge-warning' };
  }
  return { label: 'In Stock', color: 'success', badgeClass: 'badge-success' };
};

export const generateSKU = (category, name) => {
  const catPrefix = (category || 'STL').substring(0, 4).toUpperCase();
  const namePrefix = (name || 'ITEM').replace(/[^a-zA-Z0-9]/g, '').substring(0, 3).toUpperCase();
  const randomNum = Math.floor(100 + Math.random() * 900);
  return `${catPrefix}-${namePrefix}-${randomNum}`;
};

/**
 * Generates or formats accurate, standardized SKUs for order line items
 */
export const getOrderLineItemSKU = (item = {}) => {
  const type = item.orderType || 'Sheets';
  const matRaw = (item.materialType || item.name || '').toUpperCase();
  let matCode = 'HR';
  if (matRaw.includes('CHEQUERED') || matRaw.includes('CHQ')) matCode = 'CHQ';
  else if (matRaw.includes('CRCA')) matCode = 'CRCA';
  else if (matRaw.includes('CR') || matRaw.includes('COLD')) matCode = 'CR';
  else if (matRaw.includes('GPSP')) matCode = 'GPSP';
  else if (matRaw.includes('GP') || matRaw.includes('GALV')) matCode = 'GP';
  else if (matRaw.includes('HRPO')) matCode = 'HRPO';
  else if (matRaw.includes('GL')) matCode = 'GL';

  const thk = cleanDim(item.thickness) || '2.0';
  const width = cleanDim(item.width) || '1250';
  const length = cleanDim(item.length) || '2500';

  if (type === 'Sheets') {
    if (item.sku && item.sku !== 'N/A' && item.sku.startsWith('SHT-')) {
      return item.sku;
    }
    return `SHT-${matCode}-${thk}MM-${width}x${length}`;
  }

  if (type === 'Slit Coils') {
    if (item.sku && item.sku !== 'N/A' && item.sku.startsWith('SLIT-')) {
      return item.sku;
    }
    return `SLIT-${matCode}-${thk}MM-${width}`;
  }

  // Coils
  if (item.sku && item.sku !== 'N/A' && !item.sku.startsWith('SHT-') && !item.sku.startsWith('SLIT-')) {
    return item.sku;
  }
  return `COIL-${matCode}-${thk}MM`;
};

// Infers the steel quality / material type from grade and optional item description
export const inferMaterialTypeFromGrade = (grade, name = '') => {
  const g = (grade || '').toUpperCase().trim();
  const n = (name || '').toUpperCase().trim();
  const combined = `${g} ${n}`;

  if (g === 'IS 3502' || combined.includes('CHEQUERED') || combined.includes('CHQ')) {
    return 'Chequered HR Coil';
  }
  if (g === 'CRFH' || combined.includes('CRFH') || combined.includes('CRCA') || combined.includes('CR 1') || combined.includes('CR 2') || combined.includes('COLD')) {
    return 'Cold Rolled (CR)';
  }
  if (g === 'HRPO' || combined.includes('HRPO') || combined.includes('PICKLED')) {
    return 'Hot Rolled Pickled & Oiled (HRPO)';
  }
  if (combined.includes('GPSP')) {
    return 'GPSP (Galvanized Plain Structural)';
  }
  if (g.includes('GSM') || combined.includes('GP') || combined.includes('GALV')) {
    return 'Galvanized Plain (GP)';
  }
  if (g.includes('AZ-150') || combined.includes('GL') || combined.includes('GALVALUME')) {
    return 'GL (Galvalume)';
  }
  return 'Hot Rolled (HR)';
};

// Grades mapped to steel material qualities
export const GRADES_BY_MATERIAL = {
  'Hot Rolled (HR)': ['IS 2062 E250BR', 'IS 2062 E350BR', 'IS 10578 GR 2', 'IS 10748 GR 1', 'IS 10748 GR 3', 'IS 3502'],
  'Cold Rolled (CR)': ['IS 513 CR 1', 'IS 513 CR 2', 'CRFH'],
  'Galvanized Plain (GP)': ['120 GSM', '80 GSM', '180 GSM', '275 GSM'],
  'Hot Rolled Pickled & Oiled (HRPO)': ['HRPO', 'IS 2062 E250BR'],
  'GPSP (Galvanized Plain Structural)': ['120 GSM', '80 GSM', '180 GSM', '275 GSM', 'IS 277'],
  'GL (Galvalume)': ['AZ-150', 'AZ-70', 'AZ-100'],
  'Chequered HR Coil': ['IS 3502', 'IS 2062 E250BR', 'IS 10748 GR 1', 'IS 10748 GR 3']
};

export const formatSizeSpec = (item, separator = '×') => {
  if (!item) return 'Standard Spec';
  const thk = cleanDim(item.thickness);
  const width = cleanDim(item.width);
  const rawLen = cleanDim(item.length);
  const isSheetItem = item.category === 'Sheets' || (item.name && item.name.toLowerCase().includes('sheet')) || (rawLen && !String(item.length).toLowerCase().includes('cont'));

  const thkStr = thk ? `${thk}mm` : (item.thickness || 'Thk');
  const widthStr = width ? `${width}mm` : (item.width || 'Width');

  if (isSheetItem && (rawLen || item.length)) {
    const lenStr = rawLen ? `${rawLen}mm` : item.length;
    return `${thkStr} ${separator} ${widthStr} ${separator} ${lenStr}`;
  }
  return `${thkStr} ${separator} ${widthStr}`;
};

export const MAX_GST_LENGTH = 15;

export const sanitizeGstNumber = (value = '') =>
  String(value).toUpperCase().replace(/[^0-9A-Z]/g, '').slice(0, MAX_GST_LENGTH);
