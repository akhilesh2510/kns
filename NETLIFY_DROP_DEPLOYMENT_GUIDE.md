# Netlify Drop & Standalone Backend Deployment Guide

This guide provides the complete, production-verified workflow for deploying the **Kashi Nath Steels Portal** using **Netlify Drop** for the static frontend and hosting the backend API independently on **Render**, **Railway**, or any Node.js host.

---

## 1. Architectural Overview

```
┌─────────────────────────────────┐           ┌─────────────────────────────────┐
│   Netlify Drop (Static Site)    │  HTTPS    │   Standalone Backend Service    │  MongoDB   ┌────────────────┐
│   Hosted on: Netlify CDN        │ ────────> │   Hosted on: Render / Railway   │ ─────────> │  MongoDB Atlas │
│   Folder: netlify-drop/         │  (CORS)   │   Entry: server/standaloneServer   │   (TLS)    │  Cluster (KNS) │
└─────────────────────────────────┘           └─────────────────────────────────┘            └────────────────┘
```

- **Frontend (`netlify-drop/`)**: Static SPA compiled with Vite + React 19, including `_redirects` for client-side routing. Zero secrets or server dependencies.
- **Backend (`server/standaloneServer.js`)**: Standalone Node.js 20 microservice exposing `/api/auth/*`, `/api/db/*`, and `/api/health`.
- **Database**: MongoDB Atlas via `MONGODB_URI` environment variable on the backend.

---

## 2. Step 1: Deploy the Backend API (Render / Railway / VPS)

### Option A: Render.com (Recommended Free/Low-Cost)
1. Push your repository to GitHub or GitLab.
2. Log in to [dashboard.render.com](https://dashboard.render.com/) $\rightarrow$ Click **New +** $\rightarrow$ **Web Service**.
3. Select your repository and configure:
   - **Name**: `kashinath-steels-api`
   - **Environment**: `Node`
   - **Build Command**: `npm install`
   - **Start Command**: `npm run start:backend`
4. Under **Environment Variables**, add:
   - `MONGODB_URI`: `mongodb+srv://<username>:<password>@cluster0.8uqmoyo.mongodb.net/KNSPL?retryWrites=true&w=majority`
   - `AUTH_SESSION_SECRET`: A random 32+ character string (e.g. `knspl-auth-secret-session-key-2026-prod`)
   - `ALLOWED_ORIGIN`: Your Netlify site URL (e.g. `https://your-site.netlify.app` or `*`)
   - `PORT`: `5000` (or leave default, Render sets this automatically)
   - `LOG_DIR`: *(Optional)* `/var/data/logs` (if Render Persistent Disk is attached)
5. **Persistent File-Based Logging (Render Disk Configuration)**:
   - *Default (Ephemeral)*: On Render without a persistent disk, log files (`logs/production.log`) are written to local disk during runtime but are lost on service redeployment or restart.
   - *To Persist Across Redeployments*: In Render Dashboard $\rightarrow$ Web Service $\rightarrow$ **Disks** $\rightarrow$ **Add Disk** $\rightarrow$ Mount Path: `/var/data`. Then set `LOG_DIR=/var/data/logs`. The backend will automatically write structured logs to the mounted persistent disk with automatic 10MB rotation and 5-file retention.
6. Click **Create Web Service**.
7. Once deployed, test your backend URL in the browser:
   `https://kashinath-steels-api.onrender.com/api/health`
   Should return: `{"status":"OK","service":"Kashi Nath Steels API",...}`

### Option B: Railway.app
1. Go to [railway.app](https://railway.app/) $\rightarrow$ **New Project** $\rightarrow$ **Deploy from GitHub repo**.
2. Set Start Command: `npm run start:backend`.
3. Add environment variables: `MONGODB_URI`, `AUTH_SESSION_SECRET`, `ALLOWED_ORIGIN`.

---

## 3. Step 2: Build the Netlify Drop Frontend Package

Once you have your backend URL (e.g., `https://kashinath-steels-api.onrender.com`):

1. Set `VITE_API_BASE_URL` and build the drop folder:
   ```bash
   VITE_API_BASE_URL=https://kashinath-steels-api.onrender.com npm run build:drop
   ```
   *(If testing locally, you can omit `VITE_API_BASE_URL` or configure it at runtime in the browser console via `localStorage.setItem('inventory_app_api_base_url', 'https://your-backend-url')`)*.

2. The automated verification suite will run and validate all 8 security and integrity checks:
   ```text
   ✅ PASS | Check 1: Root index.html exists
   ✅ PASS | Check 2: Required frontend assets exist
   ✅ PASS | Check 3: No localhost API URLs in production assets
   ✅ PASS | Check 4: Zero MongoDB URIs or credentials in frontend
   ✅ PASS | Check 5: No .env files included in package
   ✅ PASS | Check 6: SPA routing fallback configured (_redirects)
   ✅ PASS | Check 7: API resolution routes dynamically to backend
   ✅ PASS | Check 8: Production build artifacts verified
   ```

---

## 4. Step 3: Deploy via Netlify Drop

1. Open your browser and navigate to:
   [https://app.netlify.com/drop](https://app.netlify.com/drop) (or log in to Netlify $\rightarrow$ **Sites** $\rightarrow$ scroll to the Drop box).
2. Open Finder / File Explorer on your computer.
3. Locate the folder:
   `/Users/akhileshagarwal/Downloads/Final_Version 3/netlify-drop`
4. Drag and drop the **`netlify-drop` folder directly into the Netlify Drop box**.
5. Netlify will upload and instantly publish the site with a live URL (e.g. `https://peaceful-lake-12345.netlify.app`).

---

## 5. Step 4: MongoDB Atlas Network Access Requirement

Ensure MongoDB Atlas allows incoming connections from the backend host:

1. Log in to [MongoDB Atlas](https://cloud.mongodb.com/).
2. Navigate to **Security** $\rightarrow$ **Network Access**.
3. Confirm an entry exists for:
   - **IP Address**: `0.0.0.0/0` (Allow access from anywhere)
   - Status: Active
4. This ensures your cloud backend (Render, Railway, etc.) can reach the MongoDB cluster without IP blocks.

---

## 6. Post-Deployment Verification Checklist

| Test Item | Verification Steps | Expected Result |
|---|---|---|
| **Site Load** | Visit your Netlify Drop URL | App renders immediately with Limestone Light or Charcoal Dark theme. |
| **Client-Side Routing** | Navigate to `/orders`, `/inventory`, then press **Refresh (F5)** | Page reloads smoothly without 404 error (verified by `_redirects`). |
| **Backend Health** | Visit `<backend-url>/api/health` in browser | Returns `{"status":"OK",...}` with HTTP 200. |
| **Sales Login** | Login as Sales with `sales123` | Logs in and displays Sales dashboard with view/order access. |
| **Manager Login** | Login as Manager with `manager567` | Logs in and displays PO/Planning workflow modules. |
| **Admin Login** | Login as Admin with `Udeshay2714#` | Full administrative controls unlocked (approvals, dispatch, audits). |
| **MongoDB Live Data** | Click the **MongoDB Status pill** in the navbar | Shows "Connected to MongoDB Atlas (KNSPL)" with live document counts. |
