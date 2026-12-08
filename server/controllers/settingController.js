const asyncHandler = require('express-async-handler');
const jwt = require('jsonwebtoken');
const Setting = require('../models/Setting');
const User = require('../models/User');
const Company = require('../models/Company');
const { DEFAULT_THEME_CONFIG, DEFAULT_SIDEBAR_CONFIG } = Setting;
const { clearSettingsCache, DEFAULT_ROLE_PERMISSIONS } = require('../middleware/authMiddleware');
const {
  FULL_DEFAULT_NAV_VISIBILITY: DEFAULT_NAV_VISIBILITY,
  DEFAULT_EXTERNAL_API_CONFIG,
  resolveTargetCompanyId,
  getOrCreateCompanySetting,
  syncCompanyProfileFromSetting,
} = require('../utils/companySettings');
const { subscribeSettingsStream, emitCompanySettingsChanged } = require('../utils/settingsSyncBus');
const tg = require('../utils/telegramNotifier');

// @desc   Get company-scoped system settings (creates isolated default if none exists)
// @route  GET /api/settings
// @access Private
const getSettings = asyncHandler(async (req, res) => {
  const requestedCompanyId = req.query.companyId || req.headers['x-company-id'] || null;
  if (
    requestedCompanyId &&
    req.user?.role !== 'developer' &&
    String(requestedCompanyId) !== String(req.user?.company || '')
  ) {
    res.status(403);
    throw new Error('Access denied: You can only view settings for your assigned company.');
  }

  const targetCompanyId = await resolveTargetCompanyId(req.user, requestedCompanyId);
  const settings = await getOrCreateCompanySetting(targetCompanyId, DEFAULT_ROLE_PERMISSIONS);

  let modified = false;
  if (!settings.rolePermissions) {
    settings.rolePermissions = DEFAULT_ROLE_PERMISSIONS;
    settings.markModified('rolePermissions');
    modified = true;
  }
  if (!settings.navVisibility) {
    settings.navVisibility = DEFAULT_NAV_VISIBILITY;
    settings.markModified('navVisibility');
    modified = true;
  } else {
    for (const [navKey, val] of Object.entries(DEFAULT_NAV_VISIBILITY)) {
      if (!settings.navVisibility[navKey]) {
        settings.navVisibility[navKey] = { ...val };
        settings.markModified('navVisibility');
        modified = true;
      } else if (settings.navVisibility[navKey].cashier === undefined) {
        settings.navVisibility[navKey].cashier = val.cashier;
        settings.markModified('navVisibility');
        modified = true;
      }
    }
  }
  if (!settings.themeConfig || Object.keys(settings.themeConfig).length === 0) {
    settings.themeConfig = DEFAULT_THEME_CONFIG;
    settings.markModified('themeConfig');
    modified = true;
  }
  if (!settings.sidebarConfig || !Array.isArray(settings.sidebarConfig) || settings.sidebarConfig.length === 0) {
    settings.sidebarConfig = DEFAULT_SIDEBAR_CONFIG;
    settings.markModified('sidebarConfig');
    modified = true;
  }
  if (!settings.modulesEnabled || typeof settings.modulesEnabled !== 'object') {
    settings.modulesEnabled = { salesMarketing: true, accounting: true };
    settings.markModified('modulesEnabled');
    modified = true;
  }
  if (!Array.isArray(settings.auditLogs)) {
    settings.auditLogs = [];
    settings.markModified('auditLogs');
    modified = true;
  }
  if (!settings.externalApiConfig || typeof settings.externalApiConfig !== 'object') {
    settings.externalApiConfig = { ...DEFAULT_EXTERNAL_API_CONFIG };
    settings.markModified('externalApiConfig');
    modified = true;
  }
  if (modified) await settings.save();

  // Only System Developer and System Admin can view Third-Party API credentials and audit logs
  const isDevOrAdmin = req.user?.role === 'developer' || req.user?.role === 'admin';
  const obj = settings.toObject();
  obj.companyId = targetCompanyId || (settings.company ? String(settings.company) : null);
  try {
    const Company = require('../models/Company');
    const { computeLicenseState } = require('../utils/licenseHelper');
    const comp = obj.companyId
      ? await Company.findById(obj.companyId)
          .select('licenseType trialDays trialStartedAt trialExpiresAt paidAt createdAt accessGranted status')
          .lean()
      : null;
    obj.licenseStatus = computeLicenseState(comp);
  } catch {}
  if (!isDevOrAdmin) {
    delete obj.externalApiConfig;
    delete obj.auditLogs;
  }
  res.json(obj);
});

