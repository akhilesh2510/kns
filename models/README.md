# 🍃 MongoDB Models & Database Setup

This folder contains Mongoose data models representing all the tables and collections required by the Inventory & Order Management application, along with the database connection setup.

---

## 📍 How to Configure Your MongoDB Connection

MongoDB connection strings must be configured using environment variables only:

### For Local Development:
Define `MONGODB_URI` in your `.env` file in the root directory:
```env
MONGODB_URI=your_mongodb_connection_string
```

### For Production (Netlify):
Go to **Site configuration → Environment variables** in the Netlify Dashboard and add:
- Key: `MONGODB_URI`
- Value: Your MongoDB Atlas connection string

Never hardcode credentials or connection strings in source code.

---

## 📂 Available Models & Collections

| Model | File | Description | Key Fields |
|---|---|---|---|
| **Product** | [`Product.js`](file:///Users/akhileshagarwal/Downloads/inventory-order-app%202/models/Product.js) | Coils, Slit Coils & Sheets inventory | `sku`, `name`, `category`, `materialType`, `grade`, `thickness`, `width`, `length`, `quantity` (MT), `pcs`, `coilNo`, `heatNumber`, `location`, `status` |
| **Order** | [`Order.js`](file:///Users/akhileshagarwal/Downloads/inventory-order-app%202/models/Order.js) | Sales Orders & Dispatch Orders | `orderId`, `customerName`, `customerNumber`, `items[]`, `totalAmount`, `status`, `deliveryOrderNumber`, `invoiceNumber`, `vehicleNumber` |
| **PurchaseOrder** | [`PurchaseOrder.js`](file:///Users/akhileshagarwal/Downloads/inventory-order-app%202/models/PurchaseOrder.js) | Raw Steel Procurement POs | `poNumber`, `vendorName`, `items[]` (`receivedMT`, `pendingMT`), `totalAmount`, `status` |
| **Customer** | [`Customer.js`](file:///Users/akhileshagarwal/Downloads/inventory-order-app%202/models/Customer.js) | Customers Directory | `customerNumber`, `customerName`, `gstNumber`, `billingAddress`, `shippingAddress`, `creditPeriodDays` |
| **Vendor** | [`Vendor.js`](file:///Users/akhileshagarwal/Downloads/inventory-order-app%202/models/Vendor.js) | Steel Mills & Suppliers | `name`, `gstin`, `email`, `phone`, `address`, `paymentTerms` |
| **SheetsLedger** | [`SheetsLedger.js`](file:///Users/akhileshagarwal/Downloads/inventory-order-app%202/models/SheetsLedger.js) | Factory Daily Movement Register | `date`, `type` (`INWARD`/`OUTWARD`/`PRODUCTION`/`ADJUSTMENT`), `coilNo`, `grade`, `thickness`, `width`, `length`, `pieces`, `weightMT` |
| **ProductionLog** | [`ProductionLog.js`](file:///Users/akhileshagarwal/Downloads/inventory-order-app%202/models/ProductionLog.js) | Cut-to-Length & Slitting Logs | `date`, `masterCoilNo`, `initialWeightMT`, `consumedWeightMT`, `remainingWeightMT`, `scrapWeightMT`, `cutSizes[]` |
| **InwardLog** | [`InwardLog.js`](file:///Users/akhileshagarwal/Downloads/inventory-order-app%202/models/InwardLog.js) | Stock Receipt Audit Logs | `date`, `sku`, `coilNo`, `heatNumber`, `supplierInvoice`, `quantityMT`, `location`, `receivedBy` |
| **User** | [`User.js`](file:///Users/akhileshagarwal/Downloads/inventory-order-app%202/models/User.js) | User Accounts & Roles | `name`, `email`, `password`, `role` (`Admin`, `Inventory Manager`, `Sales Staff`, `Viewer`) |

---

## 🚀 How to Test the Connection

After inserting your MongoDB link, run:
```bash
node models/testConnection.js
```
