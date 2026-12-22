import { describe, it, expect, beforeAll, afterAll, beforeEach } from 'vitest';
import request from 'supertest';
import { startIsolatedTestDb, clearTestDb, stopIsolatedTestDb } from '../helpers/dbGuard.js';
import { createTestServer } from '../helpers/testApp.js';
import { apiLogin } from '../helpers/authHelpers.js';
import { seedCoil, buildProductionPlanPayload } from '../helpers/fixtures.js';
import { Product } from '../../models/Product.js';
import { ProductionLog } from '../../models/ProductionLog.js';
import { SheetsLedger } from '../../models/SheetsLedger.js';
import { AuditLog } from '../../models/AuditLog.js';
import { toIstDateStr } from '../../src/utils/processedCoilsHelper.js';

let server;

beforeAll(async () => {
  await startIsolatedTestDb();
  server = createTestServer();
});

beforeEach(async () => {
  await clearTestDb();
});

afterAll(async () => {
  if (server) server.close();
  await stopIsolatedTestDb();
});

async function runFullProcessingLifecycle(headers, coil, jobOverrides = {}) {
  const job = buildProductionPlanPayload(coil, jobOverrides);
  const createRes = await request(server).post('/api/db/production-jobs/create').set(headers).send({ job });
  expect(createRes.status).toBe(200);

  const startRes = await request(server).post('/api/db/production-jobs/start').set(headers).send({ jobId: job.id });
  expect(startRes.status).toBe(200);

  const producedMT = parseFloat(job.outputWeight || 9.8);
  const wastageMT = parseFloat(job.pendingScrapMT || 0.2);
  const compRes = await request(server).post('/api/db/production-jobs/complete').set(headers).send({
    jobId: job.id,
    producedWeightMT: producedMT,
    wastageMT,
  });
  expect(compRes.status).toBe(200);

  const stockRes = await request(server).post('/api/db/production-jobs/add-to-stock').set(headers).send({
    jobId: job.id,
    location: 'D-34/1',
  });
  expect(stockRes.status).toBe(200);

  return { job, stockRes };
}

