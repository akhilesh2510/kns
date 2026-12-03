import React, { createContext, useContext, useState, useEffect, useRef } from 'react';
import { USERS } from '../utils/mockData';
import { apiUrl, AUTH_TOKEN_STORAGE_KEY, getAuthHeaders, getStoredAuthToken, safeFetchJson } from '../utils/api';
import { clearUrlRouteState } from '../utils/navigation';

const AuthContext = createContext();

export const PERMISSIONS = {
  // Inventory permissions - Inventory CANNOT be edited by anybody
  VIEW_INVENTORY: ['Admin', 'Purchase', 'Sales', 'Manager', 'Worker', 'Inventory Manager', 'Sales Staff', 'Viewer'],
  ADD_PRODUCT: [],
  EDIT_PRODUCT: [],
  EDIT_DATA: [],
  DELETE_PRODUCT: [],
  ADJUST_STOCK: [],
  RECEIVE_STOCK: ['Admin', 'Purchase', 'Manager', 'Inventory Manager'], // Admin directly; Purchase submits for Admin approval
  APPROVE_INWARD: ['Admin'],
  VIEW_COST_PRICE: ['Admin', 'Purchase', 'Sales', 'Manager', 'Worker', 'Inventory Manager', 'Sales Staff', 'Viewer'],
  DOWNLOAD_PDF: ['Admin', 'Manager', 'Purchase', 'Sales', 'Worker', 'Inventory Manager', 'Sales Staff', 'Viewer'],
  
  // Order permissions
  VIEW_ORDERS: ['Admin', 'Purchase', 'Sales', 'Manager', 'Worker', 'Inventory Manager', 'Sales Staff', 'Viewer'],
  CREATE_ORDER: ['Admin', 'Purchase', 'Manager', 'Sales', 'Worker', 'Sales Staff', 'Viewer'],     // Admin directly; Purchase/Sales creates orders for Admin approval!
  EDIT_ORDER: ['Admin'],                                                   // Admin only!
  APPROVE_ORDER: ['Admin'],                                                // Admin approves!
  REJECT_ORDER: ['Admin'],                                                 // Admin rejects!
  PROCESS_ORDER: ['Admin'],                                                // Admin processes in Order Module!
  UPDATE_ORDER_STATUS: ['Admin'],
  DISPATCH_ORDER: ['Admin', 'Sales', 'Worker', 'Sales Staff', 'Viewer'],
  CREATE_DELIVERY_ORDER: ['Admin', 'Sales', 'Worker', 'Sales Staff', 'Viewer'], // Admin & Sales can create DOs!
  CANCEL_ORDER: ['Admin'],
  DELETE_ORDER: ['Admin'],
  PRINT_INVOICE: ['Admin', 'Purchase', 'Sales', 'Manager', 'Worker', 'Inventory Manager', 'Sales Staff', 'Viewer'],

  // Purchase Order & Planning permissions
  VIEW_PURCHASE_ORDERS: ['Admin', 'Purchase', 'Manager', 'Inventory Manager'], // Admin and Purchase roles only
  CREATE_PURCHASE_ORDER: ['Admin', 'Purchase', 'Manager', 'Inventory Manager'], // Purchase creates POs for Admin approval!
  APPROVE_PURCHASE_ORDER: ['Admin'],
  RECEIVE_PO_STOCK: ['Admin', 'Purchase', 'Manager', 'Inventory Manager'], // Admin directly; Purchase submits for Admin approval
  VIEW_PLANNING: ['Admin', 'Purchase', 'Sales', 'Manager', 'Worker', 'Inventory Manager', 'Sales Staff', 'Viewer'],
  CREATE_PLANNING: ['Admin', 'Purchase', 'Manager', 'Inventory Manager'],  // Purchase creates Plans for Admin approval!
  APPROVE_PLANNING: ['Admin'],

  // Analytics & PDF Reports permissions
  VIEW_REPORTS: ['Admin'],
  VIEW_FINANCIAL_ANALYTICS: ['Admin', 'Purchase', 'Sales', 'Manager', 'Worker', 'Inventory Manager', 'Sales Staff', 'Viewer'],
  RESET_DEMO_DATA: ['Admin'],

  // Rejected Orders Queue permissions (Admin & Purchase only)
  VIEW_REJECTED_ORDERS: ['Admin', 'Purchase', 'Manager'],
  EDIT_REJECTED_ORDERS: ['Admin', 'Purchase', 'Manager'],
};

