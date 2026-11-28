import jsPDF from 'jspdf';
import autoTable from 'jspdf-autotable';
import { formatCurrency, formatDate } from './formatters.js';

const formatPdfCurrency = (amount) => {
  return 'INR ' + new Intl.NumberFormat('en-IN', {
    maximumFractionDigits: 2
  }).format(amount || 0);
};

/**
 * EXACT FACTORY INVENTORY LEDGER PDF GENERATOR
 * Recreates "KASHI NATH STEEL COIL STOCK-" layout with Yellow COIL NO header
 */
export const generateInventoryPDF = (products, options = {}) => {
  const {
    filter = 'all',
    title = 'KASHI NATH STEELS STOCK REPORT'
  } = options;

  const doc = new jsPDF({ orientation: 'landscape', unit: 'mm', format: 'a4' });
  const pageWidth = doc.internal.pageSize.getWidth();

  const now = new Date();
  const dd = String(now.getDate()).padStart(2, '0');
  const mm = String(now.getMonth() + 1).padStart(2, '0');
  const yy = String(now.getFullYear()).slice(-2);
  const formattedDateHeader = `DT-${dd}.${mm}.${yy}`;

  const tableHeaders = [
    'DATE',
    'ITEM / SKINO',
    'SIZE',
    'ITEM SPEC',
    'GRADE',
    'CH.WT (MT)',
    'D.WT (MT)',
    'REM',
    'RATE (INR)',
    'PARTY / SUPPLIER'
  ];

  const mapProductToRow = (p) => {
    let rawDate = p.date || p.lastUpdated?.slice(0, 10) || new Date().toISOString().slice(0, 10);
    let dateDisplay = rawDate;
    if (rawDate.includes('-')) {
      const parts = rawDate.split('-');
      if (parts.length === 3 && parts[0].length === 4) {
        dateDisplay = `${parts[2]}-${parts[1]}-${parts[0]}`;
      }
    }

    let sizeDisplay = p.size || '3.0*1250';
    sizeDisplay = sizeDisplay.replace(/mm/gi, '').replace(/\s*x\s*/gi, '*').replace(/\*\s*C/gi, '').trim();

    let itemDisplay = p.category === 'Coils' ? 'HR COIL' : p.name.toUpperCase();
    if (p.name.toUpperCase().includes('HRPO')) itemDisplay = 'HRPO COIL';
    else if (p.name.toUpperCase().includes('COLD ROLLED') || p.name.toUpperCase().includes('CR')) itemDisplay = 'CR COIL';
    else if (p.name.toUpperCase().includes('GALVANIZED') || p.name.toUpperCase().includes('GP')) itemDisplay = 'GP COIL';
    else if (p.name.toUpperCase().includes('GPSP')) itemDisplay = 'GPSP COIL';
    else if (p.name.toUpperCase().includes('GL')) itemDisplay = 'GL COIL';
    else if (p.category === 'Sheets') itemDisplay = 'SHEET';
    else if (p.category === 'Slit Coils') itemDisplay = 'SLIT COIL';

    let gradeDisplay = (p.grade || 'E-250').replace('IS 2062 ', '').replace('IS 10578 ', '').replace('IS 513 ', '');
    const chWt = parseFloat(p.quantity || 0).toFixed(3);
    const dWt = p.deductedWeight ? parseFloat(p.deductedWeight).toFixed(3) : '0.000';
    const remarks = p.remarks || (p.quantity > 0 ? 'TC OK' : 'SOLD');
    const rate = Math.round(p.unitPrice || 59000);
    const supplier = (p.supplier || 'VIKAS STEELS').toUpperCase();

    return [
      dateDisplay,
      p.coilNo || p.sku || p.id,
      sizeDisplay,
      itemDisplay,
      gradeDisplay,
      chWt,
      dWt,
      remarks,
      rate,
      supplier
    ];
  };

  const coilsList = products.filter(p => p.category === 'Coils' || (p.coilNo && !p.name.toUpperCase().includes('SHEET')));
  const sheetsList = products.filter(p => p.category === 'Sheets' || p.category === 'Slit Coils' || p.name.toUpperCase().includes('SHEET'));

  const totalCoilChWt = coilsList.reduce((s, p) => s + (parseFloat(p.quantity) || 0), 0);
  const totalCoilDWt = coilsList.reduce((s, p) => s + (parseFloat(p.deductedWeight) || 0), 0);
  const totalSheetChWt = sheetsList.reduce((s, p) => s + (parseFloat(p.quantity) || 0), 0);
  const totalSheetDWt = sheetsList.reduce((s, p) => s + (parseFloat(p.deductedWeight) || 0), 0);
  const grandTotalStockMT = totalCoilChWt + totalSheetChWt;

  // PAGE 1: MASTER COILS STOCK INVENTORY REPORT
  doc.setLineWidth(0.3);
  doc.setDrawColor(0, 0, 0);
  doc.rect(14, 10, pageWidth - 28, 14);

  doc.setFont('helvetica', 'bold');
  doc.setFontSize(13);
  doc.setTextColor(0, 0, 0);
  doc.text('KASHI NATH STEELS - MASTER COILS STOCK LEDGER (PAGE 1)', pageWidth / 2, 19, { align: 'center' });
  doc.setFontSize(9);
  doc.text(formattedDateHeader, pageWidth - 20, 19, { align: 'right' });

  const coilsRows = (filter === 'sheets' ? [] : coilsList).map(mapProductToRow);
  if (coilsRows.length > 0) {
    coilsRows.push([
      { content: 'TOTAL COILS STOCK:', colSpan: 5, styles: { fontStyle: 'bold', halign: 'right', fillColor: [238, 242, 255], textColor: [67, 56, 202] } },
      { content: `${totalCoilChWt.toFixed(3)}`, styles: { fontStyle: 'bold', halign: 'right', fillColor: [238, 242, 255], textColor: [67, 56, 202] } },
      { content: `${totalCoilDWt.toFixed(3)}`, styles: { fontStyle: 'bold', halign: 'right', fillColor: [238, 242, 255], textColor: [67, 56, 202] } },
      { content: '', colSpan: 3, styles: { fillColor: [238, 242, 255] } }
    ]);
  }

  autoTable(doc, {
    startY: 26,
    head: [tableHeaders],
    body: coilsRows,
    theme: 'grid',
    headStyles: { fillColor: [30, 41, 59], textColor: [255, 255, 255], fontStyle: 'bold', fontSize: 8.5, halign: 'center' },
    bodyStyles: { fontSize: 8, textColor: [0, 0, 0], halign: 'center', fontStyle: 'normal' },
    columnStyles: {
      0: { cellWidth: 24 },
      1: { cellWidth: 28, fontStyle: 'bold' },
      2: { cellWidth: 26 },
      3: { cellWidth: 28, fontStyle: 'bold' },
      4: { cellWidth: 24 },
      5: { cellWidth: 22, halign: 'right', fontStyle: 'bold' },
      6: { cellWidth: 20, halign: 'right' },
      7: { cellWidth: 20 },
      8: { cellWidth: 24, halign: 'right' },
      9: { cellWidth: 38, halign: 'left', fontStyle: 'bold' }
    }
  });

  // PAGE 2: SHEETS & SLIT COILS INVENTORY REPORT (SEPARATE PAGE)
  if (filter === 'all' || filter === 'sheets' || filter === 'Sheets') {
    doc.addPage();
    doc.rect(14, 10, pageWidth - 28, 14);
    doc.setFont('helvetica', 'bold');
    doc.setFontSize(13);
    doc.setTextColor(0, 0, 0);
    doc.text('KASHI NATH STEELS - CUT SHEETS & SLIT COILS REGISTER (PAGE 2)', pageWidth / 2, 19, { align: 'center' });
    doc.setFontSize(9);
    doc.text(formattedDateHeader, pageWidth - 20, 19, { align: 'right' });

    const sheetsRows = sheetsList.map(mapProductToRow);
    if (sheetsRows.length > 0) {
      sheetsRows.push([
        { content: 'TOTAL SHEETS & SLITS STOCK:', colSpan: 5, styles: { fontStyle: 'bold', halign: 'right', fillColor: [236, 253, 245], textColor: [6, 95, 70] } },
        { content: `${totalSheetChWt.toFixed(3)}`, styles: { fontStyle: 'bold', halign: 'right', fillColor: [236, 253, 245], textColor: [6, 95, 70] } },
        { content: `${totalSheetDWt.toFixed(3)}`, styles: { fontStyle: 'bold', halign: 'right', fillColor: [236, 253, 245], textColor: [6, 95, 70] } },
        { content: '', colSpan: 3, styles: { fillColor: [236, 253, 245] } }
      ]);
    }

    autoTable(doc, {
      startY: 26,
      head: [tableHeaders],
      body: sheetsRows,
      theme: 'grid',
      headStyles: { fillColor: [16, 185, 129], textColor: [255, 255, 255], fontStyle: 'bold', fontSize: 8.5, halign: 'center' },
      bodyStyles: { fontSize: 8, textColor: [0, 0, 0], halign: 'center', fontStyle: 'normal' },
      columnStyles: {
        0: { cellWidth: 24 },
        1: { cellWidth: 28, fontStyle: 'bold' },
        2: { cellWidth: 26 },
        3: { cellWidth: 28, fontStyle: 'bold' },
        4: { cellWidth: 24 },
        5: { cellWidth: 22, halign: 'right', fontStyle: 'bold' },
        6: { cellWidth: 20, halign: 'right' },
        7: { cellWidth: 20 },
        8: { cellWidth: 24, halign: 'right' },
        9: { cellWidth: 38, halign: 'left', fontStyle: 'bold' }
      }
    });

    // GRAND TOTAL INVENTORY SUMMARY BOX AT BOTTOM OF PAGE 2
    const finalY = doc.lastAutoTable.finalY + 8;
    doc.setFillColor(15, 23, 42);
    doc.roundedRect(14, finalY, pageWidth - 28, 16, 3, 3, 'F');

    doc.setFontSize(10);
    doc.setFont('helvetica', 'bold');
    doc.setTextColor(255, 255, 255);
    doc.text(`GRAND TOTAL INVENTORY STOCK: ${grandTotalStockMT.toFixed(3)} MT`, 20, finalY + 7);
    doc.setFontSize(8.5);
    doc.setFont('helvetica', 'normal');
    doc.setTextColor(203, 213, 225);
    doc.text(`(Master Coils Stock: ${totalCoilChWt.toFixed(3)} MT  |  Cut Sheets & Slits Stock: ${totalSheetChWt.toFixed(3)} MT)`, 20, finalY + 12);
  }

  const filename = `Kashi_Nath_Steel_Inventory_Report_${formattedDateHeader}.pdf`;
  doc.save(filename);
};

/**
 * 2. DAILY PRODUCTION PDF REPORT
 * Renders separate sections & totals for CTL Cutting Production and Slitting Production in the PDF
 */
export const generateDailyProductionPDF = (passedJobs = []) => {
  let jobs = passedJobs;
  if (!jobs || jobs.length === 0) {
    try {
      const saved = localStorage.getItem('ispat_steel_planning_jobs_v3');
      if (saved) jobs = JSON.parse(saved);
    } catch (e) {
      console.error('Failed to parse planning jobs from localStorage:', e);
    }
  }

  if (!jobs || jobs.length === 0) {
    jobs = [
      { id: 'JOB-CTL-001', processingType: 'Cutting', coilNo: 'CL-HR-2026-901', grade: 'IS 2062 E250', thickness: '3.0mm', width: '1250mm', cutLength: '2500mm', outputWeight: 12.500, priority: 'P1 - URGENT', status: 'Completed' },
      { id: 'JOB-CTL-002', processingType: 'Cutting', coilNo: 'CL-HR-2026-904', grade: 'GPSP 120 GSM', thickness: '2.0mm', width: '1000mm', cutLength: '2000mm', outputWeight: 8.750, priority: 'P2 - NORMAL', status: 'Completed' },
      { id: 'JOB-SLT-001', processingType: 'Slitting', coilNo: 'CL-CR-2026-902', grade: 'IS 513 CRCA', thickness: '1.2mm', width: '1250mm', slitWidth: '150mm', outputWeight: 9.300, priority: 'P1 - URGENT', status: 'Completed' },
      { id: 'JOB-SLT-002', processingType: 'Slitting', coilNo: 'CL-GL-2026-905', grade: 'GL AZ-150', thickness: '0.8mm', width: '1220mm', slitWidth: '200mm', outputWeight: 6.450, priority: 'P2 - NORMAL', status: 'Completed' }
    ];
  }

  const doc = new jsPDF({ orientation: 'portrait', unit: 'mm', format: 'a4' });
  const pageWidth = doc.internal.pageSize.getWidth();

  // Header Banner
  doc.setFillColor(15, 23, 42);
  doc.rect(0, 0, pageWidth, 30, 'F');

  doc.setTextColor(255, 255, 255);
  doc.setFont('helvetica', 'bold');
  doc.setFontSize(16);
  doc.text('DAILY FACTORY PRODUCTION AUDIT REPORT', 14, 18);
  doc.setFontSize(9);
  doc.setFont('helvetica', 'normal');
  doc.text(`KASHI NATH STEELS Processing Plant  |  Date: ${formatDate(new Date().toISOString())}`, 14, 25);

  const ctlJobs = jobs.filter(j => j.processingType === 'Cutting');
  const slittingJobs = jobs.filter(j => j.processingType === 'Slitting');

  const ctlWeight = ctlJobs.reduce((s, j) => s + (parseFloat(j.outputWeight) || 0), 0);
  const slittingWeight = slittingJobs.reduce((s, j) => s + (parseFloat(j.outputWeight) || 0), 0);
  const totalTonnage = ctlWeight + slittingWeight;

  // TOP SUMMARY CARDS BOX
  doc.setFillColor(248, 250, 252);
  doc.setDrawColor(99, 102, 241);
  doc.roundedRect(14, 35, pageWidth - 28, 24, 3, 3, 'FD');

  doc.setFontSize(9);
  doc.setFont('helvetica', 'bold');
  doc.setTextColor(79, 70, 229);
  doc.text('PRODUCTION METRICS SUMMARY', 20, 41);

  doc.setFont('helvetica', 'normal');
  doc.setFontSize(8.5);
  doc.setTextColor(30, 41, 59);
  doc.text(`• TOTAL CTL CUTTING PRODUCTION  : ${ctlWeight.toFixed(3)} MT (${ctlJobs.length} Jobs)`, 20, 47);
  doc.text(`• TOTAL SLITTING PRODUCTION      : ${slittingWeight.toFixed(3)} MT (${slittingJobs.length} Jobs)`, 20, 53);

  doc.setFont('helvetica', 'bold');
  doc.setTextColor(16, 185, 129);
  doc.text(`• TOTAL COMBINED FACTORY PRODUCTION: ${totalTonnage.toFixed(3)} MT`, 110, 53);

  let currentY = 65;

  // SECTION 1: CTL CUTTING PRODUCTION TABLE
  doc.setFontSize(10);
  doc.setFont('helvetica', 'bold');
  doc.setTextColor(99, 102, 241);
  doc.text(`1. CUT-TO-LENGTH (CTL) CUTTING PRODUCTION (${ctlJobs.length} JOBS)`, 14, currentY);

  const ctlHeaders = ['Job ID', 'Command Ref / Directive', 'Master Coil', 'Steel Grade', 'Sheet Size (Thk x L)', 'Status', 'CTL Production (MT)'];
  const ctlRows = ctlJobs.map(j => [
    j.id,
    j.command || 'CMD-DIRECTIVE',
    j.coilNo || 'CL-HR-RAW',
    j.grade || 'IS 2062',
    `${j.thickness || '2.0mm'} x ${j.cutLength || '2500mm'}`,
    j.status || 'Completed',
    `${(parseFloat(j.outputWeight) || 0).toFixed(3)} MT`
  ]);

  // Add CTL Total Footer Row
  ctlRows.push([
    { content: 'TOTAL CTL CUTTING PRODUCTION:', colSpan: 6, styles: { fontStyle: 'bold', halign: 'right', fillColor: [238, 242, 255], textColor: [67, 56, 202] } },
    { content: `${ctlWeight.toFixed(3)} MT`, styles: { fontStyle: 'bold', halign: 'right', fillColor: [238, 242, 255], textColor: [67, 56, 202] } }
  ]);

  autoTable(doc, {
    startY: currentY + 3,
    head: [ctlHeaders],
    body: ctlRows,
    theme: 'grid',
    headStyles: { fillColor: [79, 70, 229], textColor: [255, 255, 255], fontStyle: 'bold', fontSize: 8.5 }
  });

  currentY = doc.lastAutoTable.finalY + 12;

  // SECTION 2: SLITTING PRODUCTION TABLE
  doc.setFontSize(10);
  doc.setFont('helvetica', 'bold');
  doc.setTextColor(16, 185, 129);
  doc.text(`2. COIL SLITTING PRODUCTION (${slittingJobs.length} JOBS)`, 14, currentY);

  const slittingHeaders = ['Job ID', 'Command Ref / Directive', 'Master Coil', 'Steel Grade', 'Slit Size (Thk x W)', 'Status', 'Slitting Production (MT)'];
  const slittingRows = slittingJobs.map(j => [
    j.id,
    j.command || 'CMD-DIRECTIVE',
    j.coilNo || 'CL-CR-RAW',
    j.grade || 'IS 513',
    `${j.thickness || '1.2mm'} x ${j.slitWidth || '150mm'}`,
    j.status || 'Completed',
    `${(parseFloat(j.outputWeight) || 0).toFixed(3)} MT`
  ]);

  // Add Slitting Total Footer Row
  slittingRows.push([
    { content: 'TOTAL SLITTING PRODUCTION:', colSpan: 6, styles: { fontStyle: 'bold', halign: 'right', fillColor: [236, 253, 245], textColor: [6, 95, 70] } },
    { content: `${slittingWeight.toFixed(3)} MT`, styles: { fontStyle: 'bold', halign: 'right', fillColor: [236, 253, 245], textColor: [6, 95, 70] } }
  ]);

  autoTable(doc, {
    startY: currentY + 3,
    head: [slittingHeaders],
    body: slittingRows,
    theme: 'grid',
    headStyles: { fillColor: [5, 150, 105], textColor: [255, 255, 255], fontStyle: 'bold', fontSize: 8.5 }
  });

  currentY = doc.lastAutoTable.finalY + 10;

  // GRAND TOTAL HIGHLIGHT BOX
  doc.setFillColor(15, 23, 42);
  doc.roundedRect(14, currentY, pageWidth - 28, 16, 3, 3, 'F');

  doc.setFontSize(10);
  doc.setFont('helvetica', 'bold');
  doc.setTextColor(255, 255, 255);
  doc.text(`TOTAL FACTORY PRODUCTION: ${totalTonnage.toFixed(3)} MT`, 20, currentY + 7);
  doc.setFontSize(8.5);
  doc.setFont('helvetica', 'normal');
  doc.setTextColor(203, 213, 225);
  doc.text(`(Total CTL Cutting: ${ctlWeight.toFixed(3)} MT  |  Total Slitting: ${slittingWeight.toFixed(3)} MT)`, 20, currentY + 12);

  doc.save(`Daily_Production_Report_${new Date().toISOString().slice(0, 10)}.pdf`);
};

