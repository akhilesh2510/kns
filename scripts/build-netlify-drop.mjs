/**
 * Build & Package Netlify Drop Distribution Folder
 *
 * Steps:
 * 1. Runs production Vite build (`npm run build`)
 * 2. Prepares netlify-drop/ directory
 * 3. Copies compiled static assets from dist/
 * 4. Ensures _redirects contains SPA routing fallback
 * 5. Sanitizes directory against secrets or .env files
 * 6. Executes automated verification suite (scripts/verify-netlify-drop.mjs)
 */

import fs from 'node:fs';
import path from 'node:path';
import { execSync } from 'node:child_process';

const projectRoot = process.cwd();
const distDir = path.join(projectRoot, 'dist');
const dropDir = path.join(projectRoot, 'netlify-drop');

console.log('====================================================');
console.log('📦 Building Netlify Drop Production Package');
console.log('====================================================');

// Step 1: Run production Vite build
console.log('1. Compiling frontend assets with Vite...');
execSync('npm run build', { stdio: 'inherit', cwd: projectRoot });

if (!fs.existsSync(distDir) || !fs.existsSync(path.join(distDir, 'index.html'))) {
  throw new Error('Vite build failed: dist/index.html was not generated.');
}

// Step 2: Clean and recreate netlify-drop/
console.log('2. Preparing clean netlify-drop/ directory...');
fs.rmSync(dropDir, { recursive: true, force: true });
fs.mkdirSync(dropDir, { recursive: true });

// Step 3: Copy compiled files from dist/ to netlify-drop/
console.log('3. Copying static frontend files into netlify-drop/...');
fs.cpSync(distDir, dropDir, { recursive: true });

// Step 4: Ensure _redirects file has correct SPA routing rule
console.log('4. Configuring SPA routing fallback in netlify-drop/_redirects...');
const redirectsContent = '/*    /index.html   200\n';
fs.writeFileSync(path.join(dropDir, '_redirects'), redirectsContent, 'utf8');

// Step 5: Sanitize against any accidental secret files or .env files
console.log('5. Sanitizing netlify-drop/ against unwanted files...');
for (const entry of fs.readdirSync(dropDir)) {
  if (entry.startsWith('.env') || entry === 'netlify.toml' || entry === '.netlify') {
    fs.rmSync(path.join(dropDir, entry), { recursive: true, force: true });
  }
}

// Step 6: Run verification suite
console.log('6. Running automated verification checks...\n');
execSync('node scripts/verify-netlify-drop.mjs', { stdio: 'inherit', cwd: projectRoot });
