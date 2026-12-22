import mongoose from 'mongoose';
import fs from 'fs';
import path from 'path';
import { fileURLToPath } from 'url';
import { connectDB, getMongoUri } from '../models/db.js';
import { getAuthenticatedUser } from './authHandler.js';
import { logger } from './logger.js';
import { Product } from '../models/Product.js';
import { Order } from '../models/Order.js';
import { PurchaseOrder } from '../models/PurchaseOrder.js';
import { Customer } from '../models/Customer.js';
import { Vendor } from '../models/Vendor.js';
import { SheetsLedger } from '../models/SheetsLedger.js';
import { ProductionLog } from '../models/ProductionLog.js';
import { InwardLog } from '../models/InwardLog.js';
import { User } from '../models/User.js';
import { ApprovalQueue } from '../models/ApprovalQueue.js';
import { RejectedOrder } from '../models/RejectedOrder.js';
import { AuditLog } from '../models/AuditLog.js';
import { buildProcessedCoilsReport, toIstDateStr } from '../src/utils/processedCoilsHelper.js';

const __filename = fileURLToPath(import.meta.url);
const __dirname = path.dirname(__filename);
let cachedMasterCustomers = [];
try {
  const masterPath = path.resolve(__dirname, '../src/data/customerMasterData.json');
  if (fs.existsSync(masterPath)) {
    cachedMasterCustomers = JSON.parse(fs.readFileSync(masterPath, 'utf8'));
  }
} catch (e) {
  console.warn('[Server] Could not pre-load customerMasterData.json:', e.message);
}

export const MODEL_MAP = {
  Product,
  Order,
  PurchaseOrder,
  Customer,
  Vendor,
  SheetsLedger,
  ProductionLog,
  InwardLog,
  User,
  ApprovalQueue,
  RejectedOrder,
  AuditLog,
};

export const PENDING_STATUSES = ['pending', 'PENDING_ADMIN_APPROVAL'];
export const PENDING_STATUS_QUERY = { $in: PENDING_STATUSES };

function sanitizeSnapshot(doc) {
  if (!doc) return null;
  const plain = typeof doc.toObject === 'function' ? doc.toObject() : { ...doc };
  delete plain.__v;
  delete plain.password;
  delete plain.passwordHash;
  return plain;
}

export async function recordAuditEvent({
  idempotencyKey = null,
  entityType,
  entityId,
  action,
  sessionUser = null,
  beforeValues = null,
  afterValues = null,
  relatedIds = {},
  remarks = '',
  metadata = {},
}) {
  try {
    const auditPayload = {
      auditId: `AUD-${Date.now()}-${Math.floor(1000 + Math.random() * 9000)}`,
      entityType: String(entityType || 'Other'),
      entityId: String(entityId || ''),
      action: String(action || 'UPDATE'),
      performedBy: sessionUser
        ? {
            id: String(sessionUser.id || ''),
            name: String(sessionUser.name || ''),
            email: String(sessionUser.email || ''),
            role: String(sessionUser.role || ''),
          }
        : { id: 'system', name: 'System', email: '', role: 'System' },
      timestamp: new Date(),
      beforeValues: sanitizeSnapshot(beforeValues),
      afterValues: sanitizeSnapshot(afterValues),
      relatedIds: relatedIds || {},
      remarks: String(remarks || ''),
      metadata: metadata || {},
    };

    if (idempotencyKey) {
      auditPayload.idempotencyKey = String(idempotencyKey);
      await AuditLog.findOneAndUpdate(
        { idempotencyKey: auditPayload.idempotencyKey },
        { $setOnInsert: auditPayload },
        { upsert: true, returnDocument: 'after' }
      );
    } else {
      await AuditLog.create(auditPayload);
    }
  } catch (err) {
    // Ignore duplicate key on idempotencyKey retries; log other audit errors
    if (err?.code !== 11000) {
      console.error('[AuditLog Error] Failed to record audit event:', err.message);
    }
  }
}

export function buildEntityQuery(entity, identifier, data = {}) {
  const conditions = [];

  const isValidObjectId = (val) => {
    return (
      val &&
      typeof val === 'string' &&
      mongoose.Types.ObjectId.isValid(val) &&
      String(new mongoose.Types.ObjectId(val)) === String(val)
    );
  };

  if (isValidObjectId(identifier)) {
    conditions.push({ _id: identifier });
  }

  if (entity === 'Product') {
    const sku = data?.sku || identifier;
    const coilNo = data?.coilNo || identifier;
    if (sku) conditions.push({ sku });
    if (coilNo) conditions.push({ coilNo });
  } else if (entity === 'Order') {
    const orderId = data?.orderId || data?.id || identifier;
    if (orderId) conditions.push({ orderId });
  } else if (entity === 'PurchaseOrder') {
    const poNumber = data?.poNumber || data?.id || identifier;
    if (poNumber) conditions.push({ poNumber });
  } else if (entity === 'Customer') {
    const custNum = data?.customerNumber || identifier;
    if (custNum) conditions.push({ customerNumber: custNum });
  } else if (entity === 'Vendor') {
    const name = data?.name || identifier;
    if (name) conditions.push({ name });
  } else if (entity === 'ProductionLog') {
    const id = data?.id || identifier;
    if (id) conditions.push({ id });
  } else if (entity === 'ApprovalQueue') {
    const requestId = data?.requestId || identifier;
    if (requestId) conditions.push({ requestId });
  } else if (entity === 'RejectedOrder') {
    const rejectedId = data?.rejectedId || identifier;
    if (rejectedId) conditions.push({ rejectedId });
  }

  if (conditions.length === 1) return conditions[0];
  if (conditions.length > 1) return { $or: conditions };
  return null;
}

export function normalizeDocData(entity, data = {}) {
  const docData = { ...data };
  if (docData.id && typeof docData.id === 'string' && !docData.id.match(/^[0-9a-fA-F]{24}$/)) {
    delete docData._id;
  }

  if (entity === 'Order') {
    docData.orderId =
      docData.orderId ||
      docData.id ||
      `KNS/SO/${new Date().getFullYear()}/${Math.floor(1000 + Math.random() * 9000)}`;
    docData.id = docData.id || docData.orderId;
    docData.customerName = docData.customerName || 'Valued Customer';
    if (Array.isArray(docData.items)) {
      docData.items = docData.items.map((i) => ({
        ...i,
        productName: i.productName || i.name || 'Steel Product',
        name: i.name || i.productName || 'Steel Product',
        quantityMT:
          i.quantityMT !== undefined
            ? parseFloat(i.quantityMT) || 0
            : i.quantity !== undefined
            ? parseFloat(i.quantity) || 0
            : parseFloat(i.requestedQty) || 0,
        quantity:
          i.quantity !== undefined
            ? parseFloat(i.quantity) || 0
            : parseFloat(i.quantityMT) || 0,
        grade: i.grade || 'IS 2062 E250BR',
        thickness: i.thickness || 0,
        width: i.width || 0,
      }));
    }
  } else if (entity === 'Product') {
    docData.sku =
      docData.sku || (docData.coilNo ? `COIL-${docData.coilNo}` : `PROD-${Date.now()}`);
    docData.name = docData.name || docData.sku;
    docData.category = docData.category || 'Coils';
    docData.materialType = docData.materialType || 'Hot Rolled (HR)';
    docData.grade = docData.grade || 'IS 2062 E250BR';
    if (!docData.thickness && docData.size) {
      const thkMatch = String(docData.size).match(/([\d.]+)\s*mm/i);
      if (thkMatch) docData.thickness = parseFloat(thkMatch[1]);
    }
    if (!docData.width && docData.size) {
      const wMatch = String(docData.size).match(/[\d.]+\s*mm\s*[x×]\s*([\d.]+)\s*mm/i);
      if (wMatch) docData.width = parseFloat(wMatch[1]);
    }
    docData.thickness = docData.thickness || 3.0;
    docData.width = docData.width || 1250;
    docData.quantity = Math.max(0, parseFloat(docData.quantity) || 0);
  } else if (entity === 'PurchaseOrder') {
    docData.poNumber =
      docData.poNumber ||
      docData.id ||
      `KNS/PO/${new Date().getFullYear()}/${Math.floor(1000 + Math.random() * 9000)}`;
    docData.id = docData.id || docData.poNumber;
    docData.vendorName = docData.vendorName || 'Supplier';
  } else if (entity === 'Customer') {
    docData.customerNumber =
      docData.customerNumber || docData.customerCode || `CUST-${Math.floor(1000 + Math.random() * 9000)}`;
    docData.customerCode = docData.customerCode || docData.customerNumber;
    docData.customerName = docData.customerName || 'Customer';
    docData.country = docData.country || 'India';
  } else if (entity === 'Vendor') {
    docData.name = docData.name || 'Vendor';
  }

  return docData;
}

function getActiveUri() {
  return getMongoUri();
}

function maskUri(uri) {
  if (!uri || uri === 'INSERT_YOUR_MONGODB_LINK_HERE') return '';
  return uri.replace(/\/\/([^:]+):([^@]+)@/, '//$1:****@');
}

const ADMIN_IDENTIFIERS = new Set([
  'usr-admin',
  'admin@kashinathsteels.com',
  'udeshay@steelplant.in',
  'admin',
]);

async function isAuthorizedAdmin(headers = {}, body = {}) {
  const role = String(headers['x-user-role'] || body?.requestedBy?.role || '').trim();
  const userId = String(headers['x-user-id'] || body?.requestedBy?.id || '')
    .trim()
    .toLowerCase();
  const userEmail = String(headers['x-user-email'] || body?.requestedBy?.email || '')
    .trim()
    .toLowerCase();

  if (role !== 'Admin') {
    return false;
  }

  if (ADMIN_IDENTIFIERS.has(userId) || ADMIN_IDENTIFIERS.has(userEmail)) {
    return true;
  }

  if (userEmail) {
    try {
      const dbUser = await User.findOne({ email: userEmail, role: 'Admin' }).lean();
      if (dbUser && dbUser.status !== 'Suspended' && dbUser.status !== 'Inactive') {
        return true;
      }
    } catch {
      return false;
    }
  }

  return false;
}

const WIPE_MODELS = [
  ['products', Product],
  ['orders', Order],
  ['purchaseorders', PurchaseOrder],
  ['customers', Customer],
  ['vendors', Vendor],
  ['sheetsledgers', SheetsLedger],
  ['productionlogs', ProductionLog],
  ['inwardlogs', InwardLog],
  ['approvalQueue', ApprovalQueue],
  ['rejectedOrders', RejectedOrder],
];

function jsonResult(statusCode, payload) {
  return { handled: true, statusCode, payload };
}

async function executeWipeDatabase(headers, body) {
  const sessionUser = getAuthenticatedUser(headers);
  if (!sessionUser) {
    return jsonResult(401, {
      success: false,
      error: 'UNAUTHORIZED',
      message: 'Authentication required to perform this action.',
    });
  }

  if (sessionUser.role !== 'Admin') {
    return jsonResult(403, {
      success: false,
      error: 'FORBIDDEN',
      message: 'Authorization denied: Only Administrators can wipe the database.',
    });
  }

  const targetUri = getActiveUri();

  if (!targetUri || targetUri === 'INSERT_YOUR_MONGODB_LINK_HERE') {
    return jsonResult(503, {
      success: false,
      error: 'DB_NOT_CONFIGURED',
      message: 'Database connection is not configured.',
    });
  }

  let conn;
  try {
    conn = await connectDB(targetUri);
  } catch (err) {
    return jsonResult(500, {
      success: false,
      error: 'DB_CONNECTION_ERROR',
      message: `Failed to connect to database: ${err.message}`,
    });
  }

  const authorized = await isAuthorizedAdmin(headers, body);
  if (!authorized) {
    return jsonResult(403, {
      success: false,
      error: 'FORBIDDEN',
      message: 'Authorization denied: Only Administrators can wipe the database.',
    });
  }

  const deletedCounts = {};
  let usedTransaction = false;
  const session = await conn.startSession();

  try {
    await session.withTransaction(async () => {
      usedTransaction = true;
      for (const [colName, Model] of WIPE_MODELS) {
        const result = await Model.deleteMany({}, { session });
        deletedCounts[colName] = result?.deletedCount || 0;
      }
    });
  } catch (txErr) {
    const isUnsupportedTx =
      txErr?.code === 20 ||
      txErr?.codeName === 'IllegalOperation' ||
      /Transaction numbers are only allowed|replica set/i.test(txErr?.message || '');

    if (isUnsupportedTx) {
      usedTransaction = false;
      try {
        for (const [colName, Model] of WIPE_MODELS) {
          const result = await Model.deleteMany({});
          deletedCounts[colName] = result?.deletedCount || 0;
        }
      } catch (fallbackErr) {
        console.error('[DB Plugin Error] Wipe database failed:', fallbackErr.message);
        return jsonResult(500, {
          success: false,
          error: 'DB_WIPE_FAILED',
          message: `Failed to wipe database: ${fallbackErr.message}`,
        });
      }
    } else {
      console.error('[DB Plugin Error] Transactional wipe aborted:', txErr.message);
      return jsonResult(500, {
        success: false,
        error: 'DB_WIPE_ABORTED',
        message: `Database wipe aborted and rolled back: ${txErr.message}`,
      });
    }
  } finally {
    await session.endSession();
  }

  const totalDeleted = Object.values(deletedCounts).reduce((sum, n) => sum + n, 0);

  return jsonResult(200, {
    success: true,
    dbName: conn.connection?.name || 'KNSPL',
    transactional: usedTransaction,
    totalDeleted,
    deletedCounts,
    message: 'All application data has been permanently deleted from the database.',
  });
}

function getModuleFromRequestType(requestType) {
  switch (requestType) {
    case 'ORDER':
      return 'Sales / Orders';
    case 'PURCHASE_ORDER':
      return 'Purchase Orders';
    case 'INVENTORY_INWARD':
    case 'INVENTORY_EDIT':
    case 'INVENTORY_DELETE':
      return 'Inventory';
    case 'PRODUCTION_PLAN':
      return 'Production Planning';
    default:
      return 'Other';
  }
}

async function syncPendingDocsToApprovalQueue() {
  try {
    // 1. Ensure all existing pending ApprovalQueue items have a module field
    const missingModuleItems = await ApprovalQueue.find({
      status: PENDING_STATUS_QUERY,
      $or: [{ module: { $exists: false } }, { module: '' }],
    }).lean();
    for (const item of missingModuleItems) {
      await ApprovalQueue.updateOne(
        { _id: item._id },
        { $set: { module: getModuleFromRequestType(item.requestType) } }
      );
    }

    // 2. Ensure any Pending Approval Orders in `orders` exist in `approvalQueue`
    const pendingOrders = await Order.find({
      $or: [{ status: 'Pending Approval' }, { approvalStatus: 'Pending Approval' }],
    }).lean();

    for (const ord of pendingOrders) {
      const refId = ord.orderId || ord.id;
      if (!refId) continue;
      const exists = await ApprovalQueue.findOne({
        referenceId: refId,
        requestType: 'ORDER',
        status: PENDING_STATUS_QUERY,
      }).lean();

      if (!exists) {
        await ApprovalQueue.create({
          requestId: `APPR-ORD-${Date.now()}-${Math.floor(100 + Math.random() * 900)}`,
          requestType: 'ORDER',
          module: 'Sales / Orders',
          referenceId: refId,
          referenceModel: 'Order',
          title: `Sale Order #${refId} - ${ord.customerName || 'Customer'}`,
          description: `Sale Order for ${ord.customerName || 'Customer'} (${(ord.items || []).length} items, ₹${parseFloat(ord.totalAmount || 0).toLocaleString('en-IN')})`,
          requestData: ord,
          requestedBy: ord.submittedBy || ord.createdBy || { name: 'Sales / Purchase', role: 'Sales' },
          requestedAt: ord.createdAt ? new Date(ord.createdAt) : new Date(),
          status: 'PENDING_ADMIN_APPROVAL',
          notes: ord.remarks || ord.notes || '',
        }).catch(() => {});
      }
    }

    // 3. Ensure any Pending Approval Purchase Orders in `purchaseorders` exist in `approvalQueue`
    const pendingPOs = await PurchaseOrder.find({
      $or: [{ status: 'Pending Approval' }, { approvalStatus: 'Pending Approval' }],
    }).lean();

    for (const po of pendingPOs) {
      const refId = po.poNumber || po.id;
      if (!refId) continue;
      const exists = await ApprovalQueue.findOne({
        referenceId: refId,
        requestType: 'PURCHASE_ORDER',
        status: PENDING_STATUS_QUERY,
      }).lean();

      if (!exists) {
        await ApprovalQueue.create({
          requestId: `APPR-PO-${Date.now()}-${Math.floor(100 + Math.random() * 900)}`,
          requestType: 'PURCHASE_ORDER',
          module: 'Purchase Orders',
          referenceId: refId,
          referenceModel: 'PurchaseOrder',
          title: `PO #${refId} - ${po.vendorName || 'Supplier'}`,
          description: `Purchase Order for ${po.vendorName || 'Supplier'} (${(po.items || []).length} items, ₹${parseFloat(po.totalAmount || 0).toLocaleString('en-IN')})`,
          requestData: po,
          requestedBy: po.createdBy || po.submittedBy || { name: 'Purchase', role: 'Purchase' },
          requestedAt: po.createdAt ? new Date(po.createdAt) : new Date(),
          status: 'PENDING_ADMIN_APPROVAL',
        }).catch(() => {});
      }
    }
  } catch (err) {
    console.warn('[ApprovalQueue Sync Warning]:', err.message);
  }
}

/**
 * Framework-agnostic handler for /api/db/* routes used by both Vite dev middleware
 * and Netlify serverless functions.
 */
