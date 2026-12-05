import test from 'node:test';
import assert from 'node:assert/strict';
import fs from 'node:fs';
import { createSessionToken, handleAuthRequest, verifySessionToken } from '../server/authHandler.js';
import { handleDbApiRequest } from '../server/dbApiHandler.js';
import { Product } from '../models/Product.js';
import { RejectedOrder } from '../models/RejectedOrder.js';
import { getDefaultTabForRole, isTabPermittedForRole } from '../src/utils/navigation.js';

const adminToken = createSessionToken({ id: 'usr-admin', name: 'Admin', email: 'admin@kashinathsteels.com', role: 'Admin' });
const purchaseToken = createSessionToken({ id: 'usr-purchase', name: 'Purchase', email: 'purchase@kashinathsteels.com', role: 'Purchase' });
const salesToken = createSessionToken({ id: 'usr-sales', name: 'Sales', email: 'sales@kashinathsteels.com', role: 'Sales' });

test('Auth: Admin, Purchase, and Sales login succeed and return valid session tokens', async () => {
  for (const [identifier, password, expectedRole] of [
    ['admin', 'Udeshay2714#', 'Admin'],
    ['purchase', 'Purchase2710', 'Purchase'],
    ['sales', 'Sales123', 'Sales'],
  ]) {
    const res = await handleAuthRequest({
      url: '/api/auth/login',
      method: 'POST',
      headers: {},
      body: { identifier, password },
    });
    assert.equal(res.statusCode, 200);
    assert.equal(res.payload.success, true);
    assert.equal(res.payload.user.role, expectedRole);
    const decoded = verifySessionToken(res.payload.token);
    assert.equal(decoded.role, expectedRole);
  }
});

test('Role-based routing: landing pages and access restrictions', () => {
  assert.equal(getDefaultTabForRole('Admin'), 'dashboard');
  assert.equal(getDefaultTabForRole('Purchase'), 'purchase_orders');
  assert.equal(getDefaultTabForRole('Sales'), 'orders');

  assert.equal(isTabPermittedForRole('approvals', 'Admin'), true);
  assert.equal(isTabPermittedForRole('approvals', 'Purchase'), false);
  assert.equal(isTabPermittedForRole('approvals', 'Sales'), false);
  assert.equal(isTabPermittedForRole('rejected_orders', 'Admin'), true);
  assert.equal(isTabPermittedForRole('rejected_orders', 'Purchase'), true);
  assert.equal(isTabPermittedForRole('rejected_orders', 'Sales'), false);
});

test('API Authorization: unauthenticated and forbidden role guards', async () => {
  const unauthRejected = await handleDbApiRequest({ url: '/api/db/rejected-orders', method: 'GET', headers: {} });
  assert.equal(unauthRejected.statusCode, 401);

  const salesRejected = await handleDbApiRequest({
    url: '/api/db/rejected-orders',
    method: 'GET',
    headers: { authorization: `Bearer ${salesToken}` },
  });
  assert.equal(salesRejected.statusCode, 403);

  const purchaseApprove = await handleDbApiRequest({
    url: '/api/db/approval-queue/approve',
    method: 'POST',
    headers: { authorization: `Bearer ${purchaseToken}` },
    body: { requestId: 'TEST-1' },
  });
  assert.equal(purchaseApprove.statusCode, 403);

  const purchaseAddToStock = await handleDbApiRequest({
    url: '/api/db/production-jobs/add-to-stock',
    method: 'POST',
    headers: { authorization: `Bearer ${purchaseToken}` },
    body: { jobId: 'JOB-1' },
  });
  assert.equal(purchaseAddToStock.statusCode, 403);

  const unauthLedger = await handleDbApiRequest({
    url: '/api/db/sheets-ledger',
    rawUrl: '/api/db/sheets-ledger?date=2026-12-03',
    method: 'GET',
    headers: {},
  });
  assert.equal(unauthLedger.statusCode, 401);
});

test('Approval validation: reject requires mandatory remarks', async () => {
  const res = await handleDbApiRequest({
    url: '/api/db/approval-queue/reject',
    method: 'POST',
    headers: { authorization: `Bearer ${adminToken}` },
    body: { requestId: 'REQ-1', reason: '   ' },
  });
  assert.equal(res.statusCode, 400);
  assert.equal(res.payload.error, 'MISSING_REJECTION_REMARKS');
});

test('ProductSchema defines sparse unique productionOutputKey index for idempotency', () => {
  const idx = Product.schema.indexes().find(([fields]) => fields.productionOutputKey === 1);
  assert.ok(idx, 'productionOutputKey index must exist on ProductSchema');
  assert.equal(idx[1].unique, true);
  assert.equal(idx[1].sparse, true);
});

test('RejectedOrderSchema defines status+rejectedAt compound index', () => {
  const idx = RejectedOrder.schema.indexes().find(([fields]) => fields.status === 1 && fields.rejectedAt === -1);
  assert.ok(idx, 'status + rejectedAt compound index must exist on RejectedOrderSchema');
});

test('Source audit: no ReferenceError remarks bug in approve handler and frontend double-click lock exists', () => {
  const handlerSrc = fs.readFileSync('server/dbApiHandler.js', 'utf8');
  assert.equal(handlerSrc.includes('remarks: remarks ||'), false, 'undefined remarks reference must not exist');
  assert.equal(handlerSrc.includes('productionOutputKey'), true, 'add-to-stock must use productionOutputKey');

  const planningSrc = fs.readFileSync('src/components/Planning/PlanningView.jsx', 'utf8');
  assert.equal(planningSrc.includes('addingStockLockRef'), true, 'PlanningView must lock concurrent Add to Stock clicks');
});
