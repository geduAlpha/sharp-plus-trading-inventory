const crypto = require('crypto');
const RawMaterial = require('../models/RawMaterial');
const StockTransaction = require('../models/StockTransaction');
const Setting = require('../models/Setting');
const { applyStockMovement, normalizeStore } = require('./stockBalanceHelper');
const {
  WebhookEndpoint,
  RemoteErpConnection,
  IntegrationLog,
} = require('../models/ErpIntegration');

const isValidHttpHeaderName = (name) =>
  typeof name === 'string' && /^[!#$%&'*+\-.^_`|~0-9A-Za-z]+$/.test(name.trim());

/**
 * Normalize raw third-party base URLs or IP:Port inputs (e.g. "196.191.244.129:7864" -> "http://196.191.244.129:7864")
 */
const normalizeRemoteBaseUrl = (rawUrl) => {
  let str = String(rawUrl || '').trim();
  if (!str) return '';
  if (!/^https?:\/\//i.test(str)) {
    str = `http://${str.replace(/^\/+/, '')}`;
  }
  str = str.replace(/\/+$/, '');
  try {
    const parsed = new URL(str);
    if (!['http:', 'https:'].includes(parsed.protocol) || !parsed.hostname) return '';
    return str;
  } catch {
    return '';
  }
};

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

  const rawBaseUrl = String(apiCfg.thirdPartyBaseUrl || '').trim();
  const baseUrl = normalizeRemoteBaseUrl(rawBaseUrl);
  const webhookUrl = normalizeRemoteBaseUrl(apiCfg.webhookCallbackUrl);
  let conn = null;

  // 1. Upsert WebhookEndpoint if webhookCallbackUrl is supplied
  if (webhookUrl) {
    try {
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
    } catch {}
  }

  // 2. Upsert RemoteErpConnection if thirdPartyBaseUrl is supplied (supports raw IP:Port like 196.191.244.129:7864)
  if (baseUrl) {
    try {
      const credentials = apiCfg.thirdPartyApiKey || apiCfg.thirdPartySecretKey || '';
      const safeAuthHeader = isValidHttpHeaderName(apiCfg.thirdPartyAuthHeader)
        ? apiCfg.thirdPartyAuthHeader.trim()
        : 'X-API-Key';
      const customHealthPath = apiCfg.thirdPartyHealthPath ? String(apiCfg.thirdPartyHealthPath).trim() : '/ping';
      const customStockPath = apiCfg.thirdPartyStockPath ? String(apiCfg.thirdPartyStockPath).trim() : '/stock-balance';
      const customTxnsPath = apiCfg.thirdPartyTransactionsPath ? String(apiCfg.thirdPartyTransactionsPath).trim() : '/transactions';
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
            stockBalancePath: customStockPath,
            transactionsPath: customTxnsPath,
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
        conn.endpoints = {
          ...(conn.endpoints || {}),
          ...(apiCfg.thirdPartyHealthPath ? { healthPath: customHealthPath } : {}),
          ...(apiCfg.thirdPartyStockPath ? { stockBalancePath: customStockPath } : {}),
          ...(apiCfg.thirdPartyTransactionsPath ? { transactionsPath: customTxnsPath } : {}),
          ...(apiCfg.thirdPartyPushPath ? { pushPath: customPushPath } : {}),
        };
        conn.isActive = true;
        await conn.save();
      }
    } catch {}
  }

  if (conn) {
    return performDirectHandshakeAndSync(conn, {
      pushSnapshot: Boolean(apiCfg.autoSyncEnabled),
    });
  }

  return {
    attempted: Boolean(rawBaseUrl),
    connected: false,
    message: rawBaseUrl
      ? 'Invalid Third-Party API URL format. Expected IP:Port (e.g. 196.191.244.129:7864) or http(s)://host.'
      : 'No remote ERP Base URL configured.',
  };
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
        await pullAndSyncFromRemoteErp(conn, {
          applyTransactions: true,
          syncStockBalances: true,
          createMissingItems: true,
        }).catch(() => {});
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

const escapeRx = (s) => String(s || '').replace(/[.*+?^${}()|[\]\\]/g, '\\$&');