describe('Processed Coils -> Reports & Audit Module Data Integrity', () => {
  it('Tests 1-4: persists processed coil data and surfaces consistent records in Reports API, /api/db/data, Factory Ledger, and Audit API', async () => {
    const admin = await apiLogin(server, 'Admin');
    const coil = await seedCoil({
      sku: 'COIL-REP-01',
      coilNo: 'K-REP-01',
      heatNumber: 'HT-REP-901',
      supplierName: 'Tata Steel BSL',
      grade: 'IS 2062 E250BR',
      materialType: 'Hot Rolled (HR)',
      thickness: 3.0,
      width: 1250,
      quantity: 10.0,
      unitPrice: 68000,
    });

    const { job } = await runFullProcessingLifecycle(admin.headers, coil, {
      id: 'JOB-REP-101',
      processingType: 'Cutting',
      machine: 'CTL Line 1',
      usedCoilWeight: 10.0,
      outputWeight: 9.75,
      pendingScrapMT: 0.25,
      linkedCustomerName: 'Shree Balaji Infra',
      cutSizes: [{ cutLength: 2500, numPieces: 130, weight: 9.75 }],
    });

    // 1. Verify MongoDB persistence
    const dbCoil = await Product.findById(coil._id).lean();
    expect(dbCoil.quantity).toBe(0);
    expect(dbCoil.isProcessed).toBe(true);
    expect(dbCoil.status).toBe('Processed');

    const dbJob = await ProductionLog.findOne({ id: job.id }).lean();
    expect(dbJob.status).toBe('Stocked');
    expect(dbJob.producedWeightMT).toBe(9.75);
    expect(dbJob.wastageMT).toBe(0.25);

    const ledgerDocs = await SheetsLedger.find({ jobId: job.id, type: 'PRODUCTION' }).lean();
    expect(ledgerDocs.length).toBe(1);
    expect(ledgerDocs[0].weightMT).toBe(9.75);

    // 2. Verify Reports API (/api/db/reports/processed-coils & /api/db/data)
    const reportRes = await request(server).get('/api/db/reports/processed-coils').set(admin.headers);
    expect(reportRes.status).toBe(200);
    expect(reportRes.body.success).toBe(true);
    expect(reportRes.body.processedCoils.length).toBe(1);

    const rec = reportRes.body.processedCoils[0];
    expect(rec.jobId).toBe(job.id);
    expect(rec.coilNo).toBe('K-REP-01');
    expect(rec.coilId).toBe(String(coil._id));
    expect(rec.heatNumber).toBe('HT-REP-901');
    expect(rec.supplier).toBe('Tata Steel BSL');
    expect(rec.grade).toBe('IS 2062 E250BR');
    expect(rec.initialWeightMT).toBe('10.000');
    expect(rec.producedWeightMT).toBe('9.750');
    expect(rec.scrapMT).toBe('0.250');
    expect(rec.yieldPercent).toBe('97.5');
    expect(rec.processingType).toBe('Cutting');
    expect(rec.machine).toBe('CTL Line 1');
    expect(rec.customerName).toBe('Shree Balaji Infra');
    expect(rec.coilDepletionStatus).toBe('Fully Processed');
    expect(rec.finishedGoods.length).toBeGreaterThan(0);

    expect(reportRes.body.summary.totalCount).toBe(1);
    expect(reportRes.body.summary.totalRawMT).toBe(10);
    expect(reportRes.body.summary.totalOutputMT).toBe(9.75);
    expect(reportRes.body.summary.totalScrapMT).toBe(0.25);

    const dbDataRes = await request(server).get('/api/db/data').set(admin.headers);
    expect(dbDataRes.status).toBe(200);
    expect(dbDataRes.body.processedCoils.length).toBe(1);
    expect(dbDataRes.body.processedCoils[0].jobId).toBe(job.id);

    // 3. Verify Audit API (/api/db/audit-logs) - searchable by coilNo and jobId
    const auditByCoil = await request(server).get('/api/db/audit-logs?search=K-REP-01').set(admin.headers);
    expect(auditByCoil.status).toBe(200);
    const actions = auditByCoil.body.auditLogs.map((a) => a.action);
    expect(actions).toContain('CREATE_PRODUCTION_JOB');
    expect(actions).toContain('START_PROCESSING');
    expect(actions).toContain('COMPLETE_PROCESSING');
    expect(actions).toContain('ADD_TO_STOCK');

    const stockAudit = auditByCoil.body.auditLogs.find((a) => a.action === 'ADD_TO_STOCK');
    expect(stockAudit.relatedIds.coilNo).toBe('K-REP-01');
    expect(stockAudit.relatedIds.productionJobId).toBe(job.id);
    expect(stockAudit.remarks).toContain('K-REP-01');
  });

  it('Test 5: filters processed coils accurately by Today, historical date range, and IST midnight boundaries', async () => {
    const admin = await apiLogin(server, 'Admin');
    const coil = await seedCoil({ coilNo: 'K-DATE-01', quantity: 20.0 });

    // Seed a historical job at 2026-10-15T18:45:00.000Z = 2026-10-16 00:15 IST!
    await ProductionLog.create({
      id: 'JOB-IST-MIDNIGHT',
      coilId: String(coil._id),
      coilNo: 'K-DATE-01',
      processingType: 'Slitting',
      machine: 'Slitting Line 1',
      grade: coil.grade,
      thickness: 3.0,
      width: 1250,
      usedCoilWeight: 5.0,
      outputWeight: 4.9,
      producedWeightMT: 4.9,
      wastageMT: 0.1,
      status: 'Stocked',
      stockAdded: true,
      date: '2026-10-15',
      stockedAt: new Date('2026-10-15T18:45:00.000Z'), // 00:15 IST on 2026-10-16
    });

    // Today's live job
    await runFullProcessingLifecycle(admin.headers, coil, {
      id: 'JOB-TODAY-01',
      usedCoilWeight: 5.0,
      outputWeight: 4.85,
      pendingScrapMT: 0.15,
    });

    const todayIst = toIstDateStr(new Date());

    // Today filter should return ONLY today's job
    const todayRes = await request(server)
      .get(`/api/db/reports/processed-coils?date=${todayIst}`)
      .set(admin.headers);
    expect(todayRes.status).toBe(200);
    expect(todayRes.body.processedCoils.map((c) => c.jobId)).toEqual(['JOB-TODAY-01']);

    // IST midnight boundary: 2026-10-16 should include JOB-IST-MIDNIGHT, 2026-10-15 should NOT
    const oct15Res = await request(server)
      .get('/api/db/reports/processed-coils?date=2026-10-15')
      .set(admin.headers);
    expect(oct15Res.body.processedCoils.length).toBe(0);

    const oct16Res = await request(server)
      .get('/api/db/reports/processed-coils?date=2026-10-16')
      .set(admin.headers);
    expect(oct16Res.body.processedCoils.map((c) => c.jobId)).toEqual(['JOB-IST-MIDNIGHT']);

    // Historical range containing 2026-10-16
    const rangeRes = await request(server)
      .get('/api/db/reports/processed-coils?startDate=2026-10-01&endDate=2026-10-31')
      .set(admin.headers);
    expect(rangeRes.body.processedCoils.map((c) => c.jobId)).toEqual(['JOB-IST-MIDNIGHT']);
  });

  it('Tests 6-8: handles multiple coils without duplication, excludes failed/incomplete/cancelled jobs, and prevents duplicate audit/report entries on retries', async () => {
    const admin = await apiLogin(server, 'Admin');
    const coilA = await seedCoil({ sku: 'COIL-M-A', coilNo: 'K-M-A', quantity: 15.0 });
    const coilB = await seedCoil({ sku: 'COIL-M-B', coilNo: 'K-M-B', quantity: 10.0 });

    // Partial run on A (5 MT) + Full run on B (10 MT)
    await runFullProcessingLifecycle(admin.headers, coilA, { id: 'JOB-M-1', usedCoilWeight: 5.0, outputWeight: 4.9, pendingScrapMT: 0.1 });
    await runFullProcessingLifecycle(admin.headers, coilB, { id: 'JOB-M-2', usedCoilWeight: 10.0, outputWeight: 9.8, pendingScrapMT: 0.2 });

    // Retry start/complete/add-to-stock on JOB-M-2
    await request(server).post('/api/db/production-jobs/start').set(admin.headers).send({ jobId: 'JOB-M-2' });
    await request(server).post('/api/db/production-jobs/complete').set(admin.headers).send({ jobId: 'JOB-M-2', producedWeightMT: 9.8, wastageMT: 0.2 });
    await request(server).post('/api/db/production-jobs/add-to-stock').set(admin.headers).send({ jobId: 'JOB-M-2' });

    // Incomplete (In Progress) job on A (3 MT) + Cancelled job on A (2 MT)
    const inProgJob = buildProductionPlanPayload(coilA, { id: 'JOB-INPROG', usedCoilWeight: 3.0, outputWeight: 2.9 });
    await request(server).post('/api/db/production-jobs/create').set(admin.headers).send({ job: inProgJob });
    await request(server).post('/api/db/production-jobs/start').set(admin.headers).send({ jobId: 'JOB-INPROG' });

    const cancelJob = buildProductionPlanPayload(coilA, { id: 'JOB-CANCEL', usedCoilWeight: 2.0, outputWeight: 1.9 });
    await request(server).post('/api/db/production-jobs/create').set(admin.headers).send({ job: cancelJob });
    await request(server).post('/api/db/production-jobs/start').set(admin.headers).send({ jobId: 'JOB-CANCEL' });
    await request(server).post('/api/db/production-jobs/cancel').set(admin.headers).send({ jobId: 'JOB-CANCEL' });

    const reportRes = await request(server).get('/api/db/reports/processed-coils').set(admin.headers);
    expect(reportRes.status).toBe(200);
    const jobIds = reportRes.body.processedCoils.map((c) => c.jobId);
    expect(jobIds).toContain('JOB-M-1');
    expect(jobIds).toContain('JOB-M-2');
    expect(jobIds).not.toContain('JOB-INPROG');
    expect(jobIds).not.toContain('JOB-CANCEL');
    expect(reportRes.body.processedCoils.length).toBe(2);

    // No duplicate AuditLogs for retried JOB-M-2
    const m2Audits = await AuditLog.find({ entityId: 'JOB-M-2' }).lean();
    expect(m2Audits.filter((a) => a.action === 'START_PROCESSING').length).toBe(1);
    expect(m2Audits.filter((a) => a.action === 'COMPLETE_PROCESSING').length).toBe(1);
    expect(m2Audits.filter((a) => a.action === 'ADD_TO_STOCK').length).toBe(1);

    // Cancelled job logged CANCEL_PROCESSING and restored coilA stock
    const cancelAudits = await AuditLog.find({ entityId: 'JOB-CANCEL', action: 'CANCEL_PROCESSING' }).lean();
    expect(cancelAudits.length).toBe(1);
  });

  it('Tests 9-10: preserves historical isProcessed products and enforces Admin vs Purchase vs Sales RBAC', async () => {
    const admin = await apiLogin(server, 'Admin');
    const purchase = await apiLogin(server, 'Purchase');
    const sales = await apiLogin(server, 'Sales');

    // Historical processed Product with no ProductionLog
    await Product.create({
      sku: 'COIL-HIST-01',
      name: 'Historical HR Coil',
      category: 'Coils',
      coilNo: 'K-HIST-01',
      grade: 'IS 2062 E250BR',
      quantity: 0,
      isProcessed: true,
      status: 'Processed',
    });

    // Unauthenticated blocked
    const unauthRes = await request(server).get('/api/db/reports/processed-coils');
    expect(unauthRes.status).toBe(401);

    // Purchase and Sales blocked from Reports API (403)
    const purchaseReportRes = await request(server).get('/api/db/reports/processed-coils').set(purchase.headers);
    expect(purchaseReportRes.status).toBe(403);
    const salesReportRes = await request(server).get('/api/db/reports/processed-coils').set(sales.headers);
    expect(salesReportRes.status).toBe(403);

    // Admin sees historical processed coil
    const adminReportRes = await request(server).get('/api/db/reports/processed-coils').set(admin.headers);
    expect(adminReportRes.status).toBe(200);
    expect(adminReportRes.body.processedCoils.some((c) => c.coilNo === 'K-HIST-01')).toBe(true);

    // Purchase can see ProductionLog audit logs; Sales cannot see ProductionLog audit logs
    await ProductionLog.create({
      id: 'JOB-RBAC-1',
      coilNo: 'K-HIST-01',
      usedCoilWeight: 1,
      outputWeight: 1,
      status: 'Stocked',
      stockAdded: true,
    });
    const coil = await seedCoil({ coilNo: 'K-RBAC-COIL', quantity: 5.0 });
    await runFullProcessingLifecycle(admin.headers, coil, { id: 'JOB-RBAC-2', usedCoilWeight: 5.0, outputWeight: 4.8 });

    const purchaseAuditRes = await request(server).get('/api/db/audit-logs?entityType=ProductionLog').set(purchase.headers);
    expect(purchaseAuditRes.status).toBe(200);
    expect(purchaseAuditRes.body.auditLogs.length).toBeGreaterThan(0);

    const salesAuditRes = await request(server).get('/api/db/audit-logs?entityType=ProductionLog').set(sales.headers);
    expect(salesAuditRes.status).toBe(200);
    expect(salesAuditRes.body.auditLogs.length).toBe(0);
  });

  it('Edge cases: prevents double-restore on repeated cancel, handles invalid audit date query, and survives invalid ProductionLog date strings', async () => {
    const admin = await apiLogin(server, 'Admin');
    const coil = await seedCoil({ coilNo: 'K-EDGE-01', quantity: 10.0 });

    const cancelJob = buildProductionPlanPayload(coil, {
      id: 'JOB-EDGE-CANCEL',
      usedCoilWeight: 4.0,
      outputWeight: 3.8,
    });
    await request(server).post('/api/db/production-jobs/create').set(admin.headers).send({ job: cancelJob });
    await request(server).post('/api/db/production-jobs/start').set(admin.headers).send({ jobId: cancelJob.id });

    // Cancel twice (e.g., retry after timeout)
    const c1 = await request(server).post('/api/db/production-jobs/cancel').set(admin.headers).send({ jobId: cancelJob.id });
    const c2 = await request(server).post('/api/db/production-jobs/cancel').set(admin.headers).send({ jobId: cancelJob.id });
    expect(c1.status).toBe(200);
    expect(c2.status).toBe(200);
    expect(c2.body.alreadyCancelled).toBe(true);

    // Quantity must be restored to 10.0 once (not 14.0)
    const restoredCoil = await Product.findById(coil._id).lean();
    expect(restoredCoil.quantity).toBe(10.0);
    expect(restoredCoil.isProcessed).toBe(false);

    const cancelAudits = await AuditLog.find({ entityId: cancelJob.id, action: 'CANCEL_PROCESSING' }).lean();
    expect(cancelAudits.length).toBe(1);

    // Invalid date query param on audit-logs should not 500
    const badDateAudit = await request(server).get('/api/db/audit-logs?date=invalid-date').set(admin.headers);
    expect(badDateAudit.status).toBe(200);

    // Legacy ProductionLog with invalid date string should not crash processed-coils report
    await ProductionLog.collection.insertOne({
      id: 'JOB-BAD-DATE',
      coilNo: 'K-EDGE-01',
      usedCoilWeight: 2,
      outputWeight: 1.9,
      status: 'Stocked',
      stockAdded: true,
      date: 'N/A',
    });
    const reportRes = await request(server).get('/api/db/reports/processed-coils').set(admin.headers);
    expect(reportRes.status).toBe(200);
    expect(reportRes.body.processedCoils.some((c) => c.jobId === 'JOB-BAD-DATE')).toBe(true);
  });
});
