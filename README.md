# Kashi Nath Steels — Inventory, Production & Order Management Portal

A full-stack **React + Vite + MongoDB** ERP web application built for steel manufacturing and processing plants (Master Coils, Cut-to-Length Sheets, and Slit Coils). It manages the complete factory workflow: procurement (Purchase Orders), stock & ledger tracking, Cut-to-Length (CTL) and Slitting production planning, sales order approvals, partial/full vehicle dispatches, QR tagging, and downloadable PDF audit reports.

---

## Tech Stack

- **Frontend:** React 19, Vite 8, Lucide React icons, custom CSS (Dark & Light themes)
- **Database & ODM:** MongoDB Atlas with Mongoose 9 (`models/*.js`)
- **Dev API Bridge:** Custom Vite server middleware plugin (`server/dbApiPlugin.js`) exposing `/api/db/*` endpoints
- **PDF & QR Generation:** `jspdf`, `jspdf-autotable`, `qrcode.react`
- **Offline / Fallback Persistence:** Browser `localStorage` synchronized with MongoDB

---

## Features

### 1. Role-Based Login & Access Control
- **Three User Roles** (`src/context/AuthContext.jsx`, `src/components/Auth/LoginView.jsx`):
  - **Admin:** Full ERP control—approves Sales Orders, Purchase Orders, and Production Plans; executes dispatches; views financial analytics and all PDF reports.
  - **Purchase:** Creates and edits Sales Orders, submits Purchase Orders and Production Plans for Admin approval. Restricted from Reports/PDF Audit tabs and final approvals.
  - **Sales:** Read-only visibility into Inventory, Order Pipeline, Purchase Orders, and Production Planning.
- Unauthorized edits trigger an `AccessRestrictedAlert` modal explaining the permission boundary.

### 2. Live Operations Dashboard (`src/components/Dashboard/DashboardView.jsx`)
- Displays real-time KPI cards for total inventory value (in INR `₹`), total stock tonnage (MT), low-stock alerts, active orders, and category breakdowns.
- Surfaces live notification banners (`StockNotificationBanner`, `DispatchNotificationBanner`) and an **Action Required** banner for Admins when orders await approval.

### 3. Inventory & Factory Stock Ledger (`src/components/Inventory/`)
- **Segmented Stock Views (`InventoryView.jsx`):** Switch between **Master Coils**, **Cut Sheets**, **Slit Coils**, **All Stock**, and the **Sheets Stock Register (Ledger)**.
- **Search, Filter & Archive:** Filter by category, steel grade (e.g., `IS 2062 E250BR`, `CRFH`, etc.), and stock status—including **Archived** (depleted/processed) coils.
- **Factory Daily Stock & Movement Register (`SheetsStockRegister.jsx`, `src/utils/sheetsLedger.js`):** Tracks opening, production execution, dispatch, and closing balances for cut sheets and slit coils.
- **QR Code Identification Tags (`QRCodeModal.jsx`):** Generates scannable, printable SVG QR stickers containing coil number, grade, dimensions, weight, inward date, and supplier.
- **Stock Inward & Exports:** Receive new stock via `ReceiveStockModal.jsx` and export formatted stock PDFs via `PdfExportModal.jsx`.

### 4. Sales Order Pipeline & Dispatch (`src/components/Orders/`)
- **Order Lifecycle:** `Pending Approval` → `Pending` → `Processing` → `Ready for Dispatch` → `Partially Dispatched` → `Completed` / `Cancelled`.
- **Customer Directory & Auto-Pickup (`OrderContext.jsx`, `AssignCustomerNumberModal.jsx`):** Preloaded and extensible customer master (`CUST-1001`, etc.) with GSTIN, billing/shipping addresses, and credit period days.
- **Live Material Availability Check:** Automatically checks whether ordered sheet/coil dimensions and grades are already in stock, in the sheets ledger, or require production from a master coil.
- **Delivery Orders & Partial Dispatches (`DeliveryOrderModal.jsx`):** Supports partial or full consignments, records vehicle number, driver name/phone, transporter, and e-Way Bill number, and generates Delivery Order PDFs.
- **Printable Invoices & Sales Orders (`InvoiceModal.jsx`, `SalesOrderPrintModal.jsx`, `OrderQRCodeModal.jsx`):** Calculates 18% GST tax invoices, gate passes, sales order summaries, and order QR codes.

