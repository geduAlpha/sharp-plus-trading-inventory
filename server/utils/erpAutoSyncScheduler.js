const crypto = require('crypto');
const RawMaterial = require('../models/RawMaterial');
const StockTransaction = require('../models/StockTransaction');
const Setting = require('../models/Setting');
const {
  WebhookEndpoint,
  RemoteErpConnection,
  IntegrationLog,
} = require('../models/ErpIntegration');

const isValidHttpHeaderName = (name) =>
  typeof name === 'string' && /^[!#$%&'*+\-.^_`|~0-9A-Za-z]+$/.test(name.trim());

const buildRemoteHeaders = (conn, extra = {}) => {
  const headers = {
    Accept: 'application/json',
    'Content-Type': 'application/json',
    'User-Agent': 'SharpPlus-ERP-DirectSync/1.0',
    ...extra,
  };
  if (conn.tinNumber) {
    headers['X-TIN-Number'] = String(conn.tinNumber);
  }
  const safeHeaderName = isValidHttpHeaderName(conn.authHeaderName) ? conn.authHeaderName.trim() : 'X-API-Key';
  if (conn.authType === 'api_key' && conn.authCredentials) {
    headers[safeHeaderName] = conn.authCredentials;
  } else if (conn.authType === 'bearer' && conn.authCredentials) {
    headers.Authorization = conn.authCredentials.startsWith('Bearer ')
      ? conn.authCredentials
      : `Bearer ${conn.authCredentials}`;
  } else if (conn.authType === 'basic' && conn.authCredentials) {
    const encoded = conn.authCredentials.includes(':')
      ? Buffer.from(conn.authCredentials).toString('base64')
      : conn.authCredentials;
    headers.Authorization = `Basic ${encoded}`;
  } else if (conn.authType === 'custom_header' && conn.authCredentials) {
    headers[safeHeaderName] = conn.authCredentials;
  }
  return headers;
};

const joinUrl = (base, relPath) => {
  const cleanBase = String(base || '').replace(/\/+$/, '');
  const cleanPath = String(relPath || '').startsWith('/') ? relPath : `/${relPath || ''}`;
  return `${cleanBase}${cleanPath}`;
};

const fetchWithTimeout = async (url, options = {}, timeoutMs = 8000) => {
  const controller = new AbortController();
  const timer = setTimeout(() => controller.abort(), timeoutMs);
  try {
    const resp = await fetch(url, { ...options, signal: controller.signal });
    const text = await resp.text().catch(() => '');
    let data = null;
    try {
      data = JSON.parse(text);
    } catch {
      data = { raw: text.slice(0, 400) };
    }
    return { ok: resp.ok, status: resp.status, data };
  } finally {
    clearTimeout(timer);
  }
};

/**
 * Perform an immediate direct handshake (with smart multi-path fallback on 404)
 * and optional initial stock/transaction push
 */
const performDirectHandshakeAndSync = async (conn, { pushSnapshot = false } = {}) => {
  if (!conn?.baseUrl) {
    return { attempted: false, connected: false, message: 'No remote base URL configured.' };
  }

  const startedAt = Date.now();
  const headers = buildRemoteHeaders(conn);
  const configuredHealth = conn.endpoints?.healthPath ? String(conn.endpoints.healthPath).trim() : '/ping';

  // Smart fallback order: try configured path first, then standard ERP API & root endpoints on 404/405
  const candidatePaths = Array.from(
    new Set([
      configuredHealth,
      '/api/external/v1/ping',
      '/api/health',
      '/health',
      '/api/v1/ping',
      '/ping',
      '/api',
      '/',
    ].filter(Boolean))
  );

  let connected = false;
  let statusCode = 0;
  let message = '';
  let resolvedHealthPath = configuredHealth;
  let resolvedPingUrl = joinUrl(conn.baseUrl, configuredHealth);
  let initialSyncPushed = false;
  let pushedCount = 0;

  try {
    let pingRes = null;
    for (const candidate of candidatePaths) {
      const candidateUrl = joinUrl(conn.baseUrl, candidate);
      try {
        const res = await fetchWithTimeout(candidateUrl, { method: 'GET', headers }, 8000);
        pingRes = res;
        statusCode = res.status;
        resolvedPingUrl = candidateUrl;
        resolvedHealthPath = candidate;

        if (res.ok) {
          connected = true;
          break;
        }
        // If not 404/405 (e.g. 401/403/500), stop probing further paths
        if (res.status !== 404 && res.status !== 405) {
          break;
        }
      } catch (innerErr) {
        // Network failure (DNS/ECONNREFUSED/Timeout) — no need to try 7 paths against an unreachable host
        statusCode = 0;
        message = innerErr.name === 'AbortError' ? 'Handshake timed out (8s)' : innerErr.message;
        pingRes = null;
        break;
      }
    }

    if (pingRes) {
      if (connected) {
        message = `Direct API handshake succeeded on ${resolvedHealthPath} (HTTP ${statusCode})`;
      } else if (statusCode === 401 || statusCode === 403) {
        message = `Remote ERP reachable on ${resolvedHealthPath}, but rejected credentials (HTTP ${statusCode})`;
      } else {
        message = `Remote ERP responded HTTP ${statusCode} on ${resolvedHealthPath}`;
      }
    } else if (!message) {
      message = 'Remote ERP did not respond.';
    }

    if (connected && pushSnapshot) {
      const pushPath = conn.endpoints?.pushPath || '/sync/receive';
      const pushUrl = joinUrl(conn.baseUrl, pushPath);
      const [materials, transactions] = await Promise.all([
        RawMaterial.find({ deletedAt: null, isActive: true })
          .select('code name category unit currentStock reorderLevel unitCost storeLocation updatedAt')
          .lean(),
        StockTransaction.find({ deletedAt: null })
          .sort({ date: -1 })
          .limit(200)
          .lean(),
      ]);

      const pushRes = await fetchWithTimeout(
        pushUrl,
        {
          method: 'POST',
          headers,
          body: JSON.stringify({
            event: 'initial.sync',
            source: 'Sharp Plus Trading & Inventory ERP',
            syncedAt: new Date().toISOString(),
            stockBalances: materials,
            transactions,
          }),
        },
        10000
      );

      // Verify remote actually accepted JSON sync (avoid counting HTML login redirects as a JSON push)
      const isJsonResponse = pushRes.data && !pushRes.data.raw;
      if (pushRes.ok && isJsonResponse) {
        initialSyncPushed = true;
        pushedCount = materials.length + transactions.length;
        message = `Handshake OK & pushed ${materials.length} items + ${transactions.length} transactions`;
      }
    }
  } catch (err) {
    connected = false;
    statusCode = 0;
    message = err.name === 'AbortError' ? 'Handshake timed out (8s)' : err.message;
  }

  const durationMs = Date.now() - startedAt;

  if (conn._id) {
    const updateSet = {
      lastSyncAt: new Date(),
      lastSyncStatus: connected ? 'success' : 'failed',
      lastSyncMessage: message,
    };
    if (connected && resolvedHealthPath !== configuredHealth) {
      updateSet['endpoints.healthPath'] = resolvedHealthPath;
    }
    await RemoteErpConnection.updateOne(
      { _id: conn._id },
      { $set: updateSet }
    ).catch(() => {});
  }

  await IntegrationLog.create({
    direction: 'remote_sync',
    eventOrEndpoint: `DIRECT HANDSHAKE -> ${resolvedPingUrl}`,
    method: 'GET',
    statusCode,
    success: connected,
    connectionName: conn.name || 'Remote ERP',
    durationMs,
    recordsCount: pushedCount,
    message,
  }).catch(() => {});

  return {
    attempted: true,
    connected,
    statusCode,
    durationMs,
    url: resolvedPingUrl,
    resolvedHealthPath,
    initialSyncPushed,
    pushedCount,
    message,
  };
};

/**
 * Sync Setting.externalApiConfig into RemoteErpConnection & WebhookEndpoint and establish direct handshake
 */
const syncRemoteFromSettingsConfig = async (apiCfg, actor = null) => {
  if (!apiCfg || apiCfg.enabled === false) {
    return { attempted: false, connected: false, message: 'Third-Party API Gateway disabled.' };
  }

  const baseUrl = String(apiCfg.thirdPartyBaseUrl || '').trim().replace(/\/+$/, '');
  const webhookUrl = String(apiCfg.webhookCallbackUrl || '').trim();
  let conn = null;

  // 1. Upsert WebhookEndpoint if webhookCallbackUrl is supplied
  if (webhookUrl) {
    try {
      const parsed = new URL(webhookUrl);
      if (['http:', 'https:'].includes(parsed.protocol)) {
        const existingWh = await WebhookEndpoint.findOne({ url: webhookUrl });
        if (!existingWh) {
          await WebhookEndpoint.create({
            name: `${apiCfg.thirdPartyName?.trim() || 'Third-Party System'} Webhook`,
            url: webhookUrl,
            secret: apiCfg.webhookSigningSecret?.trim() || `whsec_${crypto.randomBytes(20).toString('hex')}`,
            isActive: true,
            createdBy: actor?._id || null,
          });
        } else {
          existingWh.isActive = true;
          if (apiCfg.webhookSigningSecret?.trim()) existingWh.secret = apiCfg.webhookSigningSecret.trim();
          await existingWh.save();
        }
      }
    } catch {}
  }

  // 2. Upsert RemoteErpConnection if thirdPartyBaseUrl is supplied
  if (baseUrl) {
    try {
      const parsed = new URL(baseUrl);
      if (['http:', 'https:'].includes(parsed.protocol)) {
        const credentials = apiCfg.thirdPartyApiKey || apiCfg.thirdPartySecretKey || '';
        const safeAuthHeader = isValidHttpHeaderName(apiCfg.thirdPartyAuthHeader)
          ? apiCfg.thirdPartyAuthHeader.trim()
          : 'X-API-Key';
        const customHealthPath = apiCfg.thirdPartyHealthPath ? String(apiCfg.thirdPartyHealthPath).trim() : '/ping';
        const customPushPath = apiCfg.thirdPartyPushPath ? String(apiCfg.thirdPartyPushPath).trim() : '/sync/receive';
        conn = await RemoteErpConnection.findOne({ baseUrl });
        if (!conn) {
          conn = await RemoteErpConnection.create({
            name: apiCfg.thirdPartyName?.trim() || 'Third-Party Remote ERP',
            erpType: apiCfg.thirdPartyPlatform || 'generic_rest',
            baseUrl,
            authType: apiCfg.thirdPartyAuthType || 'api_key',
            authHeaderName: safeAuthHeader,
            authCredentials: credentials,
            endpoints: {
              healthPath: customHealthPath,
              stockBalancePath: '/stock-balance',
              transactionsPath: '/transactions',
              salesAuditPath: '/sales-audit',
              pushPath: customPushPath,
            },
            isActive: true,
            createdBy: actor?._id || null,
          });
        } else {
          if (apiCfg.thirdPartyName?.trim()) conn.name = apiCfg.thirdPartyName.trim();
          if (apiCfg.thirdPartyPlatform) conn.erpType = apiCfg.thirdPartyPlatform;
          conn.authType = apiCfg.thirdPartyAuthType || conn.authType;
          conn.authHeaderName = safeAuthHeader;
          if (credentials) conn.authCredentials = credentials;
          if (apiCfg.thirdPartyHealthPath) {
            conn.endpoints = { ...(conn.endpoints || {}), healthPath: customHealthPath };
          }
          if (apiCfg.thirdPartyPushPath) {
            conn.endpoints = { ...(conn.endpoints || {}), pushPath: customPushPath };
          }
          conn.isActive = true;
          await conn.save();
        }
      }
    } catch {}
  }

  if (conn) {
    return performDirectHandshakeAndSync(conn, {
      pushSnapshot: Boolean(apiCfg.autoSyncEnabled),
    });
  }

  return { attempted: false, connected: false, message: 'No remote ERP Base URL configured.' };
};

/**
 * Real-time direct push to active RemoteErpConnections whenever core inventory/sales events fire
 */
const pushEventToRemoteConnections = (eventName, data) => {
  setImmediate(async () => {
    try {
      const setting = await Setting.findOne().select('externalApiConfig').lean();
      if (setting?.externalApiConfig?.enabled === false) return;

      const connections = await RemoteErpConnection.find({ isActive: true }).lean();
      if (!connections || connections.length === 0) return;

      const envelope = {
        event: eventName,
        timestamp: new Date().toISOString(),
        source: 'Sharp Plus Trading & Inventory ERP',
        data,
      };
      const bodyStr = JSON.stringify(envelope);

      await Promise.allSettled(
        connections.map(async (conn) => {
          const pushPath = conn.endpoints?.pushPath || '/sync/receive';
          if (!conn.baseUrl || !pushPath) return;
          const targetUrl = joinUrl(conn.baseUrl, pushPath);
          const startedAt = Date.now();
          let statusCode = 0;
          let ok = false;
          let msg = '';
          try {
            const resp = await fetchWithTimeout(
              targetUrl,
              { method: 'POST', headers: buildRemoteHeaders(conn, { 'X-SharpPlus-Event': eventName }), body: bodyStr },
              6000
            );
            statusCode = resp.status;
            ok = resp.ok;
            msg = ok ? `Direct event "${eventName}" synced` : `HTTP ${resp.status}`;
          } catch (err) {
            msg = err.name === 'AbortError' ? 'Timed out' : err.message;
          }

          await RemoteErpConnection.updateOne(
            { _id: conn._id },
            {
              $set: {
                lastSyncAt: new Date(),
                lastSyncStatus: ok ? 'success' : 'failed',
                lastSyncMessage: msg,
              },
            }
          ).catch(() => {});

          await IntegrationLog.create({
            direction: 'remote_sync',
            eventOrEndpoint: `EVENT ${eventName} -> ${targetUrl}`,
            method: 'POST',
            statusCode,
            success: ok,
            connectionName: conn.name,
            durationMs: Date.now() - startedAt,
            recordsCount: 1,
            message: msg,
          }).catch(() => {});
        })
      );
    } catch (err) {
      console.warn('[ERP Direct Sync] Event push error:', err.message);
    }
  });
};

let schedulerHandle = null;
let lastScheduledSyncAt = 0;

/**
 * Start background periodic sync scheduler honoring Setting.externalApiConfig.autoSyncEnabled
 */
const startErpAutoSyncScheduler = () => {
  if (schedulerHandle) return schedulerHandle;
  const TICK_MS = 60 * 1000;

  schedulerHandle = setInterval(async () => {
    try {
      const setting = await Setting.findOne().select('externalApiConfig').lean();
      const cfg = setting?.externalApiConfig;
      if (!cfg || cfg.enabled === false || !cfg.autoSyncEnabled) return;

      const intervalMs = Math.max(1, Number(cfg.syncIntervalMinutes || 15)) * 60 * 1000;
      if (Date.now() - lastScheduledSyncAt < intervalMs) return;

      const connections = await RemoteErpConnection.find({ isActive: true }).lean();
      if (!connections.length) return;

      lastScheduledSyncAt = Date.now();
      for (const conn of connections) {
        await performDirectHandshakeAndSync(conn, { pushSnapshot: true });
      }
    } catch (err) {
      console.warn('[ERP AutoSync Scheduler] Tick warning:', err.message);
    }
  }, TICK_MS);

  if (typeof schedulerHandle.unref === 'function') {
    schedulerHandle.unref();
  }
  return schedulerHandle;
};

module.exports = {
  buildRemoteHeaders,
  joinUrl,
  performDirectHandshakeAndSync,
  syncRemoteFromSettingsConfig,
  pushEventToRemoteConnections,
  startErpAutoSyncScheduler,
};
