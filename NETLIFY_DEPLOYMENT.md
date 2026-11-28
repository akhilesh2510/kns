# Netlify Deployment Guide – Kashi Nath Steels Portal

## Architecture Overview

This application uses:
- **Frontend**: React + Vite (`dist/`, copied to `netlify-deploy/`)
- **Serverless API**: Netlify Functions (`netlify/functions/auth-api.mjs` and `netlify/functions/db-api.mjs`) backed by `server/authHandler.js` and `server/dbApiHandler.js`
- **Database**: MongoDB Atlas via `MONGO_URI` / `MONGODB_URI` (server-side only)

> **Important Note on Netlify Drop vs. Full Netlify Deployment:**
> Netlify Drop (`netlify-deploy/`) uploads **static frontend files only** and does **not** deploy `netlify/functions/` or environment variables.
> - **Recommended (Full Stack on Netlify)**: Deploy via Git or Netlify CLI (`netlify deploy --prod`) so both the frontend (`dist/`) and the serverless functions (`netlify/functions/auth-api.mjs`, `netlify/functions/db-api.mjs`) run on the same origin.
> - **If using Netlify Drop (`netlify-deploy/`)**: You must host the backend/functions separately (for example, on a Netlify site connected via Git/CLI) and build the Drop folder with `VITE_API_BASE_URL=https://your-backend-site.netlify.app npm run deploy:prepare`.

---

## 1. Required Environment Variables

Set these in **Netlify Site Configuration -> Environment variables** (never in `netlify.toml` or frontend code):

| Variable | Required | Purpose |
|---|---|---|
| `MONGODB_URI` or `MONGO_URI` | Yes | MongoDB Atlas connection string |
| `AUTH_SESSION_SECRET` | Recommended | Secret key for HMAC-SHA256 session tokens |
| `ALLOWED_ORIGIN` | Optional | Comma-separated frontend origins for CORS (if frontend is hosted separately) |
| `AUTH_ADMIN_PASSWORD_HASH` | Optional | Bcrypt hash override for Admin login |
| `AUTH_MANAGER_PASSWORD_HASHES` | Optional | Comma-separated bcrypt hash overrides for Manager login |

---

## 2. Build & Prepare Deployment Folder

Run the single automated command:

```bash
npm run deploy:prepare
```

This will:
1. Build the production frontend (`vite build`) into `dist/`.
2. Populate `netlify-deploy/` with compiled HTML, JS, CSS, static assets, and `_redirects`.
3. Scan production JS bundles to confirm zero secrets or localhost API URLs are embedded.
4. Validate that `MONGO_URI` or `MONGODB_URI` is defined in `.env` or environment variables.

---

## 3. Environment Variable Setup Script

If you have Netlify CLI installed and linked (`npm install -g netlify-cli && netlify login && netlify link`):

```bash
./scripts/setup-netlify-env.sh
```

This runs `netlify env:import .env` without printing secret values.