export async function handleDbApiRequest({ url, rawUrl = '', method, headers = {}, body = {}, requestId: correlationId = null }) {
  if ((url === '/api/db/status' || url === '/api/db') && method === 'GET') {
    const currentUri = getActiveUri();
    const isConfigured = Boolean(
      currentUri && currentUri !== 'INSERT_YOUR_MONGODB_LINK_HERE'
    );

    let isConnected = false;
    let dbName = '';
    let host = '';

    if (isConfigured) {
      try {
        const m = await connectDB(currentUri);
        isConnected = true;
        dbName = m.connection.name;
        host = m.connection.host;
      } catch {
        isConnected = false;
      }
    }

    return jsonResult(200, {
      isConfigured,
      isConnected,
      dbName,
      host,
      uriMasked: isConfigured ? maskUri(currentUri) : '',
      status: isConnected ? 'CONNECTED' : isConfigured ? 'CONFIGURED' : 'NOT_CONFIGURED',
      message: isConnected
        ? `Connected to MongoDB database [${dbName}].`
        : isConfigured
        ? 'MongoDB connection configured, attempting connection...'
        : 'MongoDB connection URI is not configured yet.',
    });
  }

  if (url === '/api/db/test' && method === 'POST') {
    const targetUri = body.uri || getActiveUri();

    if (!targetUri || targetUri === 'INSERT_YOUR_MONGODB_LINK_HERE') {
      return jsonResult(200, {
        success: false,
        isInDb: false,
        message: 'No MongoDB URI provided. Please enter a valid MongoDB connection string.',
      });
    }

    try {
      const m = await connectDB(targetUri);
      return jsonResult(200, {
        success: true,
        isInDb: true,
        dbName: m.connection.name,
        host: m.connection.host,
        message: `Successfully connected to MongoDB (${m.connection.name})!`,
      });
    } catch (err) {
      return jsonResult(200, {
        success: false,
        isInDb: false,
        message: `Failed to connect to MongoDB: ${err.message}`,
      });
    }
  }

  if ((url === '/api/db/customers' || url === '/api/customers') && method === 'GET') {
    const currentUri = getActiveUri();
    const isConfigured = Boolean(
      currentUri && currentUri !== 'INSERT_YOUR_MONGODB_LINK_HERE'
    );
    if (isConfigured) {
      try {
        await connectDB(currentUri);
        const count = await Customer.countDocuments({});
        if (count > 0) {
          const docs = await Customer.find({}).lean();
          return jsonResult(200, {
            success: true,
            source: 'mongodb',
            count: docs.length,
            customers: docs,
          });
        } else if (cachedMasterCustomers.length > 0) {
          // Auto-seed customers if collection is empty
          const toInsert = cachedMasterCustomers.map(c => ({
            ...c,
            customerNumber: c.customerCode || c.customerNumber,
            billingAddress: c.address || c.billingAddress,
            shippingAddress: c.address || c.shippingAddress,
            country: c.country || 'India',
            registrationType: c.registrationType || 'Regular'
          }));
          await Customer.insertMany(toInsert, { ordered: false }).catch(() => {});
          const seeded = await Customer.find({}).lean();
          return jsonResult(200, {
            success: true,
            source: 'mongodb_auto_seeded',
            count: seeded.length,
            customers: seeded,
          });
        }
      } catch (e) {
        console.warn('[DB] Customer fetch error:', e.message);
      }
    }
    return jsonResult(200, {
      success: true,
      source: 'master_data_json',
      count: cachedMasterCustomers.length,
      customers: cachedMasterCustomers,
    });
  }

  if (url === '/api/db/data' && method === 'GET') {
    const currentUri = getActiveUri();
    const isConfigured = Boolean(
      currentUri && currentUri !== 'INSERT_YOUR_MONGODB_LINK_HERE'
    );

    if (!isConfigured) {
      return jsonResult(200, {
        success: false,
        isConnected: false,
        message: 'MongoDB URI not configured.',
        counts: { products: 0, orders: 0, purchaseOrders: 0 },
        products: [],
        orders: [],
        purchaseOrders: [],
        customers: [],
        inwardLogs: [],
        productionLogs: [],
      });
    }

    try {
      const sessionUser = getAuthenticatedUser(headers);
      const canSeeRejected = sessionUser && ['Admin', 'Purchase', 'Manager'].includes(sessionUser.role);

      const m = await connectDB(currentUri);
      const [
        products,
        orders,
        purchaseOrders,
        customers,
        vendors,
        inwardLogs,
        productionLogs,
        sheetsLedgers,
        approvalQueue,
        rejectedOrders,
      ] = await Promise.all([
        Product.find({}).select('-__v').sort({ createdAt: -1 }).lean(),
        Order.find({}).select('-__v').sort({ createdAt: -1 }).lean(),
        PurchaseOrder.find({}).select('-__v').sort({ createdAt: -1 }).lean(),
        Customer.find({}).select('-__v').lean(),
        Vendor.find({}).select('-__v').lean(),
        InwardLog.find({}).select('-__v').sort({ createdAt: -1 }).lean(),
        ProductionLog.find({}).select('-__v').sort({ createdAt: -1 }).lean(),
        SheetsLedger.find({}).select('-__v').sort({ createdAt: -1 }).lean(),
        ApprovalQueue.find({ status: PENDING_STATUS_QUERY }).select('-__v').sort({ requestedAt: -1 }).lean(),
        canSeeRejected
          ? RejectedOrder.find({ status: { $in: ['rejected', 'resubmitted'] } })
              .select('-revisionHistory -__v')
              .sort({ rejectedAt: -1 })
              .lean()
          : Promise.resolve([]),
      ]);

      const processedCoils = buildProcessedCoilsReport(products, productionLogs);

      return jsonResult(200, {
        success: true,
        isConnected: true,
        dbName: m.connection.name || 'KNSPL',
        counts: {
          products: products.length,
          orders: orders.length,
          purchaseOrders: purchaseOrders.length,
          customers: customers.length,
          vendors: vendors.length,
          inwardLogs: inwardLogs.length,
          productionLogs: productionLogs.length,
          processedCoils: processedCoils.length,
          sheetsLedgers: sheetsLedgers.length,
          approvalQueue: approvalQueue.length,
          rejectedOrders: rejectedOrders.filter(r => r.status === 'rejected' || !r.status).length,
        },
        products,
        orders,
        purchaseOrders,
        customers,
        vendors,
        inwardLogs,
        productionLogs,
        processedCoils,
        sheetsLedgers,
        approvalQueue,
        rejectedOrders,
      });
    } catch (err) {
      return jsonResult(200, {
        success: false,
        isConnected: false,
        error: err.message,
        message: `MongoDB fetch error: ${err.message}`,
        counts: { products: 0, orders: 0, purchaseOrders: 0 },
        products: [],
        orders: [],
        purchaseOrders: [],
      });
    }
  }

  if (url === '/api/db/insert' && method === 'POST') {
    const sessionUser = getAuthenticatedUser(headers);
    if (!sessionUser) {
      return jsonResult(401, {
        success: false,
        isInDb: false,
        error: 'UNAUTHORIZED',
        message: 'Authentication required for database mutations.',
      });
    }

    const { entity, data, uri } = body;
    if (entity === 'User' && sessionUser.role !== 'Admin') {
      return jsonResult(403, {
        success: false,
        isInDb: false,
        error: 'FORBIDDEN',
        message: 'Only Administrators can manage user records.',
      });
    }
    const APPROVAL_PROTECTED_ENTITIES = new Set([
      'Order',
      'PurchaseOrder',
      'Product',
      'InwardLog',
      'ProductionLog',
    ]);
    if (APPROVAL_PROTECTED_ENTITIES.has(entity) && sessionUser.role !== 'Admin') {
      logger.warn('security', 'approval_bypass_blocked', `Non-admin role ${sessionUser.role} attempted direct insert into ${entity}`, {
        requestId: correlationId,
        httpMethod: method,
        endpoint: url,
        statusCode: 403,
        userRole: sessionUser.role,
        userId: sessionUser.id,
        metadata: { entity },
      });
      return jsonResult(403, {
        success: false,
        isInDb: false,
        error: 'APPROVAL_REQUIRED',
        message: `Direct insert into ${entity} is restricted. Please submit through the Centralized Admin Approval Queue.`,
      });
    }
    const targetUri = uri || getActiveUri();

    const isConfigured = Boolean(
      targetUri && targetUri !== 'INSERT_YOUR_MONGODB_LINK_HERE'
    );

    if (!isConfigured) {
      return jsonResult(503, {
        success: false,
        isInDb: false,
        entity,
        error: 'DB_NOT_CONFIGURED',
        message: 'MongoDB database is not configured.',
        status: 'DB_NOT_CONFIGURED',
      });
    }

    const Model = MODEL_MAP[entity];
    if (!Model) {
      return jsonResult(400, {
        success: false,
        isInDb: false,
        message: `Unknown entity type: ${entity}`,
      });
    }

    try {
      await connectDB(targetUri);

      const docData = normalizeDocData(entity, data);

      let query = null;
      if (entity === 'Product' && docData.sku) query = { sku: docData.sku };
      else if (entity === 'Order' && (docData.orderId || docData.id))
        query = { orderId: docData.orderId || docData.id };
      else if (entity === 'PurchaseOrder' && (docData.poNumber || docData.id))
        query = { poNumber: docData.poNumber || docData.id };
      else if (entity === 'Customer' && docData.customerNumber)
        query = { customerNumber: docData.customerNumber };
      else if (entity === 'Vendor' && docData.name) query = { name: docData.name };
      else if (entity === 'User' && docData.email) query = { email: docData.email };

      const beforeDoc = query ? await Model.findOne(query).lean() : null;
      let doc;
      if (query) {
        doc = await Model.findOneAndUpdate(
          query,
          { $set: docData },
          { upsert: true, returnDocument: 'after', setDefaultsOnInsert: true }
        );
      } else {
        doc = await Model.create(docData);
      }

      const entityId = String(doc.sku || doc.orderId || doc.poNumber || doc.customerNumber || doc.id || doc._id);
      await recordAuditEvent({
        entityType: entity,
        entityId,
        action: beforeDoc ? 'UPDATE' : 'CREATE',
        sessionUser,
        beforeValues: beforeDoc,
        afterValues: doc,
        relatedIds: {
          orderId: doc.orderId || undefined,
          poNumber: doc.poNumber || undefined,
          productionJobId: doc.jobId || undefined,
        },
      });

      return jsonResult(200, {
        success: true,
        isInDb: true,
        entity,
        docId: doc._id,
        doc: sanitizeSnapshot(doc),
        collection: Model.collection.name,
        message: `✅ Successfully inserted into MongoDB collection: [${Model.collection.name}]`,
        status: 'INSERTED_IN_DB',
      });
    } catch (err) {
      console.error(`[DB Plugin Error] ${entity} insert failed:`, err.message);
      return jsonResult(500, {
        success: false,
        isInDb: false,
        entity,
        error: err.message,
        message: `MongoDB insert failed: ${err.message}`,
        status: 'FAILED',
      });
    }
  }

  if (url === '/api/db/update' && method === 'POST') {
    const sessionUser = getAuthenticatedUser(headers);
    if (!sessionUser) {
      return jsonResult(401, {
        success: false,
        isInDb: false,
        error: 'UNAUTHORIZED',
        message: 'Authentication required for database mutations.',
      });
    }

    const { entity, identifier, data, uri } = body;
    if (entity === 'User' && sessionUser.role !== 'Admin') {
      return jsonResult(403, {
        success: false,
        isInDb: false,
        error: 'FORBIDDEN',
        message: 'Only Administrators can modify user records.',
      });
    }

    // Enforce Admin approval gate on Product modifications
    if (entity === 'Product' && sessionUser.role !== 'Admin') {
      return jsonResult(403, {
        success: false,
        isInDb: false,
        error: 'APPROVAL_REQUIRED',
        message: 'Purchase users cannot directly modify inventory items. Please submit an edit request for Admin approval.',
      });
    }
    const targetUri = uri || getActiveUri();

    const isConfigured = Boolean(
      targetUri && targetUri !== 'INSERT_YOUR_MONGODB_LINK_HERE'
    );

    if (!isConfigured) {
      return jsonResult(503, {
        success: false,
        isInDb: false,
        entity,
        error: 'DB_NOT_CONFIGURED',
        message: 'MongoDB database is not configured.',
        status: 'DB_NOT_CONFIGURED',
      });
    }

    const Model = MODEL_MAP[entity];
    if (!Model) {
      return jsonResult(400, {
        success: false,
        isInDb: false,
        message: `Unknown entity type: ${entity}`,
      });
    }

    try {
      await connectDB(targetUri);

      const docData = normalizeDocData(entity, data);
      const query = buildEntityQuery(entity, identifier, docData);
      const existingDoc = query ? await Model.findOne(query).lean() : null;

      // Enforce Rejected Orders & Pending Approval editing restrictions on normal update endpoint
      if ((entity === 'Order' || entity === 'PurchaseOrder') && existingDoc) {
        if (existingDoc.approvalStatus === 'Rejected') {
          return jsonResult(403, {
            success: false,
            isInDb: false,
            error: 'REJECTED_ORDER_EDIT_RESTRICTED',
            message: 'Rejected orders cannot be edited from normal screens. Please edit and resubmit from the Rejected Orders Queue.',
          });
        }
        if (existingDoc.approvalStatus === 'Pending Approval' && sessionUser.role !== 'Admin') {
          return jsonResult(403, {
            success: false,
            isInDb: false,
            error: 'PENDING_APPROVAL_LOCKED',
            message: 'Orders awaiting Admin approval cannot be modified while under review.',
          });
        }
      }

      let doc;
      if (query) {
        doc = await Model.findOneAndUpdate(
          query,
          { $set: docData },
          { returnDocument: 'after', upsert: true, setDefaultsOnInsert: true }
        );
      } else {
        doc = await Model.create(docData);
      }

      const entityId = String(identifier || doc.sku || doc.orderId || doc.poNumber || doc.id || doc._id);
      await recordAuditEvent({
        entityType: entity,
        entityId,
        action: existingDoc ? 'UPDATE' : 'CREATE',
        sessionUser,
        beforeValues: existingDoc,
        afterValues: doc,
        relatedIds: {
          orderId: doc.orderId || undefined,
          poNumber: doc.poNumber || undefined,
          productionJobId: doc.jobId || undefined,
        },
      });

      return jsonResult(200, {
        success: true,
        isInDb: true,
        entity,
        docId: doc._id,
        doc: sanitizeSnapshot(doc),
        collection: Model.collection.name,
        message: `✏️ Successfully updated in MongoDB collection: [${Model.collection.name}]`,
        status: 'UPDATED_IN_DB',
      });
    } catch (err) {
      console.error(`[DB Plugin Error] ${entity} update failed:`, err.message);
      return jsonResult(500, {
        success: false,
        isInDb: false,
        entity,
        error: err.message,
        message: `MongoDB update failed: ${err.message}`,
        status: 'FAILED',
      });
    }
  }

  if (url === '/api/db/delete' && method === 'POST') {
    const sessionUser = getAuthenticatedUser(headers);
    if (!sessionUser) {
      return jsonResult(401, {
        success: false,
        isInDb: false,
        error: 'UNAUTHORIZED',
        message: 'Authentication required for database deletions.',
      });
    }
    if (sessionUser.role !== 'Admin') {
      return jsonResult(403, {
        success: false,
        isInDb: false,
        error: 'FORBIDDEN',
        message: 'Only Administrators can delete database records.',
      });
    }

    const { entity, identifier, uri } = body;
    const targetUri = uri || getActiveUri();

    const isConfigured = Boolean(
      targetUri && targetUri !== 'INSERT_YOUR_MONGODB_LINK_HERE'
    );

    if (!isConfigured) {
      return jsonResult(503, {
        success: false,
        isInDb: false,
        entity,
        error: 'DB_NOT_CONFIGURED',
        message: 'MongoDB database is not configured.',
        status: 'DB_NOT_CONFIGURED',
      });
    }

    const Model = MODEL_MAP[entity];
    if (!Model) {
      return jsonResult(400, {
        success: false,
        isInDb: false,
        message: `Unknown entity type: ${entity}`,
      });
    }

    try {
      await connectDB(targetUri);

      const query = buildEntityQuery(entity, identifier);
      const beforeDoc = query ? await Model.findOne(query).lean() : null;
      let deletedCount = 0;

      if (query) {
        const resDel = await Model.deleteOne(query);
        deletedCount = resDel.deletedCount;
      }

      if (deletedCount > 0) {
        await recordAuditEvent({
          entityType: entity,
          entityId: String(identifier || beforeDoc?._id || ''),
          action: 'DELETE',
          sessionUser,
          beforeValues: beforeDoc,
          afterValues: null,
        });
      }

      return jsonResult(200, {
        success: true,
        isInDb: false,
        entity,
        identifier,
        deletedCount,
        collection: Model.collection.name,
        message: `🗑️ Successfully deleted from MongoDB collection: [${Model.collection.name}] (${deletedCount} removed)`,
        status: 'DELETED_FROM_DB',
      });
    } catch (err) {
      console.error(`[DB Plugin Error] ${entity} delete failed:`, err.message);
      return jsonResult(500, {
        success: false,
        isInDb: false,
        entity,
        error: err.message,
        message: `MongoDB delete failed: ${err.message}`,
        status: 'FAILED',
      });
    }
  }

  if (url === '/api/db/sync-local-to-db' && method === 'POST') {
    const sessionUser = getAuthenticatedUser(headers);
    if (!sessionUser) {
      return jsonResult(401, {
        success: false,
        error: 'UNAUTHORIZED',
        message: 'Authentication required to sync local data to MongoDB.',
      });
    }

    const { products = [], orders = [], purchaseOrders = [] } = body;
    const targetUri = getActiveUri();

    if (!targetUri || targetUri === 'INSERT_YOUR_MONGODB_LINK_HERE') {
      return jsonResult(200, {
        success: false,
        message: 'MongoDB URI not configured.',
      });
    }

    try {
      await connectDB(targetUri);
      let pCount = 0;
      let oCount = 0;
      let poCount = 0;

      for (const p of products) {
        const doc = normalizeDocData('Product', p);
        if (doc.sku) {
          await Product.findOneAndUpdate(
            { sku: doc.sku },
            { $set: doc },
            { upsert: true, setDefaultsOnInsert: true }
          );
          pCount++;
        }
      }

      for (const o of orders) {
        const doc = normalizeDocData('Order', o);
        const oId = doc.orderId || doc.id;
        if (oId) {
          await Order.findOneAndUpdate(
            { orderId: oId },
            { $set: doc },
            { upsert: true, setDefaultsOnInsert: true }
          );
          oCount++;
        }
      }

      for (const po of purchaseOrders) {
        const doc = normalizeDocData('PurchaseOrder', po);
        const poNum = doc.poNumber || doc.id;
        if (poNum) {
          await PurchaseOrder.findOneAndUpdate(
            { poNumber: poNum },
            { $set: doc },
            { upsert: true, setDefaultsOnInsert: true }
          );
          poCount++;
        }
      }

      return jsonResult(200, {
        success: true,
        pCount,
        oCount,
        poCount,
        message: `Synced ${pCount} products, ${oCount} orders, and ${poCount} purchase orders into MongoDB!`,
      });
    } catch (err) {
      return jsonResult(500, {
        success: false,
        message: `Failed to sync local data to DB: ${err.message}`,
      });
    }
  }

  // ============================================================================
  // 📊 INVENTORY FACTORY LEDGER (IST / Asia/Kolkata Daily Pipeline)
  // ============================================================================
  if (url === '/api/db/sheets-ledger' && method === 'GET') {
    const sessionUser = getAuthenticatedUser(headers);
    if (!sessionUser) {
      return jsonResult(401, {
        success: false,
        error: 'UNAUTHORIZED',
        message: 'Authentication required to view factory ledger.',
      });
    }

    const targetUri = getActiveUri();
    if (!targetUri || targetUri === 'INSERT_YOUR_MONGODB_LINK_HERE') {
      return jsonResult(503, {
        success: false,
        error: 'DB_NOT_CONFIGURED',
        message: 'MongoDB database is not configured.',
      });
    }

    const toIstDateStr = (val) => {
      if (!val) return '';
      const d = new Date(val);
      if (Number.isNaN(d.getTime())) return '';
      return new Intl.DateTimeFormat('en-CA', { timeZone: 'Asia/Kolkata' }).format(d);
    };

    const cleanDimNum = (val) => {
      if (val === null || val === undefined) return 0;
      const num = parseFloat(String(val).replace(/[^\d.]/g, ''));
      return Number.isFinite(num) ? num : 0;
    };

    const normalizeDesc = (matType = '', name = '', category = '') => {
      const combined = `${matType || ''} ${name || ''} ${category || ''}`.toUpperCase();
      if (combined.includes('SLIT')) return 'SLIT COIL';
      if (combined.includes('CRCA')) return 'CRCA SHEET';
      if (combined.includes('CR') || combined.includes('COLD')) return 'CR SHEET';
      if (combined.includes('GP') || combined.includes('GALV')) return 'GP SHEET';
      if (combined.includes('HR') || combined.includes('HOT')) return 'HR SHEET';
      return 'HR SHEET';
    };

    const calcSingleSheetWtMT = (t, w, l) => {
      if (t <= 0 || w <= 0 || l <= 0) return 0;
      return (t * w * l * 7.85) / 1000000000;
    };

    try {
      const qs = rawUrl.includes('?') ? rawUrl.split('?')[1] : '';
      const params = new URLSearchParams(qs);
      const todayIst = toIstDateStr(new Date());
      const reqDate = (params.get('date') || '').trim();
      const selectedDate = /^\d{4}-\d{2}-\d{2}$/.test(reqDate) ? reqDate : todayIst;
      const tab = params.get('tab') || 'All';

      const dayStart = new Date(`${selectedDate}T00:00:00.000+05:30`);
      const dayEnd = new Date(`${selectedDate}T23:59:59.999+05:30`);

      const m = await connectDB(targetUri);

      const [products, ledgerEntries, inwardLogs, productionLogs, orders] = await Promise.all([
        Product.find({}).lean(),
        SheetsLedger.find({}).sort({ date: -1, createdAt: -1 }).lean(),
        InwardLog.find({}).sort({ date: -1, createdAt: -1 }).lean(),
        ProductionLog.find({}).sort({ createdAt: -1 }).lean(),
        Order.find({}).lean(),
      ]);

      const groupMap = new Map();
      const ensureGroup = ({ desc, thk, width, length, category }) => {
        const isSlit = category === 'Slit Coils' || desc === 'SLIT COIL';
        const normThk = String(thk || 1.6);
        const normWidth = String(width || 1250);
        const normLen = isSlit ? 'Coil' : String(length || 2500);
        const normCat = isSlit ? 'Slit Coils' : 'Sheets';

        // Match existing group within tolerance
        for (const [k, row] of groupMap.entries()) {
          if (
            row.desc === desc &&
            Math.abs(parseFloat(row.thk) - parseFloat(normThk)) < 0.05 &&
            Math.abs(parseFloat(row.width) - parseFloat(normWidth)) < 1.0 &&
            (row.length === 'Coil' || normLen === 'Coil' || Math.abs(parseFloat(row.length) - parseFloat(normLen)) < 5.0)
          ) {
            return k;
          }
        }

        const key = `${desc}_${normThk}_${normWidth}_${normLen}`;
        groupMap.set(key, {
          rowKey: key,
          desc,
          thk: normThk,
          width: normWidth,
          length: normLen,
          category: normCat,
          liveStockMT: 0,
          inwardProdTodayMT: 0,
          dispatchTodayMT: 0,
          inwardProdAfterMT: 0,
          dispatchAfterMT: 0,
          bookedMT: 0,
          itemIds: new Set(),
          skus: new Set(),
        });
        return key;
      };

      // 1. Seed from live Product inventory (Sheets & Slit Coils)
      for (const p of products) {
        const catLower = String(p.category || '').toLowerCase();
        const nameUpper = String(p.name || '').toUpperCase();
        const isSheetOrSlit =
          catLower === 'sheets' ||
          catLower === 'slit coils' ||
          nameUpper.includes('SHEET') ||
          nameUpper.includes('SLIT');
        if (!isSheetOrSlit) continue;

        const sizeParts = String(p.size || '').split(/[x×]/i);
        const thk = p.thickness || cleanDimNum(sizeParts[0]) || 1.6;
        const width = p.width || cleanDimNum(sizeParts[1]) || 1250;
        const length = p.length && String(p.length).toLowerCase() !== 'continuous'
          ? cleanDimNum(p.length) || 2500
          : cleanDimNum(sizeParts[2]) || 2500;
        const desc = normalizeDesc(p.materialType, p.name, p.category);
        const category = desc === 'SLIT COIL' || catLower === 'slit coils' ? 'Slit Coils' : 'Sheets';

        const key = ensureGroup({ desc, thk, width, length, category });
        const grp = groupMap.get(key);
        grp.liveStockMT += Math.max(0, parseFloat(p.quantity) || 0);
        if (p._id) grp.itemIds.add(String(p._id));
        if (p.sku) grp.skus.add(String(p.sku));
      }

      const dailyTransactions = [];
      const seenMovementKeys = new Set();

      const recordMovement = ({
        dedupKey,
        timestamp,
        txType,
        desc,
        thk,
        width,
        length,
        category,
        weightMT,
        pieces = 0,
        referenceId = '',
        notes = '',
        source = 'SheetsLedger',
      }) => {
        if (dedupKey && seenMovementKeys.has(dedupKey)) return;
        if (dedupKey) seenMovementKeys.add(dedupKey);

        const ts = timestamp ? new Date(timestamp) : null;
        if (!ts || Number.isNaN(ts.getTime())) return;
        const istDate = toIstDateStr(ts);
        if (!istDate) return;

        const wt = parseFloat(weightMT) || 0;
        if (wt <= 0 && txType !== 'ADJUSTMENT') return;

        const key = ensureGroup({ desc, thk, width, length, category });
        const grp = groupMap.get(key);

        const isOutward = txType === 'OUTWARD' || txType === 'DISPATCH';
        const isInwardOrProd = txType === 'PRODUCTION' || txType === 'INWARD';

        if (istDate === selectedDate) {
          if (isInwardOrProd) {
            grp.inwardProdTodayMT += wt;
          } else if (isOutward) {
            grp.dispatchTodayMT += wt;
          } else if (txType === 'ADJUSTMENT') {
            if (wt >= 0) grp.inwardProdTodayMT += wt;
            else grp.dispatchTodayMT += Math.abs(wt);
          }

          dailyTransactions.push({
            id: dedupKey || `${source}-${ts.getTime()}-${dailyTransactions.length}`,
            timestamp: ts.toISOString(),
            istDate,
            type: txType,
            desc,
            size: category === 'Slit Coils' ? `${thk}mm x ${width}mm (Coil)` : `${thk}mm x ${width}mm x ${length}mm`,
            category,
            pieces: parseInt(pieces, 10) || 0,
            weightMT: parseFloat(wt.toFixed(3)),
            referenceId,
            notes,
            source,
          });
        } else if (ts > dayEnd) {
          if (isInwardOrProd) {
            grp.inwardProdAfterMT += wt;
          } else if (isOutward) {
            grp.dispatchAfterMT += wt;
          } else if (txType === 'ADJUSTMENT') {
            if (wt >= 0) grp.inwardProdAfterMT += wt;
            else grp.dispatchAfterMT += Math.abs(wt);
          }
        }
      };

      // Track jobIds already represented in SheetsLedger / InwardLog so a production job is NEVER counted twice
      const seenProductionJobIds = new Set();
      const extractJobId = (text = '') => {
        const m = String(text || '').match(/Job\s+([A-Z0-9-]+)/i);
        return m ? m[1] : '';
      };

      // 2. Authoritative SheetsLedger entries
      for (const entry of ledgerEntries) {
        const entryJobId = entry.jobId || extractJobId(entry.notes);
        if (entryJobId && entry.type === 'PRODUCTION') {
          seenProductionJobIds.add(entryJobId);
        }
        const desc = normalizeDesc(entry.materialType, entry.notes || '', '');
        const category = desc === 'SLIT COIL' ? 'Slit Coils' : 'Sheets';
        const dedupKey = entry.transactionRef
          ? `TX_${entry.transactionRef}`
          : entryJobId
            ? `LEDGER_${entry.type}_${entryJobId}_${cleanDimNum(entry.thickness)}_${cleanDimNum(entry.width)}_${cleanDimNum(entry.length)}`
            : `SL_${entry._id}`;

        recordMovement({
          dedupKey,
          timestamp: entry.date || entry.createdAt,
          txType: entry.type,
          desc,
          thk: entry.thickness || 1.6,
          width: entry.width || 1250,
          length: category === 'Slit Coils' ? 'Coil' : (entry.length || 2500),
          category,
          weightMT: entry.weightMT,
          pieces: entry.pieces,
          referenceId: entryJobId || entry.orderId || entry.coilNo || '',
          notes: entry.notes || '',
          source: 'SheetsLedger',
        });
      }

      // 3. InwardLog entries (PRODUCTION_OUTPUT or Sheet/Slit inward)
      // Skip PRODUCTION_OUTPUT entries whose jobId is already recorded in SheetsLedger
      for (const log of inwardLogs) {
        const prodNameUpper = String(log.productName || '').toUpperCase();
        const isProdOutput = log.type === 'PRODUCTION_OUTPUT';
        const isSheetOrSlit = isProdOutput || prodNameUpper.includes('SHEET') || prodNameUpper.includes('SLIT');
        if (!isSheetOrSlit) continue;

        const logJobId = log.jobId || extractJobId(log.remarks);
        if (isProdOutput && logJobId) {
          if (seenProductionJobIds.has(logJobId)) continue;
          seenProductionJobIds.add(logJobId);
        }

        const desc = normalizeDesc('', log.productName || '', '');
        const category = desc === 'SLIT COIL' ? 'Slit Coils' : 'Sheets';
        recordMovement({
          dedupKey: `INW_${log._id}`,
          timestamp: log.date || log.createdAt,
          txType: isProdOutput ? 'PRODUCTION' : 'INWARD',
          desc,
          thk: cleanDimNum(log.thickness) || 1.6,
          width: cleanDimNum(log.width) || 1250,
          length: cleanDimNum(log.length) || 2500,
          category,
          weightMT: log.quantityMT,
          referenceId: logJobId || log.coilNo || log.sku || '',
          notes: log.remarks || log.productName || '',
          source: 'InwardLog',
        });
      }

      // 4. Historical ProductionLog stocked jobs (ONLY when neither SheetsLedger nor InwardLog recorded it)
      for (const job of productionLogs) {
        if (!job.stockAdded && job.status !== 'Stocked') continue;
        if (job.id && seenProductionJobIds.has(job.id)) continue;

        const jobTs = job.stockedAt || job.completedAt || job.updatedAt || job.createdAt;
        const isSlit = String(job.processingType || '').toLowerCase().includes('slit');
        const desc = normalizeDesc(job.materialType, job.grade, isSlit ? 'Slit Coils' : 'Sheets');

        if (isSlit && Array.isArray(job.slitSizes) && job.slitSizes.length > 0) {
          job.slitSizes.forEach((ss, idx) => {
            const wt = parseFloat(ss.totalWeight || ss.weight || 0);
            const dedupKey = `PROD_SLIT_${job.id}_${idx}`;
            recordMovement({
              dedupKey,
              timestamp: jobTs,
              txType: 'PRODUCTION',
              desc: 'SLIT COIL',
              thk: cleanDimNum(job.thickness) || 1.6,
              width: cleanDimNum(ss.slitWidth || job.width) || 1250,
              length: 'Coil',
              category: 'Slit Coils',
              weightMT: wt,
              referenceId: job.id,
              notes: `Production Slitting Job ${job.id} (${job.coilNo || ''})`,
              source: 'ProductionLog',
            });
          });
        } else if (!isSlit && Array.isArray(job.cutSizes) && job.cutSizes.length > 0) {
          job.cutSizes.forEach((cs, idx) => {
            const wt = parseFloat(cs.weight || cs.totalWeightMT || 0);
            const cutLen = cleanDimNum(cs.cutLength || cs.length) || 2500;
            const dedupKey = `PROD_CUT_${job.id}_${idx}`;
            recordMovement({
              dedupKey,
              timestamp: jobTs,
              txType: 'PRODUCTION',
              desc,
              thk: cleanDimNum(job.thickness) || 1.6,
              width: cleanDimNum(job.width) || 1250,
              length: cutLen,
              category: 'Sheets',
              weightMT: wt,
              pieces: cs.numPieces || cs.quantityPcs || 0,
              referenceId: job.id,
              notes: `Production ${job.processingType || 'Cutting'} Job ${job.id} (${job.coilNo || ''})`,
              source: 'ProductionLog',
            });
          });
        }
      }

      // 5. Order Dispatches & Booked Quantities
      for (const ord of orders) {
        const isActiveOrder = !['Completed', 'Cancelled', 'Delivered'].includes(ord.status);

        // Dispatches recorded on order.dispatches
        if (Array.isArray(ord.dispatches) && ord.dispatches.length > 0) {
          ord.dispatches.forEach((d, dIdx) => {
            const dispItems = Array.isArray(d.items) && d.items.length > 0 ? d.items : ord.items || [];
            dispItems.forEach((di, iIdx) => {
              const iType = `${di.orderType || ''} ${di.category || ''} ${di.name || di.productName || ''}`.toLowerCase();
              const isItemSlit = iType.includes('slit');
              const isItemSheet = iType.includes('sheet');
              if (!isItemSlit && !isItemSheet) return;

              const wt = parseFloat(di.dispatchedQty ?? di.quantityMT ?? di.quantity ?? 0);
              const desc = normalizeDesc(di.materialType, di.name || di.productName, isItemSlit ? 'Slit Coils' : 'Sheets');
              recordMovement({
                dedupKey: `DISP_${ord.orderId || ord._id}_${d.dispatchId || dIdx}_${iIdx}`,
                timestamp: d.dispatchedAt || ord.dispatchedAt || ord.updatedAt,
                txType: 'DISPATCH',
                desc,
                thk: cleanDimNum(di.thickness) || 1.6,
                width: cleanDimNum(di.width) || 1250,
                length: isItemSlit ? 'Coil' : cleanDimNum(di.length) || 2500,
                category: isItemSlit ? 'Slit Coils' : 'Sheets',
                weightMT: wt,
                pieces: di.pieces || 0,
                referenceId: ord.orderId || ord.id || '',
                notes: `Dispatched to ${ord.customerName || 'Customer'} (${d.dispatchId || 'Consignment'})`,
                source: 'OrderDispatch',
              });
            });
          });
        }

        // Booked pending quantities on active orders
        if (isActiveOrder && Array.isArray(ord.items)) {
          for (const item of ord.items) {
            const iType = `${item.orderType || ''} ${item.category || ''} ${item.name || item.productName || ''}`.toLowerCase();
            const isItemSlit = iType.includes('slit');
            const isItemSheet = iType.includes('sheet');
            if (!isItemSlit && !isItemSheet) continue;

            const totalQty = parseFloat(item.quantityMT ?? item.quantity ?? 0);
            const dispQty = parseFloat(item.dispatchedQty || 0);
            const pendingQty = Math.max(0, totalQty - dispQty);
            if (pendingQty <= 0) continue;

            const desc = normalizeDesc(item.materialType, item.name || item.productName, isItemSlit ? 'Slit Coils' : 'Sheets');
            const key = ensureGroup({
              desc,
              thk: cleanDimNum(item.thickness) || 1.6,
              width: cleanDimNum(item.width) || 1250,
              length: isItemSlit ? 'Coil' : cleanDimNum(item.length) || 2500,
              category: isItemSlit ? 'Slit Coils' : 'Sheets',
            });
            groupMap.get(key).bookedMT += pendingQty;
          }
        }
      }

      // 6. Compute IST Daily Opening, Production/Inward, Dispatch, Booked, Closing
      const rows = [];
      for (const grp of groupMap.values()) {
        if (tab === 'Sheets' && grp.category !== 'Sheets') continue;
        if (tab === 'Slit Coils' && grp.category !== 'Slit Coils') continue;

        const isSlit = grp.category === 'Slit Coils' || grp.desc === 'SLIT COIL';
        const thkNum = parseFloat(grp.thk) || 1.6;
        const wNum = parseFloat(grp.width) || 1250;
        const lNum = isSlit ? 1000 : parseFloat(grp.length) || 2500;
        const singleWtMT = calcSingleSheetWtMT(thkNum, wNum, lNum);

        // Roll back movements after selectedDate to get exact Closing at end of selectedDate
        const closingAtDayEndMT = Math.max(
          0,
          grp.liveStockMT - grp.inwardProdAfterMT + grp.dispatchAfterMT
        );
        const openingAtDayStartMT = Math.max(
          0,
          closingAtDayEndMT - grp.inwardProdTodayMT + grp.dispatchTodayMT
        );
        const netClosingMT = Math.max(
          0,
          openingAtDayStartMT + grp.inwardProdTodayMT - grp.dispatchTodayMT - (selectedDate === todayIst ? grp.bookedMT : 0)
        );

        const toPcs = (mt) => (singleWtMT > 0 ? Math.round(mt / singleWtMT) : Math.round(mt * 10));

        rows.push({
          rowKey: grp.rowKey,
          desc: grp.desc,
          thk: grp.thk,
          width: grp.width,
          length: grp.length,
          category: grp.category,
          singleWtMT,
          openingMT: parseFloat(openingAtDayStartMT.toFixed(3)),
          openingPcs: toPcs(openingAtDayStartMT),
          productionMT: parseFloat(grp.inwardProdTodayMT.toFixed(3)),
          productionPcs: toPcs(grp.inwardProdTodayMT),
          dispatchMT: parseFloat(grp.dispatchTodayMT.toFixed(3)),
          dispatchPcs: toPcs(grp.dispatchTodayMT),
          bookedMT: parseFloat((selectedDate === todayIst ? grp.bookedMT : 0).toFixed(3)),
          bookedPcs: toPcs(selectedDate === todayIst ? grp.bookedMT : 0),
          closingMT: parseFloat(netClosingMT.toFixed(3)),
          closingPcs: toPcs(netClosingMT),
        });
      }

      const filteredTransactions = dailyTransactions
        .filter((tx) => tab === 'All' || tx.category === tab)
        .sort((a, b) => new Date(b.timestamp).getTime() - new Date(a.timestamp).getTime());

      const summary = {
        date: selectedDate,
        todayIst,
        timezone: 'Asia/Kolkata',
        dbName: m.connection.name || 'KNSPL',
        totalRows: rows.length,
        transactionCount: filteredTransactions.length,
        totalOpeningMT: parseFloat(rows.reduce((s, r) => s + r.openingMT, 0).toFixed(3)),
        totalProductionMT: parseFloat(rows.reduce((s, r) => s + r.productionMT, 0).toFixed(3)),
        totalDispatchMT: parseFloat(rows.reduce((s, r) => s + r.dispatchMT, 0).toFixed(3)),
        totalBookedMT: parseFloat(rows.reduce((s, r) => s + r.bookedMT, 0).toFixed(3)),
        totalClosingMT: parseFloat(rows.reduce((s, r) => s + r.closingMT, 0).toFixed(3)),
      };

      return jsonResult(200, {
        success: true,
        summary,
        rows,
        transactions: filteredTransactions,
      });
    } catch (err) {
      return jsonResult(500, {
        success: false,
        error: err.message,
        message: `Failed to load Factory Ledger: ${err.message}`,
      });
    }
  }

  // ============================================================================
  // 📋 DEDICATED APPROVAL QUEUE ENDPOINTS (/api/db/approval-queue/*)
  // ============================================================================
  if (url === '/api/db/approval-queue/count' && method === 'GET') {
    const targetUri = getActiveUri();
    if (!targetUri || targetUri === 'INSERT_YOUR_MONGODB_LINK_HERE') {
      return jsonResult(200, { success: true, count: 0 });
    }
    try {
      await connectDB(targetUri);
      const count = await ApprovalQueue.countDocuments({ status: PENDING_STATUS_QUERY });
      return jsonResult(200, { success: true, count });
    } catch (err) {
      return jsonResult(500, {
        success: false,
        count: 0,
        error: err.message,
        message: `Failed to fetch pending approval count: ${err.message}`,
      });
    }
  }

  if (url === '/api/db/approval-queue' && method === 'GET') {
    const sessionUser = getAuthenticatedUser(headers);
    if (!sessionUser) {
      return jsonResult(401, {
        success: false,
        error: 'UNAUTHORIZED',
        message: 'Authentication required to view approval queue.',
      });
    }

    const targetUri = getActiveUri();
    if (!targetUri || targetUri === 'INSERT_YOUR_MONGODB_LINK_HERE') {
      return jsonResult(200, {
        success: true,
        count: 0,
        requests: [],
        message: 'MongoDB URI not configured.',
      });
    }

    try {
      await connectDB(targetUri);
      await syncPendingDocsToApprovalQueue();
      const query = { status: PENDING_STATUS_QUERY };
      const requests = await ApprovalQueue.find(query).sort({ requestedAt: -1 }).lean();
      return jsonResult(200, {
        success: true,
        count: requests.length,
        requests,
      });
    } catch (err) {
      return jsonResult(500, {
        success: false,
        error: err.message,
        message: `Failed to fetch approval queue: ${err.message}`,
        requests: [],
      });
    }
  }

  if (url === '/api/db/approval-queue/detail' && method === 'POST') {
    const sessionUser = getAuthenticatedUser(headers);
    if (!sessionUser) {
      return jsonResult(401, {
        success: false,
        error: 'UNAUTHORIZED',
        message: 'Authentication required to view order details.',
      });
    }

    const { requestId, rejectedId, referenceId } = body;
    if (!requestId && !rejectedId && !referenceId) {
      return jsonResult(400, {
        success: false,
        error: 'MISSING_IDENTIFIER',
        message: 'requestId, rejectedId, or referenceId is required.',
      });
    }

    const targetUri = getActiveUri();
    if (!targetUri || targetUri === 'INSERT_YOUR_MONGODB_LINK_HERE') {
      return jsonResult(503, {
        success: false,
        error: 'DB_NOT_CONFIGURED',
        message: 'MongoDB database is not configured.',
      });
    }

    try {
      await connectDB(targetUri);

      let queueItem = null;
      let source = 'approvalQueue';

      if (requestId) {
        queueItem = await ApprovalQueue.findOne({ requestId, status: PENDING_STATUS_QUERY }).lean();
      }
      if (!queueItem && rejectedId) {
        queueItem = await RejectedOrder.findOne({ rejectedId, status: 'rejected' }).lean();
        if (queueItem) source = 'rejectedOrders';
      }
      if (!queueItem && referenceId) {
        queueItem = await ApprovalQueue.findOne({ referenceId, status: PENDING_STATUS_QUERY }).lean();
        if (!queueItem) {
          queueItem = await RejectedOrder.findOne({ referenceId, status: 'rejected' }).lean();
          if (queueItem) source = 'rejectedOrders';
        }
      }

      if (!queueItem) {
        return jsonResult(404, {
          success: false,
          error: 'NOT_FOUND',
          message: 'Order request not found or has already been processed.',
        });
      }

      const reqType = queueItem.requestType;
      const refId = queueItem.referenceId;
      const baseData = queueItem.requestData || queueItem.orderData || {};
      let liveOrder = null;

      if (reqType === 'ORDER' && refId) {
        liveOrder = await Order.findOne({ $or: [{ orderId: refId }, { id: refId }] }).lean();
      } else if (reqType === 'PURCHASE_ORDER' && refId) {
        liveOrder = await PurchaseOrder.findOne({ $or: [{ poNumber: refId }, { id: refId }] }).lean();
      } else if (reqType === 'INVENTORY_INWARD' && refId) {
        liveOrder = await Product.findOne({ $or: [{ coilNo: refId }, { sku: refId }] }).lean();
      } else if ((reqType === 'INVENTORY_EDIT' || reqType === 'INVENTORY_DELETE') && refId) {
        liveOrder = await Product.findOne({ $or: [{ coilNo: refId }, { sku: refId }] }).lean();
      } else if (reqType === 'PRODUCTION_PLAN' && refId) {
        liveOrder = await ProductionLog.findOne({ id: refId }).lean();
      }

      const mergedOrder = liveOrder ? { ...baseData, ...liveOrder } : baseData;
      const canApproveOrReject =
        sessionUser.role === 'Admin' &&
        source === 'approvalQueue' &&
        (queueItem.status === 'pending' || queueItem.status === 'PENDING_ADMIN_APPROVAL');

      return jsonResult(200, {
        success: true,
        source,
        queueItem,
        liveOrder: mergedOrder,
        canApproveOrReject,
      });
    } catch (err) {
      return jsonResult(500, {
        success: false,
        error: err.message,
        message: `Failed to fetch order details: ${err.message}`,
      });
    }
  }

  if (url === '/api/db/approval-queue/submit' && method === 'POST') {
    const sessionUser = getAuthenticatedUser(headers);
    if (!sessionUser) {
      return jsonResult(401, {
        success: false,
        error: 'UNAUTHORIZED',
        message: 'Authentication required to submit approval request.',
      });
    }

    const {
      requestType,
      referenceId,
      referenceModel,
      title,
      description,
      requestData = {},
      notes = '',
    } = body;

    if (!requestType) {
      return jsonResult(400, {
        success: false,
        error: 'MISSING_REQUEST_TYPE',
        message: 'requestType is required (ORDER, PURCHASE_ORDER, INVENTORY_INWARD, PRODUCTION_PLAN).',
      });
    }

    const targetUri = getActiveUri();
    if (!targetUri || targetUri === 'INSERT_YOUR_MONGODB_LINK_HERE') {
      return jsonResult(503, {
        success: false,
        error: 'DB_NOT_CONFIGURED',
        message: 'MongoDB database is not configured.',
      });
    }

    try {
      await connectDB(targetUri);

      const typePrefix =
        requestType === 'ORDER'
          ? 'APPR-ORD'
          : requestType === 'PURCHASE_ORDER'
          ? 'APPR-PO'
          : requestType === 'INVENTORY_INWARD'
          ? 'APPR-INW'
          : requestType === 'INVENTORY_EDIT'
          ? 'APPR-INV-EDIT'
          : requestType === 'INVENTORY_DELETE'
          ? 'APPR-INV-DEL'
          : 'APPR';

      const reqId =
        body.requestId ||
        `${typePrefix}-${Date.now()}-${Math.floor(100 + Math.random() * 900)}`;

      // Check if an identical pending request already exists for this reference
      let existing = null;
      if (referenceId) {
        existing = await ApprovalQueue.findOne({
          referenceId,
          requestType,
          status: PENDING_STATUS_QUERY,
        });
      }

      const resolvedModule = body.module || getModuleFromRequestType(requestType);

      if (existing) {
        existing.requestData = requestData || existing.requestData;
        existing.notes = notes || existing.notes;
        existing.title = title || existing.title;
        existing.description = description || existing.description;
        existing.module = resolvedModule;
        existing.status = 'PENDING_ADMIN_APPROVAL';
        existing.updatedAt = new Date();
        await existing.save();

        return jsonResult(200, {
          success: true,
          isExisting: true,
          message: `Pending approval request for ${referenceId} updated.`,
          request: existing.toObject(),
        });
      }

      const newApproval = await ApprovalQueue.create({
        requestId: reqId,
        requestType,
        module: resolvedModule,
        referenceId: referenceId || reqId,
        referenceModel: referenceModel || '',
        title: title || `${requestType} Pending Approval`,
        description: description || '',
        requestData,
        requestedBy: {
          id: sessionUser.id,
          name: sessionUser.name,
          email: sessionUser.email,
          role: sessionUser.role,
        },
        requestedAt: new Date(),
        status: body.status || 'PENDING_ADMIN_APPROVAL',
        notes,
      });

      await recordAuditEvent({
        idempotencyKey: `SUBMIT_${reqId}`,
        entityType: 'ApprovalQueue',
        entityId: referenceId || reqId,
        action: 'CREATE',
        sessionUser,
        beforeValues: null,
        afterValues: newApproval,
        relatedIds: { requestId: reqId },
        remarks: notes || '',
      });

      return jsonResult(200, {
        success: true,
        message: `Approval request ${reqId} successfully queued in MongoDB.`,
        request: newApproval.toObject(),
      });
    } catch (err) {
      console.error('[DB ApprovalQueue Error] Submit failed:', err.message);
      return jsonResult(500, {
        success: false,
        error: err.message,
        message: `Failed to submit approval request: ${err.message}`,
      });
    }
  }

  if (url === '/api/db/approval-queue/approve' && method === 'POST') {
    const sessionUser = getAuthenticatedUser(headers);
    if (!sessionUser) {
      logger.warn('approval_queue', 'approve_unauthorized', 'Unauthenticated approval attempt', {
        requestId: correlationId,
        httpMethod: method,
        endpoint: url,
        statusCode: 401,
      });
      return jsonResult(401, {
        success: false,
        error: 'UNAUTHORIZED',
        message: 'Authentication required to approve requests.',
      });
    }

    if (sessionUser.role !== 'Admin') {
      logger.warn('approval_queue', 'approve_forbidden', `Non-admin role ${sessionUser.role} attempted approval`, {
        requestId: correlationId,
        httpMethod: method,
        endpoint: url,
        statusCode: 403,
        userRole: sessionUser.role,
        userId: sessionUser.id,
      });
      return jsonResult(403, {
        success: false,
        error: 'FORBIDDEN',
        message: 'Authorization denied: Only Administrators can approve requests.',
      });
    }

    const { requestId, notes = '' } = body;
    if (!requestId) {
      logger.warn('approval_queue', 'approve_validation_failed', 'Missing requestId in approval payload', {
        requestId: correlationId,
        httpMethod: method,
        endpoint: url,
        statusCode: 400,
        userRole: sessionUser.role,
        userId: sessionUser.id,
      });
      return jsonResult(400, {
        success: false,
        error: 'MISSING_REQUEST_ID',
        message: 'requestId is required.',
      });
    }

    logger.info('approval_queue', 'approve_initiated', `Approval initiated for ${requestId}`, {
      requestId: correlationId,
      httpMethod: method,
      endpoint: url,
      userRole: sessionUser.role,
      userId: sessionUser.id,
      metadata: { approvalRequestId: requestId },
    });

    const targetUri = getActiveUri();
    if (!targetUri || targetUri === 'INSERT_YOUR_MONGODB_LINK_HERE') {
      return jsonResult(503, {
        success: false,
        error: 'DB_NOT_CONFIGURED',
        message: 'MongoDB database is not configured.',
      });
    }

    try {
      await connectDB(targetUri);

      // Atomic check and lock to prevent concurrent double-approvals
      const approvalReq = await ApprovalQueue.findOneAndUpdate(
        { requestId, status: PENDING_STATUS_QUERY, isProcessing: { $ne: true } },
        { $set: { isProcessing: true } },
        { returnDocument: 'after' }
      );

      if (!approvalReq) {
        return jsonResult(400, {
          success: false,
          error: 'ALREADY_PROCESSED_OR_LOCKED',
          message: 'Request not found, already approved/rejected, or currently being processed by another administrator.',
        });
      }

      try {
        let businessResult = null;
        const reqType = approvalReq.requestType;
        const reqData = approvalReq.requestData || {};
        const refId = approvalReq.referenceId;

        // 1. ORDER Approval
        if (reqType === 'ORDER') {
          const orderQuery = refId
            ? { $or: [{ orderId: refId }, { id: refId }] }
            : { orderId: reqData.orderId || reqData.id };

          let order = await Order.findOne(orderQuery);
          if (!order && (reqData.orderId || reqData.id)) {
            const normalized = normalizeDocData('Order', reqData);
            order = await Order.create(normalized);
          }

          if (order) {
            const nextStatus = order.status === 'Pending Approval' ? 'Pending' : order.status;
            const approvedByData = {
              id: sessionUser.id,
              name: sessionUser.name,
              email: sessionUser.email,
              role: sessionUser.role,
              notes: notes || '',
            };
            const approvedAtDate = new Date();

            const updatedHistory = Array.isArray(approvalReq.revisionHistory) ? [...approvalReq.revisionHistory] : [];
            if (approvalReq.isResubmission || updatedHistory.length > 0) {
              updatedHistory.push({
                revisionNumber: approvalReq.revisionNumber || updatedHistory.length,
                decision: 'Approved',
                decisionBy: { id: sessionUser.id, name: sessionUser.name, role: sessionUser.role },
                decisionAt: approvedAtDate,
                decisionRemarks: notes || 'Approved by Admin',
              });
            }

            await Order.updateOne(orderQuery, {
              $set: {
                approvalStatus: 'Approved',
                status: nextStatus,
                approvedAt: approvedAtDate,
                approvedBy: approvedByData,
                ...(updatedHistory.length > 0 ? { revisionHistory: updatedHistory, revisionNumber: approvalReq.revisionNumber || 0 } : {}),
              },
            });

            businessResult = {
              orderId: order.orderId,
              status: nextStatus,
              approvalStatus: 'Approved',
            };
          }
        }

        // 2. PURCHASE ORDER Approval
        else if (reqType === 'PURCHASE_ORDER') {
          const poQuery = refId
            ? { $or: [{ poNumber: refId }, { id: refId }] }
            : { poNumber: reqData.poNumber || reqData.id };

          let po = await PurchaseOrder.findOne(poQuery);
          if (!po && (reqData.poNumber || reqData.id)) {
            const normalized = normalizeDocData('PurchaseOrder', reqData);
            po = await PurchaseOrder.create(normalized);
          }

          if (po) {
            const approvedByData = {
              id: sessionUser.id,
              name: sessionUser.name,
              email: sessionUser.email,
              role: sessionUser.role,
            };
            const approvedAtDate = new Date();

            const updatedPoHistory = Array.isArray(approvalReq.revisionHistory) ? [...approvalReq.revisionHistory] : [];
            if (approvalReq.isResubmission || updatedPoHistory.length > 0) {
              updatedPoHistory.push({
                revisionNumber: approvalReq.revisionNumber || updatedPoHistory.length,
                decision: 'Approved',
                decisionBy: { id: sessionUser.id, name: sessionUser.name, role: sessionUser.role },
                decisionAt: approvedAtDate,
                decisionRemarks: notes || 'Approved by Admin',
              });
            }

            await PurchaseOrder.updateOne(poQuery, {
              $set: {
                approvalStatus: 'Approved',
                status: 'Issued',
                approvedAt: approvedAtDate,
                approvedBy: approvedByData,
                ...(updatedPoHistory.length > 0 ? { revisionHistory: updatedPoHistory, revisionNumber: approvalReq.revisionNumber || 0 } : {}),
              },
            });

            businessResult = {
              poNumber: po.poNumber,
              status: 'Issued',
              approvalStatus: 'Approved',
            };
          }
        }

        // 3. INVENTORY INWARD Stock Approval
        else if (reqType === 'INVENTORY_INWARD') {
          const isPO = reqData.mode === 'PO_LINKED';
          const inwardDetails = reqData.inwardDetails || {};
          const weightMT = parseFloat(reqData.summaryWeightMT || inwardDetails.receivedMT || 0);

          if (isPO && reqData.poNumber) {
            const po = await PurchaseOrder.findOne({
              $or: [{ poNumber: reqData.poNumber }, { id: reqData.poId }],
            });

            if (po && Array.isArray(po.items) && reqData.itemIndex !== undefined) {
              const item = po.items[reqData.itemIndex];
              if (item) {
                const currentRec = parseFloat(item.receivedMT || 0);
                const newRec = parseFloat((currentRec + weightMT).toFixed(3));
                item.receivedMT = newRec;
                const totalQty = parseFloat(item.quantityMT || 0);
                item.pendingMT = Math.max(0, parseFloat((totalQty - newRec).toFixed(3)));
                po.markModified('items');
                await po.save();
              }
            }
          }

          // Inward product coil into active inventory
          const prodPayload = reqData.productData || {
            sku: `COIL-${inwardDetails.coilNo || reqData.coilNo || Date.now()}`,
            name: reqData.itemLabel || 'Steel Coil (Inward Approved)',
            category: 'Coils',
            materialType: inwardDetails.materialType || 'Hot Rolled (HR)',
            grade: inwardDetails.grade || 'IS 2062 E250BR',
            thickness: parseFloat(inwardDetails.thickness) || 3.0,
            width: parseFloat(inwardDetails.width) || 1250,
            quantity: weightMT,
            coilNo: inwardDetails.coilNo || reqData.coilNo,
            location: inwardDetails.location || reqData.location || 'Warehouse',
            supplier: reqData.vendorName || reqData.supplierName || 'Supplier',
            billedWeight: weightMT,
            actualWeight: inwardDetails.actualWeight ? parseFloat(inwardDetails.actualWeight) : weightMT,
          };

          const normalizedProd = normalizeDocData('Product', prodPayload);
          if (normalizedProd.sku && normalizedProd.coilNo) {
            const existingBySku = await Product.findOne({ sku: normalizedProd.sku }).lean();
            if (existingBySku && existingBySku.coilNo !== normalizedProd.coilNo) {
              normalizedProd.sku = `${normalizedProd.sku}-${normalizedProd.coilNo}`;
            }
          }
          const prodFilter = normalizedProd.coilNo
            ? { coilNo: normalizedProd.coilNo }
            : { sku: normalizedProd.sku };
          const createdProduct = await Product.findOneAndUpdate(
            prodFilter,
            { $set: normalizedProd },
            { upsert: true, returnDocument: 'after', setDefaultsOnInsert: true }
          );

          // Log in InwardLog with required schema fields
          await InwardLog.create({
            productId: String(createdProduct._id),
            productName: normalizedProd.name || reqData.itemLabel || `Coil ${normalizedProd.coilNo || ''}`.trim(),
            sku: normalizedProd.sku,
            type: 'COIL_INWARD_STOCK',
            coilNo: normalizedProd.coilNo || 'N/A',
            heatNumber: inwardDetails.heatNumber || reqData.heatNumber || 'N/A',
            supplierInvoice: inwardDetails.invoiceNo || reqData.invoiceNo || 'N/A',
            quantityMT: weightMT,
            date: new Date(),
            receivedBy: sessionUser.name || 'Admin',
            poId: reqData.poNumber || '',
            location: normalizedProd.location || 'D-34/1',
            remarks: notes || reqData.remarks || '',
          }).catch((e) => {
            console.warn('[InwardLog Warning] Failed to record InwardLog:', e.message);
          });

          // If inwarded item is Sheets or Slit Coils, record in SheetsLedger as well
          const catLower = String(normalizedProd.category || '').toLowerCase();
          if (catLower.includes('sheet') || catLower.includes('slit')) {
            await SheetsLedger.create({
              date: new Date(),
              type: 'INWARD',
              coilNo: normalizedProd.coilNo || '',
              materialType: normalizedProd.materialType || 'Hot Rolled (HR)',
              grade: normalizedProd.grade || 'IS 2062 E250BR',
              thickness: parseFloat(normalizedProd.thickness) || 0,
              width: parseFloat(normalizedProd.width) || 0,
              length: parseFloat(normalizedProd.length) || 0,
              pieces: parseInt(inwardDetails.pieces || reqData.pieces || 0, 10) || 0,
              weightMT,
              location: normalizedProd.location || 'D-34/1',
              notes: `Inward Approved (${requestId})`,
              updatedBy: sessionUser.name || 'Admin',
            }).catch((e) => {
              console.warn('[SheetsLedger Warning] Failed to record inward ledger entry:', e.message);
            });
          }

          businessResult = {
            productId: createdProduct._id,
            coilNo: normalizedProd.coilNo,
            weightMT,
          };
        }

        // 4. PRODUCTION PLAN Approval
        else if (reqType === 'PRODUCTION_PLAN') {
          const planId = refId || reqData.id;
          const jobLine = (reqData.processingType || '').toLowerCase().includes('slit') ? 'Slitting' : 'Cutting';
          
          // Determine next rank in queue for this line
          const maxRankJob = await ProductionLog.findOne({
            processingType: { $regex: new RegExp(`^${jobLine}`, 'i') }
          }).sort({ manualRank: -1 }).lean();
          const nextRank = ((maxRankJob && typeof maxRankJob.manualRank === 'number') ? maxRankJob.manualRank : 0) + 1;

          // Note: Stock deduction is deferred to Start Processing action as required
          await ProductionLog.findOneAndUpdate(
            { id: planId },
            {
              $set: {
                ...reqData,
                id: planId,
                status: 'Planned',
                approvalStatus: 'Approved',
                manualRank: nextRank,
                stockDeducted: false,
                approvedAt: new Date().toISOString(),
                approvedBy: {
                  id: sessionUser.id,
                  name: sessionUser.name,
                  role: sessionUser.role,
                },
              },
            },
            { upsert: true, returnDocument: 'after', setDefaultsOnInsert: true }
          );

          businessResult = {
            planId,
            status: 'Planned',
            approvalStatus: 'Approved',
            manualRank: nextRank,
          };
        }

        // 5. INVENTORY EDIT Approval
        else if (reqType === 'INVENTORY_EDIT') {
          const editPayload = reqData.proposedData || reqData;
          const targetId = reqData.productId || refId;
          const editOrConditions = [];
          if (mongoose.Types.ObjectId.isValid(String(targetId))) editOrConditions.push({ _id: targetId });
          if (editPayload.sku || targetId) editOrConditions.push({ sku: editPayload.sku || targetId });
          if (editPayload.coilNo || targetId) editOrConditions.push({ coilNo: editPayload.coilNo || targetId });
          const query = editOrConditions.length > 0 ? { $or: editOrConditions } : { _id: null };

          const prod = await Product.findOne(query);
          if (prod) {
            const normalizedUpdate = normalizeDocData('Product', editPayload);
            delete normalizedUpdate._id;
            delete normalizedUpdate.id;

            normalizedUpdate.lastModifiedBy = {
              id: sessionUser.id,
              name: sessionUser.name,
              role: sessionUser.role,
            };
            normalizedUpdate.lastModifiedAt = new Date();
            normalizedUpdate.lastApprovedRequestId = requestId;

            const updatedHistory = Array.isArray(approvalReq.revisionHistory) ? [...approvalReq.revisionHistory] : [];
            if (approvalReq.isResubmission || updatedHistory.length > 0) {
              updatedHistory.push({
                revisionNumber: approvalReq.revisionNumber || updatedHistory.length,
                decision: 'Approved',
                decisionBy: { id: sessionUser.id, name: sessionUser.name, role: sessionUser.role },
                decisionAt: new Date(),
                decisionRemarks: notes || 'Approved by Admin',
              });
            }

            await Product.updateOne(query, {
              $set: {
                ...normalizedUpdate,
                ...(updatedHistory.length > 0 ? { revisionHistory: updatedHistory, revisionNumber: approvalReq.revisionNumber || 0 } : {}),
              },
            });

            businessResult = {
              productId: prod._id,
              sku: normalizedUpdate.sku || prod.sku,
              name: normalizedUpdate.name || prod.name,
              action: 'INVENTORY_EDIT',
              status: 'Approved',
            };
          } else {
            throw new Error(`Target inventory product [${targetId}] not found in database.`);
          }
        }

        // 6. INVENTORY DELETE Approval
        else if (reqType === 'INVENTORY_DELETE') {
          const targetId = reqData.productId || refId;
          const origData = reqData.originalData || reqData;
          const delOrConditions = [];
          if (mongoose.Types.ObjectId.isValid(String(targetId))) delOrConditions.push({ _id: targetId });
          if (origData.sku || targetId) delOrConditions.push({ sku: origData.sku || targetId });
          if (origData.coilNo || targetId) delOrConditions.push({ coilNo: origData.coilNo || targetId });
          const query = delOrConditions.length > 0 ? { $or: delOrConditions } : { _id: null };

          const prod = await Product.findOne(query);
          if (prod) {
            await Product.deleteOne(query);

            businessResult = {
              productId: prod._id,
              sku: prod.sku,
              name: prod.name,
              action: 'INVENTORY_DELETE',
              status: 'Deleted',
            };
          } else {
            businessResult = {
              productId: targetId,
              action: 'INVENTORY_DELETE',
              status: 'Already Removed',
            };
          }
        }

        // 7. Remove the request from approvalQueue ONLY after business operation succeeds
        await ApprovalQueue.deleteOne({ requestId });

        await recordAuditEvent({
          idempotencyKey: `APPROVE_${requestId}`,
          entityType: approvalReq.referenceModel || 'ApprovalQueue',
          entityId: String(approvalReq.referenceId || requestId),
          action: 'APPROVE',
          sessionUser,
          beforeValues: sanitizeSnapshot(approvalReq),
          afterValues: sanitizeSnapshot(businessResult),
          relatedIds: { requestId },
          remarks: notes || '',
          metadata: { requestType: approvalReq.requestType },
        });

        logger.info('approval_queue', 'approve_succeeded', `Approved ${approvalReq.requestType} ${approvalReq.referenceId || requestId}`, {
          requestId: correlationId,
          httpMethod: method,
          endpoint: url,
          statusCode: 200,
          userRole: sessionUser.role,
          userId: sessionUser.id,
          metadata: {
            approvalRequestId: requestId,
            requestType: approvalReq.requestType,
            referenceId: approvalReq.referenceId,
            finalStatus: businessResult?.status || 'Approved',
          },
        });

        return jsonResult(200, {
          success: true,
          message: `Approval request ${requestId} approved and business changes successfully applied!`,
          appliedData: businessResult,
        });
      } catch (opErr) {
        // Unlock on failure so it can be retried safely
        await ApprovalQueue.updateOne({ requestId }, { $set: { isProcessing: false } }).catch(() => {});
        logger.error('approval_queue', 'approve_execution_failed', `Approval execution failed for ${requestId}: ${opErr.message}`, {
          requestId: correlationId,
          httpMethod: method,
          endpoint: url,
          statusCode: 500,
          userRole: sessionUser.role,
          userId: sessionUser.id,
          error: opErr,
          metadata: { approvalRequestId: requestId },
        });
        return jsonResult(500, {
          success: false,
          error: 'APPROVAL_EXECUTION_FAILED',
          message: `Failed to apply approval changes: ${opErr.message}. Request retained in queue for retry.`,
        });
      }
    } catch (err) {
      logger.error('approval_queue', 'approve_db_error', `Database error during approval of ${requestId}: ${err.message}`, {
        requestId: correlationId,
        httpMethod: method,
        endpoint: url,
        statusCode: 500,
        userRole: sessionUser.role,
        userId: sessionUser.id,
        error: err,
        metadata: { approvalRequestId: requestId },
      });
      return jsonResult(500, {
        success: false,
        error: err.message,
        message: `Database error during approval: ${err.message}`,
      });
    }
  }

  if (url === '/api/db/approval-queue/reject' && method === 'POST') {
    const sessionUser = getAuthenticatedUser(headers);
    if (!sessionUser) {
      return jsonResult(401, {
        success: false,
        error: 'UNAUTHORIZED',
        message: 'Authentication required to reject requests.',
      });
    }

    if (sessionUser.role !== 'Admin') {
      return jsonResult(403, {
        success: false,
        error: 'FORBIDDEN',
        message: 'Authorization denied: Only Administrators can reject requests.',
      });
    }

    const { requestId } = body;
    const reason = String(body.reason || body.rejectionRemarks || body.remarks || '').trim();
    if (!requestId) {
      return jsonResult(400, {
        success: false,
        error: 'MISSING_REQUEST_ID',
        message: 'requestId is required.',
      });
    }
    if (!reason) {
      return jsonResult(400, {
        success: false,
        error: 'MISSING_REJECTION_REMARKS',
        message: 'A rejection remark is required when rejecting a request.',
      });
    }

    const targetUri = getActiveUri();
    if (!targetUri || targetUri === 'INSERT_YOUR_MONGODB_LINK_HERE') {
      return jsonResult(503, {
        success: false,
        error: 'DB_NOT_CONFIGURED',
        message: 'MongoDB database is not configured.',
      });
    }

    try {
      await connectDB(targetUri);
      const approvalReq = await ApprovalQueue.findOneAndUpdate(
        { requestId, status: PENDING_STATUS_QUERY, isProcessing: { $ne: true } },
        { $set: { isProcessing: true } },
        { returnDocument: 'after' }
      );
      if (!approvalReq) {
        return jsonResult(400, {
          success: false,
          error: 'NOT_FOUND_OR_PROCESSED',
          message: 'Request not found, already processed, or currently being processed by another administrator.',
        });
      }

      const reqType = approvalReq.requestType;
      const refId = approvalReq.referenceId;
      const resolvedModule = approvalReq.module || getModuleFromRequestType(reqType);
      const rejectedAtDate = new Date();
      const rejectedByInfo = {
        id: sessionUser.id,
        name: sessionUser.name,
        email: sessionUser.email,
        role: sessionUser.role,
      };
      const nextRevisionNumber = (approvalReq.revisionNumber || 0) + 1;
      const prevHistory = Array.isArray(approvalReq.revisionHistory) ? [...approvalReq.revisionHistory] : [];
      const newHistoryEntry = {
        revisionNumber: nextRevisionNumber,
        decision: 'Rejected',
        rejectedBy: rejectedByInfo,
        rejectedAt: rejectedAtDate,
        rejectionRemarks: reason,
        previousData: approvalReq.requestData || {},
      };
      const updatedHistory = [...prevHistory, newHistoryEntry];

      let originalDocId = '';
      let latestOrderData = approvalReq.requestData || {};

      if (reqType === 'ORDER' && refId) {
        const ord = await Order.findOne({ $or: [{ orderId: refId }, { id: refId }] }).lean();
        if (ord) {
          originalDocId = String(ord._id);
          latestOrderData = { ...ord, ...latestOrderData, _id: ord._id, orderId: ord.orderId };
        }
        await Order.updateOne(
          { $or: [{ orderId: refId }, { id: refId }] },
          {
            $set: {
              status: 'Cancelled',
              approvalStatus: 'Rejected',
              rejectionReason: reason,
              rejectedAt: rejectedAtDate,
              rejectedBy: rejectedByInfo,
              revisionNumber: nextRevisionNumber,
              revisionHistory: updatedHistory,
            },
          }
        ).catch(() => {});
      } else if (reqType === 'PURCHASE_ORDER' && refId) {
        const po = await PurchaseOrder.findOne({ $or: [{ poNumber: refId }, { id: refId }] }).lean();
        if (po) {
          originalDocId = String(po._id);
          latestOrderData = { ...po, ...latestOrderData, _id: po._id, poNumber: po.poNumber };
        }
        await PurchaseOrder.updateOne(
          { $or: [{ poNumber: refId }, { id: refId }] },
          {
            $set: {
              status: 'Cancelled',
              approvalStatus: 'Rejected',
              cancelReason: reason,
              rejectedAt: rejectedAtDate,
              rejectedBy: rejectedByInfo,
              revisionNumber: nextRevisionNumber,
              revisionHistory: updatedHistory,
            },
          }
        ).catch(() => {});
      } else if ((reqType === 'INVENTORY_EDIT' || reqType === 'INVENTORY_DELETE') && refId) {
        const prod = await Product.findOne({ $or: [{ coilNo: refId }, { sku: refId }, { id: refId }] }).lean();
        if (prod) {
          originalDocId = String(prod._id);
        }
      } else if (reqType === 'PRODUCTION_PLAN' && refId) {
        const plan = await ProductionLog.findOne({ id: refId }).lean();
        if (plan) {
          originalDocId = String(plan._id);
          latestOrderData = { ...plan, ...latestOrderData };
        }
        await ProductionLog.updateOne(
          { id: refId },
          {
            $set: {
              status: 'Rejected',
              approvalStatus: 'Rejected',
              rejectionRemarks: reason,
              rejectedAt: rejectedAtDate,
              rejectedBy: rejectedByInfo,
            },
          }
        ).catch(() => {});
      }

      // Store in rejectedOrders collection (upsert by referenceId + requestType to prevent duplicates)
      const rejectedId = `REJ-${Date.now()}-${Math.floor(100 + Math.random() * 900)}`;
      const rejectedDoc = await RejectedOrder.findOneAndUpdate(
        { referenceId: refId || requestId, requestType: reqType },
        {
          $set: {
            originalRequestId: requestId,
            referenceId: refId || requestId,
            originalDocId,
            requestType: reqType,
            module: resolvedModule,
            title: approvalReq.title || `${resolvedModule} ${refId || requestId}`,
            description: approvalReq.description || '',
            orderData: latestOrderData,
            rejectionRemarks: reason,
            rejectedBy: rejectedByInfo,
            rejectedAt: rejectedAtDate,
            requestedBy: approvalReq.requestedBy || {},
            requestedAt: approvalReq.requestedAt || new Date(),
            revisionNumber: nextRevisionNumber,
            revisionHistory: updatedHistory,
            status: 'rejected',
            isProcessing: false,
          },
          $setOnInsert: { rejectedId },
        },
        { upsert: true, returnDocument: 'after', setDefaultsOnInsert: true }
      );

      // Remove from approvalQueue ONLY after saving to rejectedOrders
      await ApprovalQueue.deleteOne({ requestId });

      logger.info('approval_queue', 'reject_succeeded', `Rejected ${reqType} ${refId || requestId} and moved to Rejected Requests`, {
        requestId: correlationId,
        httpMethod: method,
        endpoint: url,
        statusCode: 200,
        userRole: sessionUser.role,
        userId: sessionUser.id,
        metadata: {
          approvalRequestId: requestId,
          requestType: reqType,
          referenceId: refId,
          hasReason: Boolean(reason && String(reason).trim()),
          revisionNumber: nextRevisionNumber,
        },
      });

      await recordAuditEvent({
        idempotencyKey: `REJECT_${requestId}`,
        entityType: approvalReq.referenceModel || 'ApprovalQueue',
        entityId: String(refId || requestId),
        action: 'REJECT',
        sessionUser,
        beforeValues: sanitizeSnapshot(approvalReq),
        afterValues: sanitizeSnapshot(rejectedDoc),
        relatedIds: { requestId, rejectedId: rejectedDoc.rejectedId },
        remarks: reason,
        metadata: { requestType: reqType, revisionNumber: nextRevisionNumber },
      });

      return jsonResult(200, {
        success: true,
        message: `Request ${requestId} rejected and moved to Rejected Requests Queue.`,
        rejectedOrder: rejectedDoc.toObject(),
      });
    } catch (err) {
      await ApprovalQueue.updateOne({ requestId }, { $set: { isProcessing: false } }).catch(() => {});
      logger.error('approval_queue', 'reject_db_error', `Failed to reject approval request ${requestId}: ${err.message}`, {
        requestId: correlationId,
        httpMethod: method,
        endpoint: url,
        statusCode: 500,
        userRole: sessionUser.role,
        userId: sessionUser.id,
        error: err,
        metadata: { approvalRequestId: requestId },
      });
      return jsonResult(500, {
        success: false,
        error: err.message,
        message: `Failed to reject approval request: ${err.message}`,
      });
    }
  }

  // ============================================================================
  // 🔄 REJECTED ORDERS QUEUE ENDPOINTS (/api/db/rejected-orders/*)
  // ============================================================================
  const canAccessRejectedRole = (role) => ['Admin', 'Purchase', 'Manager'].includes(role);

  if (url === '/api/db/rejected-orders/count' && method === 'GET') {
    const sessionUser = getAuthenticatedUser(headers);
    if (!sessionUser) {
      return jsonResult(401, {
        success: false,
        error: 'UNAUTHORIZED',
        message: 'Authentication required to view rejected orders count.',
      });
    }
    if (!canAccessRejectedRole(sessionUser.role)) {
      return jsonResult(403, {
        success: false,
        error: 'FORBIDDEN',
        message: 'Access denied: Only Admin and Purchase roles can access Rejected Requests.',
      });
    }

    const targetUri = getActiveUri();
    if (!targetUri || targetUri === 'INSERT_YOUR_MONGODB_LINK_HERE') {
      return jsonResult(200, { success: true, count: 0, resubmittedCount: 0 });
    }

    try {
      await connectDB(targetUri);
      const qStart = Date.now();
      const [count, resubmittedCount] = await Promise.all([
        RejectedOrder.countDocuments({ status: 'rejected' }),
        RejectedOrder.countDocuments({ status: 'resubmitted' }),
      ]);
      return jsonResult(200, {
        success: true,
        count,
        resubmittedCount,
        queryTimeMs: Date.now() - qStart,
      });
    } catch (err) {
      return jsonResult(500, {
        success: false,
        error: err.message,
        message: `Failed to fetch rejected requests count: ${err.message}`,
      });
    }
  }

  if (url === '/api/db/rejected-orders' && method === 'GET') {
    const sessionUser = getAuthenticatedUser(headers);
    if (!sessionUser) {
      return jsonResult(401, {
        success: false,
        error: 'UNAUTHORIZED',
        message: 'Authentication required to view rejected orders.',
      });
    }
    if (!canAccessRejectedRole(sessionUser.role)) {
      return jsonResult(403, {
        success: false,
        error: 'FORBIDDEN',
        message: 'Access denied: Only Admin and Purchase roles can access the Rejected Orders Queue.',
      });
    }

    const targetUri = getActiveUri();
    if (!targetUri || targetUri === 'INSERT_YOUR_MONGODB_LINK_HERE') {
      return jsonResult(200, { success: true, count: 0, rejectedOrders: [] });
    }

    try {
      await connectDB(targetUri);
      const qs = rawUrl.includes('?') ? rawUrl.split('?')[1] : '';
      const params = new URLSearchParams(qs);
      const page = Math.max(1, parseInt(params.get('page') || '1', 10) || 1);
      const limit = Math.min(200, Math.max(1, parseInt(params.get('limit') || '50', 10) || 50));
      const statusFilter = params.get('status');
      const query = statusFilter && ['rejected', 'resubmitted'].includes(statusFilter)
        ? { status: statusFilter }
        : { status: { $in: ['rejected', 'resubmitted'] } };

      const qStart = Date.now();
      const [rejectedOrders, totalCount, activeRejectedCount, resubmittedCount] = await Promise.all([
        RejectedOrder.find(query)
          .select('-revisionHistory -__v')
          .sort({ rejectedAt: -1 })
          .skip((page - 1) * limit)
          .limit(limit)
          .lean(),
        RejectedOrder.countDocuments(query),
        RejectedOrder.countDocuments({ status: 'rejected' }),
        RejectedOrder.countDocuments({ status: 'resubmitted' }),
      ]);
      const queryTimeMs = Date.now() - qStart;

      return jsonResult(200, {
        success: true,
        count: activeRejectedCount,
        totalCount,
        activeRejectedCount,
        resubmittedCount,
        page,
        limit,
        totalPages: Math.max(1, Math.ceil(totalCount / limit)),
        queryTimeMs,
        rejectedOrders,
      });
    } catch (err) {
      return jsonResult(500, {
        success: false,
        error: err.message,
        message: `Failed to fetch rejected requests: ${err.message}`,
        rejectedOrders: [],
      });
    }
  }

  if (url === '/api/db/rejected-orders/detail' && method === 'POST') {
    const sessionUser = getAuthenticatedUser(headers);
    if (!sessionUser) {
      return jsonResult(401, { success: false, error: 'UNAUTHORIZED', message: 'Authentication required.' });
    }
    if (!canAccessRejectedRole(sessionUser.role)) {
      return jsonResult(403, { success: false, error: 'FORBIDDEN', message: 'Access denied.' });
    }

    const { rejectedId, referenceId } = body;
    if (!rejectedId && !referenceId) {
      return jsonResult(400, { success: false, error: 'MISSING_ID', message: 'rejectedId or referenceId is required.' });
    }

    try {
      await connectDB(getActiveUri());
      const doc = await RejectedOrder.findOne({
        $or: [
          ...(rejectedId ? [{ rejectedId }] : []),
          ...(referenceId ? [{ referenceId }] : []),
        ],
      }).lean();

      if (!doc) {
        return jsonResult(404, { success: false, error: 'NOT_FOUND', message: 'Rejected request not found.' });
      }
      return jsonResult(200, { success: true, rejectedOrder: doc });
    } catch (err) {
      return jsonResult(500, { success: false, error: err.message, message: err.message });
    }
  }

  if (url === '/api/db/rejected-orders/update' && method === 'POST') {
    const sessionUser = getAuthenticatedUser(headers);
    if (!sessionUser) {
      return jsonResult(401, { success: false, error: 'UNAUTHORIZED', message: 'Authentication required.' });
    }
    if (!canAccessRejectedRole(sessionUser.role)) {
      return jsonResult(403, {
        success: false,
        error: 'FORBIDDEN',
        message: 'Authorization denied: Only Admin and Purchase roles can edit rejected orders.',
      });
    }

    const { rejectedId, updatedOrderData } = body;
    if (!rejectedId || !updatedOrderData) {
      return jsonResult(400, {
        success: false,
        error: 'MISSING_FIELDS',
        message: 'rejectedId and updatedOrderData are required.',
      });
    }

    try {
      await connectDB(getActiveUri());
      const rejectedDoc = await RejectedOrder.findOne({ rejectedId, status: 'rejected' });
      if (!rejectedDoc) {
        return jsonResult(404, {
          success: false,
          error: 'NOT_FOUND_OR_RESUBMITTED',
          message: 'Rejected order not found or has already been resubmitted.',
        });
      }

      if (rejectedDoc.isProcessing) {
        return jsonResult(409, {
          success: false,
          error: 'IN_PROGRESS',
          message: 'This rejected order is currently being processed.',
        });
      }

      const revisedAt = new Date();
      const revisedBy = {
        id: sessionUser.id,
        name: sessionUser.name,
        email: sessionUser.email,
        role: sessionUser.role,
      };

      // Preserve original identifiers
      const mergedData = {
        ...rejectedDoc.orderData,
        ...updatedOrderData,
        ...(rejectedDoc.requestType === 'ORDER' ? { orderId: rejectedDoc.referenceId, id: rejectedDoc.referenceId } : {}),
        ...(rejectedDoc.requestType === 'PURCHASE_ORDER' ? { poNumber: rejectedDoc.referenceId, id: rejectedDoc.referenceId } : {}),
      };
      delete mergedData._id;

      // Update original Order / PurchaseOrder record without creating a duplicate
      if (rejectedDoc.requestType === 'ORDER') {
        const normalized = normalizeDocData('Order', mergedData);
        delete normalized._id;
        await Order.updateOne(
          { $or: [{ orderId: rejectedDoc.referenceId }, { id: rejectedDoc.referenceId }] },
          { $set: { ...normalized, status: 'Cancelled', approvalStatus: 'Rejected' } }
        );
      } else if (rejectedDoc.requestType === 'PURCHASE_ORDER') {
        const normalized = normalizeDocData('PurchaseOrder', mergedData);
        delete normalized._id;
        await PurchaseOrder.updateOne(
          { $or: [{ poNumber: rejectedDoc.referenceId }, { id: rejectedDoc.referenceId }] },
          { $set: { ...normalized, status: 'Cancelled', approvalStatus: 'Rejected' } }
        );
      }

      rejectedDoc.orderData = mergedData;
      rejectedDoc.revisedBy = revisedBy;
      rejectedDoc.revisedAt = revisedAt;
      await rejectedDoc.save();

      return jsonResult(200, {
        success: true,
        message: `Draft changes saved for ${rejectedDoc.referenceId}.`,
        rejectedOrder: rejectedDoc.toObject(),
      });
    } catch (err) {
      return jsonResult(500, {
        success: false,
        error: err.message,
        message: `Failed to update rejected order: ${err.message}`,
      });
    }
  }

  if (url === '/api/db/rejected-orders/resubmit' && method === 'POST') {
    const sessionUser = getAuthenticatedUser(headers);
    if (!sessionUser) {
      return jsonResult(401, { success: false, error: 'UNAUTHORIZED', message: 'Authentication required.' });
    }
    if (!canAccessRejectedRole(sessionUser.role)) {
      return jsonResult(403, {
        success: false,
        error: 'FORBIDDEN',
        message: 'Authorization denied: Only Admin and Purchase roles can resubmit rejected orders.',
      });
    }

    const { rejectedId, updatedOrderData, title, description, notes = '' } = body;
    if (!rejectedId) {
      return jsonResult(400, { success: false, error: 'MISSING_REJECTED_ID', message: 'rejectedId is required.' });
    }

    try {
      await connectDB(getActiveUri());

      // Atomic lock on rejectedDoc to prevent double resubmission
      const rejectedDoc = await RejectedOrder.findOneAndUpdate(
        { rejectedId, status: 'rejected', isProcessing: { $ne: true } },
        { $set: { isProcessing: true } },
        { returnDocument: 'after' }
      );

      if (!rejectedDoc) {
        return jsonResult(400, {
          success: false,
          error: 'NOT_FOUND_OR_ALREADY_RESUBMITTED',
          message: 'Rejected order not found or has already been resubmitted.',
        });
      }

      try {
        const resubmittedAt = new Date();
        const revisedBy = {
          id: sessionUser.id,
          name: sessionUser.name,
          email: sessionUser.email,
          role: sessionUser.role,
        };

        const previousOrderData = rejectedDoc.orderData || {};
        const mergedData = {
          ...previousOrderData,
          ...(updatedOrderData || {}),
          ...(rejectedDoc.requestType === 'ORDER'
            ? { orderId: rejectedDoc.referenceId, id: rejectedDoc.referenceId }
            : {}),
          ...(rejectedDoc.requestType === 'PURCHASE_ORDER'
            ? { poNumber: rejectedDoc.referenceId, id: rejectedDoc.referenceId }
            : {}),
          status: 'Pending Approval',
          approvalStatus: 'Pending Approval',
        };
        // Editing a rejected transaction changes its business fields, not its identity
        // or original submission metadata. Keep these values from the stored record.
        for (const key of ['createdBy', 'createdAt', 'submittedAt', 'submittedBy', 'requestedBy', 'requestedAt']) {
          if (previousOrderData[key] !== undefined) mergedData[key] = previousOrderData[key];
        }
        delete mergedData._id;

        // Update revision history entry for this revision
        const history = Array.isArray(rejectedDoc.revisionHistory)
          ? [...rejectedDoc.revisionHistory]
          : [];
        if (history.length > 0) {
          const lastIdx = history.length - 1;
          history[lastIdx] = {
            ...history[lastIdx],
            revisedBy,
            revisedAt: resubmittedAt,
            resubmittedAt,
            updatedData: mergedData,
          };
        }

        // 1. Update original Order / PurchaseOrder in its collection (preserving _id and order number!)
        if (rejectedDoc.requestType === 'ORDER') {
          const normalized = normalizeDocData('Order', mergedData);
          delete normalized._id;
          await Order.updateOne(
            { $or: [{ orderId: rejectedDoc.referenceId }, { id: rejectedDoc.referenceId }] },
            {
              $set: {
                ...normalized,
                status: 'Pending Approval',
                approvalStatus: 'Pending Approval',
                revisionNumber: rejectedDoc.revisionNumber || 1,
                revisionHistory: history,
              },
            }
          );
        } else if (rejectedDoc.requestType === 'PURCHASE_ORDER') {
          const normalized = normalizeDocData('PurchaseOrder', mergedData);
          delete normalized._id;
          await PurchaseOrder.updateOne(
            { $or: [{ poNumber: rejectedDoc.referenceId }, { id: rejectedDoc.referenceId }] },
            {
              $set: {
                ...normalized,
                status: 'Pending Approval',
                approvalStatus: 'Pending Approval',
                revisionNumber: rejectedDoc.revisionNumber || 1,
                revisionHistory: history,
              },
            }
          );
        } else if (rejectedDoc.requestType === 'PRODUCTION_PLAN') {
          delete mergedData._id;
          await ProductionLog.updateOne(
            { id: rejectedDoc.referenceId },
            {
              $set: {
                ...mergedData,
                status: 'Pending Approval',
                approvalStatus: 'Pending Approval',
              },
            }
          );
        }

        // 2. Prevent duplicate pending approval request for same reference
        const existingPending = await ApprovalQueue.findOne({
          referenceId: rejectedDoc.referenceId,
          requestType: rejectedDoc.requestType,
          status: PENDING_STATUS_QUERY,
        });

        let approvalRequest;
        if (existingPending) {
          existingPending.requestData = mergedData;
          existingPending.isResubmission = true;
          existingPending.revisionNumber = rejectedDoc.revisionNumber || 1;
          existingPending.previousRejectionRemarks = rejectedDoc.rejectionRemarks;
          existingPending.previousOrderData = previousOrderData;
          existingPending.revisionHistory = history;
          existingPending.requestedBy = revisedBy;
          existingPending.requestedAt = resubmittedAt;
          existingPending.status = 'PENDING_ADMIN_APPROVAL';
          if (title) existingPending.title = title;
          if (description) existingPending.description = description;
          if (notes) existingPending.notes = notes;
          await existingPending.save();
          approvalRequest = existingPending;
        } else {
          const typePrefix =
            rejectedDoc.requestType === 'ORDER'
              ? 'APPR-ORD'
              : rejectedDoc.requestType === 'PURCHASE_ORDER'
              ? 'APPR-PO'
              : rejectedDoc.requestType === 'INVENTORY_INWARD'
              ? 'APPR-INW'
              : rejectedDoc.requestType === 'INVENTORY_EDIT'
              ? 'APPR-INV-EDIT'
              : rejectedDoc.requestType === 'INVENTORY_DELETE'
              ? 'APPR-INV-DEL'
              : 'APPR';

          const newReqId = `${typePrefix}-${Date.now()}-${Math.floor(100 + Math.random() * 900)}`;
          const preservedReqId = rejectedDoc.originalRequestId || newReqId;

          approvalRequest = await ApprovalQueue.create({
            requestId: preservedReqId,
            requestType: rejectedDoc.requestType,
            module: rejectedDoc.module,
            referenceId: rejectedDoc.referenceId,
            referenceModel:
              rejectedDoc.requestType === 'ORDER'
                ? 'Order'
                : rejectedDoc.requestType === 'PURCHASE_ORDER'
                ? 'PurchaseOrder'
                : 'Product',
            title: title || rejectedDoc.title,
            description: description || rejectedDoc.description,
            requestData: mergedData,
            requestedBy: revisedBy,
            requestedAt: resubmittedAt,
            status: 'PENDING_ADMIN_APPROVAL',
            notes: notes || '',
            isResubmission: true,
            revisionNumber: rejectedDoc.revisionNumber || 1,
            previousRejectionRemarks: rejectedDoc.rejectionRemarks,
            previousOrderData,
            revisionHistory: history,
          });
        }

        // 3. Mark as resubmitted in rejectedOrders collection while retaining full audit history
        await RejectedOrder.updateOne(
          { rejectedId },
          {
            $set: {
              status: 'resubmitted',
              revisedAt: resubmittedAt,
              revisedBy,
              orderData: mergedData,
              revisionNumber: (rejectedDoc.revisionNumber || 1) + 1,
              revisionHistory: history,
              isProcessing: false,
            },
          }
        );

        logger.info('rejected_orders', 'resubmit_succeeded', `Resubmitted ${rejectedDoc.referenceId} (Revision #${rejectedDoc.revisionNumber || 1})`, {
          requestId: correlationId,
          httpMethod: method,
          endpoint: url,
          statusCode: 200,
          userRole: sessionUser.role,
          userId: sessionUser.id,
          metadata: {
            rejectedId,
            referenceId: rejectedDoc.referenceId,
            requestType: rejectedDoc.requestType,
            revisionNumber: rejectedDoc.revisionNumber || 1,
          },
        });

        return jsonResult(200, {
          success: true,
          message: `${rejectedDoc.referenceId} (Revision #${rejectedDoc.revisionNumber || 1}) resubmitted for Admin approval!`,
          approvalRequest: approvalRequest.toObject(),
        });
      } catch (innerErr) {
        // Unlock so user can retry safely
        await RejectedOrder.updateOne({ rejectedId }, { $set: { isProcessing: false } }).catch(() => {});
        throw innerErr;
      }
    } catch (err) {
      logger.error('rejected_orders', 'resubmit_failed', `Failed to resubmit rejected order ${rejectedId}: ${err.message}`, {
        requestId: correlationId,
        httpMethod: method,
        endpoint: url,
        statusCode: 500,
        userRole: sessionUser.role,
        userId: sessionUser.id,
        error: err,
        metadata: { rejectedId },
      });
      return jsonResult(500, {
        success: false,
        error: err.message,
        message: `Failed to resubmit rejected order: ${err.message}`,
      });
    }
  }

  if (url === '/api/db/approval-queue/migrate-local' && method === 'POST') {
    const sessionUser = getAuthenticatedUser(headers);
    if (!sessionUser) {
      return jsonResult(401, {
        success: false,
        error: 'UNAUTHORIZED',
        message: 'Authentication required for migration.',
      });
    }

    const { localInwards = [] } = body;
    const targetUri = getActiveUri();
    if (!targetUri || targetUri === 'INSERT_YOUR_MONGODB_LINK_HERE') {
      return jsonResult(200, {
        success: true,
        migratedCount: 0,
        message: 'MongoDB URI not configured.',
      });
    }

    try {
      await connectDB(targetUri);
      let migratedCount = 0;

      for (const inw of localInwards) {
        const reqId = inw.id || `INW-REQ-${Date.now()}-${Math.floor(100 + Math.random() * 900)}`;
        const existing = await ApprovalQueue.findOne({
          $or: [{ requestId: reqId }, { referenceId: inw.coilNo || inw.poNumber }],
        });

        if (!existing) {
          await ApprovalQueue.create({
            requestId: reqId,
            requestType: 'INVENTORY_INWARD',
            module: 'Inventory',
            referenceId: inw.coilNo || inw.poNumber || reqId,
            referenceModel: 'Product',
            title: inw.itemLabel || `Inward Stock (${inw.summaryWeightMT || 0} MT)`,
            description: inw.mode === 'PO_LINKED' ? `PO Inward (${inw.poNumber})` : 'Direct Inward Entry',
            requestData: inw,
            requestedBy: inw.submittedBy || {
              id: sessionUser.id,
              name: sessionUser.name,
              role: sessionUser.role,
            },
            requestedAt: inw.submittedAt ? new Date(inw.submittedAt) : new Date(),
            status: 'PENDING_ADMIN_APPROVAL',
          });
          migratedCount++;
        }
      }

      return jsonResult(200, {
        success: true,
        migratedCount,
        message: `Successfully migrated ${migratedCount} local approval requests to MongoDB!`,
      });
    } catch (err) {
      return jsonResult(500, {
        success: false,
        message: `Migration failed: ${err.message}`,
      });
    }
  }

  // --- Processed Coils Reports Endpoint ---
  if (url === '/api/db/reports/processed-coils' && method === 'GET') {
    const sessionUser = getAuthenticatedUser(headers);
    if (!sessionUser) {
      return jsonResult(401, {
        success: false,
        error: 'UNAUTHORIZED',
        message: 'Authentication required to view reports.',
      });
    }
    if (sessionUser.role !== 'Admin') {
      return jsonResult(403, {
        success: false,
        error: 'FORBIDDEN',
        message: 'Only Administrators can access Processed Coils reports.',
      });
    }

    const targetUri = getActiveUri();
    if (!targetUri || targetUri === 'INSERT_YOUR_MONGODB_LINK_HERE') {
      return jsonResult(503, {
        success: false,
        error: 'DB_NOT_CONFIGURED',
        message: 'Database not configured.',
      });
    }

    try {
      await connectDB(targetUri);
      const searchParams = new URL(rawUrl || url, 'http://localhost').searchParams;
      const date = searchParams.get('date') || '';
      const startDate = searchParams.get('startDate') || '';
      const endDate = searchParams.get('endDate') || '';
      const processingType = searchParams.get('processingType') || 'All';
      const search = searchParams.get('search') || '';

      const [products, productionLogs] = await Promise.all([
        Product.find({}).select('-__v').lean(),
        ProductionLog.find({}).select('-__v').sort({ createdAt: -1 }).lean(),
      ]);

      const processedCoils = buildProcessedCoilsReport(products, productionLogs, {
        date,
        startDate,
        endDate,
        processingType,
        search,
      });

      const totalRawMT = processedCoils.reduce((s, c) => s + (parseFloat(c.initialWeightMT) || 0), 0);
      const totalOutputMT = processedCoils.reduce((s, c) => s + (parseFloat(c.producedWeightMT) || 0), 0);
      const totalScrapMT = processedCoils.reduce((s, c) => s + (parseFloat(c.scrapMT) || 0), 0);
      const overallYieldPercent = totalRawMT > 0 ? ((totalOutputMT / totalRawMT) * 100).toFixed(1) : '0.0';

      return jsonResult(200, {
        success: true,
        processedCoils,
        summary: {
          totalCount: processedCoils.length,
          totalRawMT: parseFloat(totalRawMT.toFixed(3)),
          totalOutputMT: parseFloat(totalOutputMT.toFixed(3)),
          totalScrapMT: parseFloat(totalScrapMT.toFixed(3)),
          overallYieldPercent,
        },
      });
    } catch (err) {
      return jsonResult(500, {
        success: false,
        error: err.message,
        message: `Failed to load processed coils report: ${err.message}`,
      });
    }
  }

  // --- Authoritative Audit Trail Endpoint ---
  if (url.startsWith('/api/db/audit-logs') && method === 'GET') {
    const sessionUser = getAuthenticatedUser(headers);
    if (!sessionUser) {
      return jsonResult(401, {
        success: false,
        error: 'UNAUTHORIZED',
        message: 'Authentication required to view audit logs.',
      });
    }

    const targetUri = getActiveUri();
    if (!targetUri || targetUri === 'INSERT_YOUR_MONGODB_LINK_HERE') {
      return jsonResult(503, {
        success: false,
        error: 'DB_NOT_CONFIGURED',
        message: 'Database not configured.',
      });
    }

    try {
      await connectDB(targetUri);
      const searchParams = new URL(rawUrl || url, 'http://localhost').searchParams;
      const reqEntityType = (searchParams.get('entityType') || '').trim();
      const reqEntityId = (searchParams.get('entityId') || '').trim();
      const reqAction = (searchParams.get('action') || '').trim();
      const reqSearch = (searchParams.get('search') || searchParams.get('coilNo') || '').trim().toLowerCase();
      const reqDate = (searchParams.get('date') || '').trim();
      const reqStartDate = (searchParams.get('startDate') || '').trim();
      const reqEndDate = (searchParams.get('endDate') || '').trim();

      const queryObj = {};
      let allowedEntities = null;
      if (sessionUser.role === 'Purchase' || sessionUser.role === 'Manager') {
        allowedEntities = ['Product', 'PurchaseOrder', 'ProductionLog', 'ApprovalQueue', 'RejectedOrder', 'InwardLog'];
      } else if (sessionUser.role === 'Sales') {
        allowedEntities = ['Order', 'Customer', 'ApprovalQueue', 'RejectedOrder'];
      }

      if (reqEntityType && reqEntityType !== 'ALL') {
        if (allowedEntities && !allowedEntities.includes(reqEntityType)) {
          return jsonResult(200, { success: true, auditLogs: [] });
        }
        queryObj.entityType = reqEntityType;
      } else if (allowedEntities) {
        queryObj.entityType = { $in: allowedEntities };
      }

      if (reqEntityId) {
        queryObj.entityId = reqEntityId;
      }
      if (reqAction) {
        queryObj.action = reqAction;
      }

      const startStr = reqDate && reqDate !== 'all' ? toIstDateStr(reqDate) : reqStartDate ? toIstDateStr(reqStartDate) : '';
      const endStr = reqDate && reqDate !== 'all' ? toIstDateStr(reqDate) : reqEndDate ? toIstDateStr(reqEndDate) : '';
      const isoDateRe = /^\d{4}-\d{2}-\d{2}$/;
      if (isoDateRe.test(startStr) || isoDateRe.test(endStr)) {
        queryObj.timestamp = {};
        if (isoDateRe.test(startStr)) {
          queryObj.timestamp.$gte = new Date(`${startStr}T00:00:00.000+05:30`);
        }
        if (isoDateRe.test(endStr)) {
          queryObj.timestamp.$lte = new Date(`${endStr}T23:59:59.999+05:30`);
        }
      }

      let logs = await AuditLog.find(queryObj)
        .sort({ timestamp: -1 })
        .limit(reqSearch ? 500 : 300)
        .lean();

      if (reqSearch) {
        logs = logs.filter((log) => {
          const hay = [
            log.entityId,
            log.entityType,
            log.action,
            log.remarks,
            log.relatedIds ? JSON.stringify(log.relatedIds) : '',
            log.afterValues?.coilNo,
            log.afterValues?.job?.coilNo,
            log.afterValues?.sourceCoil?.coilNo,
          ]
            .filter(Boolean)
            .join(' ')
            .toLowerCase();
          return hay.includes(reqSearch);
        }).slice(0, 300);
      }

      return jsonResult(200, {
        success: true,
        auditLogs: logs,
      });
    } catch (err) {
      return jsonResult(500, {
        success: false,
        error: err.message,
        message: `Failed to load audit logs: ${err.message}`,
      });
    }
  }

  // --- Production Workflow Endpoints (Planning, Priority Queue, Execution Sequence, Inventory) ---

  if (url === '/api/db/production-jobs/create' && method === 'POST') {
    const sessionUser = getAuthenticatedUser(headers);
    if (!sessionUser) {
      return jsonResult(401, { success: false, error: 'UNAUTHORIZED', message: 'Authentication required.' });
    }
    if (!['Admin', 'Purchase', 'Manager'].includes(sessionUser.role)) {
      return jsonResult(403, { success: false, error: 'FORBIDDEN', message: 'Only Admin or Purchase users can create production plans.' });
    }

    const jobData = { ...(body.job || body) };
    if (!jobData.id) {
      jobData.id = `JOB-PLN-${new Date().getFullYear()}-${Math.floor(100 + Math.random() * 900)}`;
    }
    if (!jobData.coilNo && !jobData.coilId) {
      return jsonResult(400, {
        success: false,
        error: 'MISSING_SOURCE_COIL',
        message: 'Source coil information is required to create a production task.',
      });
    }
    const reqQty = parseFloat(jobData.usedCoilWeight || jobData.outputWeight || 0);
    if (!Number.isFinite(reqQty) || reqQty <= 0) {
      return jsonResult(400, {
        success: false,
        error: 'MISSING_QUANTITY',
        message: 'Required production/coil quantity must be greater than 0.',
      });
    }

    const targetUri = getActiveUri();
    if (!targetUri || targetUri === 'INSERT_YOUR_MONGODB_LINK_HERE') {
      return jsonResult(503, { success: false, error: 'DB_NOT_CONFIGURED', message: 'Database not configured.' });
    }

    try {
      await connectDB(targetUri);
      const isPurchaseRole = sessionUser.role === 'Purchase' || sessionUser.role === 'Manager';
      const isCutting = (jobData.processingType || '').toLowerCase().includes('slit') ? false : true;
      const jobLine = isCutting ? 'Cutting' : 'Slitting';

      if (isPurchaseRole) {
        // Prevent duplicate pending approval requests for the same job ID
        const existingPending = await ApprovalQueue.findOne({
          requestType: 'PRODUCTION_PLAN',
          referenceId: jobData.id,
          status: 'PENDING_ADMIN_APPROVAL',
        });
        if (existingPending) {
          return jsonResult(200, {
            success: true,
            pendingApproval: true,
            alreadyPending: true,
            job: jobData,
            approvalRequestId: existingPending.requestId,
            message: `Production plan ${jobData.id} is already pending Admin approval.`,
          });
        }

        jobData.status = 'Pending Approval';
        jobData.approvalStatus = 'Pending Approval';
        jobData.stockDeducted = false;
        jobData.createdBy = { id: sessionUser.id, name: sessionUser.name, role: sessionUser.role };
        jobData.createdAt = new Date().toISOString();

        await ProductionLog.findOneAndUpdate(
          { id: jobData.id },
          { $set: jobData },
          { upsert: true, returnDocument: 'after' }
        );

        const approvalReq = await ApprovalQueue.create({
          requestId: `APPR-PLN-${Date.now()}-${Math.floor(100 + Math.random() * 900)}`,
          requestType: 'PRODUCTION_PLAN',
          module: 'Production Planning',
          referenceId: jobData.id,
          referenceModel: 'ProductionLog',
          title: `Production Plan ${jobData.id} (${jobData.coilNo || 'Master Coil'})`,
          description: `${jobLine} Line Run • ${jobData.usedCoilWeight || jobData.outputWeight || 0} MT${jobData.linkedCustomerName ? ` • ${jobData.linkedCustomerName}` : ''}`,
          requestData: jobData,
          requestedBy: { id: sessionUser.id, name: sessionUser.name, role: sessionUser.role },
          requestedAt: new Date(),
          status: 'PENDING_ADMIN_APPROVAL',
        });

        await recordAuditEvent({
          idempotencyKey: `CREATE_JOB_${jobData.id}`,
          entityType: 'ProductionLog',
          entityId: jobData.id,
          action: 'CREATE_PRODUCTION_PLAN_PENDING',
          sessionUser,
          beforeValues: null,
          afterValues: sanitizeSnapshot(jobData),
          relatedIds: {
            productionJobId: jobData.id,
            sourceCoilId: String(jobData.coilId || ''),
            coilNo: jobData.coilNo || '',
            approvalRequestId: approvalReq.requestId,
          },
          remarks: `Submitted ${jobLine} production plan ${jobData.id} for Coil ${jobData.coilNo || jobData.coilId} (${reqQty} MT) for Admin approval`,
        });

        return jsonResult(200, {
          success: true,
          pendingApproval: true,
          job: jobData,
          approvalRequestId: approvalReq.requestId,
          message: `Production plan ${jobData.id} submitted by Purchase and sent to Admin Approval Queue.`,
        });
      }

      // Admin role: directly approve into Priority Queue
      const maxRankJob = await ProductionLog.findOne({
        processingType: { $regex: new RegExp(`^${jobLine}`, 'i') },
      }).sort({ manualRank: -1 }).lean();
      const nextRank = ((maxRankJob && typeof maxRankJob.manualRank === 'number') ? maxRankJob.manualRank : 0) + 1;

      jobData.manualRank = nextRank;
      jobData.status = 'Planned';
      jobData.approvalStatus = 'Approved';
      jobData.stockDeducted = false;
      jobData.approvedAt = new Date().toISOString();
      jobData.approvedBy = { id: sessionUser.id, name: sessionUser.name, role: sessionUser.role };
      jobData.createdAt = jobData.createdAt || new Date().toISOString();

      const createdJob = await ProductionLog.findOneAndUpdate(
        { id: jobData.id },
        { $set: jobData },
        { upsert: true, returnDocument: 'after' }
      );

      await recordAuditEvent({
        idempotencyKey: `CREATE_JOB_${jobData.id}`,
        entityType: 'ProductionLog',
        entityId: jobData.id,
        action: 'CREATE_PRODUCTION_JOB',
        sessionUser,
        beforeValues: null,
        afterValues: sanitizeSnapshot(createdJob || jobData),
        relatedIds: {
          productionJobId: jobData.id,
          sourceCoilId: String(jobData.coilId || ''),
          coilNo: jobData.coilNo || '',
        },
        remarks: `Created ${jobLine} production task ${jobData.id} for Coil ${jobData.coilNo || jobData.coilId} (${reqQty} MT)`,
      });

      return jsonResult(200, {
        success: true,
        pendingApproval: false,
        job: createdJob || jobData,
        message: `Production task ${jobData.id} queued in ${jobLine} Line Priority Queue at rank #${nextRank}.`,
      });
    } catch (err) {
      return jsonResult(500, { success: false, error: err.message, message: `Failed to create production job: ${err.message}` });
    }
  }

  if (url === '/api/db/production-jobs/rank' && method === 'POST') {
    const sessionUser = getAuthenticatedUser(headers);
    if (!sessionUser) {
      return jsonResult(401, { success: false, error: 'UNAUTHORIZED', message: 'Authentication required.' });
    }
    if (sessionUser.role !== 'Admin') {
      return jsonResult(403, { success: false, error: 'FORBIDDEN', message: 'Only Administrators can reorder the priority queue.' });
    }

    const { line, rankedJobIds, reorderedJobs } = body;
    const targetUri = getActiveUri();
    if (!targetUri || targetUri === 'INSERT_YOUR_MONGODB_LINK_HERE') {
      return jsonResult(503, { success: false, error: 'DB_NOT_CONFIGURED', message: 'Database not configured.' });
    }

    try {
      await connectDB(targetUri);
      if (Array.isArray(rankedJobIds)) {
        for (let i = 0; i < rankedJobIds.length; i++) {
          await ProductionLog.updateOne(
            { id: rankedJobIds[i], status: 'Planned', approvalStatus: 'Approved' },
            { $set: { manualRank: i + 1 } }
          );
        }
      } else if (Array.isArray(reorderedJobs)) {
        for (const r of reorderedJobs) {
          if (r.id) {
            await ProductionLog.updateOne(
              { id: r.id, status: 'Planned', approvalStatus: 'Approved' },
              { $set: { manualRank: Number(r.manualRank) || 0 } }
            );
          }
        }
      }

      return jsonResult(200, {
        success: true,
        message: 'Priority queue rankings persisted successfully.',
      });
    } catch (err) {
      return jsonResult(500, { success: false, error: err.message, message: `Failed to update rankings: ${err.message}` });
    }
  }

  if (url === '/api/db/production-jobs/start' && method === 'POST') {
    const sessionUser = getAuthenticatedUser(headers);
    if (!sessionUser) {
      return jsonResult(401, { success: false, error: 'UNAUTHORIZED', message: 'Authentication required.' });
    }
    if (sessionUser.role !== 'Admin' && sessionUser.role !== 'Worker') {
      return jsonResult(403, { success: false, error: 'FORBIDDEN', message: 'Only authorized production operators or Admins can start processing.' });
    }

    const { jobId } = body;
    if (!jobId) {
      return jsonResult(400, { success: false, error: 'MISSING_JOB_ID', message: 'jobId is required.' });
    }

    const targetUri = getActiveUri();
    if (!targetUri || targetUri === 'INSERT_YOUR_MONGODB_LINK_HERE') {
      return jsonResult(503, { success: false, error: 'DB_NOT_CONFIGURED', message: 'Database not configured.' });
    }

    try {
      await connectDB(targetUri);
      const job = await ProductionLog.findOne({ id: jobId });
      if (!job) {
        return jsonResult(404, { success: false, error: 'JOB_NOT_FOUND', message: `Production job ${jobId} not found.` });
      }

      // Idempotency: if already in progress or completed, return success without double-deduction
      if (job.status === 'In Progress' || job.status === 'Completed' || job.status === 'Stocked') {
        return jsonResult(200, {
          success: true,
          alreadyStarted: true,
          job,
          message: `Job ${jobId} is already in state: ${job.status}.`,
        });
      }

      // Only Admin-approved Planned jobs can start processing
      if (job.approvalStatus !== 'Approved' || job.status !== 'Planned') {
        return jsonResult(400, {
          success: false,
          error: 'INVALID_STATE',
          message: `Job ${jobId} cannot start because its status is ${job.status} (Approval: ${job.approvalStatus || 'Pending'}).`,
        });
      }

      // Validate source coil in Product collection
      const coilQuery = {
        $or: [
          ...(mongoose.Types.ObjectId.isValid(String(job.coilId)) ? [{ _id: job.coilId }] : []),
          ...(job.coilId && job.coilId !== 'CUSTOM' ? [{ sku: job.coilId }] : []),
          { coilNo: job.coilNo },
          { sku: job.coilNo },
        ],
      };
      const sourceCoil = await Product.findOne(coilQuery);
      const currentCoilStock = parseFloat(sourceCoil?.quantity || 0);
      const requiredQty = parseFloat(job.usedCoilWeight || job.outputWeight || 0);

      if (!sourceCoil || currentCoilStock <= 0) {
        return jsonResult(400, {
          success: false,
          error: 'COIL_OUT_OF_STOCK',
          message: `Source coil ${job.coilNo || job.coilId} is not available in inventory stock.`,
        });
      }

      if (requiredQty > currentCoilStock + 0.001) {
        return jsonResult(400, {
          success: false,
          error: 'INSUFFICIENT_STOCK',
          message: `Insufficient stock for coil ${job.coilNo || job.coilId}. Required: ${requiredQty} MT, Available: ${currentCoilStock} MT.`,
        });
      }

      // Atomically claim the job transition to prevent concurrent double-deduction
      const sourceCoilUnitPrice = parseFloat(sourceCoil.unitPrice || 0) || 0;
      const sourceCoilCostPrice = parseFloat(sourceCoil.costPrice || sourceCoilUnitPrice || 0) || sourceCoilUnitPrice;
      const claimedJob = await ProductionLog.findOneAndUpdate(
        {
          id: jobId,
          status: 'Planned',
          approvalStatus: 'Approved',
          stockDeducted: { $ne: true },
        },
        {
          $set: {
            status: 'In Progress',
            stockDeducted: true,
            startedAt: new Date(),
            startedBy: { id: sessionUser.id, name: sessionUser.name, role: sessionUser.role },
            sourceCoilId: String(sourceCoil._id),
            sourceCategory: sourceCoil.category || 'Coils',
            sourceCoilRate: sourceCoilUnitPrice,
            sourceCostPrice: sourceCoilCostPrice,
          },
        },
        { returnDocument: 'after' }
      );

      if (!claimedJob) {
        const latestJob = await ProductionLog.findOne({ id: jobId });
        return jsonResult(200, {
          success: true,
          alreadyStarted: true,
          job: latestJob || job,
          message: `Job ${jobId} was already started.`,
        });
      }

      // Deduct source coil quantity ONCE and link traceability
      const sourceCoilBefore = sanitizeSnapshot(sourceCoil);
      if (requiredQty > 0) {
        const remainingQty = Math.max(0, parseFloat((currentCoilStock - requiredQty).toFixed(3)));
        sourceCoil.quantity = remainingQty;
        if (remainingQty <= 0.0001) {
          sourceCoil.isProcessed = true;
        }
        sourceCoil.set('issuedToJobId', claimedJob.id);
        sourceCoil.set('lastProductionJobId', claimedJob.id);
        const existingJobIds = Array.isArray(sourceCoil.get('productionJobIds')) ? sourceCoil.get('productionJobIds') : [];
        if (!existingJobIds.includes(claimedJob.id)) {
          sourceCoil.set('productionJobIds', [...existingJobIds, claimedJob.id]);
        }
        await sourceCoil.save();

        // If the consumed source item is a Slit Coil (e.g. CTL processing of a Slit Coil),
        // record a single idempotent outward movement in SheetsLedger so Slit Coils Ledger stays accurate.
        if (String(sourceCoil.category || '').toLowerCase().includes('slit')) {
          await SheetsLedger.findOneAndUpdate(
            { transactionRef: `CTL_OUTWARD::${claimedJob.id}` },
            {
              $setOnInsert: {
                date: new Date(),
                type: 'OUTWARD',
                coilNo: sourceCoil.coilNo || job.coilNo || '',
                jobId: claimedJob.id,
                transactionRef: `CTL_OUTWARD::${claimedJob.id}`,
                materialType: sourceCoil.materialType || job.materialType || 'Slit Coil',
                grade: sourceCoil.grade || job.grade || 'IS 2062 E250BR',
                thickness: parseFloat(sourceCoil.thickness) || parseFloat(job.thickness) || 0,
                width: parseFloat(sourceCoil.width) || parseFloat(job.width) || 0,
                length: 0,
                pieces: 0,
                weightMT: requiredQty,
                unitPrice: sourceCoilUnitPrice,
                totalValue: Math.round(requiredQty * sourceCoilUnitPrice),
                location: sourceCoil.location || 'D-34/1',
                notes: `CTL Processing Consumed Slit Coil Job ${claimedJob.id} (${sourceCoil.coilNo || ''})`,
                updatedBy: sessionUser.name || 'Admin',
              },
            },
            { upsert: true }
          ).catch((e) => {
            console.warn('[SheetsLedger Warning] Failed to record Slit Coil CTL outward entry:', e.message);
          });
        }
      }

      await recordAuditEvent({
        idempotencyKey: `START_${claimedJob.id}`,
        entityType: 'ProductionLog',
        entityId: claimedJob.id,
        action: 'START_PROCESSING',
        sessionUser,
        beforeValues: { job: sanitizeSnapshot(job), sourceCoil: sourceCoilBefore },
        afterValues: { job: sanitizeSnapshot(claimedJob), sourceCoil: sanitizeSnapshot(sourceCoil) },
        relatedIds: {
          productionJobId: claimedJob.id,
          sourceCoilId: String(sourceCoil._id),
          coilNo: sourceCoil.coilNo || claimedJob.coilNo || '',
          sourceCoilSku: sourceCoil.sku || '',
          usedCoilWeight: requiredQty,
          remainingCoilWeight: sourceCoil.quantity,
          isFullyProcessed: Boolean(sourceCoil.isProcessed),
        },
        remarks: `Started ${claimedJob.processingType || 'Cutting'} for Coil ${sourceCoil.coilNo || claimedJob.coilNo || sourceCoil.sku} (${requiredQty} MT consumed, ${sourceCoil.quantity} MT remaining) — Job ${claimedJob.id}`,
      });

      return jsonResult(200, {
        success: true,
        job: claimedJob,
        sourceCoil: {
          id: sourceCoil._id,
          coilNo: sourceCoil.coilNo,
          remainingQuantity: sourceCoil.quantity,
        },
        message: `Job ${jobId} started! Source coil ${job.coilNo} deducted by ${requiredQty} MT.`,
      });
    } catch (err) {
      return jsonResult(500, { success: false, error: err.message, message: `Failed to start processing: ${err.message}` });
    }
  }

  if (url === '/api/db/production-jobs/complete' && method === 'POST') {
    const sessionUser = getAuthenticatedUser(headers);
    if (!sessionUser) {
      return jsonResult(401, { success: false, error: 'UNAUTHORIZED', message: 'Authentication required.' });
    }
    if (sessionUser.role !== 'Admin' && sessionUser.role !== 'Worker') {
      return jsonResult(403, { success: false, error: 'FORBIDDEN', message: 'Only authorized production operators or Admins can complete processing.' });
    }

    const { jobId, producedWeightMT, wastageMT } = body;
    if (!jobId) {
      return jsonResult(400, { success: false, error: 'MISSING_JOB_ID', message: 'jobId is required.' });
    }

    const targetUri = getActiveUri();
    if (!targetUri || targetUri === 'INSERT_YOUR_MONGODB_LINK_HERE') {
      return jsonResult(503, { success: false, error: 'DB_NOT_CONFIGURED', message: 'Database not configured.' });
    }

    try {
      await connectDB(targetUri);
      const job = await ProductionLog.findOne({ id: jobId });
      if (!job) {
        return jsonResult(404, { success: false, error: 'JOB_NOT_FOUND', message: `Production job ${jobId} not found.` });
      }

      // Idempotency: if already completed or stocked, return existing state
      if (job.status === 'Completed' || job.status === 'Stocked') {
        return jsonResult(200, {
          success: true,
          alreadyCompleted: true,
          job,
          message: `Job ${jobId} is already in state: ${job.status}.`,
        });
      }

      if (job.status !== 'In Progress') {
        return jsonResult(400, {
          success: false,
          error: 'INVALID_STATE',
          message: `Job ${jobId} must be In Progress before completing (current status: ${job.status}).`,
        });
      }

      const finalProducedMT = parseFloat(producedWeightMT !== undefined ? producedWeightMT : job.outputWeight) || 0;
      const finalWastageMT = parseFloat(wastageMT !== undefined ? wastageMT : (job.pendingScrapMT || 0)) || 0;

      if (finalProducedMT <= 0) {
        return jsonResult(400, {
          success: false,
          error: 'INVALID_OUTPUT_WEIGHT',
          message: 'Actual produced output weight (MT) must be greater than 0.',
        });
      }

      const completedJob = await ProductionLog.findOneAndUpdate(
        { id: jobId, status: 'In Progress' },
        {
          $set: {
            status: 'Completed',
            completedAt: new Date(),
            completedBy: { id: sessionUser.id, name: sessionUser.name, role: sessionUser.role },
            producedWeightMT: finalProducedMT,
            wastageMT: finalWastageMT,
          },
        },
        { returnDocument: 'after' }
      );

      if (!completedJob) {
        const latestJob = await ProductionLog.findOne({ id: jobId });
        return jsonResult(200, {
          success: true,
          alreadyCompleted: true,
          job: latestJob || job,
          message: `Job ${jobId} was already completed.`,
        });
      }

      await recordAuditEvent({
        idempotencyKey: `COMPLETE_${completedJob.id}`,
        entityType: 'ProductionLog',
        entityId: completedJob.id,
        action: 'COMPLETE_PROCESSING',
        sessionUser,
        beforeValues: sanitizeSnapshot(job),
        afterValues: sanitizeSnapshot(completedJob),
        relatedIds: {
          productionJobId: completedJob.id,
          sourceCoilId: String(completedJob.sourceCoilId || completedJob.coilId || ''),
          coilNo: completedJob.coilNo || '',
          producedWeightMT: finalProducedMT,
          wastageMT: finalWastageMT,
        },
        remarks: `Completed ${completedJob.processingType || 'Cutting'} for Coil ${completedJob.coilNo || completedJob.coilId} — Output: ${finalProducedMT} MT, Scrap: ${finalWastageMT} MT (Job ${completedJob.id})`,
      });

      return jsonResult(200, {
        success: true,
        job: completedJob,
        message: `Job ${jobId} marked Completed! Output: ${finalProducedMT} MT, Wastage: ${finalWastageMT} MT.`,
      });
    } catch (err) {
      return jsonResult(500, { success: false, error: err.message, message: `Failed to complete processing: ${err.message}` });
    }
  }

  if (url === '/api/db/production-jobs/add-to-stock' && method === 'POST') {
    const sessionUser = getAuthenticatedUser(headers);
    if (!sessionUser) {
      return jsonResult(401, { success: false, error: 'UNAUTHORIZED', message: 'Authentication required.' });
    }
    if (sessionUser.role !== 'Admin' && sessionUser.role !== 'Worker') {
      return jsonResult(403, { success: false, error: 'FORBIDDEN', message: 'Only authorized production operators or Admins can post finished stock to Inventory.' });
    }

    const { jobId, finishedGoods = [], location = 'D-34/1', scrapLocation = 'Plant Scrap Yard' } = body;
    if (!jobId) {
      return jsonResult(400, { success: false, error: 'MISSING_JOB_ID', message: 'jobId is required.' });
    }

    const targetUri = getActiveUri();
    if (!targetUri || targetUri === 'INSERT_YOUR_MONGODB_LINK_HERE') {
      return jsonResult(503, { success: false, error: 'DB_NOT_CONFIGURED', message: 'Database not configured.' });
    }

    try {
      await connectDB(targetUri);
      const job = await ProductionLog.findOne({ id: jobId });
      if (!job) {
        return jsonResult(404, { success: false, error: 'JOB_NOT_FOUND', message: `Production job ${jobId} not found.` });
      }

      // Idempotency: if stock is already added, return existing products without creating duplicates
      if (job.stockAdded === true || job.status === 'Stocked') {
        const existingProducts = await Product.find({ jobId }).lean();
        return jsonResult(200, {
          success: true,
          alreadyStocked: true,
          job,
          createdProducts: existingProducts,
          message: `Output stock for job ${jobId} has already been added to Inventory.`,
        });
      }

      if (job.status !== 'Completed') {
        return jsonResult(400, {
          success: false,
          error: 'INVALID_STATE',
          message: `Job ${jobId} must be Completed before adding to stock (current status: ${job.status}).`,
        });
      }

      // Atomically claim stock posting so concurrent retries cannot create duplicate items;
      // transition status to 'Stocked' only after finishedGoods & SheetsLedger are committed.
      const claimedStockJob = await ProductionLog.findOneAndUpdate(
        { id: jobId, status: 'Completed', stockAdded: { $ne: true } },
        {
          $set: {
            stockAdded: true,
            stockedAt: new Date(),
            stockedBy: { id: sessionUser.id, name: sessionUser.name, role: sessionUser.role },
          },
        },
        { returnDocument: 'after' }
      );

      if (!claimedStockJob) {
        const [latestJob, existingProducts] = await Promise.all([
          ProductionLog.findOne({ id: jobId }).lean(),
          Product.find({ jobId }).lean(),
        ]);
        return jsonResult(200, {
          success: true,
          alreadyStocked: true,
          job: latestJob || job,
          createdProducts: existingProducts,
          message: `Output stock for job ${jobId} has already been added to Inventory.`,
        });
      }

      const timestamp = Date.now();
      const isCutting = (job.processingType || '').toLowerCase().includes('slit') ? false : true;
      const createdProducts = [];

      // Retrieve original source coil persisted rate (INR per MT)
      const sourceCoilQuery = {
        $or: [
          ...(mongoose.Types.ObjectId.isValid(String(job.sourceCoilId || job.coilId))
            ? [{ _id: job.sourceCoilId || job.coilId }]
            : []),
          ...(job.coilNo ? [{ coilNo: job.coilNo }, { sku: job.coilNo }] : []),
        ],
      };
      const sourceCoilDoc = sourceCoilQuery.$or.length > 0 ? await Product.findOne(sourceCoilQuery).lean() : null;
      const resolvedUnitPrice = parseFloat(sourceCoilDoc?.unitPrice ?? job.sourceCoilRate ?? 0) || 0;
      const resolvedCostPrice = parseFloat(sourceCoilDoc?.costPrice ?? job.sourceCostPrice ?? resolvedUnitPrice) || resolvedUnitPrice;

      // Determine items to insert into Product inventory
      let itemsToStock = Array.isArray(finishedGoods) && finishedGoods.length > 0 ? finishedGoods : [];
      if (itemsToStock.length === 0) {
        if (isCutting && Array.isArray(job.cutSizes) && job.cutSizes.length > 0) {
          itemsToStock = job.cutSizes.map((cs, idx) => ({
            sku: `SHT-CUT-${timestamp}-${idx + 1}`,
            name: `${job.grade} Cut Steel Sheets (${job.thickness} × ${cs.cutLength || cs.length}mm)`,
            category: 'Sheets',
            coilNo: `SH-${job.grade.replace(/\s+/g, '')}-${Date.now().toString().slice(-4)}${idx}`,
            size: `${job.thickness} x ${job.width} x ${cs.cutLength || cs.length}mm`,
            thickness: job.thickness,
            width: job.width,
            length: cs.cutLength || cs.length || 2500,
            pieces: cs.numPieces || cs.quantityPcs || 0,
            grade: job.grade,
            materialType: job.materialType || (job.grade === 'IS 3502' ? 'Chequered HR Coil' : 'Hot Rolled (HR)'),
            quantity: parseFloat(cs.weight || cs.totalWeightMT || 0),
            unitPrice: resolvedUnitPrice,
            costPrice: resolvedCostPrice,
            location: location,
            jobId: job.id,
            sourceCoilNo: job.coilNo,
            description: `Factory cut (${cs.numPieces || cs.quantityPcs || 0} pcs @ ${cs.cutLength || cs.length}mm) from Coil ${job.coilNo} — Job ${job.id}`,
          }));
        } else if (!isCutting && Array.isArray(job.slitSizes) && job.slitSizes.length > 0) {
          itemsToStock = job.slitSizes.map((ss, idx) => ({
            sku: `SLIT-STP-${timestamp}-${idx + 1}`,
            name: `${job.grade} Slit Coil Strip (${ss.slitWidth}mm Width)`,
            category: 'Slit Coils',
            coilNo: `SL-${job.grade.replace(/\s+/g, '')}-${Date.now().toString().slice(-4)}${idx}`,
            size: `${job.thickness} x ${ss.slitWidth}mm x Continuous`,
            thickness: job.thickness,
            width: ss.slitWidth || job.width,
            length: 'Continuous',
            grade: job.grade,
            materialType: job.materialType || (job.grade === 'IS 3502' ? 'Chequered HR Coil' : 'Hot Rolled (HR)'),
            quantity: parseFloat(ss.totalWeight || ss.weight || 0),
            unitPrice: resolvedUnitPrice,
            costPrice: resolvedCostPrice,
            location: location,
            jobId: job.id,
            sourceCoilNo: job.coilNo,
            description: `Factory slitting from Coil ${job.coilNo} — Job ${job.id}`,
          }));
        } else {
          itemsToStock = [{
            sku: `PROD-${job.id}-${timestamp}`,
            name: `${job.grade} Processed Stock`,
            category: isCutting ? 'Sheets' : 'Slit Coils',
            coilNo: `PROD-${Date.now().toString().slice(-4)}`,
            size: `${job.thickness} x ${job.width}`,
            thickness: job.thickness,
            width: job.width,
            length: isCutting ? (job.cutLength || '2500') : 'Continuous',
            grade: job.grade,
            materialType: job.materialType || (job.grade === 'IS 3502' ? 'Chequered HR Coil' : 'Hot Rolled (HR)'),
            quantity: parseFloat(job.producedWeightMT || job.outputWeight || 0),
            unitPrice: resolvedUnitPrice,
            costPrice: resolvedCostPrice,
            location: location,
            jobId: job.id,
            sourceCoilNo: job.coilNo,
            description: `Factory production from Coil ${job.coilNo} — Job ${job.id}`,
          }];
        }
      }

      for (let idx = 0; idx < itemsToStock.length; idx++) {
        const item = itemsToStock[idx];
        const outputKey = `${job.id}::${idx}`;
        const itemUnitPrice = (item.unitPrice !== undefined && item.unitPrice !== null && parseFloat(item.unitPrice) > 0)
          ? parseFloat(item.unitPrice)
          : resolvedUnitPrice;
        const itemCostPrice = (item.costPrice !== undefined && item.costPrice !== null && parseFloat(item.costPrice) > 0)
          ? parseFloat(item.costPrice)
          : resolvedCostPrice;
        const existingProd = await Product.findOne({ productionOutputKey: outputKey });
        const prod = existingProd || await Product.findOneAndUpdate(
          { productionOutputKey: outputKey },
          {
            $setOnInsert: {
              name: item.name,
              category: item.category || (isCutting ? 'Sheets' : 'Slit Coils'),
              sku: item.sku || `PROD-${timestamp}-${idx + 1}`,
              coilNo: item.coilNo || `PROD-${String(timestamp).slice(-4)}${idx}`,
              size: item.size || `${job.thickness} x ${job.width}`,
              thickness: item.thickness || job.thickness,
              width: item.width || job.width,
              length: item.length || 'Continuous',
              grade: item.grade || job.grade,
              materialType: item.materialType || job.materialType || (job.grade === 'IS 3502' ? 'Chequered HR Coil' : 'Hot Rolled (HR)'),
              quantity: parseFloat(item.quantity || item.weight || 0),
              minThreshold: 5,
              unitPrice: itemUnitPrice,
              costPrice: itemCostPrice,
              sourceCoilRate: resolvedUnitPrice,
              sourceCostPrice: resolvedCostPrice,
              supplier: item.supplier || sourceCoilDoc?.supplier || `Factory ${job.processingType || 'Production'} Line 1`,
              location: item.location || location,
              status: 'In Stock',
              jobId: job.id,
              sourceCoilNo: job.coilNo,
              sourceCoilId: String(sourceCoilDoc?._id || job.sourceCoilId || job.coilId || ''),
              productionOutputKey: outputKey,
              description: item.description || `Factory produced from Master Coil ${job.coilNo} — Job ${job.id}`,
            },
          },
          { upsert: true, returnDocument: 'after', setDefaultsOnInsert: true }
        );
        createdProducts.push(prod);

        // Record authoritative Factory Ledger entry idempotently ONCE per output item (no duplicate InwardLog)
        const prodQty = parseFloat(prod.quantity) || 0;
        const prodCatLower = String(prod.category || '').toLowerCase();
        if (!existingProd && prodQty > 0 && (prodCatLower.includes('sheet') || prodCatLower.includes('slit'))) {
          const txRef = `PROD::${job.id}::${idx}`;
          await SheetsLedger.findOneAndUpdate(
            { transactionRef: txRef },
            {
              $setOnInsert: {
                date: new Date(),
                type: 'PRODUCTION',
                coilNo: prod.coilNo || job.coilNo || '',
                jobId: job.id,
                transactionRef: txRef,
                materialType: prod.materialType || job.materialType || 'Hot Rolled (HR)',
                grade: prod.grade || job.grade || 'IS 2062 E250BR',
                thickness: parseFloat(prod.thickness) || parseFloat(job.thickness) || 0,
                width: parseFloat(prod.width) || parseFloat(job.width) || 0,
                length: prodCatLower.includes('slit') ? 0 : (parseFloat(prod.length) || 0),
                pieces: parseInt(item.pieces || item.numPieces || 0, 10) || 0,
                weightMT: prodQty,
                unitPrice: itemUnitPrice,
                totalValue: Math.round(prodQty * itemUnitPrice),
                location: prod.location || location || 'D-34/1',
                notes: `Production Output Job ${job.id} (${job.coilNo || ''})`,
                updatedBy: sessionUser.name || 'Admin',
              },
            },
            { upsert: true }
          ).catch((e) => {
            console.warn('[SheetsLedger Warning] Failed to record production ledger entry:', e.message);
          });
        }
      }

      // Add scrap stock item idempotently if wastage was recorded
      const wastage = parseFloat(job.wastageMT || 0);
      if (wastage > 0.0001) {
        const scrapKey = `${job.id}::SCRAP`;
        const scrapProd = await Product.findOneAndUpdate(
          { productionOutputKey: scrapKey },
          {
            $setOnInsert: {
              name: `Tail-end Scrap (${job.coilNo})`,
              category: 'Scrap',
              sku: `SCRAP-${job.coilNo}-${Date.now().toString().slice(-4)}`,
              coilNo: `SCRAP-${job.coilNo}`,
              grade: job.grade,
              materialType: job.materialType || (job.grade === 'IS 3502' ? 'Chequered HR Coil' : 'Hot Rolled (HR)'),
              quantity: wastage,
              unitPrice: 28000,
              costPrice: 25000,
              supplier: 'Plant Scrap Yard',
              location: scrapLocation || 'Plant Scrap Yard',
              status: 'In Stock',
              jobId: job.id,
              sourceCoilNo: job.coilNo,
              productionOutputKey: scrapKey,
              description: `Production wastage / tail-end scrap from Job ${job.id} (${job.coilNo})`,
            },
          },
          { upsert: true, returnDocument: 'after', setDefaultsOnInsert: true }
        );
        createdProducts.push(scrapProd);
      }

      claimedStockJob.status = 'Stocked';
      claimedStockJob.finishedGoods = createdProducts.map(p => ({
        id: p._id,
        sku: p.sku,
        coilNo: p.coilNo,
        name: p.name,
        quantity: p.quantity,
        category: p.category,
      }));
      await claimedStockJob.save();

      await recordAuditEvent({
        idempotencyKey: `STOCK_${claimedStockJob.id}`,
        entityType: 'ProductionLog',
        entityId: claimedStockJob.id,
        action: 'ADD_TO_STOCK',
        sessionUser,
        beforeValues: sanitizeSnapshot(job),
        afterValues: {
          job: sanitizeSnapshot(claimedStockJob),
          createdProducts: createdProducts.map(sanitizeSnapshot),
        },
        relatedIds: {
          productionJobId: claimedStockJob.id,
          sourceCoilId: String(claimedStockJob.sourceCoilId || claimedStockJob.coilId || ''),
          coilNo: claimedStockJob.coilNo || '',
          createdProductIds: createdProducts.map((p) => String(p._id)),
          createdProductSkus: createdProducts.map((p) => p.sku),
          createdCoilNos: createdProducts.map((p) => p.coilNo),
          producedWeightMT: claimedStockJob.producedWeightMT || claimedStockJob.outputWeight || 0,
        },
        remarks: `Stocked ${createdProducts.length} output item(s) from Coil ${claimedStockJob.coilNo || claimedStockJob.coilId} (${claimedStockJob.producedWeightMT || claimedStockJob.outputWeight || 0} MT) into Inventory — Job ${claimedStockJob.id}`,
      });

      return jsonResult(200, {
        success: true,
        job: claimedStockJob,
        createdProducts,
        message: `Successfully added ${createdProducts.length} finished/scrap item(s) to Inventory!`,
      });
    } catch (err) {
      return jsonResult(500, { success: false, error: err.message, message: `Failed to add stock to inventory: ${err.message}` });
    }
  }

  if (url === '/api/db/production-jobs/cancel' && method === 'POST') {
    const sessionUser = getAuthenticatedUser(headers);
    if (!sessionUser) {
      return jsonResult(401, { success: false, error: 'UNAUTHORIZED', message: 'Authentication required.' });
    }

    const { jobId } = body;
    if (!jobId) {
      return jsonResult(400, { success: false, error: 'MISSING_JOB_ID', message: 'jobId is required.' });
    }

    const targetUri = getActiveUri();
    if (!targetUri || targetUri === 'INSERT_YOUR_MONGODB_LINK_HERE') {
      return jsonResult(503, { success: false, error: 'DB_NOT_CONFIGURED', message: 'Database not configured.' });
    }

    try {
      await connectDB(targetUri);
      const job = await ProductionLog.findOne({ id: jobId });
      if (!job) {
        return jsonResult(404, { success: false, error: 'JOB_NOT_FOUND', message: `Job ${jobId} not found.` });
      }
      if (job.status === 'Cancelled') {
        return jsonResult(200, {
          success: true,
          alreadyCancelled: true,
          job,
          message: `Production job ${jobId} is already cancelled.`,
        });
      }
      if (job.stockAdded || job.status === 'Stocked') {
        return jsonResult(400, {
          success: false,
          error: 'ALREADY_STOCKED',
          message: `Job ${jobId} has already been stocked into inventory and cannot be cancelled.`,
        });
      }

      // Restore stock if it was deducted and job was cancelled before being completed/stocked
      if (job.stockDeducted && job.status !== 'Completed' && job.status !== 'Stocked') {
        const requiredQty = parseFloat(job.usedCoilWeight || job.outputWeight || 0);
        if (requiredQty > 0) {
          const sourceCoil = await Product.findOne({
            $or: [
              ...(mongoose.Types.ObjectId.isValid(String(job.coilId)) ? [{ _id: job.coilId }] : []),
              { coilNo: job.coilNo },
              { sku: job.coilNo },
            ],
          });
          if (sourceCoil) {
            sourceCoil.quantity = parseFloat(((parseFloat(sourceCoil.quantity) || 0) + requiredQty).toFixed(3));
            if (sourceCoil.quantity > 0.0001) {
              sourceCoil.isProcessed = false;
            }
            await sourceCoil.save();
          }
        }
        job.stockDeducted = false;
      }

      // Cancel any pending approval request for this job
      await ApprovalQueue.updateMany(
        { referenceId: jobId, status: PENDING_STATUS_QUERY },
        { $set: { status: 'CANCELLED' } }
      );

      const jobBeforeCancel = sanitizeSnapshot(job);
      job.status = 'Cancelled';
      job.approvalStatus = 'Rejected';
      await job.save();

      await recordAuditEvent({
        idempotencyKey: `CANCEL_${job.id}`,
        entityType: 'ProductionLog',
        entityId: job.id,
        action: 'CANCEL_PROCESSING',
        sessionUser,
        beforeValues: jobBeforeCancel,
        afterValues: sanitizeSnapshot(job),
        relatedIds: {
          productionJobId: job.id,
          sourceCoilId: String(job.sourceCoilId || job.coilId || ''),
          coilNo: job.coilNo || '',
        },
        remarks: `Cancelled production job ${job.id} for Coil ${job.coilNo || job.coilId}`,
      });

      return jsonResult(200, {
        success: true,
        message: `Production job ${jobId} cancelled and removed from active queue.`,
      });
    } catch (err) {
      return jsonResult(500, { success: false, error: err.message, message: `Failed to cancel job: ${err.message}` });
    }
  }

  if ((url === '/api/db/wipe' || url === '/api/db/clear-all') && method === 'POST') {
    return executeWipeDatabase(headers, body);
  }

  return { handled: false };
}
