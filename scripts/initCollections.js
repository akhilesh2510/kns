/**
 * MongoDB Collections & Schema Initialization Script
 * 
 * Creates all collections in MongoDB Atlas, syncs indexes for all important fields,
 * and inserts initial seed data if collections are empty.
 *
 * Run with: npm run init:db
 * Or: node scripts/initCollections.js [optional_custom_mongo_uri]
 */

import 'dotenv/config';
import { connectDB, disconnectDB, getMongoUri } from '../models/db.js';
import { Product } from '../models/Product.js';
import { Order } from '../models/Order.js';
import { PurchaseOrder } from '../models/PurchaseOrder.js';
import { Customer } from '../models/Customer.js';
import { Vendor } from '../models/Vendor.js';
import { SheetsLedger } from '../models/SheetsLedger.js';
import { ProductionLog } from '../models/ProductionLog.js';
import { InwardLog } from '../models/InwardLog.js';
import { User } from '../models/User.js';
import fs from 'fs';
import path from 'path';
import { fileURLToPath } from 'url';

const __filename = fileURLToPath(import.meta.url);
const __dirname = path.dirname(__filename);
let DEFAULT_CUSTOMERS = [];
try {
  const masterPath = path.resolve(__dirname, '../src/data/customerMasterData.json');
  if (fs.existsSync(masterPath)) {
    const raw = JSON.parse(fs.readFileSync(masterPath, 'utf8'));
    DEFAULT_CUSTOMERS = raw.map((c) => ({
      customerCode: c.customerCode,
      customerNumber: c.customerCode || c.customerNumber,
      customerName: c.customerName,
      gstNumber: c.gstin || c.gstNumber,
      billingAddress: c.address || c.billingAddress,
      shippingAddress: c.address || c.shippingAddress,
      state: c.state,
      country: c.country || 'India',
      registrationType: c.registrationType || 'Regular',
      creditPeriodDays: 30,
      creditLimit: 0,
      status: 'Active',
    }));
  }
} catch (e) {
  console.warn('Could not read customerMasterData.json:', e.message);
}

const customUri = process.argv[2] || getMongoUri();

// 1. Initial Master Vendors
const DEFAULT_VENDORS = [
  {
    name: 'Steel Authority of India Limited (Bokaro Steel Plant)',
    gstin: '20AAACS1234A1Z4',
    email: 'sales.bokaro@sail.in',
    phone: '+91 6542 240 123',
    address: 'Bokaro Steel City Works, Bokaro, Jharkhand - 827001',
    contactPerson: 'Mr. R. K. Sharma (DGM Sales)',
    paymentTerms: '100% against Proforma Invoice / LC',
    status: 'Active',
  },
  {
    name: 'JSW Steel Limited (Vijayanagar Plant)',
    gstin: '29AAACJ4321C1Z3',
    email: 'steel.sales@jsw.in',
    phone: '+91 839 528 2000',
    address: 'P.O. Vidyanagar, Toranagallu, Ballari, Karnataka - 583275',
    contactPerson: 'Mr. Anup Verma',
    paymentTerms: '30 Days Credit against LR Date',
    status: 'Active',
  },
  {
    name: 'Tata Steel Ltd (Cold Rolling Mill Jamshedpur)',
    gstin: '20AAACT0012B1Z8',
    email: 'commercial.coils@tatasteel.com',
    phone: '+91 657 243 1111',
    address: 'Jamshedpur Works, Bistupur, Jamshedpur, Jharkhand - 831001',
    contactPerson: 'Ms. Priyadarshini Sen',
    paymentTerms: 'Payment on delivery',
    status: 'Active',
  },
];

// 2. Master Customers (849 records loaded from customerMasterData.json)
// Fallback if file not read:
if (DEFAULT_CUSTOMERS.length === 0) {
  DEFAULT_CUSTOMERS = [
    {
      customerNumber: 'C-10001',
      customerCode: 'C-10001',
      customerName: 'ASHOK KUMAR RANA',
      gstNumber: 'ADZPR0533P',
      billingAddress: 'RANA FARAM HOUSE, NEAR D.D.P.S SCHOOL GAON-MATIYALA, GHAZIABAD',
      shippingAddress: 'RANA FARAM HOUSE, NEAR D.D.P.S SCHOOL GAON-MATIYALA, GHAZIABAD',
      state: 'Uttar Pradesh',
      country: 'India',
      registrationType: 'Unregistered/Consumer',
      status: 'Active',
    }
  ];
}

