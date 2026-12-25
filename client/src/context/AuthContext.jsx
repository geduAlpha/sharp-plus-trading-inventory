import React, { createContext, useContext, useEffect, useState, useCallback } from 'react';
import api, { getApiBaseUrl, setLoginInProgress, getStoredAuth, setStoredAuth, clearStoredAuth } from '../api/axios';

const AuthContext = createContext(null);

export const DEFAULT_PERMISSIONS = {
  // Workflow capabilities
  recordGoods: { employee: true, storekeeper: true, manager: true, admin: true, cashier: false },
  checkReview: { employee: false, storekeeper: false, manager: true, admin: true, cashier: false },
  approveGoods: { employee: false, storekeeper: false, manager: false, admin: true, cashier: false },
  postLedger: { employee: false, storekeeper: false, manager: true, admin: true, cashier: false },
  voidTransactions: { employee: false, storekeeper: false, manager: false, admin: true, cashier: false },
  viewReports: { employee: false, storekeeper: false, manager: true, admin: true, cashier: false },
  manageAccounts: { employee: false, storekeeper: false, manager: false, admin: true, cashier: false },

  // Granular actions per module
  items: {
    view: { employee: true, storekeeper: true, manager: true, admin: true, cashier: true },
    create: { employee: true, storekeeper: true, manager: true, admin: true, cashier: true },
    read: { employee: true, storekeeper: true, manager: true, admin: true, cashier: true },
    edit: { employee: true, storekeeper: true, manager: true, admin: true, cashier: true },
    update: { employee: true, storekeeper: true, manager: true, admin: true, cashier: true },
    delete: { employee: false, storekeeper: false, manager: false, admin: true, cashier: false },
    export: { employee: true, storekeeper: true, manager: true, admin: true, cashier: true },
  },
  products: {
    view: { employee: true, storekeeper: true, manager: true, admin: true, cashier: true },
    create: { employee: true, storekeeper: true, manager: true, admin: true, cashier: false },
    read: { employee: true, storekeeper: true, manager: true, admin: true, cashier: true },
    edit: { employee: true, storekeeper: true, manager: true, admin: true, cashier: false },
    update: { employee: true, storekeeper: true, manager: true, admin: true, cashier: false },
    delete: { employee: false, storekeeper: false, manager: false, admin: true, cashier: false },
    export: { employee: true, storekeeper: true, manager: true, admin: true, cashier: false },
  },
  cashSales: {
    view: { employee: true, storekeeper: true, manager: true, admin: true, cashier: true },
    create: { employee: true, storekeeper: true, manager: true, admin: true, cashier: true },
    read: { employee: true, storekeeper: true, manager: true, admin: true, cashier: true },
    edit: { employee: false, storekeeper: false, manager: true, admin: true, cashier: false },
    update: { employee: false, storekeeper: false, manager: true, admin: true, cashier: false },
    delete: { employee: false, storekeeper: false, manager: false, admin: true, cashier: false },
    void: { employee: false, storekeeper: false, manager: false, admin: true, cashier: false },
  },
  creditSales: {
    view: { employee: true, storekeeper: true, manager: true, admin: true, cashier: true },
    create: { employee: false, storekeeper: false, manager: true, admin: true, cashier: false },
    read: { employee: true, storekeeper: true, manager: true, admin: true, cashier: true },
    edit: { employee: false, storekeeper: false, manager: true, admin: true, cashier: false },
    update: { employee: false, storekeeper: false, manager: true, admin: true, cashier: false },
    delete: { employee: false, storekeeper: false, manager: false, admin: true, cashier: false },
    void: { employee: false, storekeeper: false, manager: false, admin: true, cashier: false },
  },
  customers: {
    view: { employee: true, storekeeper: true, manager: true, admin: true, cashier: true },
    create: { employee: true, storekeeper: true, manager: true, admin: true, cashier: true },
    read: { employee: true, storekeeper: true, manager: true, admin: true, cashier: true },
    edit: { employee: false, storekeeper: false, manager: true, admin: true, cashier: false },
    update: { employee: false, storekeeper: false, manager: true, admin: true, cashier: false },
    delete: { employee: false, storekeeper: false, manager: false, admin: true, cashier: false },
  },
  suppliers: {
    view: { employee: true, storekeeper: true, manager: true, admin: true, cashier: true },
    create: { employee: false, storekeeper: false, manager: true, admin: true, cashier: false },
    read: { employee: false, storekeeper: false, manager: true, admin: true, cashier: false },
    edit: { employee: false, storekeeper: false, manager: true, admin: true, cashier: false },
    update: { employee: false, storekeeper: false, manager: true, admin: true, cashier: false },
    delete: { employee: false, storekeeper: false, manager: false, admin: true, cashier: false },
  },
  purchases: {
    view: { employee: true, storekeeper: true, manager: true, admin: true, cashier: false },
    create: { employee: true, storekeeper: true, manager: true, admin: true, cashier: false },
    read: { employee: true, storekeeper: true, manager: true, admin: true, cashier: false },
    edit: { employee: false, storekeeper: false, manager: true, admin: true, cashier: false },
    update: { employee: false, storekeeper: false, manager: true, admin: true, cashier: false },
    delete: { employee: false, storekeeper: false, manager: false, admin: true, cashier: false },
    approve: { employee: false, storekeeper: false, manager: false, admin: true, cashier: false },
    void: { employee: false, storekeeper: false, manager: false, admin: true, cashier: false },
  },
  stockMovements: {
    view: { employee: true, storekeeper: true, manager: true, admin: true, cashier: false },
    create: { employee: true, storekeeper: true, manager: true, admin: true, cashier: false },
    read: { employee: true, storekeeper: true, manager: true, admin: true, cashier: false },
    edit: { employee: false, storekeeper: false, manager: true, admin: true, cashier: false },
    update: { employee: false, storekeeper: false, manager: true, admin: true, cashier: false },
    delete: { employee: false, storekeeper: false, manager: false, admin: true, cashier: false },
    void: { employee: false, storekeeper: false, manager: false, admin: true, cashier: false },
    approve: { employee: false, storekeeper: false, manager: false, admin: true, cashier: false },
  },
  stockRequests: {
    view: { employee: true, storekeeper: true, manager: true, admin: true, cashier: false },
    create: { employee: true, storekeeper: true, manager: true, admin: true, cashier: false },
    read: { employee: true, storekeeper: true, manager: true, admin: true, cashier: false },
    edit: { employee: false, storekeeper: false, manager: true, admin: true, cashier: false },
    update: { employee: false, storekeeper: false, manager: true, admin: true, cashier: false },
    delete: { employee: false, storekeeper: false, manager: false, admin: true, cashier: false },
    approve: { employee: false, storekeeper: false, manager: false, admin: true, cashier: false },
  },
  consumption: {
    view: { employee: true, storekeeper: true, manager: true, admin: true, cashier: false },
    create: { employee: true, storekeeper: true, manager: true, admin: true, cashier: false },
    read: { employee: true, storekeeper: true, manager: true, admin: true, cashier: false },
    edit: { employee: false, storekeeper: false, manager: true, admin: true, cashier: false },
    update: { employee: false, storekeeper: false, manager: true, admin: true, cashier: false },
    delete: { employee: false, storekeeper: false, manager: false, admin: true, cashier: false },
  },
  reports: {
    view: { employee: false, storekeeper: false, manager: true, admin: true, cashier: false },
    read: { employee: false, storekeeper: false, manager: true, admin: true, cashier: false },
    export: { employee: false, storekeeper: false, manager: true, admin: true, cashier: false },
  },
  staffAccounts: {
    view: { employee: false, storekeeper: false, manager: false, admin: true, cashier: false },
    create: { employee: false, storekeeper: false, manager: false, admin: true, cashier: false },
    read: { employee: false, storekeeper: false, manager: false, admin: true, cashier: false },
    edit: { employee: false, storekeeper: false, manager: false, admin: true, cashier: false },
    update: { employee: false, storekeeper: false, manager: false, admin: true, cashier: false },
    delete: { employee: false, storekeeper: false, manager: false, admin: true, cashier: false },
    manageAccess: { employee: false, storekeeper: false, manager: false, admin: true, cashier: false },
  },
  settings: {
    view: { employee: false, storekeeper: false, manager: false, admin: true, cashier: false },
    read: { employee: false, storekeeper: false, manager: false, admin: true, cashier: false },
    edit: { employee: false, storekeeper: false, manager: false, admin: true, cashier: false },
    update: { employee: false, storekeeper: false, manager: false, admin: true, cashier: false },
  },
  recycleBin: {
    view: { employee: false, storekeeper: false, manager: false, admin: true, cashier: false },
    read: { employee: false, storekeeper: false, manager: false, admin: true, cashier: false },
    restore: { employee: false, storekeeper: false, manager: false, admin: true, cashier: false },
    delete: { employee: false, storekeeper: false, manager: false, admin: true, cashier: false },
  },
};

