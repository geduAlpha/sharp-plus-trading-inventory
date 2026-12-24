import React, { useState, useEffect, useMemo, useCallback } from 'react';
import SearchableSelect from '../components/common/SearchableSelect';
import { useLocation, useNavigate, Link, useSearchParams } from 'react-router-dom';
import api from '../api/axios';
import { useAuth } from '../context/AuthContext';
import useLiveSync from '../hooks/useLiveSync';
import Button from '../components/ui/Button';
import Badge from '../components/ui/Badge';
import Modal from '../components/ui/Modal';
import WorkflowBadge from '../components/ui/WorkflowBadge';
import ThermalBillModal from '../components/sales/ThermalBillModal';
import ApproveModal from '../components/ui/ApproveModal';
import PrivilegeWarningModal from '../components/ui/PrivilegeWarningModal';
import VoidReasonModal from '../components/ui/VoidReasonModal';
import Pagination from '../components/ui/Pagination';
import AttachmentUploader, { AttachmentViewer } from '../components/ui/AttachmentUploader';
import DateRangeDropdown from '../components/common/DateRangeDropdown';
import {
  getLocalDateString,
  getStartOfMonthString,
  isDateInRange,
  formatDateTime,
} from '../utils/dateUtils';
import {
  ShoppingBag,
  CreditCard,
  RotateCcw,
  Shield,
  Lock,
  MapPin,
  Search,
  Filter,
  Plus,
  RefreshCw,
  Printer,
  Download,
  Eye,
  SlidersHorizontal,
  FileText,
  Calendar,
  CheckCircle,
  AlertCircle,
  Clock,
  User,
  Building,
  Monitor,
  Hash,
  ChevronDown,
  DollarSign,
  TrendingUp,
  Percent,
  X,
  Layers,
  ArrowRight,
  ShieldAlert,
  Check,
  CheckCheck,
  Ban,
  Trash2,
  HelpCircle,
  Truck,
  Compass,
  Paperclip,
  ShieldCheck,
  Pencil,
  ArrowUp,
  ArrowDown,
} from 'lucide-react';

const formatETB = (n) =>
  `ETB ${Number(n || 0).toLocaleString('en-US', {
    minimumFractionDigits: 2,
    maximumFractionDigits: 2,
  })}`;

