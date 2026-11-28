/**
 * Database Seeder Script: Inserts Real Purchase Orders, Products, and Orders
 * into MongoDB Atlas Database (KSL)
 */
import 'dotenv/config';
import { connectDB, disconnectDB, getMongoUri } from '../models/db.js';
import { Product } from '../models/Product.js';
import { Order } from '../models/Order.js';
import { PurchaseOrder } from '../models/PurchaseOrder.js';
import { Customer } from '../models/Customer.js';
import { Vendor } from '../models/Vendor.js';

const SAMPLE_PURCHASE_ORDERS = [
  {
    poNumber: 'KNS/PO/2026/1001',
    vendorName: 'Steel Authority of India Limited (Bokaro Steel Plant)',
    vendorGstin: '20AAACS1234A1Z4',
    vendorEmail: 'sales.bokaro@sail.in',
    vendorPhone: '+91 6542 240 123',
    vendorAddress: 'Bokaro Steel City Works, Bokaro, Jharkhand - 827001',
    deliveryLocation: 'Kashi Nath Steels Main Plant Yard, Bay B',
    issueDate: new Date('2026-09-15T10:00:00Z'),
    expiryDate: new Date('2026-10-31T23:59:59Z'), // SAIL extended expiry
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
        receivedMT: 0,
        pendingMT: 50.0,
        status: 'Pending',
      },
    ],
  },
  {
    poNumber: 'KNS/PO/2026/1002',
    vendorName: 'JSW Limited (Vijayanagar Plant)',
    vendorGstin: '29AAACJ4321C1Z3',
    vendorEmail: 'steel.sales@jsw.in',
    vendorPhone: '+91 839 528 2000',
    vendorAddress: 'P.O. Vidyanagar, Toranagallu, Ballari, Karnataka - 583275',
    deliveryLocation: 'Kashi Nath Steels Godown 2',
    issueDate: new Date('2026-09-20T11:30:00Z'),
    expiryDate: new Date('2026-10-31T23:59:59Z'), // JSW extended expiry
    expectedDeliveryDate: new Date('2026-10-15T18:00:00Z'),
    paymentTerms: '30 Days Credit against LR Date',
    status: 'Partially Received',
    subtotal: 1850000,
    gstRatePercent: 18,
    gstAmount: 333000,
    totalAmount: 2183000,
    remarks: 'Cold rolled coils for stamping auto parts.',
    items: [
      {
        name: 'Cold Rolled Steel Coil (CRCA)',
        sku: 'COIL-CR-1.2MM',
        category: 'Coils',
        materialType: 'Cold Rolled (CR)',
        grade: 'IS 513 CR 1',
        thickness: '1.2mm',
        width: '1000mm',
        length: 'Continuous (C)',
        quantityMT: 25.0,
        ratePerMT: 74000,
        amount: 1850000,
        receivedMT: 10.0,
        pendingMT: 15.0,
        status: 'Partially Received',
      },
    ],
  },
  {
    poNumber: 'KNS/PO/2026/1003',
    vendorName: 'Tata Steel Ltd (Cold Rolling Mill Jamshedpur)',
    vendorGstin: '20AAACT0012B1Z8',
    vendorEmail: 'commercial.coils@tatasteel.com',
    vendorPhone: '+91 657 243 1111',
    vendorAddress: 'Jamshedpur Works, Bistupur, Jamshedpur, Jharkhand - 831001',
    deliveryLocation: 'D-34/1 Factory Yard',
    issueDate: new Date('2026-09-25T09:00:00Z'),
    expiryDate: new Date('2026-09-30T23:59:59Z'),
    expectedDeliveryDate: new Date('2026-10-05T18:00:00Z'),
    paymentTerms: 'Payment on delivery',
    status: 'Issued',
    subtotal: 2460000,
    gstRatePercent: 18,
    gstAmount: 442800,
    totalAmount: 2902800,
    remarks: 'Galvanized plain coils 120 GSM for roofing panels.',
    items: [
      {
        name: 'Galvanized Plain Steel Coil (GP)',
        sku: 'COIL-GP-0.8MM',
        category: 'Coils',
        materialType: 'Galvanized Plain (GP)',
        grade: '120 GSM',
        thickness: '0.8mm',
        width: '1220mm',
        length: 'Continuous (C)',
        quantityMT: 30.0,
        ratePerMT: 82000,
        amount: 2460000,
        receivedMT: 0,
        pendingMT: 30.0,
        status: 'Pending',
      },
    ],
  },
];

const SAMPLE_PRODUCTS = [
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
    supplierName: 'JSW Limited',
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
    status: 'In Stock',
  },
];

const SAMPLE_ORDERS = [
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

async function seed() {
  console.log('------------------------------------------------------------');
  console.log('🌱 Starting MongoDB Seeder for Database: KSL');
  console.log('------------------------------------------------------------');

  try {
    const conn = await connectDB();
    console.log(`✅ Connected to MongoDB Atlas! Database: ${conn.connection.name}`);

    // 1. Insert Purchase Orders
    console.log(`\n📦 Inserting ${SAMPLE_PURCHASE_ORDERS.length} Purchase Orders into collection: [purchaseorders]...`);
    for (const po of SAMPLE_PURCHASE_ORDERS) {
      const res = await PurchaseOrder.findOneAndUpdate(
        { poNumber: po.poNumber },
        po,
        { upsert: true, new: true, setDefaultsOnInsert: true }
      );
      console.log(`   ✅ Inserted PO: ${res.poNumber} | Vendor: ${res.vendorName} | Total: ₹${res.totalAmount.toLocaleString('en-IN')}`);
    }

    // 2. Insert Products
    console.log(`\n📦 Inserting ${SAMPLE_PRODUCTS.length} Products into collection: [products]...`);
    for (const prod of SAMPLE_PRODUCTS) {
      const res = await Product.findOneAndUpdate(
        { sku: prod.sku },
        prod,
        { upsert: true, new: true, setDefaultsOnInsert: true }
      );
      console.log(`   ✅ Inserted Product: ${res.sku} | Name: ${res.name} | Qty: ${res.quantity} MT`);
    }

    // 3. Insert Sales Orders
    console.log(`\n📦 Inserting ${SAMPLE_ORDERS.length} Sales Orders into collection: [orders]...`);
    for (const ord of SAMPLE_ORDERS) {
      const res = await Order.findOneAndUpdate(
        { orderId: ord.orderId },
        ord,
        { upsert: true, new: true, setDefaultsOnInsert: true }
      );
      console.log(`   ✅ Inserted Order: ${res.orderId} | Customer: ${res.customerName} | Status: ${res.status}`);
    }

    // Verify collection counts
    const [poCount, pCount, oCount] = await Promise.all([
      PurchaseOrder.countDocuments({}),
      Product.countDocuments({}),
      Order.countDocuments({}),
    ]);

    console.log('\n------------------------------------------------------------');
    console.log('🎉 Database Seeding Completed Successfully!');
    console.log(`📊 Current Counts in MongoDB Atlas (${conn.connection.name}):`);
    console.log(`   - Purchase Orders: ${poCount}`);
    console.log(`   - Products / Stock Items: ${pCount}`);
    console.log(`   - Sales Orders: ${oCount}`);
    console.log('------------------------------------------------------------');

    await disconnectDB();
    process.exit(0);
  } catch (err) {
    console.error('❌ Seeder Error:', err);
    process.exit(1);
  }
}

seed();