export const SUBMENU_TO_PARENT_MAIN_MENU = {
  // allIds children
  items: 'allIds',
  materials: 'allIds',
  raw_materials: 'allIds',
  rawMaterials: 'allIds',
  products: 'allIds',
  Products: 'allIds',
  employees: 'allIds',
  suppliers: 'allIds',

  // storeOps children
  purchases: 'storeOps',
  purchases_grv: 'storeOps',
  movements_cash_grv: 'storeOps',
  movements_credit_grv: 'storeOps',
  movements_neg_adj: 'storeOps',
  movements_pos_adj: 'storeOps',
  stockMovements: 'storeOps',
  stock_movements: 'storeOps',
  transactions: 'storeOps',
  inventoryCount: 'storeOps',
  report_inventory_count: 'storeOps',
  movements_all: 'storeOps',
  movements_sales_import: 'storeOps',
  stockRequests: 'storeOps',
  stock_requests: 'storeOps',
  consumption: 'storeOps',
  stockManagementVoucherReportUnderStoreOps: 'storeOps',
  stockManagementVoucherReport: 'storeOps',

  // salesMarketing children
  cashSales: 'salesMarketing',
  sales_cash: 'salesMarketing',
  creditSales: 'salesMarketing',
  sales_credit: 'salesMarketing',

  // subSystem hierarchy (top-level group -> nested group -> leaf task items)
  subsystem: 'subSystem',
  subsystem_stock_management: 'subSystem',
  subsystem_sales_marketing: 'subSystem',
  subsystem_captain_order: 'subsystem_sales_marketing',
  subsystem_cash_sales: 'subsystem_sales_marketing',
  subsystem_credit_sales: 'subsystem_sales_marketing',
  subsystem_pos_ordering: 'subsystem_sales_marketing',
  subsystem_zeroing_voucher: 'subsystem_sales_marketing',
  subsystem_security_report: 'subsystem_sales_marketing',
  subsystem_sales_closing: 'subsystem_sales_marketing',
  subsystem_sales_route_mapping: 'subsystem_sales_marketing',

  // reports children
  report_summary: 'reports',
  report_balance: 'reports',
  report_daily: 'reports',
  report_cash_grv: 'reports',
  report_credit_grv: 'reports',
  report_pos_adj: 'reports',
  report_neg_adj: 'reports',
  report_levels: 'reports',
  report_purchases: 'reports',
  report_disposal: 'reports',
  reports_analytics: 'reports',

  // analytics children
  finance: 'analytics',
  expenses: 'analytics',
  overhead_expenses: 'analytics',
  analytics_pnl: 'analytics',

  // staffAccounts children
  staff: 'staffAccounts',
  staff_accounts: 'staffAccounts',
  users: 'staffAccounts',

  // recycleBin children
  recycle_bin: 'recycleBin',

  // settings children
  system_settings: 'settings',
};

const NAV_EXACT_ALIASES = {
  materials: ['items', 'raw_materials', 'rawMaterials'],
  items: ['materials', 'raw_materials', 'rawMaterials'],
  sales_cash: ['cashSales'],
  cashSales: ['sales_cash'],
  sales_credit: ['creditSales'],
  creditSales: ['sales_credit'],
  stockManagementVoucherReportUnderStoreOps: ['stockManagementVoucherReport'],
  stockManagementVoucherReport: ['stockManagementVoucherReportUnderStoreOps'],
  staffAccounts: ['staff', 'staff_accounts', 'users'],
  settings: ['system_settings'],
  recycleBin: ['recycle_bin'],
  analytics: ['analytics_pnl'],
};

const NAV_ROLE_FALLBACKS = {
  movements_cash_grv: ['purchases', 'storeOps'],
  movements_credit_grv: ['purchases', 'storeOps'],
  movements_neg_adj: ['stockMovements', 'storeOps'],
  movements_pos_adj: ['stockMovements', 'storeOps'],
  movements_sales_import: ['stockMovements', 'storeOps'],
  stockManagementVoucherReportUnderStoreOps: ['stockMovements', 'storeOps'],
  stockManagementVoucherReport: ['stockMovements', 'storeOps'],
  sales_cash: ['salesMarketing'],
  sales_credit: ['salesMarketing'],
  cashSales: ['salesMarketing'],
  creditSales: ['salesMarketing'],
  materials: ['allIds'],
  items: ['allIds'],
  employees: ['staffAccounts', 'allIds'],
  suppliers: ['allIds'],
  subsystem_sales_marketing: ['subSystem', 'salesMarketing'],
  subsystem_cash_sales: ['subsystem_sales_marketing', 'subSystem', 'cashSales', 'salesMarketing'],
  subsystem_credit_sales: ['subsystem_sales_marketing', 'subSystem', 'creditSales', 'salesMarketing'],
  subsystem_zeroing_voucher: ['subsystem_sales_marketing', 'subSystem', 'salesMarketing'],
  subsystem_security_report: ['subsystem_sales_marketing', 'subSystem', 'salesMarketing'],
  subsystem_sales_closing: ['subsystem_sales_marketing', 'subSystem', 'salesMarketing'],
  subsystem_sales_route_mapping: ['subsystem_sales_marketing', 'subSystem', 'salesMarketing'],
  report_summary: ['reports', 'reports_analytics'],
  report_balance: ['reports', 'reports_analytics'],
  report_daily: ['reports', 'reports_analytics'],
  report_cash_grv: ['reports', 'reports_analytics'],
  report_credit_grv: ['reports', 'reports_analytics'],
  report_pos_adj: ['reports', 'reports_analytics'],
  report_neg_adj: ['reports', 'reports_analytics'],
  report_levels: ['reports', 'reports_analytics'],
  report_purchases: ['reports', 'reports_analytics'],
  erpIntegrations: ['settings'],
};