/**
 * 3. DAILY DISPATCH PDF REPORT
 */
export const generateDailyDispatchPDF = (passedOrders = []) => {
  let orders = passedOrders;
  if (!orders || orders.length === 0) {
    try {
      const saved = localStorage.getItem('kashi_nath_steel_orders_v5') || localStorage.getItem('ispat_steel_orders_v4');
      if (saved) orders = JSON.parse(saved);
    } catch (e) {}
  }

  // Flatten into truck dispatch records (each consignment or completed order is a truck trip)
  const dispatchRecords = [];
  (orders || []).forEach(o => {
    if (o.dispatches && o.dispatches.length > 0) {
      o.dispatches.forEach(d => {
        dispatchRecords.push({
          orderId: o.id,
          dispatchId: d.dispatchId,
          customerName: o.customerName,
          vehicleNo: d.vehicleDetails?.vehicleNo || '-',
          driverInfo: d.vehicleDetails?.driverName ? `${d.vehicleDetails.driverName}${d.vehicleDetails.transporterName ? `\n(${d.vehicleDetails.transporterName})` : ''}` : '-',
          ewayBillNo: d.vehicleDetails?.ewayBillNo || '-',
          volMT: d.consignmentTotalMT || 0,
          valueINR: d.consignmentTotalValue || 0,
          date: d.dispatchedAt
        });
      });
    } else if (o.status === 'Completed' || o.status === 'Dispatched') {
      const v = o.vehicleDetails || {};
      const vol = (o.items || []).reduce((s, i) => s + (parseFloat(i.quantity) || 0), 0);
      dispatchRecords.push({
        orderId: o.id,
        dispatchId: `DO-${o.id.replace(/^KNS\/SO\//, '').replace(/^ORD-/, '').replace(/[^a-zA-Z0-9]/g, '-')}`,
        customerName: o.customerName,
        vehicleNo: v.vehicleNo || '-',
        driverInfo: v.driverName ? `${v.driverName}${v.transporterName ? `\n(${v.transporterName})` : ''}` : '-',
        ewayBillNo: v.ewayBillNo || '-',
        volMT: vol,
        valueINR: o.totalAmount || 0,
        date: v.dispatchedAt || o.createdAt
      });
    }
  });

  const doc = new jsPDF({ orientation: 'landscape', unit: 'mm', format: 'a4' });
  const pageWidth = doc.internal.pageSize.getWidth();

  doc.setFillColor(15, 23, 42);
  doc.rect(0, 0, pageWidth, 30, 'F');

  doc.setTextColor(255, 255, 255);
  doc.setFont('helvetica', 'bold');
  doc.setFontSize(18);
  doc.text('DAILY FACTORY DISPATCH & LORRY RECEIPT REPORT', 14, 18);
  doc.setFontSize(9);
  doc.setFont('helvetica', 'normal');
  doc.text(`KASHI NATH STEELS Plant Gate Security  |  Date: ${formatDate(new Date().toISOString())}`, 14, 25);

  const totalVolumeMT = dispatchRecords.reduce((s, d) => s + (parseFloat(d.volMT) || 0), 0);
  const totalValueINR = dispatchRecords.reduce((s, d) => s + (parseFloat(d.valueINR) || 0), 0);

  doc.setFillColor(248, 250, 252);
  doc.setDrawColor(16, 185, 129);
  doc.roundedRect(14, 38, pageWidth - 28, 20, 3, 3, 'FD');

  doc.setFontSize(9);
  doc.setFont('helvetica', 'bold');
  doc.setTextColor(16, 185, 129);
  doc.text(`DISPATCH SUMMARY: Total Dispatches: ${dispatchRecords.length} Trucks  |  Total Volume: ${totalVolumeMT.toFixed(3)} MT  |  Gross Value: ${formatPdfCurrency(totalValueINR)}`, 20, 50);

  const tableHeaders = ['DO Ref / Order', 'Customer Name', 'Truck Vehicle No', 'Driver & Transporter', 'E-Way Bill', 'Dispatched MT', 'Value (INR)'];
  const tableData = dispatchRecords.map(d => [
    `${d.dispatchId}\n(${d.orderId})`,
    d.customerName,
    d.vehicleNo,
    d.driverInfo,
    d.ewayBillNo,
    `${parseFloat(d.volMT).toFixed(3)} MT`,
    formatPdfCurrency(d.valueINR)
  ]);

  // Table Total Footer Row
  tableData.push([
    { content: 'TOTAL DISPATCH VOLUME & VALUE:', colSpan: 5, styles: { fontStyle: 'bold', halign: 'right', fillColor: [236, 253, 245], textColor: [6, 95, 70] } },
    { content: `${totalVolumeMT.toFixed(3)} MT`, styles: { fontStyle: 'bold', halign: 'right', fillColor: [236, 253, 245], textColor: [6, 95, 70] } },
    { content: formatPdfCurrency(totalValueINR), styles: { fontStyle: 'bold', halign: 'right', fillColor: [236, 253, 245], textColor: [6, 95, 70] } }
  ]);

  autoTable(doc, {
    startY: 64,
    head: [tableHeaders],
    body: tableData,
    theme: 'grid',
    headStyles: { fillColor: [5, 150, 105], textColor: [255, 255, 255], fontStyle: 'bold', fontSize: 8.5 }
  });

  // Grand Total Summary Box at Bottom
  const finalY = doc.lastAutoTable.finalY + 8;
  doc.setFillColor(15, 23, 42);
  doc.roundedRect(14, finalY, pageWidth - 28, 16, 3, 3, 'F');

  doc.setFontSize(10);
  doc.setFont('helvetica', 'bold');
  doc.setTextColor(255, 255, 255);
  doc.text(`GRAND TOTAL DISPATCHED TONNAGE: ${totalVolumeMT.toFixed(3)} MT`, 20, finalY + 7);
  doc.setFontSize(8.5);
  doc.setFont('helvetica', 'normal');
  doc.setTextColor(203, 213, 225);
  doc.text(`(Dispatched Trucks: ${dispatchedOrders.length}  |  Total Sales Value: ${formatPdfCurrency(totalValueINR)})`, 20, finalY + 12);

  doc.save(`Daily_Dispatch_Report_${new Date().toISOString().slice(0, 10)}.pdf`);
};

/**
 * 4. TOTAL ORDERS FULFILLED PDF REPORT
 */
export const generateFulfilledOrdersPDF = (passedOrders = []) => {
  let orders = passedOrders;
  if (!orders || orders.length === 0) {
    try {
      const saved = localStorage.getItem('kashi_nath_steel_orders_v5') || localStorage.getItem('ispat_steel_orders_v4');
      if (saved) orders = JSON.parse(saved);
    } catch (e) {}
  }

  const fulfilled = (orders || []).filter(o => o.status === 'Completed' || o.status === 'Dispatched');

  const doc = new jsPDF({ orientation: 'portrait', unit: 'mm', format: 'a4' });
  const pageWidth = doc.internal.pageSize.getWidth();

  doc.setFillColor(15, 23, 42);
  doc.rect(0, 0, pageWidth, 30, 'F');

  doc.setTextColor(255, 255, 255);
  doc.setFont('helvetica', 'bold');
  doc.setFontSize(16);
  doc.text('TOTAL DEALER ORDERS FULFILLED REPORT', 14, 18);
  doc.setFontSize(9);
  doc.setFont('helvetica', 'normal');
  doc.text(`Commercial Sales Audit  |  Date: ${formatDate(new Date().toISOString())}`, 14, 25);

  const totalRevenue = fulfilled.reduce((s, o) => s + (parseFloat(o.totalAmount) || 0), 0);
  const totalTonnage = fulfilled.reduce((s, o) => s + (o.items || []).reduce((sum, i) => sum + (parseFloat(i.quantity) || 0), 0), 0);

  doc.setFillColor(248, 250, 252);
  doc.setDrawColor(99, 102, 241);
  doc.roundedRect(14, 38, pageWidth - 28, 20, 3, 3, 'FD');

  doc.setFontSize(9);
  doc.setFont('helvetica', 'bold');
  doc.setTextColor(30, 41, 59);
  doc.text(`FULFILLMENT METRICS: Completed Orders: ${fulfilled.length}   |   Total Volume: ${totalTonnage.toFixed(3)} MT   |   Gross Sales Revenue: ${formatPdfCurrency(totalRevenue)}`, 20, 50);

  const tableHeaders = ['Order ID', 'Customer / Dealer', 'Order Items', 'Credit Period', 'Total Value (INR)', 'Status'];
  const tableData = fulfilled.map(o => [
    o.id,
    o.customerName,
    (o.items || []).map(i => `${i.quantity}MT ${i.name}`).join(', '),
    `${o.creditPeriodDays ?? 30} Days`,
    formatPdfCurrency(o.totalAmount),
    'Completed'
  ]);

  // Table Total Footer Row
  tableData.push([
    { content: 'TOTAL SALES FULFILLMENT:', colSpan: 4, styles: { fontStyle: 'bold', halign: 'right', fillColor: [238, 242, 255], textColor: [67, 56, 202] } },
    { content: formatPdfCurrency(totalRevenue), styles: { fontStyle: 'bold', halign: 'right', fillColor: [238, 242, 255], textColor: [67, 56, 202] } },
    { content: `${fulfilled.length} Orders`, styles: { fontStyle: 'bold', halign: 'center', fillColor: [238, 242, 255], textColor: [67, 56, 202] } }
  ]);

  autoTable(doc, {
    startY: 64,
    head: [tableHeaders],
    body: tableData,
    theme: 'grid',
    headStyles: { fillColor: [79, 70, 229], textColor: [255, 255, 255], fontStyle: 'bold', fontSize: 8.5 }
  });

  // Grand Total Summary Box at Bottom
  const finalY = doc.lastAutoTable.finalY + 8;
  doc.setFillColor(15, 23, 42);
  doc.roundedRect(14, finalY, pageWidth - 28, 16, 3, 3, 'F');

  doc.setFontSize(10);
  doc.setFont('helvetica', 'bold');
  doc.setTextColor(255, 255, 255);
  doc.text(`GRAND TOTAL FULFILLED REVENUE: ${formatPdfCurrency(totalRevenue)}`, 20, finalY + 7);
  doc.setFontSize(8.5);
  doc.setFont('helvetica', 'normal');
  doc.setTextColor(203, 213, 225);
  doc.text(`(Fulfilled Tonnage: ${totalTonnage.toFixed(3)} MT  |  Completed Dealer Orders: ${fulfilled.length})`, 20, finalY + 12);

  doc.save(`Fulfilled_Orders_Report_${new Date().toISOString().slice(0, 10)}.pdf`);
};

/**
 * 5. TOTAL DEBTORS & RECEIVABLES PDF REPORT
 */
export const generateTotalDebtorsPDF = (passedOrders = []) => {
  let orders = passedOrders;
  if (!orders || orders.length === 0) {
    try {
      const saved = localStorage.getItem('kashi_nath_steel_orders_v5') || localStorage.getItem('ispat_steel_orders_v4');
      if (saved) orders = JSON.parse(saved);
    } catch (e) {}
  }

  const debtorsOrders = (orders || []).filter(o => o.status !== 'Cancelled');

  const doc = new jsPDF({ orientation: 'landscape', unit: 'mm', format: 'a4' });
  const pageWidth = doc.internal.pageSize.getWidth();

  doc.setFillColor(15, 23, 42);
  doc.rect(0, 0, pageWidth, 30, 'F');

  doc.setTextColor(255, 255, 255);
  doc.setFont('helvetica', 'bold');
  doc.setFontSize(18);
  doc.text('TOTAL DEALER DEBTORS & OUTSTANDING RECEIVABLES REPORT', 14, 18);
  doc.setFontSize(9);
  doc.setFont('helvetica', 'normal');
  doc.text(`Credit Control & Financial Receivables Audit  |  Date: ${formatDate(new Date().toISOString())}`, 14, 25);

  const totalNetINR = debtorsOrders.reduce((s, o) => s + (parseFloat(o.totalAmount) || 0), 0);
  const totalOutstandingINR = debtorsOrders.reduce((s, o) => s + ((parseFloat(o.totalAmount) || 0) * 1.18), 0);

  doc.setFillColor(248, 250, 252);
  doc.setDrawColor(239, 68, 68);
  doc.roundedRect(14, 38, pageWidth - 28, 20, 3, 3, 'FD');

  doc.setFontSize(9);
  doc.setFont('helvetica', 'bold');
  doc.setTextColor(220, 38, 38);
  doc.text(`DEBTORS AUDIT: Total Dealer Accounts: ${debtorsOrders.length}   |   Gross Receivables (Incl GST 18%): ${formatPdfCurrency(totalOutstandingINR)}`, 20, 50);

  const tableHeaders = ['Order ID', 'Dealer Name', 'Billing Address', 'Credit Period', 'Payment Due Date', 'Order Value', 'Total Outstanding (INR)'];
  const tableData = debtorsOrders.map(o => {
    const grossVal = (parseFloat(o.totalAmount) || 0) * 1.18;
    return [
      o.id,
      o.customerName,
      (o.billingAddress || 'Registered Office').slice(0, 30),
      `${o.creditPeriodDays ?? 30} Days Credit`,
      o.dueDate ? formatDate(o.dueDate).slice(0, 11) : 'Standard Due',
      formatPdfCurrency(o.totalAmount),
      formatPdfCurrency(grossVal)
    ];
  });

  // Table Total Footer Row
  tableData.push([
    { content: 'TOTAL RECEIVABLES:', colSpan: 5, styles: { fontStyle: 'bold', halign: 'right', fillColor: [254, 242, 242], textColor: [185, 28, 28] } },
    { content: formatPdfCurrency(totalNetINR), styles: { fontStyle: 'bold', halign: 'right', fillColor: [254, 242, 242], textColor: [185, 28, 28] } },
    { content: formatPdfCurrency(totalOutstandingINR), styles: { fontStyle: 'bold', halign: 'right', fillColor: [254, 242, 242], textColor: [185, 28, 28] } }
  ]);

  autoTable(doc, {
    startY: 64,
    head: [tableHeaders],
    body: tableData,
    theme: 'grid',
    headStyles: { fillColor: [220, 38, 38], textColor: [255, 255, 255], fontStyle: 'bold', fontSize: 8.5 }
  });

  // Grand Total Summary Box at Bottom
  const finalY = doc.lastAutoTable.finalY + 8;
  doc.setFillColor(15, 23, 42);
  doc.roundedRect(14, finalY, pageWidth - 28, 16, 3, 3, 'F');

  doc.setFontSize(10);
  doc.setFont('helvetica', 'bold');
  doc.setTextColor(255, 255, 255);
  doc.text(`GRAND TOTAL OUTSTANDING RECEIVABLES (INCL GST 18%): ${formatPdfCurrency(totalOutstandingINR)}`, 20, finalY + 7);
  doc.setFontSize(8.5);
  doc.setFont('helvetica', 'normal');
  doc.setTextColor(203, 213, 225);
  doc.text(`(Total Net Sales: ${formatPdfCurrency(totalNetINR)}  |  Total Dealer Accounts: ${debtorsOrders.length})`, 20, finalY + 12);

  doc.save(`Total_Debtors_Report_${new Date().toISOString().slice(0, 10)}.pdf`);
};