// 3. Initial Master Products / Inventory
const DEFAULT_PRODUCTS = [
  {
    sku: 'COIL-HR-3.0MM',
    name: 'HR Master Coil 3.0mm',
    category: 'Coils',
    formFactor: 'Coil',
    materialType: 'Hot Rolled (HR)',
    grade: 'IS 2062 E250BR',
    coilNo: 'K-1048',
    heatNumber: 'HT-98421',
    thickness: 3.0,
    width: 1250,
    length: null,
    size: '3.00mm × 1250mm',
    quantity: 26.85,
    unitPrice: 62500,
    location: 'D-34/1',
    supplierName: 'Steel Authority of India Limited',
    supplierInvoice: 'SAIL/BOK/2026/8941',
    poNumber: 'KNS/PO/2026/1001',
    minThreshold: 5,
    status: 'In Stock',
  },
  {
    sku: 'SHT-CR-1.2MM-1250-2500',
    name: 'CRCA Steel Sheets 1.20mm',
    category: 'Sheets',
    formFactor: 'Sheet',
    materialType: 'Cold Rolled (CR)',
    grade: 'IS 513 CR 1',
    coilNo: 'CL-8820',
    heatNumber: 'HT-77123',
    thickness: 1.2,
    width: 1250,
    length: 2500,
    size: '1.20mm × 1250mm × 2500mm',
    quantity: 14.5,
    pcs: 492,
    unitPrice: 75000,
    location: '307 Loha Mandi',
    supplierName: 'JSW Steel Limited',
    minThreshold: 3,
    status: 'In Stock',
  },
  {
    sku: 'SLIT-HR-2.5MM-600',
    name: 'HR Slit Coil 2.5mm × 600mm',
    category: 'Slit Coils',
    formFactor: 'Slit Coil',
    materialType: 'Hot Rolled (HR)',
    grade: 'IS 2062 E250BR',
    coilNo: 'SL-301',
    heatNumber: 'HT-98421',
    thickness: 2.5,
    width: 600,
    length: null,
    size: '2.50mm × 600mm',
    quantity: 8.4,
    unitPrice: 63500,
    location: 'D-34/1',
    minThreshold: 2,
    status: 'In Stock',
  },
];

// 4. Initial Purchase Orders
const DEFAULT_PURCHASE_ORDERS = [
  {
    poNumber: 'KNS/PO/2026/1001',
    vendorName: 'Steel Authority of India Limited (Bokaro Steel Plant)',
    vendorGstin: '20AAACS1234A1Z4',
    vendorEmail: 'sales.bokaro@sail.in',
    vendorPhone: '+91 6542 240 123',
    vendorAddress: 'Bokaro Steel City Works, Bokaro, Jharkhand - 827001',
    deliveryLocation: 'Kashi Nath Steels Main Plant Yard, Bay B',
    issueDate: new Date('2026-09-15T10:00:00Z'),
    expiryDate: new Date('2026-10-31T23:59:59Z'),
    expectedDeliveryDate: new Date('2026-10-10T18:00:00Z'),
    paymentTerms: '100% against Proforma Invoice / LC',
    status: 'Issued',
    subtotal: 3125000,
    gstRatePercent: 18,
    gstAmount: 562500,
    totalAmount: 3687500,
    remarks: 'MTC as per IS 2062 mandatory with delivery. Weighbridge receipt required.',
    items: [
      {
        name: 'Hot Rolled Steel Coil (HR)',
        sku: 'COIL-HR-3.0MM',
        category: 'Coils',
        materialType: 'Hot Rolled (HR)',
        grade: 'IS 2062 E250BR',
        thickness: '3.0mm',
        width: '1250mm',
        length: 'Continuous (C)',
        quantityMT: 50.0,
        ratePerMT: 62500,
        amount: 3125000,
        receivedMT: 26.85,
        pendingMT: 23.15,
        status: 'Partially Received',
      },
    ],
  },
];

// 5. Initial Sales Orders
const DEFAULT_ORDERS = [
  {
    orderId: 'KNS/SO/2026/5001',
    customerNumber: 'CUST-1001',
    customerName: 'Steel Tech Fabricators',
    customerPhone: '+91 98112 34567',
    customerEmail: 'purchase@steeltechfabricators.com',
    gstNumber: '07AAACS1429F1ZV',
    billingAddress: 'Plot 42, Okhla Industrial Area Phase-III, New Delhi - 110020',
    shippingAddress: 'Plot 42, Okhla Industrial Area Phase-III, New Delhi - 110020',
    creditPeriodDays: 30,
    date: new Date('2026-09-22T14:00:00Z'),
    expectedDeliveryDate: new Date('2026-10-02T18:00:00Z'),
    deliveryTerms: 'Ex-Godown Okhla',
    paymentTerms: '30 Days Credit',
    subtotal: 750000,
    taxAmount: 135000,
    totalAmount: 885000,
    status: 'Ready for Dispatch',
    deliveryOrderNumber: 'DO-2026-001',
    vehicleNumber: 'UP 14 BT 4421',
    driverName: 'Ramesh Singh',
    driverPhone: '+91 98765 43210',
    items: [
      {
        orderType: 'Sheets',
        productName: 'CRCA Steel Sheets 1.20mm',
        sku: 'SHT-CR-1.2MM-1250-2500',
        materialType: 'Cold Rolled (CR)',
        grade: 'IS 513 CR 1',
        thickness: 1.2,
        width: 1250,
        length: 2500,
        pieces: 340,
        quantityMT: 10.0,
        unitPrice: 75000,
        taxRate: 18,
        taxAmount: 135000,
        totalAmount: 885000,
      },
    ],
  },
];

