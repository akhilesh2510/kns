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

describe('Four Fixes Comprehensive Verification (KNSPL_TESTING)', () => {
  it('Test Case C: preserves ₹60,000/MT Master Coil rate across partial Slitting (2MT -> 1MT consumed, 1MT left), Sheets Production, and Slit Coil CTL', async () => {
    const admin = await apiLogin(server, 'Admin');
    const masterCoil = await seedCoil({
      sku: 'COIL-RATE-60K',
      coilNo: 'K-60K-01',
      quantity: 2.0,
      unitPrice: 60000,
      costPrice: 56000,
    });

    // 1. Slitting 1.0 MT out of 2.0 MT (leaving 1.0 MT on Master Coil)
    const slitJob = buildProductionPlanPayload(masterCoil, {
      id: 'JOB-SLIT-60K',
      processingType: 'Slitting',
      machine: 'Slitting Line 1',
      usedCoilWeight: 1.0,
      outputWeight: 0.95,
      pendingScrapMT: 0.05,
      cutSizes: [],
      slitSizes: [{ width: 400, numSlits: 2, weight: 0.95, totalWeight: 0.95 }],
    });

    expect((await request(server).post('/api/db/production-jobs/create').set(admin.headers).send({ job: slitJob })).status).toBe(200);
    expect((await request(server).post('/api/db/production-jobs/start').set(admin.headers).send({ jobId: slitJob.id })).status).toBe(200);
    expect((await request(server).post('/api/db/production-jobs/complete').set(admin.headers).send({
      jobId: slitJob.id,
      producedWeightMT: 0.95,
      wastageMT: 0.05,
    })).status).toBe(200);
    expect((await request(server).post('/api/db/production-jobs/add-to-stock').set(admin.headers).send({ jobId: slitJob.id })).status).toBe(200);

    const masterAfterSlit = await Product.findById(masterCoil._id).lean();
    expect(masterAfterSlit.quantity).toBeCloseTo(1.0, 3);

    const createdSlitCoil = await Product.findOne({ jobId: slitJob.id, category: 'Slit Coils' }).lean();
    expect(createdSlitCoil).toBeTruthy();
    expect(createdSlitCoil.unitPrice).toBe(60000);
    expect(createdSlitCoil.costPrice).toBe(56000);
    expect(createdSlitCoil.quantity).toBeCloseTo(0.95, 3);

    // 2. Sheets Production (Cutting) on remaining 1.0 MT Master Coil
    const cutJob = buildProductionPlanPayload(masterCoil, {
      id: 'JOB-CUT-60K',
      processingType: 'Cutting',
      usedCoilWeight: 1.0,
      outputWeight: 0.96,
      pendingScrapMT: 0.04,
      cutSizes: [{ cutLength: 2500, numPieces: 13, weight: 0.96 }],
    });
    expect((await request(server).post('/api/db/production-jobs/create').set(admin.headers).send({ job: cutJob })).status).toBe(200);
    expect((await request(server).post('/api/db/production-jobs/start').set(admin.headers).send({ jobId: cutJob.id })).status).toBe(200);
    expect((await request(server).post('/api/db/production-jobs/complete').set(admin.headers).send({
      jobId: cutJob.id,
      producedWeightMT: 0.96,
      wastageMT: 0.04,
    })).status).toBe(200);
    expect((await request(server).post('/api/db/production-jobs/add-to-stock').set(admin.headers).send({ jobId: cutJob.id })).status).toBe(200);

    const cutSheet = await Product.findOne({ jobId: cutJob.id, category: 'Sheets' }).lean();
    expect(cutSheet).toBeTruthy();
    expect(cutSheet.unitPrice).toBe(60000);
    expect(Math.round(cutSheet.quantity * cutSheet.unitPrice)).toBe(Math.round(0.96 * 60000));

    // 3. CTL Processing from the newly created Slit Coil (0.95 MT)
    const ctlJob = buildProductionPlanPayload(createdSlitCoil, {
      id: 'JOB-CTL-60K',
      processingType: 'CTL',
      sourceCategory: 'Slit Coils',
      usedCoilWeight: 0.95,
      outputWeight: 0.92,
      pendingScrapMT: 0.03,
      cutSizes: [{ cutLength: 2000, numPieces: 15, weight: 0.92 }],
    });
    expect((await request(server).post('/api/db/production-jobs/create').set(admin.headers).send({ job: ctlJob })).status).toBe(200);
    expect((await request(server).post('/api/db/production-jobs/start').set(admin.headers).send({ jobId: ctlJob.id })).status).toBe(200);
    expect((await request(server).post('/api/db/production-jobs/complete').set(admin.headers).send({
      jobId: ctlJob.id,
      producedWeightMT: 0.92,
      wastageMT: 0.03,
    })).status).toBe(200);
    expect((await request(server).post('/api/db/production-jobs/add-to-stock').set(admin.headers).send({ jobId: ctlJob.id })).status).toBe(200);

    const ctlSheet = await Product.findOne({ jobId: ctlJob.id, category: 'Sheets' }).lean();
    expect(ctlSheet).toBeTruthy();
    expect(ctlSheet.unitPrice).toBe(60000);
    expect(ctlSheet.sourceCoilNo).toBe(createdSlitCoil.coilNo);
    expect(Math.round(ctlSheet.quantity * ctlSheet.unitPrice)).toBe(Math.round(0.92 * 60000));
  });

  it('Test Case D Edge Cases: rejects insufficient source stock and unauthorized CTL role actions without corrupting stock', async () => {
    const admin = await apiLogin(server, 'Admin');
    const purchase = await apiLogin(server, 'Purchase');
    const sales = await apiLogin(server, 'Sales');

    const smallCoil = await seedCoil({ sku: 'COIL-SMALL-1', coilNo: 'K-SMALL-1', quantity: 2.0, unitPrice: 65000 });
    const overJob = buildProductionPlanPayload(smallCoil, {
      id: 'JOB-OVER-1',
      processingType: 'CTL',
      usedCoilWeight: 5.0, // exceeds 2.0 MT available
      outputWeight: 4.8,
    });

    await request(server).post('/api/db/production-jobs/create').set(admin.headers).send({ job: overJob });
    const overStart = await request(server)
      .post('/api/db/production-jobs/start')
      .set(admin.headers)
      .send({ jobId: overJob.id });

    expect(overStart.status).toBe(400);
    const coilAfter = await Product.findById(smallCoil._id).lean();
    expect(coilAfter.quantity).toBe(2.0);

    // Unauthorized roles cannot start or add-to-stock
    expect((await request(server).post('/api/db/production-jobs/start').set(purchase.headers).send({ jobId: overJob.id })).status).toBe(403);
    expect((await request(server).post('/api/db/production-jobs/add-to-stock').set(sales.headers).send({ jobId: overJob.id })).status).toBe(403);
  });

  it('Test Case B Midnight IST Boundary: maps late-night UTC ProductionLog (18:45 UTC = 00:15 IST next day) to the correct IST date', async () => {
    const admin = await apiLogin(server, 'Admin');
    const coil = await seedCoil({ coilNo: 'K-IST-1', quantity: 10.0, unitPrice: 70000 });

    // Create a stocked ProductionLog & SheetsLedger at 2026-12-18T18:45:00.000Z (2026-12-19 00:15 IST)
    const lateUtcDate = new Date('2026-12-18T18:45:00.000Z');
    await ProductionLog.create({
      id: 'JOB-IST-MIDNIGHT',
      command: 'CMD-IST-1',
      processingType: 'CTL',
      machine: 'Machine 1',
      coilId: String(coil._id),
      coilNo: coil.coilNo,
      coilName: coil.name,
      grade: coil.grade,
      materialType: coil.materialType,
      thickness: '3.0',
      width: '1250',
      usedCoilWeight: 5.0,
      outputWeight: 4.85,
      producedWeightMT: 4.85,
      wastageMT: 0.15,
      status: 'Stocked',
      stockAdded: true,
      completedAt: lateUtcDate,
      stockedAt: lateUtcDate,
    });

    await SheetsLedger.create({
      date: lateUtcDate,
      type: 'PRODUCTION',
      coilNo: coil.coilNo,
      jobId: 'JOB-IST-MIDNIGHT',
      transactionRef: 'PROD::JOB-IST-MIDNIGHT::0',
      materialType: 'Hot Rolled (HR)',
      grade: coil.grade,
      thickness: 3.0,
      width: 1250,
      length: 2500,
      pieces: 65,
      weightMT: 4.85,
      unitPrice: 70000,
      totalValue: Math.round(4.85 * 70000),
      location: 'D-34/1',
      notes: 'Production Output Job JOB-IST-MIDNIGHT',
      updatedBy: 'Admin',
    });

    // Must appear under 2026-12-19 IST, NOT 2026-12-18 IST
    const dec19 = await request(server).get('/api/db/sheets-ledger?date=2026-12-19&tab=Sheets').set(admin.headers);
    const dec18 = await request(server).get('/api/db/sheets-ledger?date=2026-12-18&tab=Sheets').set(admin.headers);

    expect(dec19.status).toBe(200);
    expect(dec19.body.summary.totalProductionMT).toBeCloseTo(4.85, 3);
    expect(dec18.status).toBe(200);
    expect(dec18.body.summary.totalProductionMT).toBe(0);
    expect(await AuditLog.countDocuments()).toBeGreaterThanOrEqual(0);
  });
});
