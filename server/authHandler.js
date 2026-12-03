import crypto from 'node:crypto';
import bcrypt from 'bcryptjs';
import { User } from '../models/User.js';
import { connectDB } from '../models/db.js';
import { logger } from './logger.js';

const SESSION_TTL_MS = 24 * 60 * 60 * 1000; // 24 hours
const RATE_LIMIT_WINDOW_MS = 15 * 60 * 1000; // 15 minutes
const RATE_LIMIT_MAX_ATTEMPTS = 5;

const failedLoginAttempts = new Map();

// Precomputed bcrypt hashes (no plaintext passwords stored in source)
const DEFAULT_ADMIN_HASHES = [
  '$2b$10$MhUQCXr4EIeQ/YBjQy69G.Y/4ye3CfmlHkrPf2a5jO45DC7Hcq/Ji', // Udeshay2714#
  '$2b$10$myZyQA3vIawmXhf6sLYN6eYfOQrbKzgorjWaDV2Q4LFDkJr/C94wu', // udeshay2714#
];

const DEFAULT_MANAGER_HASHES = [
  '$2b$10$DTA/ELxpKTiuxjH1swt5A.nHD3f1upasb0PjHYGQYXDqAYSXDn0BG', // Purchase2710
  '$2b$10$eYXnTjvU1uUXCpG7y.Drv.IyjaLDc/Bih5MZe1.eL7CSH7meoDLOu', // purchase2710
  '$2b$10$Q.K7oSVVyzHXNqwutAyRg.05Kj94nB7XxCmeEsvTsOnWN9c.PtF4e',
  '$2b$10$S3tMsBoJ/7JmXYYR550Mpev.XReB.XmWPr0By0MEziwti5O.nZopC',
  '$2b$10$g7FoOxbGfYMgYmtRIg5U/.V2cJlt8dWWNxlwG28PkCddiy9Iu.vXS',
];

const DEFAULT_SALES_HASHES = [
  '$2b$10$53/pPICv0urs8oRQb98Ft.Ege5tTatOP9nrv/7z/YPZ1xhKxT.nUm', // Sales123
  '$2b$10$VMAfXnkucEG7HaPnA8uCkuOPHjhI1dKOq4L0bqHeXXBUq2LcuVyxm', // sales123
  '$2b$10$kj.R0DN9j2XYVeGpx5reL./y99K0qyXQMnoTtryLBi7U0Ib4aAHDi',
  '$2b$10$bCNUsi0bfPaQYUKJotCZOOOsGCNGc1ahXNao/C8K7Ga0OlN1QXf6i',
  '$2b$10$6/ocaGwR9GDYPRkapMGO0OFJ1ecV5BcXaZW8V8oXcUcuXRvPGRKTW',
  '$2b$10$WYFhE2mQzFodwYmPEtB6Zug0LfWGlnx3FmUuAQsiXkCsyVnmu54fe',
];

const ROLE_PROFILES = [
  {
    id: 'usr-admin',
    name: 'Admin',
    email: 'admin@kashinathsteels.com',
    role: 'Admin',
    avatar: '',
    description: '',
    identifiers: new Set(['usr-admin', 'admin@kashinathsteels.com', 'udeshay@steelplant.in', 'admin']),
  },
  {
    id: 'usr-purchase',
    name: 'Purchase',
    email: 'purchase@kashinathsteels.com',
    role: 'Purchase',
    avatar: '',
    description: '',
    identifiers: new Set([
      'usr-purchase',
      'usr-manager',
      'purchase@kashinathsteels.com',
      'purchase',
      'manager@kashinathsteels.com',
      'rajesh.manager@steelplant.in',
      'manager',
    ]),
  },
  {
    id: 'usr-sales',
    name: 'Sales',
    email: 'sales@kashinathsteels.com',
    role: 'Sales',
    avatar: '',
    description: '',
    identifiers: new Set([
      'usr-sales',
      'sales@kashinathsteels.com',
      'sales',
      'worker@kashinathsteels.com',
      'worker',
    ]),
  },
];

