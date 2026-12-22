import { describe, it, expect, beforeAll, afterAll, beforeEach } from 'vitest';
import request from 'supertest';
import { startIsolatedTestDb, clearTestDb, stopIsolatedTestDb } from '../helpers/dbGuard.js';
import { createTestServer } from '../helpers/testApp.js';
import { apiLogin } from '../helpers/authHelpers.js';
import { seedCoil, seedSlitCoil, buildProductionPlanPayload } from '../helpers/fixtures.js';
import { Product } from '../../models/Product.js';
import { AuditLog } from '../../models/AuditLog.js';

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

describe('Inventory Delete Approval & Rejection Workflows', () => {
  it('retains inventory item when Admin rejects Purchase delete request, and deletes when approved', async () => {
    const purchase = await apiLogin(server, 'Purchase');
    const admin = await apiLogin(server, 'Admin');
    const coil = await seedCoil({ sku: 'COIL-DEL-1', coilNo: 'K-DEL-1', quantity: 12.0 });

    // Submit delete request 1 -> Admin rejects
    await request(server)
      .post('/api/db/approval-queue/submit')
      .set(purchase.headers)
      .send({
        requestId: 'APPR-DEL-REJ-1',
        requestType: 'INVENTORY_DELETE',
        module: 'Inventory',
        referenceId: coil.sku,
        referenceModel: 'Product',
        title: `Delete ${coil.sku}`,
        requestData: { productId: coil.sku, sku: coil.sku, coilNo: coil.coilNo },
      });

    // Item still exists while pending
    expect(await Product.findOne({ sku: coil.sku })).toBeTruthy();

    const rejRes = await request(server)
      .post('/api/db/approval-queue/reject')
      .set(admin.headers)
      .send({ requestId: 'APPR-DEL-REJ-1', remarks: 'Coil is allocated to upcoming order' });
    expect(rejRes.status).toBe(200);
    expect(await Product.findOne({ sku: coil.sku })).toBeTruthy();

    // Submit delete request 2 -> Admin approves
    await request(server)
      .post('/api/db/approval-queue/submit')
      .set(purchase.headers)
      .send({
        requestId: 'APPR-DEL-APP-1',
        requestType: 'INVENTORY_DELETE',
        module: 'Inventory',
        referenceId: coil.sku,
        referenceModel: 'Product',
        title: `Delete ${coil.sku}`,
        requestData: { productId: coil.sku, sku: coil.sku, coilNo: coil.coilNo },
      });

    const appRes = await request(server)
      .post('/api/db/approval-queue/approve')
      .set(admin.headers)
      .send({ requestId: 'APPR-DEL-APP-1', remarks: 'Confirmed obsolete' });
    expect(appRes.status).toBe(200);
    expect(await Product.findOne({ sku: coil.sku })).toBeNull();
  });
});

