import http from 'node:http';
import { createServer as createViteServer } from 'vite';
import { startIsolatedTestDb, stopIsolatedTestDb } from './dbGuard.js';
import { seedCoil, seedSlitCoil } from './fixtures.js';
import { Product } from '../../models/Product.js';
import { PurchaseOrder } from '../../models/PurchaseOrder.js';
import { ProductionLog } from '../../models/ProductionLog.js';
import { ApprovalQueue } from '../../models/ApprovalQueue.js';
import { RejectedOrder } from '../../models/RejectedOrder.js';
import { SheetsLedger } from '../../models/SheetsLedger.js';
import { AuditLog } from '../../models/AuditLog.js';

const E2E_PORT = parseInt(process.env.E2E_PORT || '5188', 10);

async function start() {
  // Strictly isolated in-memory MongoDB (KNSPL_TESTING) — NEVER touches KNSPL
  await startIsolatedTestDb();

  await seedCoil({
    sku: 'COIL-E2E-HR-1',
    name: 'E2E HR Master Coil 3.0mm',
    coilNo: 'K-E2E-101',
    grade: 'IS 2062 E250BR',
    materialType: 'Hot Rolled (HR)',
    thickness: 3.0,
    width: 1250,
    quantity: 30.0,
    unitPrice: 71000,
    costPrice: 66000,
  });

  await seedSlitCoil({
    sku: 'SLIT-E2E-1',
    name: 'E2E Slit Coil Strip 400mm',
    coilNo: 'SL-E2E-201',
    grade: 'IS 2062 E250BR',
    materialType: 'Hot Rolled (HR)',
    thickness: 2.0,
    width: 400,
    quantity: 12.0,
    unitPrice: 69500,
    costPrice: 64000,
  });

  const vite = await createViteServer({
    server: { middlewareMode: true, port: E2E_PORT },
    appType: 'spa',
  });

  const server = http.createServer(async (req, res) => {
    if (req.url?.startsWith('/api/test/verify-db')) {
      const [products, purchaseOrders, productionLogs, approvalQueue, rejectedOrders, sheetsLedger, auditLogs] =
        await Promise.all([
          Product.find({}).lean(),
          PurchaseOrder.find({}).lean(),
          ProductionLog.find({}).lean(),
          ApprovalQueue.find({}).lean(),
          RejectedOrder.find({}).lean(),
          SheetsLedger.find({}).lean(),
          AuditLog.find({}).lean(),
        ]);
      res.statusCode = 200;
      res.setHeader('Content-Type', 'application/json');
      return res.end(
        JSON.stringify({
          dbName: 'KNSPL_TESTING',
          products,
          purchaseOrders,
          productionLogs,
          approvalQueue,
          rejectedOrders,
          sheetsLedger,
          auditLogs,
        })
      );
    }
    vite.middlewares(req, res);
  });

  server.listen(E2E_PORT, '127.0.0.1', () => {
    console.log(`[E2E Server] Listening on http://127.0.0.1:${E2E_PORT} (Isolated Test DB: KNSPL_TESTING)`);
  });

  const shutdown = async () => {
    await vite.close();
    server.close();
    await stopIsolatedTestDb();
    process.exit(0);
  };

  process.on('SIGINT', shutdown);
  process.on('SIGTERM', shutdown);
}

start().catch((err) => {
  console.error('[E2E Server] Startup failed:', err);
  process.exit(1);
});
