/**
 * reportsDataHelper.js
 * Business logic and data calculation engines for:
 * 1. Financial Year Top Sold Products (1st April - 31st March)
 * 2. Monthly Total Sales of All Products (7-Year Archival & Compliance)
 * 3. Slow Moving & Fast Moving Inventory Velocity Analysis
 * 4. Inventory Ageing Schedule
 * 5. Customer-Wise Sales Analysis
 */

import { formatCurrency } from './formatters.js';

// ── 1. FINANCIAL YEAR TOP SOLD PRODUCTS (1st April to 31st March) ──────────────
export const INDIAN_FY_MONTHS = [
  { monthIndex: 3, name: 'April', shortName: 'Apr', offsetYear: 0 },
  { monthIndex: 4, name: 'May', shortName: 'May', offsetYear: 0 },
  { monthIndex: 5, name: 'June', shortName: 'Jun', offsetYear: 0 },
  { monthIndex: 6, name: 'July', shortName: 'Jul', offsetYear: 0 },
  { monthIndex: 7, name: 'August', shortName: 'Aug', offsetYear: 0 },
  { monthIndex: 8, name: 'September', shortName: 'Sep', offsetYear: 0 },
  { monthIndex: 9, name: 'October', shortName: 'Oct', offsetYear: 0 },
  { monthIndex: 10, name: 'November', shortName: 'Nov', offsetYear: 0 },
  { monthIndex: 11, name: 'December', shortName: 'Dec', offsetYear: 0 },
  { monthIndex: 0, name: 'January', shortName: 'Jan', offsetYear: 1 },
  { monthIndex: 1, name: 'February', shortName: 'Feb', offsetYear: 1 },
  { monthIndex: 2, name: 'March', shortName: 'Mar', offsetYear: 1 }
];

