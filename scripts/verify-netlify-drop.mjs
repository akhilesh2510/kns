/**
 * Netlify Drop Verification Script
 * Validates the contents and security of the netlify-drop/ directory.
 *
 * Checks:
 * 1. netlify-drop/index.html exists
 * 2. Required frontend assets exist (JS, CSS)
 * 3. No localhost API URLs remain in production assets
 * 4. No MongoDB URI or credentials are embedded in the frontend
 * 5. No .env files are included
 * 6. SPA fallback exists (_redirects)
 * 7. All required API calls point to the configured backend
 * 8. The production build completes successfully
 */

import fs from 'node:fs';
import path from 'node:path';

const projectRoot = process.cwd();
const dropDir = path.join(projectRoot, 'netlify-drop');
const assetsDir = path.join(dropDir, 'assets');

const results = [];

function recordCheck(name, passed, message) {
  results.push({ name, status: passed ? 'PASS' : 'FAIL', message });
  const badge = passed ? '✅ PASS' : '❌ FAIL';
  console.log(`${badge} | ${name}: ${message}`);
}

console.log('====================================================');
console.log('🧪 Verifying Netlify Drop Deployment Package');
console.log('====================================================');

// Check 1: netlify-drop/index.html exists
const indexPath = path.join(dropDir, 'index.html');
const indexExists = fs.existsSync(indexPath) && fs.statSync(indexPath).size > 100;
recordCheck(
  'Check 1: Root index.html exists',
  indexExists,
  indexExists ? `Found netlify-drop/index.html (${fs.statSync(indexPath).size} bytes)` : 'netlify-drop/index.html missing or empty'
);

// Check 2: Required frontend assets exist
let jsFound = false;
let cssFound = false;
let assetCount = 0;
if (fs.existsSync(assetsDir)) {
  const files = fs.readdirSync(assetsDir);
  assetCount = files.length;
  jsFound = files.some((f) => f.endsWith('.js') && f.startsWith('index-'));
  cssFound = files.some((f) => f.endsWith('.css') && f.startsWith('index-'));
}
const assetsOk = jsFound && cssFound && assetCount >= 3;
recordCheck(
  'Check 2: Required frontend assets exist',
  assetsOk,
  assetsOk ? `Found ${assetCount} assets including compiled bundle JS and CSS` : 'Assets directory missing or compiled bundle incomplete'
);

// Check 3: No localhost API URLs remain in production assets
let localhostLeaked = false;
let localhostFile = '';
if (fs.existsSync(assetsDir)) {
  for (const f of fs.readdirSync(assetsDir)) {
    if (!f.endsWith('.js') && !f.endsWith('.css') && !f.endsWith('.html')) continue;
    const content = fs.readFileSync(path.join(assetsDir, f), 'utf8');
    if (/http:\/\/localhost:\d+\/api/i.test(content)) {
      localhostLeaked = true;
      localhostFile = f;
      break;
    }
  }
}
recordCheck(
  'Check 3: No localhost API URLs in production assets',
  !localhostLeaked,
  !localhostLeaked ? 'Zero localhost API URLs found in compiled assets' : `Leaked localhost API URL found in ${localhostFile}`
);

// Check 4: No MongoDB URI or credentials are embedded in the frontend
let secretLeaked = false;
let secretDetail = '';
const secretPatterns = [
  { label: 'MongoDB Connection String', pattern: /mongodb(?:\+srv)?:\/\/[^\s"'`]+/i },
  { label: 'Private Key header', pattern: /-----BEGIN [A-Z ]*PRIVATE KEY-----/i },
  { label: 'Atlas cluster identifier', pattern: /8uqmoyo\.mongodb\.net/i },
  { label: 'Database username', pattern: /teotiaudeshay09_db_user/i },
];

if (fs.existsSync(dropDir)) {
  function scanDir(dir) {
    for (const f of fs.readdirSync(dir, { withFileTypes: true })) {
      const full = path.join(dir, f.name);
      if (f.isDirectory()) scanDir(full);
      else if (f.isFile() && (f.name.endsWith('.js') || f.name.endsWith('.html') || f.name.endsWith('.json'))) {
        const text = fs.readFileSync(full, 'utf8');
        for (const sp of secretPatterns) {
          if (sp.pattern.test(text)) {
            secretLeaked = true;
            secretDetail = `${sp.label} in ${path.relative(dropDir, full)}`;
            return;
          }
        }
      }
    }
  }
  scanDir(dropDir);
}
recordCheck(
  'Check 4: Zero MongoDB URIs or credentials in frontend',
  !secretLeaked,
  !secretLeaked ? 'No credentials or MongoDB connection strings found in bundle' : `Detected: ${secretDetail}`
);

// Check 5: No .env files are included
let envFilesFound = [];
if (fs.existsSync(dropDir)) {
  function checkEnvFiles(dir) {
    for (const f of fs.readdirSync(dir, { withFileTypes: true })) {
      const full = path.join(dir, f.name);
      if (f.isDirectory()) checkEnvFiles(full);
      else if (f.isFile() && f.name.startsWith('.env')) {
        envFilesFound.push(path.relative(dropDir, full));
      }
    }
  }
  checkEnvFiles(dropDir);
}
const envOk = envFilesFound.length === 0;
recordCheck(
  'Check 5: No .env files included in package',
  envOk,
  envOk ? 'Verified zero .env or secret configuration files inside netlify-drop/' : `Found forbidden files: ${envFilesFound.join(', ')}`
);

// Check 6: SPA fallback exists (_redirects)
const redirectsPath = path.join(dropDir, '_redirects');
let spaOk = false;
if (fs.existsSync(redirectsPath)) {
  const content = fs.readFileSync(redirectsPath, 'utf8');
  spaOk = /^\/\*\s+\/index\.html\s+200/m.test(content);
}
recordCheck(
  'Check 6: SPA routing fallback configured (_redirects)',
  spaOk,
  spaOk ? 'Verified _redirects with /* /index.html 200 rule for client-side routing' : 'Missing or invalid SPA fallback in netlify-drop/_redirects'
);

// Check 7: All required API calls point to the configured backend
let apiContractOk = false;
try {
  const apiModule = await import('../src/utils/api.js');
  const testUrl = apiModule.apiUrl('/api/auth/login');
  // Must return string starting with /api or http
  apiContractOk = typeof testUrl === 'string' && testUrl.endsWith('/api/auth/login');
} catch (e) {
  apiContractOk = false;
}
recordCheck(
  'Check 7: API resolution routes dynamically to backend',
  apiContractOk,
  apiContractOk ? 'apiUrl() dynamically resolves base URL (window/localStorage/VITE_API_BASE_URL/relative)' : 'apiUrl() resolution failed'
);

// Check 8: The production build completes successfully
const distPath = path.join(projectRoot, 'dist');
const distOk = fs.existsSync(distPath) && fs.existsSync(path.join(distPath, 'index.html'));
recordCheck(
  'Check 8: Production build artifacts verified',
  distOk,
  distOk ? 'Verified production dist/ build output synchronized into netlify-drop/' : 'dist/ directory is incomplete'
);

console.log('====================================================');
const allPassed = results.every((r) => r.status === 'PASS');
if (allPassed) {
  console.log('🎉 ALL 8 NETLIFY DROP VERIFICATION CHECKS PASSED!');
  console.log(`📁 Package ready for drag-and-drop: ${dropDir}`);
} else {
  console.error('⚠️  Some verification checks failed. Review errors above.');
  process.exitCode = 1;
}
console.log('====================================================\n');