const extractArrayPayload = (data, candidateKeys = []) => {
  if (!data || data.raw) return null;
  if (Array.isArray(data)) return data;
  if (typeof data !== 'object') return null;
  for (const key of candidateKeys) {
    if (Array.isArray(data[key])) return data[key];
  }
  for (const wrapper of ['data', 'result', 'payload', 'body']) {
    const inner = data[wrapper];
    if (Array.isArray(inner)) return inner;
    if (inner && typeof inner === 'object') {
      for (const key of candidateKeys) {
        if (Array.isArray(inner[key])) return inner[key];
      }
    }
  }
  return null;
};

const probeRemoteEndpoint = async (baseUrl, candidatePaths, querySuffix, headers, candidateKeys) => {
  let lastStatus = 0;
  let lastPath = candidatePaths[0] || '';
  let lastUrl = joinUrl(baseUrl, lastPath);
  let networkError = '';

  for (const rel of candidatePaths) {
    if (!rel) continue;
    const cleanRel = rel.startsWith('/') ? rel : `/${rel}`;
    const url = `${joinUrl(baseUrl, cleanRel)}${querySuffix}`;
    lastPath = cleanRel;
    lastUrl = url;
    try {
      const res = await fetchWithTimeout(url, { method: 'GET', headers }, 10000);
      lastStatus = res.status;
      if (res.ok) {
        const arr = extractArrayPayload(res.data, candidateKeys);
        if (arr !== null) {
          return {
            ok: true,
            statusCode: res.status,
            path: cleanRel,
            url,
            items: arr,
            rawData: res.data,
          };
        }
      } else if (res.status !== 404 && res.status !== 405) {
        return {
          ok: false,
          statusCode: res.status,
          path: cleanRel,
          url,
          items: [],
          rawData: res.data,
        };
      }
    } catch (err) {
      networkError = err.name === 'AbortError' ? 'Connection timed out (10s)' : err.message;
      return {
        ok: false,
        statusCode: 0,
        path: cleanRel,
        url,
        items: [],
        networkError,
      };
    }
  }

  return {
    ok: false,
    statusCode: lastStatus,
    path: lastPath,
    url: lastUrl,
    items: [],
    networkError,
  };
};

const extractItemCode = (obj) =>
  String(
    obj?.articleCode ??
      obj?.materialCode ??
      obj?.itemCode ??
      obj?.ItemCode ??
      obj?.item_code ??
      obj?.code ??
      obj?.Code ??
      obj?.sku ??
      obj?.SKU ??
      ''
  ).trim();

const extractItemName = (obj) =>
  String(
    obj?.articleName ??
      obj?.materialName ??
      obj?.itemName ??
      obj?.ItemName ??
      obj?.item_name ??
      obj?.name ??
      obj?.Name ??
      obj?.description ??
      ''
  ).trim();

const mapRemoteVoucherType = (rawType, directionHint) => {
  const s = String(rawType || '').trim().toLowerCase();
  if (s === 'cash_grv' || s === 'cgrv' || s === 'grv' || s === 'purchase') return 'cash_grv';
  if (s === 'credit_grv' || s === 'crgrv') return 'credit_grv';
  if (s === 'pos_adjustment' || s === 'psav' || s === 'adjustment_in') return 'pos_adjustment';
  if (s === 'neg_adjustment' || s === 'nsav' || s === 'adjustment_out') return 'neg_adjustment';
  if (s === 'credit_sale' || s === 'credit_sales' || s === 'crsv') return 'credit_sale';
  if (s === 'cash_sale' || s === 'cash_sales' || s === 'csv' || s === 'sale' || s === 'pos') return 'cash_sale';
  if (s === 'sales_import' || s === 'import') return 'sales_import';
  if (s === 'zeroing') return 'zeroing';
  if (s === 'disposal' || s === 'waste') return 'disposal';
  return String(directionHint || '').toLowerCase() === 'in' ? 'pos_adjustment' : 'cash_sale';
};