// @desc   Update company-scoped system settings (Admin/Developer only, isolated to target company)
// @route  PUT /api/settings
// @access Private/Admin or Developer
const updateSettings = asyncHandler(async (req, res) => {
  const requestedCompanyId = req.body.companyId || req.query.companyId || req.headers['x-company-id'] || null;
  if (
    requestedCompanyId &&
    req.user?.role !== 'developer' &&
    String(requestedCompanyId) !== String(req.user?.company || '')
  ) {
    res.status(403);
    throw new Error('Access denied: You can only modify settings for your assigned company.');
  }

  const targetCompanyId = await resolveTargetCompanyId(req.user, requestedCompanyId);
  const settings = await getOrCreateCompanySetting(targetCompanyId, DEFAULT_ROLE_PERMISSIONS);

  // Restrict developer-exclusive controls (module licensing, delegation toggles) exclusively to System Owner/Developer
  const isDevExclusiveUpdate =
    req.body.modulesEnabled !== undefined ||
    req.body.allowAdminManagePermissions !== undefined ||
    req.body.allowAdminVoidDelete !== undefined ||
    req.body.allowAdminThemeCustomization !== undefined;

  if (isDevExclusiveUpdate && req.user?.role !== 'developer') {
    res.status(403);
    throw new Error('Access denied: Only the authenticated System Developer & Owner can manage module licensing or developer delegation controls.');
  }

  // Role permissions and navigation visibility can be managed by Developer or System Admin
  const isRolePermsUpdate = req.body.rolePermissions !== undefined || req.body.navVisibility !== undefined;
  if (isRolePermsUpdate && req.user?.role !== 'developer' && req.user?.role !== 'admin') {
    res.status(403);
    throw new Error('Access denied: Only system administrators or the developer can configure role privileges.');
  }

  const stringFields = [
    'companyName', 'tradeName', 'systemEmail', 'phone', 'address',
    'city', 'country', 'tinNumber', 'vatNumber', 'website', 'companyLogo',
    'ownerName', 'ownerEmail', 'ownerPhone', 'notes',
    'rawMaterialPriceAdjustType',
  ];

  const booleanFields = [
    'autoGenerateVoucherNo', 'allowNegativeStock', 'isConfigured',
    'digitalMenuEnabled', 'allowAdminThemeCustomization',
  ];

  const numericFields = [
    'currencySymbol', 'currency', // handle string/symbol
    'lowStockThresholdDefault', 'taxRate',
    'contingencyPercent', 'overheadPercent', 'defaultArticleCostPercent',
    'rawMaterialPriceAdjustValue', 'productSellingPriceAdjustPercent',
  ];

  stringFields.forEach((field) => {
    if (req.body[field] !== undefined) {
      settings[field] = typeof req.body[field] === 'string' ? req.body[field].trim() : String(req.body[field] || '');
    }
  });

  booleanFields.forEach((field) => {
    if (req.body[field] !== undefined) {
      settings[field] = Boolean(req.body[field]);
    }
  });

  if (req.body.allowAdminManagePermissions !== undefined && req.user?.role === 'developer') {
    const prevAuth = settings.allowAdminManagePermissions;
    settings.allowAdminManagePermissions = Boolean(req.body.allowAdminManagePermissions);
    if (!Array.isArray(settings.auditLogs)) settings.auditLogs = [];
    settings.auditLogs.unshift({
      action: 'ADMIN_DELEGATION_TOGGLED',
      details: `Administrator employee permission management authority set to ${settings.allowAdminManagePermissions ? 'ENABLED' : 'DISABLED'} by System Developer & Owner`,
      actorId: req.user?._id,
      actorName: req.user?.name || 'System Developer & Owner',
      actorRole: 'developer',
      timestamp: new Date(),
    });
  }

  if (req.body.allowAdminVoidDelete !== undefined && req.user?.role === 'developer') {
    settings.allowAdminVoidDelete = Boolean(req.body.allowAdminVoidDelete);
    if (!Array.isArray(settings.auditLogs)) settings.auditLogs = [];
    settings.auditLogs.unshift({
      action: 'ADMIN_VOID_DELETE_DELEGATION_TOGGLED',
      details: `Administrator transaction void & delete authority set to ${settings.allowAdminVoidDelete ? 'ENABLED' : 'DISABLED'} by System Developer & Owner`,
      actorId: req.user?._id,
      actorName: req.user?.name || 'System Developer & Owner',
      actorRole: 'developer',
      timestamp: new Date(),
    });
  }

  if (req.body.allowAdminThemeCustomization !== undefined && req.user?.role === 'developer') {
    settings.allowAdminThemeCustomization = Boolean(req.body.allowAdminThemeCustomization);
    if (!Array.isArray(settings.auditLogs)) settings.auditLogs = [];
    settings.auditLogs.unshift({
      action: 'ADMIN_THEME_CUSTOMIZATION_TOGGLED',
      details: `Company Administrator Theme & Icon Customization set to ${settings.allowAdminThemeCustomization ? 'ALLOWED' : 'LOCKED (Developer Exclusive)'} by System Developer & Owner`,
      actorId: req.user?._id,
      actorName: req.user?.name || 'System Developer & Owner',
      actorRole: 'developer',
      timestamp: new Date(),
    });
  }

  if (req.body.currency !== undefined && req.body.currency !== null) {
    settings.currency = String(req.body.currency).trim();
  }
  if (req.body.currencySymbol !== undefined && req.body.currencySymbol !== null) {
    settings.currencySymbol = String(req.body.currencySymbol).trim();
  }

  // Safe numeric conversion (never cast empty string or null into NaN)
  const numbersToConvert = [
    { field: 'lowStockThresholdDefault', defaultVal: 15 },
    { field: 'taxRate', defaultVal: 15 },
    { field: 'contingencyPercent', defaultVal: 10 },
    { field: 'overheadPercent', defaultVal: 25 },
    { field: 'defaultArticleCostPercent', defaultVal: 30 },
    { field: 'rawMaterialPriceAdjustValue', defaultVal: 0 },
    { field: 'productSellingPriceAdjustPercent', defaultVal: 0 },
  ];

  numbersToConvert.forEach(({ field, defaultVal }) => {
    if (req.body[field] !== undefined) {
      if (req.body[field] === '' || req.body[field] === null) {
        settings[field] = defaultVal;
      } else {
        const val = Number(req.body[field]);
        settings[field] = isNaN(val) ? defaultVal : val;
      }
    }
  });

  if (!Array.isArray(settings.auditLogs)) {
    settings.auditLogs = [];
  }

  if (req.body.rolePermissions !== undefined && typeof req.body.rolePermissions === 'object') {
    settings.rolePermissions = req.body.rolePermissions;
    settings.markModified('rolePermissions');
    clearSettingsCache(targetCompanyId);

    settings.auditLogs.unshift({
      action: 'ROLE_PERMISSIONS_UPDATED',
      details: `Role Privileges Matrix updated by ${req.user?.name || 'System Developer & Owner'}`,
      actorId: req.user?._id,
      actorName: req.user?.name || 'System Developer & Owner',
      actorRole: req.user?.role || 'developer',
      timestamp: new Date(),
    });

    try {
      const { logAudit } = require('../utils/auditLogger');
      logAudit({
        req,
        action: 'PERMISSIONS_CHANGE',
        module: 'settings',
        resourceName: 'Role Privileges Matrix',
        details: { actor: req.user?.name, role: req.user?.role },
      });
    } catch { }
  }

  if (req.body.navVisibility !== undefined && typeof req.body.navVisibility === 'object') {
    settings.navVisibility = req.body.navVisibility;
    settings.markModified('navVisibility');
    clearSettingsCache(targetCompanyId);
    if (!Array.isArray(settings.auditLogs)) settings.auditLogs = [];
    settings.auditLogs.unshift({
      action: 'NAV_VISIBILITY_UPDATED',
      details: `Sidebar Navigation Visibility matrix updated by ${req.user?.name || 'System Developer & Owner'}`,
      actorId: req.user?._id,
      actorName: req.user?.name || 'System Developer & Owner',
      actorRole: req.user?.role || 'developer',
      timestamp: new Date(),
    });
  }

  // System Modules ON/OFF Control with Audit Trail
  if (req.body.modulesEnabled !== undefined && typeof req.body.modulesEnabled === 'object') {
    const prevModules = settings.modulesEnabled || {};
    settings.modulesEnabled = {
      ...prevModules,
      ...req.body.modulesEnabled,
    };
    settings.markModified('modulesEnabled');

    for (const [modKey, val] of Object.entries(req.body.modulesEnabled)) {
      if (prevModules[modKey] !== val) {
        settings.auditLogs.unshift({
          action: 'MODULE_TOGGLED',
          module: modKey,
          details: `Module "${modKey === 'salesMarketing' ? 'Sales & Marketing' : modKey}" switched ${val ? 'ON (Activated)' : 'OFF (Deactivated)'}`,
          actorId: req.user?._id,
          actorName: req.user?.name || 'System Owner',
          actorRole: req.user?.role || 'developer',
          timestamp: new Date(),
        });
      }
    }

    try {
      const { clearModulesCache } = require('../middleware/moduleGateMiddleware');
      clearModulesCache(targetCompanyId);
    } catch { }
  }

  // Theme & Appearance Configuration with Audit Trail
  if (req.body.themeConfig !== undefined && typeof req.body.themeConfig === 'object') {
    const prevTheme = settings.themeConfig?.theme;
    settings.themeConfig = {
      ...(settings.themeConfig || DEFAULT_THEME_CONFIG),
      ...req.body.themeConfig,
    };
    settings.markModified('themeConfig');

    if (req.body.themeConfig.theme && req.body.themeConfig.theme !== prevTheme) {
      settings.auditLogs.unshift({
        action: 'THEME_UPDATED',
        details: `Global appearance theme changed to "${req.body.themeConfig.theme}"`,
        actorId: req.user?._id,
        actorName: req.user?.name || 'System Owner',
        actorRole: req.user?.role || 'developer',
        timestamp: new Date(),
      });
    }
  }

  if (req.body.sidebarConfig !== undefined && Array.isArray(req.body.sidebarConfig)) {
    settings.sidebarConfig = req.body.sidebarConfig;
    settings.markModified('sidebarConfig');
  }

  if (req.body.printers !== undefined && Array.isArray(req.body.printers)) {
    settings.printers = req.body.printers;
    settings.markModified('printers');
  }

  if (req.body.serviceChargePercent !== undefined) {
    settings.serviceChargePercent = Math.max(0, Math.min(100, Number(req.body.serviceChargePercent) || 0));
  }

  if (req.body.digitalMenuEnabled !== undefined) {
    settings.digitalMenuEnabled = Boolean(req.body.digitalMenuEnabled);
  }

  if (req.body.externalApiConfig !== undefined && typeof req.body.externalApiConfig === 'object') {
    if (req.user?.role !== 'developer' && req.user?.role !== 'admin') {
      res.status(403);
      throw new Error('Access denied: Only System Developer and System Admin can configure Third-Party API integration.');
    }
    settings.externalApiConfig = {
      ...(settings.externalApiConfig || {}),
      ...req.body.externalApiConfig,
    };
    settings.markModified('externalApiConfig');
    settings.auditLogs.unshift({
      action: 'THIRD_PARTY_API_CONFIG_UPDATED',
      details: `Third-Party API & ERP integration configuration updated by ${req.user?.name || 'Admin'}`,
      actorId: req.user?._id,
      actorName: req.user?.name || 'Admin',
      actorRole: req.user?.role || 'admin',
      timestamp: new Date(),
    });
  }

  // Cap auditLogs to last 150 items
  if (settings.auditLogs.length > 150) {
    settings.auditLogs = settings.auditLogs.slice(0, 150);
    settings.markModified('auditLogs');
  }

  const updated = await settings.save();
  await syncCompanyProfileFromSetting(targetCompanyId, updated);
  clearSettingsCache(targetCompanyId);
  try {
    const { clearModulesCache } = require('../middleware/moduleGateMiddleware');
    clearModulesCache(targetCompanyId);
  } catch { }
  emitCompanySettingsChanged(targetCompanyId, 'settings_updated');

  let directCommunication = null;
  if (req.body.externalApiConfig !== undefined) {
    try {
      const { syncRemoteFromSettingsConfig } = require('../utils/erpAutoSyncScheduler');
      directCommunication = await syncRemoteFromSettingsConfig(updated.externalApiConfig, req.user);
    } catch (syncErr) {
      directCommunication = { attempted: true, connected: false, message: syncErr.message };
    }
  }

  try {
    if (tg && typeof tg.notifySettingsChanged === 'function') {
      tg.notifySettingsChanged(req.body, req.user);
    }
  } catch (tgErr) {
    console.warn('[Telegram] Could not notify settings changed:', tgErr.message);
  }

  const out = updated.toObject();
  out.companyId = targetCompanyId || (updated.company ? String(updated.company) : null);
  try {
    const Company = require('../models/Company');
    const { computeLicenseState } = require('../utils/licenseHelper');
    const comp = out.companyId
      ? await Company.findById(out.companyId)
          .select('licenseType trialDays trialStartedAt trialExpiresAt paidAt createdAt accessGranted status')
          .lean()
      : null;
    out.licenseStatus = computeLicenseState(comp);
  } catch {}
  if (directCommunication) {
    out.directCommunication = directCommunication;
  }
  res.json(out);
});

