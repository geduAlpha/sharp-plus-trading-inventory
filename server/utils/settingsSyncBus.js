// In-memory company-scoped Server-Sent Events (SSE) broadcaster for live settings propagation
const subscribersByCompany = new Map();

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

/**
 * Attach an SSE HTTP response stream scoped to a company's settings updates.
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

  // Send initial connected heartbeat event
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
 * Broadcast an immediate settings/permissions update to all connected clients for this company.
 */
function emitCompanySettingsChanged(companyId, reason = 'settings_updated') {
  const payload = JSON.stringify({
    type: 'SETTINGS_CHANGED',
    companyId: companyId ? String(companyId) : null,
    reason,
    ts: Date.now(),
  });

  const keysToNotify = new Set([normalizeCompanyKey(companyId)]);
  // Also notify legacy/unscoped 'default' clients when no explicit company was resolved
  if (!companyId) {
    keysToNotify.add('default');
  }

  for (const key of keysToNotify) {
    const set = subscribersByCompany.get(key);
    if (!set || set.size === 0) continue;
    for (const clientRes of Array.from(set)) {
      try {
        clientRes.write(`event: settings_changed\ndata: ${payload}\n\n`);
      } catch {
        removeSubscriber(key, clientRes);
      }
    }
  }
}

module.exports = {
  subscribeSettingsStream,
  emitCompanySettingsChanged,
};