const extractRemoteLineItems = (txn) => {
  const candidates =
    txn?.items ||
    txn?.lines ||
    txn?.details ||
    txn?.lineItems ||
    txn?.TransactionDetails ||
    txn?.products;
  if (Array.isArray(candidates) && candidates.length > 0) return candidates;
  const code = extractItemCode(txn);
  const name = extractItemName(txn);
  if (code || name) {
    return [
      {
        itemCode: code,
        itemName: name,
        uom: txn?.uom || txn?.unit || 'pcs',
        quantity: txn?.quantity ?? txn?.qty ?? 1,
        unitCost: txn?.unitCost ?? txn?.cost ?? txn?.unitPrice ?? 0,
        sellingPrice: txn?.sellingPrice ?? txn?.unitPrice ?? txn?.price ?? 0,
        totalCost: txn?.totalCost ?? txn?.totalAmount ?? 0,
        totalRevenue: txn?.totalRevenue ?? txn?.totalAmount ?? 0,
        taxAmount: txn?.taxAmount ?? txn?.vatAmount ?? 0,
      },
    ];
  }
  return [];
};

const computeLocalWholeStockValue = async () => {
  const docs = await RawMaterial.find({ deletedAt: null, isActive: true })
    .select('currentStock unitCost')
    .lean();
  let totalValue = 0;
  for (const d of docs) {
    totalValue += Math.max(0, Number(d.currentStock || 0)) * Math.max(0, Number(d.unitCost || 0));
  }
  return { count: docs.length, value: Number(totalValue.toFixed(2)) };
};

/**
 * Pull/fetch remote stock balances & transactions from a third-party API (e.g. 196.191.244.129:7864),
 * match items by exact itemCode, optionally create missing items & import deduplicated transactions,
 * and calculate local vs remote Whole Stock Value.
 */
