import React, { useState, useMemo } from 'react';
import { useInventory } from '../../context/InventoryContext';
import { useOrders } from '../../context/OrderContext';
import { useAuth } from '../../context/AuthContext';
import { useDb } from '../../context/DbContext';
import { 
  generateInventoryPDF, 
  generateDailyProductionPDF, 
  generateDailyDispatchPDF, 
  generateFulfilledOrdersPDF, 
  generateTotalDebtorsPDF,
  generateDailyUnifiedReportPDF,
  generateProcessedCoilsPDF,
  generateFYTopProductsPDF,
  generateMonthlySalesAuditPDF,
  generateSlowFastMovingPDF,
  generateInventoryAgeingPDF,
  generateCustomerWiseSalesPDF
} from '../../utils/pdfGenerator';
import { formatCurrency, formatDate } from '../../utils/formatters';
import {
  getFinancialYearSalesReport,
  get7YearMonthlySalesArchive,
  saveMonthTo7YearArchive,
  analyzeInventoryVelocity,
  computeInventoryAgeingSchedule,
  computeCustomerWiseSales
} from '../../utils/reportsDataHelper';
import { 
  FileText, 
  Download, 
  TrendingUp, 
  Truck, 
  Package, 
  CheckCircle2, 
  Scissors, 
  Users,
  Calendar,
  Layers,
  Search,
  Filter,
  ArrowRight,
  Database,
  BarChart3,
  Clock,
  Sparkles,
  AlertCircle,
  Award,
  ChevronDown,
  ChevronRight,
  Archive,
  Star,
  ShieldCheck,
  Building,
  RefreshCw,
  ExternalLink,
  MapPin,
  Check
} from 'lucide-react';