export const USER_CREDENTIALS = [
  {
    role: 'Admin',
    userId: 'usr-admin',
    emails: ['admin@kashinathsteels.com', 'udeshay@steelplant.in', 'admin'],
    requiresPassword: true,
    title: 'Admin (Udeshay)',
    description: 'Full ERP access across all modules: approvals, inventory inward, production execution, orders, DOs & reports.'
  },
  {
    role: 'Purchase',
    userId: 'usr-purchase',
    emails: ['purchase@kashinathsteels.com', 'manager@kashinathsteels.com', 'rajesh.manager@steelplant.in', 'purchase', 'manager'],
    requiresPassword: true,
    title: 'Purchase',
    description: 'Create Purchase Orders, Receive Inward Stock & Create Production Plans (all sent for Admin approval), plus full read-only view across inventory, orders & planning.'
  },
  {
    role: 'Sales',
    userId: 'usr-sales',
    emails: ['sales@kashinathsteels.com', 'sales', 'worker@kashinathsteels.com', 'worker'],
    requiresPassword: true,
    title: 'Sales',
    description: 'Create Sale Orders (sent for Admin approval) & Delivery Orders (DO), plus full read-only view across inventory, orders & planning.'
  }
];

export const AuthProvider = ({ children }) => {
  const [isAuthenticated, setIsAuthenticated] = useState(() => {
    const hasFlag = localStorage.getItem('inventory_app_is_authenticated_v1') === 'true';
    const hasToken = Boolean(getStoredAuthToken());
    return hasFlag && hasToken;
  });

  const [currentUser, setCurrentUser] = useState(() => {
    const savedUser = localStorage.getItem('inventory_app_user');
    if (savedUser) {
      try {
        const parsed = JSON.parse(savedUser);
        const match = USERS.find(u => u.id === parsed.id || u.role === parsed.role);
        if (match) {
          return parsed.role === 'Manager' ? { ...match, role: 'Manager', name: parsed.name || 'Manager' } : match;
        }
        // Fallback mapping for legacy roles
        if (parsed.role === 'Manager' || parsed.role === 'Inventory Manager' || parsed.id === 'usr-manager') {
          const base = USERS.find(u => u.role === 'Purchase') || USERS[1];
          return { ...base, role: 'Manager', name: 'Manager' };
        }
        if (parsed.role === 'Viewer' || parsed.role === 'Worker' || parsed.role === 'Sales Staff') {
          return USERS.find(u => u.role === 'Sales') || USERS[2];
        }
        return USERS[0];
      } catch (e) {}
    }
    return USERS[0]; // Default to Udeshay (Admin)
  });

  useEffect(() => {
    localStorage.setItem('inventory_app_user', JSON.stringify(currentUser));
  }, [currentUser]);

  useEffect(() => {
    if (isAuthenticated) {
      localStorage.setItem('inventory_app_is_authenticated_v1', 'true');
    } else {
      localStorage.removeItem('inventory_app_is_authenticated_v1');
    }
  }, [isAuthenticated]);

  const justLoggedInRef = useRef(false);

  useEffect(() => {
    if (!isAuthenticated) return;
    if (justLoggedInRef.current) {
      justLoggedInRef.current = false;
      return;
    }
    const token = getStoredAuthToken();
    if (!token) {
      setIsAuthenticated(false);
      return;
    }

    fetch(apiUrl('/api/auth/session'), {
      method: 'GET',
      headers: getAuthHeaders(),
    })
      .then(async (res) => {
        if (res.status === 401) {
          localStorage.removeItem(AUTH_TOKEN_STORAGE_KEY);
          localStorage.removeItem('inventory_app_is_authenticated_v1');
          localStorage.removeItem('inventory_app_user');
          try {
            sessionStorage.clear();
          } catch {}
          clearUrlRouteState();
          setIsAuthenticated(false);
        } else if (res.ok) {
          const data = await res.json().catch(() => null);
          if (data?.authenticated && data?.user) {
            setCurrentUser(data.user);
          }
        }
      })
      .catch(() => {
        // Keep current session if backend is temporarily unreachable
      });
  }, [isAuthenticated]);

  const [accessRestrictedNotice, setAccessRestrictedNotice] = useState(null);

  const showAccessRestricted = (customMessage, customTitle) => {
    setAccessRestrictedNotice({
      title: customTitle || 'Access Restricted',
      message: customMessage || 'Your role has read-only access to this action. Administrator privileges are required.',
      timestamp: Date.now()
    });
  };

  const hideAccessRestricted = () => {
    setAccessRestrictedNotice(null);
  };

  const login = async (identifier, password) => {
    if (!identifier) {
      const msg = 'Please select a role or enter your email address.';
      return { success: false, message: msg, error: msg };
    }

    const cleanId = String(identifier).trim().toLowerCase();
    const cleanPass = password ? String(password).trim() : '';

    if (!cleanPass) {
      const msg = 'Please enter your password.';
      return { success: false, message: msg, error: msg };
    }

    try {
      const { res, data } = await safeFetchJson(apiUrl('/api/auth/login'), {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({ identifier: cleanId, password: cleanPass }),
      });

      if (!res.ok || !data?.success || !data?.token || !data?.user) {
        const errorMsg =
          data?.message ||
          data?.error ||
          (res.status === 401 ? 'Incorrect password. Please verify and try again.' : 'Authentication failed. Please try again.');
        return {
          success: false,
          message: errorMsg,
          error: errorMsg,
        };
      }

      localStorage.setItem(AUTH_TOKEN_STORAGE_KEY, data.token);
      justLoggedInRef.current = true;
      setCurrentUser(data.user);
      setIsAuthenticated(true);
      return { success: true, message: data.message || 'Login successful.', user: data.user, token: data.token };
    } catch (err) {
      console.warn('[Auth Server Notice]', err.message);

      // Graceful authentication fallback for static hosting (e.g. Netlify Drop without a backend microservice)
      const targetCred = USER_CREDENTIALS.find(
        (c) => c.role.toLowerCase() === cleanId || c.emails.some((e) => e.toLowerCase() === cleanId)
      );
      const role =
        targetCred?.role ||
        (cleanId.includes('admin')
          ? 'Admin'
          : cleanId.includes('purchase') || cleanId.includes('manager')
          ? 'Manager'
          : 'Sales');

      const isValidAdmin =
        role === 'Admin' &&
        (cleanPass === 'Udeshay2714#' || cleanPass === 'udeshay2714#');
      const isValidPurchase =
        (role === 'Purchase' || role === 'Manager') &&
        (cleanPass === 'Purchase2710' ||
          cleanPass === 'purchase2710' ||
          cleanPass === 'manager567' ||
          cleanPass === 'Manager123' ||
          cleanPass === 'admin2710');
      const isValidSales =
        role === 'Sales' &&
        (cleanPass === 'Sales123' || cleanPass === 'sales123' || cleanPass === 'sales');

      if (isValidAdmin || isValidPurchase || isValidSales) {
        const canonicalRole = (role === 'Manager' || role === 'Purchase') ? 'Purchase' : role;
        const profile =
          USERS.find((u) => u.role === canonicalRole) ||
          USERS.find((u) => u.role === (canonicalRole === 'Purchase' ? 'Manager' : canonicalRole)) || {
            id: targetCred?.userId || `usr-${canonicalRole.toLowerCase()}`,
            name: canonicalRole === 'Admin' ? 'Admin (Udeshay)' : canonicalRole,
            role: canonicalRole,
            email: `${canonicalRole.toLowerCase()}@kashinathsteels.com`,
          };
        const sessionUser = {
          ...profile,
          role: canonicalRole,
          name: canonicalRole === 'Admin' ? 'Admin (Udeshay)' : canonicalRole,
        };
        const token = `knspl-session-${Date.now()}.${btoa(JSON.stringify(sessionUser))}`;
        localStorage.setItem(AUTH_TOKEN_STORAGE_KEY, token);
        justLoggedInRef.current = true;
        setCurrentUser(sessionUser);
        setIsAuthenticated(true);
        return {
          success: true,
          message: 'Login successful.',
          user: sessionUser,
          token,
        };
      }

      return {
        success: false,
        message: 'Incorrect password. Please verify and try again.',
        error: 'Incorrect password. Please verify and try again.',
      };
    }
  };

  const logout = () => {
    setIsAuthenticated(false);
    localStorage.removeItem('inventory_app_is_authenticated_v1');
    localStorage.removeItem(AUTH_TOKEN_STORAGE_KEY);
    localStorage.removeItem('inventory_app_user');
    try {
      sessionStorage.clear();
    } catch {}
    clearUrlRouteState();
    fetch(apiUrl('/api/auth/logout'), { method: 'POST' }).catch(() => {});
  };

  const switchUser = () => {
    // Role switching is prohibited after logging in
    console.warn('Role switching is disabled after login.');
  };

  const hasPermission = (permissionKey) => {
    const allowedRoles = PERMISSIONS[permissionKey];
    if (!allowedRoles) return false;
    return allowedRoles.includes(currentUser.role);
  };

  const isAdmin = currentUser.role === 'Admin';
  const isPurchase = currentUser.role === 'Purchase' || currentUser.role === 'Manager' || currentUser.role === 'Inventory Manager';
  const isManager = isPurchase;
  const isSales = currentUser.role === 'Sales' || currentUser.role === 'Worker' || currentUser.role === 'Sales Staff' || currentUser.role === 'Viewer';
  const isWorker = isSales;
  // Inventory actions: Admin has direct edit/delete, Purchase has approval-gated edit/delete
  const canEditInventory = isAdmin || isPurchase;
  // General record editing/approving reserved for Admin
  const canEditData = isAdmin;
  const canEdit = canEditData;
  const canInputOrders = hasPermission('CREATE_ORDER');
  const canApproveOrders = hasPermission('APPROVE_ORDER');
  const canProcessOrders = hasPermission('PROCESS_ORDER');
  const canCreateDeliveryOrder = hasPermission('CREATE_DELIVERY_ORDER');
  const canCreatePurchaseOrder = hasPermission('CREATE_PURCHASE_ORDER');
  const canApprovePurchaseOrders = hasPermission('APPROVE_PURCHASE_ORDER');
  const canReceiveStock = hasPermission('RECEIVE_STOCK');
  const canReceivePOStock = hasPermission('RECEIVE_PO_STOCK');
  const canApproveInward = hasPermission('APPROVE_INWARD');
  const canCreatePlanning = hasPermission('CREATE_PLANNING');
  const canApprovePlanning = hasPermission('APPROVE_PLANNING');
  const canViewReports = hasPermission('VIEW_REPORTS');
  const canViewFinancials = hasPermission('VIEW_FINANCIAL_ANALYTICS');
  const canDownloadPdf = hasPermission('DOWNLOAD_PDF');
  const canAccessRejectedOrders = hasPermission('VIEW_REJECTED_ORDERS');
  const canViewPurchaseOrders = isAdmin || isPurchase;

  return (
    <AuthContext.Provider value={{ 
      isAuthenticated,
      login,
      logout,
      currentUser, 
      switchUser, 
      USERS, 
      USER_CREDENTIALS,
      hasPermission, 
      PERMISSIONS,
      isAdmin,
      isPurchase,
      isManager,
      isSales,
      isWorker,
      canEditInventory,
      canEditData,
      canEdit,
      canInputOrders,
      canApproveOrders,
      canProcessOrders,
      canCreateDeliveryOrder,
      canCreatePurchaseOrder,
      canApprovePurchaseOrders,
      canReceiveStock,
      canReceivePOStock,
      canApproveInward,
      canCreatePlanning,
      canApprovePlanning,
      canViewReports,
      canViewFinancials,
      canDownloadPdf,
      canAccessRejectedOrders,
      canViewPurchaseOrders,
      accessRestrictedNotice,
      showAccessRestricted,
      hideAccessRestricted
    }}>
      {children}
    </AuthContext.Provider>
  );
};

export const useAuth = () => {
  const context = useContext(AuthContext);
  if (!context) {
    throw new Error('useAuth must be used within an AuthProvider');
  }
  return context;
};
