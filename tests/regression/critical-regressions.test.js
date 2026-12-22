import { describe, it, expect, beforeAll, afterAll, beforeEach } from 'vitest';
import request from 'supertest';
import { startIsolatedTestDb, clearTestDb, stopIsolatedTestDb } from '../helpers/dbGuard.js';
import { createTestServer } from '../helpers/testApp.js';
import { apiLogin } from '../helpers/authHelpers.js';
import { seedCoil, buildProductionPlanPayload } from '../helpers/fixtures.js';
import { Product } from '../../models/Product.js';
import { SheetsLedger } from '../../models/SheetsLedger.js';
import { InwardLog } from '../../models/InwardLog.js';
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

describe('Critical Regression Suite', () => {
  it('Regression 1 & 3: Rejected Requests count and list reflect rejections immediately and persist across refresh', async () => {
    const purchase = await apiLogin(server, 'Purchase');
    const admin = await apiLogin(server, 'Admin');
    const coil = await seedCoil({ coilNo: 'K-REG-1' });
    const job = buildProductionPlanPayload(coil, { id: 'JOB-REG-REJ-1' });

    const createRes = await request(server)
      .post('/api/db/production-jobs/create')
      .set(purchase.headers)
      .send({ job });

    await request(server)
      .post('/api/db/approval-queue/reject')
      .set(admin.headers)
      .send({ requestId: createRes.body.approvalRequestId, remarks: 'Verify dimensions' });

    const countRes = await request(server).get('/api/db/rejected-orders/count').set(purchase.headers);
    const listRes = await request(server).get('/api/db/rejected-orders').set(purchase.headers);

    expect(countRes.status).toBe(200);
    expect(countRes.body.count).toBe(1);
    expect(listRes.status).toBe(200);
    expect(listRes.body.rejectedOrders.length).toBe(1);
    expect(listRes.body.rejectedOrders[0].referenceId).toBe(job.id);
  });

  it('Regression 2: Inventory data persists in MongoDB and reloads cleanly via /api/db/data', async () => {
    const admin = await apiLogin(server, 'Admin');
    await seedCoil({ sku: 'COIL-PERSIST-1', coilNo: 'K-PERSIST-1', unitPrice: 77777 });

    const dataRes = await request(server).get('/api/db/data').set(admin.headers);
    expect(dataRes.status).toBe(200);
    expect(dataRes.body.isConnected).toBe(true);
    const found = dataRes.body.products.find((p) => p.sku === 'COIL-PERSIST-1');
    expect(found).toBeTruthy();
    expect(found.unitPrice).toBe(77777);
  });

  it('Regression 4: Add to Stock prevents duplicate finished coils on normal, repeated, concurrent, and retry requests', async () => {
    const admin = await apiLogin(server, 'Admin');
    const coil = await seedCoil({ coilNo: 'K-DUP-1', quantity: 20.0, unitPrice: 73000 });
    const job = buildProductionPlanPayload(coil, {
      id: 'JOB-DUP-STOCK-1',
      usedCoilWeight: 10.0,
      outputWeight: 9.8,
      pendingScrapMT: 0.2,
    });

    await request(server).post('/api/db/production-jobs/create').set(admin.headers).send({ job });
    await request(server).post('/api/db/production-jobs/start').set(admin.headers).send({ jobId: job.id });
    await request(server).post('/api/db/production-jobs/complete').set(admin.headers).send({
      jobId: job.id,
      producedWeightMT: 9.8,
      wastageMT: 0.2,
    });

    // Two concurrent Add to Stock requests + one sequential retry
    const [r1, r2] = await Promise.all([
      request(server).post('/api/db/production-jobs/add-to-stock').set(admin.headers).send({ jobId: job.id }),
      request(server).post('/api/db/production-jobs/add-to-stock').set(admin.headers).send({ jobId: job.id }),
    ]);
    const r3 = await request(server).post('/api/db/production-jobs/add-to-stock').set(admin.headers).send({ jobId: job.id });

    expect(r1.status).toBe(200);
    expect(r2.status).toBe(200);
    expect(r3.status).toBe(200);

    // Exactly 1 finished Sheet + 1 Scrap item = 2 products total (never duplicated)
    const finishedSheets = await Product.find({ jobId: job.id, category: 'Sheets' }).lean();
    const ledgerEntries = await SheetsLedger.find({ jobId: job.id, type: 'PRODUCTION' }).lean();
    const stockAudits = await AuditLog.find({ entityId: job.id, action: 'ADD_TO_STOCK' }).lean();

    expect(finishedSheets.length).toBe(1);
    expect(ledgerEntries.length).toBe(1);
    expect(stockAudits.length).toBe(1);
  });

  it('Regression 5: Factory Ledger never double-counts Sheets Production even when legacy InwardLog exists', async () => {
    const admin = await apiLogin(server, 'Admin');
    const coil = await seedCoil({ coilNo: 'K-LED-1', quantity: 20.0, unitPrice: 70000 });
    const job = buildProductionPlanPayload(coil, {
      id: 'JOB-LED-DEDUP-1',
      usedCoilWeight: 10.0,
      outputWeight: 9.5,
      pendingScrapMT: 0.5,
      cutSizes: [{ cutLength: 2500, numPieces: 120, weight: 9.5 }],
    });

    await request(server).post('/api/db/production-jobs/create').set(admin.headers).send({ job });
    await request(server).post('/api/db/production-jobs/start').set(admin.headers).send({ jobId: job.id });
    await request(server).post('/api/db/production-jobs/complete').set(admin.headers).send({
      jobId: job.id,
      producedWeightMT: 9.5,
      wastageMT: 0.5,
    });
    await request(server).post('/api/db/production-jobs/add-to-stock').set(admin.headers).send({ jobId: job.id });

    // Simulate legacy duplicate InwardLog entry for the same job
    await InwardLog.create({
      productId: 'legacy-1',
      productName: 'HR Cut Steel Sheets',
      sku: 'SHT-LEGACY-1',
      type: 'PRODUCTION_OUTPUT',
      coilNo: coil.coilNo,
      quantityMT: 9.5,
      date: new Date(),
      remarks: `Production Output Job ${job.id}`,
    });

    const todayIst = new Intl.DateTimeFormat('en-CA', { timeZone: 'Asia/Kolkata' }).format(new Date());
    const ledgerRes = await request(server)
      .get(`/api/db/sheets-ledger?date=${todayIst}&tab=Sheets`)
      .set(admin.headers);

    expect(ledgerRes.status).toBe(200);
    expect(ledgerRes.body.summary.totalProductionMT).toBeCloseTo(9.5, 3);
    expect(ledgerRes.body.transactions.filter((t) => (t.type || t.txType) === 'PRODUCTION').length).toBe(1);
  });

  it('Regression 6 & 7: Reports data includes completed ProductionLogs with original coil rate carried into sheet stock', async () => {
    const admin = await apiLogin(server, 'Admin');
    const coil = await seedCoil({ coilNo: 'K-RATE-99', quantity: 15.0, unitPrice: 81250, costPrice: 78000 });
    const job = buildProductionPlanPayload(coil, {
      id: 'JOB-RATE-99',
      usedCoilWeight: 8.0,
      outputWeight: 7.8,
      pendingScrapMT: 0.2,
      cutSizes: [{ cutLength: 2500, numPieces: 100, weight: 7.8 }],
    });

    await request(server).post('/api/db/production-jobs/create').set(admin.headers).send({ job });
    await request(server).post('/api/db/production-jobs/start').set(admin.headers).send({ jobId: job.id });
    await request(server).post('/api/db/production-jobs/complete').set(admin.headers).send({
      jobId: job.id,
      producedWeightMT: 7.8,
      wastageMT: 0.2,
    });
    await request(server).post('/api/db/production-jobs/add-to-stock').set(admin.headers).send({ jobId: job.id });

    const dataRes = await request(server).get('/api/db/data').set(admin.headers);
    const stockedJob = dataRes.body.productionLogs.find((l) => l.id === job.id);
    const finishedSheet = dataRes.body.products.find((p) => p.jobId === job.id && p.category === 'Sheets');

    expect(stockedJob).toBeTruthy();
    expect(stockedJob.status).toBe('Stocked');
    expect(stockedJob.producedWeightMT).toBe(7.8);
    expect(stockedJob.sourceCoilRate).toBe(81250);

    expect(finishedSheet).toBeTruthy();
    expect(finishedSheet.unitPrice).toBe(81250);
    expect(finishedSheet.costPrice).toBe(78000);
  });
});
