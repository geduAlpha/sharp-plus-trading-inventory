const crypto = require('crypto');
const { ApiKey, IntegrationLog } = require('../models/ErpIntegration');
const Setting = require('../models/Setting');
const Company = require('../models/Company');

// In-memory sliding-window rate limiter keyed by apiKey._id
const rateBuckets = new Map();

const hashApiKey = (rawKey) =>
  crypto.createHash('sha256').update(String(rawKey || '')).digest('hex');

const extractRawApiKey = (req, customHeaderName = '') => {
  if (customHeaderName && /^[!#$%&'*+\-.^_`|~0-9A-Za-z]+$/.test(String(customHeaderName).trim())) {
    const customVal = req.headers[String(customHeaderName).trim().toLowerCase()];
    if (customVal && String(customVal).trim()) {
      return String(customVal).trim();
    }
  }
  const headerKey = req.headers['x-api-key'];
  if (headerKey && String(headerKey).trim()) {
    return String(headerKey).trim();
  }
  const auth = req.headers.authorization;
  if (auth && auth.startsWith('Bearer ')) {
    const token = auth.slice(7).trim();
    if (token.startsWith('sk_erp_')) return token;
  }
  if (req.query?.api_key && String(req.query.api_key).trim()) {
    return String(req.query.api_key).trim();
  }
  return '';
};

const getClientIp = (req) => {
  const fwd = req.headers['x-forwarded-for'];
  if (fwd) return String(fwd).split(',')[0].trim();
  return (req.ip || req.socket?.remoteAddress || '').replace(/^::ffff:/, '');
};

const checkRateLimit = (keyId, limitPerMinute) => {
  const now = Date.now();
  const windowMs = 60 * 1000;
  const bucket = rateBuckets.get(keyId) || [];
  const fresh = bucket.filter((ts) => now - ts < windowMs);
  if (fresh.length >= limitPerMinute) {
    rateBuckets.set(keyId, fresh);
    return { allowed: false, remaining: 0 };
  }
  fresh.push(now);
  rateBuckets.set(keyId, fresh);
  return { allowed: true, remaining: Math.max(0, limitPerMinute - fresh.length) };
};

/**
 * Middleware protecting /api/external/v1/* endpoints for remote ERP systems.
 * Supports:
 *   - X-API-Key: sk_erp_...
 *   - Authorization: Bearer sk_erp_...
 *   - ?api_key=sk_erp_...
 */
const authenticateExternalApi = (requiredScope = null) => async (req, res, next) => {
  const startedAt = Date.now();
  const clientIp = getClientIp(req);

  const logAttempt = (statusCode, success, message, apiKeyDoc = null, recordsCount = 0) => {
    setImmediate(() => {
      IntegrationLog.create({
        direction: 'inbound_api',
        eventOrEndpoint: req.originalUrl.split('?')[0],
        method: req.method,
        statusCode,
        success,
        sourceIp: clientIp,
        apiKeyId: apiKeyDoc?._id || null,
        apiKeyName: apiKeyDoc?.name || 'Unauthenticated',
        durationMs: Date.now() - startedAt,
        recordsCount,
        message,
      }).catch(() => {});
    });
  };

  try {
    const sysSetting = await Setting.findOne().select('externalApiConfig').lean();
    const apiCfg = sysSetting?.externalApiConfig;
    if (apiCfg && apiCfg.enabled === false) {
      logAttempt(403, false, 'Third-Party API Gateway is disabled in Settings');
      return res.status(403).json({
        success: false,
        error: 'EXTERNAL_API_DISABLED',
        message: 'Third-Party API integration is currently disabled in System Settings.',
      });
    }

    // Enforce global scope visibility configured in Settings
    if (apiCfg) {
      if (requiredScope === 'read:stock_balance' && apiCfg.exposeStockBalance === false) {
        logAttempt(403, false, 'Stock Balance API scope disabled in Settings');
        return res.status(403).json({ success: false, error: 'SCOPE_DISABLED', message: 'Stock Balance endpoint is disabled in Settings.' });
      }
      if (requiredScope === 'read:transactions' && apiCfg.exposeTransactions === false) {
        logAttempt(403, false, 'Transactions API scope disabled in Settings');
        return res.status(403).json({ success: false, error: 'SCOPE_DISABLED', message: 'Transactions endpoint is disabled in Settings.' });
      }
      if (requiredScope === 'read:sales_audit' && apiCfg.exposeSalesAudit === false) {
        logAttempt(403, false, 'Sales Audit API scope disabled in Settings');
        return res.status(403).json({ success: false, error: 'SCOPE_DISABLED', message: 'Sales Audit endpoint is disabled in Settings.' });
      }
      if (requiredScope === 'read:reports' && apiCfg.exposeReports === false) {
        logAttempt(403, false, 'Reports API scope disabled in Settings');
        return res.status(403).json({ success: false, error: 'SCOPE_DISABLED', message: 'Reports endpoint is disabled in Settings.' });
      }
    }

    const rawKey = extractRawApiKey(req, apiCfg?.authHeaderName);
    if (!rawKey) {
      logAttempt(401, false, 'Missing API key (provide X-API-Key header, Bearer sk_erp_... token, or ?api_key=)');
      return res.status(401).json({
        success: false,
        error: 'MISSING_API_KEY',
        message: 'External ERP API key required. Pass via X-API-Key header, Authorization: Bearer <key>, or ?api_key= query parameter.',
      });
    }

    const keyHash = hashApiKey(rawKey);
    const apiKeyDoc = await ApiKey.findOne({ keyHash });
    if (!apiKeyDoc) {
      logAttempt(401, false, 'Invalid API key presented');
      return res.status(401).json({
        success: false,
        error: 'INVALID_API_KEY',
        message: 'Invalid ERP API key.',
      });
    }

    if (!apiKeyDoc.isActive) {
      logAttempt(403, false, 'API key is disabled', apiKeyDoc);
      return res.status(403).json({
        success: false,
        error: 'API_KEY_DISABLED',
        message: 'This API key has been disabled by system administration.',
      });
    }

    if (apiKeyDoc.expiresAt && new Date(apiKeyDoc.expiresAt) < new Date()) {
      logAttempt(403, false, 'API key expired', apiKeyDoc);
      return res.status(403).json({
        success: false,
        error: 'API_KEY_EXPIRED',
        message: 'This API key has expired. Generate a new key in ERP Integrations.',
      });
    }

    // Optional IP allowlist check
    if (Array.isArray(apiKeyDoc.allowedIps) && apiKeyDoc.allowedIps.length > 0) {
      const normalizedAllowed = apiKeyDoc.allowedIps.map((ip) => ip.trim()).filter(Boolean);
      const isLocal = clientIp === '127.0.0.1' || clientIp === '::1' || clientIp === 'localhost';
      const matches = normalizedAllowed.includes(clientIp) || (isLocal && normalizedAllowed.includes('localhost'));
      if (normalizedAllowed.length > 0 && !matches) {
        logAttempt(403, false, `IP ${clientIp} not in allowlist`, apiKeyDoc);
        return res.status(403).json({
          success: false,
          error: 'IP_NOT_ALLOWED',
          message: `Client IP (${clientIp}) is not authorized for this API key.`,
        });
      }
    }

    // Scope authorization check
    if (requiredScope) {
      const scopes = Array.isArray(apiKeyDoc.scopes) ? apiKeyDoc.scopes : [];
      const hasScope =
        scopes.includes('*') ||
        scopes.includes(requiredScope) ||
        (requiredScope === 'read:reports' && (scopes.includes('read:stock_balance') || scopes.includes('read:sales_audit')));
      if (!hasScope) {
        logAttempt(403, false, `Missing required scope: ${requiredScope}`, apiKeyDoc);
        return res.status(403).json({
          success: false,
          error: 'INSUFFICIENT_SCOPE',
          message: `API key lacks required scope "${requiredScope}".`,
        });
      }
    }

    // Rate limit check
    const limit = Number(apiKeyDoc.rateLimitPerMinute || 120);
    const rate = checkRateLimit(String(apiKeyDoc._id), limit);
    res.setHeader('X-RateLimit-Limit', String(limit));
    res.setHeader('X-RateLimit-Remaining', String(rate.remaining));
    if (!rate.allowed) {
      logAttempt(429, false, 'Rate limit exceeded', apiKeyDoc);
      return res.status(429).json({
        success: false,
        error: 'RATE_LIMIT_EXCEEDED',
        message: `Rate limit of ${limit} requests/minute exceeded.`,
      });
    }

    req.externalApiKey = apiKeyDoc;
    req.externalStartedAt = startedAt;
    req.externalClientIp = clientIp;

    // Customer identification via TIN Number + API Key
    const suppliedTin = String(
      req.headers['x-tin-number'] || req.query?.tinNumber || req.query?.tin || ''
    ).trim();

    if (apiKeyDoc.tinNumber && suppliedTin && suppliedTin !== String(apiKeyDoc.tinNumber).trim()) {
      logAttempt(403, false, `TIN mismatch (expected ${apiKeyDoc.tinNumber}, received ${suppliedTin})`, apiKeyDoc);
      return res.status(403).json({
        success: false,
        error: 'TIN_MISMATCH',
        message: 'Provided TIN Number does not match the company registered for this API key.',
      });
    }

    let linkedCompany = null;
    if (apiKeyDoc.company) {
      linkedCompany = await Company.findById(apiKeyDoc.company).select('name tinNumber accessGranted status allowedModules').lean();
    } else if (suppliedTin || apiKeyDoc.tinNumber) {
      linkedCompany = await Company.findOne({ tinNumber: suppliedTin || apiKeyDoc.tinNumber }).select('name tinNumber accessGranted status allowedModules').lean();
    }

    if (linkedCompany && (linkedCompany.accessGranted === false || linkedCompany.status === 'suspended')) {
      logAttempt(403, false, `Company "${linkedCompany.name}" access suspended`, apiKeyDoc);
      return res.status(403).json({
        success: false,
        error: 'COMPANY_SUSPENDED',
        message: 'Access for this company has been suspended.',
      });
    }

    req.externalCompany = linkedCompany;
    req.externalTinNumber = apiKeyDoc.tinNumber || linkedCompany?.tinNumber || suppliedTin || '';

    // Track usage & log when response finishes
    res.on('finish', () => {
      const countHeader = Number(res.getHeader('X-Records-Count') || 0);
      setImmediate(() => {
        ApiKey.updateOne(
          { _id: apiKeyDoc._id },
          {
            $set: { lastUsedAt: new Date(), lastUsedIp: clientIp },
            $inc: { requestCount: 1 },
          }
        ).catch(() => {});

        IntegrationLog.create({
          direction: 'inbound_api',
          eventOrEndpoint: req.originalUrl.split('?')[0],
          method: req.method,
          statusCode: res.statusCode,
          success: res.statusCode >= 200 && res.statusCode < 400,
          sourceIp: clientIp,
          apiKeyId: apiKeyDoc._id,
          apiKeyName: apiKeyDoc.name,
          durationMs: Date.now() - startedAt,
          recordsCount: countHeader,
          message: res.statusCode < 400 ? 'OK' : `HTTP ${res.statusCode}`,
        }).catch(() => {});
      });
    });

    return next();
  } catch (err) {
    console.error('[External API Auth Error]:', err.message);
    return res.status(500).json({
      success: false,
      error: 'INTERNAL_AUTH_ERROR',
      message: 'Failed to validate external API credentials.',
    });
  }
};

module.exports = {
  hashApiKey,
  authenticateExternalApi,
};