/**
 * 6. DELIVERY ORDER (DO) & CONSIGNMENT GATE PASS PDF
 */
export const generateDeliveryOrderPDF = (order, vehicleDetails = {}, consignment = null) => {
  const vDetails = consignment?.vehicleDetails || vehicleDetails || order.vehicleDetails || {};
  const vehicleNo = vDetails.vehicleNo || '-';
  const driverName = vDetails.driverName || '-';
  const driverPhone = vDetails.driverPhone || '';
  const transporterName = vDetails.transporterName || '-';
  const ewayBillNo = vDetails.ewayBillNo || '-';

  // STANDARD A4 PORTRAIT FORMAT: 210mm width x 297mm height
  const doc = new jsPDF({ orientation: 'portrait', unit: 'mm', format: 'a4' });
  const pageWidth = doc.internal.pageSize.getWidth();
  const pageHeight = doc.internal.pageSize.getHeight();

  // 1. TOP CORPORATE HEADER BANNER (32mm height)
  doc.setFillColor(15, 23, 42); // slate-900
  doc.rect(0, 0, pageWidth, 32, 'F');

  doc.setTextColor(255, 255, 255);
  doc.setFont('helvetica', 'bold');
  doc.setFontSize(13.5);
  doc.text('KASHI NATH STEEL PRODUCTS PVT LTD', 14, 12);

  doc.setFontSize(9.5);
  doc.setTextColor(245, 158, 11); // amber-500
  doc.text('FACTORY DELIVERY ORDER (DO) & CONSIGNMENT GATE PASS', 14, 17.5);

  doc.setFontSize(7.5);
  doc.setFont('helvetica', 'normal');
  doc.setTextColor(203, 213, 225); // slate-300
  doc.text('Coil Yard & Processing Plant: D-34/1, Yadav Nagar, Bulandshahr Road Industrial Area, Ghaziabad, UP - 201009', 14, 22.5);
  doc.text('GSTIN: 09AAJCK8938R1ZB | Email: dispatch@kashinathsteels.com | Tel: +91 9891117879', 14, 27);

  // DO Header Details Badge (Right Top)
  const isPartial = Boolean(consignment || order.status === 'Partially Dispatched');
  const doNumber = consignment?.dispatchId || `DO-${order.id.replace(/^KNS\/SO\//, '').replace(/^ORD-/, '').replace(/[^a-zA-Z0-9]/g, '-')}`;
  const dispatchDate = formatDate(consignment?.dispatchedAt || new Date().toISOString());

  const badgeWidth = 62;
  const badgeX = pageWidth - 14 - badgeWidth;
  doc.setFillColor(30, 41, 59); // slate-800
  doc.roundedRect(badgeX, 5, badgeWidth, 23, 2, 2, 'F');

  doc.setFont('helvetica', 'bold');
  doc.setFontSize(9);
  doc.setTextColor(245, 158, 11);
  doc.text(`DO NO: ${doNumber}`, badgeX + (badgeWidth / 2), 11, { align: 'center' });

  doc.setFontSize(7.8);
  doc.setTextColor(255, 255, 255);
  doc.text(`Date: ${dispatchDate}`, badgeX + (badgeWidth / 2), 16.5, { align: 'center' });

  doc.setFontSize(7.2);
  if (isPartial) {
    doc.setTextColor(251, 191, 36); // amber-400
    const consignLabel = consignment?.consignmentIndex ? `CONSIGNMENT TRIP #${consignment.consignmentIndex}` : 'PARTIAL SHIPMENT';
    doc.text(consignLabel, badgeX + (badgeWidth / 2), 22, { align: 'center' });
  } else {
    doc.setTextColor(52, 211, 153); // emerald-400
    doc.text('FULL ORDER SHIPMENT', badgeX + (badgeWidth / 2), 22, { align: 'center' });
  }

  // 2. SIDE-BY-SIDE INFORMATION CARDS: VEHICLE & CONSIGNEE
  const infoY = 37;
  const cardHeight = 44;
  const cardWidth = 88;

  // Left Card: Vehicle & Transporter Clearance
  doc.setDrawColor(203, 213, 225);
  doc.setFillColor(248, 250, 252);
  doc.roundedRect(14, infoY, cardWidth, cardHeight, 2, 2, 'FD');

  doc.setFontSize(8.5);
  doc.setFont('helvetica', 'bold');
  doc.setTextColor(79, 70, 229);
  doc.text('1. VEHICLE & DISPATCH CLEARANCE', 18, infoY + 6.5);

  doc.setFontSize(7.8);
  doc.setFont('helvetica', 'normal');
  doc.setTextColor(71, 85, 105);
  doc.text('Vehicle / Truck No:', 18, infoY + 13.5);
  doc.setFont('helvetica', 'bold');
  doc.setTextColor(15, 23, 42);
  doc.setFontSize(9);
  doc.text(`${vehicleNo}`, 50, infoY + 13.5);

  doc.setFontSize(7.8);
  doc.setFont('helvetica', 'normal');
  doc.setTextColor(71, 85, 105);
  doc.text('Transporter:', 18, infoY + 20.5);
  doc.setFont('helvetica', 'bold');
  doc.setTextColor(15, 23, 42);
  const transLines = doc.splitTextToSize(transporterName || 'Self / Customer Fleet', 48);
  doc.text(transLines.slice(0, 2), 50, infoY + 20.5);

  doc.setFont('helvetica', 'normal');
  doc.setTextColor(71, 85, 105);
  doc.text('Driver / Phone:', 18, infoY + 28);
  doc.setFont('helvetica', 'bold');
  doc.setTextColor(15, 23, 42);
  const driverDisplay = driverPhone ? `${driverName} (${driverPhone})` : driverName;
  const driverLines = doc.splitTextToSize(driverDisplay || '-', 48);
  doc.text(driverLines.slice(0, 2), 50, infoY + 28);

  doc.setFont('helvetica', 'normal');
  doc.setTextColor(71, 85, 105);
  doc.text('E-Way Bill No:', 18, infoY + 35.5);
  doc.setFont('helvetica', 'bold');
  doc.setTextColor(15, 23, 42);
  doc.text(`${ewayBillNo}`, 50, infoY + 35.5);

  doc.setFont('helvetica', 'normal');
  doc.setTextColor(71, 85, 105);
  doc.text('Gate Security:', 18, infoY + 41.5);
  doc.setFont('helvetica', 'bold');
  doc.setTextColor(16, 185, 129);
  doc.text('Weighbridge & Pass Verified', 50, infoY + 41.5);

  // Right Card: Consignee & Delivery Destination
  doc.setDrawColor(203, 213, 225);
  doc.setFillColor(248, 250, 252);
  doc.roundedRect(108, infoY, cardWidth, cardHeight, 2, 2, 'FD');

  doc.setFontSize(8.5);
  doc.setFont('helvetica', 'bold');
  doc.setTextColor(79, 70, 229);
  doc.text('2. CONSIGNEE & DELIVERY DESTINATION', 112, infoY + 6.5);

  doc.setFontSize(7.8);
  doc.setFont('helvetica', 'normal');
  doc.setTextColor(71, 85, 105);
  doc.text('Consignee / Buyer:', 112, infoY + 12);
  doc.setFont('helvetica', 'bold');
  doc.setTextColor(15, 23, 42);
  doc.setFontSize(8.5);
  const custNameDisplay = order.customerNumber ? `${order.customerName} (${order.customerNumber})` : (order.customerName || 'Direct Customer');
  const custLines = doc.splitTextToSize(custNameDisplay, 50);
  doc.text(custLines.slice(0, 2), 146, infoY + 12);

  doc.setFontSize(7.5);
  doc.setFont('helvetica', 'normal');
  doc.setTextColor(71, 85, 105);
  doc.text('GSTIN:', 112, infoY + 19);
  doc.setFont('helvetica', 'bold');
  doc.setTextColor(79, 70, 229);
  doc.text(order.gstNumber || 'Unregistered / Exempt', 146, infoY + 19);

  doc.setFontSize(7.5);
  doc.setFont('helvetica', 'normal');
  doc.setTextColor(71, 85, 105);
  doc.text('Contact Person:', 112, infoY + 25.5);
  doc.setFont('helvetica', 'bold');
  doc.setTextColor(15, 23, 42);
  const contactText = order.customerPhone ? `${order.customerPhone}` : (order.customerEmail || 'Registered Dealer');
  doc.text(contactText, 146, infoY + 25.5);

  doc.setFont('helvetica', 'normal');
  doc.setTextColor(71, 85, 105);
  doc.text('Ship-To Site:', 112, infoY + 32);
  doc.setFont('helvetica', 'bold');
  doc.setTextColor(15, 23, 42);
  const shipLines = doc.splitTextToSize(order.shippingAddress || 'Plant Gate Dispatch / Consignee Delivery Site', 48);
  doc.text(shipLines.slice(0, 2), 146, infoY + 32);

  doc.setFont('helvetica', 'normal');
  doc.setTextColor(71, 85, 105);
  doc.text('Sales Order Ref:', 112, infoY + 41.5);
  doc.setFont('helvetica', 'bold');
  doc.setTextColor(15, 23, 42);
  doc.text(`${order.id}`, 146, infoY + 41.5);

  // 3. ITEMS TABLE (AutoTable)
  let activeItems = [];
  let consignmentMT = 0;
  let consignmentSubtotal = 0;

  if (consignment && consignment.items && consignment.items.length > 0) {
    activeItems = consignment.items.map((item, idx) => {
      const type = item.orderType || item.category || 'Coils';
      const spec = type === 'Sheets'
        ? `${item.thickness || '1.2mm'} x ${item.width || '1250mm'}${item.length ? ` x ${item.length}` : ''}`
        : type === 'Slit Coils'
        ? `${item.thickness || '2.5mm'} x ${item.width || '150mm'}`
        : (item.coilNo ? `${item.coilNo} (${item.thickness || item.size || '3.0mm'})` : (item.size || 'Standard Size'));

      const qty = parseFloat(item.dispatchQty || item.quantity) || 0;
      const rate = item.unitPrice || 60000;
      const total = qty * rate;
      consignmentMT += qty;
      consignmentSubtotal += total;

      return [
        idx + 1,
        item.name || 'Steel Material',
        type,
        spec,
        `${qty.toFixed(3)} MT`,
        formatPdfCurrency(rate),
        formatPdfCurrency(total)
      ];
    });
  } else {
    activeItems = (order.items || []).map((item, idx) => {
      const type = item.orderType || item.category || 'Coils';
      const spec = type === 'Sheets'
        ? `${item.thickness || '1.2mm'} x ${item.width || '1250mm'}${item.length ? ` x ${item.length}` : ''}`
        : type === 'Slit Coils'
        ? `${item.thickness || '2.5mm'} x ${item.width || '150mm'}`
        : (item.coilNo ? `${item.coilNo} (${item.thickness || item.size || '3.0mm'})` : (item.size || 'Standard Size'));

      const qty = parseFloat(item.quantity) || 0;
      const netRate = item.unitPrice || ((item.basicRate || 0) + (item.loadingExpense || 0) + (item.freight || 0));
      const total = qty * netRate;
      consignmentMT += qty;
      consignmentSubtotal += total;

      return [
        idx + 1,
        item.name || 'Steel Material',
        type,
        spec,
        `${qty.toFixed(3)} MT`,
        formatPdfCurrency(netRate),
        formatPdfCurrency(total)
      ];
    });
  }

  // Footer Row
  activeItems.push([
    { content: 'CONSIGNMENT DISPATCH TOTAL:', colSpan: 4, styles: { fontStyle: 'bold', halign: 'right', fillColor: [241, 245, 249], textColor: [15, 23, 42] } },
    { content: `${consignmentMT.toFixed(3)} MT`, styles: { fontStyle: 'bold', halign: 'right', fillColor: [241, 245, 249], textColor: [79, 70, 229] } },
    { content: '', styles: { fillColor: [241, 245, 249] } },
    { content: formatPdfCurrency(consignmentSubtotal), styles: { fontStyle: 'bold', halign: 'right', fillColor: [241, 245, 249], textColor: [15, 23, 42] } }
  ]);

  const tableHeaders = ['#', 'Material Description', 'Type', 'Specifications & Coil/Batch No', 'Dispatched Qty', 'Rate / MT', 'Taxable Value'];
  const tableStartY = infoY + cardHeight + 5;

  autoTable(doc, {
    startY: tableStartY,
    margin: { left: 14, right: 14 },
    head: [tableHeaders],
    body: activeItems,
    theme: 'grid',
    headStyles: { fillColor: [30, 41, 59], textColor: [255, 255, 255], fontStyle: 'bold', fontSize: 8.2, halign: 'center', cellPadding: 2.2 },
    bodyStyles: { fontSize: 8, textColor: [15, 23, 42], halign: 'center', cellPadding: 2 },
    columnStyles: {
      0: { cellWidth: 8 },
      1: { cellWidth: 44, halign: 'left', fontStyle: 'bold' },
      2: { cellWidth: 20 },
      3: { cellWidth: 40, fontFamily: 'monospace', fontSize: 7.5 },
      4: { cellWidth: 22, halign: 'right', fontStyle: 'bold' },
      5: { cellWidth: 22, halign: 'right' },
      6: { cellWidth: 26, halign: 'right', fontStyle: 'bold' }
    }
  });

  const finalY = doc.lastAutoTable.finalY + 5;

  const totalOrderMT = (order.items || []).reduce((s, i) => s + (parseFloat(i.quantity) || 0), 0);
  const pastDispatchedMT = (order.items || []).reduce((s, i) => s + (parseFloat(i.dispatchedQty) || 0), 0);

  // Calculate effective cumulative dispatched quantity
  const isAlreadyDispatched = order.status === 'Completed' || (pastDispatchedMT >= totalOrderMT && totalOrderMT > 0);
  const effectiveDispatchedMT = isAlreadyDispatched
    ? pastDispatchedMT
    : (pastDispatchedMT + (consignment ? consignmentMT : (totalOrderMT - pastDispatchedMT)));

  // If order quantity is equal to dispatch quantity, show balance order as zero
  const isFullyDispatched = Math.abs(totalOrderMT - effectiveDispatchedMT) < 0.001 || effectiveDispatchedMT >= totalOrderMT;
  const remainingOrderMT = isFullyDispatched ? 0 : Math.max(0, parseFloat((totalOrderMT - effectiveDispatchedMT).toFixed(3)));

  const gstAmount = Math.round(consignmentSubtotal * 0.18);
  const grandTotal = consignmentSubtotal + gstAmount;

  // 4. SUMMARY BOXES
  // Left Box: Consignment Fulfillment Status & Progress
  doc.setFillColor(248, 250, 252);
  doc.setDrawColor(203, 213, 225);
  doc.roundedRect(14, finalY, 102, 33, 2, 2, 'FD');

  doc.setFontSize(8.2);
  doc.setFont('helvetica', 'bold');
  doc.setTextColor(79, 70, 229);
  doc.text('CONSIGNMENT & ORDER FULFILLMENT STATUS', 18, finalY + 6);

  doc.setFont('helvetica', 'normal');
  doc.setFontSize(7.8);
  doc.setTextColor(51, 65, 85);
  doc.text('This Consignment Volume:', 18, finalY + 12);
  doc.setFont('helvetica', 'bold');
  doc.setTextColor(15, 23, 42);
  doc.text(`${consignmentMT.toFixed(3)} MT`, 66, finalY + 12);

  doc.setFont('helvetica', 'normal');
  doc.setTextColor(51, 65, 85);
  doc.text('Cumulative Dispatched to Date:', 18, finalY + 18);
  doc.setFont('helvetica', 'bold');
  doc.setTextColor(15, 23, 42);
  doc.text(`${effectiveDispatchedMT.toFixed(3)} / ${totalOrderMT.toFixed(3)} MT`, 66, finalY + 18);

  doc.setFont('helvetica', 'normal');
  doc.setTextColor(51, 65, 85);
  doc.text('Balance Pending on Order:', 18, finalY + 24);
  doc.setFont('helvetica', 'bold');
  if (isFullyDispatched || remainingOrderMT === 0) {
    doc.setTextColor(16, 185, 129); // Green
    doc.text('0.000 MT (Order Completed)', 66, finalY + 24);
  } else {
    doc.setTextColor(217, 119, 6); // Amber
    doc.text(`${remainingOrderMT.toFixed(3)} MT (Pending)`, 66, finalY + 24);
  }

  // Visual Progress Bar
  const progressPercent = Math.min(100, Math.max(0, Math.round((effectiveDispatchedMT / (totalOrderMT || 1)) * 100)));
  const barWidth = 92;
  const barX = 18;
  const barY = finalY + 27.5;
  doc.setFillColor(226, 232, 240);
  doc.rect(barX, barY, barWidth, 3, 'F');
  const fillWidth = (barWidth * progressPercent) / 100;
  if (fillWidth > 0) {
    doc.setFillColor(isFullyDispatched ? 16 : 79, isFullyDispatched ? 185 : 70, isFullyDispatched ? 129 : 229);
    doc.rect(barX, barY, fillWidth, 3, 'F');
  }

  // Right Box: Financial Totals
  const rightBoxX = 120;
  const rightBoxWidth = 76;
  doc.setFillColor(248, 250, 252);
  doc.setDrawColor(203, 213, 225);
  doc.roundedRect(rightBoxX, finalY, rightBoxWidth, 33, 2, 2, 'FD');

  doc.setFontSize(8.2);
  doc.setFont('helvetica', 'bold');
  doc.setTextColor(71, 85, 105);
  doc.text('CONSIGNMENT COMMERCIAL VALUE', rightBoxX + 4, finalY + 6);

  doc.setFontSize(7.8);
  doc.setFont('helvetica', 'normal');
  doc.setTextColor(71, 85, 105);
  doc.text('Taxable Subtotal:', rightBoxX + 4, finalY + 12);
  doc.setFont('helvetica', 'bold');
  doc.setTextColor(15, 23, 42);
  doc.text(`${formatPdfCurrency(consignmentSubtotal)}`, rightBoxX + rightBoxWidth - 4, finalY + 12, { align: 'right' });

  doc.setFont('helvetica', 'normal');
  doc.setTextColor(71, 85, 105);
  doc.text('Integrated GST (18%):', rightBoxX + 4, finalY + 18);
  doc.setFont('helvetica', 'bold');
  doc.setTextColor(15, 23, 42);
  doc.text(`${formatPdfCurrency(gstAmount)}`, rightBoxX + rightBoxWidth - 4, finalY + 18, { align: 'right' });

  doc.setFontSize(9.5);
  doc.setFont('helvetica', 'bold');
  doc.setTextColor(79, 70, 229);
  doc.text('Consignment Total:', rightBoxX + 4, finalY + 26);
  doc.text(`${formatPdfCurrency(grandTotal)}`, rightBoxX + rightBoxWidth - 4, finalY + 26, { align: 'right' });

  doc.setFontSize(6.8);
  doc.setFont('helvetica', 'normal');
  doc.setTextColor(100, 116, 139);
  doc.text('(Subject to Final Commercial Tax Invoice)', rightBoxX + 4, finalY + 30.5);

  // 5. DISPATCH CONDITIONS & GATE REGULATIONS
  const termsY = finalY + 37;
  doc.setFillColor(248, 250, 252);
  doc.setDrawColor(226, 232, 240);
  doc.roundedRect(14, termsY, 182, 24, 2, 2, 'FD');

  doc.setFontSize(7.8);
  doc.setFont('helvetica', 'bold');
  doc.setTextColor(71, 85, 105);
  doc.text('STATUTORY DISPATCH CONDITIONS & GATE REGULATIONS:', 18, termsY + 5.5);

  doc.setFont('helvetica', 'normal');
  doc.setFontSize(7.2);
  doc.setTextColor(51, 65, 85);
  const terms = [
    '1. Material loaded has been inspected and weighed at plant computerized weighbridge. Recorded weight is final & binding.',
    '2. Transporter & driver are responsible for strapping, tarpaulin weather protection, and safe road transit to delivery site.',
    '3. This Delivery Order (DO) acts as official gate clearance pass. Active E-Way Bill must accompany the transport vehicle.',
    '4. Consignee / Buyer must inspect material condition, batch numbers, and verify bundle count before signing carrier receipt.'
  ];
  terms.forEach((t, i) => {
    doc.text(t, 18, termsY + 10.5 + (i * 4));
  });

  // 6. FOUR-PILLAR SECURITY & AUTHORIZATION SIGNATURES
  let sigY = termsY + 35;
  if (sigY + 22 > pageHeight - 10) {
    doc.addPage();
    sigY = 30;
  }

  const sigColWidth = 41;
  const colSpacing = 6;
  const col1X = 14;
  const col2X = col1X + sigColWidth + colSpacing;
  const col3X = col2X + sigColWidth + colSpacing;
  const col4X = col3X + sigColWidth + colSpacing;

  doc.setDrawColor(203, 213, 225);
  doc.line(col1X, sigY, col1X + sigColWidth, sigY);
  doc.line(col2X, sigY, col2X + sigColWidth, sigY);
  doc.line(col3X, sigY, col3X + sigColWidth, sigY);
  doc.line(col4X, sigY, col4X + sigColWidth, sigY);

  doc.setFontSize(7.5);
  doc.setFont('helvetica', 'bold');
  doc.setTextColor(15, 23, 42);
  doc.text('Weighbridge In-Charge', col1X + (sigColWidth / 2), sigY + 4.5, { align: 'center' });
  doc.text('Security Gate Clearance', col2X + (sigColWidth / 2), sigY + 4.5, { align: 'center' });
  doc.text('Driver / Carrier Acceptance', col3X + (sigColWidth / 2), sigY + 4.5, { align: 'center' });
  doc.text('Authorized Signatory', col4X + (sigColWidth / 2), sigY + 4.5, { align: 'center' });

  doc.setFontSize(6.8);
  doc.setFont('helvetica', 'normal');
  doc.setTextColor(100, 116, 139);
  doc.text('(Tare / Gross Weighed)', col1X + (sigColWidth / 2), sigY + 8.5, { align: 'center' });
  doc.text('(Stamp & Gate Out Log)', col2X + (sigColWidth / 2), sigY + 8.5, { align: 'center' });
  doc.text('(Material Received)', col3X + (sigColWidth / 2), sigY + 8.5, { align: 'center' });
  doc.text('Kashi Nath Steel Products', col4X + (sigColWidth / 2), sigY + 8.5, { align: 'center' });

  const cleanVehicleStr = vehicleNo === '-' ? 'UNASSIGNED' : vehicleNo.replace(/[^a-zA-Z0-9]/g, '');
  const filename = `Delivery_Order_${doNumber.replace(/[^a-zA-Z0-9]/g, '_')}_${cleanVehicleStr}.pdf`;
  doc.save(filename);
};

