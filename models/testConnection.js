/**
 * Quick MongoDB Connection Test Script
 * Run with: node models/testConnection.js
 */
import 'dotenv/config';
import { connectDB, disconnectDB, getMongoUri } from './db.js';
import { Product } from './Product.js';
import { Order } from './Order.js';
import { PurchaseOrder } from './PurchaseOrder.js';

async function testConnection() {
  console.log('----------------------------------------------------');
  console.log('🧪 Testing MongoDB Connection...');
  console.log('----------------------------------------------------');

  const uri = getMongoUri();

  if (!uri || uri === 'INSERT_YOUR_MONGODB_LINK_HERE') {
    console.log('⚠️  Please configure MONGODB_URI in your environment or .env before running this test.');
    process.exit(0);
  }

  try {
    const conn = await connectDB();
    console.log('✅ Connection Successful!');
    console.log(`📦 Database Name: ${conn.connection.name}`);
    console.log(`📍 Host: ${conn.connection.host}`);
    console.log(`📊 Models Registered:`);
    console.log(`   - Product (Collection: ${Product.collection.name})`);
    console.log(`   - Order (Collection: ${Order.collection.name})`);
    console.log(`   - PurchaseOrder (Collection: ${PurchaseOrder.collection.name})`);
    console.log('----------------------------------------------------');
    await disconnectDB();
    console.log('🚀 MongoDB verified! Starting Vite dev server on port 5174...\n');
    process.exit(0);
  } catch (err) {
    console.warn('⚠️  MongoDB Connection Notice:', err.message);
    console.warn('👉 Starting Vite dev server on port 5174 (Local Storage mode active until DB is connected)...\n');
    process.exit(0);
  }
}

testConnection();
