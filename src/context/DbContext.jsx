import React, { createContext, useContext, useState, useEffect, useCallback, useRef } from 'react';
import { apiUrl, getAuthHeaders, getStoredAuthToken, safeFetchJson } from '../utils/api';
import { useAuth } from './AuthContext';

const DbContext = createContext(null);

export const DbProvider = ({ children }) => {
  const { isAuthenticated, currentUser } = useAuth();
  const inFlightDbFetchRef = useRef(null);
  const inFlightRejectedFetchRef = useRef(null);
  const inFlightRejectedCountRef = useRef(null);
  const inFlightApprovalFetchRef = useRef(null);
  // Stored MongoDB URI (fallback or env)
  const [dbUri, setDbUri] = useState(() => {
    return localStorage.getItem('inventory_app_mongodb_uri') || '';
  });

  // DB Connection & Status
  const [dbStatus, setDbStatus] = useState({
    isConfigured: true,
    isConnected: false,
    uriMasked: '',
    dbName: 'KNSPL',
    host: '',
    message: 'Connecting to MongoDB Atlas...',
  });

  // Map of items confirmed in MongoDB: { [identifier]: { isInDb: boolean, docId: string, timestamp: string } }
  const [dbSyncedMap, setDbSyncedMap] = useState({});

  // DB Counts reported by MongoDB
  const [dbCounts, setDbCounts] = useState({
    products: 0,
    orders: 0,
    purchaseOrders: 0,
    approvalQueue: 0,
  });

  // Dedicated MongoDB-backed Approval Queue, Rejected Orders, & Audit Logs state
  const [approvalQueue, setApprovalQueue] = useState([]);
  const [rejectedOrders, setRejectedOrders] = useState([]);
  const [rejectedCount, setRejectedCount] = useState(null);
  const [isDbLoading, setIsDbLoading] = useState(() => Boolean(isAuthenticated && getStoredAuthToken()));
  const [latestDbData, setLatestDbData] = useState(null);
  const [auditLogs, setAuditLogs] = useState([]);

  // Transient UI activity logs (mirrors backend auditLogs)
  const [dbLogs, setDbLogs] = useState([]);

  // UI Toast
  const [activeToast, setActiveToast] = useState(null);

  // Modal open state
  const [isDbModalOpen, setIsDbModalOpen] = useState(false);

  // Sync mode: 'LIVE_DB' | 'LOCAL_OFFLINE'
  const [dataMode, setDataMode] = useState('LIVE_DB');

  const showToast = useCallback((toastData) => {
    const id = `toast-${Date.now()}`;
    setActiveToast({ id, ...toastData });
    setTimeout(() => {
      setActiveToast((current) => (current?.id === id ? null : current));
    }, 4500);
  }, []);

  // Fetch full data directly from MongoDB (authenticated sessions only, deduplicated)
  const fetchDbData = useCallback(async () => {
    if (!isAuthenticated || !getStoredAuthToken()) {
      return null;
    }
    if (inFlightDbFetchRef.current) {
      return inFlightDbFetchRef.current;
    }

    const requestPromise = (async () => {
      setIsDbLoading(true);
      try {
        const { res, data } = await safeFetchJson(apiUrl('/api/db/data'), {
          headers: getAuthHeaders(),
        });
        if (res.ok && data) {
          if (data.isConnected) {
            setDbStatus({
              isConfigured: true,
              isConnected: true,
              dbName: data.dbName || 'KNSPL',
              host: 'MongoDB Atlas',
              message: `Connected to MongoDB Atlas (${data.dbName || 'KNSPL'})`,
            });
            setDbCounts(data.counts || { products: 0, orders: 0, purchaseOrders: 0, approvalQueue: 0, rejectedOrders: 0 });
            setApprovalQueue(data.approvalQueue || []);
            if (Array.isArray(data.rejectedOrders)) {
              setRejectedOrders(data.rejectedOrders);
              setRejectedCount(data.rejectedOrders.filter((r) => r.status === 'rejected' || !r.status).length);
            }

            // Build confirmed in-db map from actual database documents
            const confirmedMap = {};
            (data.products || []).forEach((p) => {
              if (p.sku) confirmedMap[p.sku] = { isInDb: true, docId: p._id, collection: 'products' };
              if (p.coilNo) confirmedMap[p.coilNo] = { isInDb: true, docId: p._id, collection: 'products' };
            });
            (data.orders || []).forEach((o) => {
              const key = o.orderId || o.id;
              if (key) confirmedMap[key] = { isInDb: true, docId: o._id, collection: 'orders' };
            });
            (data.purchaseOrders || []).forEach((po) => {
              const key = po.poNumber || po.id;
              if (key) confirmedMap[key] = { isInDb: true, docId: po._id, collection: 'purchaseorders' };
            });

            setDbSyncedMap(confirmedMap);
            setLatestDbData(data);
            // Keep audit trail synchronized whenever database state refreshes
            safeFetchJson(apiUrl('/api/db/audit-logs'), {
              headers: getAuthHeaders(),
            }).then(({ res: auditRes, data: auditData }) => {
              if (auditRes.ok && auditData?.success && Array.isArray(auditData.auditLogs)) {
                setAuditLogs(auditData.auditLogs);
                setDbLogs(
                  auditData.auditLogs.map((a) => ({
                    id: a.auditId || a._id,
                    timestamp: a.timestamp || a.createdAt,
                    entity: a.entityType,
                    operation: a.action === 'CREATE' ? 'INSERT' : a.action === 'DELETE' ? 'DELETE' : a.action === 'UPDATE' ? 'UPDATE' : a.action,
                    action: a.action,
                    identifier: a.entityId,
                    name: a.entityId,
                    status: 'CONFIRMED_IN_DB',
                    isInDb: true,
                    collection: a.entityType,
                    performedBy: a.performedBy,
                    beforeValues: a.beforeValues,
                    afterValues: a.afterValues,
                    relatedIds: a.relatedIds,
                    remarks: a.remarks,
                    message:
                      a.remarks ||
                      `${a.action} on ${a.entityType} (${a.entityId}${a.relatedIds?.coilNo ? ` • Coil ${a.relatedIds.coilNo}` : ''}) by ${a.performedBy?.name || a.performedBy?.role || 'User'}`,
                  }))
                );
              }
            }).catch(() => {});
            return data;
          } else {
            setDbStatus((prev) => ({
              ...prev,
              isConnected: false,
              message: data.message || 'MongoDB not reachable',
            }));
          }
        }
      } catch (err) {
        setDbStatus((prev) => ({
          ...prev,
          isConnected: false,
          message: 'Offline / local mode',
        }));
      } finally {
        inFlightDbFetchRef.current = null;
        setIsDbLoading(false);
      }
      return null;
    })();

    inFlightDbFetchRef.current = requestPromise;
    return requestPromise;
  }, [isAuthenticated]);

  // ── AUDIT LOGS METHODS (MongoDB-Backed) ────────────────────────────────────
  const fetchAuditLogs = useCallback(async () => {
    if (!getStoredAuthToken()) return [];
    try {
      const { res, data } = await safeFetchJson(apiUrl('/api/db/audit-logs'), {
        headers: getAuthHeaders(),
      });
      if (res.ok && data?.success && Array.isArray(data.auditLogs)) {
        setAuditLogs(data.auditLogs);
        // Map into dbLogs shape for backwards compatibility in DbStatusModal
        setDbLogs(
          data.auditLogs.map((a) => ({
            id: a.auditId || a._id,
            timestamp: a.timestamp || a.createdAt,
            entity: a.entityType,
            operation: a.action === 'CREATE' ? 'INSERT' : a.action === 'DELETE' ? 'DELETE' : a.action === 'UPDATE' ? 'UPDATE' : a.action,
            action: a.action,
            identifier: a.entityId,
            name: a.entityId,
            status: 'CONFIRMED_IN_DB',
            isInDb: true,
            collection: a.entityType,
            performedBy: a.performedBy,
            beforeValues: a.beforeValues,
            afterValues: a.afterValues,
            relatedIds: a.relatedIds,
            remarks: a.remarks,
            message:
              a.remarks ||
              `${a.action} on ${a.entityType} (${a.entityId}${a.relatedIds?.coilNo ? ` • Coil ${a.relatedIds.coilNo}` : ''}) by ${a.performedBy?.name || a.performedBy?.role || 'User'}`,
          }))
        );
        return data.auditLogs;
      }
    } catch (e) {
      console.warn('[DbContext] Failed to fetch audit logs:', e.message);
    }
    return [];
  }, []);

  // ── APPROVAL QUEUE METHODS (MongoDB-Backed) ────────────────────────────────
  const fetchApprovalQueue = useCallback(async () => {
    if (!isAuthenticated || !getStoredAuthToken()) return [];
    if (inFlightApprovalFetchRef.current) return inFlightApprovalFetchRef.current;

    const promise = (async () => {
      try {
        const { res, data } = await safeFetchJson(apiUrl('/api/db/approval-queue'), {
          headers: getAuthHeaders(),
        });
        if (res.ok && data?.success) {
          setApprovalQueue(data.requests || []);
          return data.requests || [];
        }
        throw new Error(data?.message || `Failed to fetch approval queue (HTTP ${res.status})`);
      } finally {
        inFlightApprovalFetchRef.current = null;
      }
    })();

    inFlightApprovalFetchRef.current = promise;
    return promise;
  }, [isAuthenticated]);

  const submitApprovalRequest = useCallback(async (payload) => {
    try {
      const { res, data } = await safeFetchJson(apiUrl('/api/db/approval-queue/submit'), {
        method: 'POST',
        headers: getAuthHeaders({ 'Content-Type': 'application/json' }),
        body: JSON.stringify(payload),
      });
      if (res.ok && data?.success) {
        await fetchApprovalQueue();
        showToast({
          type: 'info',
          title: 'Request Sent for Admin Approval',
          message: data.message || 'Approval request submitted to MongoDB.',
        });
        return { success: true, request: data.request };
      }
      return { success: false, message: data?.message || 'Failed to submit approval request.' };
    } catch (err) {
      return { success: false, message: err.message };
    }
  }, [fetchApprovalQueue, showToast]);

  const approveApprovalRequest = useCallback(async (requestId, notes = '') => {
    try {
      const { res, data } = await safeFetchJson(apiUrl('/api/db/approval-queue/approve'), {
        method: 'POST',
        headers: getAuthHeaders({ 'Content-Type': 'application/json' }),
        body: JSON.stringify({ requestId, notes }),
      });
      if (res.ok && data?.success) {
        setApprovalQueue((prev) => prev.filter((r) => r.requestId !== requestId));
        showToast({
          type: 'success',
          title: 'Approval Granted',
          message: data.message || 'Request approved and business changes applied.',
        });
        await fetchDbData();
        return { success: true, data };
      }
      console.error('[Approval API Error]', { status: res.status, requestId, error: data?.error, message: data?.message });
      showToast({
        type: 'error',
        title: `Approval Failed (${res.status})`,
        message: data?.message || `Could not approve request (HTTP ${res.status}).`,
      });
      return { success: false, status: res.status, message: data?.message || 'Approval failed.' };
    } catch (err) {
      console.error('[Approval Network Error]', { requestId, status: err?.status, message: err.message });
      showToast({ type: 'error', title: 'Approval Request Error', message: err.message });
      return { success: false, status: err?.status || 0, message: err.message };
    }
  }, [fetchDbData, showToast]);

  const rejectApprovalRequest = useCallback(async (requestId, reason = '') => {
    try {
      const { res, data } = await safeFetchJson(apiUrl('/api/db/approval-queue/reject'), {
        method: 'POST',
        headers: getAuthHeaders({ 'Content-Type': 'application/json' }),
        body: JSON.stringify({ requestId, reason }),
      });
      if (res.ok && data?.success) {
        setApprovalQueue((prev) => prev.filter((r) => r.requestId !== requestId));
        if (data.rejectedOrder) {
          setRejectedOrders((prev) => {
            const filtered = prev.filter((r) => r.rejectedId !== data.rejectedOrder.rejectedId);
            const next = [data.rejectedOrder, ...filtered];
            setRejectedCount(next.filter((r) => r.status === 'rejected' || !r.status).length);
            return next;
          });
        }
        showToast({
          type: 'info',
          title: 'Request Rejected',
          message: data.message || 'Request rejected and moved to Rejected Requests Queue.',
        });
        void fetchDbData();
        return { success: true, data };
      }
      console.error('[Rejection API Error]', { status: res.status, requestId, error: data?.error, message: data?.message });
      showToast({
        type: 'error',
        title: `Rejection Failed (${res.status})`,
        message: data?.message || `Could not reject request (HTTP ${res.status}).`,
      });
      return { success: false, status: res.status, message: data?.message || 'Rejection failed.' };
    } catch (err) {
      console.error('[Rejection Network Error]', { requestId, status: err?.status, message: err.message });
      showToast({ type: 'error', title: 'Rejection Request Error', message: err.message });
      return { success: false, status: err?.status || 0, message: err.message };
    }
  }, [fetchDbData, showToast]);

  const fetchApprovalOrderDetail = useCallback(async ({ requestId, rejectedId, referenceId }) => {
    try {
      const { res, data } = await safeFetchJson(apiUrl('/api/db/approval-queue/detail'), {
        method: 'POST',
        headers: getAuthHeaders({ 'Content-Type': 'application/json' }),
        body: JSON.stringify({ requestId, rejectedId, referenceId }),
      });
      if (res.ok && data?.success) {
        return { success: true, ...data };
      }
      return { success: false, message: data?.message || 'Failed to load order details.' };
    } catch (err) {
      return { success: false, message: err.message };
    }
  }, []);

  // ── REJECTED ORDERS QUEUE METHODS (MongoDB-Backed) ────────────────────────
  const fetchRejectedCount = useCallback(async () => {
    if (!isAuthenticated || !getStoredAuthToken()) return null;
    if (inFlightRejectedCountRef.current) return inFlightRejectedCountRef.current;

    const promise = (async () => {
      try {
        const { res, data } = await safeFetchJson(apiUrl('/api/db/rejected-orders/count'), {
          headers: getAuthHeaders(),
        });
        if (res.ok && data?.success && typeof data.count === 'number') {
          setRejectedCount(data.count);
          return data.count;
        }
      } catch {
        // Fallback to full list fetch if count endpoint fails
      } finally {
        inFlightRejectedCountRef.current = null;
      }
      return null;
    })();

    inFlightRejectedCountRef.current = promise;
    return promise;
  }, [isAuthenticated]);

  const fetchRejectedOrders = useCallback(async () => {
    if (!isAuthenticated || !getStoredAuthToken()) return [];
    if (inFlightRejectedFetchRef.current) return inFlightRejectedFetchRef.current;

    const promise = (async () => {
      try {
        const { res, data } = await safeFetchJson(apiUrl('/api/db/rejected-orders'), {
          headers: getAuthHeaders(),
        });
        if (res.ok && data?.success) {
          const list = data.rejectedOrders || [];
          setRejectedOrders(list);
          setRejectedCount(
            typeof data.activeRejectedCount === 'number'
              ? data.activeRejectedCount
              : list.filter((r) => r.status === 'rejected' || !r.status).length
          );
          return list;
        }
        throw new Error(data?.message || `Failed to fetch rejected requests (HTTP ${res.status})`);
      } finally {
        inFlightRejectedFetchRef.current = null;
      }
    })();

    inFlightRejectedFetchRef.current = promise;
    return promise;
  }, [isAuthenticated]);

  const updateRejectedOrder = useCallback(async (rejectedId, updatedOrderData) => {
    try {
      const { res, data } = await safeFetchJson(apiUrl('/api/db/rejected-orders/update'), {
        method: 'POST',
        headers: getAuthHeaders({ 'Content-Type': 'application/json' }),
        body: JSON.stringify({ rejectedId, updatedOrderData }),
      });
      if (res.ok && data?.success) {
        showToast({
          type: 'info',
          title: 'Changes Saved',
          message: data.message || 'Rejected order draft updated in MongoDB.',
        });
        await fetchDbData();
        return { success: true, rejectedOrder: data.rejectedOrder };
      }
      showToast({
        type: 'error',
        title: 'Save Failed',
        message: data?.message || 'Could not update rejected order.',
      });
      return { success: false, message: data?.message || 'Update failed.' };
    } catch (err) {
      showToast({ type: 'error', title: 'Network Error', message: err.message });
      return { success: false, message: err.message };
    }
  }, [fetchDbData, showToast]);

  const resubmitRejectedOrder = useCallback(async (rejectedId, updatedOrderData, meta = {}) => {
    try {
      const { res, data } = await safeFetchJson(apiUrl('/api/db/rejected-orders/resubmit'), {
        method: 'POST',
        headers: getAuthHeaders({ 'Content-Type': 'application/json' }),
        body: JSON.stringify({ rejectedId, updatedOrderData, ...meta }),
      });
      if (res.ok && data?.success) {
        setRejectedOrders((prev) => {
          const next = prev.map((r) => (r.rejectedId === rejectedId ? { ...r, status: 'resubmitted' } : r));
          setRejectedCount(next.filter((r) => r.status === 'rejected' || !r.status).length);
          return next;
        });
        if (data.approvalRequest) {
          setApprovalQueue((prev) => [data.approvalRequest, ...prev]);
        }
        showToast({
          type: 'success',
          title: 'Resubmitted for Admin Approval',
          message: data.message || 'Corrected request sent back to Centralized Approval Queue.',
        });
        void fetchDbData();
        return { success: true, approvalRequest: data.approvalRequest };
      }
      showToast({
        type: 'error',
        title: 'Resubmission Failed',
        message: data?.message || 'Could not resubmit order.',
      });
      return { success: false, message: data?.message || 'Resubmission failed.' };
    } catch (err) {
      showToast({ type: 'error', title: 'Network Error', message: err.message });
      return { success: false, message: err.message };
    }
  }, [fetchDbData, showToast]);

  // Safe migration of existing pending inward requests from localStorage to MongoDB (only after auth)
  useEffect(() => {
    if (!isAuthenticated || !getStoredAuthToken()) return;
    const migrateLegacyPendingInwards = async () => {
      try {
        const legacyKey = 'kashi_nath_steel_pending_inwards_v1';
        const saved = localStorage.getItem(legacyKey);
        if (saved) {
          const parsed = JSON.parse(saved);
          if (Array.isArray(parsed) && parsed.length > 0) {
            const { res, data } = await safeFetchJson(apiUrl('/api/db/approval-queue/migrate-local'), {
              method: 'POST',
              headers: getAuthHeaders({ 'Content-Type': 'application/json' }),
              body: JSON.stringify({ localInwards: parsed }),
            });
            if (res.ok && data?.success) {
              console.log(`[Migration] Migrated ${data.migratedCount} local pending inwards to MongoDB`);
              localStorage.removeItem(legacyKey);
              await fetchDbData();
            }
          } else {
            localStorage.removeItem(legacyKey);
          }
        }
      } catch (err) {
        console.warn('[Migration] Error migrating legacy pending inwards:', err);
      }
    };
    migrateLegacyPendingInwards();
  }, [isAuthenticated, fetchDbData]);

  // Fetch DB data automatically once authenticated; clear sensitive state on logout
  useEffect(() => {
    if (!isAuthenticated || !getStoredAuthToken()) {
      setApprovalQueue([]);
      setRejectedOrders([]);
      setRejectedCount(null);
      setIsDbLoading(false);
      setLatestDbData(null);
      setAuditLogs([]);
      setDbLogs([]);
      setDbSyncedMap({});
      setDbCounts({ products: 0, orders: 0, purchaseOrders: 0, approvalQueue: 0, rejectedOrders: 0 });
      return;
    }

    let cancelled = false;
    if (['Admin', 'Purchase', 'Manager'].includes(currentUser?.role)) {
      void fetchRejectedCount();
    }

    fetchDbData().then(() => {
      if (!cancelled) {
        fetchAuditLogs();
      }
    });

    return () => {
      cancelled = true;
    };
  }, [isAuthenticated, currentUser?.role, fetchDbData, fetchRejectedCount, fetchAuditLogs]);

  // Push local items to MongoDB
  const syncLocalToDb = async (localData) => {
    try {
      const res = await fetch(apiUrl('/api/db/sync-local-to-db'), {
        method: 'POST',
        headers: getAuthHeaders({ 'Content-Type': 'application/json' }),
        body: JSON.stringify(localData),
      });
      const result = await res.json();
      if (result.success) {
        showToast({
          type: 'success',
          title: 'MongoDB Synchronized',
          message: result.message,
        });
        await fetchDbData();
      } else {
        showToast({
          type: 'error',
          title: 'Sync Failed',
          message: result.message,
        });
      }
      return result;
    } catch (err) {
      showToast({ type: 'error', title: 'Network Error', message: err.message });
      return { success: false, message: err.message };
    }
  };

  // Test DB connection
  const testConnection = async (targetUri) => {
    try {
      const res = await fetch(apiUrl('/api/db/test'), {
        method: 'POST',
        headers: getAuthHeaders({ 'Content-Type': 'application/json' }),
        body: JSON.stringify({ uri: targetUri || dbUri }),
      });
      const data = await res.json();
      if (data.success) {
        setDbStatus({
          isConfigured: true,
          isConnected: true,
          dbName: data.dbName || 'KNSPL',
          host: data.host || 'MongoDB Atlas',
          message: data.message,
        });
        showToast({
          type: 'success',
          title: 'MongoDB Connected',
          message: data.message,
        });
        fetchDbData();
      } else {
        setDbStatus((prev) => ({
          ...prev,
          isConnected: false,
          message: data.message,
        }));
        showToast({
          type: 'warning',
          title: 'Connection Test Failed',
          message: data.message,
        });
      }
      return data;
    } catch (err) {
      const msg = `Connection error: ${err.message}`;
      showToast({ type: 'error', title: 'Connection Error', message: msg });
      return { success: false, message: msg };
    }
  };

  // Save new MongoDB URI
  const saveMongoUri = async (newUri) => {
    const trimmed = (newUri || '').trim();
    setDbUri(trimmed);
    localStorage.setItem('inventory_app_mongodb_uri', trimmed);

    try {
      const res = await fetch(apiUrl('/api/db/save-uri'), {
        method: 'POST',
        headers: getAuthHeaders({ 'Content-Type': 'application/json' }),
        body: JSON.stringify({ uri: trimmed }),
      });
      const data = await res.json();
      if (data.success) {
        showToast({
          type: 'success',
          title: 'MongoDB URI Saved',
          message: 'Saved to .env file!',
        });
        testConnection(trimmed);
      }
      return data;
    } catch (err) {
      showToast({
        type: 'info',
        title: 'URI Saved Locally',
        message: 'Saved in browser storage for session.',
      });
      return { success: true };
    }
  };

  // Log and execute DB operations (INSERT, UPDATE, DELETE)
  const logDbOperation = async ({
    entity,
    operation = 'INSERT',
    identifier,
    name,
    payload,
  }) => {
    const key = identifier || payload?.sku || payload?.orderId || payload?.poNumber || payload?.id || `item-${Date.now()}`;
    const displayName = name || payload?.name || payload?.customerName || payload?.vendorName || key;

    let isInDb = false;
    let dbMessage = '';
    let docId = null;
    let targetCollection = (entity || 'records').toLowerCase() + 's';
    let opSucceeded = false;

    try {
      if (operation === 'DELETE') {
        const res = await fetch(apiUrl('/api/db/delete'), {
          method: 'POST',
          headers: getAuthHeaders({ 'Content-Type': 'application/json' }),
          body: JSON.stringify({
            entity,
            identifier: key,
            uri: dbUri,
          }),
        });

        const result = await res.json().catch(() => ({}));
        if (res.ok && result.success) {
          opSucceeded = true;
          isInDb = false;
          dbMessage = result.message || '';
          if (result.collection) targetCollection = result.collection;
        } else {
          dbMessage = result.message || `Delete failed (${res.status}).`;
        }
      } else if (operation === 'UPDATE') {
        const res = await fetch(apiUrl('/api/db/update'), {
          method: 'POST',
          headers: getAuthHeaders({ 'Content-Type': 'application/json' }),
          body: JSON.stringify({
            entity,
            identifier: key,
            data: payload,
            uri: dbUri,
          }),
        });

        const result = await res.json().catch(() => ({}));
        if (res.ok && result.success) {
          opSucceeded = true;
          isInDb = Boolean(result.isInDb);
          dbMessage = result.message || '';
          docId = result.docId || null;
          if (result.collection) targetCollection = result.collection;
        } else {
          dbMessage = result.message || `Update failed (${res.status}).`;
        }
      } else {
        // Default: INSERT
        const res = await fetch(apiUrl('/api/db/insert'), {
          method: 'POST',
          headers: getAuthHeaders({ 'Content-Type': 'application/json' }),
          body: JSON.stringify({
            entity,
            data: payload,
            uri: dbUri,
          }),
        });

        const result = await res.json().catch(() => ({}));
        if (res.ok && result.success) {
          opSucceeded = true;
          isInDb = Boolean(result.isInDb);
          dbMessage = result.message || '';
          docId = result.docId || null;
          if (result.collection) targetCollection = result.collection;
        } else {
          dbMessage = result.message || `Insert failed (${res.status}).`;
        }
      }
    } catch (err) {
      dbMessage = `Error contacting MongoDB: ${err.message}.`;
    }

    const friendlyEntities = {
      PurchaseOrder: 'Purchase Order',
      Product: 'Inventory Item',
      Order: 'Customer Order',
      PlanJob: 'Production Plan',
      Job: 'Production Job',
    };
    const entityLabel = friendlyEntities[entity] || entity;

    if (!opSucceeded) {
      showToast({
        type: 'error',
        title: `${entityLabel} Save Failed`,
        message: dbMessage || 'Database write failed. No changes were saved.',
      });
      return { success: false, isInDb: false, entity, operation, identifier: key, message: dbMessage };
    }

    const logStatus = operation === 'DELETE'
      ? 'DELETED_FROM_DB'
      : (operation === 'UPDATE' ? 'UPDATED_IN_DB' : 'INSERTED_IN_DB');

    setDbSyncedMap((prev) => {
      const next = { ...prev };
      if (operation === 'DELETE') {
        delete next[key];
      } else {
        next[key] = {
          isInDb,
          status: logStatus,
          timestamp: new Date().toISOString(),
          collection: targetCollection,
        };
      }
      return next;
    });

    if (operation === 'DELETE') {
      showToast({
        type: 'delete',
        title: `${entityLabel} Deleted`,
        message: `${displayName} was removed successfully.`,
      });
    } else if (operation === 'UPDATE') {
      showToast({
        type: 'update',
        title: `${entityLabel} Updated`,
        message: `${displayName} was updated successfully.`,
      });
    } else {
      showToast({
        type: 'create',
        title: `${entityLabel} Saved`,
        message: `${displayName} was saved successfully.`,
      });
    }

    await fetchDbData();
    await fetchAuditLogs();

    return {
      success: true,
      entity,
      operation,
      identifier: key,
      name: displayName,
      status: logStatus,
      isInDb,
      collection: targetCollection,
      docId,
      message: dbMessage,
    };
  };

  const isItemInDb = (identifier) => {
    if (!identifier) return false;
    return Boolean(dbSyncedMap[identifier]?.isInDb);
  };

  const getItemDbStatus = (identifier) => {
    if (!identifier) return null;
    return dbSyncedMap[identifier] || null;
  };

  const clearDbLogs = () => {
    // Preserve persisted audit history in MongoDB; refresh from backend
    fetchAuditLogs();
    showToast({
      type: 'info',
      title: 'Audit Trail Refreshed',
      message: 'Historical audit records are preserved in MongoDB.',
    });
  };

  // Permanently wipe all application data collections in MongoDB via backend API
  const wipeDatabase = async (user) => {
    try {
      const res = await fetch(apiUrl('/api/db/wipe'), {
        method: 'POST',
        headers: getAuthHeaders({
          'Content-Type': 'application/json',
          'x-user-role': user?.role || '',
          'x-user-id': user?.id || '',
          'x-user-email': user?.email || '',
        }),
        body: JSON.stringify({
          requestedBy: {
            id: user?.id || '',
            name: user?.name || '',
            email: user?.email || '',
            role: user?.role || '',
          },
        }),
      });

      let result = null;
      try {
        result = await res.json();
      } catch {
        result = null;
      }

      if (!res.ok || !result?.success) {
        const errMsg = result?.message || `Database wipe failed (HTTP ${res.status}).`;
        showToast({
          type: 'error',
          title: 'Database Wipe Failed',
          message: errMsg,
        });
        return { success: false, message: errMsg };
      }

      // Reset DB sync tracking and activity logs only after confirmed database wipe
      setDbSyncedMap({});
      setDbLogs([]);
      setDbCounts({
        products: 0,
        orders: 0,
        purchaseOrders: 0,
        customers: 0,
        vendors: 0,
        inwardLogs: 0,
        productionLogs: 0,
        sheetsLedgers: 0,
      });
      localStorage.removeItem('inventory_app_db_synced_items_v1');
      localStorage.removeItem('inventory_app_db_logs_v1');

      await fetchDbData();

      showToast({
        type: 'success',
        title: 'Database Wiped',
        message: result.message || 'All application data has been deleted from the database.',
      });

      return result;
    } catch (err) {
      const errMsg = `Database connection error: ${err.message}`;
      showToast({
        type: 'error',
        title: 'Database Wipe Failed',
        message: errMsg,
      });
      return { success: false, message: errMsg };
    }
  };

  return (
    <DbContext.Provider
      value={{
        dbUri,
        dbStatus,
        dbCounts,
        dbLogs,
        auditLogs,
        fetchAuditLogs,
        dbSyncedMap,
        activeToast,
        setActiveToast,
        isDbModalOpen,
        dataMode,
        setDataMode,
        setIsDbModalOpen,
        showToast,
        fetchDbData,
        triggerDbSync: fetchDbData,
        testConnection,
        saveMongoUri,
        syncLocalToDb,
        logDbOperation,
        isItemInDb,
        getItemDbStatus,
        clearDbLogs,
        wipeDatabase,
        approvalQueue,
        setApprovalQueue,
        rejectedOrders,
        setRejectedOrders,
        rejectedCount,
        isDbLoading,
        fetchRejectedCount,
        latestDbData,
        fetchApprovalQueue,
        submitApprovalRequest,
        approveApprovalRequest,
        rejectApprovalRequest,
        fetchRejectedOrders,
        updateRejectedOrder,
        resubmitRejectedOrder,
        fetchApprovalOrderDetail,
      }}
    >
      {children}
    </DbContext.Provider>
  );
};

export const useDb = () => {
  const context = useContext(DbContext);
  if (!context) {
    throw new Error('useDb must be used within a DbProvider');
  }
  return context;
};
