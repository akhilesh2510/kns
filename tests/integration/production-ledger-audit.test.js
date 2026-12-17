import { describe, it, expect, beforeAll, afterAll, beforeEach } from 'vitest';
import request from 'supertest';
import { startIsolatedTestDb, clearTestDb, stopIsolatedTestDb } from '../helpers/dbGuard.js';
import { createTestServer } from '../helpers/testApp.js';
import { apiLogin } from '../helpers/authHelpers.js';
import { seedCoil, seedSlitCoil, buildProductionPlanPayload } from '../helpers/fixtures.js';
import { Product } from '../../models/Product.js';
import { ProductionLog } from '../../models/ProductionLog.js';
import { SheetsLedger } from '../../models/SheetsLedger.js';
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

describe('Production Planning, Execution, Factory Ledger & CTL Workflow', () => {
  it('executes full Purchase -> Admin Approve -> Rank -> Start -> Complete -> Add to Stock lifecycle for Sheets Production', async () => {
    const purchase = await apiLogin(server, 'Purchase');
    const admin = await apiLogin(server, 'Admin');
    const coil = await seedCoil({ coilNo: 'K-CUT-01', quantity: 20.0, unitPrice: 74500, costPrice: 70000 });
    const job = buildProductionPlanPayload(coil, {
      id: 'JOB-CUT-101',
      processingType: 'Cutting',
      grade: 'IS 3502',
      materialType: 'Chequered HR Coil',
      usedCoilWeight: 10.0,
      outputWeight: 9.8,
      pendingScrapMT: 0.2,
    });

    // 1. Purchase creates plan -> Pending Approval
    const createRes = await request(server)
      .post('/api/db/production-jobs/create')
      .set(purchase.headers)
      .send({ job });
    expect(createRes.status).toBe(200);
    expect(createRes.body.pendingApproval).toBe(true);

    // 2. Admin approves -> enters Priority Queue
    const approveRes = await request(server)
      .post('/api/db/approval-queue/approve')
      .set(admin.headers)
      .send({ requestId: createRes.body.approvalRequestId, remarks: 'Approved for Cutting' });
    expect(approveRes.status).toBe(200);

    // 3. Start Processing -> deducts source coil stock once
    const startRes = await request(server)
      .post('/api/db/production-jobs/start')
      .set(admin.headers)
      .send({ jobId: job.id });
    expect(startRes.status).toBe(200);
    expect(startRes.body.job.status).toBe('In Progress');

    const coilAfterStart = await Product.findById(coil._id).lean();
    expect(coilAfterStart.quantity).toBe(10.0);

    // 4. Complete Processing
    const compRes = await request(server)
      .post('/api/db/production-jobs/complete')
      .set(admin.headers)
      .send({ jobId: job.id, producedWeightMT: 9.8, wastageMT: 0.2 });
    expect(compRes.status).toBe(200);
    expect(compRes.body.job.status).toBe('Completed');

    // 5. Add to Stock
    const stockRes = await request(server)
      .post('/api/db/production-jobs/add-to-stock')
      .set(admin.headers)
      .send({ jobId: job.id, location: 'D-34/1' });
    expect(stockRes.status).toBe(200);
    expect(stockRes.body.job.status).toBe('Stocked');

    // Finished sheet must inherit source coil rate (74500) and Chequered HR Coil / IS 3502
    const finishedSheets = await Product.find({ jobId: job.id, category: 'Sheets' }).lean();
    expect(finishedSheets.length).toBe(1);
    expect(finishedSheets[0].unitPrice).toBe(74500);
    expect(finishedSheets[0].costPrice).toBe(70000);
    expect(finishedSheets[0].grade).toBe('IS 3502');
    expect(finishedSheets[0].materialType).toBe('Chequered HR Coil');

    // Factory Ledger must have exactly 1 PRODUCTION entry
    const ledgerDocs = await SheetsLedger.find({ jobId: job.id, type: 'PRODUCTION' }).lean();
    expect(ledgerDocs.length).toBe(1);
    expect(ledgerDocs[0].weightMT).toBe(9.8);

    // AuditLog must have START_PROCESSING, COMPLETE_PROCESSING, ADD_TO_STOCK
    const audits = await AuditLog.find({ entityId: job.id }).lean();
    const actions = audits.map((a) => a.action);
    expect(actions).toContain('START_PROCESSING');
    expect(actions).toContain('COMPLETE_PROCESSING');
    expect(actions).toContain('ADD_TO_STOCK');
  });

  it('supports Slitting and CTL processing on Slit Coils with accurate ledger outward & sheet inward', async () => {
    const admin = await apiLogin(server, 'Admin');
    const slitCoil = await seedSlitCoil({ coilNo: 'SL-CTL-01', quantity: 10.0, unitPrice: 69500, costPrice: 65000 });

    const ctlJob = buildProductionPlanPayload(slitCoil, {
      id: 'JOB-CTL-SLIT-1',
      processingType: 'CTL',
      sourceCategory: 'Slit Coils',
      usedCoilWeight: 5.0,
      outputWeight: 4.9,
      pendingScrapMT: 0.1,
      cutSizes: [{ cutLength: 2500, numPieces: 100, weight: 4.9 }],
    });

    const createRes = await request(server)
      .post('/api/db/production-jobs/create')
      .set(admin.headers)
      .send({ job: ctlJob });
    expect(createRes.status).toBe(200);
    expect(createRes.body.job.processingType).toBe('CTL');

    await request(server).post('/api/db/production-jobs/start').set(admin.headers).send({ jobId: ctlJob.id });
    await request(server).post('/api/db/production-jobs/complete').set(admin.headers).send({
      jobId: ctlJob.id,
      producedWeightMT: 4.9,
      wastageMT: 0.1,
    });
    const stockRes = await request(server).post('/api/db/production-jobs/add-to-stock').set(admin.headers).send({
      jobId: ctlJob.id,
    });
    expect(stockRes.status).toBe(200);

    // Slit Coil source deducted from 10.0 to 5.0
    const updatedSlit = await Product.findById(slitCoil._id).lean();
    expect(updatedSlit.quantity).toBe(5.0);

    // Outward ledger recorded for consumed Slit Coil + Production ledger recorded for Cut Sheets
    const outward = await SheetsLedger.find({ jobId: ctlJob.id, type: 'OUTWARD' }).lean();
    const prod = await SheetsLedger.find({ jobId: ctlJob.id, type: 'PRODUCTION' }).lean();
    expect(outward.length).toBe(1);
    expect(outward[0].weightMT).toBe(5.0);
    expect(prod.length).toBe(1);
    expect(prod[0].weightMT).toBe(4.9);

    // Finished sheet inherits Slit Coil rate (69500)
    const sheets = await Product.find({ jobId: ctlJob.id, category: 'Sheets' }).lean();
    expect(sheets.length).toBe(1);
    expect(sheets[0].unitPrice).toBe(69500);

    // Verify persisted ProductionLog preserves CTL processingType
    const savedJob = await ProductionLog.findOne({ id: ctlJob.id }).lean();
    expect(savedJob.processingType).toBe('CTL');
    expect(savedJob.status).toBe('Stocked');
  });
});