// 6. Initial Factory Logs & Ledgers
const DEFAULT_SHEETS_LEDGER = [
  {
    date: new Date('2026-09-21T09:30:00Z'),
    type: 'PRODUCTION',
    coilNo: 'CL-8820',
    materialType: 'Cold Rolled (CR)',
    grade: 'IS 513 CR 1',
    thickness: 1.2,
    width: 1250,
    length: 2500,
    pieces: 492,
    weightMT: 14.5,
    location: '307 Loha Mandi',
    notes: 'Cut to length from master coil CL-8820',
    updatedBy: 'Plant Supervisor',
  },
];

const DEFAULT_PRODUCTION_LOGS = [
  {
    date: '2026-09-21',
    masterCoilNo: 'CL-8820',
    masterCoilSpec: '1.2mm × 1250mm',
    grade: 'IS 513 CR 1',
    materialType: 'Cold Rolled (CR)',
    initialWeightMT: 25.0,
    consumedWeightMT: 14.5,
    remainingWeightMT: 10.3,
    scrapWeightMT: 0.2,
    cutSizes: [
      {
        thickness: 1.2,
        width: 1250,
        cutLength: 2500,
        quantityPcs: 492,
        totalWeightMT: 14.5,
      },
    ],
    operator: 'Rakesh Verma',
    machine: 'CTL Machine 1',
    notes: 'Production completed with minimal trim loss.',
  },
];

const DEFAULT_INWARD_LOGS = [
  {
    date: new Date('2026-09-18T11:00:00Z'),
    productName: 'HR Master Coil 3.0mm',
    sku: 'COIL-HR-3.0MM',
    coilNo: 'K-1048',
    heatNumber: 'HT-98421',
    supplierInvoice: 'SAIL/BOK/2026/8941',
    quantityMT: 26.85,
    location: 'D-34/1',
    receivedBy: 'Yard Manager',
    poId: 'KNS/PO/2026/1001',
    remarks: 'Weighbridge slip attached. Zero surface defects.',
  },
];

// 7. Initial Users
const DEFAULT_USERS = [
  {
    name: 'Administrator',
    email: 'admin@kashinathsteels.com',
    role: 'Admin',
    description: 'System Administrator with full master access',
    status: 'Active',
  },
  {
    name: 'Inventory Manager',
    email: 'inventory@kashinathsteels.com',
    role: 'Inventory Manager',
    description: 'Manages warehouse coils, sheets stock, and inwards',
    status: 'Active',
  },
  {
    name: 'Sales Executive',
    email: 'sales@kashinathsteels.com',
    role: 'Sales Staff',
    description: 'Creates quotations, sales orders, and dispatches',
    status: 'Active',
  },
];

// Registry of all 9 collections
const COLLECTIONS_CONFIG = [
  {
    name: 'products',
    model: Product,
    importantFields: ['sku (unique)', 'name', 'category', 'materialType', 'grade', 'thickness', 'width', 'length', 'quantity (MT)', 'coilNo', 'status', 'location'],
    seedData: DEFAULT_PRODUCTS,
    uniqueKey: 'sku',
  },
  {
    name: 'orders',
    model: Order,
    importantFields: ['orderId (unique)', 'customerNumber', 'customerName', 'date', 'status', 'totalAmount', 'deliveryOrderNumber', 'items'],
    seedData: DEFAULT_ORDERS,
    uniqueKey: 'orderId',
  },
  {
    name: 'purchaseorders',
    model: PurchaseOrder,
    importantFields: ['poNumber (unique)', 'vendorName', 'issueDate', 'status', 'totalAmount', 'items', 'deliveryLocation'],
    seedData: DEFAULT_PURCHASE_ORDERS,
    uniqueKey: 'poNumber',
  },
  {
    name: 'customers',
    model: Customer,
    importantFields: ['customerNumber (unique)', 'customerName', 'gstNumber', 'customerPhone', 'customerEmail', 'billingAddress', 'creditLimit', 'status'],
    seedData: DEFAULT_CUSTOMERS,
    uniqueKey: 'customerNumber',
  },
  {
    name: 'vendors',
    model: Vendor,
    importantFields: ['name (unique)', 'gstin', 'email', 'phone', 'address', 'contactPerson', 'paymentTerms', 'status'],
    seedData: DEFAULT_VENDORS,
    uniqueKey: 'name',
  },
  {
    name: 'sheetsledgers',
    model: SheetsLedger,
    importantFields: ['date', 'type (INWARD/OUTWARD/PRODUCTION/DISPATCH)', 'coilNo', 'materialType', 'thickness', 'width', 'length', 'pieces', 'weightMT'],
    seedData: DEFAULT_SHEETS_LEDGER,
    uniqueKey: null,
  },
  {
    name: 'productionlogs',
    model: ProductionLog,
    importantFields: ['date', 'masterCoilNo', 'grade', 'materialType', 'initialWeightMT', 'consumedWeightMT', 'remainingWeightMT', 'cutSizes', 'machine'],
    seedData: DEFAULT_PRODUCTION_LOGS,
    uniqueKey: null,
  },
  {
    name: 'inwardlogs',
    model: InwardLog,
    importantFields: ['date', 'coilNo', 'productName', 'sku', 'heatNumber', 'supplierInvoice', 'quantityMT', 'location', 'poId'],
    seedData: DEFAULT_INWARD_LOGS,
    uniqueKey: null,
  },
  {
    name: 'users',
    model: User,
    importantFields: ['email (unique)', 'name', 'role', 'status'],
    seedData: DEFAULT_USERS,
    uniqueKey: 'email',
  },
];