export const getFinancialYearSalesReport = (orders = [], dailyDispatchLogs = [], fyKey = '2026-27') => {
  const [startYearStr] = fyKey.split('-');
  const startYear = parseInt(startYearStr) || 2026;

  const monthlyBreakdown = INDIAN_FY_MONTHS.map((m) => {
    const calendarYear = startYear + m.offsetYear;
    const monthNumber = String(m.monthIndex + 1).padStart(2, '0');
    const monthPrefix = `${calendarYear}-${monthNumber}`;

    // 1. Gather all actual dispatches for this month
    const monthDispatches = (dailyDispatchLogs || []).filter(d => (d.date || d.dispatchedAt || '').startsWith(monthPrefix));
    
    // 2. Gather completed orders for this month
    const monthOrders = (orders || []).filter(o => 
      (o.status === 'Completed' || o.status === 'Partially Dispatched') &&
      (o.lastDispatchedAt || o.createdAt || '').startsWith(monthPrefix)
    );

    // Group items sold in this month strictly from real data
    const productsMap = {};

    // Ingest actual dispatch logs
    monthDispatches.forEach(disp => {
      (disp.items || []).forEach(item => {
        const key = (item.name || 'Steel Material').trim();
        if (!productsMap[key]) {
          productsMap[key] = {
            productName: key,
            category: item.category || (key.includes('Coil') ? 'Coils' : key.includes('Slit') ? 'Slit Coils' : 'Sheets'),
            size: item.size || 'Standard Spec',
            totalMT: 0,
            totalRevenue: 0,
            ordersCount: 0
          };
        }
        productsMap[key].totalMT += parseFloat(item.dispatchQty || item.quantity || 0);
        productsMap[key].totalRevenue += parseFloat(item.lineTotal || (item.dispatchQty * (item.unitPrice || 60000)) || 0);
        productsMap[key].ordersCount += 1;
      });
    });

    // Ingest completed orders
    monthOrders.forEach(ord => {
      (ord.items || []).forEach(item => {
        const key = (item.name || 'Steel Material').trim();
        if (!productsMap[key]) {
          productsMap[key] = {
            productName: key,
            category: item.category || item.orderType || 'Sheets',
            size: `${item.thickness || '3.0'}mm x ${item.width || '1250'}mm`,
            totalMT: 0,
            totalRevenue: 0,
            ordersCount: 0
          };
        }
        // If not already counted in dispatches
        if (monthDispatches.length === 0) {
          const qty = parseFloat(item.dispatchedQty || item.quantity || 0);
          productsMap[key].totalMT += qty;
          productsMap[key].totalRevenue += qty * (parseFloat(item.unitPrice || item.basicRate) || 62000);
          productsMap[key].ordersCount += 1;
        }
      });
    });

    const sortedProducts = Object.values(productsMap).sort((a, b) => b.totalMT - a.totalMT);
    const topProductByWeight = sortedProducts[0] || null;
    const topProductByRevenue = [...sortedProducts].sort((a, b) => b.totalRevenue - a.totalRevenue)[0] || null;

    const monthTotalMT = sortedProducts.reduce((sum, p) => sum + p.totalMT, 0);
    const monthTotalRevenue = sortedProducts.reduce((sum, p) => sum + p.totalRevenue, 0);

    return {
      monthKey: monthPrefix,
      monthName: m.name,
      shortName: m.shortName,
      calendarYear,
      financialYear: fyKey,
      topProductByWeight,
      topProductByRevenue,
      allProductsSold: sortedProducts,
      totalVolumeMT: parseFloat(monthTotalMT.toFixed(3)),
      totalRevenueINR: Math.round(monthTotalRevenue),
      totalProductsCount: sortedProducts.length
    };
  });

  // Calculate annual cumulative champion
  const annualCumulative = {};
  monthlyBreakdown.forEach(m => {
    m.allProductsSold.forEach(p => {
      if (!annualCumulative[p.productName]) {
        annualCumulative[p.productName] = {
          productName: p.productName,
          category: p.category,
          totalMT: 0,
          totalRevenue: 0,
          monthWinCount: 0
        };
      }
      annualCumulative[p.productName].totalMT += p.totalMT;
      annualCumulative[p.productName].totalRevenue += p.totalRevenue;
      if (m.topProductByWeight && m.topProductByWeight.productName === p.productName) {
        annualCumulative[p.productName].monthWinCount += 1;
      }
    });
  });

  const sortedAnnual = Object.values(annualCumulative).sort((a, b) => b.totalMT - a.totalMT);
  const fyChampion = sortedAnnual[0] || null;
  const fyTotalMT = monthlyBreakdown.reduce((s, m) => s + m.totalVolumeMT, 0);
  const fyTotalRevenue = monthlyBreakdown.reduce((s, m) => s + m.totalRevenueINR, 0);

  return {
    financialYear: fyKey,
    startYear,
    endYear: startYear + 1,
    periodLabel: `1st April ${startYear} — 31st March ${startYear + 1}`,
    monthlyBreakdown,
    fyChampion,
    fyTotalMT: parseFloat(fyTotalMT.toFixed(3)),
    fyTotalRevenue: Math.round(fyTotalRevenue),
    annualRanking: sortedAnnual
  };
};