### 5. Purchase Orders (`src/components/PurchaseOrders/`)
- **Approval & Receiving Flow:** Purchase drafts POs (`Pending Approval`); Admins approve/issue them and receive partial or full tonnage (`ReceivePOStockModal.jsx`), automatically updating `receivedMT` / `pendingMT` and adding received coils/sheets to inventory.
- **Vendor-Aware Expiry Rules (`PurchaseOrderContext.jsx`):** Automatically sets PO expiry to the last day of the *next* month for **Steel Authority of India Limited (SAIL)** and **JSW Limited**, and the last day of the *current* month for other suppliers.
- **PO PDF Export:** Generates formatted Purchase Order PDFs (`generatePurchaseOrderPDF`).

### 6. Production Planning — Cut-to-Length & Slitting (`src/components/Planning/`)
- **Master Coil Linking (`PlanningView.jsx`):** Selects positive-stock Master Coils and optionally links directly to active customer Sales Orders.
- **Cut-to-Length (CTL):** Plans multi-size sheet cutting across machines (`Machine 1`, `Machine 3`, `Machine 4`) and calculates sheet weight automatically using steel density ($7.85\text{ g/cm}^3$):
  $$\text{Single Sheet Weight (MT)} = \frac{\text{Thickness (mm)} \times \text{Width (mm)} \times \text{Length (mm)} \times 7.85}{1{,}000{,}000{,}000}$$
- **Slitting Line:** Plans multi-pattern slit widths, number of slits/parts, and coil weight allocation.
- **Approval, Execution & Archiving:** Plans go through Admin approval, deduct consumed weight from the master coil, record scrap/remaining balance, archive fully depleted coils, add finished sheets/slit coils into inventory, and print production plan PDFs (`PrintProductionPlanModal.jsx`).

### 7. Admin Reports, Audits & PDF Library (`src/components/Reports/ReportsView.jsx`)
Available to **Admin** users with 8 dedicated views powered by `src/utils/reportsDataHelper.js` and `src/utils/pdfGenerator.js`:
1. **FY Top Sold Products:** Indian Financial Year breakdown with monthly drill-downs.
2. **Monthly Sales & 7-Year Statutory Archive:** Lock and archive monthly sales snapshots in storage.
3. **Slow-Moving & Fast-Moving Inventory:** Classifies stock velocity (`Fast Moving`, `Normal Moving`, `Slow Moving`, `Non-Moving / Dead Stock`).
4. **Inventory Ageing Schedule:** Groups stock by age buckets.
5. **Customer-Wise Sales Analysis:** Ranks customers by sales value, tonnage, or order count.
6. **Daily Unified Reports:** Combined daily production and dispatch summaries.
7. **Processed Coils Registry:** Audit history of fully consumed master coils.
8. **16+ PDF Generators:** Client-side PDF creation via `jspdf` and `jspdf-autotable` (Inventory, Daily Production, Daily Dispatch, Fulfilled Orders, Total Debtors, Delivery Orders, Purchase Orders, Sales Orders, Production Plans, Ageing, Velocity, Customer Sales, and more).

### 8. Database Sync, Theme & UX Polish
- **MongoDB Status & Sync (`DbStatusBadge.jsx`, `DbStatusModal.jsx`, `DbSyncBanner.jsx`, `DbToast.jsx`):** Shows live connection status to MongoDB Atlas, per-collection counts, activity logs, and a one-click sync option for local data.
- **Dark / Light Theme:** Toggleable in `Navbar.jsx` and persisted in `localStorage`.
- **Responsive Mobile Drawer & Error Boundary:** Collapsible sidebar for smaller screens and `ErrorBoundary.jsx` so component errors can be recovered cleanly with a reload button.

