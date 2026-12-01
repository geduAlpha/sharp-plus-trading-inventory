const crypto = require('crypto');
const RawMaterial = require('../models/RawMaterial');
const StockTransaction = require('../models/StockTransaction');
const Setting = require('../models/Setting');
const {
  WebhookEndpoint,
  RemoteErpConnection,
  IntegrationLog,
} = require('../models/ErpIntegration');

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
  if (conn.authType === 'api_key' && conn.authCredentials) {
    headers[conn.authHeaderName || 'X-API-Key'] = conn.authCredentials;
  } else if (conn.authType === 'bearer' && conn.authCredentials) {
    headers.Authorization = conn.authCredentials.startsWith('Bearer ')
      ? conn.authCredentials
      : `Bearer ${conn.authCredentials}`;
  } else if (conn.authType === 'basic' && conn.authCredentials) {
    const encoded = conn.authCredentials.includes(':')
      ? Buffer.from(conn.authCredentials).toString('base64')
      : conn.authCredentials;
    headers.Authorization = `Basic ${encoded}`;
  } else if (conn.authType === 'custom_header' && conn.authHeaderName && conn.authCredentials) {
    headers[conn.authHeaderName] = conn.authCredentials;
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
 * Perform an immediate direct handshake (/ping) and optional initial stock/transaction push
 */
const performDirectHandshakeAndSync = async (conn, { pushSnapshot = false } = {}) => {
  if (!conn?.baseUrl) {
    return { attempted: false, connected: false, message: 'No remote base URL configured.' };
  }

  const startedAt = Date.now();
  const pingUrl = joinUrl(conn.baseUrl, conn.endpoints?.healthPath || '/ping');
  const headers = buildRemoteHeaders(conn);

  let connected = false;
  let statusCode = 0;
  let message = '';
  let initialSyncPushed = false;
  let pushedCount = 0;

  try {
    const pingRes = await fetchWithTimeout(pingUrl, { method: 'GET', headers }, 8000);
    statusCode = pingRes.status;
    connected = pingRes.ok;
    message = pingRes.ok
      ? `Direct API handshake succeeded (HTTP ${pingRes.status})`
      : `Remote ERP responded HTTP ${pingRes.status}`;

    if (connected && pushSnapshot) {
      const pushUrl = joinUrl(conn.baseUrl, conn.endpoints?.pushPath || '/sync/receive');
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

      if (pushRes.ok) {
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
    await RemoteErpConnection.updateOne(
      { _id: conn._id },
      {
        $set: {
          lastSyncAt: new Date(),
          lastSyncStatus: connected ? 'success' : 'failed',
          lastSyncMessage: message,
        },
      }
    ).catch(() => {});
  }

  await IntegrationLog.create({
    direction: 'remote_sync',
    eventOrEndpoint: `DIRECT HANDSHAKE -> ${pingUrl}`,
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
        conn = await RemoteErpConnection.findOne({ baseUrl });
        if (!conn) {
          conn = await RemoteErpConnection.create({
            name: apiCfg.thirdPartyName?.trim() || 'Third-Party Remote ERP',
            erpType: apiCfg.thirdPartyPlatform || 'generic_rest',
            baseUrl,
            authType: apiCfg.thirdPartyAuthType || 'api_key',
            authHeaderName: apiCfg.thirdPartyAuthHeader || 'X-API-Key',
            authCredentials: credentials,
            isActive: true,
            createdBy: actor?._id || null,
          });
        } else {
          if (apiCfg.thirdPartyName?.trim()) conn.name = apiCfg.thirdPartyName.trim();
          if (apiCfg.thirdPartyPlatform) conn.erpType = apiCfg.thirdPartyPlatform;
          conn.authType = apiCfg.thirdPartyAuthType || conn.authType;
          conn.authHeaderName = apiCfg.thirdPartyAuthHeader || conn.authHeaderName;
          if (credentials) conn.authCredentials = credentials;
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
