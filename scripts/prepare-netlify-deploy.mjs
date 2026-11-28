import fs from 'node:fs';
import path from 'node:path';
import { execSync } from 'node:child_process';

const rootDir = process.cwd();
const distDir = path.join(rootDir, 'dist');
const deployDir = path.join(rootDir, 'netlify-deploy');
const envPath = path.join(rootDir, '.env');

console.log('1. Building optimized production frontend...');
execSync('npm run build', { stdio: 'inherit', cwd: rootDir });

if (!fs.existsSync(distDir)) {
  throw new Error('Production build failed: dist/ directory was not created.');
}

console.log('2. Preparing netlify-deploy/ folder...');
fs.rmSync(deployDir, { recursive: true, force: true });
fs.cpSync(distDir, deployDir, { recursive: true });

// Ensure no .env files are ever placed in netlify-deploy/
for (const entry of fs.readdirSync(deployDir)) {
  if (entry.startsWith('.env')) {
    fs.rmSync(path.join(deployDir, entry), { recursive: true, force: true });
  }
}

// Verify _redirects exists
const redirectsPath = path.join(deployDir, '_redirects');
if (!fs.existsSync(redirectsPath)) {
  throw new Error('Missing _redirects in netlify-deploy/.');
}

// Scan production JS bundles to ensure no secrets or localhost URLs leaked
console.log('3. Scanning production bundle for leaked secrets or localhost URLs...');
const assetsDir = path.join(deployDir, 'assets');
const forbiddenPatterns = [
  { label: 'MongoDB Connection String', pattern: /mongodb(?:\+srv)?:\/\/[^\s"'`]+/i },
  { label: 'Private Key header', pattern: /-----BEGIN [A-Z ]*PRIVATE KEY-----/i },
  { label: 'Localhost API URL', pattern: /http:\/\/localhost:\d+\/api/i },
];

if (fs.existsSync(assetsDir)) {
  for (const file of fs.readdirSync(assetsDir)) {
    if (!file.endsWith('.js')) continue;
    const content = fs.readFileSync(path.join(assetsDir, file), 'utf8');
    for (const check of forbiddenPatterns) {
      if (check.pattern.test(content)) {
        throw new Error(`Security check failed: Found ${check.label} in ${file}`);
      }
    }
  }
}

// Validate local .env variable names (never printing values)
console.log('4. Checking environment variable configuration...');
let hasMongoVar = Boolean(process.env.MONGO_URI || process.env.MONGODB_URI);
if (!hasMongoVar && fs.existsSync(envPath)) {
  const envContent = fs.readFileSync(envPath, 'utf8');
  hasMongoVar = /^\s*(?:MONGO_URI|MONGODB_URI)=.+$/m.test(envContent);
}

if (!hasMongoVar) {
  console.warn('⚠️  Warning: Neither MONGO_URI nor MONGODB_URI was found in .env or environment.');
} else {
  console.log('✅ Verified MongoDB URI variable is defined in environment/.env.');
}

console.log(`✅ Netlify deployment folder ready at: ${deployDir}`);