const pullAndSyncFromRemoteErp = async (connDoc, options = {}) => {
  const {
    from,
    to,
    applyTransactions = true,
    syncStockBalances = true,
    createMissingItems = true,
    actor = null,
    limit = 1000,
  } = options;

  const baseUrl = normalizeRemoteBaseUrl(connDoc?.baseUrl);
  if (!baseUrl) {
    return {
      success: false,
      connected: false,
      message: 'Valid Third-Party API Base URL or IP:Port (e.g. 196.191.244.129:7864) is required.',
    };
  }

  const startedAt = Date.now();
  const headers = buildRemoteHeaders(connDoc);
  const qs = new URLSearchParams();
  if (from) qs.set('from', from);
  if (to) qs.set('to', to);
  qs.set('limit', String(limit));
  const querySuffix = `?${qs.toString()}`;

  const stockPaths = Array.from(
    new Set(
      [
        connDoc.endpoints?.stockBalancePath,
        '/api/external/v1/stock-balance',
        '/api/stock-balance',
        '/stock-balance',
        '/api/materials',
        '/api/items',
        '/api/inventory',
        '/api/v1/stock-balance',
        '/api/v1/items',
        '/items',
        '/stock',
      ].filter(Boolean)
    )
  );

  const txnPaths = Array.from(
    new Set(
      [
        connDoc.endpoints?.transactionsPath,
        '/api/external/v1/transactions',
        '/api/transactions',
        '/transactions',
        connDoc.endpoints?.salesAuditPath,
        '/api/external/v1/sales-audit',
        '/api/sales-audit',
        '/sales-audit',
        '/api/v1/transactions',
        '/api/vouchers',
        '/vouchers',
        '/api/sales',
        '/sales',
      ].filter(Boolean)
    )
  );

  const [stockRes, txnRes] = await Promise.all([
    probeRemoteEndpoint(baseUrl, stockPaths, querySuffix, headers, [
      'items',
      'stockBalances',
      'materials',
      'products',
      'rows',
      'records',
      'stock',
    ]),
    probeRemoteEndpoint(baseUrl, txnPaths, querySuffix, headers, [
      'transactions',
      'vouchers',
      'sales',
      'items',
      'rows',
      'records',
    ]),
  ]);

  const connected = Boolean(stockRes.ok || txnRes.ok);
  if (!connected) {
    const errMsg =
      txnRes.networkError ||
      stockRes.networkError ||
      `Remote host ${baseUrl} did not return JSON data (Stock HTTP ${stockRes.statusCode}, Transactions HTTP ${txnRes.statusCode})`;

    await IntegrationLog.create({
      direction: 'remote_sync',
      eventOrEndpoint: `FETCH & SYNC -> ${baseUrl}`,
      method: 'GET',
      statusCode: txnRes.statusCode || stockRes.statusCode || 0,
      success: false,
      connectionName: connDoc.name || baseUrl,
      durationMs: Date.now() - startedAt,
      recordsCount: 0,
      message: errMsg,
    }).catch(() => {});

    if (connDoc._id) {
      await RemoteErpConnection.updateOne(
        { _id: connDoc._id },
        { $set: { lastSyncAt: new Date(), lastSyncStatus: 'failed', lastSyncMessage: errMsg } }
      ).catch(() => {});
    }

    return {
      success: false,
      connected: false,
      baseUrl,
      statusCode: txnRes.statusCode || stockRes.statusCode || 0,
      durationMs: Date.now() - startedAt,
      message: errMsg,
    };
  }

  const beforeVal = await computeLocalWholeStockValue();

  // Load local items indexed by lowercase trimmed code, barcode, and name
  const localMaterials = await RawMaterial.find({ deletedAt: null });
  const byCode = new Map();
  const byBarcode = new Map();
  const byName = new Map();
  for (const m of localMaterials) {
    if (m.code) byCode.set(String(m.code).trim().toLowerCase(), m);
    if (m.barcode) byBarcode.set(String(m.barcode).trim().toLowerCase(), m);
    if (m.name) byName.set(String(m.name).trim().toLowerCase(), m);
  }

  let createdItemsCount = 0;
  const resolveOrCreateMaterial = async ({ itemCode, itemName, unit, category, unitCost, currentStock, storeLocation }) => {
    const codeKey = String(itemCode || '').trim().toLowerCase();
    const nameKey = String(itemName || '').trim().toLowerCase();
    let mat =
      (codeKey && (byCode.get(codeKey) || byBarcode.get(codeKey))) ||
      (nameKey && byName.get(nameKey)) ||
      null;

    if (!mat && createMissingItems && (itemCode || itemName)) {
      const initQty = Math.max(0, Number(currentStock || 0));
      mat = await RawMaterial.create({
        code: String(itemCode || '').trim(),
        name: String(itemName || itemCode || 'Synced Item').trim(),
        category: String(category || 'General').trim() || 'General',
        itemType: 'Raw Material',
        unit: String(unit || 'pcs').trim() || 'pcs',
        unitCost: Math.max(0, Number(unitCost || 0)),
        currentStock: initQty,
        openingBalance: initQty,
        reorderLevel: 10,
        storeLocation: normalizeStore(storeLocation, 'Main Store'),
        storeBalances: [{ store: normalizeStore(storeLocation, 'Main Store'), balance: initQty }],
        isActive: true,
      });
      if (mat.code) byCode.set(String(mat.code).trim().toLowerCase(), mat);
      if (mat.name) byName.set(String(mat.name).trim().toLowerCase(), mat);
      createdItemsCount++;
    }
    return mat;
  };

  // 1. Reconcile / Sync Stock Items by same Item Code
  const matchedItems = [];
  let matchedItemCodesCount = 0;
  let updatedStockItemsCount = 0;
  let remoteCalculatedStockValue = 0;
  const unmatchedItemCodes = new Set();

  for (const rm of stockRes.items) {
    const itemCode = extractItemCode(rm);
    const itemName = extractItemName(rm);
    const unit = rm.unit || rm.uom || 'pcs';
    const remoteQty = Number(rm.closingBalance ?? rm.currentStock ?? rm.qty ?? rm.quantity ?? rm.balance ?? 0);
    const remoteCost = Number(rm.unitCost ?? rm.cost ?? rm.unitPrice ?? 0);
    const remoteValExplicit = rm.stockValuation !== undefined ? Number(rm.stockValuation) : null;

    let mat = await resolveOrCreateMaterial({
      itemCode,
      itemName,
      unit,
      category: rm.category,
      unitCost: remoteCost,
      currentStock: remoteQty,
      storeLocation: rm.storeLocation,
    });

    const effectiveCost = remoteCost > 0 ? remoteCost : Number(mat?.unitCost || 0);
    const remoteLineValue =
      remoteValExplicit !== null && !Number.isNaN(remoteValExplicit)
        ? remoteValExplicit
        : Number((Math.max(0, remoteQty) * effectiveCost).toFixed(2));
    remoteCalculatedStockValue += remoteLineValue;

    if (mat) {
      matchedItemCodesCount++;
      const targetStore = normalizeStore(rm.storeLocation, mat.storeLocation || 'Main Store');

      if (syncStockBalances && Number.isFinite(remoteQty)) {
        let changed = false;
        if (Math.abs(Number(mat.currentStock || 0) - remoteQty) > 0.0001) {
          mat.currentStock = remoteQty;
          changed = true;
        }
        if (remoteCost > 0 && Math.abs(Number(mat.unitCost || 0) - remoteCost) > 0.0001) {
          mat.unitCost = remoteCost;
          changed = true;
        }
        if (Array.isArray(mat.storeBalances)) {
          const idx = mat.storeBalances.findIndex(
            (b) => String(b.store || '').trim().toLowerCase() === targetStore.toLowerCase()
          );
          if (idx >= 0) {
            if (Math.abs(Number(mat.storeBalances[idx].balance || 0) - remoteQty) > 0.0001) {
              mat.storeBalances[idx].balance = remoteQty;
              changed = true;
            }
          } else {
            mat.storeBalances.push({ store: targetStore, balance: remoteQty });
            changed = true;
          }
        }
        if (changed) {
          await mat.save();
          updatedStockItemsCount++;
        }
      }

      const localQty = Number(mat.currentStock || 0);
      const localCost = Number(mat.unitCost || 0);
      const localLineValue = Number((Math.max(0, localQty) * localCost).toFixed(2));

      matchedItems.push({
        itemCode: mat.code || itemCode,
        itemName: mat.name || itemName,
        unit: mat.unit || unit,
        localQty,
        remoteQty,
        unitCost: localCost,
        localStockValue: localLineValue,
        remoteStockValue: Number(remoteLineValue.toFixed(2)),
        diffQty: Number((localQty - remoteQty).toFixed(4)),
        diffValue: Number((localLineValue - remoteLineValue).toFixed(2)),
        status: Math.abs(localQty - remoteQty) <= 0.001 ? 'synced' : 'qty_mismatch',
      });
    } else if (itemCode) {
      unmatchedItemCodes.add(itemCode);
    }
  }

  // If stock summary from remote explicitly reports totalStockValuation, prefer it when item sum is 0
  const remoteSummaryVal = Number(stockRes.rawData?.summary?.totalStockValuation);
  const remoteWholeStockValue = Number(
    (
      remoteCalculatedStockValue > 0
        ? remoteCalculatedStockValue
        : Number.isFinite(remoteSummaryVal)
          ? remoteSummaryVal
          : 0
    ).toFixed(2)
  );

  // 2. Fetch & Import Transactions matched by same Item Code (Idempotent)
  let importedCount = 0;
  let alreadySyncedCount = 0;
  let matchedLineItemsCount = 0;
  const recentSynced = [];
  const connIdTag = String(connDoc._id || baseUrl);
  const shouldApplyTxnStock = Boolean(applyTransactions && !(syncStockBalances && stockRes.items.length > 0));

  for (let i = 0; i < txnRes.items.length; i++) {
    const rTxn = txnRes.items[i];
    const remoteId = String(rTxn.id || rTxn._id || rTxn.voucherNo || rTxn.VoucherNo || rTxn.reference || `ROW-${i + 1}`).trim();
    const remoteVno = String(rTxn.voucherNo || rTxn.VoucherNo || rTxn.invoiceNo || remoteId).trim();
    const syncTag = `[EXT:${connIdTag}:${remoteId}]`;
    const vt = mapRemoteVoucherType(rTxn.voucherType || rTxn.type || rTxn.docType, rTxn.direction);
    const direction = ['cash_grv', 'credit_grv', 'pos_adjustment', 'psav', 'fresh_bazaar', 'zeroing', 'inventory_count', 'inventory_closing'].includes(vt)
      ? 'in'
      : 'out';

    const existing = await StockTransaction.findOne({
      deletedAt: null,
      $or: [
        { notes: { $regex: escapeRx(syncTag) } },
        { voucherNo: remoteVno, reference: { $regex: /^EXT-SYNC:/i } },
      ],
    })
      .select('_id voucherNo')
      .lean();

    const rawLines = extractRemoteLineItems(rTxn);
    const mappedLines = [];
    const txnItemCodes = [];
    let txnSubTotal = 0;
    let txnTaxTotal = 0;
    let txnTotalRevenue = 0;

    for (const line of rawLines) {
      const lineCode = extractItemCode(line);
      const lineName = extractItemName(line);
      const qty = Math.max(0, Number(line.quantity ?? line.qty ?? 0));
      if (qty <= 0) continue;

      const mat = await resolveOrCreateMaterial({
        itemCode: lineCode,
        itemName: lineName,
        unit: line.uom || line.unit,
        category: line.category,
        unitCost: line.unitCost ?? line.cost ?? 0,
        currentStock: 0,
        storeLocation: line.storeLocation || rTxn.storeLocation,
      });

      if (!mat) {
        if (lineCode) unmatchedItemCodes.add(lineCode);
        continue;
      }

      matchedLineItemsCount++;
      const sharedCode = mat.code || lineCode;
      if (sharedCode) txnItemCodes.push(sharedCode);

      const uCost = Number(line.unitCost ?? mat.unitCost ?? 0);
      const sPrice = Number(line.sellingPrice ?? line.unitPrice ?? 0);
      const lineCost = Number(line.totalCost ?? qty * uCost);
      const lineRev = Number(line.totalRevenue ?? qty * sPrice);
      const lineTax = Number(line.taxAmount ?? 0);

      txnSubTotal += direction === 'out' && lineRev > 0 ? lineRev : lineCost;
      txnTaxTotal += lineTax;
      txnTotalRevenue += lineRev;

      mappedLines.push({
        material: mat._id,
        articleCode: sharedCode,
        articleName: mat.name || lineName,
        materialCode: sharedCode,
        materialName: mat.name || lineName,
        quantity: qty,
        uom: line.uom || mat.unit || 'pcs',
        unitCost: uCost,
        sellingPrice: sPrice,
        taxAmount: lineTax,
        subTotal: Number((direction === 'out' && lineRev > 0 ? lineRev : lineCost).toFixed(2)),
        totalCost: Number(lineCost.toFixed(2)),
        totalRevenue: Number(lineRev.toFixed(2)),
        storeLocation: normalizeStore(line.storeLocation || rTxn.storeLocation, 'Main Store'),
      });
    }

    const totalAmt = Number(rTxn.totalAmount ?? rTxn.totalRevenue ?? (txnSubTotal + txnTaxTotal)) || 0;

    if (existing) {
      alreadySyncedCount++;
      if (recentSynced.length < 50) {
        recentSynced.push({
          voucherNo: existing.voucherNo || remoteVno,
          voucherType: vt,
          direction,
          date: rTxn.date || rTxn.createdAt || null,
          itemCodes: txnItemCodes,
          totalAmount: Number(totalAmt.toFixed(2)),
          syncStatus: 'already_synced',
        });
      }
      continue;
    }

    let finalStatus = 'preview';
    if (applyTransactions && mappedLines.length > 0) {
      const storeLoc = normalizeStore(rTxn.storeLocation, 'Main Store');
      const primaryLine = mappedLines[0];
      await StockTransaction.create({
        voucherType: vt,
        voucherNo: remoteVno,
        status: 'posted',
        stockApplied: shouldApplyTxnStock,
        material: primaryLine.material,
        type: direction,
        quantity: primaryLine.quantity,
        unitCost: primaryLine.unitCost,
        items: mappedLines,
        reference: `EXT-SYNC:${baseUrl}`,
        notes: `Synced from ${connDoc.name || baseUrl} ${syncTag}`,
        date: rTxn.date ? new Date(rTxn.date) : new Date(),
        subTotal: Number(txnSubTotal.toFixed(2)),
        totalAmount: Number(totalAmt.toFixed(2)),
        totalRevenue: Number(txnTotalRevenue.toFixed(2)),
        vatAmount: Number(txnTaxTotal.toFixed(2)),
        taxAmount: Number(txnTaxTotal.toFixed(2)),
        paymentType: rTxn.paymentType || (vt === 'credit_sale' || vt === 'credit_grv' ? 'credit' : 'cash'),
        storeLocation: storeLoc,
        customerName: rTxn.customerName || '',
        tin: rTxn.customerTin || rTxn.tin || '',
        performedBy: actor?._id || connDoc.createdBy || null,
        postedBy: actor?._id || connDoc.createdBy || null,
        postedAt: new Date(),
        deviceName: `Third-Party API (${baseUrl})`,
      });

      if (shouldApplyTxnStock) {
        await applyStockMovement(mappedLines, direction, null, { defaultStore: storeLoc });
      }
      importedCount++;
      finalStatus = 'imported';
    }

    if (recentSynced.length < 50) {
      recentSynced.push({
        voucherNo: remoteVno,
        voucherType: vt,
        direction,
        date: rTxn.date || rTxn.createdAt || null,
        itemCodes: txnItemCodes,
        totalAmount: Number(totalAmt.toFixed(2)),
        syncStatus: finalStatus,
      });
    }
  }

  const afterVal = await computeLocalWholeStockValue();
  const durationMs = Date.now() - startedAt;
  const summaryMessage = `Fetched ${txnRes.items.length} txns (${importedCount} imported, ${alreadySyncedCount} existing), ${matchedItemCodesCount} matched item codes · Whole Stock Value: ${afterVal.value.toLocaleString()}`;

  if (connDoc._id) {
    const nextEndpoints = { ...(connDoc.endpoints || {}) };
    if (stockRes.ok && stockRes.path) nextEndpoints.stockBalancePath = stockRes.path;
    if (txnRes.ok && txnRes.path) nextEndpoints.transactionsPath = txnRes.path;
    await RemoteErpConnection.updateOne(
      { _id: connDoc._id },
      {
        $set: {
          endpoints: nextEndpoints,
          lastSyncAt: new Date(),
          lastSyncStatus: 'success',
          lastSyncMessage: summaryMessage,
          lastSyncSummary: {
            wholeStockValueLocal: afterVal.value,
            wholeStockValueRemote: remoteWholeStockValue,
            fetchedTransactions: txnRes.items.length,
            importedTransactions: importedCount,
            matchedItemCodes: matchedItemCodesCount,
          },
        },
      }
    ).catch(() => {});
  }

  await IntegrationLog.create({
    direction: 'remote_sync',
    eventOrEndpoint: `PULL & SYNC <- ${txnRes.ok ? txnRes.url : stockRes.url}`,
    method: 'GET',
    statusCode: 200,
    success: true,
    connectionName: connDoc.name || baseUrl,
    durationMs,
    recordsCount: txnRes.items.length + stockRes.items.length,
    message: summaryMessage,
  }).catch(() => {});

  return {
    success: true,
    connected: true,
    baseUrl,
    connectionId: connDoc._id ? String(connDoc._id) : null,
    connectionName: connDoc.name || baseUrl,
    resolvedStockPath: stockRes.ok ? stockRes.path : null,
    resolvedTransactionsPath: txnRes.ok ? txnRes.path : null,
    durationMs,
    message: summaryMessage,
    wholeStockValue: {
      localBefore: beforeVal.value,
      localAfter: afterVal.value,
      remoteReported: remoteWholeStockValue,
      variance: Number((afterVal.value - remoteWholeStockValue).toFixed(2)),
      totalLocalItems: afterVal.count,
      totalRemoteItems: stockRes.items.length,
      matchedItemCodesCount,
      createdItemsCount,
      updatedStockItemsCount,
    },
    transactions: {
      fetchedCount: txnRes.items.length,
      importedCount,
      alreadySyncedCount,
      matchedLineItemsCount,
      unmatchedItemCodes: Array.from(unmatchedItemCodes).slice(0, 100),
      recentSynced,
    },
    matchedItems: matchedItems.slice(0, 100),
  };
};

module.exports = {
  normalizeRemoteBaseUrl,
  buildRemoteHeaders,
  joinUrl,
  performDirectHandshakeAndSync,
  syncRemoteFromSettingsConfig,
  pullAndSyncFromRemoteErp,
  pushEventToRemoteConnections,
  startErpAutoSyncScheduler,
};
