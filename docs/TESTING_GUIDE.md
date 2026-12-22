# Kashi Nath Steels Portal — Automated Testing Guide

## 1. Testing Architecture
The automated testing framework protects the Kashi Nath Steels ERP Portal across four layers:
- **Unit Tests (`tests/unit/`)**: Pure calculations, stock valuation, sheet weight formulas, IST date filtering, SKU generation, priority ranking, and database safety guards.
- **Backend API Integration Tests (`tests/integration/`)**: Supertest against the real Node.js handlers (`authHandler.js`, `dbApiHandler.js`) and Mongoose models, backed by an isolated `MongoMemoryServer` (`KNSPL_TESTING`).
- **Critical Regression Tests (`tests/regression/`)**: Targeted suites verifying previously fixed defects (rejected counts, persistence across refresh, concurrent/retried Add-to-Stock deduplication, Factory Ledger single-counting, Reports IST production output, original coil rate carry-forward, and Slit Coil CTL).
- **Playwright End-to-End Tests (`tests/e2e/`)**: Full Chromium browser tests running against an isolated Vite + `MongoMemoryServer` test server (`tests/helpers/e2eServer.mjs` on port `5188`).

## 2. Tools Installed
- **Vitest** (`vitest.config.js`): Unit, integration, and regression runner.
- **Supertest**: HTTP API assertions for backend endpoints.
- **MongoDB Memory Server** (`mongodb-memory-server`): Ephemeral isolated MongoDB (`KNSPL_TESTING`).
- **Playwright** (`@playwright/test`, `playwright.config.js`): Headless Chromium browser automation.

## 3. Database Safety & Isolation
**Tests must NEVER run against the production `KNSPL` database.**
- `tests/helpers/dbGuard.js` inspects every connection URI and throws `[TEST SAFETY ABORT]` if the resolved database name is `KNSPL` or empty.
- By default, all Vitest and Playwright suites spin up an in-memory `MongoMemoryServer` (`KNSPL_TESTING`).
- To run against an external dedicated test cluster instead, set `MONGODB_TEST_URI` to a `KNSPL_TESTING` URI (never `KNSPL`).

## 4. Running Tests Locally

| Suite | Command |
|---|---|
| All Vitest suites (Unit + Integration + Regression) | `npm test` |
| Unit tests only | `npm run test:unit` |
| Backend API integration tests only | `npm run test:integration` |
| Critical regression tests only | `npm run test:regression` |
| Playwright End-to-End tests | `npm run test:e2e` |
| Full test suite (Vitest + Playwright) | `npm run test:all` |
| Production frontend build | `npm run build` |

## 5. Test Data & Cleanup
- Fixtures live in `tests/helpers/fixtures.js` (`seedCoil`, `seedSlitCoil`, `buildProductionPlanPayload`).
- Authentication helpers live in `tests/helpers/authHelpers.js` (`apiLogin`, `uiLogin`, `uiLogout`).
- `clearTestDb()` clears all collections in `KNSPL_TESTING` before each integration/regression test; `stopIsolatedTestDb()` shuts down the in-memory server cleanly in `afterAll`.

## 6. Adding New Tests
1. **Unit test**: Add a `*.test.js` file under `tests/unit/` and import pure helpers from `src/utils/`.
2. **API integration test**: Add a `*.test.js` file under `tests/integration/`, call `startIsolatedTestDb()`, `createTestServer()`, `clearTestDb()`, and `stopIsolatedTestDb()`.
3. **E2E test**: Add a `*.spec.js` file under `tests/e2e/` using `uiLogin(page, role)` and `uiLogout(page)` from `tests/helpers/authHelpers.js`. Avoid arbitrary `waitForTimeout`; wait for explicit API or UI locator states.

## 7. GitHub Actions CI Pipeline
Defined in `.github/workflows/ci.yml`:
- **Triggers**: Pushes to `staging`, and pull requests targeting `main` or `staging`.
- **Stages**: `npm ci` → `oxlint` → `test:unit` → `test:integration` → `test:regression` → `test:e2e` → `npm run build` → `node --check` backend validation.
- **Branch Protection**: In GitHub Repository Settings → Branches → Branch protection rules for `main`, require the status check **`Automated Test & Build Pipeline`** so failing tests block merges into `main`.
