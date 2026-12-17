import { describe, it, expect, beforeAll, afterAll, beforeEach } from 'vitest';
import request from 'supertest';
import { startIsolatedTestDb, clearTestDb, stopIsolatedTestDb } from '../helpers/dbGuard.js';
import { createTestServer } from '../helpers/testApp.js';
import { apiLogin } from '../helpers/authHelpers.js';
import { seedCoil } from '../helpers/fixtures.js';
import { Product } from '../../models/Product.js';
import { PurchaseOrder } from '../../models/PurchaseOrder.js';
import { ApprovalQueue } from '../../models/ApprovalQueue.js';
import { RejectedOrder } from '../../models/RejectedOrder.js';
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

describe('Authentication & Role-Based Authorization', () => {
  it('authenticates Admin, Purchase, and Sales and rejects invalid credentials', async () => {
    const admin = await apiLogin(server, 'Admin');
    const purchase = await apiLogin(server, 'Purchase');
    const sales = await apiLogin(server, 'Sales');

    expect(admin.user.role).toBe('Admin');
    expect(purchase.user.role).toBe('Purchase');
    expect(sales.user.role).toBe('Sales');

    const badLogin = await request(server)
      .post('/api/auth/login')
      .send({ email: 'admin@kashinathsteels.com', password: 'wrong-password' });
    expect(badLogin.status).toBe(401);
  });

  it('blocks unauthenticated requests and enforces RBAC on protected endpoints', async () => {
    const unauth = await request(server).get('/api/db/audit-logs');
    expect(unauth.status).toBe(401);

    const sales = await apiLogin(server, 'Sales');
    const purchase = await apiLogin(server, 'Purchase');

    const salesDirectInsert = await request(server)
      .post('/api/db/insert')
      .set(sales.headers)
      .send({ entity: 'Product', data: { sku: 'BAD-1', name: 'Bad' } });
    expect(salesDirectInsert.status).toBe(403);

    const purchaseDirectDelete = await request(server)
      .post('/api/db/delete')
      .set(purchase.headers)
      .send({ entity: 'Product', identifier: 'ANY' });
    expect(purchaseDirectDelete.status).toBe(403);
  });
});

describe('Inventory CRUD & Approval-Gated Purchase Edits/Deletes', () => {
  it('allows Admin direct inventory edit and logs AuditLog with before/after values', async () => {
    const admin = await apiLogin(server, 'Admin');
    const coil = await seedCoil({ sku: 'COIL-ADM-1', coilNo: 'K-ADM-1', unitPrice: 68000 });

    const updateRes = await request(server)
      .post('/api/db/update')
      .set(admin.headers)
      .send({
        entity: 'Product',
        identifier: coil.sku,
        data: { sku: coil.sku, unitPrice: 71500 },
      });
    expect(updateRes.status).toBe(200);
    expect(updateRes.body.success).toBe(true);

    const updated = await Product.findOne({ sku: coil.sku }).lean();
    expect(updated.unitPrice).toBe(71500);

    const audit = await AuditLog.findOne({ entityType: 'Product', entityId: coil.sku, action: 'UPDATE' }).lean();
    expect(audit).toBeTruthy();
    expect(audit.beforeValues.unitPrice).toBe(68000);
    expect(audit.afterValues.unitPrice).toBe(71500);
    expect(audit.performedBy.role).toBe('Admin');
  });

  it('gates Purchase inventory edit through ApprovalQueue and keeps original record unchanged until approved', async () => {
    const purchase = await apiLogin(server, 'Purchase');
    const admin = await apiLogin(server, 'Admin');
    const coil = await seedCoil({ sku: 'COIL-PUR-1', coilNo: 'K-PUR-1', unitPrice: 65000 });

    const submitRes = await request(server)
      .post('/api/db/approval-queue/submit')
      .set(purchase.headers)
      .send({
        requestId: 'APPR-EDIT-1',
        requestType: 'INVENTORY_EDIT',
        module: 'Inventory',
        referenceId: coil.sku,
        referenceModel: 'Product',
        title: `Edit ${coil.sku}`,
        requestData: {
          sku: coil.sku,
          productId: coil.sku,
          originalSnapshot: { unitPrice: 65000, quantity: 25 },
          proposedData: { sku: coil.sku, unitPrice: 69000 },
        },
      });
    expect(submitRes.status).toBe(200);

    // Original record must remain unchanged while pending
    const pendingCoil = await Product.findOne({ sku: coil.sku }).lean();
    expect(pendingCoil.unitPrice).toBe(65000);

    // Admin approves
    const approveRes = await request(server)
      .post('/api/db/approval-queue/approve')
      .set(admin.headers)
      .send({ requestId: 'APPR-EDIT-1', remarks: 'Approved rate update' });
    expect(approveRes.status).toBe(200);

    const approvedCoil = await Product.findOne({ sku: coil.sku }).lean();
    expect(approvedCoil.unitPrice).toBe(69000);
  });
});

