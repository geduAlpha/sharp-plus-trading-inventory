const mongoose = require('mongoose');
const Setting = require('../models/Setting');
const Company = require('../models/Company');

const { DEFAULT_THEME_CONFIG, DEFAULT_SIDEBAR_CONFIG, DEFAULT_NAV_VISIBILITY: MODEL_DEFAULT_NAV } = Setting;

const FULL_DEFAULT_NAV_VISIBILITY = {
  ...MODEL_DEFAULT_NAV,
  dashboard: { storekeeper: true, cashier: true, waiter: false, supervisor: true, manager: true, admin: true, employee: true, developer: true },
  Items: { storekeeper: true, cashier: true, waiter: false, supervisor: true, manager: true, admin: true, employee: true, developer: true },
  items: { storekeeper: true, cashier: true, waiter: false, supervisor: true, manager: true, admin: true, employee: true, developer: true },
  rawMaterials: { storekeeper: true, cashier: true, waiter: false, supervisor: true, manager: true, admin: true, employee: true, developer: true },
  raw_materials: { storekeeper: true, cashier: true, waiter: false, supervisor: true, manager: true, admin: true, employee: true, developer: true },
  products: { storekeeper: true, cashier: true, waiter: false, supervisor: true, manager: true, admin: true, employee: true, developer: true },
  salesMarketing: { storekeeper: true, cashier: true, waiter: true, supervisor: true, manager: true, admin: true, employee: true, developer: true },
  cashSales: { storekeeper: true, cashier: true, waiter: false, supervisor: true, manager: true, admin: true, employee: true, developer: true },
  creditSales: { storekeeper: true, cashier: true, waiter: true, supervisor: true, manager: true, admin: true, employee: true, developer: true },
  subsystem_cash_sales: { storekeeper: true, cashier: true, waiter: false, supervisor: true, manager: true, admin: true, employee: true, developer: true },
  subsystem_pos_ordering: { storekeeper: true, cashier: true, waiter: true, supervisor: true, manager: true, admin: true, employee: true, developer: true },
  stockMovements: { storekeeper: true, cashier: true, waiter: false, supervisor: true, manager: true, admin: true, employee: true, developer: true },
  stock_movements: { storekeeper: true, cashier: true, waiter: false, supervisor: true, manager: true, admin: true, employee: true, developer: true },
  suppliers: { storekeeper: false, cashier: false, waiter: false, supervisor: true, manager: true, admin: true, employee: false, developer: true },
  consumption: { storekeeper: true, cashier: false, waiter: false, supervisor: true, manager: true, admin: true, employee: true, developer: true },
  reports: { storekeeper: false, cashier: false, waiter: false, supervisor: true, manager: true, admin: true, employee: false, developer: true },
  analytics: { storekeeper: false, cashier: false, waiter: false, supervisor: false, manager: true, admin: true, employee: false, developer: true },
  staffAccounts: { storekeeper: false, cashier: false, waiter: false, supervisor: false, manager: false, admin: true, employee: false, developer: true },
};

const DEFAULT_EXTERNAL_API_CONFIG = {
  enabled: true,
  apiBasePath: '/api/external/v1',
  authHeaderName: 'X-API-Key',
  defaultFormat: 'json',
  rateLimitPerMinute: 120,
  allowedIps: '',
  exposeStockBalance: true,
  exposeTransactions: true,
  exposeSalesAudit: true,
  exposeReports: true,
  thirdPartyName: '',
  thirdPartyPlatform: 'generic_rest',
  thirdPartyBaseUrl: '',
  thirdPartyAuthType: 'api_key',
  thirdPartyAuthHeader: 'X-API-Key',
  thirdPartyApiKey: '',
  thirdPartySecretKey: '',
  webhookCallbackUrl: '',
  webhookSigningSecret: '',
  autoSyncEnabled: false,
  syncIntervalMinutes: 15,
};

/**
 * Resolve which company ID a request/user targets.
 * - Developers may explicitly scope to `requestedCompanyId`.
 * - Non-developers are strictly pinned to their own `reqUser.company` (or default company if legacy unlinked).
 */
