/**
 * Shared helper for deriving authoritative Processed Coils records
 * from persisted ProductionLog and Product documents, with IST (Asia/Kolkata)
 * date normalization and filtering.
 */

export function toIstDateStr(val) {
  if (!val) return '';
  const str = String(val).trim();
  if (/^\d{4}-\d{2}-\d{2}$/.test(str)) return str;
  const d = new Date(val);
  if (Number.isNaN(d.getTime())) return str.slice(0, 10);
  return new Intl.DateTimeFormat('en-CA', { timeZone: 'Asia/Kolkata' }).format(d);
}

export function normalizeProcessingCategory(processingType) {
  const pt = String(processingType || '').toLowerCase();
  if (pt.includes('slit')) return 'Slitting';
  return 'Cutting';
}

export function buildProcessedCoilsReport(products = [], productionLogs = [], filters = {}) {
  const productById = new Map();
  const productBySku = new Map();
  const productByCoilNo = new Map();

  for (const p of products || []) {
    if (!p) continue;
    if (p._id) productById.set(String(p._id), p);
    if (p.id) productById.set(String(p.id), p);
    if (p.sku) productBySku.set(String(p.sku), p);
    if (p.coilNo) productByCoilNo.set(String(p.coilNo), p);
  }

  const findSourceCoil = (job) => {
    const idCandidates = [job.sourceCoilId, job.coilId].filter(Boolean).map(String);
    for (const cid of idCandidates) {
      if (productById.has(cid)) return productById.get(cid);
      if (productBySku.has(cid)) return productBySku.get(cid);
    }
    if (job.coilNo) {
      if (productByCoilNo.has(String(job.coilNo))) return productByCoilNo.get(String(job.coilNo));
      if (productBySku.has(String(job.coilNo))) return productBySku.get(String(job.coilNo));
    }
    return null;
  };

  const seenJobIds = new Set();
  const representedCoilIds = new Set();
  const representedCoilNos = new Set();
  const records = [];

  for (const job of productionLogs || []) {
    if (!job) continue;
    const statusLower = String(job.status || '').toLowerCase();
    const isCompletedOrStocked =
      statusLower === 'completed' || statusLower === 'stocked' || job.stockAdded === true;
    if (!isCompletedOrStocked) continue;

    const jobId = String(job.id || job._id || '');
    if (jobId && seenJobIds.has(jobId)) continue;
    if (jobId) seenJobIds.add(jobId);

    const sourceCoil = findSourceCoil(job);
    const coilId = String(sourceCoil?._id || job.sourceCoilId || job.coilId || '');
    const coilNo = String(job.coilNo || sourceCoil?.coilNo || sourceCoil?.sku || '');

    if (coilId) representedCoilIds.add(coilId);
    if (coilNo) representedCoilNos.add(coilNo);

    const inputMT = parseFloat(job.usedCoilWeight || job.consumedWeightMT || job.initialWeightMT || 0) || 0;
    const outputMT = parseFloat(job.producedWeightMT ?? job.outputWeight ?? 0) || 0;
    const scrapMT = parseFloat(job.wastageMT ?? job.pendingScrapMT ?? job.scrapWeightMT ?? 0) || 0;
    const yieldPct = inputMT > 0 ? ((outputMT / inputMT) * 100).toFixed(1) : '0.0';

    const processedTs = job.stockedAt || job.completedAt || job.date || job.updatedAt || job.createdAt || '';
    const parsedProcessedTs = processedTs ? new Date(processedTs) : null;
    const processedIso =
      parsedProcessedTs && !Number.isNaN(parsedProcessedTs.getTime())
        ? parsedProcessedTs.toISOString()
        : '';
    const processedDateStr = toIstDateStr(processedTs);
    const inwardRaw = sourceCoil?.receivedDate || sourceCoil?.inwardDate || sourceCoil?.createdAt || '';
    const inwardDate = inwardRaw ? toIstDateStr(inwardRaw) : '';

    const remainingQty = sourceCoil ? Math.max(0, parseFloat(sourceCoil.quantity) || 0) : 0;
    const isFullyDepleted = Boolean(
      sourceCoil && (sourceCoil.isProcessed || sourceCoil.status === 'Processed' || remainingQty <= 0.0001)
    );

    const finishedGoods = Array.isArray(job.finishedGoods) ? job.finishedGoods : [];
    const responsibleUser =
      job.stockedBy?.name ||
      job.completedBy?.name ||
      job.startedBy?.name ||
      job.approvedBy?.name ||
      job.createdBy?.name ||
      '';

    records.push({
      id: jobId || `proc-${coilNo}-${records.length + 1}`,
      jobId,
      coilId,
      coilNo,
      sku: sourceCoil?.sku || '',
      heatNumber: sourceCoil?.heatNumber || job.heatNumber || '',
      supplier: sourceCoil?.supplierName || sourceCoil?.supplier || job.supplier || '',
      grade: job.grade || sourceCoil?.grade || '',
      materialType: job.materialType || sourceCoil?.materialType || '',
      thickness: job.thickness ?? sourceCoil?.thickness ?? '',
      width: job.width ?? sourceCoil?.width ?? '',
      inwardDate,
      processedDate: processedIso,
      processedDateStr,
      completedAt: job.completedAt || null,
      stockedAt: job.stockedAt || null,
      initialWeightMT: inputMT.toFixed(3),
      processedWeightMT: inputMT.toFixed(3),
      producedWeightMT: outputMT.toFixed(3),
      scrapMT: scrapMT.toFixed(3),
      yieldPercent: yieldPct,
      processingType: job.processingType || 'Cutting',
      processingCategory: normalizeProcessingCategory(job.processingType),
      machine: job.machine || '',
      customerName: job.linkedCustomerName || job.linkedOrder?.customerName || '',
      linkedOrder: job.linkedOrderId || job.orderId || '',
      status: job.status || (job.stockAdded ? 'Stocked' : 'Completed'),
      coilDepletionStatus: isFullyDepleted ? 'Fully Processed' : 'Partially Processed',
      remainingCoilWeightMT: remainingQty,
      finishedGoods,
      responsibleUser,
    });
  }

  // Historical compatibility: include any Product explicitly marked isProcessed/Processed
  // that has no corresponding ProductionLog record.
  for (const p of products || []) {
    if (!p) continue;
    const isMarkedProcessed = p.isProcessed === true || p.status === 'Processed';
    if (!isMarkedProcessed) continue;
    const pId = String(p._id || p.id || '');
    const pCoilNo = String(p.coilNo || p.sku || '');
    if ((pId && representedCoilIds.has(pId)) || (pCoilNo && representedCoilNos.has(pCoilNo))) {
      continue;
    }

    const processedTs = p.lastUpdated || p.updatedAt || p.createdAt || '';
    const parsedHistTs = processedTs ? new Date(processedTs) : null;
    const histIso =
      parsedHistTs && !Number.isNaN(parsedHistTs.getTime()) ? parsedHistTs.toISOString() : '';
    const inwardRaw = p.receivedDate || p.inwardDate || p.createdAt || '';
    records.push({
      id: `proc-prod-${pId || pCoilNo}`,
      jobId: p.lastProductionJobId || p.issuedToJobId || p.jobId || '',
      coilId: pId,
      coilNo: pCoilNo,
      sku: p.sku || '',
      heatNumber: p.heatNumber || '',
      supplier: p.supplierName || p.supplier || '',
      grade: p.grade || '',
      materialType: p.materialType || '',
      thickness: p.thickness ?? '',
      width: p.width ?? '',
      inwardDate: inwardRaw ? toIstDateStr(inwardRaw) : '',
      processedDate: histIso,
      processedDateStr: processedTs ? toIstDateStr(processedTs) : '',
      completedAt: null,
      stockedAt: null,
      initialWeightMT: '0.000',
      processedWeightMT: '0.000',
      producedWeightMT: '0.000',
      scrapMT: '0.000',
      yieldPercent: '0.0',
      processingType: 'Cutting',
      processingCategory: 'Cutting',
      machine: '',
      customerName: '',
      linkedOrder: '',
      status: 'Processed',
      coilDepletionStatus: 'Fully Processed',
      remainingCoilWeightMT: 0,
      finishedGoods: [],
      responsibleUser: '',
    });
  }

  // Sort newest first by processedDate
  records.sort((a, b) => {
    const ta = a.processedDate ? new Date(a.processedDate).getTime() : 0;
    const tb = b.processedDate ? new Date(b.processedDate).getTime() : 0;
    return tb - ta;
  });

  // Apply optional filters
  const { date, startDate, endDate, processingType, search } = filters || {};
  return records.filter((c) => {
    if (date && date !== 'all') {
      if (c.processedDateStr !== toIstDateStr(date)) return false;
    }
    if (startDate && c.processedDateStr && c.processedDateStr < toIstDateStr(startDate)) {
      return false;
    }
    if (startDate && !c.processedDateStr) {
      return false;
    }
    if (endDate && c.processedDateStr && c.processedDateStr > toIstDateStr(endDate)) {
      return false;
    }
    if (endDate && !c.processedDateStr) {
      return false;
    }
    if (processingType && processingType !== 'All') {
      const target = String(processingType).toLowerCase();
      const rawType = String(c.processingType || '').toLowerCase();
      const cat = String(c.processingCategory || '').toLowerCase();
      if (rawType !== target && cat !== target) return false;
    }
    if (search && String(search).trim()) {
      const q = String(search).toLowerCase().trim();
      const fgMatch = (c.finishedGoods || []).some(
        (fg) =>
          (fg.sku && fg.sku.toLowerCase().includes(q)) ||
          (fg.coilNo && fg.coilNo.toLowerCase().includes(q)) ||
          (fg.name && fg.name.toLowerCase().includes(q))
      );
      const hit =
        (c.coilNo && c.coilNo.toLowerCase().includes(q)) ||
        (c.sku && c.sku.toLowerCase().includes(q)) ||
        (c.heatNumber && c.heatNumber.toLowerCase().includes(q)) ||
        (c.grade && c.grade.toLowerCase().includes(q)) ||
        (c.supplier && c.supplier.toLowerCase().includes(q)) ||
        (c.customerName && c.customerName.toLowerCase().includes(q)) ||
        (c.jobId && c.jobId.toLowerCase().includes(q)) ||
        (c.machine && c.machine.toLowerCase().includes(q)) ||
        fgMatch;
      if (!hit) return false;
    }
    return true;
  });
}