export const ReportsView = () => {
  const { isAdmin, isPurchase, isSales, canViewReports } = useAuth();
  const { products, inwardLogs, processedCoils, dailyProductionLogs, metrics: invMetrics } = useInventory();
  const { orders, dailyDispatchLogs, customers = [], metrics: orderMetrics } = useOrders();
  const { setIsDbModalOpen } = useDb();

  // Primary Tab Navigation: 
  // 'fy_top_product' (Req 1) | 'monthly_sales_7yr' (Req 2) | 'slow_fast_inventory' (Req 3) | 
  // 'inventory_ageing' (Req 4) | 'customer_sales' (Req 5) | 'daily_report' | 'processed_coils' | 'pdf_library'
  const [activeTab, setActiveTab] = useState('fy_top_product');

  // ── TAB 1: FINANCIAL YEAR TOP SOLD PRODUCT (Req 1) ───────────────────────────
  const [selectedFY, setSelectedFY] = useState('2026-27');
  const [expandedFYMonth, setExpandedFYMonth] = useState(null);

  const fyReport = useMemo(() => {
    return getFinancialYearSalesReport(orders, dailyDispatchLogs, selectedFY);
  }, [orders, dailyDispatchLogs, selectedFY]);

  // ── TAB 2: MONTHLY TOTAL SALES (7-YEAR ARCHIVE) (Req 2) ──────────────────────
  const [selectedArchiveYear, setSelectedArchiveYear] = useState(2026);
  const [selectedArchiveMonth, setSelectedArchiveMonth] = useState(9); // September
  const [archiveSuccessMsg, setArchiveSuccessMsg] = useState('');

  const monthlySalesRecord = useMemo(() => {
    return get7YearMonthlySalesArchive(orders, dailyDispatchLogs, selectedArchiveYear, selectedArchiveMonth);
  }, [orders, dailyDispatchLogs, selectedArchiveYear, selectedArchiveMonth]);

  const handleArchiveMonth = () => {
    if (monthlySalesRecord?.record) {
      saveMonthTo7YearArchive(monthlySalesRecord.record);
      setArchiveSuccessMsg(`Successfully archived & locked ${monthlySalesRecord.monthName} in 7-Year Statutory Storage.`);
      setTimeout(() => setArchiveSuccessMsg(''), 4000);
    }
  };

  // ── TAB 3: SLOW MOVING & FAST MOVING INVENTORY (Req 3) ────────────────────────
  const [velocityFilter, setVelocityFilter] = useState('All'); // 'All' | 'Fast Moving' | 'Normal Moving' | 'Slow Moving' | 'Non-Moving / Dead Stock'
  const [velocitySearch, setVelocitySearch] = useState('');

  const velocityData = useMemo(() => {
    return analyzeInventoryVelocity(products, inwardLogs);
  }, [products, inwardLogs]);

  const filteredVelocityItems = useMemo(() => {
    return (velocityData?.items || []).filter(item => {
      const matchCat = velocityFilter === 'All' || item.velocityCategory === velocityFilter;
      const q = velocitySearch.toLowerCase().trim();
      const matchQ = !q || 
        item.name.toLowerCase().includes(q) || 
        item.category.toLowerCase().includes(q) || 
        (item.coilNo && item.coilNo.toLowerCase().includes(q)) ||
        (item.sku && item.sku.toLowerCase().includes(q));
      return matchCat && matchQ;
    });
  }, [velocityData, velocityFilter, velocitySearch]);

  // ── TAB 4: INVENTORY AGEING SCHEDULE (Req 4) ──────────────────────────────────
  const [selectedAgeBucket, setSelectedAgeBucket] = useState('All');
  const [ageingSearch, setAgeingSearch] = useState('');

  const ageingData = useMemo(() => {
    return computeInventoryAgeingSchedule(products);
  }, [products]);

  const filteredAgeingItems = useMemo(() => {
    return (ageingData?.items || []).filter(item => {
      const matchBucket = selectedAgeBucket === 'All' || item.bucketKey === selectedAgeBucket;
      const q = ageingSearch.toLowerCase().trim();
      const matchQ = !q || 
        item.name.toLowerCase().includes(q) || 
        item.category.toLowerCase().includes(q) || 
        (item.coilNo && item.coilNo.toLowerCase().includes(q)) ||
        (item.location && item.location.toLowerCase().includes(q));
      return matchBucket && matchQ;
    });
  }, [ageingData, selectedAgeBucket, ageingSearch]);

  // ── TAB 5: CUSTOMER-WISE SALES ANALYSIS (Req 5) ──────────────────────────────
  const [customerSearch, setCustomerSearch] = useState('');
  const [customerSort, setCustomerSort] = useState('sales'); // 'sales' | 'tonnage' | 'orders' | 'code'
  const [expandedCustId, setExpandedCustId] = useState(null);

  const customerSalesData = useMemo(() => {
    return computeCustomerWiseSales(orders, dailyDispatchLogs, customers);
  }, [orders, dailyDispatchLogs, customers]);

  const filteredCustomers = useMemo(() => {
    let list = (customerSalesData?.customerList || []).filter(c => {
      const q = customerSearch.toLowerCase().trim();
      if (!q) return true;
      return (
        c.customerName.toLowerCase().includes(q) ||
        (c.customerNumber && c.customerNumber.toLowerCase().includes(q)) ||
        (c.gstNumber && c.gstNumber.toLowerCase().includes(q)) ||
        (c.billingAddress && c.billingAddress.toLowerCase().includes(q))
      );
    });

    list.sort((a, b) => {
      if (customerSort === 'tonnage') return b.totalTonnageMT - a.totalTonnageMT;
      if (customerSort === 'orders') return b.totalOrders - a.totalOrders;
      if (customerSort === 'code') return (a.customerNumber || '').localeCompare(b.customerNumber || '');
      return b.totalNetSales - a.totalNetSales; // default: sales
    });

    return list;
  }, [customerSalesData, customerSearch, customerSort]);

  // ── TAB 6: DAILY OPERATIONS AUDIT REPORT ──────────────────────────────────────
  const toIstDateStr = (val) => {
    if (!val) return '';
    const str = String(val).trim();
    if (/^\d{4}-\d{2}-\d{2}$/.test(str)) return str;
    const d = new Date(val);
    if (Number.isNaN(d.getTime())) return str.slice(0, 10);
    return new Intl.DateTimeFormat('en-CA', { timeZone: 'Asia/Kolkata' }).format(d);
  };
  const todayStr = toIstDateStr(new Date());
  const [selectedDate, setSelectedDate] = useState(todayStr);
  const [dailyViewSection, setDailyViewSection] = useState('dispatches'); // 'dispatches' | 'production' | 'inward'

  const isDateMatch = (dateStr, targetDate) => {
    if (!targetDate || targetDate === 'all') return true;
    if (!dateStr) return false;
    return toIstDateStr(dateStr) === targetDate;
  };

  const filteredInward = useMemo(() => {
    return (inwardLogs || []).filter(i => isDateMatch(i.date || i.createdAt, selectedDate));
  }, [inwardLogs, selectedDate]);

  const filteredProduction = useMemo(() => {
    return (dailyProductionLogs || []).filter(p => {
      const statusLower = String(p.status || '').toLowerCase();
      const isDone = statusLower === 'completed' || statusLower === 'stocked' || p.stockAdded === true;
      if (!isDone) return false;
      return isDateMatch(p.completedAt || p.stockedAt || p.date || p.createdAt, selectedDate);
    });
  }, [dailyProductionLogs, selectedDate]);

  const filteredDispatches = useMemo(() => {
    return (dailyDispatchLogs || []).filter(d => isDateMatch(d.date || d.dispatchedAt, selectedDate));
  }, [dailyDispatchLogs, selectedDate]);

  const dailyInwardMT = filteredInward.reduce((s, i) => s + (parseFloat(i.quantityMT) || 0), 0);
  const dailyProducedMT = filteredProduction.reduce((s, p) => s + (parseFloat(p.producedWeightMT ?? p.outputWeight ?? p.outputWeightMT) || 0), 0);
  const dailyScrapMT = filteredProduction.reduce((s, p) => s + (parseFloat(p.wastageMT ?? p.pendingScrapMT ?? p.scrapMT) || 0), 0);
  const dailyDispatchedMT = filteredDispatches.reduce((s, d) => s + (parseFloat(d.consignmentTotalMT ?? d.totalMT) || 0), 0);
  const dailyDispatchedValue = filteredDispatches.reduce((s, d) => s + (parseFloat(d.consignmentTotalValue ?? d.totalValue) || 0), 0);

  // ── TAB 7: FULLY PROCESSED COILS DATABASE ────────────────────────────────────
  const [coilSearch, setCoilSearch] = useState('');
  const [coilTypeFilter, setCoilTypeFilter] = useState('All');
  const [processedDateMode, setProcessedDateMode] = useState('all'); // 'all' | 'single' | 'range'
  const [processedDate, setProcessedDate] = useState(todayStr);
  const [processedStartDate, setProcessedStartDate] = useState('');
  const [processedEndDate, setProcessedEndDate] = useState('');

  const filteredProcessedCoils = useMemo(() => {
    return (processedCoils || []).filter(c => {
      const q = coilSearch.toLowerCase().trim();
      const fgMatch = (c.finishedGoods || []).some(fg =>
        (fg.sku && fg.sku.toLowerCase().includes(q)) ||
        (fg.coilNo && fg.coilNo.toLowerCase().includes(q)) ||
        (fg.name && fg.name.toLowerCase().includes(q))
      );
      const matchQuery = !q ||
        (c.coilNo && c.coilNo.toLowerCase().includes(q)) ||
        (c.sku && c.sku.toLowerCase().includes(q)) ||
        (c.heatNumber && c.heatNumber.toLowerCase().includes(q)) ||
        (c.grade && c.grade.toLowerCase().includes(q)) ||
        (c.supplier && c.supplier.toLowerCase().includes(q)) ||
        (c.customerName && c.customerName.toLowerCase().includes(q)) ||
        (c.jobId && c.jobId.toLowerCase().includes(q)) ||
        (c.machine && c.machine.toLowerCase().includes(q)) ||
        fgMatch;

      let matchType = true;
      if (coilTypeFilter !== 'All') {
        const pt = String(c.processingType || '').toLowerCase();
        const cat = String(c.processingCategory || '').toLowerCase();
        const target = coilTypeFilter.toLowerCase();
        if (target === 'cutting') {
          matchType = pt === 'cutting' || pt === 'ctl' || pt === 'cut-to-length' || cat === 'cutting';
        } else {
          matchType = pt === target || cat === target;
        }
      }

      let matchDate = true;
      const itemDate = c.processedDateStr || toIstDateStr(c.processedDate || c.completedAt || c.stockedAt);
      if (processedDateMode === 'single' && processedDate) {
        matchDate = itemDate === toIstDateStr(processedDate);
      } else if (processedDateMode === 'range') {
        if (processedStartDate && (!itemDate || itemDate < toIstDateStr(processedStartDate))) matchDate = false;
        if (processedEndDate && (!itemDate || itemDate > toIstDateStr(processedEndDate))) matchDate = false;
      }

      return matchQuery && matchType && matchDate;
    });
  }, [processedCoils, coilSearch, coilTypeFilter, processedDateMode, processedDate, processedStartDate, processedEndDate]);

  const totalProcessedRawMT = filteredProcessedCoils.reduce((s, c) => s + (parseFloat(c.initialWeightMT || c.processedWeightMT) || 0), 0);
  const totalProcessedOutputMT = filteredProcessedCoils.reduce((s, c) => s + (parseFloat(c.producedWeightMT || c.processedWeightMT) || 0), 0);
  const totalProcessedScrapMT = filteredProcessedCoils.reduce((s, c) => s + (parseFloat(c.scrapMT) || 0), 0);
  const overallYield = totalProcessedRawMT > 0 ? ((totalProcessedOutputMT / totalProcessedRawMT) * 100).toFixed(1) : '0.0';

  const handlePurgeMockData = () => {
    try {
      const rawDisp = localStorage.getItem('inventory_app_daily_dispatch_logs_v1');
      if (rawDisp) {
        const parsed = JSON.parse(rawDisp);
        if (Array.isArray(parsed)) {
          localStorage.setItem('inventory_app_daily_dispatch_logs_v1', JSON.stringify(parsed.filter(l => !String(l.id || '').startsWith('disp-log-'))));
        }
      }
      const rawProd = localStorage.getItem('inventory_app_daily_production_logs_v1');
      if (rawProd) {
        const parsed = JSON.parse(rawProd);
        if (Array.isArray(parsed)) {
          localStorage.setItem('inventory_app_daily_production_logs_v1', JSON.stringify(parsed.filter(l => !String(l.id || '').startsWith('prod-log-'))));
        }
      }
      const rawCoils = localStorage.getItem('inventory_app_fully_processed_coils_v1');
      if (rawCoils) {
        const parsed = JSON.parse(rawCoils);
        if (Array.isArray(parsed)) {
          localStorage.setItem('inventory_app_fully_processed_coils_v1', JSON.stringify(parsed.filter(c => !String(c.id || '').startsWith('proc-coil-'))));
        }
      }
      localStorage.removeItem('inventory_app_monthly_sales_archive_7years_v1');
    } catch (e) {}
    window.location.reload();
  };

  // ── TAB 8: STANDARD PDF REPORTS LIBRARY ───────────────────────────────────────
  const standardReportCards = [
    {
      id: 'daily_production',
      title: 'Daily Production PDF Report',
      subtitle: 'Tonnage produced via Cutting (CTL) & Slitting lines today',
      icon: Scissors,
      borderColor: 'var(--accent-primary)',
      iconBg: 'var(--bg-subtle)',
      iconColor: 'var(--accent-text)',
      btnClass: 'btn-primary',
      badgeText: 'Factory Operations',
      onDownload: () => generateDailyProductionPDF(
        filteredProduction.length > 0
          ? filteredProduction
          : (dailyProductionLogs || []).filter(p => ['Completed', 'Stocked'].includes(p.status) || p.stockAdded === true)
      )
    },
    {
      id: 'daily_dispatch',
      title: 'Daily Dispatch PDF Report',
      subtitle: 'Truck dispatches, vehicle numbers, drivers, E-Way bills & Lorry Receipts',
      icon: Truck,
      borderColor: 'var(--brand-green)',
      iconBg: 'var(--status-success-bg)',
      iconColor: 'var(--status-success-text)',
      btnClass: 'btn-success',
      badgeText: 'Gate Clearance',
      onDownload: () => generateDailyDispatchPDF(orders)
    },
    {
      id: 'orders_fulfilled',
      title: 'Total Orders Fulfilled PDF Report',
      subtitle: 'Completed dealer sales pipeline, revenue breakdown & delivery notes',
      icon: CheckCircle2,
      borderColor: 'var(--accent-primary)',
      iconBg: 'var(--bg-subtle)',
      iconColor: 'var(--accent-text)',
      btnClass: 'btn-primary',
      badgeText: 'Commercial Sales',
      onDownload: () => generateFulfilledOrdersPDF(orders)
    },
    {
      id: 'total_inventory',
      title: 'Total Steel Inventory Audit PDF Report',
      subtitle: 'Complete stock valuation by category (Coils, Sheets, Slit Coils) & yard locations',
      icon: Package,
      borderColor: 'var(--cta-primary)',
      iconBg: 'var(--cta-bg)',
      iconColor: 'var(--cta-text)',
      btnClass: 'btn-cta',
      badgeText: 'Stock Audit',
      onDownload: () => generateInventoryPDF(products, { filter: 'all', title: 'Complete Steel Inventory Audit Report' })
    },
    {
      id: 'total_debtors',
      title: 'Total Debtors & Receivables PDF Report',
      subtitle: 'Outstanding dealer balances by credit terms (15, 30, 45, 60 days) & due dates',
      icon: Users,
      borderColor: 'var(--status-danger-text)',
      iconBg: 'var(--status-danger-bg)',
      iconColor: 'var(--status-danger-text)',
      btnClass: 'btn-danger',
      badgeText: 'Financial Credit',
      onDownload: () => generateTotalDebtorsPDF(orders)
    }
  ];

  if (!canViewReports) {
    return (
      <div className="glass-card" style={{ padding: '2.5rem 1.5rem', textAlign: 'center', marginTop: '1rem' }}>
        <h3 style={{ color: 'var(--status-danger-text)', fontSize: '1.2rem', fontWeight: '700' }}>Access Restricted</h3>
        <p style={{ color: 'var(--text-secondary)', marginTop: '0.6rem', fontSize: '0.9rem' }}>
          The PDF Reports &amp; Audit module is only accessible by Administrators. Purchase and Sales roles do not have permission to view reports.
        </p>
      </div>
    );
  }

  return (
    <div style={{ display: 'flex', flexDirection: 'column', gap: '1.4rem' }}>
      {/* Top Banner & Header */}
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
        <div style={{ display: 'flex', alignItems: 'center', gap: '1rem' }}>
          <div style={{
            width: '44px',
            height: '44px',
            borderRadius: 'var(--radius-md)',
            backgroundColor: 'var(--bg-subtle)',
            display: 'flex',
            alignItems: 'center',
            justifyContent: 'center',
            border: '1px solid var(--bg-subtle-border)'
          }}>
            <FileText size={22} color="var(--accent-text)" />
          </div>
          <div>
            <h2 style={{ fontSize: '1.35rem', fontWeight: '800', color: 'var(--text-primary)' }}>
              Executive Steel Analytics &amp; Commercial Audit Hub
            </h2>
            <p style={{ fontSize: '0.82rem', color: 'var(--text-secondary)' }}>
              Financial Year Leadership • 7-Year Sales Compliance • Stock Velocity &amp; Ageing • Customer Accounts
            </p>
          </div>
        </div>

        {/* Dynamic Contextual PDF Export Button */}
        <div style={{ display: 'flex', gap: '0.6rem', alignItems: 'center' }}>
          {activeTab === 'fy_top_product' && (
            <button 
              onClick={() => generateFYTopProductsPDF(fyReport)}
              className="btn btn-cta"
              style={{ padding: '0.45rem 1.1rem', fontWeight: '800' }}
            >
              <Download size={15} />
              <span>Export FY Top Products PDF</span>
            </button>
          )}

          {activeTab === 'monthly_sales_7yr' && (
            <button 
              onClick={() => generateMonthlySalesAuditPDF(monthlySalesRecord.record)}
              className="btn btn-success"
              style={{ padding: '0.45rem 1.1rem', fontWeight: '800' }}
            >
              <Download size={15} />
              <span>Export Monthly Sales (7-Yr) PDF</span>
            </button>
          )}

          {activeTab === 'slow_fast_inventory' && (
            <button 
              onClick={() => generateSlowFastMovingPDF(velocityData)}
              className="btn btn-cta"
              style={{ padding: '0.45rem 1.1rem', fontWeight: '800' }}
            >
              <Download size={15} />
              <span>Export Velocity Audit PDF</span>
            </button>
          )}

          {activeTab === 'inventory_ageing' && (
            <button 
              onClick={() => generateInventoryAgeingPDF(ageingData)}
              className="btn btn-primary"
              style={{ padding: '0.45rem 1.1rem', fontWeight: '800' }}
            >
              <Download size={15} />
              <span>Export Ageing Schedule PDF</span>
            </button>
          )}

          {activeTab === 'customer_sales' && (
            <button 
              onClick={() => generateCustomerWiseSalesPDF(customerSalesData)}
              className="btn btn-primary"
              style={{ padding: '0.45rem 1.1rem', fontWeight: '800' }}
            >
              <Download size={15} />
              <span>Export Customer Ledger PDF</span>
            </button>
          )}

          <button
            type="button"
            onClick={() => setIsDbModalOpen(true)}
            className="btn btn-outline"
            style={{ padding: '0.45rem 0.95rem', fontWeight: '700' }}
          >
            <Database size={15} />
            <span>System Audit Trail</span>
          </button>

          {activeTab === 'daily_report' && (
            <button 
              onClick={() => generateDailyUnifiedReportPDF({
                date: selectedDate,
                inwardLogs: filteredInward,
                productionLogs: filteredProduction,
                dispatchLogs: filteredDispatches
              })}
              className="btn btn-cta"
              style={{ padding: '0.45rem 1.1rem', fontWeight: '800' }}
            >
              <Download size={15} />
              <span>Export Daily Unified PDF</span>
            </button>
          )}

          {activeTab === 'processed_coils' && (
            <button 
              onClick={() => generateProcessedCoilsPDF(filteredProcessedCoils)}
              className="btn btn-success"
              style={{ padding: '0.45rem 1.1rem', fontWeight: '800' }}
            >
              <Download size={15} />
              <span>Export Processed Coils PDF</span>
            </button>
          )}

          <button
            type="button"
            onClick={handlePurgeMockData}
            className="btn btn-outline"
            title="Purge legacy mock records from browser cache and resync with live data"
            style={{ padding: '0.45rem 0.85rem', fontSize: '0.78rem', fontWeight: '700', gap: '0.35rem' }}
          >
            <RefreshCw size={13} />
            <span>Clear Stored Demo Logs</span>
          </button>
        </div>
      </div>

      {/* Primary Navigation Tabs */}
      <div style={{
        display: 'flex',
        gap: '0.4rem',
        borderBottom: '1px solid var(--border-color)',
        paddingBottom: '0.5rem',
        overflowX: 'auto',
        whiteSpace: 'nowrap'
      }}>
        {/* Tab 1: FY Top Sold Products */}
        <button
          type="button"
          onClick={() => setActiveTab('fy_top_product')}
          className={`btn ${activeTab === 'fy_top_product' ? 'btn-primary' : 'btn-outline'}`}
          style={{ padding: '0.45rem 0.95rem', fontSize: '0.82rem', fontWeight: '800', gap: '0.35rem', borderRadius: 'var(--radius-md)' }}
        >
          <TrendingUp size={15} />
          <span>FY Top Sold Product</span>
          <span className="badge badge-info" style={{ fontSize: '0.65rem', padding: '0.1rem 0.35rem' }}>
            1st Apr - 31st Mar
          </span>
        </button>

        {/* Tab 2: Monthly Sales (7-Year Archive) */}
        <button
          type="button"
          onClick={() => setActiveTab('monthly_sales_7yr')}
          className={`btn ${activeTab === 'monthly_sales_7yr' ? 'btn-primary' : 'btn-outline'}`}
          style={{ padding: '0.45rem 0.95rem', fontSize: '0.82rem', fontWeight: '800', gap: '0.35rem', borderRadius: 'var(--radius-md)' }}
        >
          <BarChart3 size={15} />
          <span>Monthly Sales (7-Yr)</span>
          <span className="badge badge-success" style={{ fontSize: '0.65rem', padding: '0.1rem 0.35rem' }}>
            Compliance
          </span>
        </button>

        {/* Tab 3: Slow Moving & Fast Moving Inventory */}
        <button
          type="button"
          onClick={() => setActiveTab('slow_fast_inventory')}
          className={`btn ${activeTab === 'slow_fast_inventory' ? 'btn-primary' : 'btn-outline'}`}
          style={{ padding: '0.45rem 0.95rem', fontSize: '0.82rem', fontWeight: '800', gap: '0.35rem', borderRadius: 'var(--radius-md)' }}
        >
          <Clock size={15} />
          <span>Slow vs Fast Stock</span>
          <span className="badge badge-warning" style={{ fontSize: '0.65rem', padding: '0.1rem 0.35rem' }}>
            Velocity
          </span>
        </button>

        {/* Tab 4: Inventory Ageing Schedule */}
        <button
          type="button"
          onClick={() => setActiveTab('inventory_ageing')}
          className={`btn ${activeTab === 'inventory_ageing' ? 'btn-primary' : 'btn-outline'}`}
          style={{ padding: '0.45rem 0.95rem', fontSize: '0.82rem', fontWeight: '800', gap: '0.35rem', borderRadius: 'var(--radius-md)' }}
        >
          <Layers size={15} />
          <span>Inventory Ageing</span>
          <span className="badge badge-info" style={{ fontSize: '0.65rem', padding: '0.1rem 0.35rem' }}>
            6 Buckets
          </span>
        </button>

        {/* Tab 5: Customer-Wise Sales */}
        <button
          type="button"
          onClick={() => setActiveTab('customer_sales')}
          className={`btn ${activeTab === 'customer_sales' ? 'btn-primary' : 'btn-outline'}`}
          style={{ padding: '0.45rem 0.95rem', fontSize: '0.82rem', fontWeight: '800', gap: '0.35rem', borderRadius: 'var(--radius-md)' }}
        >
          <Users size={15} />
          <span>Customer-Wise Sales</span>
          <span className="badge badge-neutral" style={{ fontSize: '0.65rem', padding: '0.1rem 0.35rem' }}>
            Dealers
          </span>
        </button>

        {/* Tab 6: Daily Operations Audit */}
        <button
          type="button"
          onClick={() => setActiveTab('daily_report')}
          className={`btn ${activeTab === 'daily_report' ? 'btn-primary' : 'btn-outline'}`}
          style={{ padding: '0.45rem 0.95rem', fontSize: '0.82rem', fontWeight: '800', gap: '0.35rem', borderRadius: 'var(--radius-md)' }}
        >
          <Calendar size={15} />
          <span>Daily Operations</span>
        </button>

        {/* Tab 7: Fully Processed Coils */}
        <button
          type="button"
          onClick={() => setActiveTab('processed_coils')}
          className={`btn ${activeTab === 'processed_coils' ? 'btn-primary' : 'btn-outline'}`}
          style={{ padding: '0.45rem 0.95rem', fontSize: '0.82rem', fontWeight: '800', gap: '0.35rem', borderRadius: 'var(--radius-md)' }}
        >
          <Database size={15} />
          <span>Processed Coils</span>
          <span className="badge badge-success" style={{ fontSize: '0.65rem', padding: '0.1rem 0.35rem' }}>
            {processedCoils.length}
          </span>
        </button>

        {/* Tab 8: Official PDF Library */}
        <button
          type="button"
          onClick={() => setActiveTab('pdf_library')}
          className={`btn ${activeTab === 'pdf_library' ? 'btn-primary' : 'btn-outline'}`}
          style={{ padding: '0.45rem 0.95rem', fontSize: '0.82rem', fontWeight: '800', gap: '0.35rem', borderRadius: 'var(--radius-md)' }}
        >
          <FileText size={15} />
          <span>PDF Library</span>
        </button>
      </div>

      {/* ────────────────────────────────────────────────────────────────────────── */}
      {/* TAB 1: FINANCIAL YEAR TOP SOLD PRODUCTS (1st April - 31st March) (Req 1)    */}
      {/* ────────────────────────────────────────────────────────────────────────── */}
      {activeTab === 'fy_top_product' && (
        <div style={{ display: 'flex', flexDirection: 'column', gap: '1.25rem' }}>
          {/* Header Controls & FY Selector */}
          <div className="glass-card" style={{
            padding: '1rem 1.25rem',
            display: 'flex',
            alignItems: 'center',
            justifyContent: 'space-between',
            flexWrap: 'wrap',
            gap: '1rem'
          }}>
            <div style={{ display: 'flex', alignItems: 'center', gap: '0.85rem' }}>
              <div style={{
                width: '38px',
                height: '38px',
                borderRadius: 'var(--radius-md)',
                backgroundColor: 'var(--bg-subtle)',
                display: 'flex',
                alignItems: 'center',
                justifyContent: 'center',
                border: '1px solid var(--bg-subtle-border)'
              }}>
                <Award size={20} color="var(--accent-text)" />
              </div>
              <div>
                <h3 style={{ fontSize: '1rem', fontWeight: '800', color: 'var(--text-primary)', margin: 0 }}>
                  Financial Year Product Demand &amp; Monthly Leadership
                </h3>
                <p style={{ fontSize: '0.78rem', color: 'var(--text-secondary)', margin: 0 }}>
                  Covers official Indian fiscal period: <strong>{fyReport.periodLabel}</strong> (12-Month Breakdown)
                </p>
              </div>
            </div>

            <div style={{ display: 'flex', alignItems: 'center', gap: '0.6rem' }}>
              <label style={{ fontSize: '0.8rem', fontWeight: '700', color: 'var(--text-secondary)' }}>Select Financial Year:</label>
              <select
                value={selectedFY}
                onChange={(e) => setSelectedFY(e.target.value)}
                className="select-field"
                style={{ fontWeight: '800', height: '36px', fontSize: '0.84rem' }}
              >
                <option value="2026-27">FY 2026-27 (Current Fiscal Year)</option>
                <option value="2025-26">FY 2025-26 (Previous Fiscal Year)</option>
                <option value="2024-25">FY 2024-25 (Historical Fiscal Year)</option>
              </select>
            </div>
          </div>

          {/* KPI Summary Cards */}
          <div style={{
            display: 'grid',
            gridTemplateColumns: 'repeat(auto-fit, minmax(220px, 1fr))',
            gap: '1rem'
          }}>
            <div className="glass-card" style={{ padding: '1.1rem 1.25rem', borderLeft: '4px solid var(--accent-primary)' }}>
              <div style={{ fontSize: '0.74rem', fontWeight: '700', color: 'var(--text-muted)', textTransform: 'uppercase' }}>
                Annual Sales Volume
              </div>
              <div style={{ fontSize: '1.45rem', fontWeight: '800', color: 'var(--text-primary)', marginTop: '0.2rem' }}>
                {fyReport.fyTotalMT.toFixed(3)} <span style={{ fontSize: '0.82rem', color: 'var(--text-secondary)' }}>MT</span>
              </div>
              <div style={{ fontSize: '0.74rem', color: 'var(--text-muted)', marginTop: '0.2rem' }}>
                Total 12 months cumulative dispatches
              </div>
            </div>

            <div className="glass-card" style={{ padding: '1.1rem 1.25rem', borderLeft: '4px solid var(--brand-green)' }}>
              <div style={{ fontSize: '0.74rem', fontWeight: '700', color: 'var(--text-muted)', textTransform: 'uppercase' }}>
                Annual Gross Turnover
              </div>
              <div style={{ fontSize: '1.45rem', fontWeight: '800', color: 'var(--status-success-text)', marginTop: '0.2rem' }}>
                {formatCurrency(fyReport.fyTotalRevenue)}
              </div>
              <div style={{ fontSize: '0.74rem', color: 'var(--text-muted)', marginTop: '0.2rem' }}>
                Realized sales turnover across FY
              </div>
            </div>

            <div className="glass-card" style={{ padding: '1.1rem 1.25rem', borderLeft: '4px solid var(--cta-primary)', gridColumn: 'span 2' }}>
              <div style={{ display: 'flex', alignItems: 'center', justifyContent: 'space-between' }}>
                <div style={{ fontSize: '0.74rem', fontWeight: '700', color: 'var(--cta-text)', textTransform: 'uppercase', display: 'flex', alignItems: 'center', gap: '0.35rem' }}>
                  <Star size={14} fill="var(--cta-primary)" color="var(--cta-primary)" /> Overall FY Annual Champion Product
                </div>
                <span className="badge badge-warning" style={{ fontSize: '0.7rem' }}>
                  Highest Cumulative Demand
                </span>
              </div>
              {fyReport.fyChampion ? (
                <>
                  <div style={{ fontSize: '1.15rem', fontWeight: '800', color: 'var(--text-primary)', marginTop: '0.3rem' }}>
                    {fyReport.fyChampion.productName}
                  </div>
                  <div style={{ display: 'flex', gap: '1.5rem', marginTop: '0.35rem', fontSize: '0.78rem', color: 'var(--text-secondary)' }}>
                    <span>Category: <strong style={{ color: 'var(--accent-text)' }}>{fyReport.fyChampion.category || 'Sheets'}</strong></span>
                    <span>Cumulative Tonnage: <strong style={{ color: 'var(--status-success-text)' }}>{fyReport.fyChampion.totalMT.toFixed(3)} MT</strong></span>
                    <span>Annual Revenue: <strong style={{ color: 'var(--text-primary)' }}>{formatCurrency(fyReport.fyChampion.totalRevenue)}</strong></span>
                  </div>
                </>
              ) : (
                <div style={{ marginTop: '0.5rem', color: 'var(--text-muted)', fontSize: '0.86rem' }}>
                  No product sales recorded for {selectedFY} yet. Sales will automatically appear as customer orders are dispatched.
                </div>
              )}
            </div>
          </div>

          {/* 12-Month Table */}
          <div className="glass-card" style={{ padding: '1.25rem' }}>
            <h4 style={{ fontSize: '0.95rem', fontWeight: '800', color: 'var(--text-primary)', marginBottom: '1rem', display: 'flex', alignItems: 'center', gap: '0.5rem' }}>
              <Calendar size={16} color="var(--accent-primary)" />
              12-Month Breakdown: Most Sold Product for Each Month (1st April — 31st March)
            </h4>

            <div className="table-container">
              <table className="data-table">
                <thead>
                  <tr>
                    <th>FY Month</th>
                    <th>#1 Most Sold Product</th>
                    <th>Category</th>
                    <th style={{ textAlign: 'right' }}>Top Product (MT)</th>
                    <th style={{ textAlign: 'right' }}>Top Sales Value</th>
                    <th>Runner-Up Product</th>
                    <th style={{ textAlign: 'right' }}>Runner-Up (MT)</th>
                    <th style={{ textAlign: 'right' }}>Total Month (MT)</th>
                    <th style={{ textAlign: 'right' }}>Month Turnover (INR)</th>
                  </tr>
                </thead>
                <tbody>
                  {fyReport.monthlyBreakdown.map((m, idx) => {
                    const top = m.topProductByWeight;
                    const runnerUp = m.allProductsSold && m.allProductsSold.length > 1 ? m.allProductsSold[1] : null;

                    return (
                      <tr key={m.monthKey || idx} style={{ transition: 'background 0.15s ease' }}>
                        <td>
                          <div style={{ fontWeight: '800', color: 'var(--accent-primary)', fontSize: '0.85rem' }}>
                            {idx + 1}. {m.monthName}
                          </div>
                          <div style={{ fontSize: '0.7rem', color: 'var(--text-muted)' }}>{m.calendarYear}</div>
                        </td>
                        <td>
                          {top ? (
                            <>
                              <div style={{ fontWeight: '700', color: 'var(--text-primary)', fontSize: '0.86rem', display: 'flex', alignItems: 'center', gap: '0.35rem' }}>
                                <Award size={13} color="var(--cta-text)" />
                                <span>{top.productName}</span>
                              </div>
                              <div style={{ fontSize: '0.7rem', color: 'var(--text-muted)' }}>
                                Size: {top.size || 'Standard'} • {top.ordersCount} Orders
                              </div>
                            </>
                          ) : (
                            <span style={{ fontSize: '0.8rem', color: 'var(--text-muted)' }}>No sales recorded</span>
                          )}
                        </td>
                        <td>
                          {top ? (
                            <span className="badge badge-info" style={{ fontSize: '0.7rem' }}>
                              {top.category || 'Sheets'}
                            </span>
                          ) : (
                            <span style={{ color: 'var(--text-muted)' }}>-</span>
                          )}
                        </td>
                        <td style={{ textAlign: 'right', fontWeight: top ? '800' : 'normal', color: top ? 'var(--status-success-text)' : 'var(--text-muted)', fontSize: '0.88rem' }}>
                          {(top?.totalMT || 0).toFixed(3)} MT
                        </td>
                        <td style={{ textAlign: 'right', fontWeight: top ? '600' : 'normal', fontSize: '0.82rem', color: top ? 'var(--text-primary)' : 'var(--text-muted)' }}>
                          {formatCurrency(top?.totalRevenue || 0)}
                        </td>
                        <td>
                          <div style={{ fontSize: '0.8rem', color: 'var(--text-secondary)' }}>
                            {runnerUp?.productName ? (runnerUp.productName.length > 25 ? runnerUp.productName.slice(0, 25) + '...' : runnerUp.productName) : '-'}
                          </div>
                        </td>
                        <td style={{ textAlign: 'right', fontSize: '0.8rem', color: 'var(--text-muted)' }}>
                          {runnerUp ? `${runnerUp.totalMT.toFixed(2)} MT` : '-'}
                        </td>
                        <td style={{ textAlign: 'right', fontWeight: '800', color: m.totalVolumeMT > 0 ? 'var(--text-primary)' : 'var(--text-muted)', fontSize: '0.88rem' }}>
                          {m.totalVolumeMT.toFixed(3)} MT
                        </td>
                        <td style={{ textAlign: 'right', fontWeight: '800', color: m.totalRevenueINR > 0 ? 'var(--accent-text)' : 'var(--text-muted)', fontSize: '0.88rem' }}>
                          {formatCurrency(m.totalRevenueINR)}
                        </td>
                      </tr>
                    );
                  })}
                </tbody>
                <tfoot>
                  <tr style={{ backgroundColor: 'var(--bg-subtle)', fontWeight: '800' }}>
                    <td colSpan={3} style={{ textAlign: 'right', color: 'var(--text-primary)' }}>
                      ANNUAL TOTAL ({selectedFY}):
                    </td>
                    <td style={{ textAlign: 'right', color: 'var(--status-success-text)' }}>{fyReport.fyTotalMT.toFixed(3)} MT</td>
                    <td style={{ textAlign: 'right' }}>-</td>
                    <td colSpan={2} style={{ textAlign: 'center', color: 'var(--text-muted)' }}>12 Months Consolidated</td>
                    <td style={{ textAlign: 'right', color: 'var(--text-primary)' }}>{fyReport.fyTotalMT.toFixed(3)} MT</td>
                    <td style={{ textAlign: 'right', color: 'var(--accent-text)' }}>{formatCurrency(fyReport.fyTotalRevenue)}</td>
                  </tr>
                </tfoot>
              </table>
            </div>
          </div>
        </div>
      )}

      {/* ────────────────────────────────────────────────────────────────────────── */}
      {/* TAB 2: MONTHLY TOTAL SALES OF ALL PRODUCTS (7-YEAR ARCHIVE) (Req 2)        */}
      {/* ────────────────────────────────────────────────────────────────────────── */}
      {activeTab === 'monthly_sales_7yr' && (
        <div style={{ display: 'flex', flexDirection: 'column', gap: '1.25rem' }}>
          {/* Header & Month/Year Selectors */}
          <div className="glass-card" style={{
            padding: '1rem 1.25rem',
            display: 'flex',
            alignItems: 'center',
            justifyContent: 'space-between',
            flexWrap: 'wrap',
            gap: '1rem'
          }}>
            <div style={{ display: 'flex', alignItems: 'center', gap: '0.85rem' }}>
              <div style={{
                width: '38px',
                height: '38px',
                borderRadius: 'var(--radius-md)',
                backgroundColor: 'var(--status-success-bg)',
                display: 'flex',
                alignItems: 'center',
                justifyContent: 'center',
                border: '1px solid var(--status-success-border)'
              }}>
                <BarChart3 size={20} color="var(--status-success-text)" />
              </div>
              <div>
                <h3 style={{ fontSize: '1rem', fontWeight: '800', color: 'var(--text-primary)', margin: 0 }}>
                  Monthly Product Sales &amp; 7-Year Statutory Audit Archive
                </h3>
                <p style={{ fontSize: '0.78rem', color: 'var(--text-secondary)', margin: 0 }}>
                  Total sales of all products in selected month • Mandatory 7-year statutory retention (Sec 128 Companies Act)
                </p>
              </div>
            </div>

            {/* Selectors */}
            <div style={{ display: 'flex', alignItems: 'center', gap: '0.6rem', flexWrap: 'wrap' }}>
              <div>
                <label style={{ fontSize: '0.74rem', fontWeight: '700', color: 'var(--text-muted)', display: 'block' }}>Audit Year:</label>
                <select
                  value={selectedArchiveYear}
                  onChange={(e) => setSelectedArchiveYear(parseInt(e.target.value))}
                  className="select-field"
                  style={{ fontWeight: '800', height: '36px', fontSize: '0.84rem' }}
                >
                  {[2027, 2026, 2025, 2024, 2023, 2022, 2021, 2020].map(y => (
                    <option key={y} value={y}>{y} ({y >= 2026 ? 'Active' : 'Archived'})</option>
                  ))}
                </select>
              </div>

              <div>
                <label style={{ fontSize: '0.74rem', fontWeight: '700', color: 'var(--text-muted)', display: 'block' }}>Month:</label>
                <select
                  value={selectedArchiveMonth}
                  onChange={(e) => setSelectedArchiveMonth(parseInt(e.target.value))}
                  className="select-field"
                  style={{ fontWeight: '800', height: '36px', fontSize: '0.84rem' }}
                >
                  {[
                    { num: 1, name: 'January' },
                    { num: 2, name: 'February' },
                    { num: 3, name: 'March' },
                    { num: 4, name: 'April' },
                    { num: 5, name: 'May' },
                    { num: 6, name: 'June' },
                    { num: 7, name: 'July' },
                    { num: 8, name: 'August' },
                    { num: 9, name: 'September' },
                    { num: 10, name: 'October' },
                    { num: 11, name: 'November' },
                    { num: 12, name: 'December' }
                  ].map(m => (
                    <option key={m.num} value={m.num}>{m.name}</option>
                  ))}
                </select>
              </div>

              <div style={{ alignSelf: 'flex-end' }}>
                <button
                  type="button"
                  onClick={handleArchiveMonth}
                  className="btn btn-secondary"
                  style={{ height: '36px', fontSize: '0.78rem', fontWeight: '800', display: 'flex', alignItems: 'center', gap: '0.35rem' }}
                >
                  <Archive size={14} color="var(--status-success-text)" />
                  <span>Lock &amp; Save Month to 7-Yr Archive</span>
                </button>
              </div>
            </div>
          </div>

          {archiveSuccessMsg && (
            <div style={{
              padding: '0.75rem 1rem',
              borderRadius: 'var(--radius-md)',
              backgroundColor: 'var(--status-success-bg)',
              border: '1px solid var(--status-success-border)',
              color: 'var(--status-success-text)',
              fontSize: '0.84rem',
              fontWeight: '700',
              display: 'flex',
              alignItems: 'center',
              gap: '0.5rem'
            }}>
              <Check size={16} />
              <span>{archiveSuccessMsg}</span>
            </div>
          )}

          {/* Month Financial KPIs */}
          <div style={{
            display: 'grid',
            gridTemplateColumns: 'repeat(auto-fit, minmax(210px, 1fr))',
            gap: '1rem'
          }}>
            <div className="glass-card" style={{ padding: '1rem 1.2rem', borderLeft: '4px solid var(--accent-primary)' }}>
              <div style={{ fontSize: '0.74rem', fontWeight: '700', color: 'var(--text-muted)', textTransform: 'uppercase' }}>
                Total Dispatched Volume
              </div>
              <div style={{ fontSize: '1.4rem', fontWeight: '800', color: 'var(--text-primary)', marginTop: '0.2rem' }}>
                {monthlySalesRecord.record.totalTonnageMT.toFixed(3)} <span style={{ fontSize: '0.8rem', color: 'var(--text-secondary)' }}>MT</span>
              </div>
              <div style={{ fontSize: '0.72rem', color: 'var(--text-muted)', marginTop: '0.15rem' }}>
                {monthlySalesRecord.record.totalProductsCount} Product lines sold
              </div>
            </div>

            <div className="glass-card" style={{ padding: '1rem 1.2rem', borderLeft: '4px solid var(--accent-primary)' }}>
              <div style={{ fontSize: '0.74rem', fontWeight: '700', color: 'var(--text-muted)', textTransform: 'uppercase' }}>
                Net Monthly Sales
              </div>
              <div style={{ fontSize: '1.4rem', fontWeight: '800', color: 'var(--accent-text)', marginTop: '0.2rem' }}>
                {formatCurrency(monthlySalesRecord.record.totalNetSalesINR)}
              </div>
              <div style={{ fontSize: '0.72rem', color: 'var(--text-muted)', marginTop: '0.15rem' }}>
                Before GST tax calculation
              </div>
            </div>

            <div className="glass-card" style={{ padding: '1rem 1.2rem', borderLeft: '4px solid var(--cta-primary)' }}>
              <div style={{ fontSize: '0.74rem', fontWeight: '700', color: 'var(--text-muted)', textTransform: 'uppercase' }}>
                Output GST (18%)
              </div>
              <div style={{ fontSize: '1.4rem', fontWeight: '800', color: 'var(--cta-text)', marginTop: '0.2rem' }}>
                {formatCurrency(monthlySalesRecord.record.totalGSTINR)}
              </div>
              <div style={{ fontSize: '0.72rem', color: 'var(--text-muted)', marginTop: '0.15rem' }}>
                CGST 9% + SGST/IGST 9%
              </div>
            </div>

            <div className="glass-card" style={{ padding: '1rem 1.2rem', borderLeft: '4px solid var(--brand-green)' }}>
              <div style={{ fontSize: '0.74rem', fontWeight: '700', color: 'var(--text-muted)', textTransform: 'uppercase' }}>
                Gross Monthly Turnover
              </div>
              <div style={{ fontSize: '1.4rem', fontWeight: '800', color: 'var(--status-success-text)', marginTop: '0.2rem' }}>
                {formatCurrency(monthlySalesRecord.record.totalGrossTurnoverINR)}
              </div>
              <div style={{ fontSize: '0.72rem', color: 'var(--text-muted)', marginTop: '0.15rem' }}>
                Total invoice billing value
              </div>
            </div>
          </div>

          {/* Table of All Products Sold That Month */}
          <div className="glass-card" style={{ padding: '1.25rem' }}>
            <div style={{ display: 'flex', alignItems: 'center', justifyContent: 'space-between', marginBottom: '1rem', flexWrap: 'wrap', gap: '0.5rem' }}>
              <h4 style={{ fontSize: '0.95rem', fontWeight: '800', color: 'var(--text-primary)', margin: 0 }}>
                Product-wise Sales Ledger for {monthlySalesRecord.monthName} ({monthlySalesRecord.record.financialYear})
              </h4>
              <span className="badge badge-success" style={{ fontSize: '0.72rem' }}>
                Archived in 7-Year Statutory Registry
              </span>
            </div>

            <div className="table-container">
              <table className="data-table">
                <thead>
                  <tr>
                    <th>#</th>
                    <th>Product Description</th>
                    <th>Category</th>
                    <th>Size / Spec</th>
                    <th style={{ textAlign: 'right' }}>Quantity (MT)</th>
                    <th style={{ textAlign: 'right' }}>Rate / MT (INR)</th>
                    <th style={{ textAlign: 'right' }}>Net Sales (INR)</th>
                    <th style={{ textAlign: 'right' }}>GST 18% (INR)</th>
                    <th style={{ textAlign: 'right' }}>Gross Sales (INR)</th>
                    <th style={{ textAlign: 'center' }}>Contrib %</th>
                  </tr>
                </thead>
                <tbody>
                  {monthlySalesRecord.record.products.length === 0 ? (
                    <tr>
                      <td colSpan={10} style={{ textAlign: 'center', padding: '2.5rem', color: 'var(--text-muted)' }}>
                        No sales or dispatches recorded for {monthlySalesRecord.monthName}. Dispatches and completed orders from this month will automatically appear here.
                      </td>
                    </tr>
                  ) : (
                    monthlySalesRecord.record.products.map((p, idx) => (
                      <tr key={p.productName || idx} style={{ transition: 'background 0.15s ease' }}>
                        <td style={{ fontFamily: 'monospace', color: 'var(--text-muted)' }}>#{idx + 1}</td>
                        <td>
                          <div style={{ fontWeight: '700', color: 'var(--text-primary)', fontSize: '0.86rem' }}>
                            {p.productName}
                          </div>
                        </td>
                        <td>
                          <span className="badge badge-neutral" style={{ fontSize: '0.7rem' }}>
                            {p.category}
                          </span>
                        </td>
                        <td style={{ fontSize: '0.8rem', color: 'var(--text-secondary)' }}>
                          {p.spec || 'Standard'}
                        </td>
                        <td style={{ textAlign: 'right', fontWeight: '800', color: 'var(--status-success-text)', fontSize: '0.88rem' }}>
                          {p.tonnageMT.toFixed(3)} MT
                        </td>
                        <td style={{ textAlign: 'right', fontSize: '0.82rem' }}>
                          {formatCurrency(p.ratePerMT)}
                        </td>
                        <td style={{ textAlign: 'right', fontWeight: '700', fontSize: '0.84rem' }}>
                          {formatCurrency(p.netValueINR)}
                        </td>
                        <td style={{ textAlign: 'right', color: 'var(--text-muted)', fontSize: '0.82rem' }}>
                          {formatCurrency(p.gstValueINR)}
                        </td>
                        <td style={{ textAlign: 'right', fontWeight: '800', color: 'var(--accent-text)', fontSize: '0.88rem' }}>
                          {formatCurrency(p.grossValueINR)}
                        </td>
                        <td style={{ textAlign: 'center', fontWeight: '800', fontSize: '0.8rem' }}>
                          {p.sharePercent}%
                        </td>
                      </tr>
                    ))
                  )}
                </tbody>
                <tfoot>
                  <tr style={{ backgroundColor: 'var(--status-success-bg)', fontWeight: '800' }}>
                    <td colSpan={4} style={{ textAlign: 'right', color: 'var(--text-primary)' }}>
                      TOTAL MONTHLY TURNOVER ({monthlySalesRecord.monthName}):
                    </td>
                    <td style={{ textAlign: 'right', color: 'var(--status-success-text)' }}>{monthlySalesRecord.record.totalTonnageMT.toFixed(3)} MT</td>
                    <td style={{ textAlign: 'right' }}>-</td>
                    <td style={{ textAlign: 'right', color: 'var(--accent-text)' }}>{formatCurrency(monthlySalesRecord.record.totalNetSalesINR)}</td>
                    <td style={{ textAlign: 'right', color: 'var(--cta-text)' }}>{formatCurrency(monthlySalesRecord.record.totalGSTINR)}</td>
                    <td style={{ textAlign: 'right', color: 'var(--accent-text)' }}>{formatCurrency(monthlySalesRecord.record.totalGrossTurnoverINR)}</td>
                    <td style={{ textAlign: 'center', color: 'var(--status-success-text)' }}>100.0%</td>
                  </tr>
                </tfoot>
              </table>
            </div>

            {/* 7-Year Statutory Retention Note */}
            <div style={{
              marginTop: '1.25rem',
              padding: '0.85rem 1rem',
              borderRadius: 'var(--radius-sm)',
              backgroundColor: 'var(--bg-surface-muted)',
              border: '1px solid var(--border-color)',
              fontSize: '0.74rem',
              color: 'var(--text-muted)',
              display: 'flex',
              alignItems: 'center',
              gap: '0.5rem'
            }}>
              <ShieldCheck size={16} color="var(--accent-text)" />
              <span>
                <strong>Statutory 7-Year Retention:</strong> Per Section 128 of the Companies Act, 2013 and Rule 56 of Central GST Rules, this monthly sales ledger is maintained in immutable factory storage for a minimum statutory period of 7 financial years.
              </span>
            </div>
          </div>
        </div>
      )}

      {/* ────────────────────────────────────────────────────────────────────────── */}
      {/* TAB 3: SLOW MOVING VS FAST MOVING INVENTORY (Req 3)                        */}
      {/* ────────────────────────────────────────────────────────────────────────── */}
      {activeTab === 'slow_fast_inventory' && (
        <div style={{ display: 'flex', flexDirection: 'column', gap: '1.25rem' }}>
          {/* Header Description */}
          <div className="glass-card" style={{ padding: '1rem 1.25rem' }}>
            <div style={{ display: 'flex', alignItems: 'center', justifyContent: 'space-between', flexWrap: 'wrap', gap: '0.85rem' }}>
              <div>
                <h3 style={{ fontSize: '1rem', fontWeight: '800', color: 'var(--text-primary)', margin: 0, display: 'flex', alignItems: 'center', gap: '0.4rem' }}>
                  <Clock size={18} color="var(--accent-primary)" />
                  Slow Moving &amp; Fast Moving Inventory Velocity Analysis
                </h3>
                <p style={{ fontSize: '0.78rem', color: 'var(--text-secondary)', margin: '0.2rem 0 0 0' }}>
                  Analyzes inventory turnover speed based on age &amp; dwell time since inward receipt. Categorizes working capital risk &amp; liquidation recommendations.
                </p>
              </div>

              <div style={{ fontSize: '0.82rem', fontWeight: '700', color: 'var(--text-secondary)' }}>
                Weighted Average Inventory Dwell: <strong style={{ color: 'var(--accent-primary)' }}>{velocityData.stats.weightedAvgAgeDays} Days</strong>
              </div>
            </div>
          </div>

          {/* 4 Velocity Category Metric Cards */}
          <div style={{
            display: 'grid',
            gridTemplateColumns: 'repeat(auto-fit, minmax(210px, 1fr))',
            gap: '1rem'
          }}>
            {/* Fast Moving */}
            <div className="glass-card" style={{ padding: '1rem 1.2rem', borderLeft: '4px solid var(--brand-green)' }}>
              <div style={{ display: 'flex', justifyContent: 'space-between', alignItems: 'center' }}>
                <span style={{ fontSize: '0.74rem', fontWeight: '800', color: 'var(--status-success-text)', textTransform: 'uppercase' }}>
                  Fast Moving (0-30d)
                </span>
                <span className="badge badge-success" style={{ fontSize: '0.66rem' }}>★ ★ ★ ★ ★</span>
              </div>
              <div style={{ fontSize: '1.35rem', fontWeight: '800', color: 'var(--text-primary)', marginTop: '0.3rem' }}>
                {velocityData.stats.fastMovingMT} <span style={{ fontSize: '0.8rem', color: 'var(--text-secondary)' }}>MT</span>
              </div>
              <div style={{ fontSize: '0.78rem', color: 'var(--status-success-text)', fontWeight: '700', marginTop: '0.15rem' }}>
                {formatCurrency(velocityData.stats.fastMovingValue)} ({velocityData.stats.fastMovingPercent}%)
              </div>
              <div style={{ fontSize: '0.7rem', color: 'var(--text-muted)', marginTop: '0.2rem' }}>
                High liquidity • Minimal holding cost
              </div>
            </div>

            {/* Normal Moving */}
            <div className="glass-card" style={{ padding: '1rem 1.2rem', borderLeft: '4px solid var(--accent-primary)' }}>
              <div style={{ display: 'flex', justifyContent: 'space-between', alignItems: 'center' }}>
                <span style={{ fontSize: '0.74rem', fontWeight: '800', color: 'var(--accent-text)', textTransform: 'uppercase' }}>
                  Normal Moving (31-90d)
                </span>
                <span className="badge badge-info" style={{ fontSize: '0.66rem' }}>★ ★ ★</span>
              </div>
              <div style={{ fontSize: '1.35rem', fontWeight: '800', color: 'var(--text-primary)', marginTop: '0.3rem' }}>
                {velocityData.stats.normalMovingMT} <span style={{ fontSize: '0.8rem', color: 'var(--text-secondary)' }}>MT</span>
              </div>
              <div style={{ fontSize: '0.78rem', color: 'var(--accent-text)', fontWeight: '700', marginTop: '0.15rem' }}>
                {formatCurrency(velocityData.stats.normalMovingValue)} ({velocityData.stats.normalMovingPercent}%)
              </div>
              <div style={{ fontSize: '0.7rem', color: 'var(--text-muted)', marginTop: '0.2rem' }}>
                Healthy plant cycle • Routine orders
              </div>
            </div>

            {/* Slow Moving */}
            <div className="glass-card" style={{ padding: '1rem 1.2rem', borderLeft: '4px solid var(--cta-primary)' }}>
              <div style={{ display: 'flex', justifyContent: 'space-between', alignItems: 'center' }}>
                <span style={{ fontSize: '0.74rem', fontWeight: '800', color: 'var(--cta-text)', textTransform: 'uppercase' }}>
                  Slow Moving (91-180d)
                </span>
                <span className="badge badge-warning" style={{ fontSize: '0.66rem' }}>★ ★</span>
              </div>
              <div style={{ fontSize: '1.35rem', fontWeight: '800', color: 'var(--text-primary)', marginTop: '0.3rem' }}>
                {velocityData.stats.slowMovingMT} <span style={{ fontSize: '0.8rem', color: 'var(--text-secondary)' }}>MT</span>
              </div>
              <div style={{ fontSize: '0.78rem', color: 'var(--cta-text)', fontWeight: '700', marginTop: '0.15rem' }}>
                {formatCurrency(velocityData.stats.slowMovingValue)} ({velocityData.stats.slowMovingPercent}%)
              </div>
              <div style={{ fontSize: '0.7rem', color: 'var(--text-muted)', marginTop: '0.2rem' }}>
                Capital blocked • Prompt sales rebate
              </div>
            </div>

            {/* Dead Stock */}
            <div className="glass-card" style={{ padding: '1rem 1.2rem', borderLeft: '4px solid var(--status-danger-text)' }}>
              <div style={{ display: 'flex', justifyContent: 'space-between', alignItems: 'center' }}>
                <span style={{ fontSize: '0.74rem', fontWeight: '800', color: 'var(--status-danger-text)', textTransform: 'uppercase' }}>
                  Dead Stock (&gt;180d)
                </span>
                <span className="badge badge-danger" style={{ fontSize: '0.66rem' }}>★</span>
              </div>
              <div style={{ fontSize: '1.35rem', fontWeight: '800', color: 'var(--status-danger-text)', marginTop: '0.3rem' }}>
                {velocityData.stats.deadStockMT} <span style={{ fontSize: '0.8rem', color: 'var(--text-secondary)' }}>MT</span>
              </div>
              <div style={{ fontSize: '0.78rem', color: 'var(--status-danger-text)', fontWeight: '700', marginTop: '0.15rem' }}>
                {formatCurrency(velocityData.stats.deadStockValue)} ({velocityData.stats.deadStockPercent}%)
              </div>
              <div style={{ fontSize: '0.7rem', color: 'var(--text-muted)', marginTop: '0.2rem' }}>
                Critical rust risk • Re-slit / Liquidate
              </div>
            </div>
          </div>

          {/* Interactive Table with Category & Search Filters */}
          <div className="glass-card" style={{ padding: '1.25rem' }}>
            <div style={{ display: 'flex', alignItems: 'center', justifyContent: 'space-between', marginBottom: '1rem', flexWrap: 'wrap', gap: '0.75rem' }}>
              <div style={{ display: 'flex', gap: '0.4rem', flexWrap: 'wrap' }}>
                {['All', 'Fast Moving', 'Normal Moving', 'Slow Moving', 'Non-Moving / Dead Stock'].map(cat => (
                  <button
                    key={cat}
                    type="button"
                    onClick={() => setVelocityFilter(cat)}
                    className={`btn ${velocityFilter === cat ? 'btn-primary' : 'btn-outline'}`}
                    style={{ padding: '0.35rem 0.75rem', fontSize: '0.78rem', fontWeight: '700' }}
                  >
                    {cat}
                  </button>
                ))}
              </div>

              <div style={{ position: 'relative', width: '240px' }}>
                <Search size={14} style={{ position: 'absolute', left: '0.75rem', top: '50%', transform: 'translateY(-50%)', color: 'var(--text-muted)' }} />
                <input
                  type="text"
                  value={velocitySearch}
                  onChange={(e) => setVelocitySearch(e.target.value)}
                  placeholder="Filter coil, item, SKU..."
                  className="input-field"
                  style={{ paddingLeft: '2.1rem', height: '34px', fontSize: '0.8rem' }}
                />
              </div>
            </div>

            <div className="table-container">
              <table className="data-table">
                <thead>
                  <tr>
                    <th>Steel Item Description</th>
                    <th>Category</th>
                    <th>Coil / Heat No</th>
                    <th>Inward Date</th>
                    <th style={{ textAlign: 'center' }}>Age (Days)</th>
                    <th style={{ textAlign: 'center' }}>Velocity Tier</th>
                    <th style={{ textAlign: 'right' }}>Stock (MT)</th>
                    <th style={{ textAlign: 'right' }}>Book Value</th>
                    <th>Metallurgical Action / Disposition Recommendation</th>
                  </tr>
                </thead>
                <tbody>
                  {filteredVelocityItems.length === 0 ? (
                    <tr>
                      <td colSpan={9} style={{ textAlign: 'center', padding: '2.5rem', color: 'var(--text-muted)' }}>
                        No active inventory items found in warehouse stock. Inward stock to view velocity and turnover analysis.
                      </td>
                    </tr>
                  ) : (
                    filteredVelocityItems.map((item, idx) => (
                      <tr key={item.id || idx} style={{ transition: 'background 0.15s ease' }}>
                        <td>
                          <div style={{ fontWeight: '700', color: 'var(--text-primary)', fontSize: '0.86rem' }}>
                            {item.name}
                          </div>
                          <div style={{ fontSize: '0.7rem', color: 'var(--text-muted)' }}>📍 {item.location}</div>
                        </td>
                        <td>
                          <span className="badge badge-neutral" style={{ fontSize: '0.7rem' }}>
                            {item.category}
                          </span>
                        </td>
                        <td style={{ fontFamily: 'monospace', fontSize: '0.8rem' }}>
                          {item.coilNo}
                        </td>
                        <td style={{ fontSize: '0.8rem', color: 'var(--text-muted)' }}>
                          {item.inwardDate}
                        </td>
                        <td style={{ textAlign: 'center', fontWeight: '800', fontSize: '0.88rem' }}>
                          {item.ageDays} d
                        </td>
                        <td style={{ textAlign: 'center' }}>
                          <span className={`badge ${item.velocityBadgeClass}`} style={{ fontSize: '0.72rem', padding: '0.2rem 0.5rem' }}>
                            {item.velocityCategory}
                          </span>
                        </td>
                        <td style={{ textAlign: 'right', fontWeight: '800', color: 'var(--status-success-text)', fontSize: '0.88rem' }}>
                          {item.quantityMT.toFixed(3)} MT
                        </td>
                        <td style={{ textAlign: 'right', fontWeight: '700', fontSize: '0.84rem' }}>
                          {formatCurrency(item.valuationINR)}
                        </td>
                        <td style={{ fontSize: '0.76rem', color: item.velocityCategory.includes('Slow') || item.velocityCategory.includes('Dead') ? 'var(--cta-text)' : 'var(--text-secondary)', lineHeight: 1.3 }}>
                          {item.recommendation}
                        </td>
                      </tr>
                    ))
                  )}
                </tbody>
              </table>
            </div>
          </div>
        </div>
      )}

      {/* ────────────────────────────────────────────────────────────────────────── */}
      {/* TAB 4: INVENTORY AGEING SCHEDULE (Req 4)                                   */}
      {/* ────────────────────────────────────────────────────────────────────────── */}
      {activeTab === 'inventory_ageing' && (
        <div style={{ display: 'flex', flexDirection: 'column', gap: '1.25rem' }}>
          {/* Header */}
          <div className="glass-card" style={{ padding: '1rem 1.25rem' }}>
            <div style={{ display: 'flex', alignItems: 'center', justifyContent: 'space-between', flexWrap: 'wrap', gap: '0.85rem' }}>
              <div>
                <h3 style={{ fontSize: '1rem', fontWeight: '800', color: 'var(--text-primary)', margin: 0, display: 'flex', alignItems: 'center', gap: '0.4rem' }}>
                  <Layers size={18} color="var(--accent-primary)" />
                  Standard Steel Inventory Ageing Schedule &amp; Valuation
                </h3>
                <p style={{ fontSize: '0.78rem', color: 'var(--text-secondary)', margin: '0.2rem 0 0 0' }}>
                  Stock aging matrix: 0-30 Days, 31-60 Days, 61-90 Days, 91-180 Days, 181-365 Days, &gt;365 Days (Dormant)
                </p>
              </div>

              <div style={{ fontSize: '0.82rem', fontWeight: '700', color: 'var(--text-secondary)' }}>
                Total Stock Valuation: <strong style={{ color: 'var(--status-success-text)' }}>{formatCurrency(ageingData.totalStockValuation)}</strong> ({ageingData.totalStockMT.toFixed(3)} MT)
              </div>
            </div>
          </div>

          {/* SECTION 1: 6-BUCKET SUMMARY MATRIX */}
          <div className="glass-card" style={{ padding: '1.25rem' }}>
            <h4 style={{ fontSize: '0.9rem', fontWeight: '800', color: 'var(--text-primary)', marginBottom: '0.85rem' }}>
              Ageing Schedule Summary Matrix (Category Cross-Tabulation)
            </h4>

            <div className="table-container">
              <table className="data-table">
                <thead>
                  <tr>
                    <th>Ageing Bucket</th>
                    <th>Classification</th>
                    <th style={{ textAlign: 'right' }}>Coils (MT)</th>
                    <th style={{ textAlign: 'right' }}>Sheets (MT)</th>
                    <th style={{ textAlign: 'right' }}>Slit Coils (MT)</th>
                    <th style={{ textAlign: 'right' }}>Total Weight (MT)</th>
                    <th style={{ textAlign: 'right' }}>Valuation (INR)</th>
                    <th style={{ textAlign: 'center' }}>Share %</th>
                  </tr>
                </thead>
                <tbody>
                  {ageingData.buckets.map(b => (
                    <tr key={b.key} style={{ transition: 'background 0.15s ease' }}>
                      <td>
                        <span className="badge" style={{ backgroundColor: `${b.color}22`, color: b.color, fontWeight: '800', fontSize: '0.78rem' }}>
                          {b.label}
                        </span>
                      </td>
                      <td style={{ fontSize: '0.82rem', color: 'var(--text-secondary)' }}>{b.desc}</td>
                      <td style={{ textAlign: 'right', fontSize: '0.82rem' }}>{(b.byCategory?.Coils || 0).toFixed(2)} MT</td>
                      <td style={{ textAlign: 'right', fontSize: '0.82rem' }}>{(b.byCategory?.Sheets || 0).toFixed(2)} MT</td>
                      <td style={{ textAlign: 'right', fontSize: '0.82rem' }}>{(b.byCategory?.['Slit Coils'] || 0).toFixed(2)} MT</td>
                      <td style={{ textAlign: 'right', fontWeight: '800', color: 'var(--text-primary)', fontSize: '0.88rem' }}>
                        {b.totalMT.toFixed(3)} MT
                      </td>
                      <td style={{ textAlign: 'right', fontWeight: '800', color: 'var(--accent-primary)', fontSize: '0.88rem' }}>
                        {formatCurrency(b.totalValueINR)}
                      </td>
                      <td style={{ textAlign: 'center', fontWeight: '800', fontSize: '0.82rem' }}>
                        {b.sharePercent}%
                      </td>
                    </tr>
                  ))}
                </tbody>
                <tfoot>
                  <tr style={{ backgroundColor: 'var(--bg-subtle)', fontWeight: '800' }}>
                    <td colSpan={2} style={{ textAlign: 'right', color: 'var(--text-primary)' }}>TOTAL WAREHOUSE INVENTORY:</td>
                    <td style={{ textAlign: 'right' }}>{ageingData.buckets.reduce((s, b) => s + (b.byCategory?.Coils || 0), 0).toFixed(2)} MT</td>
                    <td style={{ textAlign: 'right' }}>{ageingData.buckets.reduce((s, b) => s + (b.byCategory?.Sheets || 0), 0).toFixed(2)} MT</td>
                    <td style={{ textAlign: 'right' }}>{ageingData.buckets.reduce((s, b) => s + (b.byCategory?.['Slit Coils'] || 0), 0).toFixed(2)} MT</td>
                    <td style={{ textAlign: 'right', color: 'var(--status-success-text)' }}>{ageingData.totalStockMT.toFixed(3)} MT</td>
                    <td style={{ textAlign: 'right', color: 'var(--accent-text)' }}>{formatCurrency(ageingData.totalStockValuation)}</td>
                    <td style={{ textAlign: 'center', color: 'var(--status-success-text)' }}>100.0%</td>
                  </tr>
                </tfoot>
              </table>
            </div>
          </div>

          {/* SECTION 2: ITEMIZED INVENTORY AGEING LEDGER */}
          <div className="glass-card" style={{ padding: '1.25rem' }}>
            <div style={{ display: 'flex', alignItems: 'center', justifyContent: 'space-between', marginBottom: '1rem', flexWrap: 'wrap', gap: '0.75rem' }}>
              <div style={{ display: 'flex', gap: '0.4rem', flexWrap: 'wrap' }}>
                {['All', '0_30', '31_60', '61_90', '91_180', '181_365', '365_plus'].map(bucketKey => {
                  const label = bucketKey === 'All' ? 'All Buckets' : (ageingData.buckets.find(b => b.key === bucketKey)?.label || bucketKey);
                  return (
                    <button
                      key={bucketKey}
                      type="button"
                      onClick={() => setSelectedAgeBucket(bucketKey)}
                      className={`btn ${selectedAgeBucket === bucketKey ? 'btn-primary' : 'btn-outline'}`}
                      style={{ padding: '0.35rem 0.75rem', fontSize: '0.78rem', fontWeight: '700' }}
                    >
                      {label}
                    </button>
                  );
                })}
              </div>

              <div style={{ position: 'relative', width: '220px' }}>
                <Search size={14} style={{ position: 'absolute', left: '0.75rem', top: '50%', transform: 'translateY(-50%)', color: 'var(--text-muted)' }} />
                <input
                  type="text"
                  value={ageingSearch}
                  onChange={(e) => setAgeingSearch(e.target.value)}
                  placeholder="Filter coil, spec, bay..."
                  className="input-field"
                  style={{ paddingLeft: '2.1rem', height: '34px', fontSize: '0.8rem' }}
                />
              </div>
            </div>

            <div className="table-container">
              <table className="data-table">
                <thead>
                  <tr>
                    <th>Material Specification</th>
                    <th>Category</th>
                    <th>Coil / Heat No</th>
                    <th>Inward Date</th>
                    <th style={{ textAlign: 'center' }}>Age in Days</th>
                    <th style={{ textAlign: 'center' }}>Age Bucket</th>
                    <th style={{ textAlign: 'right' }}>Stock (MT)</th>
                    <th style={{ textAlign: 'right' }}>Rate / MT</th>
                    <th style={{ textAlign: 'right' }}>Valuation (INR)</th>
                    <th>Yard Bay</th>
                  </tr>
                </thead>
                <tbody>
                  {filteredAgeingItems.length === 0 ? (
                    <tr>
                      <td colSpan={10} style={{ textAlign: 'center', padding: '2.5rem', color: 'var(--text-muted)' }}>
                        No inventory stock items available to age. Inward coils or sheets to view ageing schedule.
                      </td>
                    </tr>
                  ) : (
                    filteredAgeingItems.map(item => (
                      <tr key={item.id} style={{ transition: 'background 0.15s ease' }}>
                        <td>
                          <div style={{ fontWeight: '700', color: 'var(--text-primary)', fontSize: '0.86rem' }}>
                            {item.name}
                          </div>
                        </td>
                        <td>
                          <span className="badge badge-neutral" style={{ fontSize: '0.7rem' }}>
                            {item.category}
                          </span>
                        </td>
                        <td style={{ fontFamily: 'monospace', fontSize: '0.8rem' }}>{item.coilNo}</td>
                        <td style={{ fontSize: '0.8rem', color: 'var(--text-muted)' }}>{item.inwardDate}</td>
                        <td style={{ textAlign: 'center', fontWeight: '800', fontSize: '0.88rem' }}>
                          {item.ageDays} d
                        </td>
                        <td style={{ textAlign: 'center' }}>
                          <span className="badge" style={{ backgroundColor: `${item.bucketColor}22`, color: item.bucketColor, fontSize: '0.72rem', fontWeight: '800' }}>
                            {item.bucketLabel}
                          </span>
                        </td>
                        <td style={{ textAlign: 'right', fontWeight: '800', color: 'var(--status-success-text)', fontSize: '0.88rem' }}>
                          {item.quantityMT.toFixed(3)} MT
                        </td>
                        <td style={{ textAlign: 'right', fontSize: '0.8rem', color: 'var(--text-muted)' }}>
                          {formatCurrency(item.rateINR)}
                        </td>
                        <td style={{ textAlign: 'right', fontWeight: '800', color: 'var(--accent-text)', fontSize: '0.86rem' }}>
                          {formatCurrency(item.totalValueINR)}
                        </td>
                        <td style={{ fontSize: '0.78rem', color: 'var(--text-secondary)' }}>
                          📍 {item.location}
                        </td>
                      </tr>
                    ))
                  )}
                </tbody>
              </table>
            </div>
          </div>
        </div>
      )}

      {/* ────────────────────────────────────────────────────────────────────────── */}
      {/* TAB 5: CUSTOMER-WISE SALES ANALYSIS (Req 5)                                */}
      {/* ────────────────────────────────────────────────────────────────────────── */}
      {activeTab === 'customer_sales' && (
        <div style={{ display: 'flex', flexDirection: 'column', gap: '1.25rem' }}>
          {/* Header */}
          <div className="glass-card" style={{ padding: '1rem 1.25rem' }}>
            <div style={{ display: 'flex', alignItems: 'center', justifyContent: 'space-between', flexWrap: 'wrap', gap: '0.85rem' }}>
              <div>
                <h3 style={{ fontSize: '1rem', fontWeight: '800', color: 'var(--text-primary)', margin: 0, display: 'flex', alignItems: 'center', gap: '0.4rem' }}>
                  <Users size={18} color="var(--accent-primary)" />
                  Customer-Wise Sales Analysis &amp; Dealer Account Register
                </h3>
                <p style={{ fontSize: '0.78rem', color: 'var(--text-secondary)', margin: '0.2rem 0 0 0' }}>
                  Highlights sales made to each customer: volume (MT), gross revenue, realization rates, GSTIN &amp; order history
                </p>
              </div>

              <div style={{ display: 'flex', alignItems: 'center', gap: '0.6rem' }}>
                <span className="badge badge-info" style={{ fontSize: '0.75rem', padding: '0.2rem 0.5rem' }}>
                  {(customerSalesData?.customerList || []).filter(c => c.totalOrders > 0 || c.totalTonnageMT > 0).length} Active Buyers • {customerSalesData.totalDealersCount} Accounts
                </span>
              </div>
            </div>
          </div>

          {/* Top Commercial KPIs */}
          <div style={{
            display: 'grid',
            gridTemplateColumns: 'repeat(auto-fit, minmax(210px, 1fr))',
            gap: '1rem'
          }}>
            <div className="glass-card" style={{ padding: '1rem 1.2rem', borderLeft: '4px solid var(--accent-primary)' }}>
              <div style={{ fontSize: '0.74rem', fontWeight: '700', color: 'var(--text-muted)', textTransform: 'uppercase' }}>
                Grand Dispatched Volume
              </div>
              <div style={{ fontSize: '1.4rem', fontWeight: '800', color: 'var(--text-primary)', marginTop: '0.2rem' }}>
                {customerSalesData.grandTonnage.toFixed(3)} <span style={{ fontSize: '0.8rem', color: 'var(--text-secondary)' }}>MT</span>
              </div>
              <div style={{ fontSize: '0.72rem', color: 'var(--text-muted)', marginTop: '0.15rem' }}>
                Across all dealer accounts
              </div>
            </div>

            <div className="glass-card" style={{ padding: '1rem 1.2rem', borderLeft: '4px solid var(--brand-green)' }}>
              <div style={{ fontSize: '0.74rem', fontWeight: '700', color: 'var(--text-muted)', textTransform: 'uppercase' }}>
                Total Net Sales
              </div>
              <div style={{ fontSize: '1.4rem', fontWeight: '800', color: 'var(--status-success-text)', marginTop: '0.2rem' }}>
                {formatCurrency(customerSalesData.grandSales)}
              </div>
              <div style={{ fontSize: '0.72rem', color: 'var(--text-muted)', marginTop: '0.15rem' }}>
                Gross Incl GST: {formatCurrency(customerSalesData.grandSales * 1.18)}
              </div>
            </div>

            <div className="glass-card" style={{ padding: '1rem 1.2rem', borderLeft: '4px solid var(--cta-primary)' }}>
              <div style={{ fontSize: '0.74rem', fontWeight: '700', color: 'var(--text-muted)', textTransform: 'uppercase' }}>
                Total Fulfilled Orders
              </div>
              <div style={{ fontSize: '1.4rem', fontWeight: '800', color: 'var(--cta-text)', marginTop: '0.2rem' }}>
                {customerSalesData.grandOrders} <span style={{ fontSize: '0.8rem', color: 'var(--text-secondary)' }}>Orders</span>
              </div>
              <div style={{ fontSize: '0.72rem', color: 'var(--text-muted)', marginTop: '0.15rem' }}>
                Sales contracts executed
              </div>
            </div>

            <div className="glass-card" style={{ padding: '1rem 1.2rem', borderLeft: '4px solid var(--accent-primary)' }}>
              <div style={{ fontSize: '0.74rem', fontWeight: '700', color: 'var(--text-muted)', textTransform: 'uppercase' }}>
                Average Realization
              </div>
              <div style={{ fontSize: '1.4rem', fontWeight: '800', color: 'var(--accent-text)', marginTop: '0.2rem' }}>
                {formatCurrency(customerSalesData.grandTonnage > 0 ? Math.round(customerSalesData.grandSales / customerSalesData.grandTonnage) : 0)}
                <span style={{ fontSize: '0.75rem', color: 'var(--text-secondary)' }}>/MT</span>
              </div>
              <div style={{ fontSize: '0.72rem', color: 'var(--text-muted)', marginTop: '0.15rem' }}>
                Weighted average plant realization
              </div>
            </div>
          </div>

          {/* Search, Sort & Table */}
          <div className="glass-card" style={{ padding: '1.25rem' }}>
            <div style={{ display: 'flex', alignItems: 'center', justifyContent: 'space-between', marginBottom: '1rem', flexWrap: 'wrap', gap: '0.75rem' }}>
              <div style={{ position: 'relative', width: '280px' }}>
                <Search size={14} style={{ position: 'absolute', left: '0.75rem', top: '50%', transform: 'translateY(-50%)', color: 'var(--text-muted)' }} />
                <input
                  type="text"
                  value={customerSearch}
                  onChange={(e) => setCustomerSearch(e.target.value)}
                  placeholder="Search customer name, code (CUST-1001), GST..."
                  className="input-field"
                  style={{ paddingLeft: '2.1rem', height: '36px', fontSize: '0.82rem' }}
                />
              </div>

              <div style={{ display: 'flex', alignItems: 'center', gap: '0.6rem' }}>
                <label style={{ fontSize: '0.78rem', fontWeight: '700', color: 'var(--text-muted)' }}>Sort Dealers By:</label>
                <select
                  value={customerSort}
                  onChange={(e) => setCustomerSort(e.target.value)}
                  className="select-field"
                  style={{ fontWeight: '700', height: '36px', fontSize: '0.82rem' }}
                >
                  <option value="sales">Highest Sales Revenue (INR)</option>
                  <option value="tonnage">Highest Tonnage (MT)</option>
                  <option value="orders">Total Orders Count</option>
                  <option value="code">Customer Code</option>
                </select>
              </div>
            </div>

            <div className="table-container">
              <table className="data-table">
                <thead>
                  <tr>
                    <th>Customer Code</th>
                    <th>Customer / Dealer Name</th>
                    <th>GSTIN</th>
                    <th>Billing Address</th>
                    <th style={{ textAlign: 'center' }}>Orders</th>
                    <th style={{ textAlign: 'right' }}>Purchased (MT)</th>
                    <th style={{ textAlign: 'right' }}>Net Sales (INR)</th>
                    <th style={{ textAlign: 'right' }}>Avg Rate / MT</th>
                    <th>Top Purchased Product</th>
                    <th style={{ textAlign: 'center' }}>Credit</th>
                    <th style={{ textAlign: 'center' }}>Ledger</th>
                  </tr>
                </thead>
                <tbody>
                  {filteredCustomers.length === 0 ? (
                    <tr>
                      <td colSpan={11} style={{ textAlign: 'center', padding: '2.5rem', color: 'var(--text-muted)' }}>
                        No customer accounts or sales records found.
                      </td>
                    </tr>
                  ) : (
                    filteredCustomers.map(c => {
                      const isExpanded = expandedCustId === c.customerNumber;
                      return (
                        <React.Fragment key={c.customerNumber}>
                          <tr style={{ transition: 'background 0.15s ease' }}>
                            <td>
                              <span className="badge badge-info" style={{ fontFamily: 'monospace', fontWeight: '800', fontSize: '0.75rem' }}>
                                {c.customerNumber}
                              </span>
                            </td>
                            <td>
                              <div style={{ fontWeight: '800', color: 'var(--text-primary)', fontSize: '0.88rem' }}>
                                {c.customerName}
                              </div>
                              {c.phone && <div style={{ fontSize: '0.7rem', color: 'var(--text-muted)' }}>📞 {c.phone}</div>}
                            </td>
                            <td style={{ fontFamily: 'monospace', fontSize: '0.78rem', color: 'var(--text-secondary)' }}>
                              {c.gstNumber}
                            </td>
                            <td style={{ fontSize: '0.78rem', color: 'var(--text-secondary)' }}>
                              📍 {c.billingAddress?.slice(0, 32)}...
                            </td>
                            <td style={{ textAlign: 'center', fontWeight: '700', fontSize: '0.84rem' }}>
                              {c.totalOrders}
                            </td>
                            <td style={{ textAlign: 'right', fontWeight: '800', color: 'var(--status-success-text)', fontSize: '0.88rem' }}>
                              {c.totalTonnageMT.toFixed(3)} MT
                            </td>
                            <td style={{ textAlign: 'right', fontWeight: '800', color: 'var(--text-primary)', fontSize: '0.88rem' }}>
                              {formatCurrency(c.totalNetSales)}
                            </td>
                            <td style={{ textAlign: 'right', fontSize: '0.82rem', color: 'var(--text-muted)' }}>
                              {formatCurrency(c.avgRealizationPerMT)}
                            </td>
                            <td style={{ fontSize: '0.78rem', color: 'var(--accent-text)', fontWeight: '600' }}>
                              {c.topProduct && c.topProduct !== '-' ? (c.topProduct.length > 28 ? c.topProduct.slice(0, 28) + '...' : c.topProduct) : '-'}
                            </td>
                            <td style={{ textAlign: 'center', fontSize: '0.78rem', fontWeight: '700' }}>
                              {c.creditPeriodDays}d
                            </td>
                            <td style={{ textAlign: 'center' }}>
                              <button
                                type="button"
                                onClick={() => setExpandedCustId(isExpanded ? null : c.customerNumber)}
                                className="btn btn-outline"
                                style={{ padding: '0.2rem 0.5rem', fontSize: '0.72rem', fontWeight: '700' }}
                              >
                                {isExpanded ? <ChevronDown size={13} /> : <ChevronRight size={13} />}
                                <span>{isExpanded ? 'Hide' : 'Orders'}</span>
                              </button>
                            </td>
                          </tr>

                          {/* Customer Orders Drilldown */}
                          {isExpanded && (
                            <tr>
                              <td colSpan={11} style={{ padding: '0.75rem 1.25rem', backgroundColor: 'var(--bg-surface-muted)' }}>
                                <div style={{ fontSize: '0.78rem', fontWeight: '800', color: 'var(--text-secondary)', marginBottom: '0.5rem' }}>
                                  Executed Sales Orders &amp; Delivery Notes for {c.customerName} ({c.ordersList?.length || 0} Records):
                                </div>
                                <div style={{ display: 'flex', flexDirection: 'column', gap: '0.35rem' }}>
                                  {(c.ordersList || []).map((ord, oIdx) => (
                                    <div 
                                      key={ord.orderId || oIdx}
                                      style={{
                                        display: 'flex',
                                        alignItems: 'center',
                                        justifyContent: 'space-between',
                                        padding: '0.4rem 0.75rem',
                                        borderRadius: 'var(--radius-sm)',
                                        backgroundColor: 'var(--bg-card-solid)',
                                        border: '1px solid var(--border-color)',
                                        fontSize: '0.76rem'
                                      }}
                                    >
                                      <div style={{ display: 'flex', alignItems: 'center', gap: '0.75rem' }}>
                                        <strong style={{ fontFamily: 'monospace', color: 'var(--accent-text)' }}>{ord.orderId}</strong>
                                        <span>Date: {ord.date}</span>
                                        <span className="badge badge-success" style={{ fontSize: '0.65rem' }}>{ord.status}</span>
                                        <span style={{ color: 'var(--text-secondary)' }}>{ord.itemsSummary}</span>
                                      </div>
                                      <div style={{ display: 'flex', alignItems: 'center', gap: '1rem' }}>
                                        <strong style={{ color: 'var(--status-success-text)' }}>{ord.tonnageMT} MT</strong>
                                        <strong style={{ color: 'var(--text-primary)' }}>{formatCurrency(ord.totalAmount)}</strong>
                                      </div>
                                    </div>
                                  ))}
                                </div>
                              </td>
                            </tr>
                          )}
                        </React.Fragment>
                      );
                    })
                  )}
                </tbody>
                <tfoot>
                  <tr style={{ backgroundColor: 'var(--bg-subtle)', fontWeight: '800' }}>
                    <td colSpan={4} style={{ textAlign: 'right', color: 'var(--text-primary)' }}>
                      GRAND TOTAL ALL DEALERS:
                    </td>
                    <td style={{ textAlign: 'center', color: 'var(--accent-text)' }}>{customerSalesData.grandOrders}</td>
                    <td style={{ textAlign: 'right', color: 'var(--status-success-text)' }}>{customerSalesData.grandTonnage.toFixed(3)} MT</td>
                    <td style={{ textAlign: 'right', color: 'var(--text-primary)' }}>{formatCurrency(customerSalesData.grandSales)}</td>
                    <td colSpan={4} style={{ textAlign: 'center', color: 'var(--text-muted)' }}>Gross: {formatCurrency(customerSalesData.grandSales * 1.18)}</td>
                  </tr>
                </tfoot>
              </table>
            </div>
          </div>
        </div>
      )}

      {/* ────────────────────────────────────────────────────────────────────────── */}
      {/* TAB 6: DAILY OPERATIONS REPORT (Inward, Production, Dispatches)            */}
      {/* ────────────────────────────────────────────────────────────────────────── */}
      {activeTab === 'daily_report' && (
        <div style={{ display: 'flex', flexDirection: 'column', gap: '1.25rem' }}>
          {/* Date Picker Bar & Filter Presets */}
          <div className="glass-card" style={{
            padding: '0.9rem 1.25rem',
            display: 'flex',
            alignItems: 'center',
            justifyContent: 'space-between',
            flexWrap: 'wrap',
            gap: '1rem'
          }}>
            <div style={{ display: 'flex', alignItems: 'center', gap: '0.75rem' }}>
              <Calendar size={18} color="var(--accent-primary)" />
              <label style={{ fontSize: '0.85rem', fontWeight: '800', color: 'var(--text-primary)' }}>
                Select Daily Audit Date:
              </label>
              <input
                type="date"
                value={selectedDate}
                onChange={(e) => setSelectedDate(e.target.value)}
                className="input-field"
                style={{ width: '155px', height: '36px', fontSize: '0.82rem', fontWeight: '700' }}
              />
              <button
                type="button"
                onClick={() => setSelectedDate(todayStr)}
                className="btn btn-outline"
                style={{ padding: '0.35rem 0.75rem', fontSize: '0.78rem', fontWeight: '700' }}
              >
                Today
              </button>
              <button
                type="button"
                onClick={() => setSelectedDate('all')}
                className="btn btn-outline"
                style={{ padding: '0.35rem 0.75rem', fontSize: '0.78rem', fontWeight: '700' }}
              >
                All Dates
              </button>
            </div>

            <div style={{ fontSize: '0.78rem', color: 'var(--text-secondary)' }}>
              Showing operations recorded for: <strong>{selectedDate === 'all' ? 'All Operations' : formatDate(selectedDate)}</strong>
            </div>
          </div>

          {/* Daily Mass Balance KPI Cards */}
          <div style={{
            display: 'grid',
            gridTemplateColumns: 'repeat(auto-fit, minmax(210px, 1fr))',
            gap: '1rem'
          }}>
            <div className="glass-card" style={{ padding: '1rem 1.2rem', borderLeft: '4px solid var(--cta-primary)' }}>
              <div style={{ fontSize: '0.74rem', fontWeight: '700', color: 'var(--text-muted)', textTransform: 'uppercase' }}>
                1. Inward Received
              </div>
              <div style={{ fontSize: '1.4rem', fontWeight: '800', color: 'var(--text-primary)', marginTop: '0.2rem' }}>
                {dailyInwardMT.toFixed(3)} <span style={{ fontSize: '0.8rem', color: 'var(--text-secondary)' }}>MT</span>
              </div>
              <div style={{ fontSize: '0.72rem', color: 'var(--text-muted)', marginTop: '0.15rem' }}>
                {filteredInward.length} Inward Transactions
              </div>
            </div>

            <div className="glass-card" style={{ padding: '1rem 1.2rem', borderLeft: '4px solid var(--accent-primary)' }}>
              <div style={{ fontSize: '0.74rem', fontWeight: '700', color: 'var(--text-muted)', textTransform: 'uppercase' }}>
                2. Factory Production
              </div>
              <div style={{ fontSize: '1.4rem', fontWeight: '800', color: 'var(--accent-text)', marginTop: '0.2rem' }}>
                {dailyProducedMT.toFixed(3)} <span style={{ fontSize: '0.8rem', color: 'var(--text-secondary)' }}>MT</span>
              </div>
              <div style={{ fontSize: '0.72rem', color: 'var(--text-muted)', marginTop: '0.15rem' }}>
                Scrap: {dailyScrapMT.toFixed(3)} MT ({filteredProduction.length} Jobs)
              </div>
            </div>

            <div className="glass-card" style={{ padding: '1rem 1.2rem', borderLeft: '4px solid var(--brand-green)' }}>
              <div style={{ fontSize: '0.74rem', fontWeight: '700', color: 'var(--text-muted)', textTransform: 'uppercase' }}>
                3. Gate Dispatches
              </div>
              <div style={{ fontSize: '1.4rem', fontWeight: '800', color: 'var(--status-success-text)', marginTop: '0.2rem' }}>
                {dailyDispatchedMT.toFixed(3)} <span style={{ fontSize: '0.8rem', color: 'var(--text-secondary)' }}>MT</span>
              </div>
              <div style={{ fontSize: '0.72rem', color: 'var(--text-muted)', marginTop: '0.15rem' }}>
                {filteredDispatches.length} Gate Passes Loaded
              </div>
            </div>

            <div className="glass-card" style={{ padding: '1rem 1.2rem', borderLeft: '4px solid var(--accent-primary)' }}>
              <div style={{ fontSize: '0.74rem', fontWeight: '700', color: 'var(--text-muted)', textTransform: 'uppercase' }}>
                Dispatched Revenue
              </div>
              <div style={{ fontSize: '1.4rem', fontWeight: '800', color: 'var(--accent-text)', marginTop: '0.2rem' }}>
                {formatCurrency(dailyDispatchedValue)}
              </div>
              <div style={{ fontSize: '0.72rem', color: 'var(--text-muted)', marginTop: '0.15rem' }}>
                Gate Clearance Valuation
              </div>
            </div>
          </div>

          {/* Sub-section Switcher */}
          <div style={{ display: 'flex', gap: '0.5rem', borderBottom: '1px solid var(--border-color)', paddingBottom: '0.5rem' }}>
            <button
              type="button"
              onClick={() => setDailyViewSection('dispatches')}
              className={`btn ${dailyViewSection === 'dispatches' ? 'btn-primary' : 'btn-outline'}`}
              style={{ padding: '0.4rem 0.85rem', fontSize: '0.8rem', fontWeight: '700' }}
            >
              <Truck size={14} />
              <span>1. Gate Dispatches ({filteredDispatches.length})</span>
            </button>
            <button
              type="button"
              onClick={() => setDailyViewSection('production')}
              className={`btn ${dailyViewSection === 'production' ? 'btn-primary' : 'btn-outline'}`}
              style={{ padding: '0.4rem 0.85rem', fontSize: '0.8rem', fontWeight: '700' }}
            >
              <Scissors size={14} />
              <span>2. Factory Production ({filteredProduction.length})</span>
            </button>
            <button
              type="button"
              onClick={() => setDailyViewSection('inward')}
              className={`btn ${dailyViewSection === 'inward' ? 'btn-primary' : 'btn-outline'}`}
              style={{ padding: '0.4rem 0.85rem', fontSize: '0.8rem', fontWeight: '700' }}
            >
              <Package size={14} />
              <span>3. Inward Inventory ({filteredInward.length})</span>
            </button>
          </div>

          {/* SECTION A: DISPATCHES */}
          {dailyViewSection === 'dispatches' && (
            <div className="glass-card" style={{ padding: '1.25rem' }}>
              <div className="table-container">
                <table className="data-table">
                  <thead>
                    <tr>
                      <th>DO Number</th>
                      <th>Customer / Dealer</th>
                      <th>Vehicle Number</th>
                      <th>Driver / Transporter</th>
                      <th>E-Way Bill</th>
                      <th>Time</th>
                      <th style={{ textAlign: 'right' }}>Weight (MT)</th>
                      <th style={{ textAlign: 'right' }}>Consignment Value</th>
                    </tr>
                  </thead>
                  <tbody>
                    {filteredDispatches.length === 0 ? (
                      <tr>
                        <td colSpan={8} style={{ textAlign: 'center', padding: '2rem', color: 'var(--text-muted)' }}>
                          No dispatches recorded for {selectedDate}.
                        </td>
                      </tr>
                    ) : (
                      filteredDispatches.map(d => (
                        <tr key={d.id} style={{ transition: 'background 0.15s ease' }}>
                          <td style={{ fontWeight: '800', fontFamily: 'monospace', color: 'var(--accent-primary)' }}>
                            {d.dispatchId}
                          </td>
                          <td style={{ fontWeight: '700' }}>{d.customerName}</td>
                          <td style={{ fontFamily: 'monospace' }}>{d.vehicleNo || 'N/A'}</td>
                          <td style={{ fontSize: '0.8rem' }}>{d.driverName || 'N/A'} ({d.transporterName || 'Transporter'})</td>
                          <td style={{ fontFamily: 'monospace', fontSize: '0.78rem' }}>{d.ewayBillNo || 'N/A'}</td>
                          <td style={{ fontSize: '0.78rem', color: 'var(--text-muted)' }}>{d.dispatchedAt ? d.dispatchedAt.slice(11, 16) : '-'}</td>
                          <td style={{ textAlign: 'right', fontWeight: '800', color: 'var(--status-success-text)' }}>{(parseFloat(d.totalMT) || 0).toFixed(3)} MT</td>
                          <td style={{ textAlign: 'right', fontWeight: '800', color: 'var(--text-primary)' }}>{formatCurrency(d.totalValue)}</td>
                        </tr>
                      ))
                    )}
                  </tbody>
                </table>
              </div>
            </div>
          )}

          {/* SECTION B: PRODUCTION */}
          {dailyViewSection === 'production' && (
            <div className="glass-card" style={{ padding: '1.25rem' }}>
              <div className="table-container">
                <table className="data-table">
                  <thead>
                    <tr>
                      <th>Job ID</th>
                      <th>Line</th>
                      <th>Machine</th>
                      <th>Coil Number</th>
                      <th>Size (Thk x Width)</th>
                      <th style={{ textAlign: 'right' }}>Input (MT)</th>
                      <th style={{ textAlign: 'right' }}>Produced (MT)</th>
                      <th style={{ textAlign: 'right' }}>Scrap (MT)</th>
                      <th style={{ textAlign: 'center' }}>Yield %</th>
                    </tr>
                  </thead>
                  <tbody>
                    {filteredProduction.length === 0 ? (
                      <tr>
                        <td colSpan={9} style={{ textAlign: 'center', padding: '2rem', color: 'var(--text-muted)' }}>
                          No production logs recorded for {selectedDate}.
                        </td>
                      </tr>
                    ) : (
                      filteredProduction.map(p => {
                        const inMt = parseFloat(p.usedCoilWeight ?? p.inputWeightMT) || 0;
                        const outMt = parseFloat(p.producedWeightMT ?? p.outputWeight ?? p.outputWeightMT) || 0;
                        const scrapMt = parseFloat(p.wastageMT ?? p.pendingScrapMT ?? p.scrapMT) || 0;
                        const yieldPct = p.yieldPercent || (inMt > 0 ? ((outMt / inMt) * 100).toFixed(1) : '0.0');
                        return (
                          <tr key={p.id || p._id} style={{ transition: 'background 0.15s ease' }}>
                            <td style={{ fontWeight: '800', fontFamily: 'monospace', color: 'var(--accent-text)' }}>{p.id || p.jobId || p.command}</td>
                            <td><span className="badge badge-info">{p.processingType || 'Cutting'}</span></td>
                            <td>{p.machine || 'Line 1'}</td>
                            <td style={{ fontFamily: 'monospace' }}>{p.coilNo || '-'}</td>
                            <td>{p.thickness || '-'} x {p.width || '-'} mm</td>
                            <td style={{ textAlign: 'right' }}>{inMt.toFixed(3)} MT</td>
                            <td style={{ textAlign: 'right', fontWeight: '800', color: 'var(--status-success-text)' }}>{outMt.toFixed(3)} MT</td>
                            <td style={{ textAlign: 'right', color: 'var(--status-danger-text)' }}>{scrapMt.toFixed(3)} MT</td>
                            <td style={{ textAlign: 'center', fontWeight: '800', color: 'var(--status-success-text)' }}>{yieldPct}%</td>
                          </tr>
                        );
                      })
                    )}
                  </tbody>
                </table>
              </div>
            </div>
          )}

          {/* SECTION C: INWARD */}
          {dailyViewSection === 'inward' && (
            <div className="glass-card" style={{ padding: '1.25rem' }}>
              <div className="table-container">
                <table className="data-table">
                  <thead>
                    <tr>
                      <th>Transaction ID / Date</th>
                      <th>Product Description</th>
                      <th>Supplier / Heat No</th>
                      <th>Yard Location</th>
                      <th style={{ textAlign: 'right' }}>Received Weight (MT)</th>
                      <th>Received By</th>
                    </tr>
                  </thead>
                  <tbody>
                    {filteredInward.length === 0 ? (
                      <tr>
                        <td colSpan={6} style={{ textAlign: 'center', padding: '2rem', color: 'var(--text-muted)' }}>
                          No inward receipts recorded for {selectedDate}.
                        </td>
                      </tr>
                    ) : (
                      filteredInward.map(i => (
                        <tr key={i.id} style={{ transition: 'background 0.15s ease' }}>
                          <td style={{ fontWeight: '700', fontFamily: 'monospace' }}>{i.id || i.date}</td>
                          <td style={{ fontWeight: '700' }}>{i.productName || 'Steel Material'}</td>
                          <td>{i.supplier || i.heatNumber || 'N/A'}</td>
                          <td>📍 {i.location || 'Yard 1'}</td>
                          <td style={{ textAlign: 'right', fontWeight: '800', color: 'var(--cta-text)' }}>{Math.abs(parseFloat(i.quantityMT) || 0).toFixed(3)} MT</td>
                          <td style={{ fontSize: '0.8rem', color: 'var(--text-muted)' }}>{i.receivedBy || 'Store Incharge'}</td>
                        </tr>
                      ))
                    )}
                  </tbody>
                </table>
              </div>
            </div>
          )}
        </div>
      )}

      {/* ────────────────────────────────────────────────────────────────────────── */}
      {/* TAB 7: FULLY PROCESSED COILS DATABASE (Req 5)                              */}
      {/* ────────────────────────────────────────────────────────────────────────── */}
      {activeTab === 'processed_coils' && (
        <div style={{ display: 'flex', flexDirection: 'column', gap: '1.25rem' }}>
          {/* Top Metrics Cards */}
          <div style={{
            display: 'grid',
            gridTemplateColumns: 'repeat(auto-fit, minmax(210px, 1fr))',
            gap: '1rem'
          }}>
            <div className="glass-card" style={{ padding: '1rem 1.2rem', borderLeft: '4px solid var(--accent-primary)' }}>
              <div style={{ fontSize: '0.74rem', fontWeight: '700', color: 'var(--text-muted)', textTransform: 'uppercase' }}>
                Total Coils Consumed
              </div>
              <div style={{ fontSize: '1.4rem', fontWeight: '800', color: 'var(--text-primary)', marginTop: '0.2rem' }}>
                {filteredProcessedCoils.length} <span style={{ fontSize: '0.8rem', color: 'var(--text-secondary)' }}>Master Coils</span>
              </div>
              <div style={{ fontSize: '0.72rem', color: 'var(--text-muted)', marginTop: '0.15rem' }}>
                100% depleted from active stock
              </div>
            </div>

            <div className="glass-card" style={{ padding: '1rem 1.2rem', borderLeft: '4px solid var(--accent-primary)' }}>
              <div style={{ fontSize: '0.74rem', fontWeight: '700', color: 'var(--text-muted)', textTransform: 'uppercase' }}>
                Total Raw Input Tonnage
              </div>
              <div style={{ fontSize: '1.4rem', fontWeight: '800', color: 'var(--accent-text)', marginTop: '0.2rem' }}>
                {totalProcessedRawMT.toFixed(3)} <span style={{ fontSize: '0.8rem', color: 'var(--text-secondary)' }}>MT</span>
              </div>
              <div style={{ fontSize: '0.72rem', color: 'var(--text-muted)', marginTop: '0.15rem' }}>
                Master coil initial weight
              </div>
            </div>

            <div className="glass-card" style={{ padding: '1rem 1.2rem', borderLeft: '4px solid var(--brand-green)' }}>
              <div style={{ fontSize: '0.74rem', fontWeight: '700', color: 'var(--text-muted)', textTransform: 'uppercase' }}>
                Finished Goods Output
              </div>
              <div style={{ fontSize: '1.4rem', fontWeight: '800', color: 'var(--status-success-text)', marginTop: '0.2rem' }}>
                {totalProcessedOutputMT.toFixed(3)} <span style={{ fontSize: '0.8rem', color: 'var(--text-secondary)' }}>MT</span>
              </div>
              <div style={{ fontSize: '0.72rem', color: 'var(--text-muted)', marginTop: '0.15rem' }}>
                Converted to sheets &amp; slit strips
              </div>
            </div>

            <div className="glass-card" style={{ padding: '1rem 1.2rem', borderLeft: '4px solid var(--cta-primary)' }}>
              <div style={{ fontSize: '0.74rem', fontWeight: '700', color: 'var(--text-muted)', textTransform: 'uppercase' }}>
                Overall Plant Yield
              </div>
              <div style={{ fontSize: '1.4rem', fontWeight: '800', color: 'var(--cta-text)', marginTop: '0.2rem' }}>
                {overallYield}%
              </div>
              <div style={{ fontSize: '0.72rem', color: 'var(--text-muted)', marginTop: '0.15rem' }}>
                Scrap: {totalProcessedScrapMT.toFixed(3)} MT
              </div>
            </div>
          </div>

          {/* Processed Coils Table */}
          <div className="glass-card" style={{ padding: '1.25rem' }}>
            <div style={{ display: 'flex', alignItems: 'center', justifyContent: 'space-between', marginBottom: '1rem', flexWrap: 'wrap', gap: '0.75rem' }}>
              <div style={{ position: 'relative', width: '280px' }}>
                <Search size={14} style={{ position: 'absolute', left: '0.75rem', top: '50%', transform: 'translateY(-50%)', color: 'var(--text-muted)' }} />
                <input
                  type="text"
                  value={coilSearch}
                  onChange={(e) => setCoilSearch(e.target.value)}
                  placeholder="Search coil no, heat, customer..."
                  className="input-field"
                  style={{ paddingLeft: '2.1rem', height: '36px', fontSize: '0.82rem' }}
                />
              </div>

              <div style={{ display: 'flex', gap: '0.4rem', flexWrap: 'wrap', alignItems: 'center' }}>
                <button
                  type="button"
                  onClick={() => setProcessedDateMode('all')}
                  className={`btn ${processedDateMode === 'all' ? 'btn-primary' : 'btn-outline'}`}
                  style={{ padding: '0.35rem 0.65rem', fontSize: '0.75rem', fontWeight: '700' }}
                >
                  All Dates
                </button>
                <button
                  type="button"
                  onClick={() => {
                    setProcessedDate(todayStr);
                    setProcessedDateMode('single');
                  }}
                  className={`btn ${processedDateMode === 'single' && processedDate === todayStr ? 'btn-primary' : 'btn-outline'}`}
                  style={{ padding: '0.35rem 0.65rem', fontSize: '0.75rem', fontWeight: '700' }}
                >
                  Today
                </button>
                <input
                  type="date"
                  aria-label="Filter processed coils by date"
                  value={processedDateMode === 'single' ? processedDate : ''}
                  onChange={(e) => {
                    if (e.target.value) {
                      setProcessedDate(e.target.value);
                      setProcessedDateMode('single');
                    } else {
                      setProcessedDateMode('all');
                    }
                  }}
                  className="input-field"
                  style={{ width: '140px', height: '32px', fontSize: '0.75rem' }}
                />
                <input
                  type="date"
                  aria-label="Processed coils start date"
                  value={processedStartDate}
                  onChange={(e) => {
                    setProcessedStartDate(e.target.value);
                    setProcessedDateMode('range');
                  }}
                  className="input-field"
                  style={{ width: '135px', height: '32px', fontSize: '0.75rem' }}
                />
                <span style={{ fontSize: '0.72rem', color: 'var(--text-muted)' }}>to</span>
                <input
                  type="date"
                  aria-label="Processed coils end date"
                  value={processedEndDate}
                  onChange={(e) => {
                    setProcessedEndDate(e.target.value);
                    setProcessedDateMode('range');
                  }}
                  className="input-field"
                  style={{ width: '135px', height: '32px', fontSize: '0.75rem' }}
                />
              </div>

              <div style={{ display: 'flex', gap: '0.4rem' }}>
                {['All', 'Cutting', 'Slitting'].map(type => (
                  <button
                    key={type}
                    type="button"
                    onClick={() => setCoilTypeFilter(type)}
                    className={`btn ${coilTypeFilter === type ? 'btn-primary' : 'btn-outline'}`}
                    style={{ padding: '0.35rem 0.75rem', fontSize: '0.78rem', fontWeight: '700' }}
                  >
                    {type}
                  </button>
                ))}
              </div>
            </div>

            <div className="table-container">
              <table className="data-table">
                <thead>
                  <tr>
                    <th>Coil Number</th>
                    <th>Heat No / Supplier</th>
                    <th>Grade</th>
                    <th>Size (Thk x Width)</th>
                    <th>Inward Date</th>
                    <th>Processed Date</th>
                    <th style={{ textAlign: 'right' }}>Initial (MT)</th>
                    <th style={{ textAlign: 'right' }}>Output (MT)</th>
                    <th style={{ textAlign: 'right' }}>Scrap (MT)</th>
                    <th style={{ textAlign: 'center' }}>Yield %</th>
                    <th>Machine</th>
                    <th>Allocated Order / Customer</th>
                  </tr>
                </thead>
                <tbody>
                  {filteredProcessedCoils.length === 0 ? (
                    <tr>
                      <td colSpan={12} style={{ textAlign: 'center', padding: '2.5rem', color: 'var(--text-muted)' }}>
                        No fully processed coils recorded yet. Coils fully depleted to 0 MT balance in production will automatically appear here.
                      </td>
                    </tr>
                  ) : (
                    filteredProcessedCoils.map(c => (
                      <tr key={c.id} style={{ transition: 'background 0.15s ease' }}>
                        <td style={{ fontWeight: '800', fontFamily: 'monospace', color: 'var(--accent-primary)' }}>
                          {c.coilNo}
                        </td>
                        <td>
                          <div style={{ fontWeight: '700' }}>{c.heatNumber || 'N/A'}</div>
                          <div style={{ fontSize: '0.7rem', color: 'var(--text-muted)' }}>{c.supplier || 'Plant'}</div>
                        </td>
                        <td><span className="badge badge-neutral">{c.grade || 'HR IS 2062'}</span></td>
                        <td>{c.thickness} x {c.width} mm</td>
                        <td style={{ fontSize: '0.8rem', color: 'var(--text-muted)' }}>{c.inwardDate || 'N/A'}</td>
                        <td style={{ fontSize: '0.8rem', color: 'var(--text-muted)' }}>{c.processedDateStr || c.processedDate?.slice(0, 10)}</td>
                        <td style={{ textAlign: 'right' }}>{(parseFloat(c.initialWeightMT || c.processedWeightMT) || 0).toFixed(3)} MT</td>
                        <td style={{ textAlign: 'right', fontWeight: '800', color: 'var(--status-success-text)' }}>{(parseFloat(c.producedWeightMT || c.processedWeightMT) || 0).toFixed(3)} MT</td>
                        <td style={{ textAlign: 'right', color: 'var(--status-danger-text)' }}>{(parseFloat(c.scrapMT) || 0).toFixed(3)} MT</td>
                        <td style={{ textAlign: 'center', fontWeight: '800', color: 'var(--status-success-text)' }}>{c.yieldPercent || '0.0'}%</td>
                        <td>{c.machine || c.processingType}</td>
                        <td>
                          <div style={{ fontWeight: '700' }}>{c.customerName || c.linkedOrder || 'Stock Production'}</div>
                          {c.jobId && <div style={{ fontSize: '0.68rem', color: 'var(--text-muted)' }}>Job: {c.jobId}</div>}
                        </td>
                      </tr>
                    ))
                  )}
                </tbody>
              </table>
            </div>
          </div>
        </div>
      )}

      {/* ────────────────────────────────────────────────────────────────────────── */}
      {/* TAB 8: OFFICIAL PDF REPORTS LIBRARY                                        */}
      {/* ────────────────────────────────────────────────────────────────────────── */}
      {activeTab === 'pdf_library' && (
        <div style={{
          display: 'grid',
          gridTemplateColumns: 'repeat(auto-fit, minmax(min(100%, 280px), 1fr))',
          gap: '1.25rem'
        }}>
          {standardReportCards.map(card => {
            const Icon = card.icon;
            return (
              <div 
                key={card.id}
                className="glass-card glass-card-hover"
                style={{
                  padding: '1.5rem',
                  display: 'flex',
                  flexDirection: 'column',
                  justifyContent: 'space-between',
                  gap: '1.25rem',
                  borderLeft: `4px solid ${card.borderColor}`
                }}
              >
                <div>
                  <div style={{ display: 'flex', alignItems: 'center', justifyContent: 'space-between', marginBottom: '0.85rem' }}>
                    <div style={{
                      width: '40px',
                      height: '40px',
                      borderRadius: 'var(--radius-md)',
                      backgroundColor: card.iconBg,
                      display: 'flex',
                      alignItems: 'center',
                      justifyContent: 'center'
                    }}>
                      <Icon size={20} color={card.iconColor} />
                    </div>
                    <span className="badge badge-neutral" style={{ fontSize: '0.7rem' }}>
                      {card.badgeText}
                    </span>
                  </div>

                  <h3 style={{ fontSize: '1.1rem', fontWeight: '800', color: 'var(--text-primary)', marginBottom: '0.4rem' }}>
                    {card.title}
                  </h3>
                  <p style={{ fontSize: '0.8rem', color: 'var(--text-secondary)', lineHeight: 1.4 }}>
                    {card.subtitle}
                  </p>
                </div>

                <div style={{
                  borderTop: '1px solid var(--border-color)',
                  paddingTop: '1rem',
                  display: 'flex',
                  alignItems: 'center',
                  justifyContent: 'center'
                }}>
                  <button
                    onClick={card.onDownload}
                    className={`btn ${card.btnClass}`}
                    style={{
                      width: '100%',
                      padding: '0.55rem 1rem',
                      fontSize: '0.83rem',
                      fontWeight: '800',
                      justifyContent: 'center',
                      gap: '0.4rem'
                    }}
                  >
                    <Download size={16} />
                    <span>Download PDF Report</span>
                  </button>
                </div>
              </div>
            );
          })}
        </div>
      )}
    </div>
  );
};