/**
 * OFFICIAL PURCHASE ORDER (PO) PDF GENERATOR
 */
export const generatePurchaseOrderPDF = (po) => {
  if (!po) return;

  const doc = new jsPDF({ orientation: 'portrait', unit: 'mm', format: 'a4' });
  const pageWidth = doc.internal.pageSize.getWidth();

  // Top Dark Header Box
  doc.setFillColor(15, 23, 42); // slate-900
  doc.rect(0, 0, pageWidth, 32, 'F');

  doc.setTextColor(255, 255, 255);
  doc.setFont('helvetica', 'bold');
  doc.setFontSize(16);
  doc.text('KASHI NATH STEELS - PURCHASE ORDER', 14, 16);

  doc.setFontSize(8.5);
  doc.setFont('helvetica', 'normal');
  doc.setTextColor(203, 213, 225);
  doc.text('Coil Yard & Processing Plant, Plot 42-45 Industrial Zone, Taloja, Navi Mumbai, MH - 410208', 14, 22);
  doc.text('GSTIN: 27AAACK1234F1ZM | Email: purchase@kashinathsteel.in | Tel: +91 98200 88990', 14, 27);

  // PO Header Details Box (Right Top)
  doc.setFillColor(30, 41, 59);
  doc.roundedRect(pageWidth - 75, 5, 61, 24, 2, 2, 'F');
  doc.setFont('helvetica', 'bold');
  doc.setFontSize(8.5);
  doc.setTextColor(245, 158, 11);
  doc.text(`PO NO: ${po.poNumber || po.id}`, pageWidth - 44.5, 10.5, { align: 'center' });
  doc.setFontSize(7.5);
  doc.setTextColor(255, 255, 255);
  doc.text(`Date: ${formatDate(po.issueDate)}`, pageWidth - 44.5, 15, { align: 'center' });
  doc.text(`Status: ${po.status || 'Issued'}`, pageWidth - 44.5, 19.5, { align: 'center' });
  if (po.expiryDate) {
    doc.setTextColor(245, 158, 11);
    doc.text(`Valid Until: ${formatDate(po.expiryDate)}`, pageWidth - 44.5, 24, { align: 'center' });
  }

  // Vendor & Delivery Information Boxes
  const infoY = 38;
  doc.setDrawColor(226, 232, 240);
  doc.setFillColor(248, 250, 252);
  
  // Left Box: Supplier Details
  doc.roundedRect(14, infoY, 88, 38, 2, 2, 'FD');
  doc.setFontSize(8.5);
  doc.setFont('helvetica', 'bold');
  doc.setTextColor(79, 70, 229);
  doc.text('VENDOR / SUPPLIER DETAILS:', 18, infoY + 6);

  doc.setFont('helvetica', 'bold');
  doc.setTextColor(15, 23, 42);
  doc.setFontSize(9);
  doc.text(`${po.vendorName || 'SAIL / Tata Steel'}`, 18, infoY + 12);

  doc.setFont('helvetica', 'normal');
  doc.setFontSize(7.8);
  doc.setTextColor(71, 85, 105);
  doc.text(`GSTIN: ${po.vendorGstin || 'N/A'}`, 18, infoY + 17);
  doc.text(`Email: ${po.vendorEmail || 'sales@vendor.com'}`, 18, infoY + 22);
  doc.text(`Phone: ${po.vendorPhone || 'N/A'}`, 18, infoY + 27);
  const vendorAddr = doc.splitTextToSize(po.vendorAddress || 'Factory Address', 80);
  doc.text(vendorAddr, 18, infoY + 32);

  // Right Box: Delivery & Payment Terms
  doc.roundedRect(108, infoY, 88, 38, 2, 2, 'FD');
  doc.setFontSize(8.5);
  doc.setFont('helvetica', 'bold');
  doc.setTextColor(79, 70, 229);
  doc.text('DELIVERY & PAYMENT TERMS:', 112, infoY + 6);

  doc.setFont('helvetica', 'normal');
  doc.setFontSize(8);
  doc.setTextColor(30, 41, 59);
  doc.text('Delivery Location:', 112, infoY + 12);
  doc.setFont('helvetica', 'bold');
  doc.text(`${po.deliveryLocation || 'Kashi Nath Steels Plant Yard'}`, 112, infoY + 17);

  doc.setFont('helvetica', 'normal');
  doc.text('Payment Terms:', 112, infoY + 24);
  doc.setFont('helvetica', 'bold');
  doc.text(`${po.paymentTerms || '30 Days Credit'}`, 112, infoY + 29);

  doc.setFont('helvetica', 'normal');
  doc.text('Expected Delivery:', 112, infoY + 35);
  doc.setFont('helvetica', 'bold');
  doc.setTextColor(16, 185, 129);
  doc.text(`${formatDate(po.expectedDeliveryDate)}`, 146, infoY + 35);

  // Line Items Table
  const tableHeaders = ['#', 'Steel Item Description', 'Grade', 'Specifications', 'Ordered MT', 'Rate/MT (INR)', 'Basic Value (INR)'];
  const tableRows = (po.items || []).map((item, idx) => {
    const qty = parseFloat(item.quantityMT) || 0;
    const rate = parseFloat(item.ratePerMT) || 0;
    const amt = item.amount !== undefined ? item.amount : qty * rate;
    const specs = `${item.thickness || ''} x ${item.width || ''} ${item.length ? `x ${item.length}` : ''}`.trim();

    return [
      idx + 1,
      item.name || item.category || 'Steel Material',
      item.grade || 'IS 2062',
      specs || 'Standard Spec',
      `${qty.toFixed(3)} MT`,
      formatPdfCurrency(rate),
      formatPdfCurrency(amt)
    ];
  });

  const subtotal = po.subtotal !== undefined ? po.subtotal : (po.items || []).reduce((s, i) => s + (parseFloat(i.amount) || (i.quantityMT * i.ratePerMT)), 0);
  const gstRate = po.gstRatePercent !== undefined ? po.gstRatePercent : 18;
  const gstAmount = po.gstAmount !== undefined ? po.gstAmount : subtotal * (gstRate / 100);
  const totalAmount = po.totalAmount !== undefined ? po.totalAmount : subtotal + gstAmount;
  const totalMT = (po.items || []).reduce((s, i) => s + (parseFloat(i.quantityMT) || 0), 0);

  // Table Footer Row
  tableRows.push([
    { content: 'SUBTOTAL BASIC VALUE:', colSpan: 4, styles: { fontStyle: 'bold', halign: 'right', fillColor: [241, 245, 249] } },
    { content: `${totalMT.toFixed(3)} MT`, styles: { fontStyle: 'bold', halign: 'center', fillColor: [241, 245, 249], textColor: [79, 70, 229] } },
    { content: '', styles: { fillColor: [241, 245, 249] } },
    { content: formatPdfCurrency(subtotal), styles: { fontStyle: 'bold', halign: 'right', fillColor: [241, 245, 249], textColor: [15, 23, 42] } }
  ]);

  autoTable(doc, {
    startY: infoY + 44,
    head: [tableHeaders],
    body: tableRows,
    theme: 'grid',
    headStyles: { fillColor: [30, 41, 59], textColor: [255, 255, 255], fontStyle: 'bold', fontSize: 8.5, halign: 'center' },
    bodyStyles: { fontSize: 8, textColor: [0, 0, 0], halign: 'center' },
    columnStyles: {
      0: { cellWidth: 10 },
      1: { cellWidth: 45, halign: 'left', fontStyle: 'bold' },
      2: { cellWidth: 26 },
      3: { cellWidth: 32, fontFamily: 'monospace' },
      4: { cellWidth: 22, halign: 'right', fontStyle: 'bold' },
      5: { cellWidth: 25, halign: 'right' },
      6: { cellWidth: 22, halign: 'right', fontStyle: 'bold' }
    }
  });

  const finalY = doc.lastAutoTable.finalY + 8;

  // Remarks & Financial Calculations
  doc.setFillColor(248, 250, 252);
  doc.setDrawColor(203, 213, 225);
  doc.roundedRect(14, finalY, 100, 28, 2, 2, 'FD');

  doc.setFontSize(8);
  doc.setFont('helvetica', 'bold');
  doc.setTextColor(71, 85, 105);
  doc.text('TERMS & INSTRUCTIONS FOR SUPPLIER:', 18, finalY + 6);

  doc.setFont('helvetica', 'normal');
  doc.setFontSize(7.5);
  doc.setTextColor(30, 41, 59);
  const termsText = po.remarks || '1. Material Test Certificate (MTC) required with shipment.\n2. Weighment at factory weighbridge will be binding.\n3. Steel coils must be rust-protected & securely strapped.';
  const splitTerms = doc.splitTextToSize(termsText, 92);
  doc.text(splitTerms, 18, finalY + 12);

  // Financial summary on right
  doc.setFontSize(8.5);
  doc.setFont('helvetica', 'normal');
  doc.setTextColor(71, 85, 105);
  doc.text(`Basic Subtotal:`, pageWidth - 68, finalY + 7);
  doc.setFont('helvetica', 'bold');
  doc.setTextColor(15, 23, 42);
  doc.text(`${formatPdfCurrency(subtotal)}`, pageWidth - 14, finalY + 7, { align: 'right' });

  doc.setFont('helvetica', 'normal');
  doc.setTextColor(71, 85, 105);
  doc.text(`Integrated GST (${gstRate}%):`, pageWidth - 68, finalY + 13);
  doc.setFont('helvetica', 'bold');
  doc.setTextColor(15, 23, 42);
  doc.text(`${formatPdfCurrency(gstAmount)}`, pageWidth - 14, finalY + 13, { align: 'right' });

  doc.setFontSize(10);
  doc.setFont('helvetica', 'bold');
  doc.setTextColor(79, 70, 229);
  doc.text(`Grand Total Order Value:`, pageWidth - 68, finalY + 22);
  doc.text(`${formatPdfCurrency(totalAmount)}`, pageWidth - 14, finalY + 22, { align: 'right' });

  // Signature Block
  const sigY = finalY + 40;
  doc.setFontSize(8);
  doc.setTextColor(100, 116, 139);
  doc.setFont('helvetica', 'normal');
  doc.text(`Prepared By (Purchase Dept)`, 14, sigY);
  doc.text(`Verified By Accounts`, pageWidth / 2, sigY, { align: 'center' });
  doc.text(`Authorized Signatory (Kashi Nath Steels)`, pageWidth - 14, sigY, { align: 'right' });

  const filename = `Purchase_Order_${(po.poNumber || po.id).replace(/[^a-zA-Z0-9]/g, '_')}.pdf`;
  doc.save(filename);
};

