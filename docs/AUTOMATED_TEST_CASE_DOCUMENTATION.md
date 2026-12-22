# Automated Test Case Documentation — Kashi Nath Steels Portal

**Official Testing Reference**  
**Repository:** `inventory-order-app` (Kashi Nath Steels ERP Portal)  
**Test Frameworks:** Vitest `v5.1.2` + Supertest `v7.3.2` + MongoMemoryServer `v12.0.0` + Playwright `v1.66.0`  
**Isolated Test Database:** `KNSPL_TESTING` (Production `KNSPL` is strictly protected and never accessed)

---

## Table of Contents

1. [Testing Framework & Architecture Overview](#1-testing-framework--architecture-overview)
2. [Database Safety & Isolation (`KNSPL` vs `KNSPL_TESTING`)](#2-database-safety--isolation-knspl-vs-knspl_testing)
3. [Test Execution Process & CI/CD Pipeline](#3-test-execution-process--cicd-pipeline)
4. [Application Module Cross-Reference](#4-application-module-cross-reference)
5. [Test Coverage Matrix](#5-test-coverage-matrix)
6. [Detailed Test Case Catalog](#6-detailed-test-case-catalog)
   - [6.1 Unit Tests (`UNIT-001` to `UNIT-016`)](#61-unit-tests-unit-001-to-unit-016)
   - [6.2 Integration Tests (`INT-001` to `INT-012`)](#62-integration-tests-int-001-to-int-012)
   - [6.3 Regression Tests (`REG-001` to `REG-005`)](#63-regression-tests-reg-001-to-reg-005)
   - [6.4 End-to-End Browser Tests (`E2E-001` to `E2E-010`)](#64-end-to-end-browser-tests-e2e-001-to-e2e-010)
7. [Test Execution Results](#7-test-execution-results)
8. [Recommended Additional Test Cases](#8-recommended-additional-test-cases)

---

## 1. Testing Framework & Architecture Overview

The automated testing suite is organized under `tests/` and configured through `vitest.config.js` and `playwright.config.js`.

### 1.1 Directory & File Inventory

| File Path | Purpose |
|---|---|
| `vitest.config.js` | Configures Vitest (`node` environment, `fileParallelism: false`, `testTimeout: 30000`, `hookTimeout: 60000`, `verbose` reporter) for `tests/unit`, `tests/integration`, and `tests/regression`. Excludes `tests/e2e/**`. |
| `playwright.config.js` | Configures Playwright (`headless: true`, `workers: 1`, `1440×900` viewport, `45000ms` timeout, `list` + `html` reporters, `only-on-failure` screenshots, `retain-on-failure` traces) and boots `tests/helpers/e2eServer.mjs` on `http://127.0.0.1:5188`. |
| `.github/workflows/ci.yml` | GitHub Actions CI pipeline running lint, unit, integration, regression, Playwright E2E, Vite production build, and Node syntax checks. |
| `tests/helpers/dbGuard.js` | Enforces `KNSPL` production URI rejection and manages `MongoMemoryServer` (`KNSPL_TESTING`) lifecycle and collection cleanup. |
| `tests/helpers/testApp.js` | Creates a Supertest-compatible Node HTTP server wrapping the real `handleAuthRequest`, `handleDbApiRequest`, and `/api/health` endpoints. |
| `tests/helpers/authHelpers.js` | Defines `TEST_CREDENTIALS` (`Admin`, `Purchase`, `Sales`) and provides `apiLogin`, `uiLogin`, and `uiLogout` helpers. |
| `tests/helpers/fixtures.js` | Provides deterministic fixture builders and DB seeders (`buildMasterCoilFixture`, `buildSlitCoilFixture`, `seedCoil`, `seedSlitCoil`, `buildProductionPlanPayload`). |
| `tests/helpers/e2eServer.mjs` | Boots Vite middleware + isolated `KNSPL_TESTING` MongoDB + seeded E2E coils (`K-E2E-101`, `SL-E2E-201`) + read-only `/api/test/verify-db` inspection endpoint. |
| `tests/unit/calculations.test.js` | **13** unit tests for DB guard, steel weight/valuation/dimensions, product classification, IST date mapping, and priority ranking. |
| `tests/unit/pdf-validation.test.js` | **3** unit tests validating `jsPDF`/`autoTable` outputs against persisted MongoDB-shaped records. |
| `tests/integration/auth-and-approvals.test.js` | **5** API integration tests for Auth, RBAC, Admin/Purchase inventory edits, and PO approval/rejection/resubmission. |
| `tests/integration/production-ledger-audit.test.js` | **2** API integration tests for full Production Planning (`Cutting` & `CTL`), stock deduction, source coil rate inheritance, Factory Ledger, and Audit Logs. |
| `tests/integration/inventory-and-resilience.test.js` | **5** API integration tests for Inventory Delete approvals, concurrent `Start Processing`, Factory Ledger CTL reconciliation, `401`/invalid-transition handling, and RBAC matrix. |
| `tests/regression/critical-regressions.test.js` | **5** regression tests guarding against previously resolved defects. |
| `tests/e2e/auth-and-workflows.spec.js` | **4** Playwright tests for Auth, session reload, logout hash cleanup, role routing, and main ERP screens. |
| `tests/e2e/po-inventory-production.spec.js` | **2** Playwright tests for full browser-to-MongoDB PO lifecycle and Production Planning execution lifecycle. |
| `tests/e2e/resilience-and-rbac.spec.js` | **4** Playwright tests for `500` API error, slow network (`1200ms`), `401` session expiration, and browser RBAC route guards. |

---

## 2. Database Safety & Isolation (`KNSPL` vs `KNSPL_TESTING`)

The testing framework enforces strict isolation so that **production database `KNSPL` is never read, modified, or dropped**:

1. **URI Validation Guard (`assertSafeTestUri` in `tests/helpers/dbGuard.js`)**:
   - Uses `extractDbNameFromUri(uri)` to parse the target database name from `mongodb://` or `mongodb+srv://` URIs.
   - Throws `[TEST SAFETY ABORT]` immediately if the database name is empty/missing or equals `KNSPL` (case-insensitive).
   - Accepts only isolated test databases such as `KNSPL_TESTING`.
2. **In-Memory MongoDB Initialization (`startIsolatedTestDb`)**:
   - By default, spins up an ephemeral `MongoMemoryServer` instance configured with `dbName: 'KNSPL_TESTING'`.
   - Overrides `process.env.MONGODB_URI` and `process.env.MONGO_URI` with the in-memory URI and sets `process.env.NODE_ENV = 'test'`.
   - Verifies `mongoose.connection.name !== 'KNSPL'` after connecting; if it ever resolves to `KNSPL`, disconnects immediately and throws `[TEST SAFETY ABORT]`.
3. **Seeding & Cleanup (`clearTestDb`, `stopIsolatedTestDb`)**:
   - Integration and regression suites call `clearTestDb()` in `beforeEach()`, which checks `mongoose.connection.name !== 'KNSPL'` before calling `deleteMany({})` on all in-memory collections.
   - E2E tests boot `tests/helpers/e2eServer.mjs`, which starts a fresh `MongoMemoryServer` (`KNSPL_TESTING`), seeds two isolated test coils (`K-E2E-101` and `SL-E2E-201`), and shuts down cleanly on exit.
4. **Suite-by-Suite Database Usage**:
   - **Unit Tests (`tests/unit/*.test.js`)**: Pure in-memory/mocked execution; **do not** connect to MongoDB.
   - **Integration Tests (`tests/integration/*.test.js`)**: Use `MongoMemoryServer` (`KNSPL_TESTING`) via `startIsolatedTestDb()`.
   - **Regression Tests (`tests/regression/*.test.js`)**: Use `MongoMemoryServer` (`KNSPL_TESTING`) via `startIsolatedTestDb()`.
   - **E2E Tests (`tests/e2e/*.spec.js`)**: Use `MongoMemoryServer` (`KNSPL_TESTING`) via `tests/helpers/e2eServer.mjs`.

---

## 3. Test Execution Process & CI/CD Pipeline

### 3.1 Package Scripts (`package.json`)

| Command | Scope & Behavior |
|---|---|
| `npm test` | Runs `vitest run` — executes all 6 Vitest files (`unit`, `integration`, `regression`) sequentially (`fileParallelism: false`) with verbose output. |
| `npm run test:unit` | Runs `vitest run tests/unit` — executes the 16 unit tests (no DB required). |
| `npm run test:integration` | Runs `vitest run tests/integration` — executes the 12 API integration tests against `KNSPL_TESTING`. |
| `npm run test:regression` | Runs `vitest run tests/regression` — executes the 5 critical regression tests against `KNSPL_TESTING`. |
| `npm run test:e2e` | Runs `playwright test` — starts `e2eServer.mjs` on port `5188` and runs all 10 browser tests in headless Chromium. |
| `npm run test:all` | Runs `npm run test && npm run test:e2e` — executes all 43 automated tests across Vitest and Playwright. |

### 3.2 Running & Inspecting Tests Locally

- **Run a single Vitest file or test by name:**
  ```bash
  npx vitest run tests/unit/pdf-validation.test.js
  npx vitest run -t "handles concurrent Start Processing"
  ```
- **Run a single Playwright spec or inspect failures:**
  ```bash
  npx playwright test tests/e2e/po-inventory-production.spec.js
  npx playwright show-report
  ```
  Playwright retains screenshots (`only-on-failure`) and traces (`retain-on-failure`) inside `test-results/` and generates an interactive HTML report in `playwright-report/`.

### 3.3 GitHub Actions CI Pipeline (`.github/workflows/ci.yml`)

- **Triggers:** `push` to `staging`; `pull_request` targeting `main` or `staging`.
- **Environment:** `ubuntu-latest`, Node.js `22`, `NODE_ENV: test`.
- **Execution Order:**
  1. `npm ci`
  2. `npx oxlint models/ server/ src/utils/ src/context/ tests/ --quiet`
  3. `npm run test:unit`
  4. `npm run test:integration`
  5. `npm run test:regression`
  6. `npx playwright install --with-deps chromium`
  7. `npm run test:e2e`
  8. `npm run build`
  9. `node --check server/standaloneServer.js && node --check server/dbApiHandler.js`
  10. Uploads `playwright-report/` as an artifact (`if: always()`, retained 14 days) so CI test reports can be downloaded from the GitHub Actions run summary even on failure.

---

## 4. Application Module Cross-Reference

| Application Module | Associated Test Case IDs |
|---|---|
| **Authentication & Session Management** | `INT-001`, `INT-002`, `INT-011`, `E2E-001`, `E2E-002`, `E2E-003`, `E2E-009` |
| **Role-Based Access Control (RBAC)** | `INT-002`, `INT-012`, `E2E-003`, `E2E-010` |
| **Inventory Management** | `UNIT-010`, `UNIT-011`, `INT-003`, `INT-004`, `INT-008`, `REG-002`, `E2E-004`, `E2E-008` |
| **Purchase Orders** | `INT-005`, `E2E-005`, `E2E-007` |
| **Sales Orders** | *(No automated tests implemented)* |
| **Admin Approval Queue** | `INT-004`, `INT-005`, `INT-006`, `INT-008`, `INT-012`, `REG-001`, `E2E-005`, `E2E-006`, `E2E-007` |
| **Rejected Requests & Resubmission** | `INT-005`, `INT-008`, `REG-001`, `E2E-005` |
| **Production Planning** | `UNIT-013`, `INT-006`, `INT-007`, `INT-011`, `INT-012`, `E2E-004`, `E2E-006` |
| **Cutting Line & Slitting Line** | `UNIT-013`, `INT-006`, `INT-007`, `E2E-004`, `E2E-006` |
| **CTL (Cut to Length)** | `UNIT-016`, `INT-007`, `INT-010`, `E2E-004` |
| **Sheets Production** | `UNIT-004`, `UNIT-008`, `INT-006`, `REG-003`, `REG-004`, `REG-005`, `E2E-006` |
| **Stock Weight & Valuation** | `UNIT-004`, `UNIT-005`, `UNIT-006`, `UNIT-007`, `UNIT-008`, `UNIT-009`, `INT-006`, `INT-007`, `REG-005`, `E2E-006` |
| **Factory Ledger** | `INT-006`, `INT-007`, `INT-010`, `REG-003`, `REG-004`, `E2E-004`, `E2E-006` |
| **Reports & PDF Generation** | `UNIT-014`, `UNIT-015`, `UNIT-016`, `REG-005`, `E2E-002`, `E2E-004`, `E2E-010` |
| **Audit Logs** | `INT-003`, `INT-006`, `INT-009`, `INT-011`, `REG-003`, `E2E-009` |
| **Database Safety** | `UNIT-001`, `UNIT-002`, `UNIT-003` |
| **Date & Time Handling (IST)** | `UNIT-012`, `INT-010`, `REG-004` |
| **Concurrency & Duplicate Prevention** | `INT-009`, `REG-003`, `REG-004` |
| **Resilience & Error Handling** | `INT-011`, `E2E-007`, `E2E-008`, `E2E-009` |

---

## 5. Test Coverage Matrix

Counts below reflect the **primary category** of each of the **43** tests in the repository (a test may exercise multiple modules, so module-level notes explain coverage depth).

| Application Module | Unit Tests | Integration Tests | Regression Tests | E2E Tests | Coverage Status |
|---|---:|---:|---:|---:|---|
| **Database Safety** | 3 | 0 | 0 | 0 | **Tested** (guard enforced in all integration/E2E runs) |
| **Authentication & Session Management** | 0 | 3 | 0 | 4 | **Tested** |
| **Role-Based Access Control (RBAC)** | 0 | 2 | 0 | 2 | **Tested** |
| **Inventory Management** | 2 | 3 | 1 | 2 | **Partially Tested** *(API CRUD & delete approval tested; browser Inventory Edit/Delete modals & ReceiveStock/StockAdjust modals not covered in E2E)* |
| **Purchase Orders** | 0 | 1 | 0 | 2 | **Partially Tested** *(Create/Reject/Resubmit/Approve tested; Receive PO Stock into Inventory & PO PDF export not covered)* |
| **Sales Orders** | 0 | 0 | 0 | 0 | **Not Covered** *(CreateOrder, DeliveryOrder, InvoiceModal, SalesOrderPrintModal, dispatch stock deduction)* |
| **Admin Approval Queue** | 0 | 4 | 1 | 3 | **Tested** |
| **Rejected Requests & Resubmission** | 0 | 2 | 1 | 1 | **Partially Tested** *(PO & Production Plan rejections tested; Inventory Edit/Delete resubmission via browser UI not covered)* |
| **Production Planning** | 1 | 3 | 1 | 2 | **Partially Tested** *(Creation, approval, execution tested; Priority Queue Move Up/Down & rank dropdown UI persistence not covered in E2E)* |
| **Cutting Line & Slitting Line** | 1 | 2 | 0 | 2 | **Partially Tested** *(Cutting E2E & CTL API tested; full Slitting Line -> Slit Coils creation E2E not covered)* |
| **CTL (Cut to Length)** | 1 | 2 | 0 | 1 | **Partially Tested** *(API lifecycle & Slit Coils CTL button covered; full browser CTL execution from Slit Coils modal not covered)* |
| **Sheets Production** | 2 | 1 | 3 | 1 | **Tested** |
| **Stock Weight & Valuation** | 6 | 2 | 1 | 1 | **Tested** |
| **Factory Ledger** | 0 | 3 | 2 | 2 | **Tested** |
| **Reports & PDF Generation** | 3 | 0 | 1 | 2 | **Partially Tested** *(Mocked jsPDF payload validation + Reports UI navigation covered; actual browser PDF download trigger & date-range report filters not tested)* |
| **Audit Logs** | 0 | 4 | 1 | 1 | **Partially Tested** *(API audit logging & negative audit tests covered; Audit Module UI table rendering/filtering not covered in E2E)* |
| **Date & Time Handling (IST)** | 1 | 1 | 1 | 0 | **Tested** |
| **Concurrency & Duplicate Prevention** | 0 | 1 | 2 | 0 | **Tested** |
| **Resilience & Error Handling** | 0 | 1 | 0 | 3 | **Partially Tested** *(500, 401, slow network covered; offline/network-abort & modal error toast display not covered)* |

---

## 6. Detailed Test Case Catalog

### 6.1 Unit Tests (`UNIT-001` to `UNIT-016`)

#### File: `tests/unit/calculations.test.js` (13 Tests)

##### `UNIT-001` — `extracts database name from MongoDB SRV and standard URIs`
- **Category:** Unit | **File:** `tests/unit/calculations.test.js` | **Module:** Database Safety
- **Objective:** Verify that `extractDbNameFromUri` accurately parses database names from both `mongodb+srv://` and standard `mongodb://` connection strings.
- **Preconditions & Test Data:** Sample SRV URI targeting `KNSPL` and standard URI targeting `KNSPL_TESTING`.
- **Execution Steps:** Call `extractDbNameFromUri` with both URIs.
- **Expected Result:** Returns `'KNSPL'` and `'KNSPL_TESTING'`, respectively.
- **Actual Assertions:** `expect(...).toBe('KNSPL')` and `expect(...).toBe('KNSPL_TESTING')`.
- **Database Impact:** None (pure string parsing).
- **Business Risk Addressed:** Prevents misparsing of Atlas SRV URIs that could allow tests to bypass database safety checks.
- **Dependencies/Helpers:** `extractDbNameFromUri` (`tests/helpers/dbGuard.js`).

##### `UNIT-002` — `rejects production database URI (KNSPL) and empty URIs`
- **Category:** Unit | **File:** `tests/unit/calculations.test.js` | **Module:** Database Safety
- **Objective:** Ensure `assertSafeTestUri` throws an abort error whenever a URI points to production `KNSPL` or is empty.
- **Preconditions & Test Data:** SRV URI with `/KNSPL` and empty string `''`.
- **Execution Steps:** Invoke `assertSafeTestUri` with both unsafe inputs inside `expect(() => ...)`.
- **Expected Result:** Both calls throw an error.
- **Actual Assertions:** `.toThrow(/KNSPL/)` and `.toThrow(/TEST SAFETY ABORT/)`.
- **Database Impact:** None.
- **Business Risk Addressed:** Protects live production data in `KNSPL` from accidental test execution or cleanup wipes.
- **Dependencies/Helpers:** `assertSafeTestUri` (`tests/helpers/dbGuard.js`).

##### `UNIT-003` — `allows isolated test database URIs (KNSPL_TESTING)`
- **Category:** Unit | **File:** `tests/unit/calculations.test.js` | **Module:** Database Safety
- **Objective:** Verify that valid isolated test URIs targeting `KNSPL_TESTING` pass the safety guard.
- **Preconditions & Test Data:** `mongodb://127.0.0.1:27017/KNSPL_TESTING`.
- **Execution Steps:** Call `assertSafeTestUri` with the test URI.
- **Expected Result:** Does not throw.
- **Actual Assertions:** `expect(() => assertSafeTestUri(...)).not.toThrow()`.
- **Database Impact:** None.
- **Business Risk Addressed:** Ensures legitimate test suites can boot against `KNSPL_TESTING`.
- **Dependencies/Helpers:** `assertSafeTestUri` (`tests/helpers/dbGuard.js`).

##### `UNIT-004` — `calculates single sheet weight in MT using 7.85 g/cm3 density`
- **Category:** Unit | **File:** `tests/unit/calculations.test.js` | **Module:** Stock Weight & Valuation / Sheets Production
- **Objective:** Confirm theoretical steel sheet weight calculation using `thickness × width × length × 7.85 / 1e9`.
- **Preconditions & Test Data:** Dimensions `'3.0'` mm × `'1250'` mm × `'2500'` mm.
- **Execution Steps:** Call `calculateSingleSheetWeightMT('3.0', '1250', '2500')`.
- **Expected Result:** Returns `0.07359375` MT.
- **Actual Assertions:** `expect(wt).toBeCloseTo(0.07359375, 8)`.
- **Database Impact:** None.
- **Business Risk Addressed:** Prevents inaccurate tonnage calculations in production planning and Factory Ledger.
- **Dependencies/Helpers:** `calculateSingleSheetWeightMT` (`src/utils/sheetsLedger.js`).

##### `UNIT-005` — `returns 0 for zero, negative, or non-numeric dimensions`
- **Category:** Unit | **File:** `tests/unit/calculations.test.js` | **Module:** Stock Weight & Valuation
- **Objective:** Verify invalid or zero dimensions safely return `0` instead of `NaN` or negative weights.
- **Preconditions & Test Data:** Inputs `(0, 1250, 2500)`, `(-2, 1250, 2500)`, `('abc', '1250', '2500')`.
- **Execution Steps:** Call `calculateSingleSheetWeightMT` for each invalid case.
- **Expected Result:** All return `0`.
- **Actual Assertions:** Three `expect(...).toBe(0)` assertions.
- **Database Impact:** None.
- **Business Risk Addressed:** Prevents `NaN` corruption in stock balances and PDF reports.
- **Dependencies/Helpers:** `calculateSingleSheetWeightMT` (`src/utils/sheetsLedger.js`).

##### `UNIT-006` — `cleans dimension strings consistently`
- **Category:** Unit | **File:** `tests/unit/calculations.test.js` | **Module:** Stock Weight & Valuation
- **Objective:** Verify `cleanDim` strips `'mm'` suffixes, trims whitespace, and handles `null`.
- **Preconditions & Test Data:** `'3.0mm'`, `' 1250 mm '`, `null`.
- **Execution Steps:** Call `cleanDim` on each input.
- **Expected Result:** `'3.0'`, `'1250'`, and `''`.
- **Actual Assertions:** `expect(...).toBe('3.0')`, `.toBe('1250')`, `.toBe('')`.
- **Database Impact:** None.
- **Business Risk Addressed:** Ensures uniform SKU generation and dimension parsing across forms and reports.
- **Dependencies/Helpers:** `cleanDim` (`src/utils/formatters.js`).

##### `UNIT-007` — `normalizes material descriptions and infers material types from grades`
- **Category:** Unit | **File:** `tests/unit/calculations.test.js` | **Module:** Stock Weight & Valuation / Inventory
- **Objective:** Verify grade-to-material inference (including `IS 3502` → `Chequered HR Coil`) and Factory Ledger material normalization.
- **Preconditions & Test Data:** Grades `'IS 3502'`, `'IS 2062 E250BR'`, and Slit/CRCA descriptions.
- **Execution Steps:** Call `inferMaterialTypeFromGrade` and `normalizeMaterialDesc`.
- **Expected Result:** Maps to `'Chequered HR Coil'`, `'Hot Rolled (HR)'`, `'SLIT COIL'`, and `'CRCA SHEET'`.
- **Actual Assertions:** Four strict `toBe` equality checks.
- **Database Impact:** None.
- **Business Risk Addressed:** Prevents misclassified steel qualities in Factory Ledger tabs and inventory filters.
- **Dependencies/Helpers:** `inferMaterialTypeFromGrade` (`src/utils/formatters.js`), `normalizeMaterialDesc` (`src/utils/sheetsLedger.js`).

##### `UNIT-008` — `generates canonical SKU including CHQ for Chequered HR Coil`
- **Category:** Unit | **File:** `tests/unit/calculations.test.js` | **Module:** Sheets Production / Inventory
- **Objective:** Verify SKU generation encodes `CHQ` and thickness for `Chequered HR Coil` sheets.
- **Preconditions & Test Data:** `{ orderType: 'Sheets', materialType: 'Chequered HR Coil', thickness: '4.0', width: '1250', length: '2500' }`.
- **Execution Steps:** Call `getOrderLineItemSKU(item)`.
- **Expected Result:** Resulting SKU contains `'CHQ'` and `'4.0'`.
- **Actual Assertions:** `expect(sku).toContain('CHQ')` and `expect(sku).toContain('4.0')`.
- **Database Impact:** None.
- **Business Risk Addressed:** Prevents SKU collisions between Chequered HR sheets and standard HR sheets.
- **Dependencies/Helpers:** `getOrderLineItemSKU` (`src/utils/formatters.js`).

##### `UNIT-009` — `computes stock valuation from persisted quantity (MT) and unitPrice (INR/MT)`
- **Category:** Unit | **File:** `tests/unit/calculations.test.js` | **Module:** Stock Weight & Valuation
- **Objective:** Validate rounded INR valuation calculation (`Math.round(qtyMT * unitPrice)`).
- **Preconditions & Test Data:** `qtyMT = 9.772`, `sourceCoilRatePerMT = 72000`.
- **Execution Steps:** Compute `Math.round(9.772 * 72000)`.
- **Expected Result:** `703584`.
- **Actual Assertions:** `expect(valuation).toBe(703584)`.
- **Database Impact:** None.
- **Business Risk Addressed:** Ensures consistent rupee valuation rounding across Inventory and Reports.
- **Dependencies/Helpers:** Standard arithmetic check.

##### `UNIT-010` — `classifies Master Coils, Slit Coils, Sheets, and Scrap distinctly`
- **Category:** Unit | **File:** `tests/unit/calculations.test.js` | **Module:** Inventory Management
- **Objective:** Confirm product classification helpers mutually distinguish Master Coils, Slit Coils, Sheets, and Scrap.
- **Preconditions & Test Data:** Four fixture objects representing each category.
- **Execution Steps:** Invoke `isMasterCoil`, `isSlitCoil`, `isSheet`, and `isScrap`.
- **Expected Result:** Each helper returns `true` only for its matching category (`isMasterCoil(slit)` is `false`).
- **Actual Assertions:** Five boolean assertions (`toBe(true)` / `toBe(false)`).
- **Database Impact:** None.
- **Business Risk Addressed:** Prevents Slit Coils from appearing as Master Coils in planning or inventory tabs.
- **Dependencies/Helpers:** `isMasterCoil`, `isSlitCoil`, `isSheet`, `isScrap` (`src/utils/formatters.js`).

##### `UNIT-011` — `computes stock status thresholds accurately`
- **Category:** Unit | **File:** `tests/unit/calculations.test.js` | **Module:** Inventory Management
- **Objective:** Verify `getStockStatus(quantity, minThreshold)` classifies Out of Stock, Low Stock, and In Stock accurately.
- **Preconditions & Test Data:** `(0, 5)`, `(3, 5)`, `(10, 5)`.
- **Execution Steps:** Call `getStockStatus` for each pair.
- **Expected Result:** `'Out of Stock'`, `'Low Stock'`, `'In Stock'`.
- **Actual Assertions:** Three `.label` `toBe(...)` checks.
- **Database Impact:** None.
- **Business Risk Addressed:** Ensures low-stock alerts trigger accurately when coil stock drops below minimum threshold.
- **Dependencies/Helpers:** `getStockStatus` (`src/utils/formatters.js`).

##### `UNIT-012` — `maps late-night IST timestamps (18:30 UTC = 00:00 next day IST) to the correct IST date`
- **Category:** Unit | **File:** `tests/unit/calculations.test.js` | **Module:** Date & Time Handling (IST)
- **Objective:** Verify `Asia/Kolkata` timezone formatting maps UTC timestamps past `18:30 UTC` to the next IST calendar day.
- **Preconditions & Test Data:** `'2026-12-17T18:45:00.000Z'` (`00:15 IST` Dec 18) and `'2026-12-17T18:00:00.000Z'` (`23:30 IST` Dec 17).
- **Execution Steps:** Format both timestamps using `Intl.DateTimeFormat('en-CA', { timeZone: 'Asia/Kolkata' })`.
- **Expected Result:** `'2026-12-18'` and `'2026-12-17'`.
- **Actual Assertions:** Two `toBe` date string assertions.
- **Database Impact:** None.
- **Business Risk Addressed:** Prevents late-night production/ledger records from appearing on the wrong date in Reports.
- **Dependencies/Helpers:** Standard `Intl.DateTimeFormat`.

##### `UNIT-013` — `sorts queued jobs by manualRank ascending and excludes non-Planned statuses`
- **Category:** Unit | **File:** `tests/unit/calculations.test.js` | **Module:** Production Planning / Cutting & Slitting Line
- **Objective:** Verify Priority Queue filtering excludes `Pending Approval` and `Slitting` jobs from the `Cutting` queue and sorts by `manualRank` ascending.
- **Preconditions & Test Data:** Four mock jobs (`J1` rank 2, `J2` rank 1, `J3` Pending Approval rank 0, `J4` Slitting rank 1).
- **Execution Steps:** Filter for `Cutting`, `Planned`, `Approved` and sort by `manualRank`.
- **Expected Result:** `['J2', 'J1']`.
- **Actual Assertions:** `expect(cuttingQueue.map((j) => j.id)).toEqual(['J2', 'J1'])`.
- **Database Impact:** None.
- **Business Risk Addressed:** Ensures unapproved or wrong-line jobs cannot enter the active execution sequence.
- **Dependencies/Helpers:** Pure array filter/sort logic.

#### File: `tests/unit/pdf-validation.test.js` (3 Tests)

##### `UNIT-014` — `generateInventoryPDF renders persisted Chequered HR Coil, IS 3502, and exact unitPrice (no hardcoded 59000)`
- **Category:** Unit | **File:** `tests/unit/pdf-validation.test.js` | **Module:** Reports & PDF Generation
- **Objective:** Verify `generateInventoryPDF` passes actual persisted product attributes (`Chequered HR Coil`, `IS 3502`, `9.772`, `unitPrice: 74500`) to `jspdf-autotable` without substituting hardcoded defaults (`59000`).
- **Preconditions & Test Data:** Mocked `jspdf` & `jspdf-autotable` capturing `body` rows and `save()` calls; persisted product `SH-IS3502-9001`.
- **Execution Steps:** Call `generateInventoryPDF(persistedProducts, { filter: 'all' })` and flatten captured table rows.
- **Expected Result:** Row contains `'CHEQUERED HR COIL'`, `'IS 3502'`, `'9.772'`, `74500`, excludes `59000`, and saves 1 PDF file.
- **Actual Assertions:** `toBeTruthy()`, `toContain(...)`, `not.toContain(59000)`, `expect(savedFilenames.length).toBe(1)`.
- **Database Impact:** None (mocked PDF driver).
- **Business Risk Addressed:** Prevents valuation/grade mismatches between Inventory UI and downloaded PDF reports.
- **Dependencies/Helpers:** `generateInventoryPDF` (`src/utils/pdfGenerator.js`), `vi.mock('jspdf')`, `vi.mock('jspdf-autotable')`.

##### `UNIT-015` — `generateDailyProductionPDF renders persisted ProductionLog fields and never falls back to mock JOB-CTL-001`
- **Category:** Unit | **File:** `tests/unit/pdf-validation.test.js` | **Module:** Reports & PDF Generation
- **Objective:** Verify `generateDailyProductionPDF` prints actual `ProductionLog` records (`JOB-PLN-2026-888`, `IS 10748 GR 3`, `11.250 MT`) and produces no synthetic `JOB-CTL-001` mock row when given an empty array.
- **Preconditions & Test Data:** Persisted job `JOB-PLN-2026-888`, then empty array `[]`.
- **Execution Steps:** Call `generateDailyProductionPDF(persistedJobs)` and then `generateDailyProductionPDF([])`.
- **Expected Result:** First call renders exact job fields; second call does not contain `'JOB-CTL-001'`.
- **Actual Assertions:** `toContain('K-888')`, `toContain('IS 10748 GR 3')`, `toContain('11.250 MT')`, `not.toContain('JOB-CTL-001')`.
- **Database Impact:** None.
- **Business Risk Addressed:** Eliminates fake/mock fallback data in production PDF reports.
- **Dependencies/Helpers:** `generateDailyProductionPDF` (`src/utils/pdfGenerator.js`).

##### `UNIT-016` — `generateDailyUnifiedReportPDF maps MongoDB usedCoilWeight, producedWeightMT, and wastageMT accurately`
- **Category:** Unit | **File:** `tests/unit/pdf-validation.test.js` | **Module:** Reports & PDF Generation / CTL
- **Objective:** Confirm `generateDailyUnifiedReportPDF` accurately formats `CTL` production metrics (`producedWeightMT: 4.85`, `wastageMT: 0.15`).
- **Preconditions & Test Data:** Unified report payload for `2026-12-17` containing one `CTL` job (`JOB-UNI-1`).
- **Execution Steps:** Call `generateDailyUnifiedReportPDF(...)` and join captured `doc.text` calls.
- **Expected Result:** Rendered PDF text includes `'4.850 MT'` and `'0.150 MT'`.
- **Actual Assertions:** `expect(allText).toContain('4.850 MT')` and `expect(allText).toContain('0.150 MT')`.
- **Database Impact:** None.
- **Business Risk Addressed:** Ensures executive daily summary PDFs match persisted CTL production and scrap figures.
- **Dependencies/Helpers:** `generateDailyUnifiedReportPDF` (`src/utils/pdfGenerator.js`).

---

### 6.2 Integration Tests (`INT-001` to `INT-012`)

All integration tests run against an isolated `MongoMemoryServer` (`KNSPL_TESTING`) via `createTestServer()` and `Supertest`, clearing all collections before each test.

#### File: `tests/integration/auth-and-approvals.test.js` (5 Tests)

##### `INT-001` — `authenticates Admin, Purchase, and Sales and rejects invalid credentials`
- **Category:** Integration | **File:** `tests/integration/auth-and-approvals.test.js` | **Module:** Authentication & Session Management
- **Objective:** Verify `/api/auth/login` issues valid tokens and roles for `Admin`, `Purchase`, and `Sales`, and rejects bad passwords with `401`.
- **Preconditions & Test Data:** `TEST_CREDENTIALS` for all 3 roles + invalid password `'wrong-password'`.
- **Execution Steps:** Login via `apiLogin` for each role, then `POST /api/auth/login` with wrong Admin password.
- **Expected Result:** Valid logins return `200` with matching role; invalid login returns `401`.
- **Actual Assertions:** `expect(user.role).toBe(...)` for all 3 roles; `expect(badLogin.status).toBe(401)`.
- **Database Impact:** Reads/seeds default users in `KNSPL_TESTING`.
- **Business Risk Addressed:** Prevents unauthorized login or role spoofing.
- **Dependencies/Helpers:** `apiLogin` (`tests/helpers/authHelpers.js`), `createTestServer`.

##### `INT-002` — `blocks unauthenticated requests and enforces RBAC on protected endpoints`
- **Category:** Integration | **File:** `tests/integration/auth-and-approvals.test.js` | **Module:** Role-Based Access Control
- **Objective:** Verify unauthenticated calls return `401`, and `Sales`/`Purchase` users are blocked (`403`) from direct `/api/db/insert` and `/api/db/delete`.
- **Preconditions & Test Data:** Unauthenticated request + logged-in `Sales` and `Purchase` tokens.
- **Execution Steps:** `GET /api/db/audit-logs` without token; `POST /api/db/insert` as `Sales`; `POST /api/db/delete` as `Purchase`.
- **Expected Result:** `401`, `403`, and `403`.
- **Actual Assertions:** `expect(unauth.status).toBe(401)`, `expect(salesDirectInsert.status).toBe(403)`, `expect(purchaseDirectDelete.status).toBe(403)`.
- **Database Impact:** Zero unauthorized writes.
- **Business Risk Addressed:** Prevents Purchase/Sales users from bypassing the Admin Approval Queue via direct API calls.
- **Dependencies/Helpers:** `apiLogin`, `createTestServer`.

##### `INT-003` — `allows Admin direct inventory edit and logs AuditLog with before/after values`
- **Category:** Integration | **File:** `tests/integration/auth-and-approvals.test.js` | **Module:** Inventory Management / Audit Logs
- **Objective:** Verify Admin can directly update a coil's `unitPrice` via `/api/db/update` and that an `AuditLog` captures exact `beforeValues` and `afterValues`.
- **Preconditions & Test Data:** Seeded coil `COIL-ADM-1` (`unitPrice: 68000`).
- **Execution Steps:** `POST /api/db/update` as `Admin` setting `unitPrice: 71500`; query `Product` and `AuditLog`.
- **Expected Result:** `200 OK`, `Product.unitPrice === 71500`, `AuditLog` shows `68000 -> 71500` by `Admin`.
- **Actual Assertions:** `expect(updateRes.status).toBe(200)`, `expect(updated.unitPrice).toBe(71500)`, `expect(audit.beforeValues.unitPrice).toBe(68000)`, `expect(audit.afterValues.unitPrice).toBe(71500)`, `expect(audit.performedBy.role).toBe('Admin')`.
- **Database Impact:** Updates 1 `Product`, inserts 1 `AuditLog` in `KNSPL_TESTING`.
- **Business Risk Addressed:** Ensures Admin price changes are persisted and traceable in Audit Logs.
- **Dependencies/Helpers:** `seedCoil`, `apiLogin`.

##### `INT-004` — `gates Purchase inventory edit through ApprovalQueue and keeps original record unchanged until approved`
- **Category:** Integration | **File:** `tests/integration/auth-and-approvals.test.js` | **Module:** Inventory Management / Admin Approval Queue
- **Objective:** Confirm Purchase inventory edits go to `ApprovalQueue` (`INVENTORY_EDIT`), leave `Product` unchanged while pending, and apply changes only upon Admin approval.
- **Preconditions & Test Data:** Seeded coil `COIL-PUR-1` (`unitPrice: 65000`); proposed `unitPrice: 69000`.
- **Execution Steps:** Purchase calls `/api/db/approval-queue/submit`; inspect `Product`; Admin calls `/api/db/approval-queue/approve`; inspect `Product`.
- **Expected Result:** `unitPrice` stays `65000` while pending and becomes `69000` after approval.
- **Actual Assertions:** `expect(pendingCoil.unitPrice).toBe(65000)` and `expect(approvedCoil.unitPrice).toBe(69000)`.
- **Database Impact:** Inserts/deletes `ApprovalQueue`, updates `Product` in `KNSPL_TESTING`.
- **Business Risk Addressed:** Enforces maker-checker control over Purchase inventory modifications.
- **Dependencies/Helpers:** `seedCoil`, `apiLogin`.

##### `INT-005` — `routes Purchase Order through ApprovalQueue -> Reject (mandatory remark) -> Rejected Requests -> Resubmit -> Approve`
- **Category:** Integration | **File:** `tests/integration/auth-and-approvals.test.js` | **Module:** Purchase Orders / Admin Approval Queue / Rejected Requests
- **Objective:** Verify end-to-end API lifecycle of a Purchase Order including mandatory rejection remark validation, `RejectedOrder` persistence, resubmission, and final `PurchaseOrder` creation.
- **Preconditions & Test Data:** `PO-TEST-1001` (`totalAmount: 150000`, corrected to `147500`).
- **Execution Steps:** Submit PO → reject with empty remark (`400`) → reject with remark (`200`) → fetch `/api/db/rejected-orders` → resubmit via `/api/db/rejected-orders/resubmit` → Admin approves.
- **Expected Result:** `PurchaseOrder` persisted with `147500`, `ApprovalQueue` empty (`0`), `RejectedOrder.status === 'resubmitted'`.
- **Actual Assertions:** `badReject.status === 400`, `rejList.body.count === 1`, `persistedPo.totalAmount === 147500`, `ApprovalQueue.countDocuments() === 0`, `status === 'resubmitted'`.
- **Database Impact:** Writes to `ApprovalQueue`, `RejectedOrder`, `PurchaseOrder` in `KNSPL_TESTING`.
- **Business Risk Addressed:** Prevents unapproved POs, empty rejection reasons, or lost history during resubmission.
- **Dependencies/Helpers:** `apiLogin`.

#### File: `tests/integration/production-ledger-audit.test.js` (2 Tests)

##### `INT-006` — `executes full Purchase -> Admin Approve -> Rank -> Start -> Complete -> Add to Stock lifecycle for Sheets Production`
- **Category:** Integration | **File:** `tests/integration/production-ledger-audit.test.js` | **Module:** Production Planning / Sheets Production / Factory Ledger / Audit Logs
- **Objective:** Verify the complete production workflow for `Chequered HR Coil` (`IS 3502`), including source stock deduction, finished sheet rate inheritance (`unitPrice: 74500`, `costPrice: 70000`), single `SheetsLedger` entry (`9.8 MT`), and audit trail.
- **Preconditions & Test Data:** Seeded coil `K-CUT-01` (`20.0 MT`, `unitPrice: 74500`, `costPrice: 70000`); job `JOB-CUT-101` (`usedCoilWeight: 10.0`, `outputWeight: 9.8`, `pendingScrapMT: 0.2`).
- **Execution Steps:** Purchase creates job (`pendingApproval: true`) → Admin approves → Start Processing → Complete Processing → Add to Stock.
- **Expected Result:** Source coil reduced to `10.0 MT`, 1 finished Sheet created with `unitPrice: 74500`, 1 `PRODUCTION` ledger doc, and `START_PROCESSING`, `COMPLETE_PROCESSING`, `ADD_TO_STOCK` audits.
- **Actual Assertions:** Checks `coilAfterStart.quantity === 10.0`, `finishedSheets.length === 1`, `unitPrice === 74500`, `costPrice === 70000`, `grade === 'IS 3502'`, `materialType === 'Chequered HR Coil'`, `ledgerDocs.length === 1`, and audit actions.
- **Database Impact:** Writes `ApprovalQueue`, `ProductionLog`, `Product`, `SheetsLedger`, `AuditLog` in `KNSPL_TESTING`.
- **Business Risk Addressed:** Verifies source-to-finished cost basis, stock deduction, and ledger accuracy.
- **Dependencies/Helpers:** `seedCoil`, `buildProductionPlanPayload`, `apiLogin`.

##### `INT-007` — `supports Slitting and CTL processing on Slit Coils with accurate ledger outward & sheet inward`
- **Category:** Integration | **File:** `tests/integration/production-ledger-audit.test.js` | **Module:** CTL (Cut to Length) / Factory Ledger / Stock Weight & Valuation
- **Objective:** Verify `CTL` processing on a `Slit Coil` deducts `5.0 MT`, records both `OUTWARD` (`5.0 MT`) and `PRODUCTION` (`4.9 MT`) ledger entries, and carries `unitPrice: 69500` to finished sheets.
- **Preconditions & Test Data:** Seeded Slit Coil `SL-CTL-01` (`10.0 MT`, `unitPrice: 69500`); `CTL` job `JOB-CTL-SLIT-1`.
- **Execution Steps:** Admin creates, starts, completes, and stocks `JOB-CTL-SLIT-1`.
- **Expected Result:** Slit coil quantity is `5.0`, 1 `OUTWARD` ledger (`5.0`), 1 `PRODUCTION` ledger (`4.9`), 1 Sheet (`unitPrice: 69500`), `ProductionLog.processingType === 'CTL'`.
- **Actual Assertions:** Quantity, ledger counts/weights, sheet `unitPrice`, and `ProductionLog` status/type checks.
- **Database Impact:** Updates `Product`, creates `ProductionLog`, `SheetsLedger` in `KNSPL_TESTING`.
- **Business Risk Addressed:** Ensures CTL on Slit Coils works end-to-end with accurate outward/inward accounting.
- **Dependencies/Helpers:** `seedSlitCoil`, `buildProductionPlanPayload`, `apiLogin`.

#### File: `tests/integration/inventory-and-resilience.test.js` (5 Tests)

##### `INT-008` — `retains inventory item when Admin rejects Purchase delete request, and deletes when approved`
- **Category:** Integration | **File:** `tests/integration/inventory-and-resilience.test.js` | **Module:** Inventory Management / Admin Approval Queue / Rejected Requests
- **Objective:** Verify `INVENTORY_DELETE` requests preserve the inventory item while pending and after rejection, and delete it only upon Admin approval.
- **Preconditions & Test Data:** Seeded coil `COIL-DEL-1` (`12.0 MT`).
- **Execution Steps:** Submit delete request `APPR-DEL-REJ-1` → check item exists → Admin rejects → check item exists → submit `APPR-DEL-APP-1` → Admin approves → check item is `null`.
- **Expected Result:** Item survives rejection and is deleted after approval.
- **Actual Assertions:** `toBeTruthy()` before and after reject; `toBeNull()` after approve.
- **Database Impact:** Creates/updates `ApprovalQueue`, `RejectedOrder`, deletes `Product` in `KNSPL_TESTING`.
- **Business Risk Addressed:** Prevents accidental or unauthorized inventory deletion by Purchase users.
- **Dependencies/Helpers:** `seedCoil`, `apiLogin`.

##### `INT-009` — `handles concurrent Start Processing calls atomically with single stock deduction and single AuditLog`
- **Category:** Integration | **File:** `tests/integration/inventory-and-resilience.test.js` | **Module:** Concurrency & Duplicate Prevention / Audit Logs
- **Objective:** Verify two simultaneous `POST /api/db/production-jobs/start` calls deduct source coil quantity only once and write only one `START_PROCESSING` audit entry.
- **Preconditions & Test Data:** Coil `K-CONC-1` (`20.0 MT`), job `JOB-CONC-1` (`usedCoilWeight: 8.0`).
- **Execution Steps:** Fire two `start` requests concurrently via `Promise.all`.
- **Expected Result:** Both return `200`, coil quantity is `12.0` (`20 - 8`), and `AuditLog` count is `1`.
- **Actual Assertions:** `expect(updatedCoil.quantity).toBe(12.0)` and `expect(startAudits.length).toBe(1)`.
- **Database Impact:** Atomic `ProductionLog` and `Product` updates + 1 `AuditLog` in `KNSPL_TESTING`.
- **Business Risk Addressed:** Prevents double coil stock deduction on double-clicks or concurrent API requests.
- **Dependencies/Helpers:** `seedCoil`, `buildProductionPlanPayload`, `apiLogin`.

##### `INT-010` — `reconciles Factory Ledger across Slit Coil consumption (CTL) and finished sheet output`
- **Category:** Integration | **File:** `tests/integration/inventory-and-resilience.test.js` | **Module:** Factory Ledger / CTL / Date & Time Handling
- **Objective:** Verify `/api/db/sheets-ledger` reconciles `Sheets` tab (`totalProductionMT: 3.85`) and `Slit Coils` tab (`totalDispatchMT: 4.0`) for the current IST date after a `CTL` job.
- **Preconditions & Test Data:** Slit Coil `SL-REC-1` (`10.0 MT`), `CTL` job `JOB-REC-CTL-1` (`usedCoilWeight: 4.0`, `producedWeightMT: 3.85`, `wastageMT: 0.15`).
- **Execution Steps:** Run job through create → start → complete → add-to-stock, then query `sheets-ledger` for `Sheets` and `Slit Coils` tabs.
- **Expected Result:** `Sheets` summary shows `3.85 MT` production; `Slit Coils` summary shows `4.0 MT` dispatch/outward.
- **Actual Assertions:** `toBeCloseTo(3.85, 3)` and `toBeCloseTo(4.0, 3)`.
- **Database Impact:** Reads/writes `Product`, `ProductionLog`, `SheetsLedger` in `KNSPL_TESTING`.
- **Business Risk Addressed:** Ensures Factory Ledger balances reconcile across raw slit coil consumption and cut sheet output.
- **Dependencies/Helpers:** `seedSlitCoil`, `buildProductionPlanPayload`, `apiLogin`.

##### `INT-011` — `rejects expired/tampered tokens with 401 and prevents invalid state transitions without false AuditLogs`
- **Category:** Integration | **File:** `tests/integration/inventory-and-resilience.test.js` | **Module:** Authentication / Resilience & Error Handling / Audit Logs
- **Objective:** Verify tampered/expired bearer tokens return `401`, and out-of-order production transitions (`complete` or `add-to-stock` on a `Planned` job) fail with `400` without polluting `AuditLog`.
- **Preconditions & Test Data:** Invalid token `'invalid.expired.token'`; planned job `JOB-ERR-1`.
- **Execution Steps:** Request `/api/db/audit-logs` with bad token; call `complete` then `add-to-stock` on unstarted job.
- **Expected Result:** `401`, `400`, `400`, and `0` audit logs for `COMPLETE_PROCESSING` and `ADD_TO_STOCK`.
- **Actual Assertions:** HTTP status checks and `AuditLog.countDocuments(...) === 0`.
- **Database Impact:** Verifies failed transitions write zero audit records in `KNSPL_TESTING`.
- **Business Risk Addressed:** Prevents invalid workflow state jumps and false audit trails.
- **Dependencies/Helpers:** `seedCoil`, `buildProductionPlanPayload`, `apiLogin`.

##### `INT-012` — `enforces RBAC across Sales and Purchase roles for approval, ranking, and production actions`
- **Category:** Integration | **File:** `tests/integration/inventory-and-resilience.test.js` | **Module:** Role-Based Access Control
- **Objective:** Verify `Sales` cannot create production jobs or reject approvals, and `Purchase` cannot rank, start jobs, or approve queue items.
- **Preconditions & Test Data:** Authenticated `Sales` and `Purchase` tokens.
- **Execution Steps:** Call `production-jobs/create` (Sales), `production-jobs/rank` (Purchase), `production-jobs/start` (Purchase), `approval-queue/approve` (Purchase), and `approval-queue/reject` (Sales).
- **Expected Result:** All 5 requests return HTTP `403`.
- **Actual Assertions:** Five `expect(...status).toBe(403)` checks.
- **Database Impact:** None (blocked before mutation).
- **Business Risk Addressed:** Enforces strict server-side role boundaries.
- **Dependencies/Helpers:** `apiLogin`.

---

### 6.3 Regression Tests (`REG-001` to `REG-005`)

#### File: `tests/regression/critical-regressions.test.js` (5 Tests)

##### `REG-001` — `Regression 1 & 3: Rejected Requests count and list reflect rejections immediately and persist across refresh`
- **Category:** Regression | **File:** `tests/regression/critical-regressions.test.js` | **Module:** Rejected Requests / Admin Approval Queue
- **Objective:** Guard against the bug where Rejected Requests sidebar count appeared late or disappeared after refresh.
- **Preconditions & Test Data:** Purchase submits `JOB-REG-REJ-1`; Admin rejects with `'Verify dimensions'`.
- **Execution Steps:** Immediately query `/api/db/rejected-orders/count` and `/api/db/rejected-orders` as Purchase.
- **Expected Result:** Count is `1` and list contains `JOB-REG-REJ-1`.
- **Actual Assertions:** `count === 1`, `rejectedOrders.length === 1`, `referenceId === job.id`.
- **Database Impact:** Writes `ApprovalQueue`, `RejectedOrder` in `KNSPL_TESTING`.
- **Business Risk Addressed:** Ensures Purchase users immediately see rejected items and remarks.
- **Dependencies/Helpers:** `seedCoil`, `buildProductionPlanPayload`, `apiLogin`.

##### `REG-002` — `Regression 2: Inventory data persists in MongoDB and reloads cleanly via /api/db/data`
- **Category:** Regression | **File:** `tests/regression/critical-regressions.test.js` | **Module:** Inventory Management
- **Objective:** Guard against inventory records failing to reload from MongoDB after refresh.
- **Preconditions & Test Data:** Seeded coil `COIL-PERSIST-1` (`unitPrice: 77777`).
- **Execution Steps:** Query `GET /api/db/data` as Admin.
- **Expected Result:** `isConnected: true` and `COIL-PERSIST-1` returned with `unitPrice: 77777`.
- **Actual Assertions:** `expect(dataRes.body.isConnected).toBe(true)` and `expect(found.unitPrice).toBe(77777)`.
- **Database Impact:** Reads `Product` from `KNSPL_TESTING`.
- **Business Risk Addressed:** Ensures MongoDB remains the authoritative source of truth across page reloads.
- **Dependencies/Helpers:** `seedCoil`, `apiLogin`.

##### `REG-003` — `Regression 4: Add to Stock prevents duplicate finished coils on normal, repeated, concurrent, and retry requests`
- **Category:** Regression | **File:** `tests/regression/critical-regressions.test.js` | **Module:** Concurrency & Duplicate Prevention / Sheets Production / Factory Ledger
- **Objective:** Guard against duplicate finished sheet creation and duplicate ledger entries when `add-to-stock` is invoked concurrently or retried.
- **Preconditions & Test Data:** Completed job `JOB-DUP-STOCK-1` (`9.8 MT` output, `0.2 MT` scrap).
- **Execution Steps:** Fire two concurrent `add-to-stock` requests (`Promise.all`) followed by a third sequential retry.
- **Expected Result:** All return `200`, but only 1 finished Sheet, 1 `PRODUCTION` ledger entry, and 1 `ADD_TO_STOCK` audit log exist.
- **Actual Assertions:** `finishedSheets.length === 1`, `ledgerEntries.length === 1`, `stockAudits.length === 1`.
- **Database Impact:** Writes `Product`, `SheetsLedger`, `AuditLog` in `KNSPL_TESTING`.
- **Business Risk Addressed:** Prevents inflated finished-goods inventory from retries or double-clicks.
- **Dependencies/Helpers:** `seedCoil`, `buildProductionPlanPayload`, `apiLogin`.

##### `REG-004` — `Regression 5: Factory Ledger never double-counts Sheets Production even when legacy InwardLog exists`
- **Category:** Regression | **File:** `tests/regression/critical-regressions.test.js` | **Module:** Factory Ledger / Sheets Production
- **Objective:** Guard against double Sheets Production entries when a legacy `InwardLog` (`PRODUCTION_OUTPUT`) coexists with a `SheetsLedger` (`PRODUCTION`) entry for the same job.
- **Preconditions & Test Data:** Stocked job `JOB-LED-DEDUP-1` (`9.5 MT`) + manually inserted legacy `InwardLog` (`9.5 MT`) referencing the same `job.id`.
- **Execution Steps:** Query `GET /api/db/sheets-ledger?date=<todayIst>&tab=Sheets`.
- **Expected Result:** `totalProductionMT` is `9.5` (not `19.0`) and only `1` `PRODUCTION` transaction is returned.
- **Actual Assertions:** `toBeCloseTo(9.5, 3)` and `.filter(... === 'PRODUCTION').length === 1`.
- **Database Impact:** Inserts `InwardLog`, queries `SheetsLedger` in `KNSPL_TESTING`.
- **Business Risk Addressed:** Prevents double-counted production tonnage in the Factory Ledger.
- **Dependencies/Helpers:** `seedCoil`, `buildProductionPlanPayload`, `apiLogin`, `InwardLog`.

##### `REG-005` — `Regression 6 & 7: Reports data includes completed ProductionLogs with original coil rate carried into sheet stock`
- **Category:** Regression | **File:** `tests/regression/critical-regressions.test.js` | **Module:** Reports & PDF Generation / Stock Weight & Valuation
- **Objective:** Guard against missing production output in Reports and ensure source coil rate (`81250`) and cost (`78000`) carry into finished sheets.
- **Preconditions & Test Data:** Coil `K-RATE-99` (`unitPrice: 81250`, `costPrice: 78000`), job `JOB-RATE-99`.
- **Execution Steps:** Run job to `Stocked`, then fetch `/api/db/data`.
- **Expected Result:** `stockedJob` has `status: 'Stocked'`, `producedWeightMT: 7.8`, `sourceCoilRate: 81250`; `finishedSheet` has `unitPrice: 81250`, `costPrice: 78000`.
- **Actual Assertions:** Five assertions validating `stockedJob` and `finishedSheet` fields.
- **Database Impact:** Writes `ProductionLog`, `Product`, `SheetsLedger` in `KNSPL_TESTING`.
- **Business Risk Addressed:** Ensures accurate production reporting and raw-material cost carry-forward.
- **Dependencies/Helpers:** `seedCoil`, `buildProductionPlanPayload`, `apiLogin`.

---

### 6.4 End-to-End Browser Tests (`E2E-001` to `E2E-010`)

All E2E tests run in headless Chromium via Playwright against `tests/helpers/e2eServer.mjs` backed by `KNSPL_TESTING`.

#### File: `tests/e2e/auth-and-workflows.spec.js` (4 Tests)

##### `E2E-001` — `rejects invalid credentials and keeps user on login screen`
- **Category:** End-to-End | **File:** `tests/e2e/auth-and-workflows.spec.js` | **Module:** Authentication & Session Management
- **Objective:** Verify invalid login displays an error message in the UI and does not store an auth token in `localStorage`.
- **Preconditions & Test Data:** Clean browser context; wrong password `'wrong-password-123'`.
- **Execution Steps:** Open `/`, click `Sign In as Admin`, enter wrong password, submit.
- **Expected Result:** Error message visible; `inventory_app_auth_token_v1` in `localStorage` is falsy.
- **Actual Assertions:** `toBeVisible()` on error text; `expect(token).toBeFalsy()`.
- **Database Impact:** None (failed login attempt).
- **Business Risk Addressed:** Prevents broken login error feedback or partial session creation.
- **Dependencies/Helpers:** Playwright `page`.

##### `E2E-002` — `authenticates Admin, preserves session on reload, and cleans URL hash on logout`
- **Category:** End-to-End | **File:** `tests/e2e/auth-and-workflows.spec.js` | **Module:** Authentication & Session Management / Reports
- **Objective:** Verify Admin login persists across `page.reload()` on `/#reports`, and logout removes `#reports` from the browser URL.
- **Preconditions & Test Data:** Admin credentials via `uiLogin`.
- **Execution Steps:** Log in as Admin → navigate to `/#reports` → reload page → verify Reports heading → click Logout.
- **Expected Result:** Reports remains visible after reload; URL no longer contains `#reports` after logout.
- **Actual Assertions:** `toBeVisible()` before/after reload; `expect(page.url()).not.toContain('#reports')`.
- **Database Impact:** Reads user session.
- **Business Risk Addressed:** Prevents stale protected hash routes remaining in the URL after logout.
- **Dependencies/Helpers:** `uiLogin`, `uiLogout` (`tests/helpers/authHelpers.js`).

##### `E2E-003` — `enforces role-specific access for Purchase and Sales users`
- **Category:** End-to-End | **File:** `tests/e2e/auth-and-workflows.spec.js` | **Module:** Authentication / Role-Based Access Control
- **Objective:** Verify Purchase and Sales users land on their respective permitted modules after login.
- **Preconditions & Test Data:** `Purchase` and `Sales` test credentials.
- **Execution Steps:** Log in as Purchase → verify Purchase Orders/Inventory → logout → log in as Sales → verify Sales Orders/Dashboard.
- **Expected Result:** Role-appropriate landing views render without error.
- **Actual Assertions:** Two `toBeVisible()` checks on role landing headings.
- **Database Impact:** None.
- **Business Risk Addressed:** Prevents cross-role landing page regressions.
- **Dependencies/Helpers:** `uiLogin`, `uiLogout`.

##### `E2E-004` — `displays seeded Master Coil and Slit Coil with CTL button, Factory Ledger, Planning & Reports with zero console errors`
- **Category:** End-to-End | **File:** `tests/e2e/auth-and-workflows.spec.js` | **Module:** Inventory / CTL / Factory Ledger / Production Planning / Reports
- **Objective:** Smoke-test key UI modules (`#inventory`, Slit Coils `CTL` button, Factory Sheets Ledger, `#planning` lines, `#reports` Daily Operations) with zero browser console errors.
- **Preconditions & Test Data:** Seeded `K-E2E-101` and `SL-E2E-201` in `KNSPL_TESTING`.
- **Execution Steps:** Log in as Admin → open `#inventory` → click `Slit Coil` → verify `CTL` button → open `Factory Sheets Ledger` → open `#planning` → verify 3 line buttons → open `#reports` → `Daily Operations` → `2. Factory Production`.
- **Expected Result:** All views and controls render; `consoleErrors` array is empty.
- **Actual Assertions:** Visibility assertions across all 4 modules and `expect(consoleErrors).toEqual([])`.
- **Database Impact:** Read-only queries against `KNSPL_TESTING`.
- **Business Risk Addressed:** Catches runtime UI crashes, missing CTL controls, and broken report tabs.
- **Dependencies/Helpers:** `uiLogin`, `e2eServer.mjs`.

#### File: `tests/e2e/po-inventory-production.spec.js` (2 Tests)

##### `E2E-005` — `Purchase creates PO -> Admin rejects -> Purchase corrects & resubmits -> Admin approves -> persisted in MongoDB`
- **Category:** End-to-End | **File:** `tests/e2e/po-inventory-production.spec.js` | **Module:** Purchase Orders / Admin Approval Queue / Rejected Requests
- **Objective:** Verify the full multi-role browser PO lifecycle against live MongoDB (`KNSPL_TESTING`).
- **Preconditions & Test Data:** `Purchase` and `Admin` roles; vendor `'SAIL E2E Test Mill'`, remark `'Rate requires 2% revision'`.
- **Execution Steps:** Purchase creates PO in `#purchase_orders` → verify in `ApprovalQueue` → Admin rejects in `#approvals` → verify in `RejectedOrder` → Purchase opens `#rejected_orders`, clicks `Correct/Edit & Resubmit`, and resubmits → Admin approves in `#approvals` → poll `/api/test/verify-db` for persisted `PurchaseOrder`.
- **Expected Result:** `PurchaseOrder` with matching `poNumber` is persisted in `KNSPL_TESTING`.
- **Actual Assertions:** UI visibility checks + `expect.poll` verifying `db.purchaseOrders.some(...) === true`.
- **Database Impact:** Writes `ApprovalQueue`, `RejectedOrder`, `PurchaseOrder` in `KNSPL_TESTING`.
- **Business Risk Addressed:** Validates complete UI-to-DB Purchase Order approval/rejection/resubmission flow.
- **Dependencies/Helpers:** `uiLogin`, `uiLogout`, `fetchDbState` (`/api/test/verify-db`).

##### `E2E-006` — `Purchase creates Production Plan -> Admin approves -> Start -> Complete -> Add to Stock with source coil rate`
- **Category:** End-to-End | **File:** `tests/e2e/po-inventory-production.spec.js` | **Module:** Production Planning / Admin Approval Queue / Sheets Production / Factory Ledger
- **Objective:** Verify the full browser-based Production Planning approval and execution lifecycle, including rate inheritance (`71000`) and single ledger creation.
- **Preconditions & Test Data:** Seeded `K-E2E-101` (`unitPrice: 71000`).
- **Execution Steps:** Purchase selects `K-E2E-101` in `#planning` and submits plan → Admin approves in `#approvals` → Admin opens `#planning` and clicks `Start Processing` → `Complete Processing` → `Add to Stock`, polling MongoDB state after each transition.
- **Expected Result:** Job transitions `Planned -> In Progress -> Completed -> Stocked`; 1 finished Sheet (`unitPrice: 71000`) and 1 `PRODUCTION` `SheetsLedger` entry exist in `KNSPL_TESTING`.
- **Actual Assertions:** `expect.poll` on every job status + `finishedSheets.length === 1`, `unitPrice === 71000`, `ledgerProd.length === 1`.
- **Database Impact:** Writes `ApprovalQueue`, `ProductionLog`, `Product`, `SheetsLedger` in `KNSPL_TESTING`.
- **Business Risk Addressed:** Validates end-to-end UI + DB consistency from planning to finished sheet stock.
- **Dependencies/Helpers:** `uiLogin`, `uiLogout`, `fetchDbState` (`/api/test/verify-db`).

#### File: `tests/e2e/resilience-and-rbac.spec.js` (4 Tests)

##### `E2E-007` — `handles 500 API error cleanly on approval submission without false success`
- **Category:** End-to-End | **File:** `tests/e2e/resilience-and-rbac.spec.js` | **Module:** Resilience & Error Handling / Purchase Orders / Admin Approval Queue
- **Objective:** Verify a `500` backend error on `/api/db/approval-queue/submit` prevents any record from being persisted in `ApprovalQueue`.
- **Preconditions & Test Data:** Playwright route intercept returning HTTP `500` (`Simulated DB Outage 500`); vendor `'Simulated Error Mill'`.
- **Execution Steps:** Purchase opens Create PO modal, enters `'Simulated Error Mill'`, submits, then queries `/api/test/verify-db`.
- **Expected Result:** Zero matching records exist in `ApprovalQueue`.
- **Actual Assertions:** `expect(dbData.approvalQueue.filter(...).length).toBe(0)`.
- **Database Impact:** Verifies zero records written on `500`.
- **Business Risk Addressed:** Prevents phantom approval requests when backend persistence fails.
- **Dependencies/Helpers:** `uiLogin`, `page.route`, `/api/test/verify-db`.

##### `E2E-008` — `handles slow network responses gracefully without UI crash`
- **Category:** End-to-End | **File:** `tests/e2e/resilience-and-rbac.spec.js` | **Module:** Resilience & Error Handling / Inventory Management
- **Objective:** Verify a `1200ms` latency on `/api/db/data` still allows `#inventory` to load seeded coil `K-E2E-101` cleanly.
- **Preconditions & Test Data:** Playwright route intercept adding `1200ms` delay to `**/api/db/data`.
- **Execution Steps:** Log in as Admin → navigate to `/#inventory` → wait for `K-E2E-101`.
- **Expected Result:** `K-E2E-101` renders within `15000ms` without crashing.
- **Actual Assertions:** `await expect(page.getByText('K-E2E-101').first()).toBeVisible({ timeout: 15000 })`.
- **Database Impact:** Read-only.
- **Business Risk Addressed:** Ensures UI stability under slow network conditions.
- **Dependencies/Helpers:** `uiLogin`, `page.route`.

##### `E2E-009` — `handles 401 session expiration cleanly`
- **Category:** End-to-End | **File:** `tests/e2e/resilience-and-rbac.spec.js` | **Module:** Authentication & Session Management / Resilience & Error Handling
- **Objective:** Verify an authenticated browser fetch to `/api/db/audit-logs` receiving `401` (`Session expired`) returns `401` cleanly.
- **Preconditions & Test Data:** Logged-in Admin; route intercept returning `401` on `**/api/db/audit-logs`.
- **Execution Steps:** Perform `fetch('/api/db/audit-logs')` inside `page.evaluate` using the stored bearer token.
- **Expected Result:** Returns HTTP status `401`.
- **Actual Assertions:** `expect(res).toBe(401)`.
- **Database Impact:** None.
- **Business Risk Addressed:** Verifies session expiry responses are propagated cleanly.
- **Dependencies/Helpers:** `uiLogin`, `page.route`.

##### `E2E-010` — `blocks Sales and Purchase users from accessing Admin-only #reports and #approvals routes`
- **Category:** End-to-End | **File:** `tests/e2e/resilience-and-rbac.spec.js` | **Module:** Role-Based Access Control / Reports / Admin Approval Queue
- **Objective:** Verify direct hash navigation to `#reports` and `#approvals` by a `Sales` user is blocked by frontend route guards.
- **Preconditions & Test Data:** Logged-in `Sales` user.
- **Execution Steps:** Navigate directly to `/#reports` and `/#approvals`.
- **Expected Result:** Renders `Access Restricted` or redirects back to `Sales Orders` / `Dealer Orders`.
- **Actual Assertions:** Two `toBeVisible()` checks matching `/Access Restricted|Sales Orders|Dealer Orders/i`.
- **Database Impact:** None.
- **Business Risk Addressed:** Prevents unauthorized users from viewing Admin reports or approving requests via URL manipulation.
- **Dependencies/Helpers:** `uiLogin`.

---

## 7. Test Execution Results

### Newly Executed Complete Suite (`npm run test:all`) — Verified Live

- **Total Test Files:** **9** (6 Vitest + 3 Playwright)
- **Total Individual Test Cases:** **43** (16 Unit + 12 Integration + 5 Regression + 10 E2E)
- **Passed:** **43** (`33/33` Vitest + `10/10` Playwright)
- **Failed:** **0**
- **Skipped:** **0**
- **Execution Duration:**
  - `npm test` (Vitest): **7.57s**
  - `npm run test:e2e` (Playwright): **13.9s**
  - Combined (`npm run test:all`): **22s**

### Additional Verified Checks (Current Session)

- **Linter (`npx oxlint tests/ src/components/Planning/PlanningView.jsx --quiet`):** Exited `0` (**0 errors**, 22 warnings).
- **Production Build (`npm run build`):** Exited `0` (2,051 modules transformed, built in **258ms**).

---

## 8. Recommended Additional Test Cases

The following high-priority areas exist in the application (`src/components/` & `server/`) and are recommended for future test coverage:

1. **Sales Orders Lifecycle (`OrdersView`, `CreateOrderModal`, `DeliveryOrderModal`, `InvoiceModal`)**
   - Currently **Not Covered** (`0` tests). Add integration + E2E tests for Sales Order creation, Admin approval/rejection, dispatch stock deduction, invoice generation, and Sales Order PDF/print verification.
2. **Purchase Order Stock Receiving (`ReceivePOStockModal`)**
   - Add integration + E2E tests verifying that receiving a `PurchaseOrder` creates/increments `Product` inventory, logs `InwardLog`, and updates PO received quantities without duplicate inwarding.
3. **Browser-Based Inventory Edit, Delete & Stock Adjustment (`ProductModal`, `StockAdjustModal`, `ReceiveStockModal`)**
   - While API integration tests cover Inventory Edit/Delete approvals (`INT-003`, `INT-004`, `INT-008`), add Playwright E2E specs exercising the actual Inventory Edit/Delete modals, confirmation dialogs, and `Rejected Requests` → `Correct & Resubmit` for `INVENTORY_EDIT` and `INVENTORY_DELETE`.
4. **Priority Queue Ranking & Reordering (`PriorityQueue.css` / `PlanningView.jsx`)**
   - Add integration + E2E tests calling `/api/db/production-jobs/rank` and clicking Move Up / Move Down / Rank dropdown to verify persisted order across reloads and confirm `In Progress` jobs cannot be reordered.
5. **Slitting Line Production Flow (Master Coil → Slit Coils)**
   - Add an integration + E2E test verifying a `Slitting` job creates multiple `Slit Coils` with inherited cost basis, deducts the Master Coil once, and records `Slit Coils` inward + `Master Coils` outward in `SheetsLedger`.
6. **UI Error Feedback on `500` Failures (`CreatePurchaseOrderModal.jsx`, `DbToast.jsx`)**
   - Currently `E2E-007` verifies MongoDB stays clean on `500`, but the modal does not display an error toast/banner on failed approval submission. Add UI error-handling + an assertion verifying user-visible error feedback.
7. **Audit Module UI & Filtering**
   - Add a Playwright E2E test navigating to the Audit Module as Admin, filtering by entity/action, and verifying `beforeValues` / `afterValues` render consistently with MongoDB `AuditLog`.
8. **Offline / Network Drop Recovery**
   - Add Playwright `route.abort('failed')` tests to verify the app surfaces clear offline/retry messaging without losing form input or corrupting state.