export default function SalesMarketingSubsystem() {
  const { user, isDeveloper, isAdmin, can, canApprove, checkActionPrivilege } = useAuth();
  const location = useLocation();
  const navigate = useNavigate();
  const [searchParams, setSearchParams] = useSearchParams();

  // Determine active menu tab from URL route or default to cash-sales
  const activeTab = useMemo(() => {
    const path = location.pathname;
    if (path.includes('credit-sales') || path.includes('/sales/credit')) return 'credit-sales';
    if (path.includes('zeroing-voucher')) return 'zeroing-voucher';
    if (path.includes('security-report')) return 'security-report';
    if (path.includes('sales-closing')) return 'sales-closing';
    if (path.includes('sales-route-mapping')) return 'sales-route-mapping';
    return 'cash-sales';
  }, [location.pathname]);

  const handleTabChange = (tabKey) => {
    navigate(`/sub-system/sales-marketing/${tabKey}`);
  };

  // Data states
  const [transactions, setTransactions] = useState([]);
  const [loading, setLoading] = useState(true);
  const [error, setError] = useState(null);

  // Filter Bar States (matching ERP header shown in screenshot)
  const [filterVoucherCode, setFilterVoucherCode] = useState('');
  const [filterObjectState, setFilterObjectState] = useState('all');
  const [filterConsigneeUnit, setFilterConsigneeUnit] = useState('all');
  const [filterDevice, setFilterDevice] = useState('all');
  const [filterUser, setFilterUser] = useState('all');
  const [dateFrom, setDateFrom] = useState(() => getLocalDateString());
  const [dateTo, setDateTo] = useState(() => getLocalDateString());
  const [showOptions, setShowOptions] = useState(false);

  // Modals & Actions
  const [detailModalOpen, setDetailModalOpen] = useState(false);
  const [selectedVoucher, setSelectedVoucher] = useState(null);
  const [thermalModalOpen, setThermalModalOpen] = useState(false);
  const [selectedForPrint, setSelectedForPrint] = useState(null);
  const [attachmentModalOpen, setAttachmentModalOpen] = useState(false);
  const [attachmentTargetId, setAttachmentTargetId] = useState('');
  const [attachmentDraft, setAttachmentDraft] = useState([]);
  const [attachmentSaving, setAttachmentSaving] = useState(false);
  const [attachmentError, setAttachmentError] = useState('');
  const [detailAttachments, setDetailAttachments] = useState([]);
  const [detailEditAttachments, setDetailEditAttachments] = useState(false);

  // Workflow Approval Modal State
  const [approveOpen, setApproveOpen] = useState(false);
  const [approveTxn, setApproveTxn] = useState(null);
  const [approveAction, setApproveAction] = useState('approve');
  const [approveLoading, setApproveLoading] = useState(false);
  const [privWarning, setPrivWarning] = useState(null);
  const [approveError, setApproveError] = useState(null);

  // Bulk Selection & Void State (Cash Sales, Credit Sales, Zeroing Vouchers)
  const [selectedVoucherIds, setSelectedVoucherIds] = useState(new Set());
  const [voidPrompt, setVoidPrompt] = useState(null);
  const [voidLoading, setVoidLoading] = useState(false);

  // Credit Collection, Payment Status & Authorization Modal State
  const [collectModalOpen, setCollectModalOpen] = useState(false);
  const [collectTargetVoucher, setCollectTargetVoucher] = useState(null);
  const [collectTab, setCollectTab] = useState('collect'); // 'collect' | 'authorize'
  const [collectAmount, setCollectAmount] = useState('');
  const [collectMethod, setCollectMethod] = useState('Cash');
  const [collectRef, setCollectRef] = useState('');
  const [collectNote, setCollectNote] = useState('');
  const [collectStatusOverride, setCollectStatusOverride] = useState('auto'); // 'auto' | 'paid' | 'partial' | 'unpaid'
  const [collectAuthorizeStatus, setCollectAuthorizeStatus] = useState('partial');
  const [collectEditAmountPaid, setCollectEditAmountPaid] = useState('0');
  const [collectSettleFull, setCollectSettleFull] = useState(false);
  const [collectApproveVoucher, setCollectApproveVoucher] = useState(false);
  const [collectPassword, setCollectPassword] = useState('');
  const [collectAuthNote, setCollectAuthNote] = useState('');
  const [editingPaymentId, setEditingPaymentId] = useState(null);
  const [editingPaymentForm, setEditingPaymentForm] = useState({ amount: '', paymentMethod: 'Cash', reference: '', note: '' });
  const [collectLoading, setCollectLoading] = useState(false);
  const [collectError, setCollectError] = useState('');
  const [collectSuccess, setCollectSuccess] = useState('');

  // Auto-open voucher when redirected from a notification link (?voucher=...)
  const voucherQueryParam = searchParams.get('voucher');
  useEffect(() => {
    if (!voucherQueryParam || !transactions.length) return;
    const match = transactions.find(
      (t) => String(t.voucherNo || '').toLowerCase() === voucherQueryParam.toLowerCase()
    );
    if (match) {
      setSelectedVoucher(match);
      setDetailModalOpen(true);
      setSearchParams((prev) => {
        const next = new URLSearchParams(prev);
        next.delete('voucher');
        return next;
      }, { replace: true });
    }
  }, [voucherQueryParam, transactions, setSearchParams]);

  // Zeroing Voucher Creation Modal State
  const [zeroingModalOpen, setZeroingModalOpen] = useState(false);
  const [zeroingTargetId, setZeroingTargetId] = useState('');
  const [zeroingReason, setZeroingReason] = useState('Error in customer billing / item line correction');
  const [zeroingNotes, setZeroingNotes] = useState('');
  const [zeroingLoading, setZeroingLoading] = useState(false);
  const [zeroingError, setZeroingError] = useState('');

  // Sales Closing States
  const [closings, setClosings] = useState([]);
  const [unclosedStats, setUnclosedStats] = useState(null);
  const [closingModalOpen, setClosingModalOpen] = useState(false);
  const [closingOpeningCash, setClosingOpeningCash] = useState(0);
  const [closingCountedCash, setClosingCountedCash] = useState('');
  const [closingNotes, setClosingNotes] = useState('');
  const [closingLoading, setClosingLoading] = useState(false);

  // Sales Routes States
  const [salesRoutes, setSalesRoutes] = useState([]);
  const [routeWiseReport, setRouteWiseReport] = useState([]);
  const [newRouteModalOpen, setNewRouteModalOpen] = useState(false);
  const [routeForm, setRouteForm] = useState({ code: '', name: '', zone: 'Central', assignedRep: '', repPhone: '', vehicleNo: '' });
  const [assignModalOpen, setAssignModalOpen] = useState(false);
  const [availableCustomers, setAvailableCustomers] = useState([]);
  const [selectedCustomerIds, setSelectedCustomerIds] = useState([]);
  const [targetRouteName, setTargetRouteName] = useState('');

  // Security Audit Report States
  const [securityLogs, setSecurityLogs] = useState([]);
  const [securitySummary, setSecuritySummary] = useState(null);
  const [selectedSecurityLogIds, setSelectedSecurityLogIds] = useState(new Set());
  const [voidingLogs, setVoidingLogs] = useState(false);
  const [securityLogMsg, setSecurityLogMsg] = useState('');

  // Customer Credit Ledger State
  const [creditLedger, setCreditLedger] = useState([]);

  // Pagination & Date Sorting States (Voucher tabs + Auxiliary subsystem tabs)
  const [page, setPage] = useState(1);
  const [pageSize, setPageSize] = useState(15);
  const [issueDateSortOrder, setIssueDateSortOrder] = useState('desc'); // 'desc' | 'asc'
  const [auxPage, setAuxPage] = useState(1);
  const [auxPageSize, setAuxPageSize] = useState(15);
  const [auxDateSortOrder, setAuxDateSortOrder] = useState('desc'); // 'desc' | 'asc'

  // Initialize date range defaults (today only)
  useEffect(() => {
    const today = getLocalDateString();
    setDateFrom(today);
    setDateTo(today);
  }, []);

  // Fetch Sales Transactions based on active module context
  const fetchTransactions = useCallback(async () => {
    setLoading(true);
    setError(null);
    try {
      const res = await api.get('/transactions', {
        params: {
          voucherType: 'sales', // Backend handles cash_sale, credit_sale, zeroing, sales_import
        },
      });
      const raw = Array.isArray(res.data) ? res.data : [];

      // Avoid duplicates
      const seen = new Set();
      const deduplicated = [];
      for (const t of raw) {
        if (!t) continue;
        const key = t._id ? String(t._id) : t.voucherNo;
        if (seen.has(key)) continue;
        seen.add(key);
        deduplicated.push(t);
      }

      setTransactions(deduplicated);
    } catch (err) {
      console.error('Failed to load transactions:', err);
      setError(err.response?.data?.message || 'Could not load sales transactions.');
    } finally {
      setLoading(false);
    }
  }, []);

  // Fetch Auxiliary Subsystem Data based on active tab
  const fetchAuxiliaryData = useCallback(async () => {
    if (activeTab === 'sales-closing') {
      try {
        const [resClosings, resStats] = await Promise.all([
          api.get('/sales-closing'),
          api.get('/sales-closing/unclosed-stats'),
        ]);
        setClosings(Array.isArray(resClosings.data) ? resClosings.data : []);
        setUnclosedStats(resStats.data || null);
      } catch (e) {
        console.warn('Failed to load sales closing data:', e);
      }
    } else if (activeTab === 'sales-route-mapping') {
      try {
        const [resRoutes, resReport, resCust] = await Promise.all([
          api.get('/sales-routes'),
          api.get('/sales-routes/report'),
          api.get('/customers'),
        ]);
        setSalesRoutes(Array.isArray(resRoutes.data) ? resRoutes.data : []);
        setRouteWiseReport(Array.isArray(resReport.data) ? resReport.data : []);
        setAvailableCustomers(Array.isArray(resCust.data) ? resCust.data : []);
      } catch (e) {
        console.warn('Failed to load routes data:', e);
      }
    } else if (activeTab === 'security-report') {
      try {
        const resSec = await api.get('/sales-security/report');
        const nextLogs = Array.isArray(resSec.data?.logs) ? resSec.data.logs : [];
        setSecurityLogs(nextLogs);
        setSecuritySummary(resSec.data?.summary || null);
        setSelectedSecurityLogIds((prev) => {
          if (!prev.size) return prev;
          const validIds = new Set(nextLogs.map((l) => String(l._id)));
          const filtered = new Set([...prev].filter((id) => validIds.has(id)));
          return filtered;
        });
      } catch (e) {
        console.warn('Failed to load security report:', e);
      }
    } else if (activeTab === 'credit-sales') {
      try {
        const resLedger = await api.get('/sales-security/credit-ledger');
        setCreditLedger(Array.isArray(resLedger.data) ? resLedger.data : []);
      } catch (e) {
        console.warn('Failed to load credit ledger:', e);
      }
    }
  }, [activeTab]);

  useEffect(() => {
    fetchTransactions();
    fetchAuxiliaryData();
  }, [fetchTransactions, fetchAuxiliaryData]);

  useLiveSync(['stocktransactions', 'salesclosings', 'salesroutes', 'customers'], () => {
    fetchTransactions();
    fetchAuxiliaryData();
  });

  // Distinct filter options extracted dynamically from live records
  const dynamicOptions = useMemo(() => {
    const units = new Set();
    const devices = new Set();
    const users = new Set();

    transactions.forEach((t) => {
      const u = t.consigneeUnit || t.storeLocation;
      if (u && u.trim()) units.add(u.trim());

      const d = t.deviceName || t.device;
      if (d && d.trim()) devices.add(d.trim());

      const usr = t.performedBy?.name || t.employeeName || t.createdByName;
      if (usr && usr.trim()) users.add(usr.trim());
    });

    return {
      units: Array.from(units).sort(),
      devices: Array.from(devices).sort(),
      users: Array.from(users).sort(),
    };
  }, [transactions]);

  // Filter transactions based on active menu and top filter controls
  const filteredList = useMemo(() => {
    let list = [...transactions];

    // Filter by Active Tab Type
    if (activeTab === 'cash-sales') {
      list = list.filter((t) => t.voucherType === 'cash_sale' || t.voucherType === 'cash_sales');
    } else if (activeTab === 'credit-sales') {
      list = list.filter((t) => t.voucherType === 'credit_sale' || t.voucherType === 'credit_sales');
    } else if (activeTab === 'zeroing-voucher') {
      list = list.filter((t) => t.voucherType === 'zeroing' || t.isZeroed);
    }

    // In Cash/Credit Sales Voucher attachment tabs, show performed/completed (approved/posted) and voided vouchers by default
    if (['cash-sales', 'credit-sales'].includes(activeTab) && filterObjectState === 'all') {
      list = list.filter(
        (t) =>
          !t.deletedAt &&
          ['approved', 'posted', 'voided'].includes((t.status || '').toLowerCase())
      );
    }

    // Filter by Voucher Code
    if (filterVoucherCode.trim()) {
      const q = filterVoucherCode.toLowerCase().trim();
      list = list.filter((t) => (t.voucherNo || '').toLowerCase().includes(q));
    }

    // Filter by ObjectState / Status
    if (filterObjectState !== 'all') {
      list = list.filter((t) => {
        const st = (t.status || 'pending').toLowerCase();
        if (filterObjectState === 'prepared') return st === 'pending';
        return st === filterObjectState.toLowerCase();
      });
    }

    // Filter by ConsigneeUnit
    if (filterConsigneeUnit !== 'all') {
      list = list.filter((t) => {
        const u = t.consigneeUnit || t.storeLocation || '';
        return u.trim() === filterConsigneeUnit.trim();
      });
    }

    // Filter by Device
    if (filterDevice !== 'all') {
      list = list.filter((t) => {
        const d = t.deviceName || t.device || '';
        return d.trim() === filterDevice.trim();
      });
    }

    // Filter by User
    if (filterUser !== 'all') {
      list = list.filter((t) => {
        const u = t.performedBy?.name || t.employeeName || t.createdByName || '';
        return u.trim() === filterUser.trim();
      });
    }

    // Filter by Date Range (exact timezone-aligned day boundaries)
    if (dateFrom || dateTo) {
      list = list.filter((t) => isDateInRange(t.date || t.createdAt, dateFrom, dateTo));
    }

    // Sort by Issued Date ascending or descending
    list.sort((a, b) => {
      const ta = new Date(a.date || a.createdAt || 0).getTime() || 0;
      const tb = new Date(b.date || b.createdAt || 0).getTime() || 0;
      return issueDateSortOrder === 'asc' ? ta - tb : tb - ta;
    });

    return list;
  }, [
    transactions,
    activeTab,
    filterVoucherCode,
    filterObjectState,
    filterConsigneeUnit,
    filterDevice,
    filterUser,
    dateFrom,
    dateTo,
    issueDateSortOrder,
  ]);

  // Reset date/filters to today's default date, pagination, and bulk selection when switching vouchers
  useEffect(() => {
    const today = getLocalDateString();
    setDateFrom(today);
    setDateTo(today);
    setFilterVoucherCode('');
    setFilterObjectState('all');
    setFilterConsigneeUnit('all');
    setFilterDevice('all');
    setFilterUser('all');
    setPage(1);
    setAuxPage(1);
    setSelectedVoucherIds(new Set());
  }, [activeTab]);

  useEffect(() => {
    setPage(1);
  }, [
    filterVoucherCode,
    filterObjectState,
    filterConsigneeUnit,
    filterDevice,
    filterUser,
    dateFrom,
    dateTo,
    issueDateSortOrder,
  ]);

  const totalVoucherPages = Math.max(1, Math.ceil(filteredList.length / pageSize));
  const safePage = Math.min(page, totalVoucherPages);
  const paginatedList = useMemo(
    () => filteredList.slice((safePage - 1) * pageSize, safePage * pageSize),
    [filteredList, safePage, pageSize]
  );

  const sortedSecurityLogs = useMemo(() => {
    const arr = [...securityLogs];
    arr.sort((a, b) => {
      const ta = new Date(a.createdAt || 0).getTime() || 0;
      const tb = new Date(b.createdAt || 0).getTime() || 0;
      return auxDateSortOrder === 'asc' ? ta - tb : tb - ta;
    });
    return arr;
  }, [securityLogs, auxDateSortOrder]);

  const paginatedSecurityLogs = useMemo(() => {
    const maxP = Math.max(1, Math.ceil(sortedSecurityLogs.length / auxPageSize));
    const p = Math.min(auxPage, maxP);
    return sortedSecurityLogs.slice((p - 1) * auxPageSize, p * auxPageSize);
  }, [sortedSecurityLogs, auxPage, auxPageSize]);

  const sortedClosings = useMemo(() => {
    const arr = [...closings];
    arr.sort((a, b) => {
      const ta = new Date(a.date || a.createdAt || 0).getTime() || 0;
      const tb = new Date(b.date || b.createdAt || 0).getTime() || 0;
      return auxDateSortOrder === 'asc' ? ta - tb : tb - ta;
    });
    return arr;
  }, [closings, auxDateSortOrder]);

  const paginatedClosings = useMemo(() => {
    const maxP = Math.max(1, Math.ceil(sortedClosings.length / auxPageSize));
    const p = Math.min(auxPage, maxP);
    return sortedClosings.slice((p - 1) * auxPageSize, p * auxPageSize);
  }, [sortedClosings, auxPage, auxPageSize]);

  const paginatedRoutes = useMemo(() => {
    const maxP = Math.max(1, Math.ceil(routeWiseReport.length / auxPageSize));
    const p = Math.min(auxPage, maxP);
    return routeWiseReport.slice((p - 1) * auxPageSize, p * auxPageSize);
  }, [routeWiseReport, auxPage, auxPageSize]);

  // Prune selection if filtered rows change
  useEffect(() => {
    if (!selectedVoucherIds.size) return;
    const validIds = new Set(filteredList.map((r) => String(r._id)));
    setSelectedVoucherIds((prev) => {
      const next = new Set([...prev].filter((id) => validIds.has(String(id))));
      return next.size === prev.size ? prev : next;
    });
  }, [filteredList, selectedVoucherIds.size]);

  const selectedVouchers = useMemo(
    () => filteredList.filter((r) => selectedVoucherIds.has(String(r._id))),
    [filteredList, selectedVoucherIds]
  );

  const allFilteredSelected =
    filteredList.length > 0 &&
    filteredList.every((r) => selectedVoucherIds.has(String(r._id)));

  const toggleSelectAllVouchers = (checked) => {
    const next = new Set(selectedVoucherIds);
    if (checked) {
      filteredList.forEach((r) => next.add(String(r._id)));
    } else {
      filteredList.forEach((r) => next.delete(String(r._id)));
    }
    setSelectedVoucherIds(next);
  };

  const toggleSelectVoucher = (id) => {
    const sid = String(id);
    setSelectedVoucherIds((prev) => {
      const next = new Set(prev);
      if (next.has(sid)) next.delete(sid);
      else next.add(sid);
      return next;
    });
  };

  const handleBulkVoidVouchers = () => {
    if (!selectedVouchers.length) return;
    const moduleKey = activeTab === 'credit-sales' ? 'creditSales' : 'cashSales';
    const priv = checkActionPrivilege('void', null, moduleKey);
    if (!priv.allowed) {
      setPrivWarning(priv);
      return;
    }
    const ids = selectedVouchers.map((r) => r._id);
    setVoidPrompt({
      ids,
      title: `Void ${ids.length} Selected Voucher(s)`,
      description: `Please enter your passkey and the reason why you are voiding ${ids.length} selected voucher(s). Stock will be reversed automatically.`,
    });
  };

  const confirmBulkVoidVouchers = async (reason, password) => {
    if (!voidPrompt?.ids?.length) return;
    setVoidLoading(true);
    try {
      await api.delete('/transactions/bulk', {
        data: { ids: voidPrompt.ids, reason, password },
      });
      setVoidPrompt(null);
      setSelectedVoucherIds(new Set());
      fetchTransactions();
    } catch (err) {
      setVoidPrompt(null);
      alert(err.response?.data?.message || 'Bulk void failed.');
    } finally {
      setVoidLoading(false);
    }
  };

  // Tab Breadcrumb & Title definitions
  const tabTitles = {
    'cash-sales': 'Documents - Cash Sales Voucher',
    'credit-sales': 'Documents - Credit Sales Voucher',
    'zeroing-voucher': 'Documents - Zeroing Voucher',
    'security-report': 'Security Report & User Activity Monitoring',
    'sales-closing': 'Sales Closing & Physical Reconciliation',
    'sales-route-mapping': 'Sales Route Mapping & Customer Assignment',
  };

  // Workflow Advance (Review, Approve, Post)
  const normalizeAttachments = (voucher) => {
    if (!voucher) return [];
    if (Array.isArray(voucher.attachments) && voucher.attachments.length > 0) {
      return voucher.attachments.filter((a) => a && a.url);
    }
    if (voucher.attachment) {
      return [{ url: voucher.attachment, name: 'Receipt', mimeType: 'image/jpeg', size: 0 }];
    }
    return [];
  };

  useEffect(() => {
    setDetailAttachments(normalizeAttachments(selectedVoucher));
    setDetailEditAttachments(false);
    setAttachmentError('');
  }, [selectedVoucher]);

  const openAttachmentModal = (voucher = null) => {
    const defaultVoucher = voucher || filteredList[0] || transactions[0] || null;
    setAttachmentTargetId(defaultVoucher?._id || '');
    setAttachmentDraft(normalizeAttachments(defaultVoucher));
    setAttachmentError('');
    setAttachmentModalOpen(true);
  };

  const handleSelectAttachmentVoucher = (voucherId) => {
    setAttachmentTargetId(voucherId);
    const match = transactions.find((t) => String(t._id) === String(voucherId)) || null;
    setAttachmentDraft(normalizeAttachments(match));
    setAttachmentError('');
  };

  const saveAttachmentsForVoucher = async (voucherId, filesList, onDone) => {
    if (!voucherId) {
      setAttachmentError('Select a performed voucher first.');
      return;
    }
    setAttachmentSaving(true);
    setAttachmentError('');
    try {
      const res = await api.put(`/transactions/${voucherId}/attachments`, {
        attachments: filesList,
      });
      const updated = res.data;
      setTransactions((prev) =>
        prev.map((t) => (String(t._id) === String(voucherId) ? { ...t, ...updated } : t))
      );
      if (selectedVoucher && String(selectedVoucher._id) === String(voucherId)) {
        setSelectedVoucher((prev) => (prev ? { ...prev, ...updated } : updated));
      }
      if (onDone) onDone(updated);
      fetchTransactions();
    } catch (err) {
      setAttachmentError(err.response?.data?.message || 'Failed to save voucher attachments.');
    } finally {
      setAttachmentSaving(false);
    }
  };

  const openApprove = (sale, action) => {
    const priv = checkActionPrivilege(action, sale, sale?.voucherType === 'credit_sale' ? 'creditSales' : 'cashSales');
    if (!priv.allowed) {
      setPrivWarning(priv);
      return;
    }
    setPrivWarning(null);
    setApproveTxn(sale);
    setApproveAction(action);
    setApproveError(null);
    setApproveOpen(true);
  };

  const handleAdvanceConfirm = async (password, note) => {
    if (!approveTxn) return;
    setApproveLoading(true);
    setApproveError(null);
    try {
      await api.post(`/transactions/${approveTxn._id}/advance`, {
        action: approveAction,
        password,
        note,
      });
      setApproveOpen(false);
      setApproveTxn(null);
      fetchTransactions();
    } catch (err) {
      console.error('Advance error:', err);
      setApproveError(err.response?.data?.message || 'Workflow advancement failed.');
    } finally {
      setApproveLoading(false);
    }
  };

  const handleToggleAllSecurityLogs = () => {
    if (!securityLogs.length) return;
    if (selectedSecurityLogIds.size === securityLogs.length) {
      setSelectedSecurityLogIds(new Set());
    } else {
      setSelectedSecurityLogIds(new Set(securityLogs.map((l) => String(l._id))));
    }
  };

  const handleToggleSecurityLog = (id) => {
    const sid = String(id);
    setSelectedSecurityLogIds((prev) => {
      const next = new Set(prev);
      if (next.has(sid)) next.delete(sid);
      else next.add(sid);
      return next;
    });
  };

  const handleVoidSecurityLogs = async (idsToVoid = null) => {
    const targetIds = Array.isArray(idsToVoid)
      ? idsToVoid
      : Array.from(selectedSecurityLogIds);
    if (!targetIds.length) return;

    const priv = checkActionPrivilege('void', null, 'salesMarketing');
    if (!priv.allowed) {
      setPrivWarning(priv);
      return;
    }

    const ok = window.confirm(
      `Void ${targetIds.length} selected security audit log entry(s)?\nVoided logs will be removed from the active audit view.`
    );
    if (!ok) return;

    setVoidingLogs(true);
    setSecurityLogMsg('');
    try {
      const res = await api.post('/sales-security/logs/void', {
        ids: targetIds,
        reason: `Voided from Security Report by ${user?.name || user?.role}`,
      });
      setSelectedSecurityLogIds(new Set());
      setSecurityLogMsg(res.data?.message || `${targetIds.length} security audit log(s) voided.`);
      setTimeout(() => setSecurityLogMsg(''), 5000);
      fetchAuxiliaryData();
    } catch (err) {
      const msg = err.response?.data?.message || 'Failed to void security audit logs.';
      setPrivWarning({
        title: err.response?.status === 403 ? 'No Privilege — Void Denied' : 'Void Logs Failed',
        actionLabel: 'Void Security Audit Logs',
        privilegeKey: 'voidTransactions',
        message: msg,
      });
    } finally {
      setVoidingLogs(false);
    }
  };

  const openCreditCollectionModal = (voucher, initialTab = 'collect') => {
    if (!voucher) return;
    const grand = Number(voucher.totalRevenue || voucher.grandTotal || voucher.totalAmount || 0);
    const paid = Number(voucher.amountPaid || 0);
    const unpaid = Math.max(0, Math.round((grand - paid) * 100) / 100);
    const curPayStatus = voucher.paymentStatus || (unpaid <= 0.01 && grand > 0 ? 'paid' : (paid > 0 ? 'partial' : 'unpaid'));

    setCollectTargetVoucher(voucher);
    setCollectTab(unpaid <= 0.01 && initialTab === 'collect' ? 'authorize' : initialTab);
    setCollectAmount(unpaid > 0 ? String(unpaid) : '');
    setCollectMethod('Cash');
    setCollectRef('');
    setCollectNote('');
    setCollectStatusOverride('auto');
    setCollectAuthorizeStatus(curPayStatus);
    setCollectEditAmountPaid(String(paid));
    setCollectSettleFull(false);
    setCollectApproveVoucher(['pending', 'checked'].includes(voucher.status));
    setCollectPassword('');
    setCollectAuthNote(voucher.paymentAuthorizationNote || '');
    setEditingPaymentId(null);
    setCollectError('');
    setCollectSuccess('');
    setCollectModalOpen(true);
  };

  // Submit Credit Collection
  const handleSubmitCollection = async (e) => {
    e.preventDefault();
    if (!collectTargetVoucher || !collectAmount) return;

    if (collectStatusOverride !== 'auto' || collectApproveVoucher) {
      const priv = checkActionPrivilege('approve', collectTargetVoucher, 'creditSales');
      if (!priv.allowed && !can('creditSales', 'edit')) {
        setPrivWarning(priv);
        return;
      }
    }

    setCollectLoading(true);
    setCollectError('');
    setCollectSuccess('');
    try {
      const res = await api.post('/sales-security/collect-credit', {
        voucherId: collectTargetVoucher._id,
        amount: Number(collectAmount),
        paymentMethod: collectMethod,
        reference: collectRef,
        note: collectNote,
        ...(collectStatusOverride !== 'auto' ? { paymentStatus: collectStatusOverride, authorizeApproval: true } : {}),
        ...(collectApproveVoucher ? { approveVoucher: true, authorizeApproval: true } : {}),
        ...(collectPassword ? { password: collectPassword } : {}),
      });
      const updated = res.data?.voucher;
      if (updated) {
        setCollectTargetVoucher(updated);
        setCollectEditAmountPaid(String(updated.amountPaid || 0));
        setCollectAuthorizeStatus(updated.paymentStatus || 'partial');
        const g = Number(updated.totalRevenue || updated.grandTotal || updated.totalAmount || 0);
        const rem = Math.max(0, Math.round((g - (updated.amountPaid || 0)) * 100) / 100);
        setCollectAmount(rem > 0 ? String(rem) : '');
      }
      setCollectSuccess(res.data?.message || 'Credit collection recorded.');
      setCollectRef('');
      setCollectNote('');
      setCollectPassword('');
      fetchTransactions();
      fetchAuxiliaryData();
    } catch (err) {
      setCollectError(err.response?.data?.message || 'Failed to record credit collection.');
    } finally {
      setCollectLoading(false);
    }
  };

  // Edit / Authorize Credit Payment Status & Voucher Approval
  const handleAuthorizeCreditPayment = async (e) => {
    e.preventDefault();
    if (!collectTargetVoucher) return;

    const priv = checkActionPrivilege('approve', collectTargetVoucher, 'creditSales');
    if (!priv.allowed && !can('creditSales', 'edit')) {
      setPrivWarning(priv);
      return;
    }

    setCollectLoading(true);
    setCollectError('');
    setCollectSuccess('');
    try {
      const res = await api.put(`/sales-security/collect-credit/${collectTargetVoucher._id}`, {
        paymentStatus: collectAuthorizeStatus,
        amountPaid: collectSettleFull ? undefined : Number(collectEditAmountPaid || 0),
        settleFullBalance: collectSettleFull,
        authorizationNote: collectAuthNote,
        approveVoucher: collectApproveVoucher,
        ...(collectPassword ? { password: collectPassword } : {}),
      });
      const updated = res.data?.voucher;
      if (updated) {
        setCollectTargetVoucher(updated);
        setCollectEditAmountPaid(String(updated.amountPaid || 0));
        setCollectAuthorizeStatus(updated.paymentStatus || 'unpaid');
        setCollectApproveVoucher(['pending', 'checked'].includes(updated.status));
        if (selectedVoucher && String(selectedVoucher._id) === String(updated._id)) {
          setSelectedVoucher(updated);
        }
      }
      setCollectSettleFull(false);
      setCollectPassword('');
      setCollectSuccess(res.data?.message || 'Credit payment status authorized.');
      fetchTransactions();
      fetchAuxiliaryData();
    } catch (err) {
      setCollectError(err.response?.data?.message || 'Failed to authorize credit payment status.');
    } finally {
      setCollectLoading(false);
    }
  };

  // Edit or Delete Individual Payment Line
  const handleSavePaymentEntry = async (paymentId) => {
    if (!collectTargetVoucher || !paymentId) return;
    const priv = checkActionPrivilege('approve', collectTargetVoucher, 'creditSales');
    if (!priv.allowed && !can('creditSales', 'edit')) {
      setPrivWarning(priv);
      return;
    }
    setCollectLoading(true);
    setCollectError('');
    setCollectSuccess('');
    try {
      const res = await api.put(`/sales-security/collect-credit/${collectTargetVoucher._id}`, {
        editPaymentId: paymentId,
        editAmount: Number(editingPaymentForm.amount),
        editPaymentMethod: editingPaymentForm.paymentMethod,
        editReference: editingPaymentForm.reference,
        editNote: editingPaymentForm.note,
      });
      const updated = res.data?.voucher;
      if (updated) {
        setCollectTargetVoucher(updated);
        setCollectEditAmountPaid(String(updated.amountPaid || 0));
        setCollectAuthorizeStatus(updated.paymentStatus || 'unpaid');
      }
      setEditingPaymentId(null);
      setCollectSuccess('Payment entry updated and balance recalculated.');
      fetchTransactions();
      fetchAuxiliaryData();
    } catch (err) {
      setCollectError(err.response?.data?.message || 'Failed to update payment entry.');
    } finally {
      setCollectLoading(false);
    }
  };

  const handleDeletePaymentEntry = async (paymentId) => {
    if (!collectTargetVoucher || !paymentId) return;
    const priv = checkActionPrivilege('approve', collectTargetVoucher, 'creditSales');
    if (!priv.allowed && !can('creditSales', 'edit')) {
      setPrivWarning(priv);
      return;
    }
    if (!window.confirm('Remove this collection payment entry and recalculate unpaid balance?')) return;
    setCollectLoading(true);
    setCollectError('');
    setCollectSuccess('');
    try {
      const res = await api.put(`/sales-security/collect-credit/${collectTargetVoucher._id}`, {
        deletePaymentId: paymentId,
      });
      const updated = res.data?.voucher;
      if (updated) {
        setCollectTargetVoucher(updated);
        setCollectEditAmountPaid(String(updated.amountPaid || 0));
        setCollectAuthorizeStatus(updated.paymentStatus || 'unpaid');
      }
      setCollectSuccess('Payment entry removed and balance recalculated.');
      fetchTransactions();
      fetchAuxiliaryData();
    } catch (err) {
      setCollectError(err.response?.data?.message || 'Failed to remove payment entry.');
    } finally {
      setCollectLoading(false);
    }
  };

  // Submit Zeroing Voucher
  const handleSubmitZeroing = async (e) => {
    e.preventDefault();
    if (!zeroingTargetId) return;
    setZeroingLoading(true);
    setZeroingError('');
    try {
      await api.post('/sales-security/zeroing', {
        targetVoucherId: zeroingTargetId,
        reason: zeroingReason,
        notes: zeroingNotes,
      });
      setZeroingModalOpen(false);
      setZeroingTargetId('');
      setZeroingNotes('');
      fetchTransactions();
      fetchAuxiliaryData();
    } catch (err) {
      setZeroingError(err.response?.data?.message || 'Failed to execute zeroing voucher.');
    } finally {
      setZeroingLoading(false);
    }
  };

  // Submit Sales Closing
  const handleSubmitClosing = async (e) => {
    e.preventDefault();
    setClosingLoading(true);
    try {
      await api.post('/sales-closing', {
        openingCash: Number(closingOpeningCash || 0),
        actualCashCounted: Number(closingCountedCash || 0),
        storeLocation: filterConsigneeUnit !== 'all' ? filterConsigneeUnit : 'Main Store',
        notes: closingNotes,
      });
      setClosingModalOpen(false);
      setClosingCountedCash('');
      setClosingNotes('');
      fetchAuxiliaryData();
      fetchTransactions();
    } catch (err) {
      alert(err.response?.data?.message || 'Failed to perform sales closing.');
    } finally {
      setClosingLoading(false);
    }
  };

  // Submit New Route
  const handleCreateRoute = async (e) => {
    e.preventDefault();
    if (!routeForm.code || !routeForm.name) return;
    try {
      await api.post('/sales-routes', routeForm);
      setNewRouteModalOpen(false);
      setRouteForm({ code: '', name: '', zone: 'Central', assignedRep: '', repPhone: '', vehicleNo: '' });
      fetchAuxiliaryData();
    } catch (err) {
      alert(err.response?.data?.message || 'Failed to create sales route.');
    }
  };

  // Submit Assign Customers to Route
  const handleAssignCustomers = async () => {
    if (selectedCustomerIds.length === 0 || !targetRouteName) return;
    try {
      await api.post('/sales-routes/assign-customers', {
        customerIds: selectedCustomerIds,
        routeName: targetRouteName,
      });
      setAssignModalOpen(false);
      setSelectedCustomerIds([]);
      setTargetRouteName('');
      fetchAuxiliaryData();
      fetchTransactions();
    } catch (err) {
      alert(err.response?.data?.message || 'Failed to assign customers to route.');
    }
  };

  // Export to Excel / CSV
  const handleExportCSV = (customRows = null) => {
    const rowsSource = Array.isArray(customRows) ? customRows : filteredList;
    if (rowsSource.length === 0) {
      alert('No sales vouchers available to export.');
      return;
    }

    const headers = [
      'Code',
      'Issued Date',
      'Grand Total (ETB)',
      'User Name',
      'Device Name',
      'Last State',
      'Sub Total (ETB)',
      'Fs Number',
      'VAT (ETB)',
      'MRC',
      'Customers',
      'TIN',
      'Items',
      'Route',
    ];

    const rows = rowsSource.map((t) => {
      const itemsList = Array.isArray(t.items) && t.items.length > 0
        ? t.items.map((i) => `${i.material?.name || 'Item'} (${i.quantity})`).join('; ')
        : `${t.material?.name || 'Item'} (${t.quantity || 1})`;
      const fs = t.fsNo || (t.fsNumber ? `FS-${String(t.fsNumber).padStart(6, '0')}` : '00000115');

      return [
        `"${t.voucherNo || ''}"`,
        `"${t.date ? new Date(t.date).toISOString() : ''}"`,
        Number(t.totalRevenue || t.totalAmount || 0).toFixed(2),
        `"${t.performedBy?.name || t.employeeName || 'System'}"`,
        `"${t.deviceName || 'DESKTOP-FH4JJQV'}"`,
        `"${t.status || 'Prepared'}"`,
        Number(t.subTotal || t.taxableAmount || (t.totalAmount - (t.vatAmount || 0)) || 0).toFixed(2),
        `"${fs}"`,
        Number(t.vatAmount || 0).toFixed(2),
        `"${t.mrc || 'FGK0014220'}"`,
        `"${t.customerName || t.customer?.name || 'Walk-in Customer'}"`,
        `"${t.tin || t.customerTin || '0010588655'}"`,
        `"${itemsList.replace(/"/g, '""')}"`,
        `"${t.assignedRoute || 'Default Route'}"`,
      ].join(',');
    });

    const csvContent = '\uFEFF' + [headers.join(','), ...rows].join('\r\n');
    const blob = new Blob([csvContent], { type: 'text/csv;charset=utf-8;' });
    const url = URL.createObjectURL(blob);
    const link = document.createElement('a');
    link.href = url;
    link.setAttribute('download', `${activeTab}_${getLocalDateString()}.csv`);
    document.body.appendChild(link);
    link.click();
    document.body.removeChild(link);
    URL.revokeObjectURL(url);
  };

  return (
    <div className="space-y-4 max-w-[1600px] mx-auto pb-16">
      {/* ── 1. Top Breadcrumb & Header Bar (Matching Screenshot) ── */}
      <div className="flex flex-col sm:flex-row sm:items-center justify-between gap-3 bg-white p-3.5 px-4 rounded-xl border border-slate-200/90 shadow-xs">
        <div className="flex items-center gap-2 text-xs text-slate-500 font-medium overflow-x-auto">
          <Link to="/" className="text-slate-700 hover:text-blue-600 font-semibold flex items-center gap-1">
            <span># Home</span>
          </Link>
          <span className="text-slate-300">&gt;</span>
          <span className="text-slate-700 font-semibold">Subsystems</span>
          <span className="text-slate-300">&gt;</span>
          <span className="text-blue-700 font-bold">{tabTitles[activeTab]}</span>
        </div>

        <div className="flex items-center gap-2 self-start sm:self-center">
          <div className="px-3 py-1 rounded-full bg-blue-50 border border-blue-200 text-blue-800 text-[11px] font-mono font-bold tracking-tight">
            DATE: {dateFrom ? dateFrom.replace(/-/g, '/') : '01/11/2026'} - {dateTo ? dateTo.replace(/-/g, '/') : '03/11/2026'}
          </div>
          <button
            type="button"
            onClick={() => window.print()}
            className="p-1.5 rounded-lg border border-slate-200 hover:bg-slate-50 text-slate-600 transition"
            title="Print Document"
          >
            <Printer size={15} />
          </button>
        </div>
      </div>

      {/* ── 2. Functional Menu Tab: shows only the active item selected from sidebar, no other sublists ── */}
      <div className="bg-white p-1.5 rounded-xl border border-slate-200/90 shadow-xs flex items-center gap-1 overflow-x-auto select-none">
        {[
          { key: 'cash-sales', label: 'Cash Sales Voucher', icon: ShoppingBag, color: 'emerald' },
          { key: 'credit-sales', label: 'Credit Sales Voucher', icon: CreditCard, color: 'blue' },
          { key: 'zeroing-voucher', label: 'Zeroing Voucher', icon: RotateCcw, color: 'purple' },
          { key: 'security-report', label: 'Security Report', icon: Shield, color: 'rose' },
          { key: 'sales-closing', label: 'Sales Closing', icon: Lock, color: 'amber' },
          { key: 'sales-route-mapping', label: 'Sales Route Mapping', icon: MapPin, color: 'indigo' },
        ].filter(t => t.key === activeTab).map((t) => {
          const Icon = t.icon;
          return (
            <button
              key={t.key}
              type="button"
              className="flex items-center gap-1.5 px-3 py-2 rounded-lg text-xs font-bold transition whitespace-nowrap bg-blue-600 text-white shadow-xs cursor-default"
            >
              <Icon size={14} className="text-white" />
              <span>{t.label}</span>
            </button>
          );
        })}
      </div>

      {/* ── 3. ERP Filter & Search Header Bar (Matches Standardised Grid Layout) ── */}
      <div className="grid grid-cols-1 lg:grid-cols-12 gap-3 items-stretch">
        {/* Left Action Tiles Box (New, Show, Option, Exports) */}
        <div className="lg:col-span-4 bg-white border border-slate-200/90 rounded-xl p-3 shadow-xs flex items-center justify-around gap-2">
          {/* "New" Action Tile (Attachment-only for Cash/Credit Sales; zeroing/closing/route on utility tabs) */}
          {activeTab !== 'security-report' && (
            <button
              type="button"
              onClick={() => {
                if (activeTab === 'zeroing-voucher') setZeroingModalOpen(true);
                else if (activeTab === 'sales-closing') setClosingModalOpen(true);
                else if (activeTab === 'sales-route-mapping') setNewRouteModalOpen(true);
                else openAttachmentModal();
              }}
              className="flex-1 flex flex-col items-center justify-center gap-1.5 py-2.5 px-2 rounded-xl border border-blue-200 bg-blue-50/70 hover:bg-blue-600 hover:text-white text-blue-700 transition duration-150 group shadow-xs active:scale-95"
              title={['cash-sales', 'credit-sales'].includes(activeTab) ? 'Add Voucher Attachment' : 'Create New'}
            >
              <span className="flex h-8 w-8 items-center justify-center rounded-lg bg-blue-100 text-blue-700 group-hover:bg-white group-hover:text-blue-600 transition shadow-xs">
                {['cash-sales', 'credit-sales'].includes(activeTab) ? (
                  <Paperclip size={16} strokeWidth={2.5} />
                ) : (
                  <Plus size={16} strokeWidth={2.5} />
                )}
              </span>
              <span className="text-xs font-bold tracking-tight">New</span>
            </button>
          )}

          {/* "Show" Action Tile */}
          <button
            type="button"
            onClick={() => {
              fetchTransactions();
              fetchAuxiliaryData();
            }}
            className="flex-1 flex flex-col items-center justify-center gap-1.5 py-2.5 px-2 rounded-xl border border-blue-600 bg-blue-600 hover:bg-blue-700 text-white transition duration-150 shadow-xs active:scale-95"
            title="Refresh & Show Transactions"
          >
            <span className="flex h-8 w-8 items-center justify-center rounded-lg bg-white/20 text-white transition shadow-xs">
              <Eye size={16} strokeWidth={2.5} />
            </span>
            <span className="text-xs font-bold tracking-tight">Show</span>
          </button>

          {/* "Option" Action Tile */}
          <button
            type="button"
            onClick={() => setShowOptions(!showOptions)}
            className={`flex-1 flex flex-col items-center justify-center gap-1.5 py-2.5 px-2 rounded-xl border transition duration-150 shadow-xs active:scale-95 ${
              showOptions
                ? 'bg-slate-200 border-slate-300 text-slate-900 ring-2 ring-slate-300'
                : 'border-slate-200 bg-slate-50 hover:bg-slate-100 text-slate-700'
            }`}
            title="Filter Options & Settings"
          >
            <span className="flex h-8 w-8 items-center justify-center rounded-lg bg-slate-200/80 text-slate-700 transition shadow-xs">
              <SlidersHorizontal size={16} strokeWidth={2.5} />
            </span>
            <span className="text-xs font-bold tracking-tight">Option</span>
          </button>

          {/* "Export" Action Tile */}
          <button
            type="button"
            onClick={() => handleExportCSV()}
            className="flex-1 flex flex-col items-center justify-center gap-1.5 py-2.5 px-2 rounded-xl border border-slate-200 bg-slate-50 hover:bg-slate-100 text-slate-700 transition duration-150 shadow-xs active:scale-95"
            title="Export CSV"
          >
            <span className="flex h-8 w-8 items-center justify-center rounded-lg bg-slate-200/80 text-slate-700 transition shadow-xs">
              <Download size={16} strokeWidth={2.5} />
            </span>
            <span className="text-xs font-bold tracking-tight">Export</span>
          </button>
        </div>

        {/* Right Filter Form Box */}
        <div className="lg:col-span-8 bg-white border border-slate-200/90 rounded-xl p-3 shadow-xs flex flex-col justify-center space-y-2.5">
          <div className="grid grid-cols-1 sm:grid-cols-2 md:grid-cols-3 gap-2.5">
            {/* Voucher Code */}
            <div>
              <input
                type="text"
                value={filterVoucherCode}
                onChange={(e) => setFilterVoucherCode(e.target.value)}
                placeholder="Voucher Code"
                className="w-full h-9 rounded-lg border border-slate-300 px-3 text-xs outline-none focus:border-blue-500 font-mono bg-white placeholder-slate-400 shadow-xs"
              />
            </div>

            {/* ConsigneeUnit / Store */}
            <div>
              <SearchableSelect
                value={filterConsigneeUnit}
                onChange={(e) => setFilterConsigneeUnit(e.target.value)}
                className="w-full h-9 rounded-lg border border-slate-300 px-2.5 text-xs outline-none focus:border-blue-500 bg-white text-slate-700 font-medium shadow-xs"
              >
                <option value="all">ConsigneeUnit</option>
                {dynamicOptions.units.map((u) => (
                  <option key={u} value={u}>
                    {u}
                  </option>
                ))}
              </SearchableSelect>
            </div>

            {/* ObjectState / Status */}
            <div>
              <SearchableSelect
                value={filterObjectState}
                onChange={(e) => setFilterObjectState(e.target.value)}
                className="w-full h-9 rounded-lg border border-slate-300 px-2.5 text-xs outline-none focus:border-blue-500 bg-white text-slate-700 font-medium shadow-xs"
              >
                <option value="all">ObjectState</option>
                <option value="prepared">Prepared</option>
                <option value="checked">Checked</option>
                <option value="approved">Approved</option>
                <option value="posted">Posted</option>
                <option value="voided">Voided</option>
              </SearchableSelect>
            </div>

            {/* Device */}
            <div>
              <SearchableSelect
                value={filterDevice}
                onChange={(e) => setFilterDevice(e.target.value)}
                className="w-full h-9 rounded-lg border border-slate-300 px-2.5 text-xs outline-none focus:border-blue-500 bg-white text-slate-700 font-medium shadow-xs"
              >
                <option value="all">Device</option>
                {dynamicOptions.devices.map((d) => (
                  <option key={d} value={d}>
                    {d}
                  </option>
                ))}
              </SearchableSelect>
            </div>

            {/* User */}
            <div>
              <SearchableSelect
                value={filterUser}
                onChange={(e) => setFilterUser(e.target.value)}
                className="w-full h-9 rounded-lg border border-slate-300 px-2.5 text-xs outline-none focus:border-blue-500 bg-white text-slate-700 font-medium shadow-xs"
              >
                <option value="all">User</option>
                {dynamicOptions.users.map((usr) => (
                  <option key={usr} value={usr}>
                    {usr}
                  </option>
                ))}
              </SearchableSelect>
            </div>

            {/* Unified Dropdown Date Range Filter */}
            <DateRangeDropdown
              from={dateFrom}
              to={dateTo}
              align="right"
              onChange={({ from: nf, to: nt }) => {
                setDateFrom(nf);
                setDateTo(nt);
              }}
              className="w-full"
            />
          </div>

          {/* Options Drawer when toggled */}
          {showOptions && (
            <div className="pt-2 border-t border-slate-100 flex flex-wrap items-center justify-between text-xs text-slate-600 gap-2">
              <span className="text-slate-400 text-[11px]">Select Filter / Choose secondary category for custom fields</span>
              <div className="flex items-center gap-2">
                <button
                  type="button"
                  onClick={() => {
                    setFilterVoucherCode('');
                    setFilterObjectState('all');
                    setFilterConsigneeUnit('all');
                    setFilterDevice('all');
                    setFilterUser('all');
                  }}
                  className="px-2.5 py-1 text-[11px] font-semibold text-slate-500 hover:text-slate-800 hover:bg-slate-100 rounded-md transition"
                >
                  Reset Filters
                </button>
              </div>
            </div>
          )}
        </div>
      </div>

      {/* ── 4. Main Document Workspace View ── */}

      {/* TAB 1, 2, 3: Voucher Data Grid (Cash Sales, Credit Sales, Zeroing) */}
      {['cash-sales', 'credit-sales', 'zeroing-voucher'].includes(activeTab) && (
        <div className="space-y-2.5">
          {selectedVouchers.length > 0 && (
            <div className="flex flex-wrap items-center justify-between gap-2 rounded-xl bg-blue-50 border border-blue-200 px-4 py-2 text-blue-900 text-xs font-semibold">
              <div className="flex items-center gap-2 flex-wrap">
                <span>{selectedVouchers.length} voucher(s) selected</span>
                <span className="text-blue-300">|</span>
                <span className="font-mono font-bold text-blue-950">
                  Total: {formatETB(selectedVouchers.reduce((s, r) => s + Number(r.totalRevenue || r.totalAmount || 0), 0))}
                </span>
              </div>
              <div className="flex items-center gap-2 flex-wrap">
                <button
                  type="button"
                  onClick={() => setSelectedVoucherIds(new Set())}
                  className="px-2.5 py-1 rounded-lg border border-blue-200 bg-white hover:bg-blue-50 text-blue-700 transition cursor-pointer"
                >
                  Clear Selection
                </button>
                <button
                  type="button"
                  onClick={() => handleExportCSV(selectedVouchers)}
                  className="px-3 py-1 rounded-lg border border-blue-300 bg-white hover:bg-blue-100 text-blue-800 font-bold transition flex items-center gap-1.5 shadow-xs cursor-pointer"
                >
                  <Download size={13} /> Export Selected ({selectedVouchers.length})
                </button>
                {(() => {
                  const moduleKey = activeTab === 'credit-sales' ? 'creditSales' : 'cashSales';
                  const voidPriv = checkActionPrivilege('void', null, moduleKey);
                  return (
                    <button
                      type="button"
                      onClick={handleBulkVoidVouchers}
                      title={voidPriv.allowed ? 'Void selected vouchers' : voidPriv.message}
                      className={`px-3 py-1 rounded-lg font-bold transition flex items-center gap-1.5 shadow-xs cursor-pointer ${
                        voidPriv.allowed
                          ? 'bg-rose-600 hover:bg-rose-700 text-white'
                          : 'bg-rose-50 text-rose-700 border border-dashed border-rose-300'
                      }`}
                    >
                      {voidPriv.allowed ? <Ban size={13} /> : <Lock size={12} />}
                      <span>Void Selected ({selectedVouchers.length})</span>
                    </button>
                  );
                })()}
              </div>
            </div>
          )}

          <div className="bg-white rounded-xl border border-slate-200/90 shadow-xs overflow-hidden flex flex-col justify-between min-h-[380px]">
          <div className="overflow-x-auto flex-1">
            <table className="w-full text-left text-xs border-collapse">
              <thead>
                <tr className="bg-slate-50/80 border-b border-slate-200 text-slate-600 font-bold text-[10.5px] uppercase tracking-wider select-none">
                  <th className="py-2.5 px-2.5 w-9 text-center">
                    <input
                      type="checkbox"
                      aria-label="Select all vouchers"
                      checked={allFilteredSelected}
                      onChange={(e) => toggleSelectAllVouchers(e.target.checked)}
                      className="h-3.5 w-3.5 rounded border-slate-300 text-blue-600 focus:ring-blue-500 cursor-pointer"
                    />
                  </th>
                  <th className="py-2.5 px-3 w-10 text-center">...</th>
                  <th className="py-2.5 px-3 whitespace-nowrap">Code</th>
                  <th className="py-2.5 px-3 whitespace-nowrap">
                    <button
                      type="button"
                      onClick={() => setIssueDateSortOrder((prev) => (prev === 'desc' ? 'asc' : 'desc'))}
                      className="inline-flex items-center gap-1 font-bold uppercase text-slate-700 hover:text-blue-700 transition cursor-pointer group"
                      title={issueDateSortOrder === 'desc' ? 'Sorted Descending (Newest first) — Click for Ascending' : 'Sorted Ascending (Oldest first) — Click for Descending'}
                    >
                      <span>Issued Date</span>
                      <span className="inline-flex items-center rounded bg-slate-200/70 group-hover:bg-blue-100 px-1 py-0.5">
                        <ArrowUp
                          size={11}
                          strokeWidth={2.5}
                          className={issueDateSortOrder === 'asc' ? 'text-blue-700' : 'text-slate-400'}
                        />
                        <ArrowDown
                          size={11}
                          strokeWidth={2.5}
                          className={issueDateSortOrder === 'desc' ? 'text-blue-700' : 'text-slate-400'}
                        />
                      </span>
                    </button>
                  </th>
                  <th className="py-2.5 px-3 text-right whitespace-nowrap">Grand Total</th>
                  <th className="py-2.5 px-3 whitespace-nowrap">User Name</th>
                  <th className="py-2.5 px-3 whitespace-nowrap">Device Name</th>
                  <th className="py-2.5 px-3 text-center whitespace-nowrap">Last State</th>
                  <th className="py-2.5 px-3 text-right whitespace-nowrap">Sub Total</th>
                  <th className="py-2.5 px-3 whitespace-nowrap">Fs Number</th>
                  <th className="py-2.5 px-3 text-right whitespace-nowrap">VAT</th>
                  <th className="py-2.5 px-3 whitespace-nowrap">MRC</th>
                  <th className="py-2.5 px-3 whitespace-nowrap">Customers</th>
                  <th className="py-2.5 px-3 whitespace-nowrap">TIN</th>
                  <th className="py-2.5 px-3 whitespace-nowrap">Items</th>
                  {activeTab === 'credit-sales' && <th className="py-2.5 px-3 text-center whitespace-nowrap">Collections</th>}
                  <th className="py-2.5 px-3 text-center whitespace-nowrap">Attachment</th>
                  <th className="py-2.5 px-3 text-center whitespace-nowrap">Action</th>
                </tr>
              </thead>
              <tbody className="divide-y divide-slate-100 font-mono text-[11px]">
                {loading ? (
                  <tr>
                    <td colSpan={activeTab === 'credit-sales' ? 18 : 17} className="py-12 text-center text-slate-400 font-sans">
                      <RefreshCw size={24} className="animate-spin mx-auto mb-2 text-blue-500" />
                      <span>Loading documents...</span>
                    </td>
                  </tr>
                ) : filteredList.length === 0 ? (
                  <tr>
                    <td colSpan={activeTab === 'credit-sales' ? 18 : 17} className="py-12 text-center text-slate-400 font-sans">
                      <FileText size={30} className="mx-auto mb-2 text-slate-300" />
                      <p className="font-semibold text-slate-600">No {tabTitles[activeTab]} found</p>
                      <p className="text-xs text-slate-400 mt-0.5">Try clearing filters or creating a new voucher.</p>
                    </td>
                  </tr>
                ) : (
                  paginatedList.map((row) => {
                    const firstItem = Array.isArray(row.items) && row.items[0]?.material
                      ? row.items[0].material.name
                      : (row.material?.name || 'Item');
                    const itemsCount = Array.isArray(row.items) ? row.items.length : 1;
                    const fs = row.fsNo || (row.fsNumber ? `00000${row.fsNumber}` : '00000115');
                    const mrc = row.mrc || 'FGK0014220';
                    const tin = row.tin || row.customerTin || '0010588655';
                    const dev = row.deviceName || 'DESKTOP-FH4JJQV';
                    const customer = row.customerName || row.customer?.name || 'Walk-in Customer';
                    const subtotal = Number(row.subTotal || row.taxableAmount || (row.totalAmount - (row.vatAmount || 0)) || 0);
                    const grand = Number(row.totalRevenue || row.totalAmount || 0);
                    const vat = Number(row.vatAmount || 0);
                    const isVoidRow = row.status === 'voided' || row.isVoided || Boolean(row.deletedAt);
                    const isRowSelected = selectedVoucherIds.has(String(row._id));

                    return (
                      <tr
                        key={row._id}
                        className={`transition cursor-pointer ${
                          isVoidRow
                            ? 'bg-rose-50/40 text-rose-600 line-through decoration-rose-500 hover:bg-rose-50/70'
                            : isRowSelected
                              ? 'bg-blue-50/60 hover:bg-blue-50/80'
                              : 'hover:bg-blue-50/40'
                        }`}
                        onClick={() => {
                          setSelectedVoucher(row);
                          setDetailModalOpen(true);
                        }}
                      >
                        {/* Selection Checkbox Column */}
                        <td
                          className="py-2 px-2.5 text-center no-underline"
                          style={{ textDecoration: 'none' }}
                          onClick={(e) => e.stopPropagation()}
                        >
                          <input
                            type="checkbox"
                            aria-label={`Select voucher ${row.voucherNo || row._id}`}
                            checked={isRowSelected}
                            onChange={() => toggleSelectVoucher(row._id)}
                            className="h-3.5 w-3.5 rounded border-slate-300 text-blue-600 focus:ring-blue-500 cursor-pointer"
                          />
                        </td>

                        {/* Action Menu Column (Orange button like in screenshot) */}
                        <td className="py-2 px-2 text-center no-underline" style={{ textDecoration: 'none' }} onClick={(e) => e.stopPropagation()}>
                          <button
                            type="button"
                            onClick={() => {
                              setSelectedVoucher(row);
                              setDetailModalOpen(true);
                            }}
                            className="px-2 py-0.5 rounded bg-amber-500 hover:bg-amber-600 text-white font-bold text-[10px] shadow-xs"
                          >
                            ...
                          </button>
                        </td>

                        {/* Code */}
                        <td className={`py-2 px-3 whitespace-nowrap font-bold ${isVoidRow ? 'text-rose-600' : 'text-slate-900'}`}>
                          {row.voucherNo || '—'}
                        </td>

                        {/* Issued Date */}
                        <td className={`py-2 px-3 whitespace-nowrap text-[10.5px] ${isVoidRow ? 'text-rose-600' : 'text-slate-600'}`}>
                          {row.date ? formatDateTime(row.date) : '—'}
                        </td>

                        {/* Grand Total */}
                        <td className={`py-2 px-3 text-right font-bold whitespace-nowrap ${isVoidRow ? 'text-rose-600' : 'text-slate-900'}`}>
                          {grand.toLocaleString('en-US', { minimumFractionDigits: 2, maximumFractionDigits: 2 })}
                        </td>

                        {/* User Name */}
                        <td className="py-2 px-3 whitespace-nowrap font-sans text-slate-800">
                          {row.performedBy?.name || row.employeeName || 'Nebsu'}
                        </td>

                        {/* Device Name */}
                        <td className="py-2 px-3 whitespace-nowrap text-slate-600 text-[10px]">
                          {dev}
                        </td>

                        {/* Last State */}
                        <td className="py-2 px-3 text-center whitespace-nowrap font-sans">
                          <div className="flex flex-col items-center gap-0.5">
                            <span className={`px-2 py-0.5 rounded text-[10px] font-bold ${
                              row.status === 'approved' ? 'bg-emerald-100 text-emerald-800' :
                              row.status === 'posted' ? 'bg-blue-100 text-blue-800' :
                              row.status === 'voided' ? 'bg-rose-100 text-rose-800' :
                              'bg-amber-100 text-amber-800'
                            }`}>
                              {isVoidRow ? 'Canceled' : (row.status === 'pending' ? 'Prepared' : (row.status || 'Prepared'))}
                            </span>
                            {(row.status === 'voided' || row.isVoided) && (row.voidReason || row.reason) && (
                              <span
                                className="text-[9.5px] text-rose-600 max-w-[140px] truncate"
                                title={`Void Reason: ${row.voidReason || row.reason}`}
                              >
                                {row.voidReason || row.reason}
                              </span>
                            )}
                          </div>
                        </td>

                        {/* Sub Total */}
                        <td className="py-2 px-3 text-right text-slate-600 whitespace-nowrap">
                          {subtotal.toLocaleString('en-US', { minimumFractionDigits: 2, maximumFractionDigits: 2 })}
                        </td>

                        {/* Fs Number */}
                        <td className="py-2 px-3 whitespace-nowrap text-slate-700">
                          {fs}
                        </td>

                        {/* VAT */}
                        <td className="py-2 px-3 text-right text-slate-600 whitespace-nowrap">
                          {vat.toFixed(2)}
                        </td>

                        {/* MRC */}
                        <td className="py-2 px-3 whitespace-nowrap text-slate-700">
                          {mrc}
                        </td>

                        {/* Customers */}
                        <td className="py-2 px-3 max-w-[150px] truncate font-sans font-semibold text-slate-900" title={customer}>
                          {customer}
                        </td>

                        {/* TIN */}
                        <td className="py-2 px-3 whitespace-nowrap text-slate-600">
                          {tin}
                        </td>

                        {/* Items */}
                        <td className="py-2 px-3 max-w-[160px] truncate font-sans text-slate-700" title={firstItem}>
                          {firstItem}
                          {itemsCount > 1 && <span className="ml-1 text-[10px] text-blue-600 font-bold">+{itemsCount - 1}</span>}
                        </td>

                        {/* Credit Collection Action */}
                        {activeTab === 'credit-sales' && (
                          <td className="py-2 px-3 text-center no-underline" style={{ textDecoration: 'none' }} onClick={(e) => e.stopPropagation()}>
                            {isVoidRow ? (
                              <span
                                className="inline-flex items-center px-2 py-1 rounded bg-slate-100 text-slate-400 border border-slate-200 text-[10px] font-semibold cursor-not-allowed"
                                title="Canceled / Voided voucher — collections locked"
                              >
                                Canceled ({row.paymentStatus || 'unpaid'})
                              </span>
                            ) : (() => {
                              const st = row.paymentStatus || 'unpaid';
                              const unpaidAmt = Math.max(0, grand - (Number(row.amountPaid) || 0));
                              const btnCls =
                                st === 'paid'
                                  ? 'bg-emerald-50 text-emerald-700 border-emerald-200 hover:bg-emerald-100'
                                  : st === 'partial'
                                    ? 'bg-amber-50 text-amber-800 border-amber-300 hover:bg-amber-100'
                                    : 'bg-blue-50 text-blue-700 border-blue-200 hover:bg-blue-100';
                              return (
                                <button
                                  type="button"
                                  onClick={() => openCreditCollectionModal(row, 'collect')}
                                  className={`px-2 py-1 rounded border text-[10px] font-bold transition ${btnCls}`}
                                  title={`Unpaid: ${formatETB(unpaidAmt)} — Click to collect, edit status, or authorize payment`}
                                >
                                  {st === 'paid' ? 'Paid (Edit / Auth)' : `Collect (${st})`}
                                </button>
                              );
                            })()}
                          </td>
                        )}

                        {/* Attachment Column */}
                        <td className="py-2 px-3 text-center font-sans" onClick={(e) => e.stopPropagation()}>
                          {(() => {
                            const rowAtts = normalizeAttachments(row);
                            return (
                              <button
                                type="button"
                                onClick={() => openAttachmentModal(row)}
                                className={`inline-flex items-center gap-1 px-2 py-1 rounded text-[10px] font-bold border transition ${
                                  rowAtts.length > 0
                                    ? 'bg-emerald-50 text-emerald-700 border-emerald-200 hover:bg-emerald-100'
                                    : 'bg-slate-50 text-slate-600 border-slate-200 hover:bg-blue-50 hover:text-blue-700 hover:border-blue-200'
                                }`}
                                title="View / Add Voucher Attachments"
                              >
                                <Paperclip size={11} />
                                <span>{rowAtts.length > 0 ? rowAtts.length : 'Attach'}</span>
                              </button>
                            );
                          })()}
                        </td>

                        {/* Action Buttons */}
                        <td className="py-2 px-3 text-center" onClick={(e) => e.stopPropagation()}>
                          <div className="flex items-center justify-center gap-1 font-sans">
                            <button
                              type="button"
                              onClick={() => {
                                setSelectedForPrint(row);
                                setThermalModalOpen(true);
                              }}
                              className="p-1 rounded text-slate-500 hover:text-emerald-600"
                              title="Print Thermal Bill"
                            >
                              <Printer size={13} />
                            </button>
                            {row.status === 'pending' && (() => {
                              const priv = checkActionPrivilege('approve', row, row?.voucherType === 'credit_sale' ? 'creditSales' : 'cashSales');
                              return (
                                <button
                                  type="button"
                                  onClick={() => openApprove(row, 'approve')}
                                  title={priv.allowed ? 'Approve voucher' : priv.message}
                                  className={`px-1.5 py-0.5 rounded font-bold text-[10px] inline-flex items-center gap-0.5 ${
                                    priv.allowed
                                      ? 'bg-emerald-600 text-white'
                                      : 'bg-slate-100 text-slate-500 border border-dashed border-slate-300 opacity-75'
                                  }`}
                                >
                                  {!priv.allowed && <Lock size={9} />}
                                  Approve
                                </button>
                              );
                            })()}
                          </div>
                        </td>
                      </tr>
                    );
                  })
                )}
              </tbody>
              {!loading && (() => {
                const activeRows = filteredList.filter((r) => r.status !== 'voided' && !r.isVoided && !r.deletedAt);
                const totalGrand = activeRows.reduce((sum, r) => sum + Number(r.totalAmount || r.totalRevenue || 0), 0);
                const totalSub = activeRows.reduce((sum, r) => sum + Number(r.subTotal || r.taxableAmount || ((r.totalAmount || 0) - (r.vatAmount || 0)) || 0), 0);
                const totalVat = activeRows.reduce((sum, r) => sum + Number(r.vatAmount || 0), 0);
                const fmt = (n) => Number(n || 0).toLocaleString('en-US', { minimumFractionDigits: 2, maximumFractionDigits: 2 });
                return (
                  <tfoot className="bg-slate-50/95 border-t-2 border-slate-200 font-mono text-[11px] font-bold text-slate-900">
                    <tr>
                      <td className="py-2.5 px-2.5 border-r border-slate-100" />
                      <td className="py-2.5 px-3 border-r border-slate-100" />
                      <td className="py-2.5 px-3 whitespace-nowrap border-r border-slate-100 font-sans">
                        Count: {filteredList.length}
                      </td>
                      <td className="py-2.5 px-3 border-r border-slate-100" />
                      <td className="py-2.5 px-3 text-right whitespace-nowrap border-r border-slate-100">
                        {fmt(totalGrand)}
                      </td>
                      <td colSpan={3} className="py-2.5 px-3 border-r border-slate-100" />
                      <td className="py-2.5 px-3 text-right whitespace-nowrap border-r border-slate-100">
                        {fmt(totalSub)}
                      </td>
                      <td className="py-2.5 px-3 border-r border-slate-100" />
                      <td className="py-2.5 px-3 text-right whitespace-nowrap border-r border-slate-100">
                        {fmt(totalVat)}
                      </td>
                      <td colSpan={activeTab === 'credit-sales' ? 7 : 6} className="py-2.5 px-3" />
                    </tr>
                  </tfoot>
                );
              })()}
            </table>
          </div>
          <Pagination
            page={safePage}
            pageSize={pageSize}
            total={filteredList.length}
            onPage={setPage}
            onPageSize={(s) => {
              setPageSize(s);
              setPage(1);
            }}
            pageSizes={[10, 15, 25, 50, 100, 200]}
          />
          </div>
        </div>
      )}

      {/* TAB 4: Security Report & User Activity Monitoring */}
      {activeTab === 'security-report' && (
        <div className="space-y-4">
          {/* Security KPI Summary Cards */}
          <div className="grid grid-cols-1 sm:grid-cols-2 lg:grid-cols-4 gap-3">
            <div className="p-4 rounded-xl bg-white border border-slate-200 shadow-xs">
              <span className="text-[10px] font-bold uppercase tracking-wider text-slate-400">Total Audit Events</span>
              <p className="text-2xl font-mono font-black text-slate-900 mt-1">{securitySummary?.totalAuditEvents || securityLogs.length}</p>
            </div>
            <div className="p-4 rounded-xl bg-white border border-slate-200 shadow-xs">
              <span className="text-[10px] font-bold uppercase tracking-wider text-purple-600">Zeroing Adjustments</span>
              <p className="text-2xl font-mono font-black text-purple-700 mt-1">{securitySummary?.zeroingCount || 0}</p>
            </div>
            <div className="p-4 rounded-xl bg-white border border-slate-200 shadow-xs">
              <span className="text-[10px] font-bold uppercase tracking-wider text-rose-600">Void / Soft Delete Events</span>
              <p className="text-2xl font-mono font-black text-rose-700 mt-1">{securitySummary?.voidEventsCount || 0}</p>
            </div>
            <div className="p-4 rounded-xl bg-white border border-slate-200 shadow-xs">
              <span className="text-[10px] font-bold uppercase tracking-wider text-emerald-600">Authorization Operations</span>
              <p className="text-2xl font-mono font-black text-emerald-700 mt-1">{securitySummary?.authEventsCount || 0}</p>
            </div>
          </div>

          {/* Audit Logs Table */}
          <div className="bg-white rounded-xl border border-slate-200 overflow-hidden shadow-xs">
            <div className="p-3 bg-slate-50 border-b border-slate-200 flex flex-wrap items-center justify-between gap-2">
              <div className="flex items-center gap-2.5 flex-wrap">
                <span className="text-xs font-bold text-slate-800">Security Audit Logs &amp; Authorization Activity</span>
                {(isDeveloper || isAdmin) && securityLogs.length > 0 && (
                  <button
                    type="button"
                    onClick={handleToggleAllSecurityLogs}
                    className={`inline-flex items-center gap-1.5 px-2.5 py-1 rounded-lg border text-[11px] font-bold transition cursor-pointer ${
                      selectedSecurityLogIds.size === securityLogs.length && securityLogs.length > 0
                        ? 'bg-blue-600 text-white border-blue-600 shadow-2xs'
                        : 'bg-white text-slate-700 border-slate-300 hover:bg-slate-100'
                    }`}
                  >
                    <CheckCheck size={12} />
                    <span>
                      {selectedSecurityLogIds.size === securityLogs.length && securityLogs.length > 0
                        ? `Deselect All (${selectedSecurityLogIds.size})`
                        : `Select All (${securityLogs.length})`}
                    </span>
                  </button>
                )}
                {(isDeveloper || isAdmin) && selectedSecurityLogIds.size > 0 && (() => {
                  const voidPriv = checkActionPrivilege('void', null, 'salesMarketing');
                  return (
                    <button
                      type="button"
                      onClick={() => handleVoidSecurityLogs()}
                      disabled={voidingLogs}
                      title={voidPriv.allowed ? 'Void selected security logs' : voidPriv.message}
                      className={`inline-flex items-center gap-1.5 px-3 py-1 rounded-lg text-[11px] font-bold transition cursor-pointer disabled:opacity-50 ${
                        voidPriv.allowed
                          ? 'bg-rose-600 hover:bg-rose-700 text-white shadow-xs'
                          : 'bg-rose-50 text-rose-700 border border-dashed border-rose-300'
                      }`}
                    >
                      {voidPriv.allowed ? <Ban size={12} /> : <Lock size={11} />}
                      <span>{voidingLogs ? 'Voiding...' : `Void Selected (${selectedSecurityLogIds.size})`}</span>
                    </button>
                  );
                })()}
              </div>
              <button
                type="button"
                onClick={fetchAuxiliaryData}
                className="text-xs text-blue-600 hover:underline font-semibold"
              >
                Refresh Logs
              </button>
            </div>

            {securityLogMsg && (
              <div className="px-4 py-2 bg-emerald-50 border-b border-emerald-200 text-emerald-800 text-xs font-semibold flex items-center gap-2">
                <Check size={14} className="text-emerald-600 shrink-0" />
                <span>{securityLogMsg}</span>
              </div>
            )}

            <div className="overflow-x-auto">
              <table className="w-full text-left text-xs border-collapse">
                <thead>
                  <tr className="bg-slate-50 border-b border-slate-200 text-slate-500 font-bold uppercase text-[10px]">
                    {(isDeveloper || isAdmin) && (
                      <th className="py-2.5 px-3 w-9 text-center">
                        <input
                          type="checkbox"
                          checked={securityLogs.length > 0 && selectedSecurityLogIds.size === securityLogs.length}
                          onChange={handleToggleAllSecurityLogs}
                          className="rounded border-slate-300 text-blue-600 cursor-pointer"
                          title="Select or deselect all security logs"
                        />
                      </th>
                    )}
                    <th className="py-2.5 px-3">
                      <button
                        type="button"
                        onClick={() => {
                          setAuxDateSortOrder((prev) => (prev === 'desc' ? 'asc' : 'desc'));
                          setAuxPage(1);
                        }}
                        className="inline-flex items-center gap-1 font-bold uppercase text-slate-600 hover:text-blue-700 cursor-pointer"
                        title="Toggle Timestamp Ascending / Descending"
                      >
                        <span>Timestamp</span>
                        <span className="inline-flex items-center">
                          <ArrowUp size={11} className={auxDateSortOrder === 'asc' ? 'text-blue-700' : 'text-slate-400'} />
                          <ArrowDown size={11} className={auxDateSortOrder === 'desc' ? 'text-blue-700' : 'text-slate-400'} />
                        </span>
                      </button>
                    </th>
                    <th className="py-2.5 px-3">Action</th>
                    <th className="py-2.5 px-3">Actor / User</th>
                    <th className="py-2.5 px-3">Resource</th>
                    <th className="py-2.5 px-3">Details / Reason</th>
                    <th className="py-2.5 px-3">IP Address</th>
                    {(isDeveloper || isAdmin) && (
                      <th className="py-2.5 px-3 text-right">Actions</th>
                    )}
                  </tr>
                </thead>
                <tbody className="divide-y divide-slate-100 font-mono text-[11px]">
                  {securityLogs.length === 0 ? (
                    <tr>
                      <td colSpan={(isDeveloper || isAdmin) ? 8 : 6} className="py-8 text-center text-slate-400 font-sans">
                        No security audit logs recorded yet.
                      </td>
                    </tr>
                  ) : (
                    paginatedSecurityLogs.map((log) => {
                      const isSelected = selectedSecurityLogIds.has(String(log._id));
                      const voidPriv = checkActionPrivilege('void', null, 'salesMarketing');
                      return (
                        <tr
                          key={log._id}
                          className={`transition ${isSelected ? 'bg-rose-50/50' : 'hover:bg-slate-50'}`}
                        >
                          {(isDeveloper || isAdmin) && (
                            <td className="py-2 px-3 text-center">
                              <input
                                type="checkbox"
                                checked={isSelected}
                                onChange={() => handleToggleSecurityLog(log._id)}
                                className="rounded border-slate-300 text-blue-600 cursor-pointer"
                                aria-label={`Select log ${log._id}`}
                              />
                            </td>
                          )}
                          <td className="py-2 px-3 text-slate-600 whitespace-nowrap">
                            {new Date(log.createdAt).toLocaleString()}
                          </td>
                          <td className="py-2 px-3 whitespace-nowrap font-sans">
                            <span className={`px-2 py-0.5 rounded text-[10px] font-bold uppercase ${
                              log.action === 'ZEROING' ? 'bg-purple-100 text-purple-800' :
                              log.action === 'VOID' || log.action === 'DELETE' ? 'bg-rose-100 text-rose-800' :
                              log.action === 'APPROVE' ? 'bg-emerald-100 text-emerald-800' :
                              'bg-slate-100 text-slate-800'
                            }`}>
                              {log.action}
                            </span>
                          </td>
                          <td className="py-2 px-3 font-sans text-slate-900 font-medium">
                            {log.userName} ({log.userRole})
                          </td>
                          <td className="py-2 px-3 text-blue-700 font-bold">
                            {log.resourceName || log.resourceId || '—'}
                          </td>
                          <td className="py-2 px-3 font-sans text-slate-600 max-w-xs truncate" title={JSON.stringify(log.details)}>
                            {log.details?.reason || log.details?.originalVoucherNo || JSON.stringify(log.details)}
                          </td>
                          <td className="py-2 px-3 text-slate-400">
                            {log.ip || 'Local / Internal'}
                          </td>
                          {(isDeveloper || isAdmin) && (
                            <td className="py-2 px-3 text-right font-sans">
                              <button
                                type="button"
                                onClick={() => handleVoidSecurityLogs([log._id])}
                                disabled={voidingLogs}
                                title={voidPriv.allowed ? 'Void this security log' : voidPriv.message}
                                className={`inline-flex items-center gap-1 px-2 py-1 rounded-lg text-[10px] font-bold transition cursor-pointer disabled:opacity-50 ${
                                  voidPriv.allowed
                                    ? 'bg-rose-50 hover:bg-rose-100 text-rose-700 border border-rose-200'
                                    : 'bg-slate-100 text-slate-500 border border-dashed border-slate-300'
                                }`}
                              >
                                {voidPriv.allowed ? <Trash2 size={11} /> : <Lock size={10} />}
                                <span>Void</span>
                              </button>
                            </td>
                          )}
                        </tr>
                      );
                    })
                  )}
                </tbody>
              </table>
            </div>
            <Pagination
              page={Math.min(auxPage, Math.max(1, Math.ceil(sortedSecurityLogs.length / auxPageSize)))}
              pageSize={auxPageSize}
              total={sortedSecurityLogs.length}
              onPage={setAuxPage}
              onPageSize={(s) => {
                setAuxPageSize(s);
                setAuxPage(1);
              }}
              pageSizes={[10, 15, 25, 50, 100]}
            />
          </div>
        </div>
      )}

      {/* TAB 5: Sales Closing & Physical Reconciliation */}
      {activeTab === 'sales-closing' && (
        <div className="space-y-4">
          {/* Unclosed Session Live Reconciler Card */}
          {unclosedStats && (
            <div className="p-4 rounded-xl bg-gradient-to-r from-amber-500/10 via-amber-50 to-orange-50 border border-amber-200 flex flex-wrap items-center justify-between gap-4">
              <div>
                <span className="text-[10px] font-bold uppercase tracking-wider text-amber-800">Live Active Session Status</span>
                <h3 className="text-base font-bold text-slate-900 mt-0.5">
                  {unclosedStats.voucherCount} Open Sales Vouchers Awaiting Daily Closing
                </h3>
                <p className="text-xs text-slate-600 mt-0.5">
                  Expected Cash to Reconcile: <strong className="font-mono text-emerald-700">{formatETB(unclosedStats.expectedCash)}</strong> · Credit Billed: <strong className="font-mono text-blue-700">{formatETB(unclosedStats.creditSalesTotal)}</strong>
                </p>
              </div>

              <button
                type="button"
                onClick={() => setClosingModalOpen(true)}
                className="px-4 py-2.5 rounded-xl bg-amber-600 hover:bg-amber-700 text-white text-xs font-bold shadow-sm transition active:scale-95"
              >
                Perform Sales Closing Session
              </button>
            </div>
          )}

          {/* Historical Closing Sessions Table */}
          <div className="bg-white rounded-xl border border-slate-200 overflow-hidden shadow-xs">
            <div className="p-3 bg-slate-50 border-b border-slate-200 flex items-center justify-between">
              <span className="text-xs font-bold text-slate-800">Closed Sales Periods Register</span>
            </div>
            <div className="overflow-x-auto">
              <table className="w-full text-left text-xs border-collapse font-mono text-[11px]">
                <thead>
                  <tr className="bg-slate-50 border-b border-slate-200 text-slate-500 font-bold uppercase text-[10px] font-sans">
                    <th className="py-2.5 px-3">Closing Code</th>
                    <th className="py-2.5 px-3">
                      <button
                        type="button"
                        onClick={() => {
                          setAuxDateSortOrder((prev) => (prev === 'desc' ? 'asc' : 'desc'));
                          setAuxPage(1);
                        }}
                        className="inline-flex items-center gap-1 font-bold uppercase text-slate-600 hover:text-blue-700 cursor-pointer"
                        title="Toggle Closing Date Ascending / Descending"
                      >
                        <span>Closing Date</span>
                        <span className="inline-flex items-center">
                          <ArrowUp size={11} className={auxDateSortOrder === 'asc' ? 'text-blue-700' : 'text-slate-400'} />
                          <ArrowDown size={11} className={auxDateSortOrder === 'desc' ? 'text-blue-700' : 'text-slate-400'} />
                        </span>
                      </button>
                    </th>
                    <th className="py-2.5 px-3">Store Location</th>
                    <th className="py-2.5 px-3">Cashier</th>
                    <th className="py-2.5 px-3 text-right">Cash Billed</th>
                    <th className="py-2.5 px-3 text-right">Credit Billed</th>
                    <th className="py-2.5 px-3 text-right">Expected Cash</th>
                    <th className="py-2.5 px-3 text-right">Counted Cash</th>
                    <th className="py-2.5 px-3 text-right">Variance</th>
                    <th className="py-2.5 px-3 text-center">Status</th>
                  </tr>
                </thead>
                <tbody className="divide-y divide-slate-100">
                  {closings.length === 0 ? (
                    <tr>
                      <td colSpan={10} className="py-8 text-center text-slate-400 font-sans">
                        No historical sales closing sessions yet.
                      </td>
                    </tr>
                  ) : (
                    paginatedClosings.map((c) => (
                      <tr key={c._id} className="hover:bg-slate-50">
                        <td className="py-2 px-3 font-bold text-blue-700">{c.closingCode}</td>
                        <td className="py-2 px-3 text-slate-600">{new Date(c.date).toLocaleString()}</td>
                        <td className="py-2 px-3 font-sans">{c.storeLocation}</td>
                        <td className="py-2 px-3 font-sans">{c.cashierName}</td>
                        <td className="py-2 px-3 text-right">{formatETB(c.cashSalesTotal)}</td>
                        <td className="py-2 px-3 text-right text-blue-700">{formatETB(c.creditSalesTotal)}</td>
                        <td className="py-2 px-3 text-right font-bold">{formatETB(c.expectedCash)}</td>
                        <td className="py-2 px-3 text-right font-bold text-emerald-700">{formatETB(c.actualCashCounted)}</td>
                        <td className={`py-2 px-3 text-right font-bold ${c.cashVariance < 0 ? 'text-rose-600' : 'text-emerald-700'}`}>
                          {formatETB(c.cashVariance)}
                        </td>
                        <td className="py-2 px-3 text-center font-sans">
                          <span className="px-2 py-0.5 rounded text-[10px] font-bold uppercase bg-slate-100 text-slate-800">
                            {c.status}
                          </span>
                        </td>
                      </tr>
                    ))
                  )}
                </tbody>
              </table>
            </div>
            <Pagination
              page={Math.min(auxPage, Math.max(1, Math.ceil(sortedClosings.length / auxPageSize)))}
              pageSize={auxPageSize}
              total={sortedClosings.length}
              onPage={setAuxPage}
              onPageSize={(s) => {
                setAuxPageSize(s);
                setAuxPage(1);
              }}
              pageSizes={[10, 15, 25, 50, 100]}
            />
          </div>
        </div>
      )}

      {/* TAB 6: Sales Route Mapping & Customer Assignment */}
      {activeTab === 'sales-route-mapping' && (
        <div className="space-y-4">
          <div className="flex flex-wrap items-center justify-between gap-3 bg-white p-3.5 rounded-xl border border-slate-200">
            <h3 className="text-xs font-bold text-slate-900">Territory Delivery Routes &amp; Assignments</h3>
            <div className="flex items-center gap-2">
              <button
                type="button"
                onClick={() => setAssignModalOpen(true)}
                className="px-3 py-1.5 rounded-lg border border-slate-300 text-xs font-bold hover:bg-slate-50"
              >
                Assign Customers
              </button>
              <button
                type="button"
                onClick={() => setNewRouteModalOpen(true)}
                className="px-3 py-1.5 rounded-lg bg-blue-600 hover:bg-blue-700 text-white text-xs font-bold"
              >
                + Add Route
              </button>
            </div>
          </div>

          {/* Route-wise Sales Performance Table */}
          <div className="bg-white rounded-xl border border-slate-200 overflow-hidden shadow-xs">
            <div className="p-3 bg-slate-50 border-b border-slate-200">
              <span className="text-xs font-bold text-slate-800">Route-wise Sales Reporting Breakdown</span>
            </div>
            <div className="overflow-x-auto">
              <table className="w-full text-left text-xs border-collapse">
                <thead>
                  <tr className="bg-slate-50 border-b border-slate-200 text-slate-500 font-bold uppercase text-[10px]">
                    <th className="py-2.5 px-3">Route Code</th>
                    <th className="py-2.5 px-3">Route Name</th>
                    <th className="py-2.5 px-3">Zone</th>
                    <th className="py-2.5 px-3">Sales Rep</th>
                    <th className="py-2.5 px-3 text-center">Customers</th>
                    <th className="py-2.5 px-3 text-center">Vouchers</th>
                    <th className="py-2.5 px-3 text-right">Cash Sales</th>
                    <th className="py-2.5 px-3 text-right">Credit Sales</th>
                    <th className="py-2.5 px-3 text-right">Total Revenue</th>
                  </tr>
                </thead>
                <tbody className="divide-y divide-slate-100 font-mono text-[11px]">
                  {routeWiseReport.length === 0 ? (
                    <tr>
                      <td colSpan={9} className="py-8 text-center text-slate-400 font-sans">
                        No route performance data available.
                      </td>
                    </tr>
                  ) : (
                    paginatedRoutes.map((r, idx) => (
                      <tr key={idx} className="hover:bg-slate-50 font-sans">
                        <td className="py-2 px-3 font-mono font-bold text-blue-700">{r.routeCode}</td>
                        <td className="py-2 px-3 font-semibold text-slate-900">{r.routeName}</td>
                        <td className="py-2 px-3 text-slate-600">{r.zone}</td>
                        <td className="py-2 px-3 text-slate-700">{r.assignedRep}</td>
                        <td className="py-2 px-3 text-center font-mono font-bold">{r.uniqueCustomersCount || 0}</td>
                        <td className="py-2 px-3 text-center font-mono font-bold">{r.voucherCount}</td>
                        <td className="py-2 px-3 text-right font-mono text-emerald-700">{formatETB(r.cashRevenue)}</td>
                        <td className="py-2 px-3 text-right font-mono text-blue-700">{formatETB(r.creditRevenue)}</td>
                        <td className="py-2 px-3 text-right font-mono font-black text-slate-950">{formatETB(r.totalRevenue)}</td>
                      </tr>
                    ))
                  )}
                </tbody>
              </table>
            </div>
            <Pagination
              page={Math.min(auxPage, Math.max(1, Math.ceil(routeWiseReport.length / auxPageSize)))}
              pageSize={auxPageSize}
              total={routeWiseReport.length}
              onPage={setAuxPage}
              onPageSize={(s) => {
                setAuxPageSize(s);
                setAuxPage(1);
              }}
              pageSizes={[10, 15, 25, 50, 100]}
            />
          </div>
        </div>
      )}

      {/* ── 5. Action Modals ── */}

      {/* Modal: Attachment-Only Manager for Performed Cash/Credit Sales Vouchers */}
      {attachmentModalOpen && (
        <Modal
          open={attachmentModalOpen}
          onClose={() => setAttachmentModalOpen(false)}
          title={`${activeTab === 'credit-sales' ? 'Credit Sales Voucher' : 'Cash Sales Voucher'} — Attachments`}
          width="max-w-2xl"
        >
          <div className="space-y-4 text-xs">
            {attachmentError && (
              <div className="p-2.5 rounded-lg bg-rose-50 border border-rose-200 text-rose-700">
                {attachmentError}
              </div>
            )}

            <div>
              <label className="block text-slate-600 font-bold mb-1">Voucher *</label>
              <SearchableSelect
                value={attachmentTargetId}
                onChange={(e) => handleSelectAttachmentVoucher(e.target.value)}
                className="w-full px-3 py-2 rounded-xl border border-slate-200 font-semibold"
              >
                <option value="">-- Select voucher --</option>
                {(filteredList.length > 0 ? filteredList : transactions).map((t) => (
                  <option key={t._id} value={t._id}>
                    {t.voucherNo || '—'} — {t.customerName || t.customer?.name || 'Walk-in Customer'} — {formatETB(t.totalRevenue || t.totalAmount)}
                  </option>
                ))}
              </SearchableSelect>
            </div>

            {(() => {
              const targetVoucher = transactions.find((t) => String(t._id) === String(attachmentTargetId));
              if (!targetVoucher) return null;
              return (
                <div className="grid grid-cols-3 gap-2 p-3 rounded-xl bg-slate-50 border border-slate-200">
                  <div>
                    <p className="text-[10px] font-bold uppercase text-slate-400">Code</p>
                    <p className="font-mono font-bold text-slate-900">{targetVoucher.voucherNo || '—'}</p>
                  </div>
                  <div>
                    <p className="text-[10px] font-bold uppercase text-slate-400">Customer</p>
                    <p className="font-semibold text-slate-800 truncate">{targetVoucher.customerName || targetVoucher.customer?.name || 'Walk-in Customer'}</p>
                  </div>
                  <div className="text-right">
                    <p className="text-[10px] font-bold uppercase text-slate-400">Grand Total</p>
                    <p className="font-mono font-bold text-emerald-700">{formatETB(targetVoucher.totalRevenue || targetVoucher.totalAmount)}</p>
                  </div>
                </div>
              );
            })()}

            <div>
              <label className="block text-slate-600 font-bold mb-1.5">Attachments</label>
              <AttachmentUploader
                attachments={attachmentDraft}
                onAttachmentsChange={setAttachmentDraft}
                disabled={!attachmentTargetId || attachmentSaving}
              />
            </div>

            <div className="flex justify-end gap-2 pt-2 border-t border-slate-100">
              <button
                type="button"
                onClick={() => setAttachmentModalOpen(false)}
                className="px-4 py-2 rounded-xl border border-slate-200 text-xs font-semibold text-slate-600 hover:bg-slate-50"
              >
                Close
              </button>
              <button
                type="button"
                disabled={!attachmentTargetId || attachmentSaving}
                onClick={() =>
                  saveAttachmentsForVoucher(attachmentTargetId, attachmentDraft, () =>
                    setAttachmentModalOpen(false)
                  )
                }
                className="px-4 py-2 rounded-xl bg-blue-600 hover:bg-blue-700 disabled:opacity-50 text-xs font-bold text-white shadow-sm"
              >
                {attachmentSaving ? 'Saving...' : 'Save Attachments'}
              </button>
            </div>
          </div>
        </Modal>
      )}

      {/* Modal: Credit Collection, Payment Status & Authorization */}
      {collectModalOpen && collectTargetVoucher && (() => {
        const modalGrand = Number(collectTargetVoucher.totalRevenue || collectTargetVoucher.grandTotal || collectTargetVoucher.totalAmount || 0);
        const modalPaid = Number(collectTargetVoucher.amountPaid || 0);
        const modalUnpaid = Math.max(0, Math.round((modalGrand - modalPaid) * 100) / 100);
        const curStatus = collectTargetVoucher.paymentStatus || (modalUnpaid <= 0.01 && modalGrand > 0 ? 'paid' : (modalPaid > 0 ? 'partial' : 'unpaid'));
        const canAuthorizePayment =
          user?.role === 'developer' ||
          user?.role === 'admin' ||
          can('creditSales', 'edit') ||
          can('creditSales', 'approve') ||
          can('approveGoods');
        const historyList = Array.isArray(collectTargetVoucher.collectionPayments) ? collectTargetVoucher.collectionPayments : [];

        return (
          <Modal
            open={collectModalOpen}
            onClose={() => setCollectModalOpen(false)}
            title={`Credit Collection & Payment Authorization — ${collectTargetVoucher.voucherNo}`}
            width="max-w-2xl"
          >
            <div className="space-y-4 text-xs">
              {collectError && (
                <div className="p-2.5 rounded-lg bg-rose-50 border border-rose-200 text-rose-700 text-xs font-medium">
                  {collectError}
                </div>
              )}
              {collectSuccess && (
                <div className="p-2.5 rounded-lg bg-emerald-50 border border-emerald-200 text-emerald-800 text-xs font-medium">
                  {collectSuccess}
                </div>
              )}

              {/* Financial & Status Summary Header */}
              <div className="p-3.5 rounded-xl bg-slate-50 border border-slate-200 space-y-2.5">
                <div className="flex flex-wrap items-center justify-between gap-2">
                  <div>
                    <span className="text-[10px] font-bold uppercase tracking-wider text-slate-400 block">Customer</span>
                    <span className="font-bold text-slate-900 text-sm">{collectTargetVoucher.customerName || 'Walk-in Customer'}</span>
                  </div>
                  <div className="flex items-center gap-2">
                    <WorkflowBadge status={collectTargetVoucher.status || 'pending'} />
                    <span className={`px-2.5 py-1 rounded-full text-[10.5px] font-black uppercase tracking-wider border ${
                      curStatus === 'paid'
                        ? 'bg-emerald-100 text-emerald-800 border-emerald-300'
                        : curStatus === 'partial'
                          ? 'bg-amber-100 text-amber-800 border-amber-300'
                          : 'bg-rose-100 text-rose-800 border-rose-300'
                    }`}>
                      Payment: {curStatus}
                    </span>
                  </div>
                </div>

                <div className="grid grid-cols-3 gap-2 pt-2 border-t border-slate-200 font-mono">
                  <div className="bg-white rounded-lg p-2 border border-slate-200">
                    <span className="text-[10px] font-sans font-bold uppercase text-slate-400 block">Grand Total</span>
                    <span className="font-bold text-slate-900 text-xs">{formatETB(modalGrand)}</span>
                  </div>
                  <div className="bg-white rounded-lg p-2 border border-slate-200">
                    <span className="text-[10px] font-sans font-bold uppercase text-slate-400 block">Amount Paid</span>
                    <span className="font-bold text-emerald-700 text-xs">{formatETB(modalPaid)}</span>
                  </div>
                  <div className="bg-white rounded-lg p-2 border border-rose-200">
                    <span className="text-[10px] font-sans font-bold uppercase text-rose-500 block">Unpaid Balance</span>
                    <span className="font-black text-rose-700 text-xs">{formatETB(modalUnpaid)}</span>
                  </div>
                </div>

                {collectTargetVoucher.paymentAuthorizedBy && (
                  <p className="text-[11px] text-slate-500">
                    Last Payment Authorization: <strong className="text-slate-800">{collectTargetVoucher.paymentAuthorizedBy}</strong>
                    {collectTargetVoucher.paymentAuthorizedAt && ` · ${new Date(collectTargetVoucher.paymentAuthorizedAt).toLocaleString()}`}
                  </p>
                )}
              </div>

              {/* Mode Switcher */}
              <div className="flex rounded-xl bg-slate-100 p-1 gap-1">
                <button
                  type="button"
                  onClick={() => setCollectTab('collect')}
                  className={`flex-1 py-1.5 px-3 rounded-lg font-bold text-xs transition ${
                    collectTab === 'collect'
                      ? 'bg-white text-blue-700 shadow-xs'
                      : 'text-slate-600 hover:text-slate-900'
                  }`}
                >
                  Record Collection
                </button>
                <button
                  type="button"
                  onClick={() => setCollectTab('authorize')}
                  className={`flex-1 py-1.5 px-3 rounded-lg font-bold text-xs transition inline-flex items-center justify-center gap-1.5 ${
                    collectTab === 'authorize'
                      ? 'bg-white text-emerald-700 shadow-xs'
                      : 'text-slate-600 hover:text-slate-900'
                  }`}
                >
                  <ShieldCheck size={14} />
                  <span>Status, Edit &amp; Authorize ({historyList.length})</span>
                </button>
              </div>

              {collectTab === 'collect' ? (
                <form onSubmit={handleSubmitCollection} className="space-y-3">
                  <div>
                    <div className="flex items-center justify-between mb-1">
                      <label className="block text-slate-600 font-bold">Collection Amount (ETB) *</label>
                      {modalUnpaid > 0 && (
                        <div className="flex items-center gap-1.5">
                          <button
                            type="button"
                            onClick={() => {
                              setCollectAmount(String(modalUnpaid));
                              setCollectStatusOverride('paid');
                            }}
                            className="px-2 py-0.5 rounded bg-emerald-50 hover:bg-emerald-100 text-emerald-700 border border-emerald-200 font-bold text-[10px]"
                          >
                            Full Balance ({formatETB(modalUnpaid)})
                          </button>
                          <button
                            type="button"
                            onClick={() => {
                              setCollectAmount(String(Math.round((modalUnpaid / 2) * 100) / 100));
                              setCollectStatusOverride('partial');
                            }}
                            className="px-2 py-0.5 rounded bg-amber-50 hover:bg-amber-100 text-amber-700 border border-amber-200 font-bold text-[10px]"
                          >
                            50% Partial
                          </button>
                        </div>
                      )}
                    </div>
                    <input
                      type="number"
                      step="0.01"
                      required
                      value={collectAmount}
                      onChange={(e) => setCollectAmount(e.target.value)}
                      placeholder="0.00"
                      className="w-full px-3 py-2 rounded-xl border border-slate-200 font-mono font-bold text-sm outline-none focus:border-blue-500"
                    />
                  </div>

                  <div className="grid grid-cols-2 gap-2.5">
                    <div>
                      <label className="block text-slate-600 font-bold mb-1">Payment Method</label>
                      <SearchableSelect
                        value={collectMethod}
                        onChange={(e) => setCollectMethod(e.target.value)}
                        className="w-full px-3 py-2 rounded-xl border border-slate-200 font-semibold"
                      >
                        <option value="Cash">Cash Counter</option>
                        <option value="Telebirr">Telebirr Transfer</option>
                        <option value="CBE Birr">CBE Birr</option>
                        <option value="Bank Transfer">Bank Wire Transfer</option>
                        <option value="Check">Cheque Deposit</option>
                      </SearchableSelect>
                    </div>
                    <div>
                      <label className="block text-slate-600 font-bold mb-1">Payment Status Authorization</label>
                      <select
                        value={collectStatusOverride}
                        disabled={!canAuthorizePayment}
                        onChange={(e) => setCollectStatusOverride(e.target.value)}
                        className="w-full px-3 py-2 rounded-xl border border-slate-200 font-semibold bg-white disabled:bg-slate-100"
                      >
                        <option value="auto">Auto (By Balance)</option>
                        <option value="paid">Authorize as PAID</option>
                        <option value="partial">Authorize as PARTIAL</option>
                        <option value="unpaid">Keep UNPAID</option>
                      </select>
                    </div>
                  </div>

                  <div>
                    <label className="block text-slate-600 font-bold mb-1">Receipt / Reference #</label>
                    <input
                      type="text"
                      value={collectRef}
                      onChange={(e) => setCollectRef(e.target.value)}
                      placeholder="Optional Bank Ref / Receipt #"
                      className="w-full px-3 py-2 rounded-xl border border-slate-200"
                    />
                  </div>

                  <div>
                    <label className="block text-slate-600 font-bold mb-1">Note</label>
                    <textarea
                      value={collectNote}
                      onChange={(e) => setCollectNote(e.target.value)}
                      rows={2}
                      placeholder="Payment memo..."
                      className="w-full px-3 py-2 rounded-xl border border-slate-200"
                    />
                  </div>

                  {['pending', 'checked'].includes(collectTargetVoucher.status) && canAuthorizePayment && (
                    <label className="flex items-center gap-2 p-2.5 rounded-xl bg-emerald-50 border border-emerald-200 text-emerald-900 cursor-pointer">
                      <input
                        type="checkbox"
                        checked={collectApproveVoucher}
                        onChange={(e) => setCollectApproveVoucher(e.target.checked)}
                        className="rounded border-emerald-300 text-emerald-600"
                      />
                      <span className="font-semibold">Authorize &amp; Approve Voucher with this payment</span>
                    </label>
                  )}

                  {(collectStatusOverride !== 'auto' || collectApproveVoucher) && user?.role !== 'developer' && (
                    <div>
                      <label className="block text-slate-600 font-bold mb-1">Approver Password</label>
                      <input
                        type="password"
                        value={collectPassword}
                        onChange={(e) => setCollectPassword(e.target.value)}
                        placeholder="Enter password to authorize..."
                        className="w-full px-3 py-2 rounded-xl border border-slate-200"
                      />
                    </div>
                  )}

                  <div className="flex justify-end gap-2 pt-2 border-t border-slate-100">
                    <button
                      type="button"
                      onClick={() => setCollectModalOpen(false)}
                      className="px-3 py-1.5 rounded-lg border border-slate-200 font-semibold text-slate-600"
                    >
                      Close
                    </button>
                    <button
                      type="submit"
                      disabled={collectLoading}
                      className="px-4 py-1.5 rounded-lg bg-blue-600 hover:bg-blue-700 text-white font-bold"
                    >
                      {collectLoading ? 'Saving...' : 'Record Collection'}
                    </button>
                  </div>
                </form>
              ) : (
                <div className="space-y-4">
                  {/* Direct Status Edit & Authorization Form */}
                  <form onSubmit={handleAuthorizeCreditPayment} className="p-3.5 rounded-xl border border-slate-200 bg-white space-y-3">
                    <div className="flex items-center justify-between">
                      <h4 className="font-bold text-slate-800 flex items-center gap-1.5">
                        <ShieldCheck size={15} className="text-emerald-600" />
                        <span>Edit &amp; Authorize Payment Status for Approval</span>
                      </h4>
                      {!canAuthorizePayment && (
                        <span className="inline-flex items-center gap-1 text-[10px] font-bold text-amber-700 bg-amber-50 px-2 py-0.5 rounded border border-amber-200">
                          <Lock size={10} /> Approval / Edit Privilege Required
                        </span>
                      )}
                    </div>

                    <div className="grid grid-cols-3 gap-2">
                      {[
                        { key: 'unpaid', label: 'Unpaid', activeCls: 'bg-rose-600 text-white border-rose-600' },
                        { key: 'partial', label: 'Partial', activeCls: 'bg-amber-500 text-white border-amber-500' },
                        { key: 'paid', label: 'Paid', activeCls: 'bg-emerald-600 text-white border-emerald-600' },
                      ].map((opt) => (
                        <button
                          key={opt.key}
                          type="button"
                          disabled={!canAuthorizePayment}
                          onClick={() => {
                            setCollectAuthorizeStatus(opt.key);
                            if (opt.key === 'paid' && modalUnpaid > 0) {
                              setCollectSettleFull(true);
                              setCollectEditAmountPaid(String(modalGrand));
                            } else {
                              setCollectSettleFull(false);
                              if (opt.key === 'unpaid') setCollectEditAmountPaid('0');
                            }
                          }}
                          className={`py-2 rounded-xl border font-bold text-xs transition ${
                            collectAuthorizeStatus === opt.key
                              ? opt.activeCls
                              : 'bg-slate-50 text-slate-700 border-slate-200 hover:bg-slate-100'
                          } disabled:opacity-60`}
                        >
                          {opt.label}
                        </button>
                      ))}
                    </div>

                    <div className="grid grid-cols-1 sm:grid-cols-2 gap-2.5">
                      <div>
                        <label className="block text-slate-600 font-bold mb-1">Authorized Amount Paid (ETB)</label>
                        <input
                          type="number"
                          step="0.01"
                          min="0"
                          disabled={!canAuthorizePayment || collectSettleFull}
                          value={collectEditAmountPaid}
                          onChange={(e) => {
                            setCollectSettleFull(false);
                            setCollectEditAmountPaid(e.target.value);
                          }}
                          className="w-full px-3 py-2 rounded-xl border border-slate-200 font-mono font-bold bg-white disabled:bg-slate-100"
                        />
                      </div>
                      <div>
                        <label className="block text-slate-600 font-bold mb-1">Authorization Note</label>
                        <input
                          type="text"
                          disabled={!canAuthorizePayment}
                          value={collectAuthNote}
                          onChange={(e) => setCollectAuthNote(e.target.value)}
                          placeholder="Reason / approval reference..."
                          className="w-full px-3 py-2 rounded-xl border border-slate-200 disabled:bg-slate-100"
                        />
                      </div>
                    </div>

                    {collectAuthorizeStatus === 'paid' && modalUnpaid > 0.01 && (
                      <label className="flex items-center gap-2 text-slate-700 cursor-pointer">
                        <input
                          type="checkbox"
                          checked={collectSettleFull}
                          onChange={(e) => {
                            const checked = e.target.checked;
                            setCollectSettleFull(checked);
                            setCollectEditAmountPaid(checked ? String(modalGrand) : String(modalPaid));
                          }}
                          className="rounded border-slate-300 text-emerald-600"
                        />
                        <span>Record settlement entry for remaining unpaid balance ({formatETB(modalUnpaid)})</span>
                      </label>
                    )}

                    {['pending', 'checked'].includes(collectTargetVoucher.status) && canAuthorizePayment && (
                      <label className="flex items-center gap-2 p-2.5 rounded-xl bg-emerald-50 border border-emerald-200 text-emerald-900 cursor-pointer">
                        <input
                          type="checkbox"
                          checked={collectApproveVoucher}
                          onChange={(e) => setCollectApproveVoucher(e.target.checked)}
                          className="rounded border-emerald-300 text-emerald-600"
                        />
                        <span className="font-semibold">Approve Voucher status ({collectTargetVoucher.status} → approved)</span>
                      </label>
                    )}

                    {user?.role !== 'developer' && (
                      <div>
                        <label className="block text-slate-600 font-bold mb-1">
                          Authorization Password {collectApproveVoucher ? '*' : '(optional unless approving voucher)'}
                        </label>
                        <input
                          type="password"
                          required={collectApproveVoucher}
                          value={collectPassword}
                          onChange={(e) => setCollectPassword(e.target.value)}
                          placeholder="Enter your password to authorize..."
                          className="w-full px-3 py-2 rounded-xl border border-slate-200"
                        />
                      </div>
                    )}

                    <div className="flex justify-end gap-2 pt-1">
                      <button
                        type="submit"
                        disabled={collectLoading || !canAuthorizePayment}
                        className="px-4 py-1.5 rounded-lg bg-emerald-600 hover:bg-emerald-700 disabled:opacity-50 text-white font-bold inline-flex items-center gap-1.5"
                      >
                        <ShieldCheck size={14} />
                        <span>{collectLoading ? 'Authorizing...' : 'Authorize Payment Status'}</span>
                      </button>
                    </div>
                  </form>

                  {/* Collection Payments History (Editable) */}
                  <div className="space-y-2">
                    <h4 className="font-bold text-slate-700">Collection Payment History ({historyList.length})</h4>
                    {historyList.length === 0 ? (
                      <p className="p-3 rounded-xl bg-slate-50 border border-slate-200 text-slate-400 italic text-center">
                        No individual payment entries recorded yet.
                      </p>
                    ) : (
                      <div className="border border-slate-200 rounded-xl overflow-hidden divide-y divide-slate-100">
                        {historyList.map((entry, idx) => {
                          const isEditing = editingPaymentId && String(editingPaymentId) === String(entry._id);
                          return (
                            <div key={entry._id || idx} className="p-2.5 bg-white">
                              {isEditing ? (
                                <div className="space-y-2">
                                  <div className="grid grid-cols-3 gap-2">
                                    <input
                                      type="number"
                                      step="0.01"
                                      value={editingPaymentForm.amount}
                                      onChange={(e) => setEditingPaymentForm({ ...editingPaymentForm, amount: e.target.value })}
                                      className="px-2 py-1 rounded border border-slate-300 font-mono font-bold"
                                      placeholder="Amount"
                                    />
                                    <select
                                      value={editingPaymentForm.paymentMethod}
                                      onChange={(e) => setEditingPaymentForm({ ...editingPaymentForm, paymentMethod: e.target.value })}
                                      className="px-2 py-1 rounded border border-slate-300 bg-white"
                                    >
                                      <option value="Cash">Cash</option>
                                      <option value="Telebirr">Telebirr</option>
                                      <option value="CBE Birr">CBE Birr</option>
                                      <option value="Bank Transfer">Bank Transfer</option>
                                      <option value="Check">Check</option>
                                    </select>
                                    <input
                                      type="text"
                                      value={editingPaymentForm.reference}
                                      onChange={(e) => setEditingPaymentForm({ ...editingPaymentForm, reference: e.target.value })}
                                      className="px-2 py-1 rounded border border-slate-300"
                                      placeholder="Reference #"
                                    />
                                  </div>
                                  <div className="flex items-center justify-between gap-2">
                                    <input
                                      type="text"
                                      value={editingPaymentForm.note}
                                      onChange={(e) => setEditingPaymentForm({ ...editingPaymentForm, note: e.target.value })}
                                      className="flex-1 px-2 py-1 rounded border border-slate-300"
                                      placeholder="Note..."
                                    />
                                    <button
                                      type="button"
                                      onClick={() => handleSavePaymentEntry(entry._id)}
                                      className="px-2.5 py-1 rounded bg-blue-600 text-white font-bold"
                                    >
                                      Save
                                    </button>
                                    <button
                                      type="button"
                                      onClick={() => setEditingPaymentId(null)}
                                      className="px-2.5 py-1 rounded border border-slate-200 text-slate-600"
                                    >
                                      Cancel
                                    </button>
                                  </div>
                                </div>
                              ) : (
                                <div className="flex items-center justify-between gap-2">
                                  <div>
                                    <div className="flex items-center gap-2">
                                      <span className="font-mono font-bold text-slate-900">{formatETB(entry.amount)}</span>
                                      <span className="px-1.5 py-0.5 rounded bg-slate-100 text-slate-700 font-semibold text-[10px]">
                                        {entry.paymentMethod || 'Cash'}
                                      </span>
                                      {entry.reference && (
                                        <span className="font-mono text-[10px] text-slate-500">Ref: {entry.reference}</span>
                                      )}
                                      {entry.authorizedBy && (
                                        <span className="text-[10px] text-emerald-700 font-semibold">✓ Auth: {entry.authorizedBy}</span>
                                      )}
                                    </div>
                                    <p className="text-[10px] text-slate-400 mt-0.5">
                                      {entry.date ? new Date(entry.date).toLocaleString() : '—'} · By {entry.receivedBy || 'Cashier'}
                                      {entry.note ? ` · ${entry.note}` : ''}
                                    </p>
                                  </div>
                                  {canAuthorizePayment && entry._id && (
                                    <div className="flex items-center gap-1">
                                      <button
                                        type="button"
                                        onClick={() => {
                                          setEditingPaymentId(entry._id);
                                          setEditingPaymentForm({
                                            amount: String(entry.amount || ''),
                                            paymentMethod: entry.paymentMethod || 'Cash',
                                            reference: entry.reference || '',
                                            note: entry.note || '',
                                          });
                                        }}
                                        className="p-1 rounded hover:bg-blue-50 text-blue-600"
                                        title="Edit payment entry"
                                      >
                                        <Pencil size={13} />
                                      </button>
                                      <button
                                        type="button"
                                        onClick={() => handleDeletePaymentEntry(entry._id)}
                                        className="p-1 rounded hover:bg-rose-50 text-rose-600"
                                        title="Remove payment entry"
                                      >
                                        <Trash2 size={13} />
                                      </button>
                                    </div>
                                  )}
                                </div>
                              )}
                            </div>
                          );
                        })}
                      </div>
                    )}
                  </div>

                  <div className="flex justify-end pt-2 border-t border-slate-100">
                    <button
                      type="button"
                      onClick={() => setCollectModalOpen(false)}
                      className="px-4 py-1.5 rounded-lg border border-slate-200 font-semibold text-slate-600"
                    >
                      Close
                    </button>
                  </div>
                </div>
              )}
            </div>
          </Modal>
        );
      })()}

      {/* Modal: Zeroing Voucher */}
      {zeroingModalOpen && (
        <Modal
          open={zeroingModalOpen}
          onClose={() => setZeroingModalOpen(false)}
          title="Create Zeroing Voucher & Transaction Adjustment"
          width="max-w-lg"
        >
          <form onSubmit={handleSubmitZeroing} className="space-y-3 text-xs">
            {zeroingError && (
              <div className="p-2.5 rounded-lg bg-rose-50 border border-rose-200 text-rose-700 text-xs">
                {zeroingError}
              </div>
            )}
            <div>
              <label className="block text-slate-500 font-bold mb-1">Select Target Sales Voucher to Zero *</label>
              <SearchableSelect
                required
                value={zeroingTargetId}
                onChange={(e) => setZeroingTargetId(e.target.value)}
                className="w-full px-3 py-2 rounded-xl border border-slate-200 font-semibold"
              >
                <option value="">-- Choose active sales voucher --</option>
                {transactions
                  .filter((t) => !t.isZeroed && t.voucherType !== 'zeroing' && t.status !== 'voided')
                  .map((t) => (
                    <option key={t._id} value={t._id}>
                      {t.voucherNo} — {t.customerName || 'Walk-in'} — {formatETB(t.totalRevenue || t.totalAmount)}
                    </option>
                  ))}
              </SearchableSelect>
            </div>

            <div>
              <label className="block text-slate-500 font-bold mb-1">Zeroing Reason *</label>
              <input
                type="text"
                required
                value={zeroingReason}
                onChange={(e) => setZeroingReason(e.target.value)}
                className="w-full px-3 py-2 rounded-xl border border-slate-200"
              />
            </div>

            <div>
              <label className="block text-slate-500 font-bold mb-1">Supervisor Authorization Note</label>
              <textarea
                value={zeroingNotes}
                onChange={(e) => setZeroingNotes(e.target.value)}
                rows={2}
                placeholder="Reason for adjustment and audit trail notes..."
                className="w-full px-3 py-2 rounded-xl border border-slate-200"
              />
            </div>

            <p className="text-[11px] text-amber-700 bg-amber-50 border border-amber-200 p-2.5 rounded-lg">
              ⚠️ Warning: Executing zeroing reverses the sales revenue and restores any deducted raw material inventory. This action is permanently logged in the Security Audit Report.
            </p>

            <div className="flex justify-end gap-2 pt-2 border-t border-slate-100">
              <button
                type="button"
                onClick={() => setZeroingModalOpen(false)}
                className="px-3 py-1.5 rounded-lg border border-slate-200 font-semibold text-slate-600"
              >
                Cancel
              </button>
              <button
                type="submit"
                disabled={zeroingLoading}
                className="px-4 py-1.5 rounded-lg bg-purple-600 hover:bg-purple-700 text-white font-bold"
              >
                {zeroingLoading ? 'Zeroing...' : 'Execute Zeroing'}
              </button>
            </div>
          </form>
        </Modal>
      )}

      {/* Modal: Sales Closing Execution */}
      {closingModalOpen && unclosedStats && (
        <Modal
          open={closingModalOpen}
          onClose={() => setClosingModalOpen(false)}
          title="Daily Sales Closing & Physical Cash Reconciliation"
          width="max-w-md"
        >
          <form onSubmit={handleSubmitClosing} className="space-y-3 text-xs">
            <div className="p-3 bg-slate-50 border border-slate-200 rounded-xl space-y-1 font-mono">
              <div className="flex justify-between">
                <span className="text-slate-500 font-sans">Open Vouchers Count:</span>
                <span className="font-bold">{unclosedStats.voucherCount}</span>
              </div>
              <div className="flex justify-between">
                <span className="text-slate-500 font-sans">Cash Billed:</span>
                <span className="font-bold">{formatETB(unclosedStats.cashSalesTotal)}</span>
              </div>
              <div className="flex justify-between">
                <span className="text-slate-500 font-sans">Credit Collections:</span>
                <span className="font-bold text-blue-700">{formatETB(unclosedStats.collectionsTotal)}</span>
              </div>
              <div className="flex justify-between border-t border-slate-200 pt-1">
                <span className="text-slate-700 font-sans font-bold">Expected Cash:</span>
                <span className="font-black text-emerald-700 text-sm">
                  {formatETB(Number(closingOpeningCash || 0) + unclosedStats.cashSalesTotal + unclosedStats.collectionsTotal)}
                </span>
              </div>
            </div>

            <div>
              <label className="block text-slate-500 font-bold mb-1">Opening Cash Float (ETB)</label>
              <input
                type="number"
                step="0.01"
                value={closingOpeningCash}
                onChange={(e) => setClosingOpeningCash(e.target.value)}
                className="w-full px-3 py-2 rounded-xl border border-slate-200 font-mono"
              />
            </div>

            <div>
              <label className="block text-slate-500 font-bold mb-1">Actual Physical Cash Counted (ETB) *</label>
              <input
                type="number"
                step="0.01"
                required
                value={closingCountedCash}
                onChange={(e) => setClosingCountedCash(e.target.value)}
                placeholder="Count drawer cash..."
                className="w-full px-3 py-2 rounded-xl border border-slate-200 font-mono font-bold text-sm outline-none focus:border-blue-500"
              />
            </div>

            <div>
              <label className="block text-slate-500 font-bold mb-1">Closing Notes / Discrepancy Memo</label>
              <textarea
                value={closingNotes}
                onChange={(e) => setClosingNotes(e.target.value)}
                rows={2}
                placeholder="Verification remarks..."
                className="w-full px-3 py-2 rounded-xl border border-slate-200"
              />
            </div>

            <div className="flex justify-end gap-2 pt-2 border-t border-slate-100">
              <button
                type="button"
                onClick={() => setClosingModalOpen(false)}
                className="px-3 py-1.5 rounded-lg border border-slate-200 font-semibold text-slate-600"
              >
                Cancel
              </button>
              <button
                type="submit"
                disabled={closingLoading}
                className="px-4 py-1.5 rounded-lg bg-amber-600 hover:bg-amber-700 text-white font-bold"
              >
                {closingLoading ? 'Closing...' : 'Lock & Finalize Closing'}
              </button>
            </div>
          </form>
        </Modal>
      )}

      {/* Modal: Add Sales Route */}
      {newRouteModalOpen && (
        <Modal
          open={newRouteModalOpen}
          onClose={() => setNewRouteModalOpen(false)}
          title="Create New Sales Route"
          width="max-w-md"
        >
          <form onSubmit={handleCreateRoute} className="space-y-3 text-xs">
            <div>
              <label className="block text-slate-500 font-bold mb-1">Route Code *</label>
              <input
                type="text"
                required
                placeholder="e.g. RT-NORTH"
                value={routeForm.code}
                onChange={(e) => setRouteForm({ ...routeForm, code: e.target.value })}
                className="w-full px-3 py-2 rounded-xl border border-slate-200 font-mono uppercase"
              />
            </div>

            <div>
              <label className="block text-slate-500 font-bold mb-1">Route Name *</label>
              <input
                type="text"
                required
                placeholder="e.g. North Addis District"
                value={routeForm.name}
                onChange={(e) => setRouteForm({ ...routeForm, name: e.target.value })}
                className="w-full px-3 py-2 rounded-xl border border-slate-200"
              />
            </div>

            <div>
              <label className="block text-slate-500 font-bold mb-1">Zone / Sector</label>
              <input
                type="text"
                placeholder="e.g. Commercial Center"
                value={routeForm.zone}
                onChange={(e) => setRouteForm({ ...routeForm, zone: e.target.value })}
                className="w-full px-3 py-2 rounded-xl border border-slate-200"
              />
            </div>

            <div>
              <label className="block text-slate-500 font-bold mb-1">Assigned Sales Rep</label>
              <input
                type="text"
                placeholder="Sales agent name"
                value={routeForm.assignedRep}
                onChange={(e) => setRouteForm({ ...routeForm, assignedRep: e.target.value })}
                className="w-full px-3 py-2 rounded-xl border border-slate-200"
              />
            </div>

            <div className="flex justify-end gap-2 pt-2 border-t border-slate-100">
              <button
                type="button"
                onClick={() => setNewRouteModalOpen(false)}
                className="px-3 py-1.5 rounded-lg border border-slate-200 font-semibold text-slate-600"
              >
                Cancel
              </button>
              <button
                type="submit"
                className="px-4 py-1.5 rounded-lg bg-blue-600 hover:bg-blue-700 text-white font-bold"
              >
                Save Route
              </button>
            </div>
          </form>
        </Modal>
      )}

      {/* Modal: Customer Route Assignment */}
      {assignModalOpen && (
        <Modal
          open={assignModalOpen}
          onClose={() => setAssignModalOpen(false)}
          title="Assign Customers to Delivery Route"
          width="max-w-lg"
        >
          <div className="space-y-3 text-xs">
            <div>
              <label className="block text-slate-500 font-bold mb-1">Select Delivery Route *</label>
              <SearchableSelect
                value={targetRouteName}
                onChange={(e) => setTargetRouteName(e.target.value)}
                className="w-full px-3 py-2 rounded-xl border border-slate-200 font-semibold"
              >
                <option value="">-- Choose target route --</option>
                {salesRoutes.map((r) => (
                  <option key={r._id} value={r.name}>
                    {r.code} — {r.name} ({r.zone})
                  </option>
                ))}
              </SearchableSelect>
            </div>

            <div>
              <div className="flex items-center justify-between mb-1">
                <label className="text-slate-500 font-bold">Select Customers to Assign ({selectedCustomerIds.length} selected)</label>
                <button
                  type="button"
                  onClick={() => {
                    if (selectedCustomerIds.length === availableCustomers.length) setSelectedCustomerIds([]);
                    else setSelectedCustomerIds(availableCustomers.map((c) => c._id));
                  }}
                  className="text-blue-600 hover:underline text-[11px]"
                >
                  Select All
                </button>
              </div>

              <div className="max-h-56 overflow-y-auto border border-slate-200 rounded-xl p-2 space-y-1">
                {availableCustomers.map((c) => {
                  const isChecked = selectedCustomerIds.includes(c._id);
                  return (
                    <label
                      key={c._id}
                      className="flex items-center gap-2 p-1.5 hover:bg-slate-50 rounded cursor-pointer"
                    >
                      <input
                        type="checkbox"
                        checked={isChecked}
                        onChange={(e) => {
                          if (e.target.checked) setSelectedCustomerIds([...selectedCustomerIds, c._id]);
                          else setSelectedCustomerIds(selectedCustomerIds.filter((id) => id !== c._id));
                        }}
                        className="rounded border-slate-300 text-blue-600 focus:ring-blue-500"
                      />
                      <span className="font-semibold text-slate-800">{c.name}</span>
                      <span className="text-[10px] text-slate-400 font-mono">({c.assignedRoute || 'Unassigned'})</span>
                    </label>
                  );
                })}
              </div>
            </div>

            <div className="flex justify-end gap-2 pt-2 border-t border-slate-100">
              <button
                type="button"
                onClick={() => setAssignModalOpen(false)}
                className="px-3 py-1.5 rounded-lg border border-slate-200 font-semibold text-slate-600"
              >
                Cancel
              </button>
              <button
                type="button"
                onClick={handleAssignCustomers}
                className="px-4 py-1.5 rounded-lg bg-blue-600 hover:bg-blue-700 text-white font-bold"
              >
                Apply Assignment
              </button>
            </div>
          </div>
        </Modal>
      )}

      {/* Modal: View Voucher Breakdown & Audit Details */}
      {detailModalOpen && selectedVoucher && (
        <Modal
          open={detailModalOpen}
          onClose={() => setDetailModalOpen(false)}
          title={`Document Details — ${selectedVoucher.voucherNo || ''}`}
          width="max-w-3xl"
        >
          <div className="space-y-4 text-xs">
            <div className="p-4 rounded-xl bg-slate-50 border border-slate-200 flex flex-wrap items-center justify-between gap-3">
              <div>
                <p className="text-[11px] font-bold uppercase tracking-wider text-slate-400">Voucher Type &amp; Status</p>
                <div className="flex items-center gap-2 mt-0.5">
                  <span className="font-bold text-sm text-slate-900">{selectedVoucher.voucherNo}</span>
                  <WorkflowBadge status={selectedVoucher.isVoided || selectedVoucher.deletedAt ? 'voided' : (selectedVoucher.status || 'pending')} />
                </div>
              </div>
              <div>
                <p className="text-[11px] font-bold uppercase tracking-wider text-slate-400">Issued Date</p>
                <p className="font-mono font-bold text-slate-800 mt-0.5">
                  {selectedVoucher.date ? new Date(selectedVoucher.date).toLocaleString() : '—'}
                </p>
              </div>
              <div>
                <p className="text-[11px] font-bold uppercase tracking-wider text-slate-400">Grand Total</p>
                <p className="font-mono font-black text-emerald-700 text-base mt-0.5">
                  {formatETB(selectedVoucher.totalRevenue || selectedVoucher.totalAmount)}
                </p>
              </div>
            </div>

            <div className="grid grid-cols-1 md:grid-cols-3 gap-3 p-4 rounded-xl border border-slate-200 bg-white">
              <div>
                <h4 className="font-bold text-slate-800 mb-1">Customer Profile</h4>
                <p className="font-bold text-slate-900">{selectedVoucher.customerName || selectedVoucher.customer?.name || 'Walk-in Customer'}</p>
                <p className="text-slate-500 font-mono mt-0.5">TIN: {selectedVoucher.tin || '0010588655'}</p>
                <p className="text-slate-500 font-sans mt-0.5">Route: {selectedVoucher.assignedRoute || 'Default Route'}</p>
              </div>
              <div>
                <h4 className="font-bold text-slate-800 mb-1">Fiscal Device &amp; Station</h4>
                <p className="text-slate-700 font-mono">FS: {selectedVoucher.fsNo || (selectedVoucher.fsNumber ? `00000${selectedVoucher.fsNumber}` : '00000115')}</p>
                <p className="text-slate-700 font-mono">MRC: {selectedVoucher.mrc || 'FGK0014220'}</p>
                <p className="text-slate-700 font-mono text-[10px]">Device: {selectedVoucher.deviceName || 'DESKTOP-FH4JJQV'}</p>
              </div>
              <div>
                <h4 className="font-bold text-slate-800 mb-1">Settlement &amp; Terms</h4>
                <p className="text-slate-700">Type: <span className="font-bold capitalize">{selectedVoucher.paymentType || 'Cash'}</span></p>
                <p className="text-slate-700">Status: <span className="font-bold capitalize text-slate-900">{selectedVoucher.paymentStatus || 'Paid'}</span></p>
                <p className="text-slate-700 font-mono">Paid: {formatETB(selectedVoucher.amountPaid || (selectedVoucher.paymentStatus === 'paid' ? (selectedVoucher.totalRevenue || selectedVoucher.totalAmount) : 0))}</p>
              </div>
            </div>

            {/* Line items table */}
            <div className="border border-slate-200 rounded-xl overflow-hidden">
              <table className="w-full text-left text-xs border-collapse">
                <thead className="bg-slate-50 border-b border-slate-200 text-slate-500 font-bold uppercase text-[10px]">
                  <tr>
                    <th className="py-2 px-3">Item / Description</th>
                    <th className="py-2 px-3 text-center">UOM</th>
                    <th className="py-2 px-3 text-right">Qty</th>
                    <th className="py-2 px-3 text-right">Unit Price</th>
                    <th className="py-2 px-3 text-right">Line Total</th>
                  </tr>
                </thead>
                <tbody className="divide-y divide-slate-100 font-mono">
                  {Array.isArray(selectedVoucher.items) && selectedVoucher.items.length > 0 ? (
                    selectedVoucher.items.map((it, idx) => (
                      <tr key={idx}>
                        <td className="py-2 px-3 font-sans font-semibold text-slate-900">{it.material?.name || `Item #${idx + 1}`}</td>
                        <td className="py-2 px-3 text-center text-slate-500">{it.uom || it.material?.unit || 'Pcs'}</td>
                        <td className="py-2 px-3 text-right font-bold text-slate-900">{it.quantity}</td>
                        <td className="py-2 px-3 text-right text-slate-700">{formatETB(it.sellingPrice || it.unitCost || 0)}</td>
                        <td className="py-2 px-3 text-right font-bold text-slate-950">{formatETB(Number(it.quantity) * Number(it.sellingPrice || it.unitCost || 0))}</td>
                      </tr>
                    ))
                  ) : (
                    <tr>
                      <td className="py-2 px-3 font-sans font-semibold text-slate-900">{selectedVoucher.material?.name || 'Stock Item'}</td>
                      <td className="py-2 px-3 text-center text-slate-500">{selectedVoucher.material?.unit || 'Pcs'}</td>
                      <td className="py-2 px-3 text-right font-bold text-slate-900">{selectedVoucher.quantity || 1}</td>
                      <td className="py-2 px-3 text-right text-slate-700">{formatETB(selectedVoucher.unitCost || 0)}</td>
                      <td className="py-2 px-3 text-right font-bold text-slate-950">{formatETB(selectedVoucher.totalRevenue || selectedVoucher.totalAmount || 0)}</td>
                    </tr>
                  )}
                </tbody>
              </table>
            </div>

            {/* Voucher Attachments */}
            <div className="p-4 rounded-xl border border-slate-200 bg-slate-50/60 space-y-3">
              <div className="flex items-center justify-between">
                <h4 className="font-bold text-slate-800 flex items-center gap-1.5">
                  <Paperclip size={14} className="text-blue-600" />
                  <span>Attachments ({detailAttachments.length})</span>
                </h4>
                <button
                  type="button"
                  onClick={() => setDetailEditAttachments((v) => !v)}
                  className="px-2.5 py-1 rounded-lg border border-blue-200 bg-white text-blue-700 hover:bg-blue-50 font-bold text-[11px]"
                >
                  {detailEditAttachments ? 'Cancel Upload' : '+ Add / Edit Attachments'}
                </button>
              </div>

              {attachmentError && (
                <div className="p-2 rounded-lg bg-rose-50 border border-rose-200 text-rose-700 text-xs">
                  {attachmentError}
                </div>
              )}

              {detailEditAttachments ? (
                <div className="space-y-3 bg-white p-3 rounded-xl border border-slate-200">
                  <AttachmentUploader
                    attachments={detailAttachments}
                    onAttachmentsChange={setDetailAttachments}
                    disabled={attachmentSaving}
                  />
                  <div className="flex justify-end">
                    <button
                      type="button"
                      disabled={attachmentSaving}
                      onClick={() =>
                        saveAttachmentsForVoucher(selectedVoucher._id, detailAttachments, () =>
                          setDetailEditAttachments(false)
                        )
                      }
                      className="px-3.5 py-1.5 rounded-lg bg-blue-600 hover:bg-blue-700 disabled:opacity-50 text-xs font-bold text-white"
                    >
                      {attachmentSaving ? 'Saving...' : 'Save Attachments'}
                    </button>
                  </div>
                </div>
              ) : (
                <AttachmentViewer attachments={detailAttachments} />
              )}
            </div>

            <div className="flex flex-wrap justify-between items-center gap-2 pt-2 border-t border-slate-100">
              <div className="flex flex-wrap gap-2">
                {(selectedVoucher.voucherType === 'credit_sale' || selectedVoucher.voucherType === 'credit_sales') &&
                  selectedVoucher.status !== 'voided' &&
                  !selectedVoucher.isVoided &&
                  !selectedVoucher.deletedAt && (
                    <button
                      type="button"
                      onClick={() => {
                        setDetailModalOpen(false);
                        openCreditCollectionModal(selectedVoucher, 'authorize');
                      }}
                      className="px-3.5 py-2 rounded-xl bg-emerald-50 hover:bg-emerald-100 border border-emerald-200 text-xs font-bold text-emerald-800 flex items-center gap-1.5"
                    >
                      <ShieldCheck size={14} />
                      <span>Payment Status / Collect / Authorize</span>
                    </button>
                )}
              </div>
              <div className="flex gap-2">
                <button
                  type="button"
                  onClick={() => setDetailModalOpen(false)}
                  className="px-4 py-2 rounded-xl border border-slate-200 text-xs font-semibold text-slate-600 hover:bg-slate-50"
                >
                  Close
                </button>
                <button
                  type="button"
                  onClick={() => {
                    setDetailModalOpen(false);
                    setSelectedForPrint(selectedVoucher);
                    setThermalModalOpen(true);
                  }}
                  className="px-4 py-2 rounded-xl bg-blue-600 hover:bg-blue-700 text-xs font-bold text-white flex items-center gap-1.5 shadow-sm"
                >
                  <Printer size={14} />
                  <span>Print Fiscal Bill</span>
                </button>
              </div>
            </div>
          </div>
        </Modal>
      )}

      {/* Modal: Thermal Fiscal Slip Print */}
      {thermalModalOpen && selectedForPrint && (
        <ThermalBillModal
          open={thermalModalOpen}
          onClose={() => setThermalModalOpen(false)}
          sale={selectedForPrint}
        />
      )}

      {/* Modal: Advance Approval Workflow */}
      {approveOpen && approveTxn && (
        <ApproveModal
          open={approveOpen}
          onClose={() => setApproveOpen(false)}
          onConfirm={handleAdvanceConfirm}
          action={approveAction}
          loading={approveLoading}
          error={approveError}
          voucherNo={approveTxn.voucherNo}
          amount={approveTxn.totalRevenue || approveTxn.totalAmount}
          currentStatus={approveTxn.status}
        />
      )}
      <PrivilegeWarningModal
        open={Boolean(privWarning)}
        onClose={() => setPrivWarning(null)}
        title={privWarning?.title}
        message={privWarning?.message}
        privilegeKey={privWarning?.privilegeKey}
        actionLabel={privWarning?.actionLabel}
      />

      <VoidReasonModal
        open={Boolean(voidPrompt)}
        onClose={() => !voidLoading && setVoidPrompt(null)}
        onConfirm={confirmBulkVoidVouchers}
        title={voidPrompt?.title}
        description={voidPrompt?.description}
        loading={voidLoading}
      />
    </div>
  );
}