async function initializeCollections() {
  console.log('================================================================');
  console.log('🚀 MongoDB Schema & Collections Initializer');
  console.log('================================================================');

  if (!customUri || customUri === 'INSERT_YOUR_MONGODB_LINK_HERE') {
    console.error('❌ Error: No MongoDB connection string provided in .env or arguments.');
    process.exit(1);
  }

  try {
    console.log(`🔌 Connecting to MongoDB cluster...`);
    const conn = await connectDB(customUri);
    const dbName = conn.connection.name;
    console.log(`✅ Connected successfully to Database: [${dbName}] on host: ${conn.connection.host}\n`);

    console.log('----------------------------------------------------------------');
    console.log('📁 Initializing Collections & Important Field Indexes:');
    console.log('----------------------------------------------------------------');

    for (const item of COLLECTIONS_CONFIG) {
      const { name, model, importantFields, seedData, uniqueKey } = item;
      
      // 1. Explicitly create collection in MongoDB
      try {
        await model.createCollection();
      } catch (err) {
        // Ignore "collection already exists" error
        if (err.code !== 48 && !err.message.includes('already exists')) {
          console.warn(`   ⚠️  Collection notice for [${name}]:`, err.message);
        }
      }

      // 2. Sync all indexes defined on the model
      try {
        await model.syncIndexes();
      } catch (err) {
        console.warn(`   ⚠️  Index sync notice for [${name}]:`, err.message);
      }

      // 3. Seed data if collection is empty
      const existingCount = await model.countDocuments({});
      let insertedCount = 0;

      if (existingCount === 0 && seedData && seedData.length > 0) {
        for (const doc of seedData) {
          if (uniqueKey) {
            await model.findOneAndUpdate(
              { [uniqueKey]: doc[uniqueKey] },
              doc,
              { upsert: true, new: true, setDefaultsOnInsert: true }
            );
          } else {
            await model.create(doc);
          }
          insertedCount++;
        }
      }

      const totalCount = await model.countDocuments({});
      const indexes = await model.collection.indexes();
      const indexNames = indexes.map((idx) => Object.keys(idx.key).join('+')).join(', ');

      console.log(`📦 Collection: [${name}]`);
      console.log(`   - Model: ${model.modelName}`);
      console.log(`   - Important Fields: ${importantFields.slice(0, 5).join(', ')} ...`);
      console.log(`   - Active Indexes: ${indexNames}`);
      console.log(`   - Documents: ${totalCount} ${insertedCount > 0 ? `(seeded +${insertedCount})` : '(ready)'}`);
      console.log('');
    }

    console.log('================================================================');
    console.log(`🎉 All 9 Collections & Indexes verified in Database: [${dbName}]!`);
    console.log('================================================================');
    
    await disconnectDB();
    process.exit(0);
  } catch (err) {
    console.error('\n❌ Initialization Failed:', err.message);
    if (err.message.includes('whitelist') || err.message.includes('IP')) {
      console.error('\n💡 HINT: IP Whitelist Required in MongoDB Atlas:');
      console.error('1. Go to https://cloud.mongodb.com/');
      console.error('2. Navigate to "Network Access" in the left sidebar.');
      console.error('3. Click "Add IP Address" -> choose "Allow Access from Anywhere (0.0.0.0/0)" or "Add Current IP Address".');
      console.error('4. Re-run: npm run init:db\n');
    }
    process.exit(1);
  }
}

initializeCollections();