// @desc   Apply bulk % increase to ALL product selling prices
// @route  POST /api/settings/apply-product-price-adjustment
// @access Private/Admin
const applyProductPriceAdjustment = asyncHandler(async (req, res) => {
  const { percent } = req.body;
  const pct = Number(percent);
  if (!pct || pct <= 0 || pct > 500) {
    res.status(400); throw new Error('Percent must be between 0.01 and 500');
  }

  const Product = require('../models/Product');

  // Fetch all active products
  const products = await Product.find({ isActive: true });
  let updatedCount = 0;

  for (const product of products) {
    const oldPrice = product.sellingPrice || 0;
    if (oldPrice > 0) {
      product.sellingPrice = Math.round(oldPrice * (1 + pct / 100) * 100) / 100;
      await product.save();
      updatedCount++;
    }
  }

  tg.notifySettingsChanged && tg.notifySettingsChanged(
    { action: `Bulk product price +${pct}%`, updatedCount },
    req.user
  );

  const targetCompanyId = await resolveTargetCompanyId(req.user, req.body?.companyId || null);
  emitCompanySettingsChanged(targetCompanyId, 'price_adjustment');

  res.json({
    message: `Successfully applied +${pct}% to ${updatedCount} product selling prices.`,
    updatedCount,
    percent: pct,
  });
});

