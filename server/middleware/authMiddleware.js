const jwt = require('jsonwebtoken');
const asyncHandler = require('express-async-handler');
const User = require('../models/User');
const Setting = require('../models/Setting');

const DEFAULT_ROLE_PERMISSIONS = {
  // ── Workflow capabilities ──────────────────────────────────────────────
  recordGoods: { employee: true, storekeeper: true, manager: true, admin: true, cashier: false },
  checkReview: { employee: false, storekeeper: false, manager: true, admin: true, cashier: false },
  approveGoods: { employee: false, storekeeper: false, manager: false, admin: true, cashier: false },
  postLedger: { employee: false, storekeeper: false, manager: true, admin: true, cashier: false },
  voidTransactions: { employee: false, storekeeper: false, manager: false, admin: true, cashier: false },
  viewReports: { employee: false, storekeeper: false, manager: true, admin: true, cashier: false },
  manageAccounts: { employee: false, storekeeper: false, manager: false, admin: true, cashier: false },

  // ── Granular CRUD & workflow actions per module ────────────────────────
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

const settingsCacheByCompany = new Map();

const getCachedSettingsForCompany = async (companyId = null) => {
  const key = companyId ? String(companyId) : 'default';
  const now = Date.now();
  const hit = settingsCacheByCompany.get(key);
  if (!hit || now - hit.ts > 5000) {
    try {
      let setting = null;
      if (companyId) {
        setting = await Setting.findOne({ company: companyId });
      }
      if (!setting) {
        setting = await Setting.findOne();
      }
      settingsCacheByCompany.set(key, { data: setting, ts: now });
      return setting;
    } catch (err) {
      console.error('Error fetching settings in authMiddleware:', err);
      return hit?.data || null;
    }
  }
  return hit.data;
};

const getCachedRolePermissions = async (companyId = null) => {
  const setting = await getCachedSettingsForCompany(companyId);
  return setting?.rolePermissions || DEFAULT_ROLE_PERMISSIONS;
};

const clearSettingsCache = (companyId = null) => {
  if (companyId) {
    settingsCacheByCompany.delete(String(companyId));
    settingsCacheByCompany.delete('default');
  } else {
    settingsCacheByCompany.clear();
  }
};

/**
 * Check if a user or role has permission for a capability and optional action
 * @param {Object|String} userOrRole - User object or role string
 * @param {String} capability - Module or workflow key (e.g., 'items', 'recordGoods')
 * @param {String} [action] - Specific action ('view'/'read', 'create', 'edit'/'update', 'delete', 'void', 'approve', 'export', 'restore', 'manageAccess')
 */
const hasPermission = async (userOrRole, capability, action, companyId = null) => {
  if (!userOrRole) return false;

  let role = typeof userOrRole === 'string' ? userOrRole : userOrRole.role;
  let customPermissions = typeof userOrRole === 'object' ? userOrRole.customPermissions : null;
  const companyScope = companyId || (typeof userOrRole === 'object' ? userOrRole.company : null);

  // Developer role has 100% unrestricted owner access over everything
  if (role === 'developer') return true;

  // Normalize action aliases
  const actionKeys = action
    ? [action]
    : [];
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
    staff: 'employees',
    stockRequests: 'consumption',
    consumption: 'stockRequests',
  };
  if (aliasMap[capability] && !capAliases.includes(aliasMap[capability])) {
    capAliases.push(aliasMap[capability]);
  }

  // 1. Employee custom permission override
  if (customPermissions) {
    for (const cap of capAliases) {
      if (action && customPermissions[cap] && typeof customPermissions[cap] === 'object') {
        for (const ak of actionKeys) {
          if (typeof customPermissions[cap][ak] === 'boolean') {
            return customPermissions[cap][ak];
          }
        }
      }
      if (typeof customPermissions[cap] === 'boolean') {
        return customPermissions[cap];
      }
    }
  }

  // 1.6 Enforce Centralized Company-Scoped Module Licensing & Activation on backend APIs
  const companySettings = await getCachedSettingsForCompany(companyScope);
  if (companySettings?.modulesEnabled && role !== 'developer') {
    const modules = companySettings.modulesEnabled;
    for (const cap of capAliases) {
      if (modules.salesMarketing === false && ['salesMarketing', 'cashSales', 'creditSales', 'subsystem', 'pos'].includes(cap)) {
        return false;
      }
      if (modules.items === false && ['items', 'raw_materials', 'products'].includes(cap)) {
        return false;
      }
      if (modules.accounting === false && ['accounting', 'finance', 'overhead_expenses', 'expenses', 'analytics'].includes(cap)) {
        return false;
      }
      if ((modules.digitalMenu === false || companySettings.digitalMenuEnabled === false) && cap === 'digitalMenu') {
        return false;
      }
    }
  }

  // 2. Company Role Permissions
  const rolePermissions = companySettings?.rolePermissions || DEFAULT_ROLE_PERMISSIONS;

  const isVoidOrDelete =
    capability === 'voidTransactions' ||
    (action && ['void', 'delete'].includes(action) && ['stockMovements', 'purchases', 'transactions'].includes(capability));

  // ONLY Developer and Admin can ever void/delete transactions; all other roles are strictly prohibited
  if (isVoidOrDelete && role !== 'developer' && role !== 'admin') {
    return false;
  }

  if (role === 'admin') {
    // Admin access must be given by the System Developer/Owner to delete/void
    if (isVoidOrDelete) {
      const hasVoidAdminAuth = Boolean(companySettings?.allowAdminVoidDelete || rolePermissions?.voidTransactions?.admin);
      if (!hasVoidAdminAuth) return false;
    }

    // Admin has access unless specifically set to false for admin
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

  // For employee role, Settings manages 'storekeeper' as the base staff role; prioritize storekeeper over stale 'employee' defaults
  const effectiveRoles = role === 'employee' ? ['storekeeper', 'employee'] : [role];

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

  // Fallback to DEFAULT_ROLE_PERMISSIONS when a newer module capability key wasn't saved yet in company rolePermissions
  if (action) {
    for (const cap of capAliases) {
      if (DEFAULT_ROLE_PERMISSIONS?.[cap]) {
        for (const ak of actionKeys) {
          if (DEFAULT_ROLE_PERMISSIONS[cap][ak]) {
            for (const r of effectiveRoles) {
              if (DEFAULT_ROLE_PERMISSIONS[cap][ak][r] !== undefined) {
                return Boolean(DEFAULT_ROLE_PERMISSIONS[cap][ak][r]);
              }
            }
          }
        }
      }
    }
  }
  for (const cap of capAliases) {
    if (DEFAULT_ROLE_PERMISSIONS?.[cap]) {
      for (const r of effectiveRoles) {
        if (DEFAULT_ROLE_PERMISSIONS[cap][r] !== undefined) {
          return Boolean(DEFAULT_ROLE_PERMISSIONS[cap][r]);
        }
      }
    }
  }

  return false;
};

const protect = asyncHandler(async (req, res, next) => {
  let token;

  if (req.headers.authorization && req.headers.authorization.startsWith('Bearer')) {
    try {
      token = req.headers.authorization.split(' ')[1];
      const decoded = jwt.verify(token, process.env.JWT_SECRET);
      req.user = await User.findById(decoded.id).select('-password');
      if (!req.user || !req.user.isActive) {
        res.status(401);
        throw new Error('Not authorized, account inactive or not found');
      }

      // Check if user's company access has been granted & free-trial status
      if (req.user.role !== 'developer' && req.user.company) {
        const Company = require('../models/Company');
        const { computeLicenseState } = require('../utils/licenseHelper');
        const comp = await Company.findById(req.user.company)
          .select('accessGranted status licenseType trialDays trialStartedAt trialExpiresAt paidAt createdAt');
        if (comp && (comp.accessGranted === false || comp.status === 'suspended')) {
          res.status(403);
          throw new Error('Access for this company has been suspended by the System Developer. Please contact system administration.');
        }
        const licenseState = computeLicenseState(comp);
        if (licenseState.isExpired) {
          const url = req.originalUrl || '';
          const allowStatusPoll =
            req.method === 'GET' &&
            (url.startsWith('/api/settings') || url.startsWith('/api/auth/me'));
          if (!allowStatusPoll) {
            res.status(403);
            throw new Error('FREE_TRIAL_EXPIRED: Your 5-day free trial has expired. Please complete payment to reactivate your system.');
          }
        }
      }

      return next();
    } catch (error) {
      if (error.statusCode === 403 || error.message?.includes('suspended')) {
        res.status(403);
        throw error;
      }
      res.status(401);
      throw new Error('Not authorized, token failed');
    }
  }

  res.status(401);
  throw new Error('Not authorized, no token provided');
});

const authorize = (...roles) => {
  return (req, res, next) => {
    if (!req.user) {
      res.status(401);
      throw new Error('Not authorized, no user found');
    }
    // System Developer has universal override over all role authorizations
    if (req.user.role === 'developer') {
      return next();
    }
    // If route authorizes admin, admin is permitted
    if (roles.includes('admin') && req.user.role === 'admin') {
      return next();
    }
    // If route authorizes employee, admin and employee (and legacy sub-roles) are permitted
    if (roles.includes('employee')) {
      if (
        req.user.role === 'admin' ||
        req.user.role === 'employee' ||
        ['storekeeper', 'cashier', 'manager'].includes(req.user.role)
      ) {
        return next();
      }
    }
    // Direct role match
    if (roles.includes(req.user.role)) {
      return next();
    }
    res.status(403);
    throw new Error(`Role '${req.user.role}' is not permitted to perform this action`);
  };
};

const authorizePermission = (capability, action) => {
  return asyncHandler(async (req, res, next) => {
    if (!req.user) {
      res.status(401);
      throw new Error('Not authorized, no user found');
    }
    const permitted = await hasPermission(req.user, capability, action);
    if (!permitted) {
      res.status(403);
      throw new Error(
        `Access denied: You do not have permission to perform this action (${capability}${
          action ? `:${action}` : ''
        })`
      );
    }
    next();
  });
};

// Succeed if the user is granted ANY of the listed [capability, action?] pairs
const authorizeAnyPermission = (checks = []) => {
  return asyncHandler(async (req, res, next) => {
    if (!req.user) {
      res.status(401);
      throw new Error('Not authorized, no user found');
    }
    for (const entry of checks) {
      const [capability, action] = Array.isArray(entry) ? entry : [entry, undefined];
      if (await hasPermission(req.user, capability, action)) {
        return next();
      }
    }
    res.status(403);
    throw new Error('Access denied: You do not have permission to perform this action.');
  });
};

module.exports = {
  protect,
  authorize,
  authorizePermission,
  authorizeAnyPermission,
  hasPermission,
  clearSettingsCache,
  getCachedRolePermissions,
  DEFAULT_ROLE_PERMISSIONS,
};