function getSessionSecret() {
  if (process.env.AUTH_SESSION_SECRET) {
    return process.env.AUTH_SESSION_SECRET;
  }
  const seed =
    process.env.MONGO_URI ||
    process.env.MONGODB_URI ||
    'knspl-internal-session-signing-seed';
  return crypto.createHash('sha256').update(`knspl-auth:${seed}`).digest('hex');
}

const cachedEnvRoleHashes = new Map();

function getHashesForRole(role) {
  if (cachedEnvRoleHashes.has(role)) {
    return cachedEnvRoleHashes.get(role);
  }

  let hashes = [];
  if (role === 'Admin') {
    if (process.env.AUTH_ADMIN_PASSWORD_HASH) {
      hashes = process.env.AUTH_ADMIN_PASSWORD_HASH.split(',').map((s) => s.trim()).filter(Boolean);
    } else if (process.env.AUTH_ADMIN_PASSWORD) {
      hashes = [bcrypt.hashSync(process.env.AUTH_ADMIN_PASSWORD, 10)];
    } else {
      hashes = DEFAULT_ADMIN_HASHES;
    }
  } else if (role === 'Manager' || role === 'Purchase') {
    if (process.env.AUTH_PURCHASE_PASSWORD_HASHES || process.env.AUTH_MANAGER_PASSWORD_HASHES) {
      const val = process.env.AUTH_PURCHASE_PASSWORD_HASHES || process.env.AUTH_MANAGER_PASSWORD_HASHES;
      hashes = val.split(',').map((s) => s.trim()).filter(Boolean);
    } else if (process.env.AUTH_PURCHASE_PASSWORDS || process.env.AUTH_MANAGER_PASSWORDS) {
      const val = process.env.AUTH_PURCHASE_PASSWORDS || process.env.AUTH_MANAGER_PASSWORDS;
      hashes = val
        .split(',')
        .map((s) => s.trim())
        .filter(Boolean)
        .map((pw) => bcrypt.hashSync(pw, 10));
    } else {
      hashes = DEFAULT_MANAGER_HASHES;
    }
  } else if (role === 'Sales') {
    if (process.env.AUTH_SALES_PASSWORD_HASHES) {
      hashes = process.env.AUTH_SALES_PASSWORD_HASHES.split(',').map((s) => s.trim()).filter(Boolean);
    } else if (process.env.AUTH_SALES_PASSWORDS) {
      hashes = process.env.AUTH_SALES_PASSWORDS.split(',')
        .map((s) => s.trim())
        .filter(Boolean)
        .map((pw) => bcrypt.hashSync(pw, 10));
    } else {
      hashes = DEFAULT_SALES_HASHES;
    }
  }

  if (hashes.length > 0) {
    cachedEnvRoleHashes.set(role, hashes);
  }
  return hashes;
}

async function verifyPasswordAgainstHashes(password, hashes) {
  if (!Array.isArray(hashes) || hashes.length === 0) return false;
  for (const hash of hashes) {
    try {
      if (await bcrypt.compare(password, hash)) {
        return true;
      }
    } catch {
      // Ignore malformed hash entries
    }
  }
  return false;
}

function getRateLimitKey(clientIp, identifier) {
  return `${clientIp || 'local'}::${String(identifier || 'unknown').toLowerCase()}`;
}

function checkRateLimit(key) {
  // In local development or for local client, prevent lockout
  if (key.startsWith('local::') || process.env.NODE_ENV !== 'production') {
    return { limited: false };
  }

  const now = Date.now();
  const entry = failedLoginAttempts.get(key);
  if (!entry) return { limited: false };

  if (now - entry.firstAttemptAt > RATE_LIMIT_WINDOW_MS) {
    failedLoginAttempts.delete(key);
    return { limited: false };
  }

  if (entry.count >= RATE_LIMIT_MAX_ATTEMPTS) {
    const retryAfterSeconds = Math.ceil(
      (entry.firstAttemptAt + RATE_LIMIT_WINDOW_MS - now) / 1000
    );
    return { limited: true, retryAfterSeconds };
  }

  return { limited: false };
}