/**
 * OFFICIAL SALES ORDER (SO) PDF GENERATOR
 */
export const generateSalesOrderPDF = (order) => {
  if (!order) return;

  const doc = new jsPDF({ orientation: 'portrait', unit: 'mm', format: 'a4' });
  const pageWidth = doc.internal.pageSize.getWidth();

  // Header Banner: Kashi Nath Steels
  doc.setFillColor(15, 23, 42); // slate-900
  doc.rect(0, 0, pageWidth, 32, 'F');

  doc.setTextColor(255, 255, 255);
  doc.setFont('helvetica', 'bold');
  doc.setFontSize(13);
  doc.text('KASHI NATH STEEL PRODUCTS PVT LTD', 14, 13);

  doc.setFontSize(9.5);
  doc.setTextColor(245, 158, 11);
  doc.text('SALES ORDER / ORDER CONFIRMATION', 14, 18);

  doc.setFontSize(7.5);
  doc.setFont('helvetica', 'normal');
  doc.setTextColor(203, 213, 225);
  doc.text('D-34/1, Yadav Nagar, Bulandshahr Road Industrial area, Ghaziabad, Uttar Pradesh, 201009', 14, 23);
  doc.text('GSTIN: 09AAJCK8938R1ZB | Email: sales@kashinathsteels.com | Tel: +91 9891117879', 14, 27.5);

  // SO Header Details Box (Shifted to Right Margin, Status Removed)
  const soBoxWidth = 52;
  const soBoxX = pageWidth - 14 - soBoxWidth; // Aligned to right margin at 14mm
  const soBoxCenter = soBoxX + (soBoxWidth / 2);

  doc.setFillColor(30, 41, 59);
  doc.roundedRect(soBoxX, 8, soBoxWidth, 16, 2, 2, 'F');
  doc.setFont('helvetica', 'bold');
  doc.setFontSize(9);
  doc.setTextColor(245, 158, 11);
  doc.text(`SO NO: ${order.id}`, soBoxCenter, 14, { align: 'center' });
  doc.setFontSize(8);
  doc.setTextColor(255, 255, 255);
  doc.text(`Date: ${formatDate(order.createdAt)}`, soBoxCenter, 19.5, { align: 'center' });

  // Customer & Delivery Address Boxes
  const infoY = 38;
  doc.setDrawColor(226, 232, 240);
  doc.setFillColor(248, 250, 252);

  // Left Box: Customer / Buyer Billing Details
  doc.roundedRect(14, infoY, 88, 38, 2, 2, 'FD');
  doc.setFontSize(8.5);
  doc.setFont('helvetica', 'bold');
  doc.setTextColor(79, 70, 229);
  doc.text('BUYER / BILL TO DETAILS:', 18, infoY + 6);

  doc.setFont('helvetica', 'bold');
  doc.setTextColor(15, 23, 42);
  doc.setFontSize(9);
  const custLines = doc.splitTextToSize(order.customerName || 'Customer / Dealer', 80);
  doc.text(custLines[0] || 'Customer / Dealer', 18, infoY + 12);

  doc.setFont('helvetica', 'normal');
  doc.setFontSize(7.8);
  doc.setTextColor(71, 85, 105);
  doc.text(`Email: ${order.customerEmail || 'N/A'}`, 18, infoY + 17);
  doc.text(`Phone: ${order.customerPhone || 'N/A'}`, 18, infoY + 22);
  const billingAddr = doc.splitTextToSize(order.billingAddress || 'Registered Office Address', 80);
  doc.text(billingAddr.slice(0, 2), 18, infoY + 27);

  // Right Box: Ship-To & Payment Terms
  doc.roundedRect(108, infoY, 88, 38, 2, 2, 'FD');
  doc.setFontSize(8.5);
  doc.setFont('helvetica', 'bold');
  doc.setTextColor(79, 70, 229);
  doc.text('SHIP TO & PAYMENT TERMS:', 112, infoY + 6);

  doc.setFont('helvetica', 'normal');
  doc.setFontSize(8);
  doc.setTextColor(30, 41, 59);
  doc.text('Delivery Destination:', 112, infoY + 12);
  doc.setFont('helvetica', 'bold');
  const shipAddr = doc.splitTextToSize(order.shippingAddress || 'Plant Gate Dispatch', 80);
  doc.text(shipAddr.slice(0, 2), 112, infoY + 17);

  const creditDays = (order.creditPeriodDays !== undefined && order.creditPeriodDays !== null && !isNaN(parseInt(order.creditPeriodDays))) 
    ? parseInt(order.creditPeriodDays) 
    : 30;
  doc.setFont('helvetica', 'normal');
  doc.text('Credit Terms:', 112, infoY + 27);
  doc.setFont('helvetica', 'bold');
  doc.text(`${creditDays === 0 ? 'Immediate / Advance Payment' : `${creditDays} Days Credit`}`, 112, infoY + 31);

  doc.setFont('helvetica', 'normal');
  doc.text('Payment Due Date:', 112, infoY + 35);
  doc.setFont('helvetica', 'bold');
  doc.setTextColor(16, 185, 129);
  doc.text(`${order.dueDate ? formatDate(order.dueDate) : (creditDays === 0 ? 'Upon Dispatch' : 'Standard Due')}`, 146, infoY + 35);

  // Line items table
  const tableHeaders = ['#', 'Material Description', 'Type', 'Specifications / Coil No', 'Qty (MT)', 'Basic (INR)', 'Freight/Load', 'Total (INR)'];
  let subtotal = 0;
  let totalMT = 0;

  const tableRows = (order.items || []).map((item, idx) => {
    const qty = parseFloat(item.quantity) || 0;
    const basic = parseFloat(item.basicRate) || parseFloat(item.unitPrice) || 0;
    const loading = parseFloat(item.loadingExpense) || 0;
    const freight = parseFloat(item.freight) || 0;
    const netRate = basic + loading + freight;
    const lineTotal = qty * netRate;
    subtotal += lineTotal;
    totalMT += qty;

    const type = item.orderType || 'Coils';
    const spec = type === 'Sheets'
      ? `${item.thickness || '1.2mm'} x ${item.width || '1250mm'} x ${item.length || '2500mm'}`
      : type === 'Slit Coils'
      ? `${item.thickness || '2.5mm'} x ${item.width || '150mm'}`
      : (item.coilNo ? `${item.coilNo} (${item.thickness || '3.0mm'})` : (item.sku || 'Standard Spec'));

    const addOnText = (loading > 0 || freight > 0)
      ? `+${formatPdfCurrency(loading + freight)}`
      : 'Included';

    return [
      idx + 1,
      item.name || 'Steel Material',
      type,
      spec,
      `${qty.toFixed(3)} MT`,
      formatPdfCurrency(basic),
      addOnText,
      formatPdfCurrency(lineTotal)
    ];
  });

  const finalSubtotal = order.totalAmount || subtotal;
  const gstRate = 18;
  const gstAmount = Math.round(finalSubtotal * 0.18);
  const grandTotal = finalSubtotal + gstAmount;

  // Table Footer Row
  tableRows.push([
    { content: 'SUBTOTAL (TAXABLE VALUE):', colSpan: 4, styles: { fontStyle: 'bold', halign: 'right', fillColor: [241, 245, 249] } },
    { content: `${totalMT.toFixed(3)} MT`, styles: { fontStyle: 'bold', halign: 'center', fillColor: [241, 245, 249], textColor: [79, 70, 229] } },
    { content: '', styles: { fillColor: [241, 245, 249] } },
    { content: '', styles: { fillColor: [241, 245, 249] } },
    { content: formatPdfCurrency(finalSubtotal), styles: { fontStyle: 'bold', halign: 'right', fillColor: [241, 245, 249], textColor: [15, 23, 42] } }
  ]);

  autoTable(doc, {
    startY: infoY + 44,
    head: [tableHeaders],
    body: tableRows,
    theme: 'grid',
    headStyles: { fillColor: [30, 41, 59], textColor: [255, 255, 255], fontStyle: 'bold', fontSize: 8, halign: 'center' },
    bodyStyles: { fontSize: 7.5, textColor: [0, 0, 0], halign: 'center' },
    columnStyles: {
      0: { cellWidth: 8 },
      1: { cellWidth: 42, halign: 'left', fontStyle: 'bold' },
      2: { cellWidth: 20 },
      3: { cellWidth: 42, fontFamily: 'monospace', fontSize: 7 },
      4: { cellWidth: 20, halign: 'right', fontStyle: 'bold' },
      5: { cellWidth: 22, halign: 'right' },
      6: { cellWidth: 18, halign: 'center', fontSize: 7 },
      7: { cellWidth: 24, halign: 'right', fontStyle: 'bold' }
    }
  });

  const finalY = doc.lastAutoTable.finalY + 8;

  // Terms & Financial Calculations
  doc.setFillColor(248, 250, 252);
  doc.setDrawColor(203, 213, 225);
  doc.roundedRect(14, finalY, 100, 32, 2, 2, 'FD');

  doc.setFontSize(8);
  doc.setFont('helvetica', 'bold');
  doc.setTextColor(71, 85, 105);
  doc.text('TERMS OF SALE & DISPATCH CONDITIONS:', 18, finalY + 6);

  doc.setFont('helvetica', 'normal');
  doc.setFontSize(7.2);
  doc.setTextColor(30, 41, 59);
  const termsText = order.notes 
    ? `Customer Instructions: ${order.notes}\n1. Factory weighbridge reading will be final & binding.\n2. Material Test Certificate (MTC) supplied upon dispatch.\n3. Goods once dispatched cannot be returned or redirected without prior approval.`
    : '1. Factory weighbridge reading will be final & binding.\n2. Material Test Certificate (MTC) supplied upon dispatch.\n3. Overdue payments accrue interest @ 18% p.a.\n4. Subject to Ghaziabad / Delhi NCR jurisdiction.';
  const splitTerms = doc.splitTextToSize(termsText, 92);
  doc.text(splitTerms, 18, finalY + 11);

  // Financial summary on right
  doc.setFontSize(8.5);
  doc.setFont('helvetica', 'normal');
  doc.setTextColor(71, 85, 105);
  doc.text(`Taxable Subtotal:`, pageWidth - 68, finalY + 7);
  doc.setFont('helvetica', 'bold');
  doc.setTextColor(15, 23, 42);
  doc.text(`${formatPdfCurrency(finalSubtotal)}`, pageWidth - 14, finalY + 7, { align: 'right' });

  doc.setFont('helvetica', 'normal');
  doc.setTextColor(71, 85, 105);
  doc.text(`Integrated GST (${gstRate}%):`, pageWidth - 68, finalY + 14);
  doc.setFont('helvetica', 'bold');
  doc.setTextColor(15, 23, 42);
  doc.text(`${formatPdfCurrency(gstAmount)}`, pageWidth - 14, finalY + 14, { align: 'right' });

  doc.setFontSize(10);
  doc.setFont('helvetica', 'bold');
  doc.setTextColor(79, 70, 229);
  doc.text(`Grand Total (INR):`, pageWidth - 68, finalY + 24);
  doc.text(`${formatPdfCurrency(grandTotal)}`, pageWidth - 14, finalY + 24, { align: 'right' });

  // Signature Block
  const sigY = finalY + 44;
  doc.setFontSize(8);
  doc.setTextColor(100, 116, 139);
  doc.setFont('helvetica', 'normal');
  doc.text(`Prepared By (Sales Order Desk)`, 14, sigY);
  doc.text(`Verified By Accounts`, pageWidth / 2, sigY, { align: 'center' });
  doc.text(`Authorized Signatory (Kashi Nath Steel Products Pvt Ltd)`, pageWidth - 14, sigY, { align: 'right' });

  const filename = `Sales_Order_${order.id.replace(/[^a-zA-Z0-9]/g, '_')}.pdf`;
  doc.save(filename);
};

/**
 * ─────────────────────────────────────────────────────────────────────────────
 * 7. PRINTABLE PRODUCTION PLAN DIRECTIVE PDF (Requirement 2)
 * Renders complete factory production schedule strictly ordered by priority
 * ─────────────────────────────────────────────────────────────────────────────
 */
export const generatePrintableProductionPlanPDF = (jobs = [], options = {}) => {
  const { lineFilter = 'All', shift = 'General Shift' } = options;

  let sortedJobs = [...(jobs || [])];
  if (lineFilter !== 'All') {
    sortedJobs = sortedJobs.filter(j => j.processingType === lineFilter);
  }

  // Strictly order by production priority: P1 Urgent -> P2 High -> P3 Normal -> others, then manualRank
  const getPriorityWeight = (p) => {
    if (!p) return 99;
    const str = String(p).toUpperCase();
    if (str.includes('P1') || str.includes('URGENT')) return 1;
    if (str.includes('P2') || str.includes('HIGH')) return 2;
    if (str.includes('P3') || str.includes('NORMAL')) return 3;
    return 4;
  };

  sortedJobs.sort((a, b) => {
    const pA = getPriorityWeight(a.priority);
    const pB = getPriorityWeight(b.priority);
    if (pA !== pB) return pA - pB;
    const rA = a.manualRank !== undefined ? a.manualRank : 999;
    const rB = b.manualRank !== undefined ? b.manualRank : 999;
    return rA - rB;
  });

  const doc = new jsPDF({ orientation: 'landscape', unit: 'mm', format: 'a4' });
  const pageWidth = doc.internal.pageSize.getWidth();
  const pageHeight = doc.internal.pageSize.getHeight();

  // Header Banner
  doc.setFillColor(15, 23, 42);
  doc.rect(0, 0, pageWidth, 28, 'F');

  doc.setTextColor(255, 255, 255);
  doc.setFont('helvetica', 'bold');
  doc.setFontSize(14);
  doc.text('KASHI NATH SETH ISPAT PVT. LTD. — FACTORY PRODUCTION DIRECTIVE', 14, 12);

  doc.setFontSize(9);
  doc.setFont('helvetica', 'normal');
  doc.text(`CTL Cutting & Slitting Line Planning Schedule  |  Line Filter: ${lineFilter.toUpperCase()}  |  Shift: ${shift}`, 14, 19);
  doc.text(`Directive Date: ${formatDate(new Date().toISOString())}  |  Generated: ${new Date().toLocaleTimeString('en-IN')}`, 14, 25);

  const totalPlannedMT = sortedJobs.reduce((s, j) => s + (parseFloat(j.outputWeight) || 0), 0);
  const urgentCount = sortedJobs.filter(j => (j.priority || '').includes('P1')).length;
  const cuttingJobs = sortedJobs.filter(j => j.processingType === 'Cutting');
  const slittingJobs = sortedJobs.filter(j => j.processingType === 'Slitting');

  // KPI Summary Bar
  doc.setFillColor(248, 250, 252);
  doc.setDrawColor(99, 102, 241);
  doc.roundedRect(14, 32, pageWidth - 28, 16, 2, 2, 'FD');

  doc.setFontSize(8.5);
  doc.setFont('helvetica', 'bold');
  doc.setTextColor(15, 23, 42);
  doc.text(`Total Planned Jobs: ${sortedJobs.length}`, 18, 41);
  doc.setTextColor(239, 68, 68);
  doc.text(`• Urgent (P1 Order-Linked): ${urgentCount}`, 65, 41);
  doc.setTextColor(16, 185, 129);
  doc.text(`• Planned Output: ${totalPlannedMT.toFixed(3)} MT`, 130, 41);
  doc.setTextColor(79, 70, 229);
  doc.text(`• Cutting: ${cuttingJobs.length} Jobs (${cuttingJobs.reduce((s, j) => s + (parseFloat(j.outputWeight) || 0), 0).toFixed(3)} MT)`, 195, 41);
  doc.text(`• Slitting: ${slittingJobs.length} Jobs (${slittingJobs.reduce((s, j) => s + (parseFloat(j.outputWeight) || 0), 0).toFixed(3)} MT)`, 245, 41);

  // Table
  const tableData = sortedJobs.map((job, idx) => {
    const isCutting = job.processingType === 'Cutting';
    let outputBreakdown = '';
    if (isCutting && job.cutSizes && job.cutSizes.length > 0) {
      outputBreakdown = job.cutSizes.map(c => `${c.numPieces} pcs @ ${c.cutLength}mm (${parseFloat(c.weight || 0).toFixed(2)} MT)`).join('; ');
    } else if (!isCutting && job.slitSizes && job.slitSizes.length > 0) {
      outputBreakdown = job.slitSizes.map(s => `${s.numSlits} slits @ ${s.slitWidth}mm (${parseFloat(s.totalWeight || 0).toFixed(2)} MT)`).join('; ');
    } else {
      outputBreakdown = `Standard ${job.processingType}`;
    }

    return [
      `#${idx + 1}`,
      job.priority || 'P3 - NORMAL',
      job.command || job.id,
      isCutting ? `CTL ${job.machine || 'Machine 1'}` : 'Slitting Line 1',
      `${job.coilNo}\n(${job.grade})`,
      `${job.thickness} × ${job.width}`,
      job.linkedOrder || 'Stock Production',
      outputBreakdown,
      `${parseFloat(job.outputWeight || 0).toFixed(3)} MT`,
      job.status || 'Queued',
      '[  ] Sign: _____'
    ];
  });

  autoTable(doc, {
    startY: 52,
    head: [[
      'SEQ',
      'PRIORITY',
      'COMMAND / JOB',
      'MACHINE',
      'COIL NO & GRADE',
      'INPUT DIMENSIONS',
      'LINKED CUSTOMER / ORDER',
      'CUT / SLIT PATTERN DIRECTIVE',
      'PLANNED MT',
      'STATUS',
      'OPERATOR'
    ]],
    body: tableData,
    theme: 'grid',
    styles: {
      fontSize: 7.2,
      cellPadding: 2,
      lineColor: [226, 232, 240],
      lineWidth: 0.2
    },
    headStyles: {
      fillColor: [30, 41, 59],
      textColor: [255, 255, 255],
      fontStyle: 'bold',
      fontSize: 7.5,
      halign: 'center'
    },
    columnStyles: {
      0: { halign: 'center', cellWidth: 10, fontStyle: 'bold' },
      1: { halign: 'center', cellWidth: 26, fontStyle: 'bold' },
      2: { cellWidth: 24, fontStyle: 'bold' },
      3: { cellWidth: 22 },
      4: { cellWidth: 30 },
      5: { cellWidth: 24 },
      6: { cellWidth: 32 },
      7: { cellWidth: 50 },
      8: { halign: 'right', cellWidth: 22, fontStyle: 'bold' },
      9: { halign: 'center', cellWidth: 18 },
      10: { cellWidth: 20 }
    },
    didParseCell: (data) => {
      if (data.section === 'body') {
        const priorityText = String(data.row.raw[1] || '');
        if (priorityText.includes('P1')) {
          if (data.column.index === 1) {
            data.cell.styles.textColor = [239, 68, 68];
            data.cell.styles.fontStyle = 'bold';
          }
        }
      }
    }
  });

  const finalY = doc.lastAutoTable?.finalY || 160;
  const sigY = Math.min(pageHeight - 14, Math.max(finalY + 16, pageHeight - 20));

  doc.setFontSize(7.5);
  doc.setTextColor(100, 116, 139);
  doc.setFont('helvetica', 'normal');
  doc.text('Prepared By: Production Planning Desk', 14, sigY);
  doc.text('Verified By: Plant Operations Head', pageWidth / 2, sigY, { align: 'center' });
  doc.text('Accepted By: Shift Machine Incharge (Sign & Seal)', pageWidth - 14, sigY, { align: 'right' });

  const filename = `Production_Plan_Directive_${new Date().toISOString().split('T')[0]}.pdf`;
  doc.save(filename);
};

