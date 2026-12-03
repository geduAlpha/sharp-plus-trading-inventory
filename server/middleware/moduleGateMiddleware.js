const Setting = require('../models/Setting');

const modulesCacheByCompany = new Map();

const getCachedModules = async (companyId = null) => {
  const key = companyId ? String(companyId) : 'default';
  const now = Date.now();
  const hit = modulesCacheByCompany.get(key);
  if (!hit || now - hit.ts > 5000) {
    try {
      let setting = null;
      if (companyId) {
        setting = await Setting.findOne({ company: companyId }).select('modulesEnabled');
      }
      if (!setting) {
        setting = await Setting.findOne().select('modulesEnabled');
      }
      const modules = setting?.modulesEnabled || { salesMarketing: true, accounting: true };
      modulesCacheByCompany.set(key, { data: modules, ts: now });
      return modules;
    } catch (err) {
      console.error('[moduleGateMiddleware] Error reading modules:', err.message);
      return hit?.data || { salesMarketing: true, accounting: true };
    }
  }
  return hit.data;
};

const clearModulesCache = (companyId = null) => {
  if (companyId) {
    modulesCacheByCompany.delete(String(companyId));
    modulesCacheByCompany.delete('default');
  } else {
    modulesCacheByCompany.clear();
  }
};

/**
 * Middleware factory that blocks requests if a module is deactivated by System Owner/Developer
 * @param {string} moduleKey - e.g. 'salesMarketing' | 'accounting'
 */
const checkModuleEnabled = (moduleKey) => {
  return async (req, res, next) => {
    // System Developer & Owner has unrestricted master access
    if (req.user && req.user.role === 'developer') {
      return next();
    }

    const modules = await getCachedModules(req.user?.company || null);
    const isEnabled = modules && modules[moduleKey] !== false;

    if (!isEnabled) {
      const moduleName = moduleKey === 'salesMarketing' ? 'Sales & Marketing' : moduleKey;
      return res.status(403).json({
        success: false,
        code: 'MODULE_DISABLED',
        module: moduleKey,
        message: `Access Denied: The ${moduleName} module is currently deactivated by the System Owner & Developer. All data remains safe and preserved.`,
      });
    }

    next();
  };
};

module.exports = {
  checkModuleEnabled,
  clearModulesCache,
  getCachedModules,
};