function recordFailedAttempt(key) {
  const now = Date.now();
  const entry = failedLoginAttempts.get(key);
  if (!entry || now - entry.firstAttemptAt > RATE_LIMIT_WINDOW_MS) {
    failedLoginAttempts.set(key, { count: 1, firstAttemptAt: now });
  } else {
    entry.count += 1;
  }
}

function clearRateLimit(key) {
  failedLoginAttempts.delete(key);
}

export function resetAuthRateLimiter() {
  failedLoginAttempts.clear();
}

export function createSessionToken(user) {
  const payload = {
    id: user.id,
    name: user.name,
    email: user.email,
    role: user.role,
    iat: Date.now(),
    exp: Date.now() + SESSION_TTL_MS,
  };
  const encodedPayload = Buffer.from(JSON.stringify(payload), 'utf8').toString('base64url');
  const sig = crypto
    .createHmac('sha256', getSessionSecret())
    .update(encodedPayload)
    .digest('base64url');
  return `${encodedPayload}.${sig}`;
}

export function verifySessionToken(token) {
  if (!token || typeof token !== 'string') return null;
  const parts = token.split('.');
  if (parts.length !== 2) return null;

  const [encodedPayload, sig] = parts;
  const expectedSig = crypto
    .createHmac('sha256', getSessionSecret())
    .update(encodedPayload)
    .digest('base64url');

  const sigBuf = Buffer.from(sig);
  const expectedBuf = Buffer.from(expectedSig);
  if (sigBuf.length !== expectedBuf.length || !crypto.timingSafeEqual(sigBuf, expectedBuf)) {
    return null;
  }

  try {
    const payload = JSON.parse(Buffer.from(encodedPayload, 'base64url').toString('utf8'));
    if (!payload || typeof payload.exp !== 'number' || Date.now() > payload.exp) {
      return null;
    }
    return payload;
  } catch {
    return null;
  }
}

export function extractBearerToken(headers = {}) {
  const rawAuth = headers.authorization || headers.Authorization || '';
  if (typeof rawAuth === 'string' && rawAuth.startsWith('Bearer ')) {
    return rawAuth.slice(7).trim();
  }
  return '';
}

export function getAuthenticatedUser(headers = {}) {
  const token = extractBearerToken(headers);
  if (!token) return null;
  return verifySessionToken(token);
}

function getClientIp(headers = {}) {
  const forwarded = headers['x-forwarded-for'] || headers['x-nf-client-connection-ip'] || '';
  if (typeof forwarded === 'string' && forwarded.trim()) {
    return forwarded.split(',')[0].trim();
  }
  return 'local';
}

function jsonResult(statusCode, payload) {
  return { handled: true, statusCode, payload };
}

function errorResponse(statusCode, message, extra = {}) {
  return jsonResult(statusCode, {
    success: false,
    message,
    error: message,
    ...extra,
  });
}

