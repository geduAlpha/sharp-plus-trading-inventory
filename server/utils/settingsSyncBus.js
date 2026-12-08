// Company-scoped Server-Sent Events (SSE) broadcaster for live cross-host propagation
// (fed both by local controller writes AND MongoDB Atlas Change Streams across hosts)
const subscribersByCompany = new Map();
const pendingDataBroadcasts = new Map();

const normalizeCompanyKey = (companyId) => {
  if (!companyId) return 'default';
  return String(companyId);
};

const addSubscriber = (key, res) => {
  if (!subscribersByCompany.has(key)) {
    subscribersByCompany.set(key, new Set());
  }
  subscribersByCompany.get(key).add(res);
};

const removeSubscriber = (key, res) => {
  const set = subscribersByCompany.get(key);
  if (!set) return;
  set.delete(res);
  if (set.size === 0) {
    subscribersByCompany.delete(key);
  }
};

const writeSseEvent = (eventName, payloadStr, companyId = null) => {
  const keys = companyId
    ? new Set([normalizeCompanyKey(companyId), 'default'])
    : new Set(subscribersByCompany.keys());

  for (const key of keys) {
    const set = subscribersByCompany.get(key);
    if (!set || set.size === 0) continue;
    for (const clientRes of Array.from(set)) {
      try {
        clientRes.write(`event: ${eventName}\ndata: ${payloadStr}\n\n`);
      } catch {
        removeSubscriber(key, clientRes);
      }
    }
  }
};

/**
 * Attach an SSE HTTP response stream scoped to a company's live updates.
 */
function subscribeSettingsStream(companyId, res) {
  const key = normalizeCompanyKey(companyId);

  res.setHeader('Content-Type', 'text/event-stream');
  res.setHeader('Cache-Control', 'no-cache, no-transform');
  res.setHeader('Connection', 'keep-alive');
  res.setHeader('X-Accel-Buffering', 'no');
  if (typeof res.flushHeaders === 'function') {
    res.flushHeaders();
  }

  addSubscriber(key, res);

  try {
    res.write(`event: connected\ndata: ${JSON.stringify({ companyId: key, ts: Date.now() })}\n\n`);
  } catch {}

  const keepAlive = setInterval(() => {
    try {
      res.write(`: ping ${Date.now()}\n\n`);
    } catch {
      clearInterval(keepAlive);
      removeSubscriber(key, res);
    }
  }, 25000);

  res.on('close', () => {
    clearInterval(keepAlive);
    removeSubscriber(key, res);
  });
}

/**
 * Broadcast an immediate settings/permissions/module update to connected clients.
 */
function emitCompanySettingsChanged(companyId, reason = 'settings_updated') {
  const payload = JSON.stringify({
    type: 'SETTINGS_CHANGED',
    companyId: companyId ? String(companyId) : null,
    reason,
    ts: Date.now(),
  });

  writeSseEvent('settings_changed', payload, companyId || null);
}

/**
 * Debounced broadcast when any business collection changes in MongoDB Atlas
 * so both localhost and Aletcloud clients refresh automatically without manual reload.
 */
function emitDataChanged({ collection, operationType = 'update', documentId = null, companyId = null, source = 'api' } = {}) {
  if (!collection) return;
  const companyKey = companyId ? String(companyId) : 'all';
  const debounceKey = `${companyKey}:${collection}`;

  if (pendingDataBroadcasts.has(debounceKey)) {
    clearTimeout(pendingDataBroadcasts.get(debounceKey));
  }

  const timer = setTimeout(() => {
    pendingDataBroadcasts.delete(debounceKey);
    const payload = JSON.stringify({
      type: 'DATA_CHANGED',
      collection,
      operationType,
      documentId: documentId ? String(documentId) : null,
      companyId: companyId ? String(companyId) : null,
      source,
      ts: Date.now(),
    });
    writeSseEvent('data_changed', payload, companyId || null);
  }, 180);

  pendingDataBroadcasts.set(debounceKey, timer);
}

module.exports = {
  subscribeSettingsStream,
  emitCompanySettingsChanged,
  emitDataChanged,
};
