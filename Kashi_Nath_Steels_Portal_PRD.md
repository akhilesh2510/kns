# Product Requirements Document (PRD): Kashi Nath Steels Portal

**Document Version:** 1.0  
**Date:** December 6, 2026  
**Prepared For:** Kashi Nath Steels Pvt. Ltd. (KNSPL)  
**Target Database:** MongoDB (`KNSPL`)  
**Tech Stack:** React 19 + Vite 8 (Frontend) | Node.js / Netlify Functions + Mongoose 9 (Backend) | jsPDF + jspdf-autotable (PDF Generation)

---

## Table of Contents

1. [Product Overview](#1-product-overview)
2. [User Roles and Permissions](#2-user-roles-and-permissions)
3. [Authentication and User Management](#3-authentication-and-user-management)
4. [Dashboard and Navigation](#4-dashboard-and-navigation)
5. [Inventory Management](#5-inventory-management)
6. [Purchase Management](#6-purchase-management)
7. [Sales Management](#7-sales-management)
8. [Admin Approval Queue](#8-admin-approval-queue)
9. [Rejected Requests](#9-rejected-requests)
10. [Production Planning](#10-production-planning)
11. [Inventory Factory Ledger](#11-inventory-factory-ledger)
12. [Reports and PDF Generation](#12-reports-and-pdf-generation)
13. [Audit Module](#13-audit-module)
14. [Database Architecture and Data Flow](#14-database-architecture-and-data-flow)
15. [API and Backend Architecture](#15-api-and-backend-architecture)
16. [Business Rules and Validations](#16-business-rules-and-validations)
17. [Notifications, Loading States and Error Handling](#17-notifications-loading-states-and-error-handling)
18. [Non-Functional Requirements](#18-non-functional-recommendations-and-requirements)
19. [End-to-End Business Workflows](#19-end-to-end-business-workflows)
20. [Gaps, Risks and Recommendations](#20-gaps-risks-and-recommendations)

---

## 1. Product Overview

### 1.1 Product Name and Purpose
The **Kashi Nath Steels Portal** (also titled *Kashi Nath Steels — Plant Operations & Inventory ERP Portal* in the UI) is a custom web-based Enterprise Resource Planning (ERP) and plant operations management system built for **Kashi Nath Steels** to digitize and govern steel coil procurement, warehouse inventory, cut-to-length (CTL) and slitting production planning, dealer sales order processing, delivery dispatch, daily factory ledger reconciliation, and executive PDF reporting.

### 1.2 Business Problem Being Solved
Steel service centers and coil processors handle high-value, heavy-tonnage raw materials (Hot Rolled, Cold Rolled, CRCA, Galvanized/GP, Chequered Coils) that are procured from steel mills (e.g., SAIL, JSW, Tata Steel), processed on factory lines (Cutting/CTL and Slitting), and dispatched to dealers in Metric Tonnes (MT) and piece counts. Manual tracking creates risks of:
- Unapproved commercial commitments (Purchase Orders or Sales Orders issued without management sign-off).
- Unauthorized or untracked inventory edits/deletions.
- Stock discrepancies between raw master coils, finished cut sheets/slit coils, scrap, and dispatched consignments.
- Duplicate stock creation or double-deduction during production retries.
- Lack of an auditable trail of who created, approved, rejected, corrected, or dispatched a transaction.

### 1.3 Target Users
- **Administrator (Admin — e.g., Udeshay):** Plant owner / senior management with full operational control, centralized approval/rejection authority, production priority ranking, stock finalization, and access to executive financial/audit reports.
- **Purchase Department (Purchase / legacy Manager):** Procurement and production planners who issue Purchase Orders (subject to Admin approval), submit inward stock receipts, request inventory edits/deletions, create Production Plans, and correct/resubmit rejected requests.
- **Sales Department (Sales / legacy Worker):** Commercial sales executives who create dealer Sales Orders (subject to Admin approval), generate Delivery Orders (DO) / Gate Passes for ready stock, and view inventory/planning availability.

### 1.4 Overall Business Workflow
1. **Procurement:** Purchase creates a Purchase Order (PO) → Admin approves in Approval Queue → PO becomes `Issued` → Material arrives at plant → Purchase submits Inward Stock (or Admin receives directly) → Admin approves Inward → Master Coils enter `products` inventory and `inwardlogs`.
2. **Production:** Purchase (or Admin) creates a Cutting (CTL) or Slitting Production Plan against a Master Coil → Purchase-created plans require Admin approval → Approved plan enters the line-specific Priority Queue → Operator/Admin clicks **Start Processing** (deducts Master Coil stock once) → **Complete Processing** (records actual output & wastage/scrap) → Admin clicks **Add to Stock** (creates finished Sheets/Slit Coils + Scrap in `products`, writes `SheetsLedger` & `InwardLog`).
3. **Sales & Dispatch:** Sales creates a Sales Order (SO) → Admin approves in Approval Queue → Order enters active Order Pipeline (`Ready for Dispatch` or `Pending` if material requires production) → Sales/Admin generates Delivery Order (DO) for partial or full consignment → Stock is deducted, `dispatches` array updated, and DO/Tax Invoice PDFs generated.
4. **Governance & Reconciliation:** Every Admin rejection moves the request to `rejected_orders` for **Correct & Resubmit** without creating duplicate IDs. Every persisted mutation writes to `auditlogs`. Daily IST movements reconcile in the **Factory Sheets Ledger** (`/api/db/sheets-ledger`).

### 1.5 Application Module Hierarchy

```mermaid
flowchart TD
    Portal["Kashi Nath Steels Portal"] --> Auth["Authentication & Session (LoginView / AuthContext)"]
    Portal --> Dash["Dashboard (DashboardView)"]
    Portal --> Approvals["Centralized Admin Approval Queue (ApprovalQueueView)"]
    Portal --> Rejected["Rejected Requests & Resubmission (RejectedOrdersView)"]
    Portal --> Inv["Inventory Management (InventoryView)"]
    Inv --> Coils["Coil Stock / Sheet Stock / Slit Coil Stock / Scrap"]
    Inv --> Ledger["Factory Sheets Ledger (SheetsStockRegister)"]
    Inv --> QR["QR Tag Generator (QRCodeModal)"]
    Portal --> Orders["Sales Order Pipeline (OrdersView)"]
    Orders --> DO["Delivery Orders & Dispatch (DeliveryOrderModal)"]
    Orders --> PrintSO["Sales Order Print & QR Gate Pass"]
    Portal --> PO["Purchase Orders (PurchaseOrdersView)"]
    PO --> PORec["PO Inward Receiving (ReceivePOStockModal)"]
    Portal --> Plan["Production Planning & Priority Queue (PlanningView)"]
    Plan --> Exec["Line Execution: Start / Complete / Add to Stock"]
    Portal --> Reports["PDF Reports & Analytics Hub (ReportsView)"]
    Portal --> Audit["MongoDB Operations & Audit Trail (DbStatusModal)"]
```

---

## 2. User Roles and Permissions

### 2.1 Identified Roles
The frontend (`src/context/AuthContext.jsx`, `src/utils/navigation.js`) and backend (`models/User.js`, `server/authHandler.js`, `server/dbApiHandler.js`) recognize **3 canonical operational roles** plus legacy role aliases:

| Canonical Role | Legacy Aliases Mapped | Primary Purpose | Default Landing Tab |
| :--- | :--- | :--- | :--- |
| **Admin** | `admin` | Full system governance, approvals/rejections, direct inventory/order/PO mutations, production ranking & stock finalization, executive reports, DB wipe. | `dashboard` |
| **Purchase** | `Manager`, `Inventory Manager`, `purchase`, `manager` | Procurement (POs), inward stock submission, inventory edit/delete requests, production plan creation, rejected request correction/resubmission. | `purchase_orders` |
| **Sales** | `Worker`, `Sales Staff`, `Viewer`, `sales`, `worker` | Dealer Sales Order creation (approval-gated), Delivery Order (DO) & dispatch execution, read-only visibility into inventory & planning. | `orders` |

> [!NOTE]
> `models/User.js` defines `enum: ['Admin', 'Purchase', 'Manager', 'Worker', 'Inventory Manager', 'Sales Staff', 'Viewer']`, while `server/dbApiHandler.js` grants `Worker` permission on `/api/db/production-jobs/start`, `complete`, and `add-to-stock`, even though `AuthContext.jsx` maps `Worker` to `Sales` on the frontend.

### 2.2 Role-Permission Matrix (Frontend vs. Backend Enforcement)

| Capability / Module | Admin | Purchase | Sales | Enforcement Status |
| :--- | :---: | :---: | :---: | :--- |
| **Dashboard** | Full + Approvals/Rejected Alerts | Full + Rejected Alerts | Operational KPIs + View | **UI** (`DashboardView.jsx`) |
| **Approval Queue** (`approvals`) | View, Approve, Reject | Hidden / Route-Blocked | Hidden / Route-Blocked | **UI + Backend** (`sessionUser.role === 'Admin'` on `/approve`, `/reject`; **Gap:** `GET /api/db/approval-queue` allows any authenticated user) |
| **Rejected Requests** (`rejected_orders`) | View, Edit, Resubmit | View, Edit, Resubmit | Hidden / Route-Blocked | **UI + Backend** (`['Admin', 'Purchase', 'Manager']`) |
| **Inventory — View & QR & PDF** | Yes | Yes | Yes | **UI + Backend** (`/api/db/data` returns all products to any authenticated user) |
| **Inventory — Receive Inward Stock** | Direct Insert | Submits to Approval Queue | Restricted | **UI + Backend** (`/api/db/insert` blocks non-Admin) |
| **Inventory — Edit / Delete Item** | Direct Update/Delete | Submits `INVENTORY_EDIT` / `INVENTORY_DELETE` | Restricted | **UI + Backend** (`/api/db/update` & `/delete` block non-Admin) |
| **Inventory — Adjust Stock (`+/-`)** | Disabled (`canAdjustStock = false`) | Disabled | Disabled | **UI Disabled** (`StockAdjustModal.jsx` exists but button is gated off) |
| **Sales Orders — Create** | Direct (`Approved`) | Restricted in UI (`canInputOrders` includes `Purchase` in `PERMISSIONS`, but `OrdersView` allows `canCreate`) | Submits as `Pending Approval` | **UI + Backend** (`/api/db/insert` blocks non-Admin; `OrdersView` routes non-Admin to Approval Queue) |
| **Sales Orders — Delivery Order / Dispatch** | Yes | Restricted in UI | Yes | **UI Only** (Dispatch calls `logDbOperation` → `/api/db/update` for `Order`; **Gap:** `/api/db/update` allows non-Admin on `Order` if not `Rejected`/`Pending Approval`) |
| **Purchase Orders — View** | Yes | Yes | Hidden in Sidebar/Route | **UI Only** (`/api/db/data` returns `purchaseOrders` to all roles) |
| **Purchase Orders — Create** | Direct (`Issued`) | Submits as `Pending Approval` | Restricted | **UI + Backend** (`/api/db/insert` blocks non-Admin) |
| **Production Planning — Create Plan** | Direct (`Planned`) | Submits `PRODUCTION_PLAN` | Restricted | **UI + Backend** (`/api/db/production-jobs/create`) |
| **Production Planning — Rank Queue** | Yes | Restricted | Restricted | **UI + Backend** (`/api/db/production-jobs/rank`) |
| **Production — Start / Complete** | Yes | Restricted in UI | Restricted in UI (`Worker` allowed in backend) | **UI + Backend** |
| **Production — Add to Stock** | Yes | Restricted | Restricted | **UI + Backend** (`PlanningView` restricts to `isAdmin`; backend allows `Admin` or `Worker`) |
| **PDF Reports & Audit Hub** (`reports`) | Yes | Hidden / Route-Blocked | Hidden / Route-Blocked | **UI Only** (No dedicated backend report endpoint; reports compute from `/api/db/data`) |
| **Audit Logs (`DbStatusModal`)** | All Entities | Filtered Entities | Filtered Entities | **Backend Filtered** (`/api/db/audit-logs`) |
| **Wipe Database** | Yes | Denied (403) | Denied (403) | **Backend** (`/api/db/wipe`) |

---

## 3. Authentication and User Management

### 3.1 Login Process
- **UI (`src/components/Auth/LoginView.jsx`):** Two-step card-based role selection flow:
  1. **Step 1:** User selects one of three role cards (`Admin (Udeshay)`, `Purchase`, `Sales`) defined in `USER_CREDENTIALS` (`src/context/AuthContext.jsx`).
  2. **Step 2:** User enters a password (with show/hide toggle) and submits. The frontend calls `login(selectedRole.emails[0], password)` → `POST /api/auth/login`.
- **Backend (`server/authHandler.js`):**
  - Matches `identifier` against `ROLE_PROFILES` (`Admin`, `Purchase`, `Sales` and legacy aliases).
  - Verifies password using `bcryptjs` against environment-configured hashes (`AUTH_ADMIN_PASSWORD_HASH`, `AUTH_PURCHASE_PASSWORD_HASHES`, `AUTH_SALES_PASSWORD_HASHES`, etc.) or precomputed `DEFAULT_*_HASHES`.
  - **Secondary Fallback:** If `identifier` is not in `ROLE_PROFILES`, queries MongoDB `User` collection (`User.findOne({ email: identifier }).select('+password')`) and compares with `bcrypt.compare`.
  - **Token Issuance:** `createSessionToken(user)` generates an HMAC-SHA256 signed token (`base64url(payload).base64url(signature)`) using `AUTH_SESSION_SECRET` (or SHA-256 of `knspl-internal-session-signing-seed`) with a **24-hour TTL** (`SESSION_TTL_MS = 24 * 60 * 60 * 1000`).

### 3.2 Session Restoration, Logout & Security Behaviour
- **Storage:** On login, `AuthContext.jsx` stores:
  - `inventory_app_auth_token_v1` (the signed token)
  - `inventory_app_is_authenticated_v1` (`'true'`)
  - `inventory_app_user` (JSON user profile)
- **Session Restoration on Refresh:** `AuthContext` initializes `isAuthenticated` from `localStorage`, then runs `GET /api/auth/session` with `Authorization: Bearer <token>`.
  - If `401`, clears `localStorage` auth keys, `sessionStorage`, URL route state, and sets `isAuthenticated = false`.
  - If network fails (offline/unreachable), keeps current local session.
- **Logout (`logout()`):** Clears `localStorage` auth keys, `sessionStorage`, strips URL hash/query via `clearUrlRouteState()`, sets `isAuthenticated = false`, and fires `POST /api/auth/logout`. Role switching after login (`switchUser()`) is explicitly disabled.
- **Route Protection (`src/App.jsx` & `src/utils/navigation.js`):**
  - Unauthenticated users always see `<LoginView />` and URL hash/query params are stripped.
  - Authenticated users have `activeTab` validated against `isTabPermittedForRole(tab, currentUser?.role)` on mount, `popstate`, and `hashchange`. Unauthorized tab access triggers `AccessRestrictedAlert` and redirects to `getDefaultTabForRole(role)`.
- **Rate Limiting & Failed Logins:** `server/authHandler.js` enforces **5 failed attempts per 15-minute window** (`RATE_LIMIT_MAX_ATTEMPTS = 5`, `RATE_LIMIT_WINDOW_MS = 15 * 60 * 1000`) per `clientIp::identifier`, returning HTTP `429` with `retryAfterSeconds`. **Note:** Rate limiting is bypassed when `NODE_ENV !== 'production'` or `clientIp === 'local'`.
- **Critical Security Finding (Client-Side Fallback):** In `AuthContext.jsx` (lines 218–270), if `POST /api/auth/login` throws a network/non-JSON error (intended for static Netlify Drop fallback), the frontend evaluates hardcoded plaintext passwords in browser JS and issues an unsigned `knspl-session-...` token. This token is **not accepted** by the MongoDB backend (`verifySessionToken` rejects it with `401`).

---

## 4. Dashboard and Navigation

### 4.1 Navigation Architecture (`src/components/Sidebar.jsx`, `src/components/Navbar.jsx`)
- **Top Navbar (`Navbar.jsx`):**
  - Brand header (`KASHI NATH STEELS — Inventory & Dispatch Portal (INR ₹)`).
  - **Download Stock PDF** button (opens `PdfExportModal` in `InventoryView`).
  - **Theme Switcher** (Dark/Light mode persisted to `inventory_app_theme`).
  - **Role Identity Badge** (`RoleIdentity.jsx`).
  - **Log Out** button.
- **Left Sidebar (`Sidebar.jsx`):** Dynamically renders navigation items by role:
  - `Dashboard` (`dashboard`) — All roles
  - `Approval Orders` (`approvals`) — **Admin only** (badge: `totalPendingApprovals`)
  - `Rejected Requests` (`rejected_orders`) — **Admin & Purchase** (badge: `effectiveRejectedCount`)
  - `Inventory Items` (`inventory`) — All roles (badge: `totalProductsCount`)
  - `Order Pipeline` (`orders`) — All roles
  - `Purchase Orders` (`purchase_orders`) — **Admin & Purchase**
  - `Production Planning` (`planning`) — All roles
  - `PDF Reports & Audit` (`reports`) — **Admin only**
  - **Stock Warning Card:** Appears in Sidebar when `metrics.lowStockCount > 0`, linking to `inventory`.

### 4.2 Dashboard (`src/components/Dashboard/DashboardView.jsx`)
- **Action Banners:**
  - `StockNotificationBanner` & `DispatchNotificationBanner` (live alerts for low stock and orders ready for dispatch).
  - **Centralized Admin Action Alert** (Admin only, when `totalPendingApprovals > 0`): Links directly to `approvals`.
  - **Rejected Requests Alert** (Admin & Purchase, when `totalRejectedOrders > 0`): Links directly to `rejected_orders`.
- **RBAC Info & Quick Actions Card:** Displays user role description, **Receive Stock Shipment** button (`canReceiveStock`), and **Export Stock PDF** button.
- **KPI Cards (4 cards):**
  1. **Steel Valuation (INR):** `sum(p.quantity * p.unitPrice)` across `products` + total MT (`metrics.totalStockQuantity`).
  2. **Nearing Finish Alerts:** `metrics.nearingFinishCount` (items below `minThreshold`) and `metrics.outOfStockCount`.
  3. **Active Orders Pipeline:** `orderMetrics.activeOrdersCount` (excludes `Completed`, `Cancelled`, `Pending Approval`) and `completedOrdersCount`.
  4. **Completed Sales Revenue:** `orderMetrics.totalRevenue` (sum of `Completed` order totals + `Partially Dispatched` consignment values).
- **Bottom Grid:**
  - **Steel Category Valuation:** Breakdown by `categories` (`Coils`, `Sheets`, `Slit Coils`, `Scrap`) with percentage progress bars.
  - **Order Readiness & Fulfillment:** Latest 4 orders with live `checkMaterialAvailability` badges, **Print** (`SalesOrderPrintModal`), **Review** (Admin, if `Pending Approval`), and **Complete** (Admin, if `isFullyAvailable`).

---

## 5. Inventory Management

### 5.1 Module Structure (`src/components/Inventory/InventoryView.jsx`)
Inventory is segmented into 6 tabs:
1. **Coil Stock (`coils`):** Raw Master Coils (`isMasterCoil(p)`).
2. **Sheet Stock (`sheets`):** Cut-to-Length sheets (`isSheet(p)`), displaying both MT and calculated/stored piece counts.
3. **Slit Coil Stock (`slits`):** Slitting line output strips (`isSlitCoil(p)`).
4. **Scrap Stock (`scrap`):** Tail-end remnants `< 0.2 MT` (`isScrap(p)`).
5. **All Inventory (`all`):** Combined view of all active `products`.
6. **Factory Sheets Ledger (`sheets-ledger`):** Embeds `<SheetsStockRegister />` (Section 11).

### 5.2 Data Model (`models/Product.js`)
Key fields in MongoDB `products` collection:
- **Identifiers:** `sku` (unique, required, indexed), `coilNo` (indexed), `heatNumber`, `qrCodeData`.
- **Specifications:** `name`, `category` (`Coils`, `Sheets`, `Slit Coils`, `Scrap`), `formFactor`, `materialType` (e.g., `Hot Rolled (HR)`), `grade` (e.g., `IS 2062 E250BR`), `thickness`, `width`, `length`, `size` (auto-formatted in `pre('save')` hook).
- **Quantities & Pricing:** `quantity` (MT, `min: 0`), `pcs`, `weightPerPc`, `bundleCount`, `minThreshold` (default `5` MT), `unitPrice` (INR/MT), `costPrice`.
- **Traceability:** `location` (default `'D-34/1'`), `supplierName`, `supplierInvoice`, `poId`, `poNumber`, `jobId`, `sourceCoilNo`, `sourceCoilId`, `productionOutputKey` (unique sparse index for idempotency).
- **Lifecycle:** `status` (`In Stock`, `Low Stock`, `Out of Stock`, `Allocated`, `Depleted`, `Processed`), `isProcessed`, `isArchived`. Auto-computed in `ProductSchema.pre('save')`.

### 5.3 Search, Filtering, Sorting & Actions
- **Filters:** Text search (Coil No, name, size, grade, SKU, supplier), Category dropdown, Grade dropdown, Stock Status (`All`, `In`, `Low`, `Out`, `Archived` which switches source to `archivedCoils`), and Sort (`name`, `sku`, `qty-asc`, `qty-desc`, `price-desc`). Filters apply on clicking **Apply Filters**.
- **QR Tag (`QRCodeModal.jsx`):** Generates a scannable QR code for any inventory item.
- **Restore Coil:** Admin can restore `Archived` (0 MT) coils via prompt (`restoreCoilStock`).

### 5.4 Inventory Lifecycle: Create, Edit, Delete & Approval Gating
- **Direct Creation Blocked (`canAdd = false`):** The UI blocks arbitrary manual product creation; new stock enters **only** via **Receive Inward Stock** (`ReceiveStockModal.jsx` / `ReceivePOStockModal.jsx`) or **Production Add-to-Stock**.
  - **Admin Inward:** Directly creates `Product` and `InwardLog` in MongoDB (`addProduct` / `receivePOItemStock`).
  - **Purchase Inward:** Submits `INVENTORY_INWARD` request to `approval_orders` via `submitInwardForApproval()`. Original inventory and PO `receivedMT` remain **unchanged** until Admin approves.
- **Edit Existing Item:**
  - **Admin:** Immediately updates `Product` via `/api/db/update` (`updateProduct`).
  - **Purchase:** Opens `ProductModal`, submits `INVENTORY_EDIT` to `approval_orders` containing `{ originalRecordId, productId, originalData, proposedData }`. **The original `Product` record remains completely unchanged** until Admin approves in the Approval Queue.
- **Delete Item:**
  - **Admin:** Confirms and immediately deletes via `/api/db/delete` (`deleteProduct`).
  - **Purchase:** Confirms and submits `INVENTORY_DELETE` to `approval_orders` containing `originalData`. **The original `Product` remains in stock** until Admin approves.
- **Approval / Rejection Impact:**
  - **On Approve (`/api/db/approval-queue/approve`):** `INVENTORY_INWARD` upserts `Product`, updates PO `receivedMT`/`pendingMT` (if `PO_LINKED`), and creates `InwardLog` (plus `SheetsLedger` if Sheet/Slit). `INVENTORY_EDIT` applies `proposedData` to `Product`. `INVENTORY_DELETE` deletes `Product`.
  - **On Reject (`/api/db/approval-queue/reject`):** Moves request to `rejected_orders`; original `Product` (for edit/delete) is untouched.
- **Disabled/Orphaned Features:** `StockAdjustModal.jsx` is imported in `InventoryView.jsx` but `canAdjustStock` is hardcoded to `false`.

---

## 6. Purchase Management

### 6.1 Module Overview (`src/components/PurchaseOrders/PurchaseOrdersView.jsx`, `PurchaseOrderContext.jsx`)
Manages raw material procurement from steel mills with size-wise tracking (`Ordered`, `Received`, `Pending` MT) and automatic month-end expiry calculation.

### 6.2 Purchase Order Lifecycle & Business Rules
- **Creation (`CreatePurchaseOrderModal.jsx`):**
  - Captures Vendor (`vendorName`, `vendorGstin` max 15 chars, email, phone, address), `deliveryLocation`, `paymentTerms`, `issueDate`, `expectedDeliveryDate`, and line `items` (`category`, `materialType`, `grade`, `thickness`, `width`, `length`, `quantityMT`, `ratePerMT`, `amount`) with GST calculation (`gstRatePercent: 18`).
  - **PO Expiry Rule (`getPOExpiryDate`):**
    - For **SAIL** (`Steel Authority of India Limited`) and **JSW Limited** (`isSpecialExtendedExpiryVendor`): expires on the **last day of the next month**.
    - For all other vendors: expires on the **last day of the current month**.
    - `getEffectivePOStatus(po)` dynamically marks non-completed, non-cancelled, approved POs as `Expired` if `now > expiryDate`.
- **Approval Separation:**
  - **Admin creates PO:** Immediately `status: 'Issued'`, `approvalStatus: 'Approved'`, persisted via `/api/db/insert`.
  - **Purchase creates PO:** Created with `status: 'Pending Approval'`, `approvalStatus: 'Pending Approval'`, and submitted to `approval_orders` (`requestType: 'PURCHASE_ORDER'`). **Note:** Pending POs are excluded from the main `All Approved POs` tab and KPI totals until approved; they appear only under `Pending Admin Approval`.
- **Inward Receiving against PO (`ReceivePOStockModal.jsx`):**
  - Blocked if PO is `Pending Approval`, `Completed`, `Cancelled`, or `Expired`.
  - **Admin:** Immediately increments `item.receivedMT`, decrements `item.pendingMT`, updates PO status (`Partially Received` or `Completed`), and creates a Master Coil/Sheet `Product`.
  - **Purchase:** Submits `INVENTORY_INWARD` (`mode: 'PO_LINKED'`) to the Approval Queue.
- **Cancellation, Deletion & PDF:** Admin can Cancel (`status: 'Cancelled'`), Delete (`/api/db/delete`), and any role with PO access can download the official **PO PDF** (`generatePurchaseOrderPDF`) once approved.

---

## 7. Sales Management

### 7.1 Module Overview (`src/components/Orders/OrdersView.jsx`, `OrderContext.jsx`)
Manages dealer Sales Orders (SO), customer master auto-pickup, live material availability checks, partial/full Delivery Orders (DO), and dispatch tracking.

### 7.2 Sales Order Creation & Customer Master
- **Customer Master (`src/data/customerMasterData.json`, `models/Customer.js`):** Pre-seeded with **849** customers. Selecting a customer code/name auto-populates `gstNumber`, `billingAddress`, `shippingAddress`, `customerPhone`, `customerEmail`, and `creditPeriodDays` (default 30).
- **Order Creation (`CreateOrderModal.jsx`):**
  - **Admin:** Order is immediately `Approved` and persisted via `/api/db/insert`. Status is `Ready for Dispatch` if `checkMaterialAvailability` passes, else `Pending`.
  - **Sales (non-Admin):** Order is created with `status: 'Pending Approval'`, `approvalStatus: 'Pending Approval'`, and submitted to `approval_orders` (`requestType: 'ORDER'`).
- **Order Editing & Deletion:**
  - Restricted to **Admin** (`EDIT_ORDER`, `DELETE_ORDER`).
  - Backend `/api/db/update` blocks edits on `Rejected` orders (`403 REJECTED_ORDER_EDIT_RESTRICTED`) and blocks non-Admin edits on `Pending Approval` orders (`403 PENDING_APPROVAL_LOCKED`).

### 7.3 Stock Availability, Production Handoff & Dispatch (DO)
- **Live Availability (`checkOrderItemStatus` in `OrderContext.jsx`):**
  - Evaluates each line item against `products` (for Coils) or `getSheetsLedgerStock()` (for Sheets & Slit Coils).
  - Returns item-level status: `Ready for Dispatch`, `Under Processing`, `Pending` (with `shortageMT` / `shortagePcs`), or `Dispatched`.
- **Send to Production (`handleSendToProduction`):**
  - Available to **Admin & Purchase**. Prompts for a mandatory Production Command (`CMD-ORD-...`), writes `pending_production_order` to `localStorage`, and navigates to `planning`.
- **Delivery Order & Dispatch (`DeliveryOrderModal.jsx` → `flagOrderDispatched`):**
  - Available to **Admin & Sales**.
  - Supports **partial or full consignments**: validates `dispatchQty <= availableQty` in `products` / `sheetsLedger`.
  - Deducts stock via `adjustStock(prod.id, -dispatchQty)`, generates `dispatchId` (`DO-...-C1`, `C2`, etc.), records vehicle/driver/E-Way bill details in `order.dispatches[]`, updates `item.dispatchedQty`, transitions order status to `Partially Dispatched` or `Completed`, and persists via `/api/db/update`.
  - Generates **Delivery Order PDF** (`generateDeliveryOrderPDF`), **Sales Order Print** (`SalesOrderPrintModal.jsx`), and **Order QR Gate Pass** (`OrderQRCodeModal.jsx`).
- **Orphaned Component:** `src/components/Orders/InvoiceModal.jsx` (references legacy "IspatSteel Manufacturing Plant Ltd.") is not imported or reachable from any view.

---

## 8. Admin Approval Queue

### 8.1 Architecture (`src/components/Approvals/ApprovalQueueView.jsx`, `models/ApprovalQueue.js`)
The Centralized Admin Approval Queue consolidates all approval-gated requests into MongoDB collection `approval_orders`.

### 8.2 Supported Request Types

| `requestType` | Module | Creator | Initial Status | On Admin Approve | On Admin Reject |
| :--- | :--- | :--- | :--- | :--- | :--- |
| `ORDER` | Sales / Orders | Sales | `PENDING_ADMIN_APPROVAL` | `Order` → `Approved` (`Pending` / `Ready for Dispatch`), removed from `approval_orders` | `Order` → `Cancelled` / `Rejected`, moved to `rejected_orders` |
| `PURCHASE_ORDER` | Purchase Orders | Purchase | `PENDING_ADMIN_APPROVAL` | `PurchaseOrder` → `Approved` (`Issued`), removed from `approval_orders` | `PurchaseOrder` → `Cancelled` / `Rejected`, moved to `rejected_orders` |
| `INVENTORY_INWARD` | Inventory | Purchase | `PENDING_ADMIN_APPROVAL` | Upserts `Product`, updates PO `receivedMT` (if `PO_LINKED`), creates `InwardLog` (+ `SheetsLedger` if Sheet/Slit) | Moved to `rejected_orders`; inventory & PO unchanged |
| `INVENTORY_EDIT` | Inventory | Purchase | `PENDING_ADMIN_APPROVAL` | Updates target `Product` with `proposedData` | Moved to `rejected_orders`; original `Product` unchanged |
| `INVENTORY_DELETE` | Inventory | Purchase | `PENDING_ADMIN_APPROVAL` | Deletes target `Product` from `products` | Moved to `rejected_orders`; original `Product` remains in stock |
| `PRODUCTION_PLAN` | Production Planning | Purchase | `PENDING_ADMIN_APPROVAL` | `ProductionLog` → `Planned` / `Approved`, assigned next `manualRank` in Cutting/Slitting queue | `ProductionLog` → `Rejected`, moved to `rejected_orders` |

### 8.3 Queue Mechanics, Concurrency & State Transitions
- **Auto-Sync (`syncPendingDocsToApprovalQueue`):** When `GET /api/db/approval-queue` is called, the backend scans `Order` and `PurchaseOrder` for any `Pending Approval` documents missing from `approval_orders` and backfills them.
- **Detail Inspection (`OrderDetailsModal.jsx` → `POST /api/db/approval-queue/detail`):** Merges queue `requestData` with live MongoDB document (`liveOrder`) and displays line items, weights, amounts, and resubmission diffs.
- **Atomic Locking (`isProcessing: true`):** Both `/approve` and `/reject` use `ApprovalQueue.findOneAndUpdate({ requestId, status: PENDING_STATUS_QUERY, isProcessing: { $ne: true } }, { $set: { isProcessing: true } })` to prevent concurrent double-approvals or double-rejections. On execution failure, `isProcessing` is reset to `false` so the Admin can retry.
- **Mandatory Rejection Remarks:** `/reject` rejects requests with HTTP `400 MISSING_REJECTION_REMARKS` if `reason` is empty.

```mermaid
stateDiagram-v2
    [*] --> PENDING_ADMIN_APPROVAL: Non-Admin Submits Request
    PENDING_ADMIN_APPROVAL --> ProcessingLock: Admin Clicks Approve/Reject (isProcessing=true)
    ProcessingLock --> Approved_Applied: Business Mutation Succeeds (Deleted from approval_orders)
    ProcessingLock --> Rejected_Moved: Rejection Saved to rejected_orders (Deleted from approval_orders)
    ProcessingLock --> PENDING_ADMIN_APPROVAL: Execution Error (Unlocked for Retry)
    Rejected_Moved --> PENDING_ADMIN_APPROVAL: Requester Corrects & Resubmits (isResubmission=true)
```

---

## 9. Rejected Requests

### 9.1 Purpose and Visibility (`src/components/Approvals/RejectedOrdersView.jsx`, `models/RejectedOrder.js`)
- Accessible **only** to **Admin** and **Purchase** (Sales receives `403 FORBIDDEN` on `/api/db/rejected-orders/*`).
- Displays all rejected requests from MongoDB collection `rejected_orders` (`rejected` and `resubmitted` statuses), with filters by request type, status (`Awaiting Correction` vs `Resubmitted`), IST rejection date, search, and sort order.
- **Information Displayed:** `rejectedId`, `originalRequestId`, `referenceId`, `requestType`, `rejectionRemarks` (highlighted in red banner), `rejectedBy`, `rejectedAt`, `requestedBy`, `revisionNumber`, and `party` / `amount`.

### 9.2 Correct & Resubmit Workflow
1. Requester (Purchase or Admin) opens **Rejected Requests** and clicks **Correct & Resubmit** / **Edit & Resubmit** (or **Review & Resubmit** for `INVENTORY_DELETE`).
2. `RejectedOrdersView` opens the **original module form** pre-populated with `rejectedOrder`:
   - `ORDER` → `CreateOrderModal`
   - `PURCHASE_ORDER` → `CreatePurchaseOrderModal`
   - `INVENTORY_INWARD` → `ReceiveStockModal`
   - `INVENTORY_EDIT` → `ProductModal`
   - `INVENTORY_DELETE` → Dedicated Deletion Review Modal (with optional `resubmitJustification`)
   - `PRODUCTION_PLAN` / other → `EditRejectedOrderModal`
3. User reviews Admin remarks, edits fields, and submits → calls `POST /api/db/rejected-orders/resubmit`.
4. **Backend Execution (`/api/db/rejected-orders/resubmit`):**
   - Atomically locks `RejectedOrder` (`isProcessing: true`).
   - Preserves original `referenceId` (`orderId`, `poNumber`, `sku`), `originalRequestId`, `createdBy`, and `createdAt` (never creates duplicate orders).
   - Appends revision details (`revisedBy`, `revisedAt`, `updatedData`) to `revisionHistory`.
   - Updates original `Order`, `PurchaseOrder`, or `ProductionLog` back to `status: 'Pending Approval'`, `approvalStatus: 'Pending Approval'`.
   - Upserts into `approval_orders` with `isResubmission: true`, `revisionNumber`, `previousRejectionRemarks`, and `previousOrderData` (enabling side-by-side comparison in `ApprovalQueueView`).
   - Marks `RejectedOrder.status = 'resubmitted'` and increments `revisionNumber`.

---

## 10. Production Planning

### 10.1 Plan Creation (`src/components/Planning/PlanningView.jsx`)
- **Actors:** Admin (directly queued as `Planned`) or Purchase (queued as `Pending Approval` → `approval_orders`). Sales has read-only view.
- **Inputs:**
  - Mandatory **Production Command / Directive** (`command`, e.g., `CMD-PLN-2026-003` or `CMD-ORD-...`).
  - **Processing Line:** `Cutting` (CTL Machine 1/3/4) or `Slitting` (Slitting Line 1).
  - **Source Master Coil:** Selected from positive-stock `masterCoils` (`products` where `quantity > 0`), auto-matching thickness/width when linked to a Dealer Order.
  - **Target Steel Grade & Quality** (`targetSteelGrade`, `targetSteelQuality`).
  - **Used Coil Weight:** Either "Same as Master Coil" (full coil) or custom partial weight (`usedCoilWeight` ≤ available coil stock).
  - **Output Rows:** Multi-row `cutSizes` (`cutLength`, `numPieces`, calculated `weight` using steel density `7.85 g/cm³`) or `slitSizes` (`numSlits`, `slitWidth`, `numParts`, `weightPerSlit`, `totalWeight`).
  - **Auto Tail-End Scrap:** If full coil is processed and leftover `< 0.2 MT`, `pendingScrapMT` is auto-calculated.

### 10.2 Priority Queue & Line Separation
- Approved plans enter separate **Cutting Line** and **Slitting Line** queues (`lineViewTab`).
- **Ranking:** Ordered by `manualRank` ascending (assigned sequentially on approval). **Admin** can reorder queued (`Planned`) jobs using Up/Down arrows or rank selector (`POST /api/db/production-jobs/rank`).

### 10.3 Execution Lifecycle & Endpoints

```mermaid
flowchart LR
    Src["Source Master Coil (products)"] --> Plan["Create Production Plan"]
    Plan -->|Purchase| Appr["Admin Approval Queue"]
    Appr -->|Approve| Queue["Priority Queue (Planned)"]
    Plan -->|Admin| Queue
    Queue -->|Start Processing| InProg["In Progress (Coil Deducted Once)"]
    InProg -->|Complete Processing| Comp["Completed (Output & Scrap Recorded)"]
    Comp -->|Add to Stock - Admin| Stocked["Stocked (Finished Goods + Scrap + Ledger + InwardLog)"]
```

1. **Start Processing (`POST /api/db/production-jobs/start`):**
   - **Preconditions:** Role `Admin` or `Worker`; `job.approvalStatus === 'Approved'` and `job.status === 'Planned'`; source coil exists with `quantity >= requiredQty` (0.001 MT tolerance).
   - **Action:** Atomically transitions `ProductionLog` to `In Progress` (`stockDeducted: true`, `startedAt`, `startedBy`) and deducts `usedCoilWeight` from source `Product` **once** (marks `isProcessed = true` if remaining `<= 0.0001`). Records `START_PROCESSING` audit event.
2. **Complete Processing (`POST /api/db/production-jobs/complete`):**
   - **Preconditions:** `job.status === 'In Progress'`; `producedWeightMT > 0`.
   - **Action:** Records `producedWeightMT`, `wastageMT`, `completedAt`, `completedBy`, sets `status: 'Completed'`. Records `COMPLETE_PROCESSING` audit event.
3. **Add to Stock (`POST /api/db/production-jobs/add-to-stock`):**
   - **Preconditions:** `job.status === 'Completed'`; `stockAdded !== true` (atomic lock + `productionOutputKey: "${jobId}::${idx}"` unique sparse index on `Product` prevents duplicate stock on retries).
   - **Action:** Transitions `ProductionLog` to `Stocked` (`stockAdded: true`, `stockedAt`). Inserts finished `Sheets` / `Slit Coils` into `products` (linked via `jobId`, `sourceCoilNo`, `sourceCoilId`), inserts `PRODUCTION` entry in `SheetsLedger`, inserts `PRODUCTION_OUTPUT` in `InwardLog`, and if `wastageMT > 0.0001`, inserts a `Scrap` product (`productionOutputKey: "${jobId}::SCRAP"`). Records `ADD_TO_STOCK` audit event.
4. **Cancel Job (`POST /api/db/production-jobs/cancel`):**
   - Blocked if `stockAdded` or `Stocked`. If `stockDeducted` was true (and not `Completed`), restores `usedCoilWeight` back to source coil `Product`.

---

## 11. Inventory Factory Ledger

### 11.1 Purpose & Implementation (`src/components/Inventory/SheetsStockRegister.jsx`, `GET /api/db/sheets-ledger`)
The Factory Sheets Ledger provides an **IST (`Asia/Kolkata`) daily stock movement register** for **Cut Sheets** and **Slit Coils**, reconciling live warehouse stock with historical production and dispatch transactions.

### 11.2 Reconciliation Formula & Data Sources
For a selected IST date (`date=YYYY-MM-DD`, default today IST) and tab (`Sheets`, `Slit Coils`, `All`), the backend aggregates:
1. **Live Stock (`products`):** Current `quantity` of Sheets and Slit Coils grouped by `(desc, thickness, width, length)`.
2. **Authoritative Movements:** `SheetsLedger` (`INWARD`, `PRODUCTION`, `OUTWARD`, `DISPATCH`, `ADJUSTMENT`), `InwardLog` (`PRODUCTION_OUTPUT` or Sheet/Slit inward), `ProductionLog` (historical `Stocked` jobs not already in `SheetsLedger`), and `Order.dispatches` (deduplicated via `seenMovementKeys`).
3. **Booked Quantities:** Pending undispatched quantities on active `Order`s (applied on `todayIst`).
4. **Daily Balance Calculation:**
   - `closingAtDayEndMT = max(0, liveStockMT - inwardProdAfterMT + dispatchAfterMT)`
   - `openingAtDayStartMT = max(0, closingAtDayEndMT - inwardProdTodayMT + dispatchTodayMT)`
   - `netClosingMT = max(0, openingAtDayStartMT + inwardProdTodayMT - dispatchTodayMT - bookedTodayMT)`
   - Piece counts (`Nos.`) are derived from `singleWtMT = (thickness * width * length * 7.85) / 1e9`.

> [!IMPORTANT]
> The `Manage` column in `SheetsStockRegister.jsx` is locked (`🔒 Protected`). `EditLedgerItemModal.jsx` is imported but no UI button triggers it.

---

## 12. Reports and PDF Generation

### 12.1 Executive Reports Hub (`src/components/Reports/ReportsView.jsx`)
Accessible **only to Admin** (`canViewReports`). Contains **8 tabs**:
1. **FY Top Sold Product (`fy_top_product`):** Financial Year (Apr–Mar) ranking of top-sold items from `orders` and `dailyDispatchLogs`.
2. **Monthly Sales 7-Yr Archive (`monthly_sales_7yr`):** Monthly turnover + 18% GST breakdown with a "Lock & Archive" action. **Note:** `saveMonthTo7YearArchive` in `src/utils/reportsDataHelper.js` persists locked monthly archives to `localStorage` (`inventory_app_monthly_sales_archive_7years_v1`), **not MongoDB**.
3. **Slow vs. Fast Moving Inventory (`slow_fast_inventory`):** Classifies stock velocity using `products` and `inwardLogs`.
4. **Inventory Ageing Schedule (`inventory_ageing`):** Age-bucket breakdown of `products`.
5. **Customer-Wise Sales Analysis (`customer_sales`):** Sales tonnage, value, and order counts per customer.
6. **Daily Operations Audit Report (`daily_report`):** Daily summary of Inward, Production, and Dispatches for a selected date.
7. **Fully Processed Coils Database (`processed_coils`):** Coils marked `isProcessed` or `Processed` with yield and scrap metrics.
8. **Standard PDF Reports Library (`pdf_library`):** Quick download cards for operational PDFs.

### 12.2 All PDF Generators (`src/utils/pdfGenerator.js`)
Using `jspdf` and `jspdf-autotable`, the portal generates **16 distinct PDF documents**:
- **Operational / Transactional PDFs (accessible from respective modules):**
  - `generateInventoryPDF` (Navbar / Inventory `PdfExportModal`)
  - `generateDeliveryOrderPDF` (Orders `DeliveryOrderModal`)
  - `generatePurchaseOrderPDF` (Purchase Orders `PurchaseOrdersView`)
  - `generateSalesOrderPDF` (Dashboard / Orders `SalesOrderPrintModal`)
  - `generatePrintableProductionPlanPDF` (Planning `PrintProductionPlanModal`)
- **Executive / Audit PDFs (Admin-only in `ReportsView`):**
  - `generateDailyProductionPDF`, `generateDailyDispatchPDF`, `generateFulfilledOrdersPDF`, `generateTotalDebtorsPDF`, `generateDailyUnifiedReportPDF`, `generateProcessedCoilsPDF`, `generateFYTopProductsPDF`, `generateMonthlySalesAuditPDF`, `generateSlowFastMovingPDF`, `generateInventoryAgeingPDF`, `generateCustomerWiseSalesPDF`.

---

## 13. Audit Module

### 13.1 Backend Audit Trail (`models/AuditLog.js`, `recordAuditEvent` in `server/dbApiHandler.js`)
- Every persisted mutation in `/api/db/insert`, `/api/db/update`, `/api/db/delete`, `/api/db/approval-queue/submit`, `/approve`, `/reject`, and `/api/db/production-jobs/start`, `/complete`, `/add-to-stock` calls `recordAuditEvent()`.
- **Captured Fields:** `auditId`, `idempotencyKey` (unique sparse index preventing duplicate audit entries on retries), `entityType`, `entityId`, `action` (`CREATE`, `UPDATE`, `DELETE`, `APPROVE`, `REJECT`, `START_PROCESSING`, `COMPLETE_PROCESSING`, `ADD_TO_STOCK`), `performedBy` (`id`, `name`, `email`, `role` from verified session token), `timestamp`, `beforeValues` (sanitized snapshot stripping `password`, `passwordHash`, `__v`), `afterValues`, `relatedIds`, `remarks`.
- **Role-Scoped Retrieval (`GET /api/db/audit-logs`):** Returns up to 300 latest logs:
  - **Admin:** All entity types.
  - **Purchase / Manager:** `Product`, `PurchaseOrder`, `ProductionLog`, `ApprovalQueue`, `RejectedOrder`, `InwardLog`.
  - **Sales:** `Order`, `Customer`, `ApprovalQueue`, `RejectedOrder`.
- **UI Viewer (`src/components/DB/DbStatusModal.jsx`):** Opened via `DbToast` or modal trigger; allows filtering by operation (`INSERT`, `UPDATE`, `DELETE`), entity type, search text, expanding before/after JSON, and exporting logs as JSON.

---

## 14. Database Architecture and Data Flow

### 14.1 MongoDB Collections (`KNSPL`)
The application connects to MongoDB via `models/db.js` (default DB name `KNSPL`) and defines **12 Mongoose models**:

| Collection Name | Mongoose Model | Primary Identifier(s) | Key Relationships |
| :--- | :--- | :--- | :--- |
| `products` | `Product` | `sku` (unique), `coilNo`, `productionOutputKey` (unique sparse) | Linked to `poNumber`/`poId`, `jobId`, `sourceCoilId`/`sourceCoilNo` |
| `orders` | `Order` | `orderId` | References `customerNumber`, line items reference `productId`/`sku`/`coilNo` |
| `purchaseorders` | `PurchaseOrder` | `poNumber` | Vendor procurement; items track `receivedMT` / `pendingMT` |
| `customers` | `Customer` | `customerNumber` / `customerCode` | Master directory (849 seeded from `customerMasterData.json`) |
| `vendors` | `Vendor` | `name` (unique) | Mill supplier directory |
| `sheetsledgers` | `SheetsLedger` | `_id` | Tracks `INWARD`, `OUTWARD`, `PRODUCTION`, `ADJUSTMENT`, `DISPATCH` |
| `productionlogs` | `ProductionLog` | `id` (unique sparse) | References `coilId`/`coilNo`, `linkedOrderId`, `finishedGoods` |
| `inwardlogs` | `InwardLog` | `_id` | References `productId`, `sku`, `coilNo`, `poId` |
| `users` | `User` | `email` (unique) | Secondary auth fallback; `password` (`select: false`) |
| `approval_orders` | `ApprovalQueue` | `requestId` (unique) | `referenceId` + `requestType` + `status` |
| `rejected_orders` | `RejectedOrder` | `rejectedId` (unique) | `originalRequestId`, `referenceId`, `originalDocId` |
| `auditlogs` | `AuditLog` | `auditId` (unique), `idempotencyKey` (unique sparse) | `entityType`, `entityId`, `relatedIds` |

### 14.2 End-to-End Data Flow

```mermaid
flowchart LR
    UI["React Form / Action"] -->|Bearer Token + JSON| API["API Layer (Vite Dev / Standalone / Netlify Fn)"]
    API -->|Verify HMAC Token & Role| Logic["dbApiHandler.js Business Logic & Validation"]
    Logic -->|Mongoose Query/Mutation| DB[("MongoDB (KNSPL)")]
    Logic -->|Sanitized Snapshots| Audit[("auditlogs")]
    DB --> Resp["JSON Response (X-Request-ID)"]
    Resp --> Ctx["DbContext / Domain Contexts"]
    Ctx --> View["UI Tables, Badges, Ledger & PDFs"]
```

### 14.3 `localStorage` & `sessionStorage` Usage
- **Auth Session:** `inventory_app_auth_token_v1`, `inventory_app_is_authenticated_v1`, `inventory_app_user`.
- **UI Preferences & Transient Handoff:** `inventory_app_theme`, `inventory_app_api_base_url`, `inventory_app_mongodb_uri`, `pending_production_order` (temporary handoff from Orders to Planning).
- **Business Data Stored Locally (Gap):** `inventory_app_monthly_sales_archive_7years_v1` in `reportsDataHelper.js` stores locked 7-year monthly sales archives in `localStorage` rather than MongoDB. `sheetsLedger.js` also contains legacy `kashi_nath_steel_deleted_ledger_keys_v1` / `overrides` helpers.

---

## 15. API and Backend Architecture

The backend is implemented framework-agnostically in `server/authHandler.js`, `server/dbApiHandler.js`, and `server/logsHandler.js`, and hosted via:
1. **Vite Dev Middleware** (`server/dbApiPlugin.js`)
2. **Standalone Node.js HTTP Server** (`server/standaloneServer.js` — Render/VPS)
3. **Netlify Serverless Functions** (`netlify/functions/auth-api.mjs`, `netlify/functions/db-api.mjs`)

### 15.1 Endpoint Inventory

| Module | Method & Endpoint | Auth / Role | Purpose |
| :--- | :--- | :--- | :--- |
| **Health** | `GET /api/health`, `/api/health/ready` | Public | Server & MongoDB ping health check |
| **Auth** | `POST /api/auth/login` | Public (Rate-limited) | Verify role/email + password, issue 24h HMAC token |
| **Auth** | `GET /api/auth/session` | Bearer Token | Validate token and return user profile |
| **Auth** | `POST /api/auth/logout` | Public | Acknowledge logout |
| **DB Core** | `GET /api/db/status`, `/api/db` | Public | Return MongoDB connection status & masked URI |
| **DB Core** | `POST /api/db/test` | Public | Test connection against provided or env URI |
| **DB Core** | `GET /api/db/customers` | Public | Fetch customers (auto-seeds from JSON if empty) |
| **DB Core** | `GET /api/db/data` | Bearer Token (`rejectedOrders` Admin/Purchase only) | Hydrate all collections for frontend contexts |
| **DB Core** | `POST /api/db/insert` | Bearer Token (Admin only for `User`, `Order`, `PurchaseOrder`, `Product`, `InwardLog`, `ProductionLog`) | Upsert/create entity + audit log |
| **DB Core** | `POST /api/db/update` | Bearer Token (`Admin` only for `User`, `Product`; blocks `Rejected` & `Pending Approval` orders) | Update entity + audit log |
| **DB Core** | `POST /api/db/delete` | Admin Only | Delete entity + audit log |
| **DB Core** | `POST /api/db/sync-local-to-db` | Bearer Token | Bulk upsert products, orders, POs |
| **DB Core** | `POST /api/db/wipe` | Admin Only (Header + Token) | Transactional wipe of 10 business collections (preserves `User` & `AuditLog`) |
| **Ledger** | `GET /api/db/sheets-ledger` | Bearer Token | Compute IST daily opening, production, dispatch, booked, closing |
| **Approvals** | `GET /api/db/approval-queue/count` | Public | Return count of pending approvals |
| **Approvals** | `GET /api/db/approval-queue` | Bearer Token | Sync & list pending approvals |
| **Approvals** | `POST /api/db/approval-queue/detail` | Bearer Token | Fetch merged queue item + live DB record |
| **Approvals** | `POST /api/db/approval-queue/submit` | Bearer Token | Submit or update pending approval request |
| **Approvals** | `POST /api/db/approval-queue/approve` | Admin Only | Atomically lock, apply business mutation, delete from queue, audit |
| **Approvals** | `POST /api/db/approval-queue/reject` | Admin Only | Atomically lock, require reason, move to `rejected_orders`, audit |
| **Approvals** | `POST /api/db/approval-queue/migrate-local` | Bearer Token | Migrate legacy localStorage pending inwards |
| **Rejected** | `GET /api/db/rejected-orders/count` | Admin / Purchase | Count `rejected` & `resubmitted` records |
| **Rejected** | `GET /api/db/rejected-orders` | Admin / Purchase | Paginated list of rejected requests |
| **Rejected** | `POST /api/db/rejected-orders/detail` | Admin / Purchase | Fetch single rejected record |
| **Rejected** | `POST /api/db/rejected-orders/update` | Admin / Purchase | Save draft edits to rejected request & original doc |
| **Rejected** | `POST /api/db/rejected-orders/resubmit` | Admin / Purchase | Atomically lock, update original doc, re-queue in `approval_orders` |
| **Audit** | `GET /api/db/audit-logs` | Bearer Token (Role-scoped) | Return up to 300 latest `AuditLog` entries |
| **Production** | `POST /api/db/production-jobs/create` | Admin / Purchase | Create plan (Admin → `Planned`; Purchase → `Pending Approval`) |
| **Production** | `POST /api/db/production-jobs/rank` | Admin Only | Persist `manualRank` order for `Planned` jobs |
| **Production** | `POST /api/db/production-jobs/start` | Admin / Worker | Atomic start + single source coil deduction |
| **Production** | `POST /api/db/production-jobs/complete` | Admin / Worker | Record actual `producedWeightMT` & `wastageMT` |
| **Production** | `POST /api/db/production-jobs/add-to-stock` | Admin / Worker | Atomic stock creation (`productionOutputKey`), `SheetsLedger`, `InwardLog` |
| **Production** | `POST /api/db/production-jobs/cancel` | Bearer Token | Cancel non-stocked job & restore coil stock if deducted |
| **Logging** | `POST /api/logs/ingest` | Bearer Token (Dev only, 60 req/min) | Ingest frontend error logs to `logs/development.log` |

---

## 16. Business Rules and Validations

### 16.1 Implemented Rules (Verified in Code)
1. **Non-Negative Stock:** `ProductSchema.quantity` has `min: 0`, and `adjustStock` / `deductStockForProduction` / `start` clamp remaining quantity at `0`.
2. **Approval Gate on Non-Admin Mutations:** `/api/db/insert` blocks non-Admin inserts into `Order`, `PurchaseOrder`, `Product`, `InwardLog`, `ProductionLog` (`403 APPROVAL_REQUIRED`). `/api/db/update` blocks non-Admin edits on `Product`.
3. **Locked & Rejected Order Protection:** `/api/db/update` rejects edits to `Rejected` orders (`403`) and blocks non-Admin edits to `Pending Approval` orders (`403`).
4. **Pending Approval Exclusion:** Pending Purchase Orders and Pending Production Plans are excluded from active PO metrics, inward receiving, and Production Priority Queues until Admin approves.
5. **Production Stock Conservation:** `PlanningView` blocks plan creation if `usedCoilWeight > availableWeight` or `outputWeight > usedCoilWeight`. Backend `/start` blocks if `requiredQty > currentCoilStock + 0.001`.
6. **Single Deduction & Single Stock Creation:** `/start` uses atomic `findOneAndUpdate` on `stockDeducted: { $ne: true }`. `/add-to-stock` uses atomic `findOneAndUpdate` on `stockAdded: { $ne: true }` and `Product.productionOutputKey` unique sparse index.
7. **Auto Tail-End Scrap (< 0.2 MT):** Full-coil production leaving `< 0.2 MT` routes the remainder to `pendingScrapMT` / `Scrap` inventory.
8. **Mandatory Rejection Remarks:** `/api/db/approval-queue/reject` requires a non-empty `reason`.
9. **PO Month-End Expiry:** SAIL and JSW Limited POs expire at the end of the next month; all other vendors expire at the end of the current month.

### 16.2 Inferred / Recommended Rules (Not Currently Enforced in Backend)
- *Recommended:* Backend `/api/db/production-jobs/cancel` should restrict cancellation to `Admin` (currently any authenticated user can call it).
- *Recommended:* Backend `/api/db/update` for `Order` should enforce role-based field restrictions for `Sales` dispatch updates vs `Admin` order edits.
- *Recommended:* `GET /api/db/approval-queue` should be restricted to `Admin` (or scoped to `requestedBy.id` for non-Admins).

---

## 17. Notifications, Loading States and Error Handling

- **Toasts (`DbToast.jsx` via `DbContext.showToast`):** Auto-dismissing (4.5s) notifications for `create`, `update`, `delete`, `success`, `info`, `warning`, `error`.
- **Global Error Boundary (`ErrorBoundary.jsx`):** Catches React render crashes.
- **API Client (`safeFetchJson` in `src/utils/api.js`):** Attaches `X-Request-ID`, detects non-JSON/HTML responses (e.g., 404 SPA fallback), logs failures to `/api/logs/ingest` (in dev), and surfaces `Request ID` in error messages.
- **Loading & Empty States:** `isDbLoading` in `DbContext`, `isLoading` in `ApprovalQueueView`, `RejectedOrdersView`, and `SheetsStockRegister` render spinners (`Loader2`) and retry buttons on error.
- **Session Expiry:** `401` on `/api/auth/session` clears local auth state and returns user to `LoginView`. (Note: `401` responses on `/api/db/*` endpoints do not automatically trigger `logout()`).

---

## 18. Non-Functional Requirements

- **Security:** HMAC-SHA256 signed session tokens (24h TTL), `bcryptjs` password hashing, production login rate-limiting (5 attempts / 15 min), CORS origin allowlist (`ALLOWED_ORIGIN`), and security headers (`X-Content-Type-Options: nosniff`, `X-Frame-Options: SAMEORIGIN`).
- **Reliability & Concurrency:** MongoDB connection caching for serverless (`models/db.js`), atomic `findOneAndUpdate` locks (`isProcessing`, `stockDeducted`, `stockAdded`), and idempotency keys (`productionOutputKey`, `AuditLog.idempotencyKey`).
- **Logging:** Structured file logging (`server/logger.js`) with sensitive data redaction (URIs, Bearer tokens, passwords) and 10MB / 5-file rotation in `logs/`.
- **Responsive Design:** Mobile drawer sidebar (`isMobileSidebarOpen`), responsive CSS (`InventoryResponsive.css`, `ApprovalQueueView.css`), and Dark/Light theme support.
- **Proposed Targets (Not measured in codebase):** API P95 response time `< 500ms`, automated MongoDB Atlas daily backups, and automated E2E regression suite.

---

## 19. End-to-End Business Workflows

1. **Purchase Order Creation & Approval:** Purchase submits PO → `ApprovalQueue` (`PURCHASE_ORDER`) → Admin reviews in `ApprovalQueueView` → `/approve` sets `PurchaseOrder.status = 'Issued'`, deletes queue item, writes `AuditLog`.
2. **Sales Order Creation & Approval:** Sales submits SO → `ApprovalQueue` (`ORDER`) → Admin approves → `/approve` sets `Order.approvalStatus = 'Approved'`, `status = 'Pending'` (or `'Ready for Dispatch'`).
3. **Inventory Creation & Modification:** Admin receives inward directly (`Product` + `InwardLog`). Purchase submits `INVENTORY_INWARD` or `INVENTORY_EDIT` / `INVENTORY_DELETE` → original `Product` unchanged until Admin approves.
4. **Rejected Request Correction & Resubmission:** Admin rejects with remarks → `RejectedOrder` created, `ApprovalQueue` item deleted → Purchase opens `RejectedOrdersView`, edits in original modal → `/resubmit` updates original doc, re-queues in `ApprovalQueue` with `isResubmission: true`, marks `RejectedOrder` as `resubmitted`.
5. **Production Planning, Execution & Stock Addition:** Purchase creates Plan → Admin approves → Priority Queue (`Planned`) → `/start` deducts Master Coil once (`In Progress`) → `/complete` records actual output & wastage (`Completed`) → Admin clicks **Add to Stock** (`/add-to-stock`) → creates finished `Product`s + `Scrap` + `SheetsLedger` + `InwardLog` (`Stocked`).
6. **Daily Factory Ledger Reconciliation:** `SheetsStockRegister` calls `GET /api/db/sheets-ledger?date=YYYY-MM-DD` → backend rolls back post-date movements from live `Product` stock to compute exact IST Opening, Production, Dispatch, Booked, and Closing balances.
7. **PDF Report Generation & Audit Trail:** Admin selects report in `ReportsView` → `pdfGenerator.js` renders PDF client-side via `jsPDF`. Every backend mutation writes `beforeValues`/`afterValues` to `auditlogs`.

---

## 20. Gaps, Risks and Recommendations

### Critical Issues
1. **Hardcoded Client-Side Auth Fallback (`src/context/AuthContext.jsx` lines 218–270):** If `/api/auth/login` fails, the frontend validates hardcoded plaintext passwords in browser JS and issues an unsigned `knspl-session-...` token. **Recommendation:** Remove client-side password validation and require live backend authentication.
2. **Missing Backend Authorization on Several Endpoints (`server/dbApiHandler.js`):**
   - `POST /api/db/production-jobs/cancel` has no role check (any authenticated user, including Sales, can cancel a production job).
   - `GET /api/db/approval-queue` and `GET /api/db/data` return all pending approvals, `purchaseOrders`, and `productionLogs` to `Sales` users, even though UI hides them.
   - `POST /api/db/sync-local-to-db` allows any authenticated user to bulk-upsert `Product`, `Order`, and `PurchaseOrder` without Admin approval.
3. **Missing Endpoint `POST /api/db/save-uri`:** `DbContext.jsx` (`saveMongoUri`) calls `/api/db/save-uri`, which does not exist in `server/dbApiHandler.js`.

### High-Priority Issues
4. **7-Year Monthly Sales Archive Stored in `localStorage` (`src/utils/reportsDataHelper.js`):** Statutory monthly archives (`inventory_app_monthly_sales_archive_7years_v1`) are stored only in the browser's `localStorage` and are lost if browser data is cleared. **Recommendation:** Persist to a MongoDB `monthly_archives` collection.
5. **Client-Side Order/PO Mutations Outside Central Queue:** `OrderContext.flagOrderDispatched` and `PurchaseOrderContext.receivePOItemStock` (for Admin) perform multiple sequential client-side state updates and `/api/db/update` calls rather than a single atomic backend transaction endpoint.
6. **Auto-Wipe Key in `src/App.jsx` (lines 173–179):** On first load when `kashi_nath_wiped_for_testing_v1` is absent in `localStorage`, `clearAllAppData()` clears `localStorage` (including auth keys if any) and reloads the page.

### Medium-Priority Improvements
7. **Orphaned / Unconnected UI Components:**
   - `src/components/Orders/InvoiceModal.jsx` (legacy "IspatSteel" branding) is unused.
   - `src/components/Inventory/StockAdjustModal.jsx` and `EditLedgerItemModal.jsx` are imported but disabled (`canAdjustStock = false`, `🔒 Protected`).
   - `src/components/DB/DbStatusBadge.jsx` is unused.
8. **Backend `approve` vs `OrderContext.approveOrder` Stock Deduction:** When `approveOrder` runs in `OrderContext.jsx` (lines 661–672), it calls `deductStockForProduction` in frontend state if `item.coilId` is set, whereas the backend `/api/db/approval-queue/approve` does not deduct coil stock on Order approval.
9. **No Automated Test Suite:** `package.json` has `oxlint` but no unit/integration test runner (e.g., Vitest/Jest) for business rules.

### Low-Priority Improvements
10. **Role Naming Consistency:** Standardize legacy role names (`Manager`, `Worker`, `Viewer`, `Inventory Manager`, `Sales Staff`) across `models/User.js`, `AuthContext.jsx`, and `dbApiHandler.js` (`Worker` vs `Sales`).
11. **Session Expiry Handling on `/api/db/*`:** Automatically trigger `logout()` and redirect to `LoginView` if any `/api/db/*` call returns `401 UNAUTHORIZED`.