describe('Concurrent Start Processing & Factory Ledger Reconciliation', () => {
  it('handles concurrent Start Processing calls atomically with single stock deduction and single AuditLog', async () => {
    const admin = await apiLogin(server, 'Admin');
    const coil = await seedCoil({ coilNo: 'K-CONC-1', quantity: 20.0, unitPrice: 70000 });
    const job = buildProductionPlanPayload(coil, { id: 'JOB-CONC-1', usedCoilWeight: 8.0, outputWeight: 7.8 });

    await request(server).post('/api/db/production-jobs/create').set(admin.headers).send({ job });

    const [s1, s2] = await Promise.all([
      request(server).post('/api/db/production-jobs/start').set(admin.headers).send({ jobId: job.id }),
      request(server).post('/api/db/production-jobs/start').set(admin.headers).send({ jobId: job.id }),
    ]);

    expect(s1.status).toBe(200);
    expect(s2.status).toBe(200);

    const updatedCoil = await Product.findById(coil._id).lean();
    expect(updatedCoil.quantity).toBe(12.0); // Deducted exactly once (20 - 8 = 12)

    const startAudits = await AuditLog.find({ entityId: job.id, action: 'START_PROCESSING' }).lean();
    expect(startAudits.length).toBe(1);
  });

  it('reconciles Factory Ledger across Slit Coil consumption (CTL) and finished sheet output', async () => {
    const admin = await apiLogin(server, 'Admin');
    const slitCoil = await seedSlitCoil({ coilNo: 'SL-REC-1', quantity: 10.0, unitPrice: 68000 });
    const ctlJob = buildProductionPlanPayload(slitCoil, {
      id: 'JOB-REC-CTL-1',
      processingType: 'CTL',
      sourceCategory: 'Slit Coils',
      usedCoilWeight: 4.0,
      outputWeight: 3.85,
      pendingScrapMT: 0.15,
      cutSizes: [{ cutLength: 2500, numPieces: 80, weight: 3.85 }],
    });

    await request(server).post('/api/db/production-jobs/create').set(admin.headers).send({ job: ctlJob });
    await request(server).post('/api/db/production-jobs/start').set(admin.headers).send({ jobId: ctlJob.id });
    await request(server).post('/api/db/production-jobs/complete').set(admin.headers).send({
      jobId: ctlJob.id,
      producedWeightMT: 3.85,
      wastageMT: 0.15,
    });
    await request(server).post('/api/db/production-jobs/add-to-stock').set(admin.headers).send({ jobId: ctlJob.id });

    const todayIst = new Intl.DateTimeFormat('en-CA', { timeZone: 'Asia/Kolkata' }).format(new Date());
    const sheetsLedger = await request(server)
      .get(`/api/db/sheets-ledger?date=${todayIst}&tab=Sheets`)
      .set(admin.headers);
    const slitLedger = await request(server)
      .get(`/api/db/sheets-ledger?date=${todayIst}&tab=Slit%20Coils`)
      .set(admin.headers);

    expect(sheetsLedger.status).toBe(200);
    expect(sheetsLedger.body.summary.totalProductionMT).toBeCloseTo(3.85, 3);
    expect(slitLedger.status).toBe(200);
    expect(slitLedger.body.summary.totalDispatchMT).toBeCloseTo(4.0, 3);
  });
});

describe('Session Expiration, Error Handling & RBAC Matrix', () => {
  it('rejects expired/tampered tokens with 401 and prevents invalid state transitions without false AuditLogs', async () => {
    const expiredRes = await request(server)
      .get('/api/db/audit-logs')
      .set({ Authorization: 'Bearer invalid.expired.token' });
    expect(expiredRes.status).toBe(401);

    const admin = await apiLogin(server, 'Admin');
    const coil = await seedCoil({ coilNo: 'K-ERR-1' });
    const job = buildProductionPlanPayload(coil, { id: 'JOB-ERR-1' });
    await request(server).post('/api/db/production-jobs/create').set(admin.headers).send({ job });

    // Completing before starting must fail with 400 and create no COMPLETE_PROCESSING audit
    const badComplete = await request(server)
      .post('/api/db/production-jobs/complete')
      .set(admin.headers)
      .send({ jobId: job.id, producedWeightMT: 5.0 });
    expect(badComplete.status).toBe(400);
    expect(await AuditLog.countDocuments({ entityId: job.id, action: 'COMPLETE_PROCESSING' })).toBe(0);

    // Add to stock before completing must fail with 400
    const badStock = await request(server)
      .post('/api/db/production-jobs/add-to-stock')
      .set(admin.headers)
      .send({ jobId: job.id });
    expect(badStock.status).toBe(400);
    expect(await AuditLog.countDocuments({ entityId: job.id, action: 'ADD_TO_STOCK' })).toBe(0);
  });

  it('enforces RBAC across Sales and Purchase roles for approval, ranking, and production actions', async () => {
    const sales = await apiLogin(server, 'Sales');
    const purchase = await apiLogin(server, 'Purchase');

    expect((await request(server).post('/api/db/production-jobs/create').set(sales.headers).send({ job: {} })).status).toBe(403);
    expect((await request(server).post('/api/db/production-jobs/rank').set(purchase.headers).send({ line: 'Cutting', rankedJobIds: [] })).status).toBe(403);
    expect((await request(server).post('/api/db/production-jobs/start').set(purchase.headers).send({ jobId: 'ANY' })).status).toBe(403);
    expect((await request(server).post('/api/db/approval-queue/approve').set(purchase.headers).send({ requestId: 'ANY' })).status).toBe(403);
    expect((await request(server).post('/api/db/approval-queue/reject').set(sales.headers).send({ requestId: 'ANY', remarks: 'No' })).status).toBe(403);
  });
});
