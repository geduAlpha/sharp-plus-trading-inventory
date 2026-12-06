import React, { useState, useEffect, useCallback, useMemo } from 'react';
import SearchableSelect from '../components/common/SearchableSelect';
import {
  Globe,
  KeyRound,
  Webhook,
  RefreshCw,
  CheckCircle2,
  AlertCircle,
  Copy,
  Check,
  Plus,
  Trash2,
  Play,
  Send,
  ShieldCheck,
  FileJson,
  FileSpreadsheet,
  ArrowRightLeft,
  Activity,
  Server,
  Clock,
  Terminal,
  Lock,
  Unlock,
  AlertTriangle,
  ExternalLink,
  Loader2,
  Eye,
  Database,
} from 'lucide-react';
import api from '../api/axios';
import Card from '../components/ui/Card';
import Button from '../components/ui/Button';
import DateRangeDropdown from '../components/common/DateRangeDropdown';

const SCOPE_OPTIONS = [
  { id: 'read:stock_balance', label: 'Stock Balance', desc: 'Read real-time & period stock balances' },
  { id: 'read:transactions', label: 'Transactions', desc: 'Read GRVs, adjustments, cash/credit sales' },
  { id: 'read:sales_audit', label: 'Sales Audit', desc: 'Read sales audit, FS/MRC, Z-closings & anomalies' },
  { id: 'read:reports', label: 'Reports & Ledger', desc: 'Read stock bin-card ledger & daily summary' },
  { id: '*', label: 'Full Read Access (*)', desc: 'All external ERP read endpoints' },
];

const WEBHOOK_EVENTS = [
  { id: 'stock.updated', label: 'Stock Balance Updated' },
  { id: 'transaction.created', label: 'Transaction Created' },
  { id: 'transaction.approved', label: 'Transaction Approved / Posted' },
  { id: 'transaction.voided', label: 'Transaction Voided / Deleted' },
  { id: 'sales.recorded', label: 'Sales Voucher Recorded / Imported' },
  { id: 'sales.closing', label: 'End-of-Day Sales Closing (Z-Report)' },
  { id: 'audit.zeroing', label: 'Security Zeroing Voucher' },
];

const ERP_TYPES = [
  { id: 'generic_rest', label: 'Generic REST ERP / Custom API' },
  { id: 'odoo', label: 'Odoo ERP' },
  { id: 'sap', label: 'SAP Business One / S/4HANA' },
  { id: 'erpnext', label: 'ERPNext / Frappe' },
  { id: 'dynamics365', label: 'Microsoft Dynamics 365' },
  { id: 'sage', label: 'Sage / Peachtree Connector' },
  { id: 'custom', label: 'Custom Middleware / Webhook Bridge' },
];

const EXTERNAL_ENDPOINTS = [
  {
    id: 'stock-balance',
    path: '/stock-balance',
    previewPath: '/integrations/preview/stock-balance',
    scope: 'read:stock_balance',
    title: 'Stock Balance & Valuation',
    desc: 'Live item stock balances, multi-store breakdown, opening/in/out/closing quantities, reorder levels, and cost valuation. Supports JSON & CSV.',
    sampleQuery: '?limit=20',
  },
  {
    id: 'transactions',
    path: '/transactions',
    previewPath: '/integrations/preview/transactions',
    scope: 'read:transactions',
    title: 'Stock & Sales Transactions',
    desc: 'Normalized GRVs (Cash/Credit), +ve/-ve Adjustments, Cash Sales (CSV), Credit Sales (CrSV), and line-level balance history.',
    sampleQuery: '?limit=20',
  },
  {
    id: 'sales-audit',
    path: '/sales-audit',
    previewPath: '/integrations/preview/sales-audit',
    scope: 'read:sales_audit',
    title: 'Sales Audit & Fiscal Reconciliation',
    desc: 'Cash/Credit split, FS No & MRC No verification, Z-Report Sales Closings, zeroed/voided vouchers, COGS/Profit, and automatic discrepancy detection.',
    sampleQuery: '?includeAuditLogs=true&limit=25',
  },
  {
    id: 'daily-summary',
    path: '/reports/daily-summary',
    previewPath: '/integrations/preview/daily-summary',
    scope: 'read:reports',
    title: 'Daily Consolidated Summary',
    desc: 'Day-by-day summary of stock in/out, cash sales, credit sales, fiscal VAT, and purchases for financial ERP posting.',
    sampleQuery: '',
  },
];