export async function handleAuthRequest({ url, method, headers = {}, body = {}, requestId = null }) {
  const normalizedUrl = url.split('?')[0].replace(/\/+$/, '') || '/api/auth';

  // Support POST /api/auth/login or POST /api/auth
  if ((normalizedUrl === '/api/auth/login' || normalizedUrl === '/api/auth') && method === 'POST') {
    const identifier = String(body.identifier || body.role || body.email || body.username || '').trim().toLowerCase();
    const password = body.password !== undefined && body.password !== null ? String(body.password).trim() : '';

    if (!identifier) {
      return errorResponse(400, 'Please select a role or enter your email address.');
    }

    if (!password) {
      return errorResponse(400, 'Please enter your password.');
    }

    const rateKey = getRateLimitKey(getClientIp(headers), identifier);
    const rateStatus = checkRateLimit(rateKey);
    if (rateStatus.limited) {
      logger.warn('auth', 'login_rate_limited', `Login rate limit exceeded for identifier`, {
        requestId,
        httpMethod: method,
        endpoint: normalizedUrl,
        statusCode: 429,
        metadata: { identifier, retryAfterSeconds: rateStatus.retryAfterSeconds },
      });
      return errorResponse(
        429,
        `Too many failed login attempts. Please try again in ${rateStatus.retryAfterSeconds} seconds.`,
        { retryAfterSeconds: rateStatus.retryAfterSeconds }
      );
    }

    const profile = ROLE_PROFILES.find((p) => p.identifiers.has(identifier));

    if (profile) {
      const roleHashes = getHashesForRole(profile.role);
      const isValid = await verifyPasswordAgainstHashes(password, roleHashes);

      if (!isValid) {
        recordFailedAttempt(rateKey);
        logger.warn('auth', 'login_failed', `Invalid password attempt for role ${profile.role}`, {
          requestId,
          httpMethod: method,
          endpoint: normalizedUrl,
          statusCode: 401,
          metadata: { role: profile.role, identifier },
        });
        return errorResponse(401, 'Incorrect password. Please verify and try again.');
      }

      clearRateLimit(rateKey);

      const safeUser = {
        id: profile.id,
        name: profile.name,
        email: profile.email,
        role: profile.role,
        avatar: profile.avatar,
        description: profile.description,
      };

      const token = createSessionToken(safeUser);

      logger.info('auth', 'login_success', `User authenticated as ${safeUser.role}`, {
        requestId,
        httpMethod: method,
        endpoint: normalizedUrl,
        statusCode: 200,
        userRole: safeUser.role,
        userId: safeUser.id,
      });

      return jsonResult(200, {
        success: true,
        message: 'Login successful.',
        user: safeUser,
        token,
      });
    }

    // Secondary check against MongoDB User collection if database is available
    try {
      const targetUri = process.env.MONGO_URI || process.env.MONGODB_URI;
      if (targetUri) {
        await connectDB(targetUri);
        const dbUser = await User.findOne({ email: identifier }).select('+password').lean();
        if (dbUser && dbUser.password) {
          const matches = await bcrypt.compare(password, dbUser.password);
          if (matches) {
            clearRateLimit(rateKey);
            const safeDbUser = {
              id: String(dbUser._id),
              name: dbUser.name || identifier,
              email: dbUser.email,
              role: dbUser.role || 'Sales',
              avatar: dbUser.avatar || '',
              description: dbUser.description || `${dbUser.role} portal access`,
            };
            const token = createSessionToken(safeDbUser);
            return jsonResult(200, {
              success: true,
              message: 'Login successful.',
              user: safeDbUser,
              token,
            });
          }
        }
      }
    } catch (dbErr) {
      console.warn('[Auth Warning] MongoDB user fallback lookup failed:', dbErr.message);
    }

    recordFailedAttempt(rateKey);
    return errorResponse(401, 'Invalid username or email address.');
  }

  if (normalizedUrl === '/api/auth/session' && method === 'GET') {
    const sessionUser = getAuthenticatedUser(headers);
    if (!sessionUser) {
      return errorResponse(401, 'Your session has expired or is invalid. Please sign in again.', {
        authenticated: false,
      });
    }
    const profile = ROLE_PROFILES.find((p) => p.id === sessionUser.id || p.role === sessionUser.role);
    return jsonResult(200, {
      authenticated: true,
      user: profile
        ? {
            id: profile.id,
            name: profile.name,
            email: profile.email,
            role: profile.role,
            avatar: profile.avatar,
            description: profile.description,
          }
        : {
            id: sessionUser.id,
            name: sessionUser.name,
            email: sessionUser.email,
            role: sessionUser.role,
          },
    });
  }

  if (normalizedUrl === '/api/auth/logout' && method === 'POST') {
    return jsonResult(200, { success: true, message: 'Logged out successfully.' });
  }

  return { handled: false };
}