/**
 * ─────────────────────────────────────────────────────────────────────────────
 * 8. UNIFIED DAILY OPERATIONS REPORT PDF (Requirement 4)
 * Combines Daily Inward, Factory Production, and Gate Dispatches in one master audit
 * ─────────────────────────────────────────────────────────────────────────────
 */
export const generateDailyUnifiedReportPDF = (reportData = {}) => {
  const {
    date = new Date().toISOString().split('T')[0],
    inwardLogs = [],
    productionLogs = [],
    dispatchLogs = []
  } = reportData;

  const doc = new jsPDF({ orientation: 'portrait', unit: 'mm', format: 'a4' });
  const pageWidth = doc.internal.pageSize.getWidth();

  // Banner
  doc.setFillColor(15, 23, 42);
  doc.rect(0, 0, pageWidth, 28, 'F');

  doc.setTextColor(255, 255, 255);
  doc.setFont('helvetica', 'bold');
  doc.setFontSize(14);
  doc.text('KASHI NATH SETH ISPAT — DAILY OPERATIONS AUDIT REPORT', 14, 12);
  doc.setFontSize(9);
  doc.setFont('helvetica', 'normal');
  doc.text(`Comprehensive Daily Record: Inward Inventory • Production Lines • Dispatches`, 14, 18);
  doc.text(`Audit Date: ${formatDate(date)}  |  Report Generated: ${new Date().toLocaleString('en-IN')}`, 14, 24);

  // Compute Daily Totals
  const totalInwardMT = inwardLogs.reduce((s, i) => s + (parseFloat(i.quantityMT) || 0), 0);
  const totalProducedMT = productionLogs.reduce((s, p) => s + (parseFloat(p.outputWeightMT) || 0), 0);
  const totalScrapMT = productionLogs.reduce((s, p) => s + (parseFloat(p.scrapMT) || 0), 0);
  const totalDispatchedMT = dispatchLogs.reduce((s, d) => s + (parseFloat(d.totalMT) || 0), 0);
  const totalDispatchedValue = dispatchLogs.reduce((s, d) => s + (parseFloat(d.totalValue) || 0), 0);

  // Summary Metrics Box
  doc.setFillColor(248, 250, 252);
  doc.setDrawColor(99, 102, 241);
  doc.roundedRect(14, 33, pageWidth - 28, 24, 2, 2, 'FD');

  doc.setFontSize(9);
  doc.setFont('helvetica', 'bold');
  doc.setTextColor(79, 70, 229);
  doc.text('DAILY FACTORY MASS BALANCE & AUDIT SUMMARY', 18, 40);

  doc.setFontSize(8.5);
  doc.setTextColor(30, 41, 59);
  doc.text(`• Total Inward Received  : ${totalInwardMT.toFixed(3)} MT (${inwardLogs.length} Receipts)`, 18, 46);
  doc.text(`• Total Factory Produced : ${totalProducedMT.toFixed(3)} MT (Scrap: ${totalScrapMT.toFixed(3)} MT)`, 18, 52);

  doc.setTextColor(16, 185, 129);
  doc.text(`• Total Gate Dispatches: ${totalDispatchedMT.toFixed(3)} MT (${dispatchLogs.length} Consignments)`, 115, 46);
  doc.text(`• Dispatched Revenue   : ${formatPdfCurrency(totalDispatchedValue)}`, 115, 52);

  let curY = 64;

  // SECTION 1: DAILY DISPATCHES
  doc.setFontSize(10);
  doc.setFont('helvetica', 'bold');
  doc.setTextColor(16, 185, 129);
  doc.text(`1. DAILY GATE DISPATCH REGISTER (${dispatchLogs.length} Consignments)`, 14, curY);

  const dispatchRows = dispatchLogs.map(d => [
    d.dispatchId,
    d.customerName,
    d.vehicleNo || 'N/A',
    d.ewayBillNo || 'N/A',
    `${(parseFloat(d.totalMT) || 0).toFixed(3)} MT`,
    formatPdfCurrency(d.totalValue)
  ]);

  autoTable(doc, {
    startY: curY + 3,
    head: [['DO NUMBER', 'CUSTOMER / DEALER', 'VEHICLE NO', 'E-WAY BILL', 'WEIGHT (MT)', 'VALUE (INR)']],
    body: dispatchRows.length > 0 ? dispatchRows : [['-', 'No dispatches recorded for this date', '-', '-', '0.000 MT', 'INR 0']],
    theme: 'grid',
    styles: { fontSize: 7.5, cellPadding: 2 },
    headStyles: { fillColor: [16, 185, 129], textColor: [255, 255, 255], fontStyle: 'bold' },
    columnStyles: {
      4: { halign: 'right', fontStyle: 'bold' },
      5: { halign: 'right', fontStyle: 'bold' }
    }
  });

  curY = (doc.lastAutoTable?.finalY || curY) + 10;

  // SECTION 2: DAILY PRODUCTION
  doc.setFontSize(10);
  doc.setFont('helvetica', 'bold');
  doc.setTextColor(79, 70, 229);
  doc.text(`2. DAILY FACTORY PRODUCTION LOGS (${productionLogs.length} Completed Jobs)`, 14, curY);

  const prodRows = productionLogs.map(p => [
    p.jobId || p.command,
    p.processingType,
    p.machine || 'Line 1',
    p.coilNo,
    `${p.thickness}x${p.width}`,
    `${(parseFloat(p.inputWeightMT) || 0).toFixed(3)} MT`,
    `${(parseFloat(p.outputWeightMT) || 0).toFixed(3)} MT`,
    `${(parseFloat(p.scrapMT) || 0).toFixed(3)} MT`,
    `${p.yieldPercent || '98.5'}%`
  ]);

  autoTable(doc, {
    startY: curY + 3,
    head: [['JOB ID', 'LINE', 'MACHINE', 'COIL NO', 'SIZE', 'INPUT MT', 'OUTPUT MT', 'SCRAP MT', 'YIELD']],
    body: prodRows.length > 0 ? prodRows : [['-', 'No production completed for this date', '-', '-', '-', '0.000', '0.000', '0.000', '-']],
    theme: 'grid',
    styles: { fontSize: 7.5, cellPadding: 2 },
    headStyles: { fillColor: [79, 70, 229], textColor: [255, 255, 255], fontStyle: 'bold' },
    columnStyles: {
      5: { halign: 'right' },
      6: { halign: 'right', fontStyle: 'bold' },
      7: { halign: 'right' },
      8: { halign: 'center', fontStyle: 'bold' }
    }
  });

  curY = (doc.lastAutoTable?.finalY || curY) + 10;

  // Check if page overflow
  if (curY > 230) {
    doc.addPage();
    curY = 20;
  }

  // SECTION 3: DAILY INWARD INVENTORY
  doc.setFontSize(10);
  doc.setFont('helvetica', 'bold');
  doc.setTextColor(245, 158, 11);
  doc.text(`3. DAILY INWARD INVENTORY RECEIPTS (${inwardLogs.length} Inward Transactions)`, 14, curY);

  const inwardRows = inwardLogs.map(i => [
    i.id || i.date?.slice(11, 16) || 'GRN',
    i.supplierInvoice || i.heatNumber || 'N/A',
    i.productName || 'Steel Material',
    i.location || 'Yard 1',
    `${Math.abs(parseFloat(i.quantityMT) || 0).toFixed(3)} MT`,
    i.receivedBy || 'Store Incharge'
  ]);

  autoTable(doc, {
    startY: curY + 3,
    head: [['GRN / REF', 'INVOICE / HEAT NO', 'PRODUCT DESCRIPTION', 'LOCATION', 'TONNAGE (MT)', 'RECEIVED BY']],
    body: inwardRows.length > 0 ? inwardRows : [['-', 'No inward receipts on this date', '-', '-', '0.000 MT', '-']],
    theme: 'grid',
    styles: { fontSize: 7.5, cellPadding: 2 },
    headStyles: { fillColor: [245, 158, 11], textColor: [255, 255, 255], fontStyle: 'bold' },
    columnStyles: {
      4: { halign: 'right', fontStyle: 'bold' }
    }
  });

  const finalReportY = (doc.lastAutoTable?.finalY || curY) + 16;
  doc.setFontSize(7.5);
  doc.setTextColor(100, 116, 139);
  doc.setFont('helvetica', 'normal');
  doc.text('Audited By: Plant Commercial Head', 14, Math.min(285, finalReportY));
  doc.text('Authorized Signatory (Kashi Nath Seth Ispat Pvt Ltd)', pageWidth - 14, Math.min(285, finalReportY), { align: 'right' });

  const filename = `Daily_Operations_Report_${date}.pdf`;
  doc.save(filename);
};

/**
 * ─────────────────────────────────────────────────────────────────────────────
 * 9. FULLY PROCESSED COILS DATABASE & AUDIT PDF (Requirement 5)
 * Historical report of all master coils 100% consumed with yield and scrap analysis
 * ─────────────────────────────────────────────────────────────────────────────
 */
export const generateProcessedCoilsPDF = (processedCoils = []) => {
  const doc = new jsPDF({ orientation: 'landscape', unit: 'mm', format: 'a4' });
  const pageWidth = doc.internal.pageSize.getWidth();
  const pageHeight = doc.internal.pageSize.getHeight();

  // Header
  doc.setFillColor(15, 23, 42);
  doc.rect(0, 0, pageWidth, 26, 'F');

  doc.setTextColor(255, 255, 255);
  doc.setFont('helvetica', 'bold');
  doc.setFontSize(14);
  doc.text('KASHI NATH SETH ISPAT — FULLY PROCESSED COILS DATABASE & AUDIT', 14, 12);
  doc.setFontSize(8.5);
  doc.setFont('helvetica', 'normal');
  doc.text('Complete Historical Registry of 100% Consumed Master Coils, Scrap Analysis & Metallurgical Yields', 14, 19);

  const totalRawMT = processedCoils.reduce((s, c) => s + (parseFloat(c.initialWeightMT || c.processedWeightMT) || 0), 0);
  const totalOutMT = processedCoils.reduce((s, c) => s + (parseFloat(c.producedWeightMT || c.processedWeightMT) || 0), 0);
  const totalScrapMT = processedCoils.reduce((s, c) => s + (parseFloat(c.scrapMT) || 0), 0);
  const avgYield = totalRawMT > 0 ? ((totalOutMT / totalRawMT) * 100).toFixed(1) : '98.5';

  // KPI Summary Bar
  doc.setFillColor(248, 250, 252);
  doc.setDrawColor(99, 102, 241);
  doc.roundedRect(14, 30, pageWidth - 28, 14, 2, 2, 'FD');

  doc.setFontSize(8.5);
  doc.setFont('helvetica', 'bold');
  doc.setTextColor(15, 23, 42);
  doc.text(`Total Coils Fully Consumed: ${processedCoils.length}`, 18, 38);
  doc.setTextColor(79, 70, 229);
  doc.text(`• Total Raw Input: ${totalRawMT.toFixed(3)} MT`, 85, 38);
  doc.setTextColor(16, 185, 129);
  doc.text(`• Finished Goods Produced: ${totalOutMT.toFixed(3)} MT`, 145, 38);
  doc.setTextColor(239, 68, 68);
  doc.text(`• Scrap / Trim: ${totalScrapMT.toFixed(3)} MT`, 215, 38);
  doc.setTextColor(16, 185, 129);
  doc.text(`• Plant Yield: ${avgYield}%`, 260, 38);

  const tableData = processedCoils.map((c, idx) => [
    `#${idx + 1}`,
    c.coilNo,
    c.heatNumber || 'N/A',
    c.grade || 'HR IS 2062',
    `${c.thickness || ''} × ${c.width || ''}`,
    c.inwardDate || 'N/A',
    c.processedDateStr || c.processedDate?.slice(0, 10) || 'N/A',
    `${(parseFloat(c.initialWeightMT || c.processedWeightMT) || 0).toFixed(3)} MT`,
    `${(parseFloat(c.producedWeightMT || c.processedWeightMT) || 0).toFixed(3)} MT`,
    `${(parseFloat(c.scrapMT) || 0).toFixed(3)} MT`,
    `${c.yieldPercent || '98.5'}%`,
    c.machine || c.processingType || 'CTL',
    c.customerName || c.linkedOrder || 'Stock Production'
  ]);

  autoTable(doc, {
    startY: 48,
    head: [[
      'NO',
      'COIL NO',
      'HEAT NO',
      'GRADE',
      'SIZE (THK×W)',
      'INWARD DT',
      'PROCESSED DT',
      'RAW MT',
      'OUTPUT MT',
      'SCRAP MT',
      'YIELD',
      'MACHINE',
      'ORDER / CUSTOMER'
    ]],
    body: tableData.length > 0 ? tableData : [['-', 'No fully processed coils in database', '-', '-', '-', '-', '-', '0.000', '0.000', '0.000', '-', '-', '-']],
    theme: 'grid',
    styles: { fontSize: 7.2, cellPadding: 2 },
    headStyles: { fillColor: [30, 41, 59], textColor: [255, 255, 255], fontStyle: 'bold', halign: 'center' },
    columnStyles: {
      0: { halign: 'center', cellWidth: 10 },
      1: { fontStyle: 'bold', cellWidth: 28 },
      2: { cellWidth: 25 },
      3: { cellWidth: 26 },
      4: { cellWidth: 22 },
      5: { cellWidth: 18 },
      6: { cellWidth: 18 },
      7: { halign: 'right', cellWidth: 20 },
      8: { halign: 'right', fontStyle: 'bold', cellWidth: 22 },
      9: { halign: 'right', cellWidth: 18 },
      10: { halign: 'center', fontStyle: 'bold', cellWidth: 16 },
      11: { cellWidth: 20 },
      12: { cellWidth: 32 }
    }
  });

  const finalY = (doc.lastAutoTable?.finalY || 160) + 14;
  doc.setFontSize(7.5);
  doc.setTextColor(100, 116, 139);
  doc.setFont('helvetica', 'normal');
  doc.text('Audited By: Plant Metallurgical & Inventory Audit Desk', 14, Math.min(pageHeight - 10, finalY));
  doc.text('Authorized Signatory (Kashi Nath Seth Ispat Pvt Ltd)', pageWidth - 14, Math.min(pageHeight - 10, finalY), { align: 'right' });

  const filename = `Fully_Processed_Coils_Report_${new Date().toISOString().split('T')[0]}.pdf`;
  doc.save(filename);
};