async function resolveTargetCompanyId(reqUser, requestedCompanyId = null) {
  if (reqUser?.role === 'developer' && requestedCompanyId) {
    if (mongoose.Types.ObjectId.isValid(requestedCompanyId)) {
      return String(requestedCompanyId);
    }
  }
  if (reqUser?.company) {
    return String(reqUser.company);
  }
  const defaultCompany =
    (await Company.findOne({ isDefault: true }).select('_id').lean()) ||
    (await Company.findOne().sort({ createdAt: 1 }).select('_id').lean());
  return defaultCompany ? String(defaultCompany._id) : null;
}

/**
 * Map Company.allowedModules into Setting.modulesEnabled flags.
 */
function buildModulesEnabledFromCompany(allowedModules = {}) {
  const salesMarketing = allowedModules.cashSales !== false || allowedModules.creditSales !== false || allowedModules.salesMarketing !== false;
  return {
    dashboard: allowedModules.dashboard !== false,
    items: allowedModules.items !== false && allowedModules.products !== false,
    stockMovements: allowedModules.stockMovements !== false,
    stockRequests: allowedModules.stockRequests !== false,
    salesMarketing,
    cashSales: salesMarketing && allowedModules.cashSales !== false,
    creditSales: salesMarketing && allowedModules.creditSales !== false,
    purchases: allowedModules.purchases !== false,
    adjustments: allowedModules.adjustments !== false,
    accounting: allowedModules.accounting !== false,
    reports: allowedModules.reports !== false,
    staff: allowedModules.staff !== false,
    digitalMenu: allowedModules.digitalMenu !== false,
  };
}

/**
 * Retrieve (or lazily initialize) the isolated Setting document for a specific company.
 */
async function getOrCreateCompanySetting(companyId, defaultRolePermissions = null) {
  let resolvedDefaultPerms = defaultRolePermissions;
  if (!resolvedDefaultPerms) {
    try {
      resolvedDefaultPerms = require('../middleware/authMiddleware').DEFAULT_ROLE_PERMISSIONS;
    } catch {}
  }
  let settings = null;

  if (companyId) {
    settings = await Setting.findOne({ company: companyId });
    if (!settings) {
      // Check if an unattached legacy Setting exists and this is the default/first company
      const defaultCompany =
        (await Company.findOne({ isDefault: true }).select('_id').lean()) ||
        (await Company.findOne().sort({ createdAt: 1 }).select('_id').lean());
      const legacy = await Setting.findOne({ $or: [{ company: null }, { company: { $exists: false } }] });

      if (legacy && defaultCompany && String(defaultCompany._id) === String(companyId)) {
        legacy.company = companyId;
        settings = legacy;
      } else {
        const companyDoc = await Company.findById(companyId).lean();
        settings = new Setting({
          company: companyId,
          companyName: companyDoc?.name || 'Sharp Plus',
          tradeName: companyDoc?.tradeName || companyDoc?.name || 'Sharp Plus',
          systemEmail: companyDoc?.systemEmail || 'info@Sharp Plus.com',
          phone: companyDoc?.phone || '+251 911 000 111',
          address: companyDoc?.address || 'Addis Ababa, Ethiopia',
          city: companyDoc?.city || 'Addis Ababa',
          country: companyDoc?.country || 'Ethiopia',
          tinNumber: companyDoc?.tinNumber || '',
          vatNumber: companyDoc?.vatNumber || '',
          currency: companyDoc?.currency || 'ETB',
          currencySymbol: companyDoc?.currencySymbol || companyDoc?.currency || 'ETB',
          taxRate: companyDoc?.taxRate !== undefined ? companyDoc.taxRate : 15,
          companyLogo: companyDoc?.logo || '/logo.png',
          ownerName: companyDoc?.ownerName || 'System Owner',
          ownerEmail: companyDoc?.ownerEmail || 'admin@company.com',
          ownerPhone: companyDoc?.ownerPhone || '',
          isConfigured: Boolean(companyDoc),
          registeredAt: companyDoc?.createdAt || new Date(),
          rolePermissions: resolvedDefaultPerms ? JSON.parse(JSON.stringify(resolvedDefaultPerms)) : undefined,
          navVisibility: JSON.parse(JSON.stringify(FULL_DEFAULT_NAV_VISIBILITY)),
          themeConfig: { ...DEFAULT_THEME_CONFIG },
          sidebarConfig: JSON.parse(JSON.stringify(DEFAULT_SIDEBAR_CONFIG)),
          modulesEnabled: buildModulesEnabledFromCompany(companyDoc?.allowedModules || {}),
          externalApiConfig: { ...DEFAULT_EXTERNAL_API_CONFIG },
          auditLogs: [],
        });
      }
      await settings.save();
    }
  } else {
    settings = await Setting.findOne();
    if (!settings) {
      settings = await Setting.create({
        companyName: 'Sharp Plus',
        systemEmail: 'info@Sharp Plus.com',
        phone: '+251 911 000 111',
        address: 'Addis Ababa, Ethiopia',
        currency: 'ETB',
        currencySymbol: 'ETB',
        lowStockThresholdDefault: 15,
        taxRate: 15,
        autoGenerateVoucherNo: true,
        allowNegativeStock: false,
        rolePermissions: resolvedDefaultPerms ? JSON.parse(JSON.stringify(resolvedDefaultPerms)) : undefined,
        navVisibility: JSON.parse(JSON.stringify(FULL_DEFAULT_NAV_VISIBILITY)),
        themeConfig: { ...DEFAULT_THEME_CONFIG },
        sidebarConfig: JSON.parse(JSON.stringify(DEFAULT_SIDEBAR_CONFIG)),
        modulesEnabled: { salesMarketing: true, accounting: true },
        externalApiConfig: { ...DEFAULT_EXTERNAL_API_CONFIG },
        auditLogs: [],
      });
    }
  }

  return settings;
}