export default function ErpIntegrations() {
  const [activeTab, setActiveTab] = useState('explorer'); // 'explorer' | 'apikeys' | 'webhooks' | 'remote' | 'logs'
  const [loading, setLoading] = useState(true);
  const [banner, setBanner] = useState(null); // { type: 'success'|'error', text: string }

  const [overview, setOverview] = useState({
    activeApiKeys: 0,
    activeWebhooks: 0,
    remoteConnections: 0,
    callsLast24h: 0,
    errorsLast24h: 0,
  });
  const [apiKeys, setApiKeys] = useState([]);
  const [webhooks, setWebhooks] = useState([]);
  const [remoteConns, setRemoteConns] = useState([]);
  const [logs, setLogs] = useState([]);

  const [copiedId, setCopiedId] = useState('');

  // Explorer state
  const [selectedEndpoint, setSelectedEndpoint] = useState(EXTERNAL_ENDPOINTS[0]);
  const [customQuery, setCustomQuery] = useState('?limit=20');
  const [codeLang, setCodeLang] = useState('curl'); // 'curl' | 'node' | 'python' | 'csv'
  const [previewLoading, setPreviewLoading] = useState(false);
  const [previewResponse, setPreviewResponse] = useState(null);

  // Create API Key state
  const [newKeyForm, setNewKeyForm] = useState({
    name: '',
    scopes: ['read:stock_balance', 'read:transactions', 'read:sales_audit', 'read:reports'],
    allowedIps: '',
    rateLimitPerMinute: 120,
    notes: '',
  });
  const [newlyCreatedSecret, setNewlyCreatedSecret] = useState('');
  const [creatingKey, setCreatingKey] = useState(false);

  // Create Webhook state
  const [newWebhookForm, setNewWebhookForm] = useState({
    name: '',
    url: '',
    events: ['stock.updated', 'transaction.created', 'sales.recorded', 'sales.closing'],
    secret: '',
  });
  const [creatingWebhook, setCreatingWebhook] = useState(false);
  const [testingWebhookId, setTestingWebhookId] = useState('');

  // Remote ERP Connector state
  const [newRemoteForm, setNewRemoteForm] = useState({
    name: '',
    erpType: 'generic_rest',
    baseUrl: '',
    authType: 'api_key',
    authHeaderName: 'X-API-Key',
    authCredentials: '',
    endpoints: {
      healthPath: '/ping',
      stockBalancePath: '/stock-balance',
      transactionsPath: '/transactions',
      salesAuditPath: '/sales-audit',
      pushPath: '/sync/receive',
    },
    notes: '',
  });
  const [creatingRemote, setCreatingRemote] = useState(false);
  const [remoteActionId, setRemoteActionId] = useState('');
  const [reconcileResult, setReconcileResult] = useState(null);
  const [fetchSyncResult, setFetchSyncResult] = useState(null);
  const [reconcileDates, setReconcileDates] = useState({ from: '', to: '', mode: 'both' });

  // Logs filter
  const [logDirectionFilter, setLogDirectionFilter] = useState('all');

  const externalBaseUrl = useMemo(() => {
    const apiBase = api.defaults.baseURL || '/api';
    if (apiBase.startsWith('http')) {
      return `${apiBase.replace(/\/+$/, '')}/external/v1`;
    }
    const origin = typeof window !== 'undefined' ? window.location.origin : 'http://localhost:5000';
    // In dev Vite runs on 5173 and proxies /api to backend 5000
    return `${origin}/api/external/v1`;
  }, []);

  const showBanner = (type, text) => {
    setBanner({ type, text });
    setTimeout(() => setBanner(null), 6000);
  };

  const copyText = async (text, id) => {
    try {
      await navigator.clipboard.writeText(text);
      setCopiedId(id);
      setTimeout(() => setCopiedId(''), 2000);
    } catch {
      showBanner('error', 'Clipboard copy failed.');
    }
  };

  const fetchAll = useCallback(async () => {
    setLoading(true);
    try {
      const [ovRes, keysRes, whRes, remRes, logsRes] = await Promise.all([
        api.get('/integrations/overview'),
        api.get('/integrations/api-keys'),
        api.get('/integrations/webhooks'),
        api.get('/integrations/remote-erp'),
        api.get('/integrations/logs'),
      ]);
      setOverview(ovRes.data || {});
      setApiKeys(Array.isArray(keysRes.data) ? keysRes.data : []);
      setWebhooks(Array.isArray(whRes.data) ? whRes.data : []);
      setRemoteConns(Array.isArray(remRes.data) ? remRes.data : []);
      setLogs(Array.isArray(logsRes.data) ? logsRes.data : []);
    } catch (err) {
      showBanner('error', err.response?.data?.message || 'Failed to load integration settings.');
    } finally {
      setLoading(false);
    }
  }, []);

  useEffect(() => {
    fetchAll();
  }, [fetchAll]);

  // ── API Explorer Handlers ──────────────────────────────────────────────────

  const handleSelectEndpoint = (ep) => {
    setSelectedEndpoint(ep);
    setCustomQuery(ep.sampleQuery);
    setPreviewResponse(null);
  };

  const handleTestPreviewEndpoint = async () => {
    setPreviewLoading(true);
    setPreviewResponse(null);
    try {
      const q = customQuery && !customQuery.startsWith('?') ? `?${customQuery}` : (customQuery || '');
      const res = await api.get(`${selectedEndpoint.previewPath}${q}`);
      setPreviewResponse(res.data);
    } catch (err) {
      setPreviewResponse({
        error: true,
        message: err.response?.data?.message || err.message,
      });
    } finally {
      setPreviewLoading(false);
    }
  };

  const generatedSnippet = useMemo(() => {
    const q = customQuery && !customQuery.startsWith('?') ? `?${customQuery}` : (customQuery || '');
    const fullUrl = `${externalBaseUrl}${selectedEndpoint.path}${q}`;
    const sampleKey = newlyCreatedSecret || 'YOUR_ERP_API_KEY';

    if (codeLang === 'curl') {
      return `curl -X GET "${fullUrl}" \\\n  -H "X-API-Key: ${sampleKey}" \\\n  -H "Accept: application/json"`;
    }
    if (codeLang === 'node') {
      return `const res = await fetch("${fullUrl}", {\n  headers: {\n    "X-API-Key": "${sampleKey}",\n    "Accept": "application/json"\n  }\n});\nconst data = await res.json();\nconsole.log(data);`;
    }
    if (codeLang === 'python') {
      return `import requests\n\nresp = requests.get(\n    "${fullUrl}",\n    headers={"X-API-Key": "${sampleKey}"}\n)\nresp.raise_for_status()\ndata = resp.json()\nprint(data)`;
    }
    const csvSep = q ? '&' : '?';
    return `# Direct CSV Download / Excel PowerQuery URL:\n${fullUrl}${csvSep}format=csv&api_key=${sampleKey}`;
  }, [codeLang, customQuery, externalBaseUrl, selectedEndpoint.path, newlyCreatedSecret]);

  // ── API Keys Handlers ──────────────────────────────────────────────────────

  const toggleScope = (scopeId) => {
    setNewKeyForm((prev) => {
      const exists = prev.scopes.includes(scopeId);
      return {
        ...prev,
        scopes: exists ? prev.scopes.filter((s) => s !== scopeId) : [...prev.scopes, scopeId],
      };
    });
  };

  const handleCreateApiKey = async (e) => {
    e.preventDefault();
    if (!newKeyForm.name.trim()) return showBanner('error', 'Please enter a descriptive API key name.');
    setCreatingKey(true);
    try {
      const res = await api.post('/integrations/api-keys', newKeyForm);
      setNewlyCreatedSecret(res.data?.plainTextKey || '');
      setNewKeyForm({
        name: '',
        scopes: ['read:stock_balance', 'read:transactions', 'read:sales_audit', 'read:reports'],
        allowedIps: '',
        rateLimitPerMinute: 120,
        notes: '',
      });
      showBanner('success', 'API key created! Copy and store it securely now.');
      fetchAll();
    } catch (err) {
      showBanner('error', err.response?.data?.message || 'Failed to create API key.');
    } finally {
      setCreatingKey(false);
    }
  };

  const handleToggleApiKey = async (keyDoc) => {
    try {
      await api.patch(`/integrations/api-keys/${keyDoc._id}`, { isActive: !keyDoc.isActive });
      fetchAll();
    } catch (err) {
      showBanner('error', err.response?.data?.message || 'Failed to update API key status.');
    }
  };

  const handleDeleteApiKey = async (keyId) => {
    if (!window.confirm('Revoke and permanently delete this API key? Remote systems using it will lose access immediately.')) return;
    try {
      await api.delete(`/integrations/api-keys/${keyId}`);
      showBanner('success', 'API key revoked.');
      fetchAll();
    } catch (err) {
      showBanner('error', err.response?.data?.message || 'Failed to delete API key.');
    }
  };

  // ── Webhooks Handlers ──────────────────────────────────────────────────────

  const toggleWebhookEvent = (evId) => {
    setNewWebhookForm((prev) => {
      const exists = prev.events.includes(evId);
      return {
        ...prev,
        events: exists ? prev.events.filter((x) => x !== evId) : [...prev.events, evId],
      };
    });
  };

  const handleCreateWebhook = async (e) => {
    e.preventDefault();
    if (!newWebhookForm.name.trim() || !newWebhookForm.url.trim()) {
      return showBanner('error', 'Webhook name and URL are required.');
    }
    setCreatingWebhook(true);
    try {
      await api.post('/integrations/webhooks', newWebhookForm);
      setNewWebhookForm({
        name: '',
        url: '',
        events: ['stock.updated', 'transaction.created', 'sales.recorded', 'sales.closing'],
        secret: '',
      });
      showBanner('success', 'Webhook endpoint registered.');
      fetchAll();
    } catch (err) {
      showBanner('error', err.response?.data?.message || 'Failed to register webhook.');
    } finally {
      setCreatingWebhook(false);
    }
  };

  const handleTestWebhook = async (whId) => {
    setTestingWebhookId(whId);
    try {
      const res = await api.post(`/integrations/webhooks/${whId}/test`);
      if (res.data?.success) {
        showBanner('success', `Test webhook delivered (HTTP ${res.data.statusCode}, ${res.data.durationMs}ms).`);
      } else {
        showBanner('error', `Webhook delivery failed: ${res.data?.error || `HTTP ${res.data?.statusCode}`}`);
      }
      fetchAll();
    } catch (err) {
      showBanner('error', err.response?.data?.message || 'Webhook test failed.');
    } finally {
      setTestingWebhookId('');
    }
  };

  const handleToggleWebhook = async (wh) => {
    try {
      await api.patch(`/integrations/webhooks/${wh._id}`, { isActive: !wh.isActive });
      fetchAll();
    } catch (err) {
      showBanner('error', err.response?.data?.message || 'Failed to toggle webhook.');
    }
  };

  const handleDeleteWebhook = async (whId) => {
    if (!window.confirm('Delete this webhook endpoint?')) return;
    try {
      await api.delete(`/integrations/webhooks/${whId}`);
      showBanner('success', 'Webhook removed.');
      fetchAll();
    } catch (err) {
      showBanner('error', err.response?.data?.message || 'Failed to delete webhook.');
    }
  };

  // ── Remote ERP Connector Handlers ──────────────────────────────────────────

  const handleCreateRemoteConn = async (e) => {
    e.preventDefault();
    if (!newRemoteForm.name.trim() || !newRemoteForm.baseUrl.trim()) {
      return showBanner('error', 'Remote ERP Name and Base URL are required.');
    }
    setCreatingRemote(true);
    try {
      const res = await api.post('/integrations/remote-erp', newRemoteForm);
      const dc = res.data?.directCommunication;
      setNewRemoteForm({
        name: '',
        erpType: 'generic_rest',
        baseUrl: '',
        authType: 'api_key',
        authHeaderName: 'X-API-Key',
        authCredentials: '',
        endpoints: {
          healthPath: '/ping',
          stockBalancePath: '/stock-balance',
          transactionsPath: '/transactions',
          salesAuditPath: '/sales-audit',
          pushPath: '/sync/receive',
        },
        notes: '',
      });
      if (dc?.attempted) {
        showBanner(
          dc.connected ? 'success' : 'error',
          dc.connected
            ? `Remote ERP integrated & connected directly! ${dc.message} (${dc.durationMs}ms)`
            : `Remote ERP saved, but direct handshake failed: ${dc.message}`
        );
      } else {
        showBanner('success', 'Remote ERP connection saved.');
      }
      fetchAll();
    } catch (err) {
      showBanner('error', err.response?.data?.message || 'Failed to add remote ERP connection.');
    } finally {
      setCreatingRemote(false);
    }
  };

  const handleTestRemoteConn = async (connId) => {
    setRemoteActionId(connId);
    try {
      const res = await api.post(`/integrations/remote-erp/${connId}/test`);
      if (res.data?.success) {
        showBanner('success', `Connected to ${res.data.url} (HTTP ${res.data.statusCode}, ${res.data.durationMs}ms).`);
      } else {
        showBanner('error', `Connection test failed: ${res.data?.error || `HTTP ${res.data?.statusCode}`}`);
      }
      fetchAll();
    } catch (err) {
      showBanner('error', err.response?.data?.message || 'Remote ERP test failed.');
    } finally {
      setRemoteActionId('');
    }
  };

  const handleReconcileRemote = async (connId) => {
    setRemoteActionId(connId);
    setReconcileResult(null);
    try {
      const res = await api.post(`/integrations/remote-erp/${connId}/reconcile`, reconcileDates);
      setReconcileResult(res.data);
      if (res.data?.success) {
        showBanner('success', 'Remote ERP Stock Balance & Sales Audit cross-check completed.');
      } else {
        showBanner('error', `Reconciliation reported errors: ${(res.data?.errors || []).join(', ')}`);
      }
      fetchAll();
    } catch (err) {
      showBanner('error', err.response?.data?.message || 'Reconciliation failed.');
    } finally {
      setRemoteActionId('');
    }
  };

  const handlePushSnapshot = async (connId) => {
    setRemoteActionId(connId);
    try {
      const res = await api.post(`/integrations/remote-erp/${connId}/push`, {
        from: reconcileDates.from || undefined,
        to: reconcileDates.to || undefined,
      });
      showBanner(
        res.data?.success ? 'success' : 'error',
        res.data?.success
          ? `Pushed ${res.data.pushedItems} stock items and ${res.data.pushedTransactions} transactions (HTTP ${res.data.statusCode}).`
          : `Push failed (HTTP ${res.data?.statusCode}).`
      );
      fetchAll();
    } catch (err) {
      showBanner('error', err.response?.data?.message || 'Push snapshot failed.');
    } finally {
      setRemoteActionId('');
    }
  };

  const handleFetchAndSyncRemote = async (connId) => {
    setRemoteActionId(connId);
    setFetchSyncResult(null);
    try {
      const res = await api.post(`/integrations/remote-erp/${connId}/fetch`, {
        from: reconcileDates.from || undefined,
        to: reconcileDates.to || undefined,
        applyTransactions: true,
        syncStockBalances: true,
        createMissingItems: true,
      });
      setFetchSyncResult(res.data);
      showBanner('success', res.data?.message || 'Fetched transactions & synced Whole Stock Value cleanly.');
      fetchAll();
    } catch (err) {
      showBanner('error', err.response?.data?.message || 'Failed to fetch transactions from Remote ERP.');
    } finally {
      setRemoteActionId('');
    }
  };

  const handleDeleteRemoteConn = async (connId) => {
    if (!window.confirm('Remove this Remote ERP connection?')) return;
    try {
      await api.delete(`/integrations/remote-erp/${connId}`);
      showBanner('success', 'Remote ERP connection deleted.');
      fetchAll();
    } catch (err) {
      showBanner('error', err.response?.data?.message || 'Failed to delete connection.');
    }
  };

  const filteredLogs = useMemo(() => {
    if (logDirectionFilter === 'all') return logs;
    return logs.filter((l) => l.direction === logDirectionFilter);
  }, [logs, logDirectionFilter]);

  const tabs = [
    { id: 'explorer', label: 'API Endpoints & Explorer', icon: Terminal },
    { id: 'apikeys', label: `API Keys (${apiKeys.length})`, icon: KeyRound },
    { id: 'webhooks', label: `Webhooks (${webhooks.length})`, icon: Webhook },
    { id: 'remote', label: `Remote ERP Sync & Audit (${remoteConns.length})`, icon: ArrowRightLeft },
    { id: 'logs', label: `Integration Logs (${logs.length})`, icon: Activity },
  ];

  return (
    <div className="space-y-6 pb-12">
      {/* Header */}
      <div className="flex flex-col sm:flex-row sm:items-center sm:justify-between gap-4">
        <div>
          <div className="flex items-center gap-2.5">
            <div className="flex h-10 w-10 items-center justify-center rounded-xl bg-gradient-to-br from-indigo-600 to-blue-600 text-white shadow-sm">
              <Globe size={20} />
            </div>
            <h1 className="font-display text-2xl font-black text-ink-900 tracking-tight">
              Remote ERP Integrations &amp; External API
            </h1>
          </div>
        </div>

        <div className="flex items-center gap-2">
          <a
            href={`${externalBaseUrl}/openapi.json`}
            target="_blank"
            rel="noreferrer"
            className="inline-flex items-center gap-1.5 rounded-xl border border-slate-200 bg-white px-3 py-2 text-xs font-bold text-slate-700 hover:bg-slate-50 shadow-xs transition"
          >
            <FileJson size={14} className="text-indigo-600" />
            <span>OpenAPI 3.0 JSON</span>
            <ExternalLink size={12} />
          </a>
          <Button variant="ghost" onClick={fetchAll} disabled={loading}>
            <RefreshCw size={14} className={loading ? 'animate-spin' : ''} />
            <span>Refresh</span>
          </Button>
        </div>
      </div>

      {/* Feedback Banner */}
      {banner && (
        <div
          className={`flex items-center justify-between gap-3 rounded-xl border px-4 py-3 text-xs font-semibold ${
            banner.type === 'success'
              ? 'border-emerald-200 bg-emerald-50 text-emerald-800'
              : 'border-rose-200 bg-rose-50 text-rose-800'
          }`}
        >
          <div className="flex items-center gap-2">
            {banner.type === 'success' ? <CheckCircle2 size={16} /> : <AlertCircle size={16} />}
            <span>{banner.text}</span>
          </div>
          <button type="button" onClick={() => setBanner(null)} className="text-xs underline">
            Dismiss
          </button>
        </div>
      )}

      {/* Overview KPI Strip */}
      <div className="grid grid-cols-2 sm:grid-cols-5 gap-3">
        <Card className="p-4">
          <p className="text-[11px] font-bold uppercase tracking-wider text-slate-400">API Gateway</p>
          <div className="mt-1.5 flex items-center gap-2">
            <span className="h-2.5 w-2.5 rounded-full bg-emerald-500 animate-pulse" />
            <span className="text-sm font-black text-slate-900">v1 Active</span>
          </div>
          <p className="mt-1 text-[10px] font-mono text-slate-500 truncate" title={externalBaseUrl}>
            {externalBaseUrl}
          </p>
        </Card>

        <Card className="p-4">
          <p className="text-[11px] font-bold uppercase tracking-wider text-slate-400">Active API Keys</p>
          <p className="mt-1 text-2xl font-black text-indigo-600">{overview.activeApiKeys || 0}</p>
          <p className="text-[11px] text-slate-500">Scoped Bearer / X-API-Key</p>
        </Card>

        <Card className="p-4">
          <p className="text-[11px] font-bold uppercase tracking-wider text-slate-400">Active Webhooks</p>
          <p className="mt-1 text-2xl font-black text-blue-600">{overview.activeWebhooks || 0}</p>
          <p className="text-[11px] text-slate-500">HMAC-SHA256 Signed</p>
        </Card>

        <Card className="p-4">
          <p className="text-[11px] font-bold uppercase tracking-wider text-slate-400">Remote ERPs</p>
          <p className="mt-1 text-2xl font-black text-emerald-600">{overview.remoteConnections || 0}</p>
          <p className="text-[11px] text-slate-500">Sync &amp; Audit Bridges</p>
        </Card>

        <Card className="p-4">
          <p className="text-[11px] font-bold uppercase tracking-wider text-slate-400">24h Sync Calls</p>
          <div className="mt-1 flex items-baseline gap-2">
            <span className="text-2xl font-black text-slate-900">{overview.callsLast24h || 0}</span>
            {overview.errorsLast24h > 0 && (
              <span className="text-[11px] font-bold text-rose-600">{overview.errorsLast24h} failed</span>
            )}
          </div>
          <p className="text-[11px] text-slate-500">Inbound &amp; Outbound</p>
        </Card>
      </div>

      {/* Horizontal Tab Bar */}
      <div className="flex border-b border-slate-200 space-x-2 overflow-x-auto bg-white rounded-t-2xl px-3 pt-2">
        {tabs.map((tab) => {
          const Icon = tab.icon;
          const active = activeTab === tab.id;
          return (
            <button
              key={tab.id}
              type="button"
              onClick={() => setActiveTab(tab.id)}
              className={`flex items-center gap-2 border-b-2 px-3 py-2.5 text-xs sm:text-sm font-bold whitespace-nowrap transition ${
                active
                  ? 'border-indigo-600 text-indigo-600'
                  : 'border-transparent text-slate-500 hover:text-slate-800'
              }`}
            >
              <Icon size={15} />
              <span>{tab.label}</span>
            </button>
          );
        })}
      </div>

      {/* ── TAB 1: API EXPLORER & ENDPOINTS ───────────────────────────────── */}
      {activeTab === 'explorer' && (
        <div className="grid grid-cols-1 lg:grid-cols-12 gap-5">
          {/* Endpoint List */}
          <div className="lg:col-span-5 space-y-3">
            <Card>
              <div className="flex items-center justify-between mb-3">
                <h2 className="text-sm font-black text-slate-900">External REST API v1 Endpoints</h2>
                <button
                  type="button"
                  onClick={() => copyText(externalBaseUrl, 'baseUrl')}
                  className="text-[11px] font-bold text-indigo-600 hover:text-indigo-700 flex items-center gap-1"
                >
                  {copiedId === 'baseUrl' ? <Check size={12} /> : <Copy size={12} />}
                  Copy Base URL
                </button>
              </div>
              <p className="text-xs text-slate-500 mb-3">
                Remote ERPs authenticate with <code className="bg-slate-100 px-1 py-0.5 rounded font-mono text-slate-800">X-API-Key</code>,{' '}
                <code className="bg-slate-100 px-1 py-0.5 rounded font-mono text-slate-800">Authorization: Bearer &lt;key&gt;</code>, or{' '}
                <code className="bg-slate-100 px-1 py-0.5 rounded font-mono text-slate-800">?api_key=</code>.
              </p>

              <div className="space-y-2.5">
                {EXTERNAL_ENDPOINTS.map((ep) => {
                  const isSelected = selectedEndpoint.id === ep.id;
                  return (
                    <button
                      key={ep.id}
                      type="button"
                      onClick={() => handleSelectEndpoint(ep)}
                      className={`w-full text-left p-3 rounded-xl border transition ${
                        isSelected
                          ? 'border-indigo-500 bg-indigo-50/70 shadow-xs'
                          : 'border-slate-200 bg-white hover:bg-slate-50'
                      }`}
                    >
                      <div className="flex items-center justify-between gap-2">
                        <span className="text-xs font-black text-slate-900">{ep.title}</span>
                        <span className="text-[10px] font-mono font-bold px-2 py-0.5 rounded bg-emerald-100 text-emerald-800">
                          GET
                        </span>
                      </div>
                      <div className="mt-1 font-mono text-[11px] font-semibold text-indigo-700">
                        /api/external/v1{ep.path}
                      </div>
                      <p className="mt-1 text-[11px] text-slate-500 leading-relaxed">{ep.desc}</p>
                      <div className="mt-1.5 text-[10px] font-mono text-slate-400">
                        Required Scope: <span className="text-slate-700 font-semibold">{ep.scope}</span>
                      </div>
                    </button>
                  );
                })}
              </div>

              <div className="mt-4 p-3 rounded-xl bg-slate-50 border border-slate-200 text-[11px] text-slate-600 space-y-1">
                <div className="font-bold text-slate-800 flex items-center gap-1.5">
                  <Database size={13} className="text-indigo-600" /> Additional Reports Endpoint
                </div>
                <div className="font-mono text-indigo-700">GET /api/external/v1/reports/stock-ledger?itemCode=CODE</div>
                <div>Returns item-level running balance bin-card history for audit trails.</div>
              </div>
            </Card>
          </div>

          {/* Code Snippet & Live Response Tester */}
          <div className="lg:col-span-7 space-y-4">
            <Card>
              <div className="flex flex-wrap items-center justify-between gap-2 mb-3">
                <div>
                  <h3 className="text-sm font-black text-slate-900">
                    Test &amp; Integration Code: {selectedEndpoint.title}
                  </h3>
                  <p className="text-[11px] text-slate-500 font-mono">
                    {externalBaseUrl}{selectedEndpoint.path}
                  </p>
                </div>

                <div className="flex items-center gap-2">
                  <Button
                    onClick={handleTestPreviewEndpoint}
                    disabled={previewLoading}
                    className="text-xs py-1.5 px-3"
                  >
                    {previewLoading ? <Loader2 size={14} className="animate-spin" /> : <Play size={14} />}
                    <span>Run Live Test</span>
                  </Button>
                </div>
              </div>

              <div className="flex flex-col sm:flex-row gap-2 mb-3">
                <input
                  type="text"
                  value={customQuery}
                  onChange={(e) => setCustomQuery(e.target.value)}
                  placeholder="Query string e.g. ?from=2026-11-01&limit=50"
                  className="flex-1 rounded-xl border border-slate-200 bg-slate-50 px-3 py-2 text-xs font-mono text-slate-800 focus:border-indigo-500 focus:bg-white outline-none"
                />
                <div className="flex rounded-xl border border-slate-200 bg-slate-100 p-0.5 text-[11px] font-bold">
                  {[
                    { id: 'curl', label: 'cURL' },
                    { id: 'node', label: 'Node.js' },
                    { id: 'python', label: 'Python' },
                    { id: 'csv', label: 'CSV / Excel' },
                  ].map((l) => (
                    <button
                      key={l.id}
                      type="button"
                      onClick={() => setCodeLang(l.id)}
                      className={`px-2.5 py-1 rounded-lg transition ${
                        codeLang === l.id ? 'bg-white text-indigo-700 shadow-xs' : 'text-slate-600 hover:text-slate-900'
                      }`}
                    >
                      {l.label}
                    </button>
                  ))}
                </div>
              </div>

              {/* Code Block */}
              <div className="relative rounded-xl bg-slate-950 text-slate-100 p-3.5 font-mono text-[11px] overflow-x-auto">
                <button
                  type="button"
                  onClick={() => copyText(generatedSnippet, 'snippet')}
                  className="absolute top-2.5 right-2.5 inline-flex items-center gap-1 rounded-lg bg-slate-800 hover:bg-slate-700 px-2.5 py-1 text-[10px] font-bold text-slate-200"
                >
                  {copiedId === 'snippet' ? <Check size={12} className="text-emerald-400" /> : <Copy size={12} />}
                  <span>{copiedId === 'snippet' ? 'Copied' : 'Copy'}</span>
                </button>
                <pre className="whitespace-pre-wrap pr-16">{generatedSnippet}</pre>
              </div>

              {/* Live Preview Result */}
              {previewResponse && (
                <div className="mt-4">
                  <div className="flex items-center justify-between mb-1.5">
                    <span className="text-xs font-bold text-slate-700 flex items-center gap-1.5">
                      <CheckCircle2 size={14} className="text-emerald-600" />
                      Live Response Payload
                    </span>
                    <button
                      type="button"
                      onClick={() => copyText(JSON.stringify(previewResponse, null, 2), 'previewJson')}
                      className="text-[11px] font-bold text-indigo-600 hover:underline flex items-center gap-1"
                    >
                      {copiedId === 'previewJson' ? <Check size={12} /> : <Copy size={12} />}
                      Copy JSON
                    </button>
                  </div>
                  <pre className="max-h-80 overflow-auto rounded-xl border border-slate-200 bg-slate-900 text-emerald-300 p-3 text-[11px] font-mono">
                    {JSON.stringify(previewResponse, null, 2)}
                  </pre>
                </div>
              )}
            </Card>
          </div>
        </div>
      )}

      {/* ── TAB 2: API KEYS & SCOPES ──────────────────────────────────────── */}
      {activeTab === 'apikeys' && (
        <div className="grid grid-cols-1 lg:grid-cols-12 gap-5">
          {/* Create Form */}
          <Card className="lg:col-span-5">
            <h2 className="text-sm font-black text-slate-900 flex items-center gap-2 mb-3">
              <KeyRound size={16} className="text-indigo-600" />
              Generate Remote ERP API Key
            </h2>
            <form onSubmit={handleCreateApiKey} className="space-y-3.5">
              <div>
                <label className="block text-xs font-bold text-slate-700 mb-1">Client / Remote ERP Name *</label>
                <input
                  type="text"
                  required
                  value={newKeyForm.name}
                  onChange={(e) => setNewKeyForm({ ...newKeyForm, name: e.target.value })}
                  placeholder="e.g. Head Office SAP / Odoo Audit"
                  className="w-full rounded-xl border border-slate-200 px-3 py-2 text-xs focus:border-indigo-500 outline-none"
                />
              </div>

              <div>
                <label className="block text-xs font-bold text-slate-700 mb-1.5">Access Scopes</label>
                <div className="space-y-1.5">
                  {SCOPE_OPTIONS.map((sc) => {
                    const checked = newKeyForm.scopes.includes(sc.id);
                    return (
                      <label
                        key={sc.id}
                        className={`flex items-start gap-2.5 p-2 rounded-xl border cursor-pointer transition ${
                          checked ? 'border-indigo-300 bg-indigo-50/50' : 'border-slate-200 hover:bg-slate-50'
                        }`}
                      >
                        <input
                          type="checkbox"
                          checked={checked}
                          onChange={() => toggleScope(sc.id)}
                          className="mt-0.5 rounded border-slate-300 text-indigo-600"
                        />
                        <div className="text-xs">
                          <div className="font-bold text-slate-800">
                            {sc.label} <span className="font-mono text-[10px] text-indigo-600">({sc.id})</span>
                          </div>
                          <div className="text-[11px] text-slate-500">{sc.desc}</div>
                        </div>
                      </label>
                    );
                  })}
                </div>
              </div>

              <div className="grid grid-cols-2 gap-2.5">
                <div>
                  <label className="block text-xs font-bold text-slate-700 mb-1">Rate Limit / Min</label>
                  <input
                    type="number"
                    min={10}
                    max={5000}
                    value={newKeyForm.rateLimitPerMinute}
                    onChange={(e) => setNewKeyForm({ ...newKeyForm, rateLimitPerMinute: Number(e.target.value) })}
                    className="w-full rounded-xl border border-slate-200 px-3 py-2 text-xs font-mono outline-none focus:border-indigo-500"
                  />
                </div>
                <div>
                  <label className="block text-xs font-bold text-slate-700 mb-1">Allowed IPs (optional)</label>
                  <input
                    type="text"
                    value={newKeyForm.allowedIps}
                    onChange={(e) => setNewKeyForm({ ...newKeyForm, allowedIps: e.target.value })}
                    placeholder="e.g. 196.188.1.5, localhost"
                    className="w-full rounded-xl border border-slate-200 px-3 py-2 text-xs font-mono outline-none focus:border-indigo-500"
                  />
                </div>
              </div>

              <Button type="submit" disabled={creatingKey} className="w-full">
                {creatingKey ? <Loader2 size={14} className="animate-spin" /> : <Plus size={14} />}
                <span>Generate API Key</span>
              </Button>
            </form>
          </Card>

          {/* Keys List */}
          <div className="lg:col-span-7 space-y-4">
            {newlyCreatedSecret && (
              <div className="rounded-2xl border-2 border-emerald-400 bg-emerald-50 p-4 shadow-sm">
                <div className="flex items-start justify-between gap-2">
                  <div>
                    <h3 className="text-xs font-black uppercase tracking-wider text-emerald-900">
                      New API Key Created — Copy It Now
                    </h3>
                    <p className="text-[11px] text-emerald-800 mt-0.5">
                      For security, this secret key is hashed in the database and will never be shown again.
                    </p>
                  </div>
                  <button
                    type="button"
                    onClick={() => setNewlyCreatedSecret('')}
                    className="text-xs font-bold text-emerald-700 hover:underline"
                  >
                    Hide
                  </button>
                </div>
                <div className="mt-2.5 flex items-center gap-2 rounded-xl bg-white border border-emerald-200 p-2.5">
                  <code className="flex-1 font-mono text-xs font-bold text-slate-900 break-all">
                    {newlyCreatedSecret}
                  </code>
                  <Button
                    variant="brass"
                    onClick={() => copyText(newlyCreatedSecret, 'newSecret')}
                    className="py-1.5 px-3 text-xs shrink-0"
                  >
                    {copiedId === 'newSecret' ? <Check size={13} /> : <Copy size={13} />}
                    <span>{copiedId === 'newSecret' ? 'Copied' : 'Copy Key'}</span>
                  </Button>
                </div>
              </div>
            )}

            <Card>
              <h3 className="text-sm font-black text-slate-900 mb-3">Issued External ERP Keys</h3>
              {apiKeys.length === 0 ? (
                <div className="py-10 text-center text-xs text-slate-400">
                  No external API keys generated yet. Create one on the left to allow your remote ERP to query data.
                </div>
              ) : (
                <div className="space-y-2.5">
                  {apiKeys.map((k) => (
                    <div
                      key={k._id}
                      className="flex flex-col sm:flex-row sm:items-center justify-between gap-3 rounded-xl border border-slate-200 p-3 hover:bg-slate-50/70 transition"
                    >
                      <div className="min-w-0">
                        <div className="flex items-center gap-2 flex-wrap">
                          <span className="font-bold text-xs text-slate-900">{k.name}</span>
                          <span className="font-mono text-[10px] px-2 py-0.5 rounded bg-slate-100 text-slate-700">
                            {k.keyPrefix}
                          </span>
                          <span
                            className={`text-[10px] font-bold px-2 py-0.5 rounded-full ${
                              k.isActive ? 'bg-emerald-100 text-emerald-800' : 'bg-slate-200 text-slate-600'
                            }`}
                          >
                            {k.isActive ? 'Active' : 'Disabled'}
                          </span>
                        </div>
                        <div className="mt-1 flex flex-wrap gap-1">
                          {(k.scopes || []).map((s) => (
                            <span key={s} className="text-[10px] font-mono px-1.5 py-0.5 rounded bg-indigo-50 text-indigo-700">
                              {s}
                            </span>
                          ))}
                        </div>
                        <div className="mt-1.5 text-[10px] text-slate-500 flex flex-wrap gap-3">
                          <span>Requests: <b>{k.requestCount || 0}</b></span>
                          <span>Rate Limit: <b>{k.rateLimitPerMinute}/min</b></span>
                          <span>
                            Last Used: {k.lastUsedAt ? new Date(k.lastUsedAt).toLocaleString() : 'Never'}
                          </span>
                        </div>
                      </div>
                      <div className="flex items-center gap-1.5 shrink-0">
                        <button
                          type="button"
                          onClick={() => handleToggleApiKey(k)}
                          className="p-2 rounded-lg border border-slate-200 bg-white hover:bg-slate-100 text-slate-600"
                          title={k.isActive ? 'Disable Key' : 'Enable Key'}
                        >
                          {k.isActive ? <Lock size={14} /> : <Unlock size={14} />}
                        </button>
                        <button
                          type="button"
                          onClick={() => handleDeleteApiKey(k._id)}
                          className="p-2 rounded-lg border border-rose-200 bg-rose-50 hover:bg-rose-100 text-rose-600"
                          title="Revoke & Delete"
                        >
                          <Trash2 size={14} />
                        </button>
                      </div>
                    </div>
                  ))}
                </div>
              )}
            </Card>
          </div>
        </div>
      )}

      {/* ── TAB 3: OUTBOUND WEBHOOKS ──────────────────────────────────────── */}
      {activeTab === 'webhooks' && (
        <div className="grid grid-cols-1 lg:grid-cols-12 gap-5">
          <Card className="lg:col-span-5">
            <h2 className="text-sm font-black text-slate-900 flex items-center gap-2 mb-3">
              <Webhook size={16} className="text-blue-600" />
              Register Outbound Webhook
            </h2>
            <p className="text-xs text-slate-500 mb-3">
              Automatically push real-time signed JSON payloads (<code className="font-mono bg-slate-100 px-1 rounded">X-SharpPlus-Signature</code>) to your remote ERP whenever stock, vouchers, or sales closings occur.
            </p>
            <form onSubmit={handleCreateWebhook} className="space-y-3">
              <div>
                <label className="block text-xs font-bold text-slate-700 mb-1">Webhook Name *</label>
                <input
                  type="text"
                  required
                  value={newWebhookForm.name}
                  onChange={(e) => setNewWebhookForm({ ...newWebhookForm, name: e.target.value })}
                  placeholder="e.g. Remote ERP Real-Time Receiver"
                  className="w-full rounded-xl border border-slate-200 px-3 py-2 text-xs outline-none focus:border-blue-500"
                />
              </div>
              <div>
                <label className="block text-xs font-bold text-slate-700 mb-1">Target Endpoint URL *</label>
                <input
                  type="url"
                  required
                  value={newWebhookForm.url}
                  onChange={(e) => setNewWebhookForm({ ...newWebhookForm, url: e.target.value })}
                  placeholder="https://remote-erp.company.com/api/webhooks/sharpplus"
                  className="w-full rounded-xl border border-slate-200 px-3 py-2 text-xs font-mono outline-none focus:border-blue-500"
                />
              </div>
              <div>
                <label className="block text-xs font-bold text-slate-700 mb-1">Signing Secret (leave blank to auto-generate)</label>
                <input
                  type="text"
                  value={newWebhookForm.secret}
                  onChange={(e) => setNewWebhookForm({ ...newWebhookForm, secret: e.target.value })}
                  placeholder="whsec_..."
                  className="w-full rounded-xl border border-slate-200 px-3 py-2 text-xs font-mono outline-none focus:border-blue-500"
                />
              </div>
              <div>
                <label className="block text-xs font-bold text-slate-700 mb-1.5">Subscribed Events</label>
                <div className="grid grid-cols-1 gap-1.5">
                  {WEBHOOK_EVENTS.map((ev) => (
                    <label key={ev.id} className="flex items-center gap-2 text-xs text-slate-700 cursor-pointer">
                      <input
                        type="checkbox"
                        checked={newWebhookForm.events.includes(ev.id)}
                        onChange={() => toggleWebhookEvent(ev.id)}
                        className="rounded border-slate-300 text-blue-600"
                      />
                      <span className="font-semibold">{ev.label}</span>
                      <span className="font-mono text-[10px] text-slate-400">({ev.id})</span>
                    </label>
                  ))}
                </div>
              </div>
              <Button type="submit" disabled={creatingWebhook} className="w-full">
                {creatingWebhook ? <Loader2 size={14} className="animate-spin" /> : <Plus size={14} />}
                <span>Register Webhook</span>
              </Button>
            </form>
          </Card>

          <Card className="lg:col-span-7">
            <h3 className="text-sm font-black text-slate-900 mb-3">Configured Webhook Endpoints</h3>
            {webhooks.length === 0 ? (
              <div className="py-10 text-center text-xs text-slate-400">
                No webhooks configured yet. Add your remote ERP receiver URL to receive live stock &amp; sales push events.
              </div>
            ) : (
              <div className="space-y-3">
                {webhooks.map((wh) => (
                  <div key={wh._id} className="rounded-xl border border-slate-200 p-3.5 space-y-2">
                    <div className="flex flex-wrap items-start justify-between gap-2">
                      <div>
                        <div className="flex items-center gap-2">
                          <span className="text-xs font-black text-slate-900">{wh.name}</span>
                          <span
                            className={`text-[10px] font-bold px-2 py-0.5 rounded-full ${
                              wh.isActive ? 'bg-emerald-100 text-emerald-800' : 'bg-slate-200 text-slate-600'
                            }`}
                          >
                            {wh.isActive ? 'Active' : 'Paused'}
                          </span>
                        </div>
                        <div className="font-mono text-[11px] text-blue-700 break-all mt-0.5">{wh.url}</div>
                      </div>
                      <div className="flex items-center gap-1.5">
                        <Button
                          variant="ghost"
                          onClick={() => handleTestWebhook(wh._id)}
                          disabled={testingWebhookId === wh._id}
                          className="text-xs py-1 px-2.5 border border-slate-200"
                        >
                          {testingWebhookId === wh._id ? <Loader2 size={12} className="animate-spin" /> : <Send size={12} />}
                          <span>Test Fire</span>
                        </Button>
                        <button
                          type="button"
                          onClick={() => handleToggleWebhook(wh)}
                          className="p-1.5 rounded-lg border border-slate-200 text-slate-600 hover:bg-slate-100"
                          title={wh.isActive ? 'Pause' : 'Activate'}
                        >
                          {wh.isActive ? <Lock size={13} /> : <Unlock size={13} />}
                        </button>
                        <button
                          type="button"
                          onClick={() => handleDeleteWebhook(wh._id)}
                          className="p-1.5 rounded-lg border border-rose-200 bg-rose-50 text-rose-600 hover:bg-rose-100"
                          title="Delete"
                        >
                          <Trash2 size={13} />
                        </button>
                      </div>
                    </div>

                    <div className="flex flex-wrap gap-1">
                      {(wh.events || []).map((ev) => (
                        <span key={ev} className="text-[10px] font-mono bg-slate-100 text-slate-700 px-1.5 py-0.5 rounded">
                          {ev}
                        </span>
                      ))}
                    </div>

                    <div className="flex flex-wrap items-center justify-between gap-2 pt-1.5 border-t border-slate-100 text-[10px] text-slate-500">
                      <div className="flex items-center gap-1.5">
                        <span>HMAC Secret:</span>
                        <code className="font-mono bg-slate-100 px-1.5 py-0.5 rounded text-slate-700">
                          {wh.secret?.slice(0, 12)}...
                        </code>
                        <button
                          type="button"
                          onClick={() => copyText(wh.secret, `whsec_${wh._id}`)}
                          className="text-indigo-600 font-bold hover:underline"
                        >
                          {copiedId === `whsec_${wh._id}` ? 'Copied' : 'Copy'}
                        </button>
                      </div>
                      <div className="flex items-center gap-3">
                        <span className="text-emerald-700 font-semibold">Success: {wh.successCount || 0}</span>
                        <span className="text-rose-600 font-semibold">Failed: {wh.failureCount || 0}</span>
                        {wh.lastStatusCode !== null && wh.lastStatusCode !== undefined && (
                          <span>Last HTTP: <b>{wh.lastStatusCode}</b></span>
                        )}
                      </div>
                    </div>
                  </div>
                ))}
              </div>
            )}
          </Card>
        </div>
      )}

      {/* ── TAB 4: REMOTE ERP CONNECTOR & RECONCILIATION ──────────────────── */}
      {activeTab === 'remote' && (
        <div className="space-y-5">
          <div className="grid grid-cols-1 lg:grid-cols-12 gap-5">
            {/* Add Remote ERP Form */}
            <Card className="lg:col-span-5">
              <h2 className="text-sm font-black text-slate-900 flex items-center gap-2 mb-3">
                <Server size={16} className="text-emerald-600" />
                Connect Another Remote ERP System
              </h2>
              <form onSubmit={handleCreateRemoteConn} className="space-y-3">
                <div>
                  <label className="block text-xs font-bold text-slate-700 mb-1">Remote ERP Name *</label>
                  <input
                    type="text"
                    required
                    value={newRemoteForm.name}
                    onChange={(e) => setNewRemoteForm({ ...newRemoteForm, name: e.target.value })}
                    placeholder="e.g. Branch 2 ERP / HQ Accounting ERP"
                    className="w-full rounded-xl border border-slate-200 px-3 py-2 text-xs outline-none focus:border-emerald-500"
                  />
                </div>

                <div className="grid grid-cols-2 gap-2.5">
                  <div>
                    <label className="block text-xs font-bold text-slate-700 mb-1">ERP Platform</label>
                    <SearchableSelect
                      value={newRemoteForm.erpType}
                      onChange={(e) => setNewRemoteForm({ ...newRemoteForm, erpType: e.target.value })}
                      className="w-full rounded-xl border border-slate-200 px-2.5 py-2 text-xs outline-none focus:border-emerald-500 bg-white"
                    >
                      {ERP_TYPES.map((t) => (
                        <option key={t.id} value={t.id}>{t.label}</option>
                      ))}
                    </SearchableSelect>
                  </div>
                  <div>
                    <label className="block text-xs font-bold text-slate-700 mb-1">Auth Method</label>
                    <SearchableSelect
                      value={newRemoteForm.authType}
                      onChange={(e) => setNewRemoteForm({ ...newRemoteForm, authType: e.target.value })}
                      className="w-full rounded-xl border border-slate-200 px-2.5 py-2 text-xs outline-none focus:border-emerald-500 bg-white"
                    >
                      <option value="api_key">API Key Header</option>
                      <option value="bearer">Bearer Token</option>
                      <option value="basic">Basic Auth (user:pass)</option>
                      <option value="custom_header">Custom Header</option>
                      <option value="none">No Auth</option>
                    </SearchableSelect>
                  </div>
                </div>

                <div>
                  <label className="block text-xs font-bold text-slate-700 mb-1">Remote API Base URL or IP:Port *</label>
                  <input
                    type="text"
                    required
                    value={newRemoteForm.baseUrl}
                    onChange={(e) => setNewRemoteForm({ ...newRemoteForm, baseUrl: e.target.value })}
                    placeholder="e.g. 196.191.244.129:7864 or https://other-erp.example.com/api/v1"
                    className="w-full rounded-xl border border-slate-200 px-3 py-2 text-xs font-mono outline-none focus:border-emerald-500"
                  />
                </div>

                {newRemoteForm.authType !== 'none' && (
                  <div className="grid grid-cols-2 gap-2.5">
                    {(newRemoteForm.authType === 'api_key' || newRemoteForm.authType === 'custom_header') && (
                      <div>
                        <label className="block text-xs font-bold text-slate-700 mb-1">Header Name</label>
                        <input
                          type="text"
                          value={newRemoteForm.authHeaderName}
                          onChange={(e) => setNewRemoteForm({ ...newRemoteForm, authHeaderName: e.target.value })}
                          className="w-full rounded-xl border border-slate-200 px-3 py-2 text-xs font-mono outline-none"
                        />
                      </div>
                    )}
                    <div className={newRemoteForm.authType === 'bearer' || newRemoteForm.authType === 'basic' ? 'col-span-2' : ''}>
                      <label className="block text-xs font-bold text-slate-700 mb-1">API Key / Token / Credentials</label>
                      <input
                        type="password"
                        value={newRemoteForm.authCredentials}
                        onChange={(e) => setNewRemoteForm({ ...newRemoteForm, authCredentials: e.target.value })}
                        placeholder="Secret token or key..."
                        className="w-full rounded-xl border border-slate-200 px-3 py-2 text-xs font-mono outline-none"
                      />
                    </div>
                  </div>
                )}

                <div className="rounded-xl bg-slate-50 border border-slate-200 p-3 space-y-2">
                  <div className="text-[11px] font-bold text-slate-700">Remote Endpoint Paths</div>
                  <div className="grid grid-cols-2 gap-2 text-[11px]">
                    <div>
                      <span className="text-slate-500">Stock Balance Path</span>
                      <input
                        type="text"
                        value={newRemoteForm.endpoints.stockBalancePath}
                        onChange={(e) => setNewRemoteForm({ ...newRemoteForm, endpoints: { ...newRemoteForm.endpoints, stockBalancePath: e.target.value } })}
                        className="w-full mt-0.5 rounded-lg border border-slate-200 bg-white px-2 py-1 font-mono"
                      />
                    </div>
                    <div>
                      <span className="text-slate-500">Sales Audit Path</span>
                      <input
                        type="text"
                        value={newRemoteForm.endpoints.salesAuditPath}
                        onChange={(e) => setNewRemoteForm({ ...newRemoteForm, endpoints: { ...newRemoteForm.endpoints, salesAuditPath: e.target.value } })}
                        className="w-full mt-0.5 rounded-lg border border-slate-200 bg-white px-2 py-1 font-mono"
                      />
                    </div>
                    <div>
                      <span className="text-slate-500">Health / Ping Path</span>
                      <input
                        type="text"
                        value={newRemoteForm.endpoints.healthPath}
                        onChange={(e) => setNewRemoteForm({ ...newRemoteForm, endpoints: { ...newRemoteForm.endpoints, healthPath: e.target.value } })}
                        className="w-full mt-0.5 rounded-lg border border-slate-200 bg-white px-2 py-1 font-mono"
                      />
                    </div>
                    <div>
                      <span className="text-slate-500">Transactions Path</span>
                      <input
                        type="text"
                        value={newRemoteForm.endpoints.transactionsPath}
                        onChange={(e) => setNewRemoteForm({ ...newRemoteForm, endpoints: { ...newRemoteForm.endpoints, transactionsPath: e.target.value } })}
                        className="w-full mt-0.5 rounded-lg border border-slate-200 bg-white px-2 py-1 font-mono"
                      />
                    </div>
                    <div>
                      <span className="text-slate-500">Push Snapshot Path</span>
                      <input
                        type="text"
                        value={newRemoteForm.endpoints.pushPath}
                        onChange={(e) => setNewRemoteForm({ ...newRemoteForm, endpoints: { ...newRemoteForm.endpoints, pushPath: e.target.value } })}
                        className="w-full mt-0.5 rounded-lg border border-slate-200 bg-white px-2 py-1 font-mono"
                      />
                    </div>
                  </div>
                </div>

                <Button type="submit" disabled={creatingRemote} className="w-full">
                  {creatingRemote ? <Loader2 size={14} className="animate-spin" /> : <Plus size={14} />}
                  <span>Save Remote ERP Connection</span>
                </Button>
              </form>
            </Card>

            {/* Saved Connections + Audit Cross-Check Controls */}
            <div className="lg:col-span-7 space-y-4">
              <Card>
                <div className="flex flex-wrap items-center justify-between gap-2 mb-3">
                  <h3 className="text-sm font-black text-slate-900">Remote ERP Sync &amp; Cross-Check Scope</h3>
                  <div className="flex flex-wrap items-center gap-2 text-xs">
                    <DateRangeDropdown
                      from={reconcileDates.from}
                      to={reconcileDates.to}
                      align="right"
                      compact
                      onChange={({ from: nf, to: nt }) =>
                        setReconcileDates((prev) => ({ ...prev, from: nf, to: nt }))
                      }
                    />
                    <SearchableSelect
                      value={reconcileDates.mode}
                      onChange={(e) => setReconcileDates({ ...reconcileDates, mode: e.target.value })}
                      className="rounded-lg border border-slate-200 px-2 py-1 text-xs bg-white font-semibold"
                    >
                      <option value="both">Stock + Sales Audit</option>
                      <option value="stock">Stock Balance Only</option>
                      <option value="sales_audit">Sales Audit Only</option>
                    </SearchableSelect>
                  </div>
                </div>

                {remoteConns.length === 0 ? (
                  <div className="py-10 text-center text-xs text-slate-400">
                    No remote ERP connections added yet. Configure one on the left to test connectivity, cross-check stock balances &amp; sales audits, or push local snapshots.
                  </div>
                ) : (
                  <div className="space-y-3">
                    {remoteConns.map((conn) => {
                      const busy = remoteActionId === conn._id;
                      return (
                        <div key={conn._id} className="rounded-xl border border-slate-200 p-3.5 space-y-2.5">
                          <div className="flex flex-wrap items-start justify-between gap-2">
                            <div>
                              <div className="flex items-center gap-2">
                                <span className="text-sm font-black text-slate-900">{conn.name}</span>
                                <span className="text-[10px] font-bold uppercase px-2 py-0.5 rounded bg-slate-100 text-slate-700">
                                  {conn.erpType}
                                </span>
                                <span
                                  className={`text-[10px] font-bold px-2 py-0.5 rounded-full ${
                                    conn.lastSyncStatus === 'success'
                                      ? 'bg-emerald-100 text-emerald-800'
                                      : conn.lastSyncStatus === 'failed'
                                      ? 'bg-rose-100 text-rose-800'
                                      : conn.lastSyncStatus === 'partial'
                                      ? 'bg-amber-100 text-amber-800'
                                      : 'bg-slate-100 text-slate-600'
                                  }`}
                                >
                                  {conn.lastSyncStatus || 'never'}
                                </span>
                              </div>
                              <div className="font-mono text-[11px] text-indigo-700 mt-0.5">{conn.baseUrl}</div>
                            </div>

                            <div className="flex flex-wrap items-center gap-1.5">
                              <Button
                                variant="ghost"
                                onClick={() => handleTestRemoteConn(conn._id)}
                                disabled={busy}
                                className="text-xs py-1 px-2.5 border border-slate-200"
                              >
                                {busy ? <Loader2 size={12} className="animate-spin" /> : <Activity size={12} />}
                                <span>Test</span>
                              </Button>
                              <Button
                                onClick={() => handleFetchAndSyncRemote(conn._id)}
                                disabled={busy}
                                className="text-xs py-1 px-2.5 bg-indigo-600 hover:bg-indigo-700 text-white"
                              >
                                {busy ? <Loader2 size={12} className="animate-spin" /> : <RefreshCw size={12} />}
                                <span>Fetch &amp; Sync</span>
                              </Button>
                              <Button
                                variant="ghost"
                                onClick={() => handleReconcileRemote(conn._id)}
                                disabled={busy}
                                className="text-xs py-1 px-2.5 border border-slate-200"
                              >
                                {busy ? <Loader2 size={12} className="animate-spin" /> : <ShieldCheck size={12} />}
                                <span>Audit &amp; Reconcile</span>
                              </Button>
                              <Button
                                variant="brass"
                                onClick={() => handlePushSnapshot(conn._id)}
                                disabled={busy}
                                className="text-xs py-1 px-2.5"
                              >
                                <Send size={12} />
                                <span>Push Snapshot</span>
                              </Button>
                              <button
                                type="button"
                                onClick={() => handleDeleteRemoteConn(conn._id)}
                                className="p-1.5 rounded-lg border border-rose-200 bg-rose-50 text-rose-600 hover:bg-rose-100"
                                title="Delete Connection"
                              >
                                <Trash2 size={13} />
                              </button>
                            </div>
                          </div>

                          {conn.lastSyncMessage && (
                            <div className="text-[11px] text-slate-600 bg-slate-50 rounded-lg px-2.5 py-1.5 flex items-center justify-between">
                              <span>{conn.lastSyncMessage}</span>
                              {conn.lastSyncAt && (
                                <span className="text-[10px] text-slate-400">
                                  {new Date(conn.lastSyncAt).toLocaleString()}
                                </span>
                              )}
                            </div>
                          )}
                        </div>
                      );
                    })}
                  </div>
                )}
              </Card>
            </div>
          </div>

          {/* Fetched Transactions, Item Code Alignment & Whole Stock Value Panel */}
          {fetchSyncResult && (
            <Card className="border-emerald-200 space-y-4">
              <div className="flex flex-wrap items-center justify-between gap-2">
                <h3 className="text-sm font-black text-slate-900 flex items-center gap-2">
                  <RefreshCw size={16} className="text-emerald-600" />
                  Synced Transactions, Item Codes &amp; Whole Stock Value: {fetchSyncResult.connectionName}
                </h3>
                <span className="text-xs font-mono text-indigo-700">
                  {fetchSyncResult.baseUrl} · {fetchSyncResult.durationMs}ms
                </span>
              </div>

              <div className="grid grid-cols-2 sm:grid-cols-4 gap-3 text-xs">
                <div className="bg-slate-50 border border-slate-200 rounded-xl p-3">
                  <div className="text-[10px] font-bold uppercase text-slate-500">Our Whole Stock Value</div>
                  <div className="text-sm font-black text-slate-900 font-mono mt-0.5">
                    {Number(fetchSyncResult.wholeStockValue?.localAfter || 0).toLocaleString()}
                  </div>
                </div>
                <div className="bg-blue-50 border border-blue-200 rounded-xl p-3">
                  <div className="text-[10px] font-bold uppercase text-blue-700">Remote Whole Stock Value</div>
                  <div className="text-sm font-black text-blue-900 font-mono mt-0.5">
                    {Number(fetchSyncResult.wholeStockValue?.remoteReported || 0).toLocaleString()}
                  </div>
                </div>
                <div className="bg-emerald-50 border border-emerald-200 rounded-xl p-3">
                  <div className="text-[10px] font-bold uppercase text-emerald-700">Matched Item Codes</div>
                  <div className="text-sm font-black text-emerald-900 font-mono mt-0.5">
                    {fetchSyncResult.wholeStockValue?.matchedItemCodesCount || 0} / {fetchSyncResult.wholeStockValue?.totalRemoteItems || 0}
                  </div>
                </div>
                <div className="bg-indigo-50 border border-indigo-200 rounded-xl p-3">
                  <div className="text-[10px] font-bold uppercase text-indigo-700">Fetched / Imported Txns</div>
                  <div className="text-sm font-black text-indigo-900 font-mono mt-0.5">
                    {fetchSyncResult.transactions?.fetchedCount || 0} ({fetchSyncResult.transactions?.importedCount || 0} new)
                  </div>
                </div>
              </div>

              {fetchSyncResult.matchedItems?.length > 0 && (
                <div className="max-h-60 overflow-auto border border-slate-200 rounded-xl">
                  <table className="w-full text-[11px] text-left">
                    <thead className="bg-slate-100 text-slate-700 font-bold sticky top-0">
                      <tr>
                        <th className="p-2">Item Code</th>
                        <th className="p-2">Item Name</th>
                        <th className="p-2 text-right">Our Qty</th>
                        <th className="p-2 text-right">Remote Qty</th>
                        <th className="p-2 text-right">Our Value</th>
                        <th className="p-2 text-right">Remote Value</th>
                      </tr>
                    </thead>
                    <tbody className="divide-y divide-slate-100">
                      {fetchSyncResult.matchedItems.map((it, i) => (
                        <tr key={i}>
                          <td className="p-2 font-mono font-bold text-indigo-700">{it.itemCode || '—'}</td>
                          <td className="p-2 font-medium">{it.itemName}</td>
                          <td className="p-2 text-right font-mono">{it.localQty}</td>
                          <td className="p-2 text-right font-mono">{it.remoteQty}</td>
                          <td className="p-2 text-right font-mono font-bold">{it.localStockValue?.toLocaleString()}</td>
                          <td className="p-2 text-right font-mono font-bold text-blue-700">{it.remoteStockValue?.toLocaleString()}</td>
                        </tr>
                      ))}
                    </tbody>
                  </table>
                </div>
              )}

              {fetchSyncResult.transactions?.recentSynced?.length > 0 && (
                <div className="max-h-60 overflow-auto border border-slate-200 rounded-xl">
                  <table className="w-full text-[11px] text-left">
                    <thead className="bg-slate-100 text-slate-700 font-bold sticky top-0">
                      <tr>
                        <th className="p-2">Voucher No</th>
                        <th className="p-2">Type</th>
                        <th className="p-2">Matched Item Codes</th>
                        <th className="p-2 text-right">Amount</th>
                        <th className="p-2">Sync Status</th>
                      </tr>
                    </thead>
                    <tbody className="divide-y divide-slate-100">
                      {fetchSyncResult.transactions.recentSynced.map((tx, i) => (
                        <tr key={i}>
                          <td className="p-2 font-mono font-bold">{tx.voucherNo}</td>
                          <td className="p-2 uppercase text-[10px] font-bold">{tx.voucherType}</td>
                          <td className="p-2 font-mono text-indigo-700">{(tx.itemCodes || []).join(', ') || '—'}</td>
                          <td className="p-2 text-right font-mono font-bold">{Number(tx.totalAmount || 0).toLocaleString()}</td>
                          <td className="p-2">
                            <span className={`px-2 py-0.5 rounded-full text-[10px] font-bold ${
                              tx.syncStatus === 'imported'
                                ? 'bg-emerald-100 text-emerald-800'
                                : 'bg-slate-100 text-slate-600'
                            }`}>
                              {tx.syncStatus}
                            </span>
                          </td>
                        </tr>
                      ))}
                    </tbody>
                  </table>
                </div>
              )}
            </Card>
          )}

          {/* Reconciliation Results Panel */}
          {reconcileResult && (
            <Card className="border-indigo-200">
              <div className="flex items-center justify-between mb-3">
                <h3 className="text-sm font-black text-slate-900 flex items-center gap-2">
                  <ShieldCheck size={17} className="text-indigo-600" />
                  Cross-ERP Reconciliation Result: {reconcileResult.connectionName}
                </h3>
                <span className="text-xs text-slate-500">
                  Checked {new Date(reconcileResult.checkedAt).toLocaleString()}
                </span>
              </div>

              {reconcileResult.errors?.length > 0 && (
                <div className="mb-3 rounded-xl bg-rose-50 border border-rose-200 p-3 text-xs text-rose-800">
                  {reconcileResult.errors.map((err, i) => (
                    <div key={i} className="flex items-center gap-1.5">
                      <AlertTriangle size={13} /> {err}
                    </div>
                  ))}
                </div>
              )}

              <div className="grid grid-cols-1 md:grid-cols-2 gap-4">
                {reconcileResult.stockComparison && (
                  <div className="rounded-xl border border-slate-200 p-3.5 space-y-2">
                    <h4 className="text-xs font-black uppercase tracking-wider text-slate-700">
                      Stock Balance Audit
                    </h4>
                    <div className="grid grid-cols-4 gap-2 text-center text-xs">
                      <div className="bg-slate-50 rounded-lg p-2">
                        <div className="text-[10px] text-slate-500">Local</div>
                        <div className="font-black">{reconcileResult.stockComparison.localCount}</div>
                      </div>
                      <div className="bg-emerald-50 rounded-lg p-2">
                        <div className="text-[10px] text-emerald-700">Matched</div>
                        <div className="font-black text-emerald-800">{reconcileResult.stockComparison.matchedCount}</div>
                      </div>
                      <div className="bg-amber-50 rounded-lg p-2">
                        <div className="text-[10px] text-amber-700">Variances</div>
                        <div className="font-black text-amber-800">{reconcileResult.stockComparison.varianceCount}</div>
                      </div>
                      <div className="bg-rose-50 rounded-lg p-2">
                        <div className="text-[10px] text-rose-700">Missing Remote</div>
                        <div className="font-black text-rose-800">{reconcileResult.stockComparison.missingInRemote}</div>
                      </div>
                    </div>
                    {reconcileResult.stockComparison.variances?.length > 0 && (
                      <div className="max-h-56 overflow-auto border border-slate-200 rounded-lg">
                        <table className="w-full text-[11px] text-left">
                          <thead className="bg-slate-100 text-slate-700 font-bold sticky top-0">
                            <tr>
                              <th className="p-2">Item</th>
                              <th className="p-2 text-right">Local</th>
                              <th className="p-2 text-right">Remote</th>
                              <th className="p-2 text-right">Diff</th>
                            </tr>
                          </thead>
                          <tbody className="divide-y divide-slate-100">
                            {reconcileResult.stockComparison.variances.map((v, i) => (
                              <tr key={i}>
                                <td className="p-2 font-medium">{v.itemCode ? `${v.itemCode} · ` : ''}{v.itemName}</td>
                                <td className="p-2 text-right font-mono">{v.localQty}</td>
                                <td className="p-2 text-right font-mono">{v.remoteQty ?? '—'}</td>
                                <td className="p-2 text-right font-mono font-bold text-rose-600">{v.difference}</td>
                              </tr>
                            ))}
                          </tbody>
                        </table>
                      </div>
                    )}
                  </div>
                )}

                {reconcileResult.salesAuditComparison && (
                  <div className="rounded-xl border border-slate-200 p-3.5 space-y-2">
                    <h4 className="text-xs font-black uppercase tracking-wider text-slate-700">
                      Sales Audit Comparison
                    </h4>
                    <div className="grid grid-cols-3 gap-2 text-center text-xs">
                      <div className="bg-slate-50 rounded-lg p-2">
                        <div className="text-[10px] text-slate-500">Local Sales</div>
                        <div className="font-black font-mono">{reconcileResult.salesAuditComparison.localTotalSales?.toLocaleString()}</div>
                      </div>
                      <div className="bg-blue-50 rounded-lg p-2">
                        <div className="text-[10px] text-blue-700">Remote Sales</div>
                        <div className="font-black font-mono text-blue-800">{reconcileResult.salesAuditComparison.remoteTotalSales?.toLocaleString()}</div>
                      </div>
                      <div className="bg-amber-50 rounded-lg p-2">
                        <div className="text-[10px] text-amber-700">Total Variance</div>
                        <div className="font-black font-mono text-amber-800">{reconcileResult.salesAuditComparison.totalSalesVariance?.toLocaleString()}</div>
                      </div>
                    </div>
                    {reconcileResult.salesAuditComparison.discrepancies?.length > 0 && (
                      <div className="max-h-56 overflow-auto border border-slate-200 rounded-lg">
                        <table className="w-full text-[11px] text-left">
                          <thead className="bg-slate-100 text-slate-700 font-bold sticky top-0">
                            <tr>
                              <th className="p-2">Voucher No</th>
                              <th className="p-2 text-right">Local</th>
                              <th className="p-2 text-right">Remote</th>
                              <th className="p-2">Status</th>
                            </tr>
                          </thead>
                          <tbody className="divide-y divide-slate-100">
                            {reconcileResult.salesAuditComparison.discrepancies.map((d, i) => (
                              <tr key={i}>
                                <td className="p-2 font-mono font-bold">{d.voucherNo}</td>
                                <td className="p-2 text-right font-mono">{d.localAmount}</td>
                                <td className="p-2 text-right font-mono">{d.remoteAmount ?? '—'}</td>
                                <td className="p-2 text-rose-600 font-semibold">{d.status}</td>
                              </tr>
                            ))}
                          </tbody>
                        </table>
                      </div>
                    )}
                  </div>
                )}
              </div>
            </Card>
          )}
        </div>
      )}

      {/* ── TAB 5: INTEGRATION LOGS ───────────────────────────────────────── */}
      {activeTab === 'logs' && (
        <Card>
          <div className="flex flex-wrap items-center justify-between gap-3 mb-4">
            <h2 className="text-sm font-black text-slate-900">API Requests, Webhook Deliveries &amp; Sync Logs</h2>
            <div className="flex items-center gap-2">
              <SearchableSelect
                value={logDirectionFilter}
                onChange={(e) => setLogDirectionFilter(e.target.value)}
                className="rounded-xl border border-slate-200 px-3 py-1.5 text-xs font-semibold bg-white outline-none"
              >
                <option value="all">All Directions</option>
                <option value="inbound_api">Inbound External API</option>
                <option value="outbound_webhook">Outbound Webhooks</option>
                <option value="remote_sync">Remote ERP Sync</option>
              </SearchableSelect>
              <Button
                variant="danger"
                onClick={async () => {
                  if (!window.confirm('Clear integration log history?')) return;
                  await api.delete('/integrations/logs');
                  fetchAll();
                }}
                className="text-xs py-1.5 px-3"
              >
                <Trash2 size={13} /> Clear Logs
              </Button>
            </div>
          </div>

          {filteredLogs.length === 0 ? (
            <div className="py-12 text-center text-xs text-slate-400">
              No integration activity logged yet.
            </div>
          ) : (
            <div className="overflow-x-auto border border-slate-200 rounded-xl">
              <table className="w-full text-xs text-left">
                <thead className="bg-slate-50 text-slate-700 font-bold border-b border-slate-200">
                  <tr>
                    <th className="py-2.5 px-3">Time</th>
                    <th className="py-2.5 px-3">Direction</th>
                    <th className="py-2.5 px-3">Endpoint / Target</th>
                    <th className="py-2.5 px-3">Client / Key</th>
                    <th className="py-2.5 px-3 text-center">Status</th>
                    <th className="py-2.5 px-3 text-right">Records</th>
                    <th className="py-2.5 px-3 text-right">Latency</th>
                    <th className="py-2.5 px-3">Message</th>
                  </tr>
                </thead>
                <tbody className="divide-y divide-slate-100">
                  {filteredLogs.map((l) => (
                    <tr key={l._id} className="hover:bg-slate-50/70">
                      <td className="py-2 px-3 font-mono text-[11px] text-slate-500 whitespace-nowrap">
                        {new Date(l.createdAt).toLocaleString()}
                      </td>
                      <td className="py-2 px-3">
                        <span
                          className={`text-[10px] font-bold px-2 py-0.5 rounded-full ${
                            l.direction === 'inbound_api'
                              ? 'bg-indigo-100 text-indigo-800'
                              : l.direction === 'outbound_webhook'
                              ? 'bg-blue-100 text-blue-800'
                              : 'bg-emerald-100 text-emerald-800'
                          }`}
                        >
                          {l.direction}
                        </span>
                      </td>
                      <td className="py-2 px-3 font-mono text-[11px] text-slate-800 max-w-xs truncate" title={l.eventOrEndpoint}>
                        <span className="font-bold mr-1">{l.method}</span>
                        {l.eventOrEndpoint}
                      </td>
                      <td className="py-2 px-3 text-slate-700">{l.apiKeyName || l.connectionName || '—'}</td>
                      <td className="py-2 px-3 text-center">
                        <span
                          className={`font-mono text-[10px] font-bold px-2 py-0.5 rounded ${
                            l.success ? 'bg-emerald-100 text-emerald-800' : 'bg-rose-100 text-rose-800'
                          }`}
                        >
                          {l.statusCode || 'ERR'}
                        </span>
                      </td>
                      <td className="py-2 px-3 text-right font-mono">{l.recordsCount ?? 0}</td>
                      <td className="py-2 px-3 text-right font-mono text-slate-500">{l.durationMs}ms</td>
                      <td className="py-2 px-3 text-[11px] text-slate-600 max-w-xs truncate" title={l.message}>
                        {l.message || '—'}
                      </td>
                    </tr>
                  ))}
                </tbody>
              </table>
            </div>
          )}
        </Card>
      )}
    </div>
  );
}