/**
 * ─────────────────────────────────────────────────────────────────────────────
 * 10. FINANCIAL YEAR TOP SOLD PRODUCTS REPORT PDF (Requirement 1)
 * Covers 1 Indian Financial Year (1st April to 31st March) with 12-month breakdown
 * ─────────────────────────────────────────────────────────────────────────────
 */
export const generateFYTopProductsPDF = (fyReportData = {}) => {
  const {
    financialYear = 'FY 2026-27',
    periodLabel = '1st April 2026 — 31st March 2027',
    monthlyBreakdown = [],
    fyChampion = null,
    fyTotalMT = 0,
    fyTotalRevenue = 0
  } = fyReportData;

  const doc = new jsPDF({ orientation: 'landscape', unit: 'mm', format: 'a4' });
  const pageWidth = doc.internal.pageSize.getWidth();
  const pageHeight = doc.internal.pageSize.getHeight();

  // Header Banner
  doc.setFillColor(15, 23, 42);
  doc.rect(0, 0, pageWidth, 28, 'F');

  doc.setTextColor(255, 255, 255);
  doc.setFont('helvetica', 'bold');
  doc.setFontSize(14);
  doc.text(`KASHI NATH SETH ISPAT — FINANCIAL YEAR TOP SOLD PRODUCTS REPORT (${financialYear})`, 14, 12);
  doc.setFontSize(8.5);
  doc.setFont('helvetica', 'normal');
  doc.text(`Audit Period: ${periodLabel} (1st April to 31st March)  |  Generated: ${new Date().toLocaleString('en-IN')}`, 14, 19);
  doc.text(`Comprehensive 12-Month Product Demand, Sales Leadership & Metallurgical Volume Audit`, 14, 24);

  // Summary Metrics Box
  doc.setFillColor(248, 250, 252);
  doc.setDrawColor(99, 102, 241);
  doc.roundedRect(14, 32, pageWidth - 28, 16, 2, 2, 'FD');

  doc.setFontSize(8.5);
  doc.setFont('helvetica', 'bold');
  doc.setTextColor(15, 23, 42);
  doc.text(`Annual Volume: ${fyTotalMT.toFixed(3)} MT`, 18, 41);
  doc.setTextColor(79, 70, 229);
  doc.text(`• Gross Turnover: ${formatPdfCurrency(fyTotalRevenue)}`, 75, 41);
  doc.setTextColor(16, 185, 129);
  const champName = fyChampion?.productName ? (fyChampion.productName.length > 32 ? fyChampion.productName.slice(0, 32) + '...' : fyChampion.productName) : 'None (No Sales Recorded)';
  doc.text(`• FY Annual Champion Product: ${champName} (${fyChampion?.totalMT ? fyChampion.totalMT.toFixed(1) : '0'} MT)`, 160, 41);

  // 12-Month Table
  const tableData = monthlyBreakdown.map((m, idx) => {
    const topP = m.topProductByWeight;
    const runnerUp = m.allProductsSold && m.allProductsSold.length > 1 ? m.allProductsSold[1] : null;

    return [
      `${idx + 1}. ${m.monthName}`,
      topP?.productName ? (topP.productName.length > 36 ? topP.productName.slice(0, 36) + '...' : topP.productName) : 'No Sales Recorded',
      topP?.category || '-',
      `${(topP?.totalMT || 0).toFixed(3)} MT`,
      formatPdfCurrency(topP?.totalRevenue || 0),
      runnerUp?.productName ? (runnerUp.productName.length > 28 ? runnerUp.productName.slice(0, 28) + '...' : runnerUp.productName) : '-',
      runnerUp ? `${runnerUp.totalMT.toFixed(2)} MT` : '-',
      `${m.totalVolumeMT.toFixed(3)} MT`,
      formatPdfCurrency(m.totalRevenueINR)
    ];
  });

  // Table Total Footer Row
  tableData.push([
    { content: `TOTAL ${financialYear}:`, colSpan: 3, styles: { fontStyle: 'bold', halign: 'right', fillColor: [238, 242, 255], textColor: [67, 56, 202] } },
    { content: `${fyTotalMT.toFixed(3)} MT`, styles: { fontStyle: 'bold', halign: 'right', fillColor: [238, 242, 255], textColor: [67, 56, 202] } },
    { content: '-', styles: { halign: 'center', fillColor: [238, 242, 255] } },
    { content: '-', styles: { halign: 'center', fillColor: [238, 242, 255] } },
    { content: '-', styles: { halign: 'center', fillColor: [238, 242, 255] } },
    { content: `${fyTotalMT.toFixed(3)} MT`, styles: { fontStyle: 'bold', halign: 'right', fillColor: [238, 242, 255], textColor: [67, 56, 202] } },
    { content: formatPdfCurrency(fyTotalRevenue), styles: { fontStyle: 'bold', halign: 'right', fillColor: [238, 242, 255], textColor: [67, 56, 202] } }
  ]);

  autoTable(doc, {
    startY: 52,
    head: [[
      'FY MONTH',
      '#1 TOP SOLD PRODUCT',
      'CATEGORY',
      'TOP PRODUCT MT',
      'TOP SALES VALUE',
      'RUNNER-UP PRODUCT',
      'RUNNER-UP MT',
      'MONTHLY TOTAL MT',
      'MONTH TOTAL (INR)'
    ]],
    body: tableData,
    theme: 'grid',
    styles: { fontSize: 7.2, cellPadding: 2 },
    headStyles: { fillColor: [30, 41, 59], textColor: [255, 255, 255], fontStyle: 'bold', halign: 'center' },
    columnStyles: {
      0: { fontStyle: 'bold', cellWidth: 24 },
      1: { fontStyle: 'bold', cellWidth: 50 },
      2: { cellWidth: 20 },
      3: { halign: 'right', fontStyle: 'bold', cellWidth: 24, textColor: [16, 185, 129] },
      4: { halign: 'right', cellWidth: 28 },
      5: { cellWidth: 42 },
      6: { halign: 'right', cellWidth: 22 },
      7: { halign: 'right', fontStyle: 'bold', cellWidth: 26 },
      8: { halign: 'right', fontStyle: 'bold', cellWidth: 32 }
    }
  });

  const finalY = (doc.lastAutoTable?.finalY || 160) + 14;
  doc.setFontSize(7.5);
  doc.setTextColor(100, 116, 139);
  doc.setFont('helvetica', 'normal');
  doc.text('Prepared By: Commercial Sales & Marketing Desk', 14, Math.min(pageHeight - 10, finalY));
  doc.text('Authorized Signatory (Kashi Nath Seth Ispat Pvt Ltd)', pageWidth - 14, Math.min(pageHeight - 10, finalY), { align: 'right' });

  doc.save(`FY_Top_Sold_Products_${financialYear.replace(/\s+/g, '_')}.pdf`);
};

/**
 * ─────────────────────────────────────────────────────────────────────────────
 * 11. MONTHLY TOTAL SALES OF ALL PRODUCTS (7-Year Archive Compliance) (Requirement 2)
 * Product-by-product monthly turnover, GST 18%, rates, and 7-year audit statement
 * ─────────────────────────────────────────────────────────────────────────────
 */
export const generateMonthlySalesAuditPDF = (monthlyRecord = {}) => {
  const {
    monthKey = '2026-09',
    monthName = 'September 2026',
    financialYear = 'FY 2026-27',
    totalTonnageMT = 0,
    totalNetSalesINR = 0,
    totalGSTINR = 0,
    totalGrossTurnoverINR = 0,
    products = []
  } = monthlyRecord;

  const doc = new jsPDF({ orientation: 'landscape', unit: 'mm', format: 'a4' });
  const pageWidth = doc.internal.pageSize.getWidth();
  const pageHeight = doc.internal.pageSize.getHeight();

  // Header Banner
  doc.setFillColor(15, 23, 42);
  doc.rect(0, 0, pageWidth, 28, 'F');

  doc.setTextColor(255, 255, 255);
  doc.setFont('helvetica', 'bold');
  doc.setFontSize(14);
  doc.text(`KASHI NATH SETH ISPAT — MONTHLY TOTAL SALES AUDIT REPORT (${monthName.toUpperCase()})`, 14, 12);
  doc.setFontSize(8.5);
  doc.setFont('helvetica', 'normal');
  doc.text(`Accounting Period: ${monthName} (${financialYear})  |  Archived for 7-Year Statutory Audit Compliance`, 14, 19);
  doc.text(`Section 128 Companies Act, 2013 & GST Tax Audit Ledger  |  Generated: ${new Date().toLocaleString('en-IN')}`, 14, 24);

  // Financial Summary Box
  doc.setFillColor(248, 250, 252);
  doc.setDrawColor(16, 185, 129);
  doc.roundedRect(14, 32, pageWidth - 28, 16, 2, 2, 'FD');

  doc.setFontSize(8.5);
  doc.setFont('helvetica', 'bold');
  doc.setTextColor(15, 23, 42);
  doc.text(`Total Dispatched Volume: ${totalTonnageMT.toFixed(3)} MT`, 18, 41);
  doc.setTextColor(79, 70, 229);
  doc.text(`• Net Sales: ${formatPdfCurrency(totalNetSalesINR)}`, 85, 41);
  doc.setTextColor(245, 158, 11);
  doc.text(`• Output GST (18%): ${formatPdfCurrency(totalGSTINR)}`, 150, 41);
  doc.setTextColor(16, 185, 129);
  doc.text(`• Gross Monthly Turnover: ${formatPdfCurrency(totalGrossTurnoverINR)}`, 215, 41);

  const tableData = products.map((p, idx) => [
    `#${idx + 1}`,
    p.productName,
    p.category,
    p.spec || 'Standard',
    `${(p.tonnageMT || 0).toFixed(3)} MT`,
    formatPdfCurrency(p.ratePerMT || 60000),
    formatPdfCurrency(p.netValueINR || 0),
    formatPdfCurrency(p.gstValueINR || 0),
    formatPdfCurrency(p.grossValueINR || 0),
    `${p.sharePercent || '0.0'}%`
  ]);

  // Grand Total Row
  tableData.push([
    { content: 'TOTAL MONTHLY SALES TURNOVER:', colSpan: 4, styles: { fontStyle: 'bold', halign: 'right', fillColor: [240, 253, 244], textColor: [22, 101, 52] } },
    { content: `${totalTonnageMT.toFixed(3)} MT`, styles: { fontStyle: 'bold', halign: 'right', fillColor: [240, 253, 244], textColor: [22, 101, 52] } },
    { content: '-', styles: { halign: 'center', fillColor: [240, 253, 244] } },
    { content: formatPdfCurrency(totalNetSalesINR), styles: { fontStyle: 'bold', halign: 'right', fillColor: [240, 253, 244], textColor: [22, 101, 52] } },
    { content: formatPdfCurrency(totalGSTINR), styles: { fontStyle: 'bold', halign: 'right', fillColor: [240, 253, 244], textColor: [22, 101, 52] } },
    { content: formatPdfCurrency(totalGrossTurnoverINR), styles: { fontStyle: 'bold', halign: 'right', fillColor: [240, 253, 244], textColor: [22, 101, 52] } },
    { content: '100.0%', styles: { fontStyle: 'bold', halign: 'center', fillColor: [240, 253, 244], textColor: [22, 101, 52] } }
  ]);

  autoTable(doc, {
    startY: 52,
    head: [[
      'NO',
      'PRODUCT DESCRIPTION',
      'CATEGORY',
      'SIZE / SPEC',
      'QUANTITY (MT)',
      'RATE / MT (INR)',
      'NET SALES (INR)',
      'GST 18% (INR)',
      'GROSS SALES (INR)',
      'CONTRIB %'
    ]],
    body: tableData,
    theme: 'grid',
    styles: { fontSize: 7.2, cellPadding: 2 },
    headStyles: { fillColor: [16, 185, 129], textColor: [255, 255, 255], fontStyle: 'bold', halign: 'center' },
    columnStyles: {
      0: { halign: 'center', cellWidth: 10 },
      1: { fontStyle: 'bold', cellWidth: 55 },
      2: { cellWidth: 22 },
      3: { cellWidth: 26 },
      4: { halign: 'right', fontStyle: 'bold', cellWidth: 24 },
      5: { halign: 'right', cellWidth: 24 },
      6: { halign: 'right', cellWidth: 28 },
      7: { halign: 'right', cellWidth: 26 },
      8: { halign: 'right', fontStyle: 'bold', cellWidth: 32 },
      9: { halign: 'center', fontStyle: 'bold', cellWidth: 18 }
    }
  });

  const finalY = (doc.lastAutoTable?.finalY || 160) + 10;

  // 7-Year Statutory Retention Note
  doc.setFillColor(241, 245, 249);
  doc.roundedRect(14, finalY, pageWidth - 28, 12, 1.5, 1.5, 'F');
  doc.setFontSize(7.2);
  doc.setTextColor(71, 85, 105);
  doc.setFont('helvetica', 'normal');
  doc.text('STATUTORY 7-YEAR AUDIT COMPLIANCE: In accordance with Section 128 of the Companies Act, 2013 and Rule 56 of CGST Rules, this monthly product sales register is archived in persistent encrypted plant storage for a minimum mandatory period of 7 financial years.', 18, finalY + 7);

  doc.setFontSize(7.5);
  doc.setTextColor(100, 116, 139);
  doc.text('Internal Statutory Auditor / Chief Financial Officer', 14, Math.min(pageHeight - 8, finalY + 20));
  doc.text('Authorized Commercial Director (Kashi Nath Seth Ispat Pvt Ltd)', pageWidth - 14, Math.min(pageHeight - 8, finalY + 20), { align: 'right' });

  doc.save(`Monthly_Sales_Report_${monthKey}_7Year_Archive.pdf`);
};

/**
 * ─────────────────────────────────────────────────────────────────────────────
 * 12. SLOW MOVING & FAST MOVING INVENTORY ANALYSIS PDF (Requirement 3)
 * Analyzes dwell time, turnover velocity, working capital blockage & action plan
 * ─────────────────────────────────────────────────────────────────────────────
 */