// ── 2. MONTHLY TOTAL SALES (7-YEAR AUDIT ARCHIVE) ──────────────────────────────
export const get7YearMonthlySalesArchive = (orders = [], dailyDispatchLogs = [], selectedYear = 2026, selectedMonth = 9) => {
  const archiveStorageKey = 'inventory_app_monthly_sales_archive_7years_v1';
  let archive = {};
  try {
    const saved = localStorage.getItem(archiveStorageKey);
    if (saved) archive = JSON.parse(saved);
  } catch (e) {}

  const monthNumber = String(selectedMonth).padStart(2, '0');
  const monthKey = `${selectedYear}-${monthNumber}`;
  const monthNames = [
    'January', 'February', 'March', 'April', 'May', 'June',
    'July', 'August', 'September', 'October', 'November', 'December'
  ];
  const monthName = `${monthNames[selectedMonth - 1]} ${selectedYear}`;

  // If already locked/saved in archive, return it if not a legacy mock archive, else compute live
  if (archive[monthKey]) {
    const isMockArchive = (archive[monthKey].products || []).some(p => p.productName === 'HR Cut Steel Sheets (3.0mm x 1250mm x 2500mm)' && p.tonnageMT === 184.45);
    if (!isMockArchive) {
      return {
        monthKey,
        monthName,
        year: selectedYear,
        record: archive[monthKey],
        isArchived: true,
        archiveCount: Object.keys(archive).length
      };
    }
  }

  // Compute live strictly from user's current dispatches & completed orders
  const monthDispatches = (dailyDispatchLogs || []).filter(d => (d.date || d.dispatchedAt || '').startsWith(monthKey));
  const monthOrders = (orders || []).filter(o => 
    (o.status === 'Completed' || o.status === 'Partially Dispatched') &&
    (o.lastDispatchedAt || o.createdAt || '').startsWith(monthKey)
  );

  const productAgg = {};

  monthDispatches.forEach(disp => {
    (disp.items || []).forEach(item => {
      const name = item.name || 'Steel Material';
      if (!productAgg[name]) {
        productAgg[name] = {
          name,
          category: item.category || (name.includes('Coil') ? 'Coils' : 'Sheets'),
          spec: item.size || 'Standard Size',
          tonnageMT: 0,
          ratePerMT: item.unitPrice || 62000,
          netValue: 0
        };
      }
      productAgg[name].tonnageMT += parseFloat(item.dispatchQty || item.quantity || 0);
      productAgg[name].netValue += parseFloat(item.lineTotal || 0);
    });
  });

  monthOrders.forEach(ord => {
    (ord.items || []).forEach(item => {
      const name = item.name || 'Steel Material';
      if (!productAgg[name]) {
        productAgg[name] = {
          name,
          category: item.orderType || 'Sheets',
          spec: `${item.thickness || '3.0'}mm x ${item.width || '1250'}mm`,
          tonnageMT: 0,
          ratePerMT: parseFloat(item.basicRate || item.unitPrice) || 62000,
          netValue: 0
        };
      }
      if (monthDispatches.length === 0) {
        const qty = parseFloat(item.dispatchedQty || item.quantity || 0);
        productAgg[name].tonnageMT += qty;
        productAgg[name].netValue += qty * (parseFloat(item.basicRate || item.unitPrice) || 62000);
      }
    });
  });

  const totalNet = Object.values(productAgg).reduce((s, p) => s + p.netValue, 0);
  const totalMT = Object.values(productAgg).reduce((s, p) => s + p.tonnageMT, 0);

  const productList = Object.values(productAgg).map(p => {
    const netVal = Math.round(p.netValue);
    const gstVal = Math.round(netVal * 0.18);
    const grossVal = netVal + gstVal;
    const share = totalNet > 0 ? ((netVal / totalNet) * 100).toFixed(1) : '0.0';
    return {
      productName: p.name,
      category: p.category,
      spec: p.spec,
      tonnageMT: parseFloat(p.tonnageMT.toFixed(3)),
      ratePerMT: p.ratePerMT,
      netValueINR: netVal,
      gstValueINR: gstVal,
      grossValueINR: grossVal,
      sharePercent: share
    };
  }).sort((a, b) => b.netValueINR - a.netValueINR);

  const totalGST = Math.round(totalNet * 0.18);
  const totalGross = totalNet + totalGST;

  const generatedRecord = {
    monthKey,
    monthName,
    year: selectedYear,
    monthNumber: selectedMonth,
    financialYear: selectedMonth >= 4 ? `FY ${selectedYear}-${String(selectedYear + 1).slice(-2)}` : `FY ${selectedYear - 1}-${String(selectedYear).slice(-2)}`,
    generatedAt: new Date().toISOString(),
    totalTonnageMT: parseFloat(totalMT.toFixed(3)),
    totalNetSalesINR: totalNet,
    totalGSTINR: totalGST,
    totalGrossTurnoverINR: totalGross,
    totalProductsCount: productList.length,
    products: productList,
    isArchived: false
  };

  return {
    monthKey,
    monthName,
    year: selectedYear,
    record: generatedRecord,
    isArchived: false,
    archiveCount: Object.keys(archive).length
  };
};