describe('Purchase Orders Approval, Rejection & Resubmission', () => {
  it('routes Purchase Order through ApprovalQueue -> Reject (mandatory remark) -> Rejected Requests -> Resubmit -> Approve', async () => {
    const purchase = await apiLogin(server, 'Purchase');
    const admin = await apiLogin(server, 'Admin');

    const poPayload = {
      poNumber: 'PO-TEST-1001',
      vendorName: 'SAIL',
      totalAmount: 150000,
      items: [{ name: 'HR Master Coil', quantityMT: 2.5, rate: 60000 }],
    };

    const submitRes = await request(server)
      .post('/api/db/approval-queue/submit')
      .set(purchase.headers)
      .send({
        requestId: 'APPR-PO-1001',
        requestType: 'PURCHASE_ORDER',
        module: 'Purchase Orders',
        referenceId: poPayload.poNumber,
        referenceModel: 'PurchaseOrder',
        title: `PO ${poPayload.poNumber}`,
        requestData: poPayload,
      });
    expect(submitRes.status).toBe(200);

    // Reject without remarks must fail
    const badReject = await request(server)
      .post('/api/db/approval-queue/reject')
      .set(admin.headers)
      .send({ requestId: 'APPR-PO-1001', remarks: '' });
    expect(badReject.status).toBe(400);

    // Reject with remarks
    const rejectRes = await request(server)
      .post('/api/db/approval-queue/reject')
      .set(admin.headers)
      .send({ requestId: 'APPR-PO-1001', remarks: 'Update rate to 59000' });
    expect(rejectRes.status).toBe(200);

    const rejList = await request(server).get('/api/db/rejected-orders').set(purchase.headers);
    expect(rejList.status).toBe(200);
    expect(rejList.body.count).toBe(1);
    const rejDoc = rejList.body.rejectedOrders[0];
    expect(rejDoc.rejectionRemarks).toBe('Update rate to 59000');

    // Correct & Resubmit
    const resubmitRes = await request(server)
      .post('/api/db/rejected-orders/resubmit')
      .set(purchase.headers)
      .send({
        rejectedId: rejDoc.rejectedId,
        updatedOrderData: { ...poPayload, totalAmount: 147500 },
        notes: 'Corrected rate',
      });
    expect(resubmitRes.status).toBe(200);

    // Approve resubmitted PO
    const queueRes = await request(server).get('/api/db/approval-queue').set(admin.headers);
    expect(queueRes.body.requests.length).toBe(1);
    const resubReqId = queueRes.body.requests[0].requestId;

    const approveRes = await request(server)
      .post('/api/db/approval-queue/approve')
      .set(admin.headers)
      .send({ requestId: resubReqId, remarks: 'Approved' });
    expect(approveRes.status).toBe(200);

    const persistedPo = await PurchaseOrder.findOne({ poNumber: poPayload.poNumber }).lean();
    expect(persistedPo).toBeTruthy();
    expect(persistedPo.totalAmount).toBe(147500);
    expect(await ApprovalQueue.countDocuments()).toBe(0);
    expect((await RejectedOrder.findOne({ rejectedId: rejDoc.rejectedId }).lean()).status).toBe('resubmitted');
  });
});