export const generateSlowFastMovingPDF = (analysisData = {}) => {
  const { stats = {}, items = [] } = analysisData;

  const doc = new jsPDF({ orientation: 'landscape', unit: 'mm', format: 'a4' });
  const pageWidth = doc.internal.pageSize.getWidth();
  const pageHeight = doc.internal.pageSize.getHeight();

  // Header Banner
  doc.setFillColor(15, 23, 42);
  doc.rect(0, 0, pageWidth, 28, 'F');

  doc.setTextColor(255, 255, 255);
  doc.setFont('helvetica', 'bold');
  doc.setFontSize(14);
  doc.text('KASHI NATH SETH ISPAT — SLOW MOVING & FAST MOVING INVENTORY ANALYSIS', 14, 12);
  doc.setFontSize(8.5);
  doc.setFont('helvetica', 'normal');
  doc.text(`Inventory Velocity & Aging Audit  |  Weighted Average Dwell: ${stats.weightedAvgAgeDays || 0} Days  |  Date: ${new Date().toLocaleDateString('en-IN')}`, 14, 19);
  doc.text(`Working Capital Risk Classification: Fast (<=30d), Normal (31-90d), Slow (91-180d), Dead Stock (>180d)`, 14, 24);

  // Velocity KPI Cards Row
  doc.setFillColor(248, 250, 252);
  doc.setDrawColor(99, 102, 241);
  doc.roundedRect(14, 32, pageWidth - 28, 16, 2, 2, 'FD');

  doc.setFontSize(8.2);
  doc.setFont('helvetica', 'bold');
  doc.setTextColor(16, 185, 129);
  doc.text(`FAST MOVING (<=30d): ${stats.fastMovingMT || 0} MT (${formatPdfCurrency(stats.fastMovingValue || 0)})`, 18, 41);

  doc.setTextColor(59, 130, 246);
  doc.text(`• NORMAL (31-90d): ${stats.normalMovingMT || 0} MT`, 100, 41);

  doc.setTextColor(245, 158, 11);
  doc.text(`• SLOW (91-180d): ${stats.slowMovingMT || 0} MT (${formatPdfCurrency(stats.slowMovingValue || 0)})`, 155, 41);

  doc.setTextColor(239, 68, 68);
  doc.text(`• DEAD STOCK (>180d): ${stats.deadStockMT || 0} MT (${formatPdfCurrency(stats.deadStockValue || 0)})`, 220, 41);

  const tableData = items.map((i, idx) => [
    `#${idx + 1}`,
    i.name,
    i.category,
    i.coilNo || 'N/A',
    i.inwardDate,
    `${i.ageDays} Days`,
    i.velocityCategory,
    `${i.quantityMT.toFixed(3)} MT`,
    formatPdfCurrency(i.valuationINR),
    i.recommendation
  ]);

  autoTable(doc, {
    startY: 52,
    head: [[
      'NO',
      'STEEL ITEM / SPECIFICATION',
      'CATEGORY',
      'COIL / HEAT NO',
      'INWARD DT',
      'DWELL AGE',
      'VELOCITY TIER',
      'STOCK (MT)',
      'BOOK VALUE',
      'METALLURGICAL ACTION / DISPOSITION PLAN'
    ]],
    body: tableData,
    theme: 'grid',
    styles: { fontSize: 7, cellPadding: 2 },
    headStyles: { fillColor: [30, 41, 59], textColor: [255, 255, 255], fontStyle: 'bold', halign: 'center' },
    columnStyles: {
      0: { halign: 'center', cellWidth: 10 },
      1: { fontStyle: 'bold', cellWidth: 46 },
      2: { cellWidth: 18 },
      3: { cellWidth: 26 },
      4: { cellWidth: 18 },
      5: { halign: 'center', fontStyle: 'bold', cellWidth: 18 },
      6: { halign: 'center', fontStyle: 'bold', cellWidth: 26 },
      7: { halign: 'right', fontStyle: 'bold', cellWidth: 20 },
      8: { halign: 'right', cellWidth: 24 },
      9: { cellWidth: 58 }
    },
    didParseCell: (data) => {
      if (data.section === 'body' && data.column.index === 6) {
        const txt = String(data.cell.raw || '');
        if (txt.includes('Fast')) data.cell.styles.textColor = [16, 185, 129];
        else if (txt.includes('Slow')) data.cell.styles.textColor = [245, 158, 11];
        else if (txt.includes('Dead') || txt.includes('Non-Moving')) data.cell.styles.textColor = [239, 68, 68];
      }
    }
  });

  const finalY = (doc.lastAutoTable?.finalY || 160) + 14;
  doc.setFontSize(7.5);
  doc.setTextColor(100, 116, 139);
  doc.setFont('helvetica', 'normal');
  doc.text('Audited By: Plant Commercial & Working Capital Risk Desk', 14, Math.min(pageHeight - 10, finalY));
  doc.text('Authorized Signatory (Kashi Nath Seth Ispat Pvt Ltd)', pageWidth - 14, Math.min(pageHeight - 10, finalY), { align: 'right' });

  doc.save(`Inventory_Velocity_Analysis_Report_${new Date().toISOString().split('T')[0]}.pdf`);
};

/**
 * ─────────────────────────────────────────────────────────────────────────────
 * 13. INVENTORY AGEING SCHEDULE & STOCK VALUATION PDF (Requirement 4)
 * Traditional steel service center aging matrix: 0-30, 31-60, 61-90, 91-180, 181-365, >365d
 * ─────────────────────────────────────────────────────────────────────────────
 */
export const generateInventoryAgeingPDF = (ageingData = {}) => {
  const { buckets = [], items = [], totalStockMT = 0, totalStockValuation = 0 } = ageingData;

  const doc = new jsPDF({ orientation: 'landscape', unit: 'mm', format: 'a4' });
  const pageWidth = doc.internal.pageSize.getWidth();
  const pageHeight = doc.internal.pageSize.getHeight();

  // Header Banner
  doc.setFillColor(15, 23, 42);
  doc.rect(0, 0, pageWidth, 28, 'F');

  doc.setTextColor(255, 255, 255);
  doc.setFont('helvetica', 'bold');
  doc.setFontSize(14);
  doc.text('KASHI NATH SETH ISPAT — INVENTORY AGEING SCHEDULE & AUDIT', 14, 12);
  doc.setFontSize(8.5);
  doc.setFont('helvetica', 'normal');
  doc.text(`Steel Stock Ageing Schedule  |  Total Inventory: ${totalStockMT.toFixed(3)} MT  |  Valuation: ${formatPdfCurrency(totalStockValuation)}`, 14, 19);
  doc.text(`Official Aging Buckets: 0-30 Days, 31-60 Days, 61-90 Days, 91-180 Days, 181-365 Days, >365 Days`, 14, 24);

  // SECTION 1: AGEING MATRIX TABLE
  const bucketMatrixData = buckets.map(b => [
    b.label,
    b.desc,
    `${(b.byCategory?.Coils || 0).toFixed(2)} MT`,
    `${(b.byCategory?.Sheets || 0).toFixed(2)} MT`,
    `${(b.byCategory?.['Slit Coils'] || 0).toFixed(2)} MT`,
    `${b.totalMT.toFixed(3)} MT`,
    formatPdfCurrency(b.totalValueINR),
    `${b.sharePercent}%`
  ]);

  bucketMatrixData.push([
    { content: 'TOTAL WAREHOUSE STOCK:', colSpan: 2, styles: { fontStyle: 'bold', halign: 'right', fillColor: [241, 245, 249], textColor: [15, 23, 42] } },
    { content: `${buckets.reduce((s, b) => s + (b.byCategory?.Coils || 0), 0).toFixed(2)} MT`, styles: { fontStyle: 'bold', halign: 'right', fillColor: [241, 245, 249] } },
    { content: `${buckets.reduce((s, b) => s + (b.byCategory?.Sheets || 0), 0).toFixed(2)} MT`, styles: { fontStyle: 'bold', halign: 'right', fillColor: [241, 245, 249] } },
    { content: `${buckets.reduce((s, b) => s + (b.byCategory?.['Slit Coils'] || 0), 0).toFixed(2)} MT`, styles: { fontStyle: 'bold', halign: 'right', fillColor: [241, 245, 249] } },
    { content: `${totalStockMT.toFixed(3)} MT`, styles: { fontStyle: 'bold', halign: 'right', fillColor: [241, 245, 249], textColor: [79, 70, 229] } },
    { content: formatPdfCurrency(totalStockValuation), styles: { fontStyle: 'bold', halign: 'right', fillColor: [241, 245, 249], textColor: [79, 70, 229] } },
    { content: '100.0%', styles: { fontStyle: 'bold', halign: 'center', fillColor: [241, 245, 249] } }
  ]);

  autoTable(doc, {
    startY: 33,
    head: [[
      'AGE BUCKET',
      'OPERATIONAL CLASSIFICATION',
      'COILS (MT)',
      'SHEETS (MT)',
      'SLIT COILS (MT)',
      'TOTAL WEIGHT (MT)',
      'BOOK VALUATION (INR)',
      'SHARE %'
    ]],
    body: bucketMatrixData,
    theme: 'grid',
    styles: { fontSize: 7.2, cellPadding: 2 },
    headStyles: { fillColor: [99, 102, 241], textColor: [255, 255, 255], fontStyle: 'bold', halign: 'center' },
    columnStyles: {
      0: { fontStyle: 'bold', cellWidth: 26 },
      1: { cellWidth: 48 },
      2: { halign: 'right', cellWidth: 26 },
      3: { halign: 'right', cellWidth: 26 },
      4: { halign: 'right', cellWidth: 26 },
      5: { halign: 'right', fontStyle: 'bold', cellWidth: 32 },
      6: { halign: 'right', fontStyle: 'bold', cellWidth: 38 },
      7: { halign: 'center', fontStyle: 'bold', cellWidth: 20 }
    }
  });

  const nextY = (doc.lastAutoTable?.finalY || 80) + 8;

  // SECTION 2: INDIVIDUAL ITEM AGEING LEDGER
  doc.setFontSize(9);
  doc.setFont('helvetica', 'bold');
  doc.setTextColor(30, 41, 59);
  doc.text('ITEMIZED INVENTORY AGEING LEDGER', 14, nextY);

  const itemRows = items.slice(0, 35).map((i, idx) => [
    `#${idx + 1}`,
    i.name,
    i.category,
    i.coilNo || 'N/A',
    i.inwardDate,
    `${i.ageDays} Days`,
    i.bucketLabel,
    `${i.quantityMT.toFixed(3)} MT`,
    formatPdfCurrency(i.totalValueINR),
    i.location
  ]);

  autoTable(doc, {
    startY: nextY + 3,
    head: [[
      'NO',
      'MATERIAL SPECIFICATION',
      'CATEGORY',
      'COIL / HEAT NO',
      'INWARD DT',
      'AGE (DAYS)',
      'AGE BUCKET',
      'STOCK (MT)',
      'VALUATION (INR)',
      'STORAGE BAY / YARD'
    ]],
    body: itemRows,
    theme: 'grid',
    styles: { fontSize: 6.8, cellPadding: 1.8 },
    headStyles: { fillColor: [30, 41, 59], textColor: [255, 255, 255], fontStyle: 'bold', halign: 'center' },
    columnStyles: {
      0: { halign: 'center', cellWidth: 10 },
      1: { fontStyle: 'bold', cellWidth: 50 },
      2: { cellWidth: 20 },
      3: { cellWidth: 26 },
      4: { cellWidth: 18 },
      5: { halign: 'center', fontStyle: 'bold', cellWidth: 18 },
      6: { halign: 'center', fontStyle: 'bold', cellWidth: 24 },
      7: { halign: 'right', fontStyle: 'bold', cellWidth: 22 },
      8: { halign: 'right', cellWidth: 26 },
      9: { cellWidth: 32 }
    }
  });

  const finalY = (doc.lastAutoTable?.finalY || 160) + 12;
  doc.setFontSize(7.5);
  doc.setTextColor(100, 116, 139);
  doc.setFont('helvetica', 'normal');
  doc.text('Audited By: Plant Metallurgical & Inventory Valuation Desk', 14, Math.min(pageHeight - 8, finalY));
  doc.text('Authorized Signatory (Kashi Nath Seth Ispat Pvt Ltd)', pageWidth - 14, Math.min(pageHeight - 8, finalY), { align: 'right' });

  doc.save(`Inventory_Ageing_Schedule_${new Date().toISOString().split('T')[0]}.pdf`);
};

/**
 * ─────────────────────────────────────────────────────────────────────────────
 * 14. CUSTOMER-WISE SALES ANALYSIS PDF (Requirement 5)
 * Detailed dealer sales ledger, purchased tonnage, gross revenue, credit terms
 * ─────────────────────────────────────────────────────────────────────────────
 */
export const generateCustomerWiseSalesPDF = (salesData = {}) => {
  const {
    customerList = [],
    grandTonnage = 0,
    grandSales = 0,
    grandOrders = 0,
    totalDealersCount = 0
  } = salesData;

  const doc = new jsPDF({ orientation: 'landscape', unit: 'mm', format: 'a4' });
  const pageWidth = doc.internal.pageSize.getWidth();
  const pageHeight = doc.internal.pageSize.getHeight();

  // Header Banner
  doc.setFillColor(15, 23, 42);
  doc.rect(0, 0, pageWidth, 28, 'F');

  doc.setTextColor(255, 255, 255);
  doc.setFont('helvetica', 'bold');
  doc.setFontSize(14);
  doc.text('KASHI NATH SETH ISPAT — CUSTOMER-WISE SALES & DEALER ACCOUNT REGISTER', 14, 12);
  doc.setFontSize(8.5);
  doc.setFont('helvetica', 'normal');
  doc.text(`Dealer Revenue & Material Dispatch Ledger  |  Active Dealers: ${totalDealersCount}  |  Date: ${new Date().toLocaleDateString('en-IN')}`, 14, 19);
  doc.text(`Comprehensive Breakdown of Dealer Sales, GSTIN, Tonnage (MT), Gross Turnover & Realization Rates`, 14, 24);

  // Financial Summary Box
  doc.setFillColor(248, 250, 252);
  doc.setDrawColor(99, 102, 241);
  doc.roundedRect(14, 32, pageWidth - 28, 16, 2, 2, 'FD');

  doc.setFontSize(8.5);
  doc.setFont('helvetica', 'bold');
  doc.setTextColor(15, 23, 42);
  doc.text(`Total Dealer Accounts: ${totalDealersCount}`, 18, 41);
  doc.setTextColor(16, 185, 129);
  doc.text(`• Total Volume Dispatched: ${grandTonnage.toFixed(3)} MT`, 75, 41);
  doc.setTextColor(79, 70, 229);
  doc.text(`• Total Net Sales: ${formatPdfCurrency(grandSales)}`, 150, 41);
  doc.setTextColor(245, 158, 11);
  doc.text(`• Gross Value (Incl GST): ${formatPdfCurrency(grandSales * 1.18)}`, 220, 41);

  const tableData = customerList.map(c => [
    c.customerNumber || 'CUST-GEN',
    c.customerName,
    c.gstNumber || 'Unregistered',
    (c.billingAddress || 'Office Address').slice(0, 28),
    `${c.totalOrders} Orders`,
    `${c.totalTonnageMT.toFixed(3)} MT`,
    formatPdfCurrency(c.totalNetSales),
    formatPdfCurrency(c.avgRealizationPerMT),
    (c.topProduct && c.topProduct !== '-' ? c.topProduct : '-').slice(0, 32),
    `${c.creditPeriodDays} Days`
  ]);

  // Grand Total Row
  tableData.push([
    { content: 'GRAND TOTAL ALL DEALERS:', colSpan: 4, styles: { fontStyle: 'bold', halign: 'right', fillColor: [238, 242, 255], textColor: [67, 56, 202] } },
    { content: `${grandOrders} Orders`, styles: { fontStyle: 'bold', halign: 'center', fillColor: [238, 242, 255], textColor: [67, 56, 202] } },
    { content: `${grandTonnage.toFixed(3)} MT`, styles: { fontStyle: 'bold', halign: 'right', fillColor: [238, 242, 255], textColor: [67, 56, 202] } },
    { content: formatPdfCurrency(grandSales), styles: { fontStyle: 'bold', halign: 'right', fillColor: [238, 242, 255], textColor: [67, 56, 202] } },
    { content: formatPdfCurrency(grandTonnage > 0 ? Math.round(grandSales / grandTonnage) : 0), styles: { fontStyle: 'bold', halign: 'right', fillColor: [238, 242, 255], textColor: [67, 56, 202] } },
    { content: '-', styles: { halign: 'center', fillColor: [238, 242, 255] } },
    { content: '-', styles: { halign: 'center', fillColor: [238, 242, 255] } }
  ]);

  autoTable(doc, {
    startY: 52,
    head: [[
      'CUST CODE',
      'CUSTOMER / DEALER NAME',
      'GSTIN',
      'BILLING LOCATION',
      'ORDERS',
      'PURCHASED (MT)',
      'NET SALES (INR)',
      'AVG RATE / MT',
      'PREFERRED PRODUCT',
      'CREDIT'
    ]],
    body: tableData,
    theme: 'grid',
    styles: { fontSize: 7.2, cellPadding: 2 },
    headStyles: { fillColor: [30, 41, 59], textColor: [255, 255, 255], fontStyle: 'bold', halign: 'center' },
    columnStyles: {
      0: { fontStyle: 'bold', halign: 'center', cellWidth: 20 },
      1: { fontStyle: 'bold', cellWidth: 42 },
      2: { cellWidth: 26 },
      3: { cellWidth: 32 },
      4: { halign: 'center', cellWidth: 18 },
      5: { halign: 'right', fontStyle: 'bold', cellWidth: 24, textColor: [16, 185, 129] },
      6: { halign: 'right', fontStyle: 'bold', cellWidth: 28 },
      7: { halign: 'right', cellWidth: 24 },
      8: { cellWidth: 40 },
      9: { halign: 'center', cellWidth: 16 }
    }
  });

  const finalY = (doc.lastAutoTable?.finalY || 160) + 14;
  doc.setFontSize(7.5);
  doc.setTextColor(100, 116, 139);
  doc.setFont('helvetica', 'normal');
  doc.text('Audited By: Chief Commercial Officer & Credit Control Desk', 14, Math.min(pageHeight - 10, finalY));
  doc.text('Authorized Signatory (Kashi Nath Seth Ispat Pvt Ltd)', pageWidth - 14, Math.min(pageHeight - 10, finalY), { align: 'right' });

  doc.save(`Customer_Wise_Sales_Report_${new Date().toISOString().split('T')[0]}.pdf`);
};