export const saveMonthTo7YearArchive = (monthRecord) => {
  const archiveStorageKey = 'inventory_app_monthly_sales_archive_7years_v1';
  let archive = {};
  try {
    const saved = localStorage.getItem(archiveStorageKey);
    if (saved) archive = JSON.parse(saved);
  } catch (e) {}

  archive[monthRecord.monthKey] = {
    ...monthRecord,
    isArchived: true,
    lockedAt: new Date().toISOString()
  };

  localStorage.setItem(archiveStorageKey, JSON.stringify(archive));
  return archive;
};

// ── 3. SLOW MOVING VS FAST MOVING INVENTORY ANALYSIS ──────────────────────────
export const analyzeInventoryVelocity = (products = [], inwardLogs = []) => {
  const now = new Date();

  // Strictly use active user products
  const effectiveProducts = Array.isArray(products) ? products : [];

  const analyzedItems = effectiveProducts.map(p => {
    const rawDate = p.date || p.inwardDate || p.lastUpdated || new Date().toISOString();
    const itemDate = new Date(rawDate);
    const diffTime = Math.max(0, now - itemDate);
    const ageDays = Math.floor(diffTime / (1000 * 60 * 60 * 24));

    const qtyMT = parseFloat(p.quantity) || 0;
    const rate = parseFloat(p.price || p.unitPrice) || 60000;
    const valuationINR = Math.round(qtyMT * rate);

    let velocityCategory = 'Normal Moving';
    let velocityBadgeClass = 'badge-info';
    let velocityScore = 3;
    let recommendation = 'Standard turnover cycle. Normal line dispatch.';

    if (ageDays <= 30) {
      velocityCategory = 'Fast Moving';
      velocityBadgeClass = 'badge-success';
      velocityScore = 5;
      recommendation = 'High liquidity stock. Rapid customer turnover; maintain safety stock.';
    } else if (ageDays <= 90) {
      velocityCategory = 'Normal Moving';
      velocityBadgeClass = 'badge-info';
      velocityScore = 3;
      recommendation = 'Healthy inventory dwell time. Ready for routine order intake.';
    } else if (ageDays <= 180) {
      velocityCategory = 'Slow Moving';
      velocityBadgeClass = 'badge-warning';
      velocityScore = 2;
      recommendation = 'Action required: Prioritize for CTL cutting or offer prompt dealer rebate.';
    } else {
      velocityCategory = 'Non-Moving / Dead Stock';
      velocityBadgeClass = 'badge-danger';
      velocityScore = 1;
      recommendation = 'CRITICAL: Dwell > 180 days. Capital at risk; liquidate or re-slit to standard strips.';
    }

    return {
      id: p.id,
      name: p.name,
      category: p.category || 'Sheets',
      sku: p.sku || 'SKU-GEN',
      coilNo: p.coilNo || p.heatNumber || 'N/A',
      location: p.location || 'Main Yard',
      quantityMT: qtyMT,
      rateINR: rate,
      valuationINR,
      inwardDate: (rawDate || '').slice(0, 10),
      ageDays,
      velocityCategory,
      velocityBadgeClass,
      velocityScore,
      recommendation
    };
  });

  // Calculate velocity statistics
  const fastItems = analyzedItems.filter(i => i.velocityCategory === 'Fast Moving');
  const normalItems = analyzedItems.filter(i => i.velocityCategory === 'Normal Moving');
  const slowItems = analyzedItems.filter(i => i.velocityCategory === 'Slow Moving');
  const deadItems = analyzedItems.filter(i => i.velocityCategory === 'Non-Moving / Dead Stock');

  const totalInventoryMT = analyzedItems.reduce((s, i) => s + i.quantityMT, 0);
  const totalInventoryValuation = analyzedItems.reduce((s, i) => s + i.valuationINR, 0);

  const stats = {
    totalItemsCount: analyzedItems.length,
    totalInventoryMT: parseFloat(totalInventoryMT.toFixed(3)),
    totalInventoryValuation,

    fastMovingMT: parseFloat(fastItems.reduce((s, i) => s + i.quantityMT, 0).toFixed(3)),
    fastMovingValue: fastItems.reduce((s, i) => s + i.valuationINR, 0),
    fastMovingPercent: totalInventoryValuation > 0 ? ((fastItems.reduce((s, i) => s + i.valuationINR, 0) / totalInventoryValuation) * 100).toFixed(1) : '0',

    normalMovingMT: parseFloat(normalItems.reduce((s, i) => s + i.quantityMT, 0).toFixed(3)),
    normalMovingValue: normalItems.reduce((s, i) => s + i.valuationINR, 0),
    normalMovingPercent: totalInventoryValuation > 0 ? ((normalItems.reduce((s, i) => s + i.valuationINR, 0) / totalInventoryValuation) * 100).toFixed(1) : '0',

    slowMovingMT: parseFloat(slowItems.reduce((s, i) => s + i.quantityMT, 0).toFixed(3)),
    slowMovingValue: slowItems.reduce((s, i) => s + i.valuationINR, 0),
    slowMovingPercent: totalInventoryValuation > 0 ? ((slowItems.reduce((s, i) => s + i.valuationINR, 0) / totalInventoryValuation) * 100).toFixed(1) : '0',

    deadStockMT: parseFloat(deadItems.reduce((s, i) => s + i.quantityMT, 0).toFixed(3)),
    deadStockValue: deadItems.reduce((s, i) => s + i.valuationINR, 0),
    deadStockPercent: totalInventoryValuation > 0 ? ((deadItems.reduce((s, i) => s + i.valuationINR, 0) / totalInventoryValuation) * 100).toFixed(1) : '0',

    weightedAvgAgeDays: totalInventoryMT > 0 
      ? Math.round(analyzedItems.reduce((s, i) => s + (i.ageDays * i.quantityMT), 0) / totalInventoryMT) 
      : 0
  };

  return { stats, items: analyzedItems };
};