// @desc   Real-time SSE stream notifying company users immediately when Admin/Developer updates settings
// @route  GET /api/settings/stream
// @access Private (supports Bearer header or ?token= for EventSource)
const streamCompanySettings = asyncHandler(async (req, res) => {
  const bearer = req.headers.authorization && req.headers.authorization.startsWith('Bearer')
    ? req.headers.authorization.split(' ')[1]
    : null;
  const rawToken = bearer || (typeof req.query.token === 'string' ? req.query.token.trim() : null);

  if (!rawToken) {
    res.status(401);
    throw new Error('Not authorized, no token provided');
  }

  let decoded;
  try {
    decoded = jwt.verify(rawToken, process.env.JWT_SECRET);
  } catch {
    res.status(401);
    throw new Error('Not authorized, invalid stream token');
  }

  const authUser = await User.findById(decoded.id).select('-password').lean();
  if (!authUser || !authUser.isActive) {
    res.status(401);
    throw new Error('Not authorized, account inactive or not found');
  }

  if (authUser.role !== 'developer' && authUser.company) {
    const comp = await Company.findById(authUser.company).select('accessGranted status').lean();
    if (comp && (comp.accessGranted === false || comp.status === 'suspended')) {
      res.status(403);
      throw new Error('Access for this company has been suspended.');
    }
  }

  const requestedCompanyId = req.query.companyId || null;
  const targetCompanyId = await resolveTargetCompanyId(authUser, requestedCompanyId);
  subscribeSettingsStream(targetCompanyId, res);
});