---

## How It Was Implemented in React (Plain-Language Guide)

If you are reading or extending this codebase, here is how the React architecture works under the hood:

### 1. Layered Context Providers Instead of Prop Drilling (`src/App.jsx`)
Rather than passing inventory, orders, and user info down through dozens of components as props, `App` wraps the entire app in six **React Context Providers**:
```
DbProvider → AuthProvider → DialogProvider → InventoryProvider → OrderProvider → PurchaseOrderProvider
```
- Any component can grab what it needs in one line using custom hooks like `useAuth()`, `useInventory()`, `useOrders()`, `usePurchaseOrders()`, `useDb()`, or `useDialog()`.
- Because `InventoryProvider` wraps `OrderProvider` and `PurchaseOrderProvider`, orders and POs can directly update inventory stock when materials are received or dispatched.

### 2. Simple Tab State Navigation (`src/App.jsx` & `src/components/Sidebar.jsx`)
Instead of configuring complex URL routes, `AppContent` keeps a single piece of state:
```jsx
const [activeTab, setActiveTab] = useState('dashboard');
```
Clicking an item in `Sidebar` updates `activeTab`, and `AppContent` renders the matching view (`DashboardView`, `InventoryView`, `OrdersView`, `PurchaseOrdersView`, `PlanningView`, or `ReportsView`) inside an `ErrorBoundary` component. If a non-Admin somehow lands on `reports`, a `useEffect` automatically redirects them back to `dashboard`.

### 3. Dual Storage: Instant `localStorage` + Live MongoDB Sync (`DbContext.jsx` & `server/dbApiPlugin.js`)
The app works both online with MongoDB Atlas and offline in the browser:
1. **Fast Initial Render:** Each context (`InventoryContext`, `OrderContext`, `PurchaseOrderContext`) initializes its `useState` directly from `localStorage` so the UI appears immediately.
2. **Cloud Hydration:** On mount, `useEffect` calls `fetchDbData()` (`GET /api/db/data`). If MongoDB is reachable, state updates with the live database documents.
3. **Write-Through Operations:** Whenever you create, update, or delete an item, the context updates React state immediately (optimistic UI), writes to `localStorage` via `useEffect`, and calls `logDbOperation()` (`POST /api/db/insert`, `/api/db/update`, or `/api/db/delete`).
4. **Built-In Vite API Plugin:** In `vite.config.js`, `dbApiPlugin()` attaches Node/Mongoose request handlers directly to Vite's dev server—meaning you don't have to start a separate backend server during local development.

### 4. Promise-Based Custom Dialogs (`src/context/DialogContext.jsx`)
Browser popups (`window.confirm`, `window.prompt`) look dated and block the thread. `DialogContext` replaces them with styled React modals that still feel just as easy to call:
- Calling `await confirm({ title, message, details, variant })` stores a Promise's `resolve` function in a React `useRef` (`resolveRef.current`) and opens the modal via `setDialogState(...)`.
- Clicking **Confirm** or **Cancel** calls `resolveRef.current(true/false)` (or the typed string for `prompt`), letting event handlers write clean `if (await confirm(...))` logic.

### 5. `useMemo` & Dedicated Helper Modules for Heavy Math
Steel calculations (sheet weight from thickness/width/length, pending PO balances, ageing buckets, 7-year monthly archives, and inventory velocity) are kept out of JSX and placed in pure JavaScript utility modules (`src/utils/formatters.js`, `src/utils/sheetsLedger.js`, `src/utils/reportsDataHelper.js`). Views like `ReportsView` and `PlanningView` wrap those calls in `useMemo(...)` so React only recalculates when orders, products, or filters actually change.