// ── 4. INVENTORY AGEING SCHEDULE REPORT ────────────────────────────────────────
export const computeInventoryAgeingSchedule = (products = []) => {
  const now = new Date();

  const AGE_BUCKETS = [
    { key: '0_30', label: '0 - 30 Days', desc: 'Fresh Active Prime Stock', min: 0, max: 30, color: '#22863A' },
    { key: '31_60', label: '31 - 60 Days', desc: 'Standard Operating Stock', min: 31, max: 60, color: '#DCA04C' },
    { key: '61_90', label: '61 - 90 Days', desc: 'Quarterly Ageing Stock', min: 61, max: 90, color: '#78756C' },
    { key: '91_180', label: '91 - 180 Days', desc: 'Mid-Term Ageing Stock', min: 91, max: 180, color: '#B66B20' },
    { key: '181_365', label: '181 - 365 Days', desc: 'Critical Slow Moving', min: 181, max: 365, color: '#E58B2A' },
    { key: '365_plus', label: '> 365 Days', desc: 'Over 1 Year / Dormant', min: 366, max: 99999, color: '#DC2626' }
  ];

  const effectiveProducts = Array.isArray(products) ? products : [];

  const bucketSummaries = {};
  AGE_BUCKETS.forEach(b => {
    bucketSummaries[b.key] = {
      ...b,
      totalMT: 0,
      totalValueINR: 0,
      itemCount: 0,
      byCategory: { Coils: 0, Sheets: 0, 'Slit Coils': 0 }
    };
  });

  const detailedItems = effectiveProducts.map(p => {
    const rawDate = p.date || p.inwardDate || p.lastUpdated || new Date().toISOString();
    const itemDate = new Date(rawDate);
    const diffTime = Math.max(0, now - itemDate);
    const ageDays = Math.floor(diffTime / (1000 * 60 * 60 * 24));

    const qty = parseFloat(p.quantity) || 0;
    const rate = parseFloat(p.price || p.unitPrice) || 60000;
    const val = Math.round(qty * rate);

    const bucket = AGE_BUCKETS.find(b => ageDays >= b.min && ageDays <= b.max) || AGE_BUCKETS[AGE_BUCKETS.length - 1];

    bucketSummaries[bucket.key].totalMT += qty;
    bucketSummaries[bucket.key].totalValueINR += val;
    bucketSummaries[bucket.key].itemCount += 1;

    const catKey = p.category === 'Coils' ? 'Coils' : p.category === 'Slit Coils' ? 'Slit Coils' : 'Sheets';
    bucketSummaries[bucket.key].byCategory[catKey] = (bucketSummaries[bucket.key].byCategory[catKey] || 0) + qty;

    return {
      id: p.id,
      name: p.name,
      category: p.category || 'Sheets',
      sku: p.sku || 'SKU',
      coilNo: p.coilNo || p.heatNumber || 'N/A',
      location: p.location || 'Warehouse Bay 1',
      inwardDate: (rawDate || '').slice(0, 10),
      ageDays,
      bucketKey: bucket.key,
      bucketLabel: bucket.label,
      bucketColor: bucket.color,
      quantityMT: qty,
      rateINR: rate,
      totalValueINR: val
    };
  }).sort((a, b) => b.ageDays - a.ageDays);

  const totalStockMT = detailedItems.reduce((s, i) => s + i.quantityMT, 0);
  const totalStockValuation = detailedItems.reduce((s, i) => s + i.totalValueINR, 0);

  return {
    totalStockMT: parseFloat(totalStockMT.toFixed(3)),
    totalStockValuation,
    buckets: Object.values(bucketSummaries).map(b => ({
      ...b,
      totalMT: parseFloat(b.totalMT.toFixed(3)),
      sharePercent: totalStockValuation > 0 ? ((b.totalValueINR / totalStockValuation) * 100).toFixed(1) : '0'
    })),
    items: detailedItems
  };
};