// @desc   Get public company profile (safe fields for guest/login views)
// @route  GET /api/settings/public
// @access Public
const getPublicCompanyProfile = asyncHandler(async (req, res) => {
  let settings = null;
  if (req.query.companyId) {
    settings = await Setting.findOne({ company: req.query.companyId });
  } else if (req.query.tinNumber) {
    settings = await Setting.findOne({ tinNumber: String(req.query.tinNumber).trim() });
  }
  if (!settings) {
    const defaultCompanyId = await resolveTargetCompanyId(null);
    if (defaultCompanyId) {
      settings = await Setting.findOne({ company: defaultCompanyId });
    }
  }
  if (!settings) {
    settings = await Setting.findOne();
  }
  if (!settings) {
    return res.json({
      companyName: 'Sharp Plus',
      tradeName: 'Sharp Plus',
      systemEmail: 'info@Sharp Plus.com',
      phone: '+251 911 000 111',
      address: 'Addis Ababa, Ethiopia',
      city: 'Addis Ababa',
      country: 'Ethiopia',
      currency: 'ETB',
      currencySymbol: 'ETB',
      taxRate: 15,
      companyLogo: '',
      tinNumber: '',
      vatNumber: '',
      isConfigured: false,
    });
  }
  res.json({
    companyName: settings.companyName || 'Sharp Plus',
    tradeName: settings.tradeName || settings.companyName || 'Sharp Plus',
    systemEmail: settings.systemEmail || '',
    phone: settings.phone || '',
    address: settings.address || '',
    city: settings.city || 'Addis Ababa',
    country: settings.country || 'Ethiopia',
    currency: settings.currency || 'ETB',
    currencySymbol: settings.currencySymbol || 'ETB',
    companyLogo: settings.companyLogo || '',
    tinNumber: settings.tinNumber || '',
    vatNumber: settings.vatNumber || '',
    taxRate: settings.taxRate !== undefined ? settings.taxRate : 15,
    ownerName: settings.ownerName || '',
    isConfigured: settings.isConfigured || false,
    registeredAt: settings.registeredAt,
  });
});

module.exports = {
  getSettings,
  updateSettings,
  applyProductPriceAdjustment,
  getPublicCompanyProfile,
  streamCompanySettings,
};