export const DEFAULT_NAV_VISIBILITY = {
  dashboard: { employee: true, storekeeper: true, manager: true, admin: true, cashier: true },
  allIds: { employee: true, storekeeper: true, manager: true, admin: true, cashier: true },
  analytics: { employee: false, storekeeper: false, manager: true, admin: true, cashier: false },
  storeOps: { employee: true, storekeeper: true, manager: true, admin: true, cashier: true },
  salesMarketing: { employee: true, storekeeper: true, manager: true, admin: true, cashier: true },
  subSystem: { employee: true, storekeeper: true, manager: true, admin: true, cashier: true },
  reports: { employee: false, storekeeper: false, manager: true, admin: true, cashier: false },
  staffAccounts: { employee: false, storekeeper: false, manager: false, admin: true, cashier: false },
  erpIntegrations: { employee: false, storekeeper: false, manager: false, admin: true, cashier: false },
  recycleBin: { employee: false, storekeeper: false, manager: false, admin: true, cashier: false },
  settings: { employee: false, storekeeper: false, manager: false, admin: true, cashier: false },
  // aliases & submenus
  items: { employee: true, storekeeper: true, manager: true, admin: true, cashier: true },
  products: { employee: true, storekeeper: true, manager: true, admin: true, cashier: true },
  stockMovements: { employee: true, storekeeper: true, manager: true, admin: true, cashier: true },
  suppliers: { employee: false, storekeeper: false, manager: true, admin: true, cashier: false },
  consumption: { employee: false, storekeeper: false, manager: false, admin: false, cashier: false },
};

export const DEFAULT_COMPANY_INFO = {
  companyName: 'Sharp Plus',
  tradeName: 'Sharp Plus',
  systemEmail: 'info@Sharp Plus.com',
  phone: '+251 911 000 111',
  currency: 'ETB',
  currencySymbol: 'ETB',
  address: 'Addis Ababa, Ethiopia',
  city: 'Addis Ababa',
  country: 'Ethiopia',
  tinNumber: '',
  vatNumber: '',
  companyLogo: '/logo.png',
  taxRate: 15,
  ownerName: 'System Owner',
  isConfigured: false,
};

/** Clear every settings-related key from localStorage */
const clearSettingsCache = () => {
  localStorage.removeItem('companyStockPermissions');
  localStorage.removeItem('companyStockNavVisibility');
  localStorage.removeItem('companyModulesEnabled');
  localStorage.removeItem('companyProfileInfo');
  localStorage.removeItem('sharp_plus_theme_config');
  localStorage.removeItem('sharp_plus_sidebar_config');
  localStorage.removeItem('sharp_plus_modules_enabled');
};