// ── 5. CUSTOMER-WISE SALES ANALYSIS ───────────────────────────────────────────
export const computeCustomerWiseSales = (orders = [], dailyDispatchLogs = [], customers = []) => {
  const customerMap = {};

  // Register master customers first
  (customers || []).forEach(c => {
    const key = (c.customerName || '').trim();
    if (!key) return;
    customerMap[key] = {
      customerNumber: c.customerNumber || 'CUST-GEN',
      customerName: c.customerName,
      gstNumber: c.gstNumber || 'Unregistered',
      billingAddress: c.billingAddress || 'Office Address',
      shippingAddress: c.shippingAddress || c.billingAddress || 'Site Delivery',
      phone: c.customerPhone || '',
      email: c.customerEmail || '',
      creditPeriodDays: c.creditPeriodDays ?? 30,
      totalOrders: 0,
      totalTonnageMT: 0,
      totalNetSales: 0,
      totalGrossSales: 0,
      productTonnages: {},
      ordersList: []
    };
  });

  // Ingest completed & active orders strictly from real user orders
  (orders || []).forEach(ord => {
    const key = (ord.customerName || 'Registered Dealer').trim();
    if (!customerMap[key]) {
      customerMap[key] = {
        customerNumber: ord.customerNumber || 'CUST-GEN',
        customerName: ord.customerName || 'Dealer',
        gstNumber: ord.gstNumber || 'Unregistered',
        billingAddress: ord.billingAddress || 'Office Address',
        shippingAddress: ord.shippingAddress || ord.billingAddress || 'Site Delivery',
        phone: ord.customerPhone || '',
        email: ord.customerEmail || '',
        creditPeriodDays: ord.creditPeriodDays ?? 30,
        totalOrders: 0,
        totalTonnageMT: 0,
        totalNetSales: 0,
        totalGrossSales: 0,
        productTonnages: {},
        ordersList: []
      };
    }

    const c = customerMap[key];
    c.totalOrders += 1;
    if (ord.customerNumber && (c.customerNumber === 'CUST-GEN' || !c.customerNumber)) {
      c.customerNumber = ord.customerNumber;
    }
    if (ord.gstNumber && (c.gstNumber === 'Unregistered' || !c.gstNumber)) {
      c.gstNumber = ord.gstNumber;
    }
    if (ord.billingAddress && (!c.billingAddress || c.billingAddress === 'Office Address')) {
      c.billingAddress = ord.billingAddress;
    }

    let ordMT = 0;
    (ord.items || []).forEach(item => {
      const q = parseFloat(item.dispatchedQty || item.quantity) || 0;
      ordMT += q;
      const pName = item.name || 'Steel Material';
      c.productTonnages[pName] = (c.productTonnages[pName] || 0) + q;
    });

    const netAmount = parseFloat(ord.totalAmount) || Math.round(ordMT * 62000);
    c.totalTonnageMT += ordMT;
    c.totalNetSales += netAmount;
    c.totalGrossSales += Math.round(netAmount * 1.18);

    c.ordersList.push({
      orderId: ord.id,
      date: (ord.createdAt || new Date().toISOString()).slice(0, 10),
      status: ord.status,
      itemsSummary: (ord.items || []).map(i => `${i.quantity}MT ${i.name}`).join(', '),
      tonnageMT: parseFloat(ordMT.toFixed(3)),
      totalAmount: netAmount
    });
  });

  // Also ingest any daily dispatch logs if the order wasn't already in orders
  (dailyDispatchLogs || []).forEach(disp => {
    const key = (disp.customerName || '').trim();
    if (!key) return;
    if (!customerMap[key]) {
      customerMap[key] = {
        customerNumber: 'CUST-GEN',
        customerName: disp.customerName,
        gstNumber: 'Unregistered',
        billingAddress: 'Direct Dispatch',
        shippingAddress: 'Direct Dispatch',
        phone: disp.driverPhone || '',
        email: '',
        creditPeriodDays: 30,
        totalOrders: 0,
        totalTonnageMT: 0,
        totalNetSales: 0,
        totalGrossSales: 0,
        productTonnages: {},
        ordersList: []
      };
    }
    const c = customerMap[key];
    // If this dispatch is not already counted through orders
    const alreadyCounted = c.ordersList.some(o => o.orderId === disp.orderId);
    if (!alreadyCounted && (orders || []).length === 0) {
      const dispMT = parseFloat(disp.totalMT) || 0;
      const dispVal = parseFloat(disp.totalValue) || 0;
      c.totalTonnageMT += dispMT;
      c.totalNetSales += dispVal;
      c.totalGrossSales += Math.round(dispVal * 1.18);
      c.totalOrders += 1;
      (disp.items || []).forEach(item => {
        const pName = item.name || 'Steel Material';
        c.productTonnages[pName] = (c.productTonnages[pName] || 0) + (parseFloat(item.dispatchQty) || 0);
      });
      c.ordersList.push({
        orderId: disp.dispatchId || disp.orderId,
        date: disp.date || (disp.dispatchedAt || '').slice(0, 10),
        status: 'Dispatched',
        itemsSummary: (disp.items || []).map(i => `${i.dispatchQty}MT ${i.name}`).join(', '),
        tonnageMT: parseFloat(dispMT.toFixed(3)),
        totalAmount: dispVal
      });
    }
  });

  const customerList = Object.values(customerMap).map(c => {
    // Find favorite/top product
    let topProd = '-';
    let maxMT = 0;
    Object.entries(c.productTonnages || {}).forEach(([pName, pMT]) => {
      if (pMT > maxMT) {
        maxMT = pMT;
        topProd = pName;
      }
    });

    const avgRate = c.totalTonnageMT > 0 ? Math.round(c.totalNetSales / c.totalTonnageMT) : 0;

    return {
      customerNumber: c.customerNumber || 'CUST-GEN',
      customerName: c.customerName,
      gstNumber: c.gstNumber || 'Unregistered',
      billingAddress: c.billingAddress,
      shippingAddress: c.shippingAddress,
      phone: c.phone,
      email: c.email,
      creditPeriodDays: c.creditPeriodDays,
      totalOrders: c.totalOrders,
      totalTonnageMT: parseFloat(c.totalTonnageMT.toFixed(3)),
      totalNetSales: Math.round(c.totalNetSales),
      totalGrossSales: Math.round(c.totalGrossSales),
      avgRealizationPerMT: avgRate,
      topProduct: topProd,
      ordersList: c.ordersList || []
    };
  }).sort((a, b) => b.totalNetSales - a.totalNetSales);

  const grandTonnage = customerList.reduce((s, c) => s + c.totalTonnageMT, 0);
  const grandSales = customerList.reduce((s, c) => s + c.totalNetSales, 0);
  const grandOrders = customerList.reduce((s, c) => s + c.totalOrders, 0);

  return {
    customerList,
    grandTonnage: parseFloat(grandTonnage.toFixed(3)),
    grandSales: Math.round(grandSales),
    grandOrders,
    totalDealersCount: customerList.length
  };
};
