const crypto = require('crypto');
const { WebhookEndpoint, IntegrationLog } = require('../models/ErpIntegration');
const { pushEventToRemoteConnections } = require('./erpAutoSyncScheduler');

/**
 * Sign a JSON payload string with HMAC-SHA256
 */
const signPayload = (secret, bodyStr) => {
  return `sha256=${crypto.createHmac('sha256', String(secret || '')).update(bodyStr).digest('hex')}`;
};

/**
 * Deliver a single webhook HTTP POST
 */
const deliverToEndpoint = async (endpoint, eventName, data) => {
  const startedAt = Date.now();
  const deliveryId = crypto.randomUUID ? crypto.randomUUID() : crypto.randomBytes(12).toString('hex');

  const envelope = {
    deliveryId,
    event: eventName,
    timestamp: new Date().toISOString(),
    source: 'Sharp Plus Trading & Inventory ERP',
    data,
  };
  const bodyStr = JSON.stringify(envelope);
  const signature = signPayload(endpoint.secret, bodyStr);

  const parsedUrl = new URL(endpoint.url);
  if (!['http:', 'https:'].includes(parsedUrl.protocol)) {
    throw new Error(`Unsupported webhook URL protocol: ${parsedUrl.protocol}`);
  }

  const headers = {
    'Content-Type': 'application/json',
    'User-Agent': 'SharpPlus-ERP-Webhook/1.0',
    'X-SharpPlus-Event': eventName,
    'X-SharpPlus-Delivery': deliveryId,
    'X-SharpPlus-Signature': signature,
    ...(endpoint.customHeaders && typeof endpoint.customHeaders === 'object' ? endpoint.customHeaders : {}),
  };

  let statusCode = 0;
  let success = false;
  let errorMsg = '';

  try {
    const controller = new AbortController();
    const timer = setTimeout(() => controller.abort(), 8000);
    const resp = await fetch(endpoint.url, {
      method: 'POST',
      headers,
      body: bodyStr,
      signal: controller.signal,
    });
    clearTimeout(timer);

    statusCode = resp.status;
    success = resp.ok;
    if (!resp.ok) {
      const txt = await resp.text().catch(() => '');
      errorMsg = `HTTP ${resp.status}${txt ? `: ${txt.slice(0, 180)}` : ''}`;
    }
  } catch (err) {
    statusCode = 0;
    success = false;
    errorMsg = err.name === 'AbortError' ? 'Request timed out (8s)' : err.message;
  }

  await WebhookEndpoint.updateOne(
    { _id: endpoint._id },
    {
      $set: {
        lastDeliveredAt: new Date(),
        lastStatusCode: statusCode,
        lastError: success ? '' : errorMsg,
      },
      $inc: success ? { successCount: 1 } : { failureCount: 1 },
    }
  ).catch(() => {});

  await IntegrationLog.create({
    direction: 'outbound_webhook',
    eventOrEndpoint: `${eventName} -> ${endpoint.url}`,
    method: 'POST',
    statusCode,
    success,
    connectionName: endpoint.name,
    durationMs: Date.now() - startedAt,
    recordsCount: 1,
    message: success ? `Delivered (${deliveryId})` : errorMsg,
    payloadPreview: bodyStr.slice(0, 400),
  }).catch(() => {});

  return { deliveryId, statusCode, success, error: errorMsg, durationMs: Date.now() - startedAt };
};

/**
 * Non-blocking fire-and-forget dispatcher for ERP events
 */
const dispatchWebhookEvent = (eventName, data) => {
  // 1. Direct real-time push to any active Remote ERP Connections
  pushEventToRemoteConnections(eventName, data);

  // 2. Signed webhook delivery to subscribed WebhookEndpoints
  setImmediate(async () => {
    try {
      const endpoints = await WebhookEndpoint.find({
        isActive: true,
        events: eventName,
      }).lean();

      if (!endpoints || endpoints.length === 0) return;

      await Promise.allSettled(
        endpoints.map((ep) => deliverToEndpoint(ep, eventName, data))
      );
    } catch (err) {
      console.warn(`[Webhook Dispatcher] Event "${eventName}" error:`, err.message);
    }
  });
};

module.exports = {
  signPayload,
  deliverToEndpoint,
  dispatchWebhookEvent,
};