export const AuthProvider = ({ children }) => {
  const [user, setUser] = useState(null);
  const [rolePermissions, setRolePermissions] = useState(DEFAULT_PERMISSIONS);
  const [navVisibility, setNavVisibility] = useState(DEFAULT_NAV_VISIBILITY);
  const [allowAdminManagePermissions, setAllowAdminManagePermissions] = useState(false);
  const [allowAdminVoidDelete, setAllowAdminVoidDelete] = useState(false);
  const [allowAdminThemeCustomization, setAllowAdminThemeCustomization] = useState(true);
  const [modulesEnabled, setModulesEnabled] = useState(() => {
    try {
      const saved = localStorage.getItem('companyModulesEnabled');
      return saved ? JSON.parse(saved) : { salesMarketing: true, accounting: true };
    } catch {
      return { salesMarketing: true, accounting: true };
    }
  });
  const [companyInfo, setCompanyInfo] = useState(() => {
    try {
      const saved = localStorage.getItem('companyProfileInfo');
      return saved ? { ...DEFAULT_COMPANY_INFO, ...JSON.parse(saved) } : DEFAULT_COMPANY_INFO;
    } catch {
      return DEFAULT_COMPANY_INFO;
    }
  });
  const [companySettings, setCompanySettings] = useState(null);

  // loading stays true until BOTH the user AND the server settings are resolved
  const [loading, setLoading] = useState(true);

  const applySettingsSnapshot = useCallback((data) => {
    if (!data || typeof data !== 'object') return;
    if (data.rolePermissions) {
      setRolePermissions(data.rolePermissions);
      localStorage.setItem('companyStockPermissions', JSON.stringify(data.rolePermissions));
    }
    if (data.navVisibility) {
      setNavVisibility(data.navVisibility);
      localStorage.setItem('companyStockNavVisibility', JSON.stringify(data.navVisibility));
    }
    if (data.allowAdminManagePermissions !== undefined) {
      setAllowAdminManagePermissions(Boolean(data.allowAdminManagePermissions));
    }
    if (data.allowAdminVoidDelete !== undefined) {
      setAllowAdminVoidDelete(Boolean(data.allowAdminVoidDelete));
    }
    if (data.allowAdminThemeCustomization !== undefined) {
      setAllowAdminThemeCustomization(Boolean(data.allowAdminThemeCustomization));
    }
    if (data.modulesEnabled && typeof data.modulesEnabled === 'object') {
      setModulesEnabled(data.modulesEnabled);
      localStorage.setItem('companyModulesEnabled', JSON.stringify(data.modulesEnabled));
    }
    setCompanySettings((prev) => ({ ...(prev || {}), ...data }));
    if (data.companyName || data.tinNumber !== undefined || data.companyId || data.company) {
      const info = {
        companyId: data.companyId || (typeof data.company === 'string' ? data.company : data.company?._id) || null,
        companyName: data.companyName || 'Sharp Plus',
        tradeName: data.tradeName || data.companyName || 'Sharp Plus',
        systemEmail: data.systemEmail || '',
        phone: data.phone || '',
        address: data.address || '',
        city: data.city || 'Addis Ababa',
        country: data.country || 'Ethiopia',
        currency: data.currency || 'ETB',
        currencySymbol: data.currencySymbol || data.currency || 'ETB',
        companyLogo: data.companyLogo || '/logo.png',
        tinNumber: data.tinNumber || '',
        vatNumber: data.vatNumber || '',
        taxRate: data.taxRate !== undefined ? data.taxRate : 15,
        ownerName: data.ownerName || '',
        ownerEmail: data.ownerEmail || '',
        ownerPhone: data.ownerPhone || '',
        isConfigured: Boolean(data.isConfigured),
        registeredAt: data.registeredAt,
        licenseStatus: data.licenseStatus || null,
      };
      setCompanyInfo(info);
      localStorage.setItem('companyProfileInfo', JSON.stringify(info));
    }
  }, []);

  const fetchPermissions = useCallback(async () => {
    try {
      const auth = getStoredAuth();
      if (!auth?.token) {
        const pubRes = await api.get('/settings/public');
        if (pubRes.data) applySettingsSnapshot(pubRes.data);
        return pubRes.data;
      }

      const res = await api.get('/settings');
      let updatedUser = null;
      // Sync fresh user custom permissions & role if session is active
      try {
        const parsed = getStoredAuth();
        if (parsed?.token) {
          const meRes = await api.get('/auth/me');
          if (meRes.data) {
            const freshUser = { ...parsed, ...meRes.data, token: parsed.token };
            const changed =
              parsed.role !== freshUser.role ||
              String(parsed.company || '') !== String(freshUser.company || '') ||
              JSON.stringify(parsed.customPermissions || null) !== JSON.stringify(freshUser.customPermissions || null) ||
              parsed.name !== freshUser.name;
            if (changed) {
              setUser(freshUser);
              setStoredAuth(freshUser);
            }
            updatedUser = freshUser;
          }
        }
      } catch (meErr) {
        // Silent fallback to existing user session
      }
      if (res.data) {
        applySettingsSnapshot(res.data);
        const resolvedCid =
          res.data.companyId ||
          (typeof res.data.company === 'string' ? res.data.company : res.data.company?._id) ||
          (updatedUser?.company ? String(updatedUser.company) : null);
        window.dispatchEvent(
          new CustomEvent('settings:updated', {
            detail: { ...res.data, companyId: resolvedCid, _fromAuthFetch: true },
          })
        );
      }
      return res.data;
    } catch (err) {
      // Fall back to localStorage caches or defaults
      const cachedRP = localStorage.getItem('companyStockPermissions');
      const cachedNV = localStorage.getItem('companyStockNavVisibility');
      const cachedCI = localStorage.getItem('companyProfileInfo');
      const cachedME = localStorage.getItem('companyModulesEnabled');
      if (cachedRP) setRolePermissions(JSON.parse(cachedRP));
      if (cachedNV) setNavVisibility(JSON.parse(cachedNV));
      if (cachedME) {
        try { setModulesEnabled(JSON.parse(cachedME)); } catch { }
      }
      if (cachedCI) {
        try { setCompanyInfo(JSON.parse(cachedCI)); } catch { }
      }
      return null;
    }
  }, [applySettingsSnapshot]);

  useEffect(() => {
    const initAuth = async () => {
      try {
        // Remove any legacy persistent localStorage tokens so opening the app always requires credentials
        localStorage.removeItem('companyStockAuth');
        localStorage.removeItem('companyStockLastActivity');

        const parsed = getStoredAuth();
        if (parsed?.token) {
          setUser(parsed);
        }
      } catch (err) {
        console.error('Failed to parse auth token:', err);
        clearStoredAuth();
      } finally {
        await fetchPermissions();
        setLoading(false);
      }
    };
    initAuth();
  }, [fetchPermissions]);

  // Listen for the custom 401 event dispatched by the axios interceptor
  // This lets React Router handle the redirect cleanly (no hard page reload)
  useEffect(() => {
    const handleUnauthorized = () => {
      setUser(null);
      setRolePermissions(DEFAULT_PERMISSIONS);
      setNavVisibility(DEFAULT_NAV_VISIBILITY);
      clearSettingsCache();
    };
    window.addEventListener('auth:unauthorized', handleUnauthorized);
    return () => window.removeEventListener('auth:unauthorized', handleUnauthorized);
  }, []);

  // Synchronize document title and browser tab favicon dynamically
  useEffect(() => {
    const brand = companyInfo?.companyName || 'Sharp Plus';
    document.title = `${brand} — Inventory & Stock Management`;
    const iconUrl = companyInfo?.companyLogo || '/favicon.png';
    const favicons = document.querySelectorAll("link[rel*='icon']");
    favicons.forEach(el => {
      el.href = iconUrl;
    });
  }, [companyInfo]);

  // Real-time synchronization across browser tabs, SSE stream, and background polling:
  // Ensures changes made by System Admin / Developer apply everywhere immediately!
  useEffect(() => {
    const currentCompanyId = user?.company ? String(user.company) : (companyInfo?.companyId ? String(companyInfo.companyId) : null);

    // 0. Server-Sent Events (SSE) live stream for instant cross-browser / cross-device sync
    let eventSource = null;
    if (user?.token && typeof window !== 'undefined' && 'EventSource' in window) {
      try {
        const base = getApiBaseUrl().replace(/\/+$/, '');
        const streamUrl = `${base}/settings/stream?token=${encodeURIComponent(user.token)}`;
        eventSource = new EventSource(streamUrl);
        eventSource.addEventListener('settings_changed', (event) => {
          try {
            const payload = event.data ? JSON.parse(event.data) : {};
            if (payload?.companyId && currentCompanyId && String(payload.companyId) !== currentCompanyId && user?.role !== 'developer') {
              return;
            }
          } catch {}
          fetchPermissions();
        });
        eventSource.addEventListener('data_changed', (event) => {
          try {
            const payload = event.data ? JSON.parse(event.data) : {};
            if (payload?.companyId && currentCompanyId && String(payload.companyId) !== currentCompanyId && user?.role !== 'developer') {
              return;
            }
            window.dispatchEvent(new CustomEvent('db:changed', { detail: payload }));
          } catch {}
        });
      } catch (sseErr) {
        // Fallback to polling/focus below
      }
    }

    // 1. BroadcastChannel across all browser tabs for instant 0ms company-scoped sync
    let bc = null;
    try {
      if (typeof window !== 'undefined' && 'BroadcastChannel' in window) {
        bc = new BroadcastChannel('sharp_plus_sync');
        bc.onmessage = (event) => {
          if (event.data?.type === 'SETTINGS_CHANGED' || event.data?.type === 'PERMISSIONS_CHANGED') {
            if (event.data?.companyId && currentCompanyId && String(event.data.companyId) !== currentCompanyId) {
              return;
            }
            fetchPermissions();
          }
        };
      }
    } catch (e) {
      // BroadcastChannel not available or restricted
    }

    // 2. Storage event for cross-tab synchronization fallback
    const handleStorageChange = (e) => {
      if (
        e.key === 'companyStockPermissions' ||
        e.key === 'companyStockNavVisibility' ||
        e.key === 'companyModulesEnabled' ||
        e.key === 'companyProfileInfo' ||
        e.key === 'sharp_plus_modules_enabled'
      ) {
        fetchPermissions();
      }
    };
    window.addEventListener('storage', handleStorageChange);

    // 3. Custom event dispatched within the same window
    const handleCustomSettingsUpdated = (e) => {
      if (e?.detail?._fromAuthFetch) return;
      const incomingCompanyId = e?.detail?.companyId || e?.detail?.company;
      if (incomingCompanyId && currentCompanyId && String(incomingCompanyId) !== currentCompanyId) {
        return;
      }
      if (e?.detail && (e.detail.rolePermissions || e.detail.companyName || e.detail.modulesEnabled)) {
        applySettingsSnapshot(e.detail);
      } else {
        fetchPermissions();
      }
    };
    window.addEventListener('settings:updated', handleCustomSettingsUpdated);

    // 4. Window focus listener: immediately sync fresh permissions when switching to the tab
    const handleFocus = () => {
      fetchPermissions();
    };
    window.addEventListener('focus', handleFocus);

    // 5. Periodic background polling every 10 seconds as fallback if SSE drops
    const pollTimer = setInterval(() => {
      fetchPermissions();
    }, 10000);

    return () => {
      if (eventSource) eventSource.close();
      if (bc) bc.close();
      window.removeEventListener('storage', handleStorageChange);
      window.removeEventListener('settings:updated', handleCustomSettingsUpdated);
      window.removeEventListener('focus', handleFocus);
      clearInterval(pollTimer);
    };
  }, [fetchPermissions, applySettingsSnapshot, user?._id, user?.token, user?.role, user?.company, companyInfo?.companyId]);

  /**
   * Login can be called two ways:
   *   1. login(email, password, otpToken)  — from Login.jsx, makes API call
   *   2. login(userDataObject)             — legacy, stores data directly
   */
  const login = async (emailOrData, password, otpToken) => {
    // If first arg is an object (legacy usage), store directly
    if (emailOrData && typeof emailOrData === 'object') {
      const userData = emailOrData;
      setStoredAuth(userData);
      setUser(userData);
      await fetchPermissions();
      return userData;
    }

    // Standard login: set guard so 401 responses during login don't log out the user
    setLoginInProgress(true);
    try {
      // POST credentials to the API
      const email = typeof emailOrData === 'string' ? emailOrData.trim() : emailOrData;
      const res = await api.post('/auth/login', { email, password, otpToken });
      const userData = res.data;

      // Ensure we have a token
      if (!userData?.token) {
        throw new Error('No token received from server.');
      }

      // Persist in sessionStorage only (so browser close / new tab always prompts login)
      setStoredAuth(userData);
      // Reset session activity timestamp so the timeout clock starts fresh
      sessionStorage.setItem('companyStockLastActivity', String(Date.now()));
      setUser(userData);

      // Fetch permissions (failure is safe — falls back to defaults/cache)
      await fetchPermissions();
      return userData;
    } finally {
      // Always release the guard, even if login fails
      setLoginInProgress(false);
    }
  };

  const logout = (navigate) => {
    clearStoredAuth();
    clearSettingsCache();
    setUser(null);
    setRolePermissions(DEFAULT_PERMISSIONS);
    setNavVisibility(DEFAULT_NAV_VISIBILITY);
    // If a navigate function is provided, use it; otherwise fall back gracefully
    if (typeof navigate === 'function') {
      navigate('/login', { replace: true });
    }
  };

  const updateUser = (updatedData) => {
    const newUser = { ...user, ...updatedData };
    setStoredAuth(newUser);
    setUser(newUser);
  };

  const hasRole = (...roles) => user && (user.role === 'developer' || roles.includes(user.role));

  /**
   * Check a workflow or CRUD capability
   * Usage examples:
   *   can('recordGoods')
   *   can('items', 'view') / can('items', 'create') / can('items', 'edit') / can('items', 'delete')
   *   can('purchases', 'approve')
   */
  const can = (capability, action) => {
    if (!user) return false;

    // Developer role has universal owner access to all capabilities
    if (user.role === 'developer') return true;

    // Normalize action aliases
    const actionKeys = action ? [action] : [];
    if (action === 'view') actionKeys.push('read');
    if (action === 'read') actionKeys.push('view');
    if (action === 'edit') actionKeys.push('update');
    if (action === 'update') actionKeys.push('edit');
    if (action === 'export' || action === 'print') actionKeys.push('export', 'print', 'print_export');

    // Capability aliases
    const capAliases = [capability];
    const aliasMap = {
      raw_materials: 'items',
      items: 'raw_materials',
      rawMaterials: 'items',
      materials: 'items',
      products: 'Products',
      Products: 'products',
      cashSales: 'subsystem_cash_sales',
      subsystem_cash_sales: 'cashSales',
      sales_cash: 'cashSales',
      creditSales: 'subsystem_pos_ordering',
      subsystem_pos_ordering: 'creditSales',
      sales_credit: 'creditSales',
      overhead_expenses: 'expenses',
      expenses: 'overhead_expenses',
      stock_movements: 'stockMovements',
      stockMovements: 'stock_movements',
      transactions: 'stockMovements',
      purchases_grv: 'purchases',
      purchases: 'purchases_grv',
      staffAccounts: 'employees',
      employees: 'staffAccounts',
      staff_accounts: 'employees',
    };
    if (aliasMap[capability] && !capAliases.includes(aliasMap[capability])) {
      capAliases.push(aliasMap[capability]);
    }

    // 1. Check user custom permissions override (if assigned to this employee)
    if (user.customPermissions) {
      for (const cap of capAliases) {
        if (action && user.customPermissions[cap] && typeof user.customPermissions[cap] === 'object') {
          for (const ak of actionKeys) {
            if (typeof user.customPermissions[cap][ak] === 'boolean') {
              return user.customPermissions[cap][ak];
            }
          }
        }
        if (typeof user.customPermissions[cap] === 'boolean') {
          return user.customPermissions[cap];
        }
      }
    }

    const isVoidOrDelete =
      capability === 'voidTransactions' ||
      (action && ['void', 'delete'].includes(action) && ['stockMovements', 'purchases', 'transactions'].includes(capability));

    // ONLY Developer and Admin can ever void/delete transactions; all other roles are strictly prohibited
    if (isVoidOrDelete && user.role !== 'developer' && user.role !== 'admin') {
      return false;
    }

    // 2. Admin role default
    if (user.role === 'admin') {
      if (isVoidOrDelete) {
        return Boolean(allowAdminVoidDelete || rolePermissions?.voidTransactions?.admin);
      }
      if (action) {
        for (const cap of capAliases) {
          for (const ak of actionKeys) {
            if (rolePermissions?.[cap]?.[ak]?.admin === false) return false;
          }
        }
      }
      for (const cap of capAliases) {
        if (rolePermissions?.[cap]?.admin === false) return false;
      }
      return true;
    }

    // 3. Employee role check (prioritize 'storekeeper' over stale 'employee' defaults)
    const effectiveRoles = user.role === 'employee' ? ['storekeeper', 'employee'] : [user.role];

    if (action) {
      for (const cap of capAliases) {
        if (rolePermissions?.[cap]) {
          for (const ak of actionKeys) {
            if (rolePermissions[cap][ak]) {
              for (const r of effectiveRoles) {
                if (rolePermissions[cap][ak][r] !== undefined) {
                  return Boolean(rolePermissions[cap][ak][r]);
                }
              }
            }
          }
        }
      }
    }

    for (const cap of capAliases) {
      if (rolePermissions?.[cap]) {
        for (const r of effectiveRoles) {
          if (rolePermissions[cap][r] !== undefined) {
            return Boolean(rolePermissions[cap][r]);
          }
        }
      }
    }

    return false;
  };

  /** Helper to detect if current user was the creator / actor of an item (action taken by user) */
  const isActorOfItem = (item) => {
    if (!item || !user) return false;
    const actorId =
      item.performedBy?._id ||
      item.performedBy ||
      item.recordedBy?._id ||
      item.recordedBy ||
      item.requestedBy?._id ||
      item.requestedBy ||
      item.createdBy?._id ||
      item.createdBy ||
      item.userId?._id ||
      item.userId;
    if (actorId && String(actorId) === String(user._id)) return true;

    const actorName =
      (typeof item.performedBy === 'object' && item.performedBy?.name) ||
      (typeof item.recordedBy === 'object' && item.recordedBy?.name) ||
      (typeof item.requestedBy === 'object' && item.requestedBy?.name) ||
      item.performedByName ||
      item.recordedByName;
    if (actorName && user.name && actorName.trim().toLowerCase() === user.name.trim().toLowerCase()) return true;

    return false;
  };

  /** Anti-self-approval helper: user must have approve privilege AND must not have taken the action */
  const canApprove = (item, moduleKey) => {
    if (!user) return false;
    if (user.role === 'developer') return true;

    // Check privilege via Role Privileges & custom overrides
    const isSaleTarget =
      ['cashSales', 'creditSales'].includes(moduleKey) ||
      ['cash_sale', 'credit_sale', 'cash_sales', 'credit_sales'].includes(String(item?.voucherType || '').toLowerCase());
    const hasPrivilege =
      can('approveGoods') ||
      (moduleKey ? can(moduleKey, 'approve') : false) ||
      (isSaleTarget && moduleKey ? can(moduleKey, 'create') : false) ||
      can('purchases', 'approve') ||
      can('stockMovements', 'approve');
    if (!hasPrivilege) return false;

    // Strict Segregation of Duties: cannot approve own record / action taken (exempt for Cash & Credit Sales)
    if (!isSaleTarget && item && isActorOfItem(item)) {
      return false;
    }
    return true;
  };

  /** Anti-self-check helper: user must have checkReview privilege AND must not have taken the action */
  const canCheck = (item, moduleKey) => {
    if (!user) return false;
    if (user.role === 'developer') return true;

    const isSaleTarget =
      ['cashSales', 'creditSales'].includes(moduleKey) ||
      ['cash_sale', 'credit_sale', 'cash_sales', 'credit_sales'].includes(String(item?.voucherType || '').toLowerCase());
    const hasPrivilege =
      can('checkReview') ||
      (moduleKey ? can(moduleKey, 'edit') : false) ||
      (isSaleTarget && moduleKey ? can(moduleKey, 'create') : false);
    if (!hasPrivilege) return false;

    if (!isSaleTarget && item && isActorOfItem(item)) {
      return false;
    }
    return true;
  };

  /** Anti-self-post helper: user must have postLedger privilege AND must not have taken the action */
  const canPost = (item, moduleKey) => {
    if (!user) return false;
    if (user.role === 'developer') return true;

    const isSaleTarget =
      ['cashSales', 'creditSales'].includes(moduleKey) ||
      ['cash_sale', 'credit_sale', 'cash_sales', 'credit_sales'].includes(String(item?.voucherType || '').toLowerCase());
    const hasPrivilege =
      can('postLedger') ||
      (isSaleTarget && moduleKey ? can(moduleKey, 'create') : false);
    if (!hasPrivilege) return false;

    if (!isSaleTarget && item && user.role !== 'admin' && isActorOfItem(item)) {
      return false;
    }
    return true;
  };

  /** Check whether user has privilege to check, approve, post, void, or delete a transaction */
  const checkActionPrivilege = (action, item = null, moduleKey = '') => {
    if (!user) {
      return {
        allowed: false,
        title: 'Authentication Required',
        actionLabel: action || 'Action',
        privilegeKey: 'authenticated',
        message: 'Please sign in to perform this action.',
      };
    }
    if (user.role === 'developer') {
      return { allowed: true, title: '', message: '', privilegeKey: '', actionLabel: '' };
    }

    const act = String(action || '').toLowerCase();
    const isSaleTarget =
      ['cashSales', 'creditSales'].includes(moduleKey) ||
      ['cash_sale', 'credit_sale', 'cash_sales', 'credit_sales'].includes(String(item?.voucherType || '').toLowerCase());
    const isActor = Boolean(!isSaleTarget && item && isActorOfItem(item));

    if (act === 'check') {
      const hasPriv =
        can('checkReview') ||
        (moduleKey ? can(moduleKey, 'edit') : false) ||
        (isSaleTarget && moduleKey ? can(moduleKey, 'create') : false);
      if (!hasPriv) {
        return {
          allowed: false,
          title: 'No Privilege — Check Denied',
          actionLabel: 'Check & Review Voucher',
          privilegeKey: 'checkReview',
          message: `Access Denied: Your role (${user.role}) does not have privilege to Check / Review transactions.`,
        };
      }
      if (isActor) {
        return {
          allowed: false,
          title: 'Segregation of Duties Warning',
          actionLabel: 'Check & Review Voucher',
          privilegeKey: 'checkReview (Independent Reviewer)',
          message: 'You cannot check a voucher that you prepared. Another authorized reviewer must check it.',
        };
      }
      return { allowed: true, title: '', message: '', privilegeKey: 'checkReview', actionLabel: 'Check' };
    }

    if (act === 'approve') {
      const hasPriv =
        can('approveGoods') ||
        (moduleKey ? can(moduleKey, 'approve') : false) ||
        (isSaleTarget && moduleKey ? can(moduleKey, 'create') : false) ||
        can('purchases', 'approve') ||
        can('stockMovements', 'approve');
      if (!hasPriv) {
        return {
          allowed: false,
          title: 'No Privilege — Approval Denied',
          actionLabel: 'Approve Voucher',
          privilegeKey: 'approveGoods',
          message: `Access Denied: Your role (${user.role}) does not have privilege to Approve transactions.`,
        };
      }
      if (isActor) {
        return {
          allowed: false,
          title: 'Segregation of Duties Warning',
          actionLabel: 'Approve Voucher',
          privilegeKey: 'approveGoods (Independent Approver)',
          message: 'You cannot approve a voucher that you prepared. An independent administrator or approver is required.',
        };
      }
      return { allowed: true, title: '', message: '', privilegeKey: 'approveGoods', actionLabel: 'Approve' };
    }

    if (act === 'post' || act === 'receive') {
      const hasPriv =
        act === 'receive'
          ? can('recordGoods')
          : (can('postLedger') || (isSaleTarget && moduleKey ? can(moduleKey, 'create') : false));
      if (!hasPriv) {
        return {
          allowed: false,
          title: 'No Privilege — Post Denied',
          actionLabel: act === 'receive' ? 'Receive Goods' : 'Post to Ledger',
          privilegeKey: act === 'receive' ? 'recordGoods' : 'postLedger',
          message: `Access Denied: Your role (${user.role}) does not have privilege to ${act === 'receive' ? 'receive goods' : 'Post transactions to the ledger'}.`,
        };
      }
      if (act === 'post' && user.role !== 'admin' && isActor) {
        return {
          allowed: false,
          title: 'Segregation of Duties Warning',
          actionLabel: 'Post to Ledger',
          privilegeKey: 'postLedger (Independent Poster)',
          message: 'You cannot post a voucher that you prepared. An authorized reviewer must post it.',
        };
      }
      return { allowed: true, title: '', message: '', privilegeKey: 'postLedger', actionLabel: 'Post' };
    }

    if (act === 'void' || act === 'delete' || act === 'cancel') {
      const hasPriv = can('voidTransactions') || (moduleKey ? can(moduleKey, act === 'cancel' ? 'void' : act) : false);
      if (!hasPriv) {
        return {
          allowed: false,
          title: 'No Privilege — Void / Delete Denied',
          actionLabel: act === 'delete' ? 'Delete Transaction' : 'Void Transaction',
          privilegeKey: 'voidTransactions',
          message: `Access Denied: Your role (${user.role}) does not have privilege to ${act === 'delete' ? 'delete' : 'void'} transactions. Only System Developer or an authorized Admin granted "Void / Reverse Transactions" privilege can perform this action.`,
        };
      }
      return { allowed: true, title: '', message: '', privilegeKey: 'voidTransactions', actionLabel: 'Void / Delete' };
    }

    return { allowed: true, title: '', message: '', privilegeKey: '', actionLabel: act };
  };

  /** Check whether a sidebar nav section or exact menu item is visible for this user's role and custom permissions */
  const canSeeNav = (navKey) => {
    if (!user) return false;
    // Developer role has universal owner access to every single section
    if (user.role === 'developer') return true;
    if (!navKey) return true;

    // Centralized Module Gates: When disabled by System Owner/Developer, completely hide from non-developers
    if (user.role !== 'developer' && modulesEnabled) {
      const isCashSaleKey =
        navKey === 'cashSales' ||
        navKey === 'sales_cash' ||
        navKey === 'subsystem_cash_sales';
      if (isCashSaleKey && modulesEnabled?.cashSales === false) return false;

      const isCreditSaleKey =
        navKey === 'creditSales' ||
        navKey === 'sales_credit' ||
        navKey === 'subsystem_credit_sales';
      if (isCreditSaleKey && modulesEnabled?.creditSales === false) return false;

      const isSalesKey =
        navKey === 'salesMarketing' ||
        navKey === 'cashSales' ||
        navKey === 'creditSales' ||
        navKey === 'sales_cash' ||
        navKey === 'sales_credit' ||
        navKey === 'subSystem' ||
        navKey === 'subsystem' ||
        navKey === 'subsystem_sales_marketing' ||
        navKey === 'subsystem_captain_order' ||
        navKey === 'subsystem_cash_sales' ||
        navKey === 'subsystem_credit_sales' ||
        navKey === 'subsystem_zeroing_voucher' ||
        navKey === 'subsystem_security_report' ||
        navKey === 'subsystem_sales_closing' ||
        navKey === 'subsystem_sales_route_mapping' ||
        navKey === 'subsystem_pos_ordering';
      if (isSalesKey && modulesEnabled?.salesMarketing === false) return false;

      const isItemsKey =
        navKey === 'items' ||
        navKey === 'materials' ||
        navKey === 'raw_materials' ||
        navKey === 'products' ||
        navKey === 'inventory_items';
      if (isItemsKey && modulesEnabled?.items === false) return false;

      const isAccountingKey =
        navKey === 'accounting' ||
        navKey === 'finance' ||
        navKey === 'overhead_expenses' ||
        navKey === 'analytics_pnl' ||
        navKey === 'expenses' ||
        navKey === 'analytics';
      if (isAccountingKey && modulesEnabled?.accounting === false) return false;

      if ((modulesEnabled?.digitalMenu === false || companyInfo?.digitalMenuEnabled === false) && navKey === 'digitalMenu') return false;
    }

    const nav = navVisibility ?? DEFAULT_NAV_VISIBILITY;

    // Collect ancestor chain bottom-up -> top-down (supports multi-level groups like subSystem -> subsystem_sales_marketing -> leaf)
    const ancestors = [];
    let cursor = SUBMENU_TO_PARENT_MAIN_MENU[navKey];
    const seenAncestors = new Set([navKey]);
    while (cursor && !seenAncestors.has(cursor)) {
      ancestors.push(cursor);
      seenAncestors.add(cursor);
      cursor = SUBMENU_TO_PARENT_MAIN_MENU[cursor];
    }

    // Helper to read explicit boolean from user customPermissions (customNav or top-level custom)
    const readCustomKey = (k) => {
      if (!user.customPermissions || typeof user.customPermissions !== 'object' || !k) return undefined;
      const custom = user.customPermissions;
      const customNav = custom.navVisibility || {};
      const candidates = [customNav[k], custom[k], customNav[k.toLowerCase()], custom[k.toLowerCase()]];
      for (const val of candidates) {
        if (typeof val === 'boolean') return val;
        if (val && typeof val === 'object') {
          if (typeof val.view === 'boolean') return val.view;
          if (typeof val.read === 'boolean') return val.read;
        }
      }
      return undefined;
    };

    // Helper to read explicit role boolean from navVisibility matrix
    const readRoleNavKey = (k) => {
      if (!nav || !k) return undefined;
      const entry =
        nav[k] ||
        nav[k.toLowerCase()] ||
        (k.toLowerCase() === 'items' ? (nav['Items'] || nav['items'] || nav['raw_materials'] || nav['rawMaterials']) : undefined);
      if (entry && entry[user.role] !== undefined) {
        return Boolean(entry[user.role]);
      }
      return undefined;
    };

    // 0. Ancestor Cascade Check (applies user overrides first, then role navVisibility per ancestor)
    // If any ancestor menu group is explicitly disabled for this user or their role, deny immediately.
    for (const anc of ancestors) {
      const ancCustom = readCustomKey(anc);
      if (ancCustom === false) return false;
      if (ancCustom === undefined) {
        const ancRole = readRoleNavKey(anc);
        if (ancRole === false) return false;
      }
    }

    // 1. Direct User Custom Permissions Override for this exact menu or its exact aliases
    const exactAliases = NAV_EXACT_ALIASES[navKey] || [];
    const exactValCustom = readCustomKey(navKey);
    if (exactValCustom !== undefined) return exactValCustom;
    for (const alias of exactAliases) {
      const aliasCustom = readCustomKey(alias);
      if (aliasCustom !== undefined) return aliasCustom;
    }

    // 2. Direct navVisibility matrix check for this exact navKey or its exact aliases
    const exactRole = readRoleNavKey(navKey);
    if (exactRole !== undefined) return exactRole;
    for (const alias of exactAliases) {
      const aliasRole = readRoleNavKey(alias);
      if (aliasRole !== undefined) return aliasRole;
    }

    // 3. Fallback keys check (custom override first, then role matrix) when the granular menu key itself was not explicitly configured
    const fallbacks = NAV_ROLE_FALLBACKS[navKey] || [];
    for (const fb of fallbacks) {
      const fbCustom = readCustomKey(fb);
      if (fbCustom !== undefined) return fbCustom;
    }
    for (const fb of fallbacks) {
      const fbRole = readRoleNavKey(fb);
      if (fbRole !== undefined) return fbRole;
    }

    const entry =
      nav[navKey] ||
      nav[navKey.toLowerCase()] ||
      (navKey.toLowerCase() === 'items' ? (nav['Items'] || nav['items'] || nav['raw_materials'] || nav['rawMaterials']) : undefined) ||
      (navKey === 'cashSales' ? (nav['cashSales'] || nav['subsystem_cash_sales']) : undefined) ||
      (navKey === 'creditSales' ? (nav['creditSales'] || nav['subsystem_pos_ordering']) : undefined) ||
      (navKey === 'stockRequests' ? (nav['stockRequests'] || nav['consumption']) : undefined) ||
      (navKey === 'expenses' ? (nav['expenses'] || nav['overhead_expenses']) : undefined) ||
      (navKey === 'staffAccounts' ? (nav['staffAccounts'] || nav['staff_accounts']) : undefined);

    // 4. Special composite group checks (when not explicitly configured in navVisibility)
    if (navKey === 'salesMarketing' || navKey === 'subsystem' || navKey === 'subSystem' || navKey === 'subsystem_sales_marketing') {
      if (modulesEnabled?.salesMarketing === false && user.role !== 'developer') return false;
      return (
        canSeeNav('cashSales') ||
        canSeeNav('creditSales') ||
        canSeeNav('subsystem_cash_sales') ||
        canSeeNav('subsystem_pos_ordering') ||
        canSeeNav('subsystem_captain_order') ||
        can('cashSales', 'view') ||
        can('creditSales', 'view')
      );
    }
    if (navKey === 'subsystem_stock_management') {
      return canSeeNav('stockMovements') || canSeeNav('purchases') || can('stockMovements', 'view') || can('purchases', 'view');
    }
    if (navKey === 'finance' || navKey === 'accounting') {
      if (modulesEnabled?.accounting === false && user.role !== 'developer') return false;
      return canSeeNav('expenses') || canSeeNav('overhead_expenses') || canSeeNav('analytics') || can('expenses', 'view');
    }
    if (navKey === 'storeOps' || navKey === 'stock_operations') {
      return (
        canSeeNav('purchases') ||
        canSeeNav('stockMovements') ||
        canSeeNav('stockRequests') ||
        canSeeNav('inventoryCount') ||
        canSeeNav('cash_grv') ||
        canSeeNav('credit_grv') ||
        can('stockMovements', 'view') ||
        can('purchases', 'view')
      );
    }
    if (navKey === 'allIds' || navKey === 'inventory_items') {
      if (modulesEnabled?.items === false && user.role !== 'developer') return false;
      return canSeeNav('items') || canSeeNav('products') || canSeeNav('suppliers') || canSeeNav('employees') || canSeeNav('raw_materials') || can('items', 'view') || can('products', 'view');
    }
    if (navKey === 'reports' || navKey === 'reports_analytics') {
      const reportsEntry = nav['reports'] || nav['reports_analytics'];
      if (reportsEntry && reportsEntry[user.role] !== undefined) {
        if (Boolean(reportsEntry[user.role])) return true;
      }
      if (can('reports', 'view') || can('viewReports')) return true;
    }

    if (entry && entry[user.role] !== undefined) {
      if (Boolean(entry[user.role])) return true;
    }

    // 3. Fallback to Role Permissions Matrix Check (Admin/Developer configured permissions)
    if (rolePermissions) {
      const capKey = rolePermissions[navKey] ? navKey : rolePermissions[navKey.toLowerCase()] ? navKey.toLowerCase() : null;
      if (capKey) {
        return can(capKey, 'view') || can(capKey, 'read') || can(capKey);
      }
    }

    // 4. Default: Admin is allowed by default; check general view capability
    if (user.role === 'admin') return true;
    return can(navKey, 'view') || can(navKey);
  };

  const refreshPermissions = async (newSettings, targetCompanyId = null) => {
    const activeCompanyId = user?.company ? String(user.company) : (companyInfo?.companyId ? String(companyInfo.companyId) : null);
    const resolvedTargetId =
      targetCompanyId ||
      newSettings?.companyId ||
      (typeof newSettings?.company === 'string' ? newSettings.company : newSettings?.company?._id) ||
      activeCompanyId;
    const isSameCompany = !resolvedTargetId || !activeCompanyId || String(resolvedTargetId) === String(activeCompanyId);

    let result = null;
    if (newSettings) {
      if (isSameCompany) {
        applySettingsSnapshot(newSettings);
      }
      result = newSettings;
    } else if (isSameCompany) {
      result = await fetchPermissions();
    }

    // Broadcast across tabs and local windows scoped strictly to target company
    try {
      if (typeof window !== 'undefined' && 'BroadcastChannel' in window) {
        const bc = new BroadcastChannel('sharp_plus_sync');
        bc.postMessage({ type: 'PERMISSIONS_CHANGED', companyId: resolvedTargetId || null, timestamp: Date.now() });
        bc.close();
      }
    } catch { }

    window.dispatchEvent(
      new CustomEvent('settings:updated', {
        detail: { ...(result || {}), companyId: resolvedTargetId || null },
      })
    );
    return result;
  };

  const registerCompany = async (formData) => {
    setLoginInProgress(true);
    try {
      const res = await api.post('/auth/register-company', formData);
      const data = res.data;
      if (data.token) {
        const authData = data.user ? { ...data.user, token: data.token } : data;
        setStoredAuth(authData);
        sessionStorage.setItem('companyStockLastActivity', String(Date.now()));
        setUser(authData);
      }
      if (data.company) {
        setCompanyInfo(data.company);
        localStorage.setItem('companyProfileInfo', JSON.stringify(data.company));
      }
      await fetchPermissions();
      return data;
    } finally {
      setLoginInProgress(false);
    }
  };

  const updateCompanyInfo = (updated) => {
    setCompanyInfo((prev) => {
      const next = { ...prev, ...updated };
      localStorage.setItem('companyProfileInfo', JSON.stringify(next));
      return next;
    });
  };

  return (
    <AuthContext.Provider
      value={{
        isDeveloper: user?.role === 'developer',
        isAdmin: user?.role === 'admin' || user?.role === 'developer',
        isEmployee: user?.role === 'employee' || ['storekeeper', 'cashier', 'manager'].includes(user?.role),
        canApprove,
        canCheck,
        canPost,
        checkActionPrivilege,
        isActorOfItem,
        user,
        loading,
        login,
        logout,
        updateUser,
        hasRole,
        can,
        canSeeNav,
        rolePermissions,
        navVisibility,
        modulesEnabled,
        setModulesEnabled,
        allowAdminManagePermissions,
        allowAdminVoidDelete,
        allowAdminThemeCustomization,
        companyInfo,
        companySettings,
        setCompanyInfo,
        updateCompanyInfo,
        registerCompany,
        refreshPermissions,
      }}
    >
      {children}
    </AuthContext.Provider>
  );
};

export const useAuth = () => useContext(AuthContext);