### 6. Browser-Side PDF & QR Rendering
- **PDFs (`src/utils/pdfGenerator.js`):** Uses `jspdf` and `jspdf-autotable` to build Invoices, Delivery Orders, Purchase Orders, Production Plans, and Audit Reports right in the browser with no backend PDF service needed.
- **QR Tags (`QRCodeModal.jsx`, `OrderQRCodeModal.jsx`):** Uses `QRCodeSVG` from `qrcode.react` to turn coil/order metadata into printable SVG stickers using `window.print()`.

---

## Project Structure

```text
├── models/                  # Mongoose schemas (Product, Order, PurchaseOrder, Customer, Vendor, etc.)
├── scripts/                 # DB initialization & seeding scripts (initCollections.js, seedDatabase.js)
├── server/
│   └── dbApiPlugin.js       # Vite middleware exposing /api/db/* endpoints to MongoDB
├── src/
│   ├── components/
│   │   ├── Auth/            # LoginView
│   │   ├── DB/              # DbStatusBadge, DbStatusModal, DbSyncBanner, DbToast
│   │   ├── Dashboard/       # DashboardView
│   │   ├── Inventory/       # InventoryView, SheetsStockRegister, QRCodeModal, ReceiveStockModal, modals
│   │   ├── Notifications/   # StockNotificationBanner, DispatchNotificationBanner
│   │   ├── Orders/          # OrdersView, CreateOrderModal, DeliveryOrderModal, InvoiceModal, etc.
│   │   ├── Planning/        # PlanningView (CTL & Slitting), PrintProductionPlanModal
│   │   ├── PurchaseOrders/  # PurchaseOrdersView, CreatePurchaseOrderModal, ReceivePOStockModal
│   │   ├── Reports/         # ReportsView (Analytics, Ageing, Velocity, PDF Library)
│   │   ├── UI/              # Modal, ErrorBoundary, AccessRestrictedAlert
│   │   ├── Navbar.jsx       # Top header, theme toggle, user badge, logout, Clear App button
│   │   └── Sidebar.jsx      # Tab navigation & live pending approval/low-stock badges
│   ├── context/             # AuthContext, DbContext, DialogContext, InventoryContext, OrderContext, PurchaseOrderContext
│   ├── utils/               # formatters.js, pdfGenerator.js, reportsDataHelper.js, sheetsLedger.js, clearAppData.js
│   ├── App.jsx              # Root provider tree & tab switcher
│   └── main.jsx             # React DOM entry point
├── .env.example             # Environment variable template (MONGODB_URI)
├── vite.config.js           # Vite config with React + dbApiPlugin on port 5174
└── package.json             # Scripts and dependencies
```

---

## Getting Started (Localhost)

### 1. Install Dependencies
```bash
npm install
```

### 2. Configure MongoDB (Optional — falls back to `localStorage` if omitted)
Copy `.env.example` to `.env` and configure your environment variable:
```env
MONGODB_URI=your_mongodb_connection_string
```

### 3. Available Scripts
- **Start Dev Server (port `5174`):**
  ```bash
  npm run dev
  ```
  Runs `node models/testConnection.js` first to verify MongoDB connectivity, then launches Vite at http://localhost:5174/.
- **Test MongoDB Connection Only:**
  ```bash
  npm run test:db
  ```
- **Initialize Collections & Indexes:**
  ```bash
  npm run init:db
  ```
- **Build for Production:**
  ```bash
  npm run build
  ```
- **Lint Code:**
  ```bash
  npm run lint
  ```
- **Preview Production Build:**
  ```bash
  npm run preview
  ```

---

## Portal Role Access

The portal supports three primary role profiles:

| Role | Default Identifier | Access Level |
|---|---|---|
| **Admin** | `admin@kashinathsteels.com` | Full administrative access, approvals, dispatch, PDF reports & audit logs |
| **Manager** | `purchase@kashinathsteels.com` | Create/edit orders, submit POs & production plans for Admin approval |
| **Sales** | `sales@kashinathsteels.com` | Create sales orders & delivery orders; view-only access across inventory & planning |

Authentication passwords are encrypted using bcrypt hashes on the server side and can be customized via server environment variables.