/**
 * Sync company-level profile fields from a company's Setting document back to its Company record.
 */
async function syncCompanyProfileFromSetting(companyId, settingDoc) {
  if (!companyId || !settingDoc) return;
  try {
    const update = {
      name: settingDoc.companyName,
      tradeName: settingDoc.tradeName,
      systemEmail: settingDoc.systemEmail,
      phone: settingDoc.phone,
      address: settingDoc.address,
      city: settingDoc.city,
      country: settingDoc.country,
      tinNumber: settingDoc.tinNumber,
      vatNumber: settingDoc.vatNumber || '',
      currency: settingDoc.currency,
      currencySymbol: settingDoc.currencySymbol,
      taxRate: settingDoc.taxRate,
      ownerName: settingDoc.ownerName,
      ownerEmail: settingDoc.ownerEmail,
      ownerPhone: settingDoc.ownerPhone,
    };
    if (settingDoc.companyLogo) {
      update.logo = settingDoc.companyLogo;
    }
    if (settingDoc.modulesEnabled && typeof settingDoc.modulesEnabled === 'object') {
      const m = settingDoc.modulesEnabled;
      update.allowedModules = {
        dashboard: m.dashboard !== false,
        items: m.items !== false,
        products: m.items !== false,
        cashSales: m.salesMarketing !== false && m.cashSales !== false,
        creditSales: m.salesMarketing !== false && m.creditSales !== false,
        salesMarketing: m.salesMarketing !== false,
        stockMovements: m.stockMovements !== false,
        stockRequests: m.stockRequests !== false,
        purchases: m.purchases !== false,
        adjustments: m.adjustments !== false,
        accounting: m.accounting !== false,
        reports: m.reports !== false,
        staff: m.staff !== false,
        digitalMenu: m.digitalMenu !== false,
      };
    }
    await Company.findByIdAndUpdate(companyId, { $set: update });
  } catch (err) {
    console.warn('[syncCompanyProfileFromSetting] Warning:', err.message);
  }
}

module.exports = {
  FULL_DEFAULT_NAV_VISIBILITY,
  DEFAULT_EXTERNAL_API_CONFIG,
  resolveTargetCompanyId,
  buildModulesEnabledFromCompany,
  getOrCreateCompanySetting,
  syncCompanyProfileFromSetting,
};
