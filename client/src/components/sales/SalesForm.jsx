import React, { useState, useEffect, useMemo, useRef, useCallback } from 'react';
import SearchableSelect from '../common/SearchableSelect';
import { useNavigate, useSearchParams } from 'react-router-dom';
import api from '../../api/axios';
import { useAuth } from '../../context/AuthContext';
import Badge from '../ui/Badge';
import Modal from '../ui/Modal';
import WorkflowBadge from '../ui/WorkflowBadge';
import ApproveModal from '../ui/ApproveModal';
import PrivilegeWarningModal from '../ui/PrivilegeWarningModal';
import AttachmentUploader from '../ui/AttachmentUploader';
import ThermalBillModal from './ThermalBillModal';
import {
  exportBillByFormat,
  EXPORT_FORMATS,
  openThermalPrintWindow,
} from '../../utils/thermalBillUtils';
import { getLocalDateString } from '../../utils/dateUtils';
import {
  FilePlus2,
  Save,
  Paperclip,
  FileSearch,
  RefreshCw,
  XCircle,
  Plus,
  Trash2,
  Search,
  UserPlus,
  FileText,
  CheckCircle,
  AlertTriangle,
  Printer,
  ChevronDown,
  Clock,
  ShieldCheck,
  AlertCircle,
  X,
  Ban,
  Pencil,
  Eye,
  Download,
  Lock,
  ShieldAlert,
  ChevronsLeft,
  ChevronLeft,
  ChevronRight,
  ChevronsRight,
  MoreHorizontal,
} from 'lucide-react';

const formatETB = (n) =>
  `ETB ${Number(n || 0).toLocaleString('en-US', {
    minimumFractionDigits: 2,
    maximumFractionDigits: 2,
  })}`;

const formatNum = (n, decimals = 2) =>
  Number(n || 0).toLocaleString('en-US', {
    minimumFractionDigits: decimals,
    maximumFractionDigits: decimals,
  });

const DEFAULT_LOCATIONS = [
  'Main Store',
  'Main Central Warehouse (A-1)',
  'Retail Showroom Store',
  'Bole Branch Store',
];

const PURPOSE_OPTIONS = [
  { id: 'Standard Sale', label: 'Standard Sale (VAT Taxable)', taxOverride: null },
  { id: 'Retail / Counter', label: 'Retail / Counter Sale', taxOverride: null },
  { id: 'Wholesale', label: 'Wholesale / Trade Supply', taxOverride: null },
  { id: 'Export / Exempt', label: 'Export / Tax-Exempt (0% VAT)', taxOverride: 0 },
  { id: 'Sample / Promo', label: 'Sample / Promotional Issue', taxOverride: 0 },
  { id: 'Project / Contract', label: 'Project / Contract Supply', taxOverride: null },
];

const PAYMENT_METHODS = ['Cash', 'Telebirr', 'CBE Birr', 'Bank Transfer', 'POS Card'];

const CREDIT_TERMS_OPTIONS = [
  { days: 15, label: 'Net 15 Days' },
  { days: 30, label: 'Net 30 Days' },
  { days: 60, label: 'Net 60 Days' },
  { days: 90, label: 'Net 90 Days' },
];

const UOM_OPTIONS = ['pcs', 'kg', 'g', 'ltr', 'ml', 'box', 'pack', 'carton', 'set', 'meter', 'dozen'];

export default function SalesForm({ voucherType: initialVoucherType = 'cash_sale', onSuccess, onClose }) {
  const navigate = useNavigate();
  const { user, isDeveloper, isAdmin, can, checkActionPrivilege, companySettings } = useAuth();

  // ── Sales Type / Payment Mode (Cash vs Credit) ───────────────────────────
  const [salesMode, setSalesMode] = useState(initialVoucherType || 'cash_sale');
  const isCredit = salesMode === 'credit_sale';

  // ── System Settings & Master Data ────────────────────────────────────────
  const [systemSettings, setSystemSettings] = useState({ allowNegativeStock: false, taxRate: 15 });
  const [customers, setCustomers] = useState([]);
  const [materials, setMaterials] = useState([]);
  const [categories, setCategories] = useState([]);
  const [loadingMaster, setLoadingMaster] = useState(false);

  // ── Voucher Header State ─────────────────────────────────────────────────
  const [voucherNo, setVoucherNo] = useState('');
  const [fetchingVoucherNo, setFetchingVoucherNo] = useState(false);
  const [saleDate, setSaleDate] = useState(getLocalDateString(new Date()));
  const [selectedCustomer, setSelectedCustomer] = useState(null);
  const [remark, setRemark] = useState('');
  const [purpose, setPurpose] = useState('Standard Sale');
  const [selectedStore, setSelectedStore] = useState('Main Store');

  // Cash vs Credit Payment Metadata
  const [paymentMethod, setPaymentMethod] = useState('Cash');
  const [creditTermsDays, setCreditTermsDays] = useState(30);
  const [dueDate, setDueDate] = useState(() => {
    const d = new Date();
    d.setDate(d.getDate() + 30);
    return getLocalDateString(d);
  });
  const [amountPaid, setAmountPaid] = useState(0);

  // Tax & Withholding
  const [taxRate, setTaxRate] = useState(15);
  const [isVatInclusive, setIsVatInclusive] = useState(true);
  const [withholdingEnabled, setWithholdingEnabled] = useState(false);
  const [withholdingRate, setWithholdingRate] = useState(2);

  // ── Direct Tab Line-Item Entry State (Draft Next Line OR Selected Row) ──
  const [draftArticleId, setDraftArticleId] = useState('');
  const [draftUom, setDraftUom] = useState('pcs');
  const [draftDescription, setDraftDescription] = useState('');
  const [draftCategory, setDraftCategory] = useState('');
  const [draftLocation, setDraftLocation] = useState('Main Store');
  const [draftQty, setDraftQty] = useState('1.0000');
  const [draftValue, setDraftValue] = useState('');
  const [draftDiscount, setDraftDiscount] = useState(0);
  const [draftHasNote, setDraftHasNote] = useState(false);
  const [draftLineNote, setDraftLineNote] = useState('');

  // ── Grid Line Rows & Selection ───────────────────────────────────────────
  const [gridRows, setGridRows] = useState([]);
  const [selectedRowIdx, setSelectedRowIdx] = useState(-1); // -1 = adding new line

  // ── Attachments ──────────────────────────────────────────────────────────
  const [attachments, setAttachments] = useState([]);
  const [attachModalOpen, setAttachModalOpen] = useState(false);

  // ── Customer Lookup & New Customer Modals ────────────────────────────────
  const [customerLookupOpen, setCustomerLookupOpen] = useState(false);
  const [customerSearch, setCustomerSearch] = useState('');
  const [newCustomerModalOpen, setNewCustomerModalOpen] = useState(false);
  const [newCustomerForm, setNewCustomerForm] = useState({
    name: '',
    phone: '',
    address: '',
    email: '',
    tinNumber: '',
    creditLimit: 50000,
    customerType: isCredit ? 'credit' : 'regular',
    notes: '',
  });
  const [savingCustomer, setSavingCustomer] = useState(false);

  // ── Submission, Preview & Recent Ledger State ────────────────────────────
  const [autoPrintOnSave, setAutoPrintOnSave] = useState(false);
  const [submitting, setSubmitting] = useState(false);
  const [error, setError] = useState('');
  const [successVoucher, setSuccessVoucher] = useState(null);
  const [thermalBillOpen, setThermalBillOpen] = useState(false);
  const [currentBillSale, setCurrentBillSale] = useState(null);
  const [editingSale, setEditingSale] = useState(null);

  const [recentSales, setRecentSales] = useState([]);
  const [searchParams, setSearchParams] = useSearchParams();
  const [loadingRecent, setLoadingRecent] = useState(false);
  const [showRecentTable, setShowRecentTable] = useState(true);
  const [selectedSales, setSelectedSales] = useState(new Set());
  const [workflowSuccessMsg, setWorkflowSuccessMsg] = useState('');
  const [approveOpen, setApproveOpen] = useState(false);
  const [approveTxn, setApproveTxn] = useState(null);
  const [approveAction, setApproveAction] = useState('approve');
  const [approveLoading, setApproveLoading] = useState(false);
  const [approveError, setApproveError] = useState(null);
  const [privWarning, setPrivWarning] = useState(null);

  const [successExportDropdownOpen, setSuccessExportDropdownOpen] = useState(false);
  const [exportedFileNotice, setExportedFileNotice] = useState('');
  const successExportDropdownRef = useRef(null);

  // ── Master Loaders ───────────────────────────────────────────────────────
  const loadSettings = useCallback(async () => {
    try {
      const res = await api.get('/settings');
      if (res.data) {
        const defaultTax = res.data.taxRate !== undefined ? Number(res.data.taxRate) : 15;
        setSystemSettings({
          allowNegativeStock: Boolean(res.data.allowNegativeStock),
          taxRate: defaultTax,
        });
        setTaxRate(defaultTax);
      }
    } catch { }
  }, []);

  const loadCustomers = useCallback(async () => {
    try {
      const res = await api.get('/customers');
      setCustomers(Array.isArray(res.data) ? res.data : []);
    } catch { }
  }, []);

  const loadMaterials = useCallback(async () => {
    setLoadingMaster(true);
    try {
      const [matRes, catRes] = await Promise.all([
        api.get('/materials?isActive=true&limit=1000'),
        api.get('/categories?usedOnly=true').catch(() => ({ data: [] })),
      ]);
      const rawData = Array.isArray(matRes.data?.data)
        ? matRes.data.data
        : Array.isArray(matRes.data?.materials)
          ? matRes.data.materials
          : Array.isArray(matRes.data)
            ? matRes.data
            : [];

      // Filter strictly to active, non-deleted available articles (avoid unused legacy placeholder samples)
      const isLegacySeedPlaceholder = (m) => {
        const c = String(m?.code || '').trim().toUpperCase();
        const n = String(m?.name || '').trim().toLowerCase();
        return (
          (c === 'RM-0001' && n === 'basmati rice') ||
          (c === 'RM-0002' && n === 'cooking oil') ||
          (c === 'FP-0001' && n === 'bottled water 500ml')
        );
      };

      const activeItems = rawData.filter((m) => m && !m.deletedAt && m.isActive !== false);
      const data = activeItems.filter((m) => !isLegacySeedPlaceholder(m));

      setMaterials(data);

      // Build Category options strictly from used categories present on active available articles
      const usedFromMats = data.map((m) => (m.category ? String(m.category).trim() : '')).filter(Boolean);
      const usedFromApi = Array.isArray(catRes.data)
        ? catRes.data
          .filter((c) => c && (c.itemCount === undefined || Number(c.itemCount) > 0))
          .map((c) => String(c.name || c).trim())
          .filter((name) => usedFromMats.some((mCat) => mCat.toLowerCase() === name.toLowerCase()))
        : [];
      const mergedCategories = Array.from(new Set([...usedFromMats, ...usedFromApi])).sort((a, b) =>
        a.localeCompare(b)
      );
      setCategories(mergedCategories);
    } catch {
      setMaterials([]);
      setCategories([]);
    } finally {
      setLoadingMaster(false);
    }
  }, []);

  const loadRecentSales = useCallback(async () => {
    setLoadingRecent(true);
    try {
      const res = await api.get('/transactions', {
        params: { voucherType: isCredit ? 'credit_sale' : 'cash_sale' },
      });
      const rawSales = Array.isArray(res.data) ? res.data : [];
      const cleanSales = rawSales.filter(
        (t) =>
          !t.deletedAt &&
          !t.isVoided &&
          !['approved', 'posted', 'voided'].includes((t.status || '').toLowerCase())
      );
      setRecentSales(cleanSales.slice(0, 12));
    } catch { } finally {
      setLoadingRecent(false);
    }
  }, [isCredit]);

  const fetchNextVoucherNo = useCallback(async (mode) => {
    setFetchingVoucherNo(true);
    try {
      const targetMode = mode || salesMode;
      const res = await api.get('/transactions/next-voucher-no', {
        params: { voucherType: targetMode },
      });
      if (res.data?.voucherNo) {
        setVoucherNo(String(res.data.voucherNo).replace(/-+$/, ''));
      }
    } catch { } finally {
      setFetchingVoucherNo(false);
    }
  }, [salesMode]);

  useEffect(() => {
    loadSettings();
    loadCustomers();
    loadMaterials();
  }, [loadSettings, loadCustomers, loadMaterials]);

  useEffect(() => {
    const handleSettingsUpdated = (e) => {
      const incoming = e?.detail;
      if (incoming && (incoming.taxRate !== undefined || incoming.allowNegativeStock !== undefined)) {
        const defaultTax = incoming.taxRate !== undefined ? Number(incoming.taxRate) : systemSettings.taxRate;
        setSystemSettings({
          allowNegativeStock: incoming.allowNegativeStock !== undefined ? Boolean(incoming.allowNegativeStock) : systemSettings.allowNegativeStock,
          taxRate: defaultTax,
        });
        setTaxRate(defaultTax);
        return;
      }
      loadSettings();
    };
    window.addEventListener('settings:updated', handleSettingsUpdated);
    return () => window.removeEventListener('settings:updated', handleSettingsUpdated);
  }, [loadSettings, systemSettings.allowNegativeStock, systemSettings.taxRate]);

  useEffect(() => {
    if (!companySettings) return;
    const defaultTax = companySettings.taxRate !== undefined ? Number(companySettings.taxRate) : 15;
    setSystemSettings({
      allowNegativeStock: Boolean(companySettings.allowNegativeStock),
      taxRate: defaultTax,
    });
    setTaxRate(defaultTax);
  }, [companySettings]);

  useEffect(() => {
    loadRecentSales();
    if (!editingSale) {
      fetchNextVoucherNo(salesMode);
    }
  }, [salesMode, loadRecentSales, fetchNextVoucherNo, editingSale]);

  useEffect(() => {
    if (initialVoucherType && initialVoucherType !== salesMode) {
      setSalesMode(initialVoucherType);
    }
  }, [initialVoucherType]);

  // Auto-open voucher preview when redirected from a notification link (?voucher=...)
  const voucherQueryParam = searchParams.get('voucher');
  useEffect(() => {
    if (!voucherQueryParam || !recentSales.length) return;
    const match = recentSales.find(
      (t) => String(t.voucherNo || '').toLowerCase() === voucherQueryParam.toLowerCase()
    );
    if (match) {
      setCurrentBillSale(match);
      setThermalBillOpen(true);
      setSearchParams((prev) => {
        const next = new URLSearchParams(prev);
        next.delete('voucher');
        return next;
      }, { replace: true });
    }
  }, [voucherQueryParam, recentSales, setSearchParams]);

  // Close success export dropdown on outside click
  useEffect(() => {
    const handleOutside = (e) => {
      if (successExportDropdownRef.current && !successExportDropdownRef.current.contains(e.target)) {
        setSuccessExportDropdownOpen(false);
      }
    };
    document.addEventListener('mousedown', handleOutside);
    return () => document.removeEventListener('mousedown', handleOutside);
  }, []);

  // Helper: resolve live stock for a specific warehouse/store location
  const getLocationStock = useCallback((mat, storeName) => {
    if (!mat) return 0;
    const targetStore = String(storeName || '').trim().toLowerCase();
    if (targetStore && mat.storeBalances) {
      if (Array.isArray(mat.storeBalances)) {
        const match = mat.storeBalances.find(
          (sb) => String(sb.store || sb.location || sb.storeLocation || '').trim().toLowerCase() === targetStore
        );
        if (match && match.quantity !== undefined) return Number(match.quantity || 0);
        if (match && match.balance !== undefined) return Number(match.balance || 0);
      } else if (typeof mat.storeBalances === 'object') {
        const entry = Object.entries(mat.storeBalances).find(
          ([k]) => String(k).trim().toLowerCase() === targetStore
        );
        if (entry) return Number(entry[1] || 0);
      }
    }
    return Number(mat.currentStock || 0);
  }, []);

  // Available Locations list derived from materials + defaults
  const locationOptions = useMemo(() => {
    const fromMats = materials.flatMap((m) => {
      const locs = m.storeLocation ? [m.storeLocation] : [];
      if (Array.isArray(m.storeBalances)) {
        m.storeBalances.forEach((sb) => {
          const s = sb.store || sb.location || sb.storeLocation;
          if (s) locs.push(s);
        });
      } else if (m.storeBalances && typeof m.storeBalances === 'object') {
        locs.push(...Object.keys(m.storeBalances));
      }
      return locs;
    }).filter(Boolean);
    return Array.from(new Set([...DEFAULT_LOCATIONS, ...fromMats]));
  }, [materials]);

  // ── Direct Article Selection Auto-Fill ───────────────────────────────────
  const handleSelectArticle = (articleId) => {
    setDraftArticleId(articleId);
    const mat = materials.find((m) => String(m._id) === String(articleId));
    if (!mat) {
      setDraftUom('pcs');
      setDraftDescription('');
      setDraftCategory('');
      setDraftValue('');
      return;
    }
    const defaultPrice =
      Number(mat.sellingPrice) ||
      Number(mat.unitPrice) ||
      (mat.unitCost ? Number((mat.unitCost * 1.25).toFixed(2)) : 0);

    setDraftUom(mat.unit || 'pcs');
    setDraftDescription(mat.description || mat.name || '');
    setDraftCategory(mat.category || 'General');
    setDraftLocation(mat.storeLocation || selectedStore || 'Main Store');
    setDraftValue(defaultPrice > 0 ? defaultPrice.toFixed(2) : '');
    if (!draftQty || Number(draftQty) <= 0) {
      setDraftQty('1.0000');
    }
  };

  // Selecting an existing grid row loads it into the editor
  const handleSelectGridRow = (idx) => {
    setSelectedRowIdx(idx);
    const row = gridRows[idx];
    if (!row) return;
    setDraftArticleId(row.material || '');
    setDraftUom(row.uom || 'pcs');
    setDraftDescription(row.description || row.articleName || '');
    setDraftCategory(row.category || '');
    setDraftLocation(row.storeLocation || 'Main Store');
    setDraftQty(Number(row.quantity || 1).toFixed(4));
    setDraftValue(Number(row.sellingPrice || 0).toFixed(2));
    setDraftDiscount(Number(row.discount || 0));
    setDraftHasNote(Boolean(row.hasNote));
    setDraftLineNote(row.lineNote || '');
  };

  const clearLineEditor = () => {
    setSelectedRowIdx(-1);
    setDraftArticleId('');
    setDraftUom('pcs');
    setDraftDescription('');
    setDraftCategory('');
    setDraftLocation(selectedStore || 'Main Store');
    setDraftQty('1.0000');
    setDraftValue('');
    setDraftDiscount(0);
    setDraftHasNote(false);
    setDraftLineNote('');
  };

  // Compute tax & line total helper
  const computeLineAmounts = (qtyVal, priceVal, discVal = 0, rateVal = taxRate, inclusive = isVatInclusive) => {
    const qty = Math.max(0, Number(qtyVal) || 0);
    const price = Math.max(0, Number(priceVal) || 0);
    const disc = Math.max(0, Number(discVal) || 0);
    const gross = Math.max(0, qty * price - disc);
    const r = Math.max(0, Number(rateVal) || 0);

    if (r <= 0) {
      return { totalAmount: Number(gross.toFixed(2)), taxAmount: 0, netAmount: Number(gross.toFixed(2)) };
    }
    if (inclusive) {
      const net = gross / (1 + r / 100);
      const tax = gross - net;
      return {
        totalAmount: Number(gross.toFixed(2)),
        taxAmount: Number(tax.toFixed(2)),
        netAmount: Number(net.toFixed(2)),
      };
    }
    const tax = gross * (r / 100);
    return {
      totalAmount: Number((gross + tax).toFixed(2)),
      taxAmount: Number(tax.toFixed(2)),
      netAmount: Number(gross.toFixed(2)),
    };
  };

  // Recompute tax amounts when taxRate or Purpose changes
  useEffect(() => {
    setGridRows((prev) =>
      prev.map((row) => {
        const calc = computeLineAmounts(row.quantity, row.sellingPrice, row.discount, taxRate, isVatInclusive);
        return {
          ...row,
          totalAmount: calc.totalAmount,
          taxAmount: calc.taxAmount,
          netAmount: calc.netAmount,
        };
      })
    );
  }, [taxRate, isVatInclusive]);

  // Handle Purpose change (automatically adjusts tax convention for Export/Sample)
  const handlePurposeChange = (nextPurpose) => {
    setPurpose(nextPurpose);
    const opt = PURPOSE_OPTIONS.find((p) => p.id === nextPurpose);
    if (opt && opt.taxOverride !== null && opt.taxOverride !== undefined) {
      setTaxRate(opt.taxOverride);
    } else if (systemSettings.taxRate !== undefined) {
      setTaxRate(systemSettings.taxRate);
    }
  };

  // ── Add / Update Line Item into Grid ─────────────────────────────────────
  const handleAddOrUpdateLine = () => {
    setError('');
    if (!draftArticleId) {
      setError('Please select an Article under the Direct tab before clicking Add.');
      return;
    }
    const mat = materials.find((m) => String(m._id) === String(draftArticleId));
    if (!mat) {
      setError('Selected article could not be resolved from inventory.');
      return;
    }
    const qty = Number(draftQty);
    if (!qty || qty <= 0) {
      setError('Quantity must be greater than zero.');
      return;
    }
    const price = Number(draftValue);
    if (Number.isNaN(price) || price < 0) {
      setError('Value / Unit Price must be 0 or greater.');
      return;
    }

    const available = getLocationStock(mat, draftLocation);
    if (qty > available && !systemSettings.allowNegativeStock) {
      setError(
        `Insufficient Stock for "${mat.name}" in "${draftLocation}": Available ${available} ${mat.unit || ''}, Requested ${qty}.`
      );
      return;
    }

    const calc = computeLineAmounts(qty, price, draftDiscount, taxRate, isVatInclusive);

    const newRow = {
      material: mat._id,
      articleCode: mat.code || `ART-${String(mat._id).slice(-5).toUpperCase()}`,
      articleName: mat.name,
      description: draftDescription.trim() || mat.name,
      uom: draftUom || mat.unit || 'pcs',
      category: draftCategory || mat.category || 'General',
      storeLocation: draftLocation || selectedStore || 'Main Store',
      currentStock: available,
      unitCost: Number(mat.unitCost || 0),
      sellingPrice: price,
      quantity: qty,
      discount: Number(draftDiscount || 0),
      hasNote: Boolean(draftHasNote && draftLineNote.trim()),
      lineNote: draftHasNote ? draftLineNote.trim() : '',
      totalAmount: calc.totalAmount,
      taxAmount: calc.taxAmount,
      netAmount: calc.netAmount,
    };

    if (selectedRowIdx >= 0 && selectedRowIdx < gridRows.length) {
      setGridRows((prev) => prev.map((r, idx) => (idx === selectedRowIdx ? newRow : r)));
    } else {
      setGridRows((prev) => [...prev, newRow]);
    }
    clearLineEditor();
  };

  const handleRemoveSelectedLine = () => {
    if (gridRows.length === 0) return;
    const targetIdx = selectedRowIdx >= 0 ? selectedRowIdx : gridRows.length - 1;
    setGridRows((prev) => prev.filter((_, idx) => idx !== targetIdx));
    clearLineEditor();
  };

  // ── Totals & Withholding Summary Calculations ────────────────────────────
  const { subTotalNet, totalTaxAmount, totalDiscountAmount, grossTotal, withholdingAmount, grandTotal } =
    useMemo(() => {
      let netSum = 0;
      let taxSum = 0;
      let grossSum = 0;
      let discSum = 0;

      for (const r of gridRows) {
        netSum += Number(r.netAmount || 0);
        taxSum += Number(r.taxAmount || 0);
        grossSum += Number(r.totalAmount || 0);
        discSum += Number(r.discount || 0);
      }

      const whRate = withholdingEnabled ? Math.max(0, Number(withholdingRate) || 0) : 0;
      // Statutory withholding is computed on the pre-tax Sub Total (netSum)
      const whAmt = withholdingEnabled ? Number(((netSum * whRate) / 100).toFixed(2)) : 0;
      const finalGrand = Number(Math.max(0, grossSum - whAmt).toFixed(2));

      return {
        subTotalNet: Number(netSum.toFixed(2)),
        totalTaxAmount: Number(taxSum.toFixed(2)),
        totalDiscountAmount: Number(discSum.toFixed(2)),
        grossTotal: Number(grossSum.toFixed(2)),
        withholdingAmount: whAmt,
        grandTotal: finalGrand,
      };
    }, [gridRows, withholdingEnabled, withholdingRate]);

  useEffect(() => {
    if (!isCredit) {
      setAmountPaid(grandTotal);
    }
  }, [isCredit, grandTotal]);

  const creditBalance = useMemo(() => {
    if (!isCredit) return 0;
    return Math.max(0, Number((grandTotal - (Number(amountPaid) || 0)).toFixed(2)));
  }, [isCredit, grandTotal, amountPaid]);

  // ── Initialize New (F4) ──────────────────────────────────────────────────
  const handleNewVoucher = useCallback(() => {
    setEditingSale(null);
    setGridRows([]);
    clearLineEditor();
    setSelectedCustomer(null);
    setRemark('');
    setPurpose('Standard Sale');
    setWithholdingEnabled(false);
    setAmountPaid(0);
    setAttachments([]);
    setError('');
    setSaleDate(getLocalDateString(new Date()));
    if (systemSettings.taxRate !== undefined) {
      setTaxRate(systemSettings.taxRate);
    }
    fetchNextVoucherNo(salesMode);
  }, [fetchNextVoucherNo, salesMode, systemSettings.taxRate]);

  // ── Refresh (F6) ─────────────────────────────────────────────────────────
  const handleRefreshAll = useCallback(() => {
    loadSettings();
    loadCustomers();
    loadMaterials();
    loadRecentSales();
    if (!editingSale) fetchNextVoucherNo(salesMode);
  }, [loadSettings, loadCustomers, loadMaterials, loadRecentSales, fetchNextVoucherNo, salesMode, editingSale]);

  // ── Build Draft Sale for Preview (F3) & Thermal Print ────────────────────
  const buildDraftSaleForPreview = useCallback(() => {
    return {
      _id: editingSale?._id || 'draft-sale',
      voucherType: salesMode,
      voucherNo: voucherNo || (isCredit ? 'CrSV-DRAFT' : 'CSV-DRAFT'),
      date: saleDate,
      customerName: selectedCustomer ? selectedCustomer.name : isCredit ? 'Credit Customer' : 'Walk-in Customer',
      customerPhone: selectedCustomer?.phone || '',
      customerAddress: selectedCustomer?.address || '',
      tin: selectedCustomer?.tinNumber || '',
      paymentType: isCredit ? 'credit' : 'cash',
      paymentStatus: isCredit
        ? Number(amountPaid) >= grandTotal
          ? 'paid'
          : Number(amountPaid) > 0
            ? 'partial'
            : 'unpaid'
        : 'paid',
      amountPaid: isCredit ? Number(amountPaid) || 0 : grandTotal,
      dueDate: isCredit ? dueDate : null,
      remark,
      purpose,
      notes: remark,
      taxRate: Number(taxRate) || 0,
      taxableAmount: subTotalNet,
      vatAmount: totalTaxAmount,
      taxAmount: totalTaxAmount,
      withholdingEnabled,
      withholdingAmount,
      totalRevenue: grandTotal,
      grandTotal,
      storeLocation: selectedStore,
      status: editingSale?.status || 'draft_preview',
      isPreviewDraft: !editingSale,
      items:
        gridRows.length > 0
          ? gridRows.map((r) => ({
            material: r.material,
            code: r.articleCode,
            description: r.description || r.articleName,
            quantity: r.quantity,
            sellingPrice: r.sellingPrice,
            totalRevenue: r.totalAmount,
            taxAmount: r.taxAmount,
            uom: r.uom,
            lineNote: r.lineNote,
          }))
          : [{ description: 'No line items yet', quantity: 1, sellingPrice: 0, totalRevenue: 0 }],
    };
  }, [
    editingSale,
    salesMode,
    voucherNo,
    isCredit,
    saleDate,
    selectedCustomer,
    amountPaid,
    grandTotal,
    dueDate,
    remark,
    purpose,
    taxRate,
    subTotalNet,
    totalTaxAmount,
    withholdingEnabled,
    withholdingAmount,
    selectedStore,
    gridRows,
  ]);

  const handleShowPreview = useCallback(() => {
    if (gridRows.length === 0) {
      setError('Add at least one line item to the grid before opening Show Preview (F3).');
      return;
    }
    setError('');
    setCurrentBillSale(buildDraftSaleForPreview());
    setThermalBillOpen(true);
  }, [gridRows.length, buildDraftSaleForPreview]);

  // ── Save / Submit Voucher (F5) ───────────────────────────────────────────
  const handleSaveVoucher = useCallback(
    async (e) => {
      if (e?.preventDefault) e.preventDefault();
      setError('');

      // 1. Cash vs Credit customer rule validation
      if (isCredit && (!selectedCustomer || selectedCustomer.customerType === 'walk_in')) {
        setError('Credit Sales (CrSV) require selecting a registered credit-enabled customer.');
        return;
      }

      if (gridRows.length === 0) {
        setError('Please add at least one valid line item using the Direct tab and Add button.');
        return;
      }

      // 2. Stock validation (live location balance when available)
      for (const r of gridRows) {
        const liveMat = materials.find((m) => String(m._id) === String(r.material));
        const available = liveMat ? getLocationStock(liveMat, r.storeLocation) : Number(r.currentStock || 0);
        if (r.quantity > available && !systemSettings.allowNegativeStock) {
          setError(
            `Insufficient stock for "${r.articleName}" (${r.articleCode}) in "${r.storeLocation || selectedStore}": Available ${available} ${r.uom}, requested ${r.quantity}.`
          );
          return;
        }
      }

      // 3. Credit Terms, Due Date, Overdue Balance & Credit Limit check for Credit Sales
      if (isCredit) {
        if (dueDate && saleDate && dueDate < saleDate) {
          setError('Credit Due Date cannot be earlier than the Issue Date.');
          return;
        }
        if (selectedCustomer && Number(selectedCustomer.overdueBalance) > 0) {
          const proceedOverdue = window.confirm(
            `Overdue Balance Warning: Customer "${selectedCustomer.name}" has ${selectedCustomer.overdueCount || 1
            } overdue invoice(s) totaling ${formatETB(selectedCustomer.overdueBalance)}. Proceed with Credit Sales?`
          );
          if (!proceedOverdue) return;
        }
        if (selectedCustomer && Number(selectedCustomer.creditLimit) > 0) {
          const projected = Number(selectedCustomer.currentBalance || 0) + creditBalance;
          if (projected > Number(selectedCustomer.creditLimit)) {
            const proceed = window.confirm(
              `Credit Limit Warning: Customer "${selectedCustomer.name}" has limit ${formatETB(
                selectedCustomer.creditLimit
              )}. Current AR: ${formatETB(selectedCustomer.currentBalance || 0)}. This voucher brings exposure to ${formatETB(projected)}. Proceed?`
            );
            if (!proceed) return;
          }
        }
      }

      setSubmitting(true);
      const payload = {
        voucherType: salesMode,
        voucherNo: voucherNo.trim() || undefined,
        date: saleDate,
        customerName: selectedCustomer ? selectedCustomer.name : 'Walk-in / Cash Customer',
        customerPhone: selectedCustomer?.phone || '',
        customerAddress: selectedCustomer?.address || '',
        tin: selectedCustomer?.tinNumber || '',
        paymentType: isCredit ? 'credit' : 'cash',
        paymentStatus: isCredit
          ? Number(amountPaid) >= grandTotal
            ? 'paid'
            : Number(amountPaid) > 0
              ? 'partial'
              : 'unpaid'
          : 'paid',
        amountPaid: isCredit ? Number(amountPaid) || 0 : grandTotal,
        creditTerms: isCredit ? `Net ${creditTermsDays} Days` : '',
        dueDate: isCredit ? dueDate : null,
        remark: remark.trim(),
        notes: remark.trim(),
        purpose,
        reference: isCredit ? `Net ${creditTermsDays} Days` : paymentMethod,
        taxRate: Number(taxRate) || 0,
        taxableAmount: subTotalNet,
        subTotal: subTotalNet,
        vatAmount: totalTaxAmount,
        taxAmount: totalTaxAmount,
        isVatInclusive,
        withholdingEnabled,
        withholdingRate: withholdingEnabled ? Number(withholdingRate) || 0 : 0,
        withholdingAmount,
        totalRevenue: grandTotal,
        grandTotal,
        store: selectedStore,
        storeLocation: selectedStore,
        attachments,
        items: gridRows.map((r) => ({
          material: r.material,
          articleCode: r.articleCode,
          articleName: r.articleName,
          description: r.description,
          uom: r.uom,
          category: r.category,
          storeLocation: r.storeLocation,
          quantity: Number(r.quantity),
          sellingPrice: Number(r.sellingPrice),
          unitCost: Number(r.unitCost || 0),
          discount: Number(r.discount || 0),
          taxRate: Number(taxRate) || 0,
          taxAmount: Number(r.taxAmount || 0),
          subTotal: Number(r.netAmount || 0),
          totalRevenue: Number(r.totalAmount || 0),
          hasNote: Boolean(r.hasNote),
          lineNote: r.lineNote || '',
        })),
      };

      try {
        let savedSale = null;
        if (editingSale) {
          if (['posted', 'voided'].includes(editingSale.status)) {
            setError(`Voucher #${editingSale.voucherNo || ''} is already "${editingSale.status}" and cannot be edited again.`);
            setSubmitting(false);
            return;
          }
          const res = await api.put(`/transactions/${editingSale._id}`, payload);
          savedSale = res.data;
          setEditingSale(null);
          setWorkflowSuccessMsg(`Voucher ${savedSale.voucherNo || ''} updated successfully.`);
          setTimeout(() => setWorkflowSuccessMsg(''), 5000);
        } else {
          const res = await api.post('/transactions', payload);
          savedSale = res.data;
        }

        setSuccessVoucher(savedSale);
        setCurrentBillSale(savedSale);
        if (autoPrintOnSave) {
          setThermalBillOpen(true);
        }
        handleNewVoucher();
        loadMaterials();
        loadRecentSales();
        onSuccess?.(savedSale);
      } catch (err) {
        setError(err.response?.data?.message || 'Failed to save sales voucher.');
      } finally {
        setSubmitting(false);
      }
    },
    [
      isCredit,
      selectedCustomer,
      gridRows,
      materials,
      getLocationStock,
      autoPrintOnSave,
      systemSettings.allowNegativeStock,
      creditBalance,
      salesMode,
      voucherNo,
      saleDate,
      amountPaid,
      grandTotal,
      creditTermsDays,
      dueDate,
      remark,
      purpose,
      paymentMethod,
      taxRate,
      subTotalNet,
      totalTaxAmount,
      isVatInclusive,
      withholdingEnabled,
      withholdingRate,
      withholdingAmount,
      selectedStore,
      attachments,
      editingSale,
      handleNewVoucher,
      loadMaterials,
      loadRecentSales,
      onSuccess,
    ]
  );

  // ── Keyboard Shortcuts (F4 New, F5 Save, F3 Preview, F6 Refresh) ─────────
  useEffect(() => {
    const onKeyDown = (e) => {
      if (e.key === 'F4') {
        e.preventDefault();
        handleNewVoucher();
      } else if (e.key === 'F5') {
        e.preventDefault();
        handleSaveVoucher();
      } else if (e.key === 'F3') {
        e.preventDefault();
        handleShowPreview();
      } else if (e.key === 'F6') {
        e.preventDefault();
        handleRefreshAll();
      }
    };
    window.addEventListener('keydown', onKeyDown);
    return () => window.removeEventListener('keydown', onKeyDown);
  }, [handleNewVoucher, handleSaveVoucher, handleShowPreview, handleRefreshAll]);

  // ── Edit / Approval / Customer Creation Helpers ──────────────────────────
  const handleStartEditSale = (sale) => {
    if (sale.status === 'posted' || sale.status === 'voided') {
      setError(`Cannot edit voucher #${sale.voucherNo || ''} because it is already "${sale.status}". Once performed and posted, transactions cannot be edited again.`);
      return;
    }
    setEditingSale(sale);
    const mode = sale.voucherType === 'credit_sale' || sale.voucherType === 'credit_sales' ? 'credit_sale' : 'cash_sale';
    setSalesMode(mode);
    setVoucherNo(sale.voucherNo || '');
    setRemark(sale.remark || sale.notes || '');
    setPurpose(sale.purpose || 'Standard Sale');
    setSelectedStore(sale.storeLocation || 'Main Store');
    setWithholdingEnabled(Boolean(sale.withholdingEnabled));
    if (sale.withholdingRate !== undefined) setWithholdingRate(sale.withholdingRate);
    if (sale.taxRate !== undefined) setTaxRate(sale.taxRate);
    if (sale.amountPaid !== undefined) setAmountPaid(sale.amountPaid);
    if (Array.isArray(sale.attachments)) setAttachments(sale.attachments);

    if (sale.customerName) {
      const matchedCust = customers.find((c) => c.name === sale.customerName);
      setSelectedCustomer(
        matchedCust || {
          name: sale.customerName,
          phone: sale.customerPhone || '',
          address: sale.customerAddress || '',
          tinNumber: sale.tin || '',
        }
      );
    }

    if (Array.isArray(sale.items)) {
      const mapped = sale.items.map((it) => {
        const matId = typeof it.material === 'object' ? it.material?._id : it.material;
        const liveMat = materials.find((m) => String(m._id) === String(matId));
        const qty = Number(it.quantity || 1);
        const price = Number(it.sellingPrice ?? it.unitCost ?? 0);
        const calc = computeLineAmounts(qty, price, it.discount || 0, sale.taxRate ?? taxRate, sale.isVatInclusive ?? isVatInclusive);
        return {
          material: matId || '',
          articleCode: it.articleCode || liveMat?.code || '',
          articleName: it.articleName || liveMat?.name || it.description || 'Item',
          description: it.description || liveMat?.name || 'Item',
          uom: it.uom || liveMat?.unit || 'pcs',
          category: it.category || liveMat?.category || 'General',
          storeLocation: it.storeLocation || sale.storeLocation || 'Main Store',
          currentStock: liveMat ? getLocationStock(liveMat, it.storeLocation || sale.storeLocation) : 0,
          unitCost: Number(it.unitCost || liveMat?.unitCost || 0),
          sellingPrice: price,
          quantity: qty,
          discount: Number(it.discount || 0),
          hasNote: Boolean(it.hasNote && it.lineNote),
          lineNote: it.lineNote || '',
          totalAmount: Number(it.totalRevenue || calc.totalAmount),
          taxAmount: Number(it.taxAmount || calc.taxAmount),
          netAmount: Number(it.subTotal || calc.netAmount),
        };
      });
      setGridRows(mapped);
    }
    window.scrollTo({ top: 0, behavior: 'smooth' });
  };

  const handleCreateNewCustomer = async (e) => {
    e.preventDefault();
    if (!newCustomerForm.name.trim()) return;
    setSavingCustomer(true);
    try {
      const res = await api.post('/customers', {
        ...newCustomerForm,
        customerType: isCredit ? 'credit' : newCustomerForm.customerType,
      });
      const created = res.data;
      setCustomers((prev) => [created, ...prev]);
      setSelectedCustomer(created);
      setNewCustomerModalOpen(false);
      setCustomerLookupOpen(false);
      setNewCustomerForm({
        name: '',
        phone: '',
        address: '',
        email: '',
        tinNumber: '',
        creditLimit: 50000,
        customerType: isCredit ? 'credit' : 'regular',
        notes: '',
      });
    } catch (err) {
      setError(err.response?.data?.message || 'Failed to save customer.');
    } finally {
      setSavingCustomer(false);
    }
  };

  const openApproveModal = (sale, action) => {
    const moduleKey = isCredit ? 'creditSales' : 'cashSales';
    const priv = checkActionPrivilege(action, sale, moduleKey);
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
      const res = await api.post(`/transactions/${approveTxn._id}/advance`, {
        action: approveAction,
        password,
        note,
      });
      setApproveOpen(false);
      const nextStatus = (res.data?.transaction?.status || approveAction || '').toLowerCase();
      const vNo = res.data?.transaction?.voucherNo || approveTxn.voucherNo;
      if (['approved', 'posted'].includes(nextStatus)) {
        setWorkflowSuccessMsg(
          `Voucher ${vNo} (${nextStatus}) completed and moved to Sub System → ${isCredit ? 'Credit Sales Voucher' : 'Cash Sales Voucher'}.`
        );
      } else {
        setWorkflowSuccessMsg(
          `Voucher ${vNo} moved to "${nextStatus}".`
        );
      }
      setTimeout(() => setWorkflowSuccessMsg(''), 6000);
      loadRecentSales();
      loadMaterials();
    } catch (err) {
      const msg = err.response?.data?.message || 'Workflow action failed.';
      setApproveError(msg);
      if (err.response?.status === 403) {
        setPrivWarning({
          title: 'Access Denied — Privilege Required',
          actionLabel: approveAction,
          privilegeKey: approveAction,
          message: msg,
        });
      }
    } finally {
      setApproveLoading(false);
    }
  };

  const handleBulkDeleteSales = async () => {
    if (!selectedSales.size) return;
    const priv = checkActionPrivilege('delete', null, isCredit ? 'creditSales' : 'cashSales');
    if (!priv.allowed) {
      setPrivWarning(priv);
      return;
    }
    if (!confirm(`Move ${selectedSales.size} selected sale voucher(s) to Recycle Bin?`)) return;
    try {
      await api.delete('/transactions/bulk', { data: { ids: Array.from(selectedSales) } });
      setSelectedSales(new Set());
      setWorkflowSuccessMsg(`${selectedSales.size} voucher(s) moved to Recycle Bin.`);
      setTimeout(() => setWorkflowSuccessMsg(''), 5000);
      loadRecentSales();
      loadMaterials();
    } catch (err) {
      const msg = err.response?.data?.message || 'Bulk void failed';
      setPrivWarning({
        title: err.response?.status === 403 ? 'No Privilege — Delete Denied' : 'Void / Delete Failed',
        actionLabel: 'Void / Delete Selected',
        privilegeKey: 'voidTransactions',
        message: msg,
      });
    }
  };

  const filteredCustomers = useMemo(() => {
    const q = customerSearch.trim().toLowerCase();
    return customers.filter((c) => {
      if (isCredit && c.customerType === 'walk_in') return false;
      if (!q) return true;
      return (
        c.name?.toLowerCase().includes(q) ||
        c.phone?.includes(q) ||
        c.tinNumber?.includes(q) ||
        c.address?.toLowerCase().includes(q)
      );
    });
  }, [customers, customerSearch, isCredit]);

  const selectedArticleObj = useMemo(
    () => materials.find((m) => String(m._id) === String(draftArticleId)),
    [materials, draftArticleId]
  );

  // ═════════════════════════════════════════════════════════════════════════
  // RENDER: 4-ZONE ERP SALES VOUCHER WORKSPACE
  // ═════════════════════════════════════════════════════════════════════════
  return (
    <div className="space-y-5 max-w-[1440px] mx-auto pb-12">
      {/* Main ERP Voucher Container (Matching Reference Screen Hierarchy) */}
      <div className="rounded-2xl border border-slate-300 bg-slate-100/90 shadow-md overflow-hidden">
        {/* ══ ZONE 1: TOP ACTION TOOLBAR ══ */}
        <div className="flex flex-wrap items-center justify-between gap-3 bg-gradient-to-b from-slate-200/90 to-slate-100 border-b border-slate-300 px-3 py-2.5">
          {/* Framed Colorful Ribbon Action Buttons */}
          <div className="flex flex-wrap items-center gap-2 p-1.5 rounded-xl bg-white/85 border border-slate-300/90 shadow-2xs">
            <button
              type="button"
              onClick={handleNewVoucher}
              className="flex flex-col items-center justify-center min-w-[74px] min-h-[54px] px-3 py-1.5 rounded-xl bg-gradient-to-b from-emerald-50 to-emerald-100/85 hover:from-emerald-100 hover:to-emerald-200/85 border-2 border-emerald-400 text-emerald-950 shadow-xs hover:shadow-md active:scale-95 transition cursor-pointer group"
              title="Initialize new voucher (F4)"
            >
              <FilePlus2 size={20} strokeWidth={2.3} className="text-emerald-600 group-hover:scale-105 transition-transform mb-0.5" />
              <span className="text-[11px] font-bold leading-tight text-center tracking-tight">New (F4)</span>
            </button>

            <button
              type="button"
              onClick={handleSaveVoucher}
              disabled={submitting}
              className={`flex flex-col items-center justify-center min-w-[80px] min-h-[54px] px-3.5 py-1.5 rounded-xl border-2 text-white shadow-sm hover:shadow-md active:scale-95 transition cursor-pointer group disabled:opacity-50 ${isCredit
                ? 'bg-gradient-to-b from-amber-500 to-amber-600 hover:from-amber-600 hover:to-amber-700 border-amber-700'
                : 'bg-gradient-to-b from-blue-600 to-blue-700 hover:from-blue-700 hover:to-blue-800 border-blue-800'
                }`}
              title="Validate and Save / Post Sales Voucher (F5)"
            >
              {submitting ? (
                <RefreshCw size={20} strokeWidth={2.3} className="animate-spin text-white mb-0.5" />
              ) : (
                <Save size={20} strokeWidth={2.3} className="text-white group-hover:scale-105 transition-transform mb-0.5" />
              )}
              <span className="text-[11px] font-extrabold leading-tight text-center tracking-tight">
                {editingSale ? 'Update (F5)' : autoPrintOnSave ? 'Save & Print (F5)' : 'Save (F5)'}
              </span>
            </button>

            <label
              className={`hidden sm:flex flex-col items-center justify-center min-w-[74px] min-h-[54px] px-2.5 py-1.5 rounded-xl border-2 cursor-pointer text-[11px] font-bold shadow-xs hover:shadow-md active:scale-95 transition select-none ${autoPrintOnSave
                ? 'bg-gradient-to-b from-violet-100 to-purple-100 border-violet-500 text-violet-950'
                : 'bg-gradient-to-b from-violet-50/80 to-white hover:from-violet-100/70 hover:to-violet-50 border-violet-300 text-violet-900'
                }`}
              title="Automatically open Print Voucher view immediately after F5 Save"
            >
              <input
                type="checkbox"
                checked={autoPrintOnSave}
                onChange={(e) => setAutoPrintOnSave(e.target.checked)}
                className="rounded border-violet-400 text-violet-600 focus:ring-violet-500 h-4 w-4 mb-1 cursor-pointer"
              />
              <span className="leading-tight">Auto Print</span>
            </label>

            <button
              type="button"
              onClick={() => setAttachModalOpen(true)}
              className="relative flex flex-col items-center justify-center min-w-[78px] min-h-[54px] px-3 py-1.5 rounded-xl bg-gradient-to-b from-indigo-50 to-indigo-100/85 hover:from-indigo-100 hover:to-indigo-200/85 border-2 border-indigo-400 text-indigo-950 shadow-xs hover:shadow-md active:scale-95 transition cursor-pointer group"
              title="Attach delivery notes, LPOs, or payment slips"
            >
              <Paperclip size={20} strokeWidth={2.3} className="text-indigo-600 group-hover:scale-105 transition-transform mb-0.5" />
              <span className="text-[11px] font-bold leading-tight text-center tracking-tight">Attach File</span>
              {attachments.length > 0 && (
                <span className="absolute -top-1.5 -right-1.5 rounded-full bg-indigo-600 text-white text-[10px] font-black px-1.5 py-0.2 border-2 border-white shadow-xs">
                  {attachments.length}
                </span>
              )}
            </button>

            <button
              type="button"
              onClick={handleShowPreview}
              className="flex flex-col items-center justify-center min-w-[98px] min-h-[54px] px-3 py-1.5 rounded-xl bg-gradient-to-b from-amber-50 to-orange-100/80 hover:from-amber-100 hover:to-orange-200/80 border-2 border-amber-400 text-amber-950 shadow-xs hover:shadow-md active:scale-95 transition cursor-pointer group"
              title="Preview fiscal voucher before posting (F3)"
            >
              <FileSearch size={20} strokeWidth={2.3} className="text-amber-600 group-hover:scale-105 transition-transform mb-0.5" />
              <span className="text-[11px] font-bold leading-tight text-center tracking-tight">Show Preview (F3)</span>
            </button>

            <button
              type="button"
              onClick={handleRefreshAll}
              className="flex flex-col items-center justify-center min-w-[80px] min-h-[54px] px-3 py-1.5 rounded-xl bg-gradient-to-b from-sky-50 to-cyan-100/85 hover:from-sky-100 hover:to-cyan-200/85 border-2 border-sky-400 text-sky-950 shadow-xs hover:shadow-md active:scale-95 transition cursor-pointer group"
              title="Refresh stock balances, customers, and voucher sequence (F6)"
            >
              <RefreshCw
                size={20}
                strokeWidth={2.3}
                className={`text-sky-600 group-hover:scale-105 transition-transform mb-0.5 ${loadingMaster ? 'animate-spin' : ''}`}
              />
              <span className="text-[11px] font-bold leading-tight text-center tracking-tight">Refresh (F6)</span>
            </button>

            <button
              type="button"
              onClick={() => {
                if (onClose) onClose();
                else navigate(-1);
              }}
              className="flex flex-col items-center justify-center min-w-[66px] min-h-[54px] px-3 py-1.5 rounded-xl bg-gradient-to-b from-rose-50 to-rose-100/85 hover:from-rose-100 hover:to-rose-200/85 border-2 border-rose-400 text-rose-950 shadow-xs hover:shadow-md active:scale-95 transition cursor-pointer group"
              title="Exit Sales Voucher screen"
            >
              <XCircle size={20} strokeWidth={2.3} className="text-rose-600 group-hover:scale-105 transition-transform mb-0.5" />
              <span className="text-[11px] font-bold leading-tight text-center tracking-tight">Exit</span>
            </button>
          </div>
        </div>

        {/* Validation / Status Alerts */}
        {editingSale && (
          <div className="bg-amber-100 border-b border-amber-300 px-4 py-2 text-xs text-amber-950 flex items-center justify-between">
            <span className="font-bold">
              Editing Voucher #{editingSale.voucherNo} — modify lines or metadata and click Update (F5).
            </span>
            <button
              type="button"
              onClick={handleNewVoucher}
              className="underline font-bold text-amber-900 hover:text-amber-950"
            >
              Cancel Edit
            </button>
          </div>
        )}
        {error && (
          <div className="bg-rose-50 border-b border-rose-200 px-4 py-2.5 text-xs text-rose-700 font-semibold flex items-center justify-between gap-2">
            <div className="flex items-center gap-2">
              <AlertTriangle size={15} className="text-rose-600 shrink-0" />
              <span>{error}</span>
            </div>
            <button type="button" onClick={() => setError('')} className="text-rose-600 hover:underline font-bold">
              Dismiss
            </button>
          </div>
        )}

        {/* ══ 2-COLUMN WORKSPACE: LEFT (Zones 2A + 3A + Grid) | RIGHT (Zones 2B + 3B + 4) ══ */}
        <div className="grid grid-cols-1 lg:grid-cols-12">
          {/* ─── LEFT WORKSPACE (8 Cols) ─────────────────────────────────── */}
          <div className="lg:col-span-8 p-3 space-y-2.5 border-b lg:border-b-0 lg:border-r border-slate-300 bg-slate-100/70">
            {/* ZONE 2A: Customer Selection Bar */}
            <div className="flex flex-wrap items-center gap-2">
              <label className="text-xs font-bold text-slate-700 w-20 shrink-0">
                Customer {isCredit && <span className="text-rose-600">*</span>}
              </label>

              {/* Select Customer Dropdown */}
              <SearchableSelect
                value={selectedCustomer?._id || (selectedCustomer?.customerType === 'walk_in' ? '__WALK_IN__' : '')}
                onChange={(e) => {
                  const val = e.target.value;
                  if (val === '__WALK_IN__') {
                    setSelectedCustomer({ name: 'Walk-in / Cash Customer', customerType: 'walk_in' });
                  } else if (!val) {
                    setSelectedCustomer(null);
                  } else {
                    const c = customers.find((x) => String(x._id) === String(val));
                    setSelectedCustomer(c || null);
                  }
                }}
                className="w-48 sm:w-56 h-8 rounded border border-slate-300 bg-white px-2 text-xs text-slate-800 outline-none focus:border-blue-500"
              >
                <option value="">{isCredit ? '-- Select Credit Customer --' : '-- Select Customer --'}</option>
                {!isCredit && <option value="__WALK_IN__">Walk-in / Cash Customer</option>}
                {customers
                  .filter((c) => !isCredit || c.customerType !== 'walk_in')
                  .map((c) => (
                    <option key={c._id} value={c._id}>
                      {c.name} {c.tinNumber ? `(TIN: ${c.tinNumber})` : ''}
                    </option>
                  ))}
              </SearchableSelect>

              {/* Sky-Blue Customer Info Bar + '...' Lookup Trigger (Matching Screenshot) */}
              <div className="flex-1 min-w-[200px] flex items-center h-8 rounded border border-sky-400 bg-sky-200/80 px-2.5 text-xs text-slate-900 font-semibold justify-between">
                <span className="truncate">
                  {selectedCustomer
                    ? `${selectedCustomer.name}${selectedCustomer.tinNumber ? ` · TIN: ${selectedCustomer.tinNumber}` : ''}${isCredit && selectedCustomer.creditLimit > 0
                      ? ` · Limit: ${formatNum(selectedCustomer.creditLimit)}`
                      : ''
                    }${isCredit && Number(selectedCustomer.currentBalance) > 0
                      ? ` · AR: ${formatNum(selectedCustomer.currentBalance)}`
                      : ''
                    }${isCredit && Number(selectedCustomer.overdueBalance) > 0
                      ? ` · Overdue: ${formatNum(selectedCustomer.overdueBalance)}`
                      : ''
                    }`
                    : isCredit
                      ? 'Select registered credit customer (Credit Limit & Terms checked)'
                      : 'Walk-in / Cash Customer (or pick registered customer)'}
                </span>
                <div className="flex items-center gap-1.5 ml-2 shrink-0">
                  <span
                    className={`hidden xl:inline-flex px-1.5 py-0.5 rounded text-[10px] font-black uppercase ${isCredit ? 'bg-amber-400/90 text-slate-950' : 'bg-emerald-600 text-white'
                      }`}
                  >
                    {isCredit ? 'CREDIT' : 'CASH'}
                  </span>
                  <button
                    type="button"
                    onClick={() => setCustomerLookupOpen(true)}
                    className="px-1.5 py-0.5 rounded bg-sky-300/70 hover:bg-sky-400/70 text-slate-900 font-bold flex items-center"
                    title="Open full Customer Lookup & Credit Profile"
                  >
                    <MoreHorizontal size={14} />
                  </button>
                </div>
              </div>
            </div>

            {/* Credit Terms Strip (Shown ONLY when Credit Sales is selected) */}
            {isCredit && (
              <div className="flex flex-wrap items-center gap-3 rounded-lg border border-amber-300 bg-amber-50/90 px-3 py-1.5 text-[11px]">
                <span className="font-bold text-amber-900 uppercase tracking-wider">Credit Policy:</span>
                <label className="flex items-center gap-1.5 text-amber-900 font-semibold">
                  Terms:
                  <SearchableSelect
                    value={creditTermsDays}
                    onChange={(e) => {
                      const days = Number(e.target.value);
                      setCreditTermsDays(days);
                      const d = new Date(saleDate || new Date());
                      d.setDate(d.getDate() + days);
                      setDueDate(getLocalDateString(d));
                    }}
                    className="rounded border border-amber-300 bg-white px-2 py-0.5 text-[11px] font-bold"
                  >
                    {CREDIT_TERMS_OPTIONS.map((t) => (
                      <option key={t.days} value={t.days}>{t.label}</option>
                    ))}
                  </SearchableSelect>
                </label>
                <label className="flex items-center gap-1.5 text-amber-900 font-semibold">
                  Due Date:
                  <input
                    type="date"
                    value={dueDate}
                    min={saleDate}
                    onChange={(e) => setDueDate(e.target.value)}
                    className="rounded border border-amber-300 bg-white px-2 py-0.5 text-[11px] font-mono"
                  />
                </label>
                <label className="flex items-center gap-1.5 text-amber-900 font-semibold">
                  Advance Paid:
                  <input
                    type="number"
                    min="0"
                    step="0.01"
                    value={amountPaid}
                    onChange={(e) => setAmountPaid(e.target.value)}
                    className="w-24 rounded border border-amber-300 bg-white px-2 py-0.5 text-[11px] font-mono text-right"
                  />
                </label>
                <span className="ml-auto font-mono font-bold text-rose-700">
                  Net Receivable: {formatETB(creditBalance)}
                </span>
              </div>
            )}

            {/* ZONE 3A: Direct Line-Item Entry Tab Panel */}
            <div className="rounded border border-slate-300 bg-white shadow-2xs">
              {/* Direct Tab Header */}
              <div className="flex items-center justify-between border-b border-slate-200 bg-slate-50 px-2 pt-1.5">
                <div className="inline-flex items-center gap-2 rounded-t border border-b-0 border-slate-300 bg-white px-3.5 py-1 text-xs font-bold text-slate-800 -mb-px">
                  <span>Direct</span>
                </div>
                <span className="text-[10px] font-medium text-slate-500 pb-1">
                  {selectedArticleObj
                    ? `Live Stock (${draftLocation}): ${getLocationStock(selectedArticleObj, draftLocation)} ${selectedArticleObj.unit || ''}`
                    : 'Select an Article below, set Qty & Value on right panel, then click Add'}
                </span>
              </div>

              {/* Direct Fields */}
              <div className="p-3 space-y-2 text-xs bg-slate-50/40">
                <div className="grid grid-cols-12 items-center gap-2">
                  <label className="col-span-3 sm:col-span-2 font-semibold text-slate-700">Article</label>
                  <SearchableSelect
                    value={draftArticleId}
                    onChange={(e) => handleSelectArticle(e.target.value)}
                    className="col-span-9 sm:col-span-5 h-8 rounded border border-slate-300 bg-white px-2 text-xs text-slate-900 outline-none focus:border-blue-500"
                  >
                    <option value="">-- Select Article --</option>
                    {(draftCategory
                      ? materials.filter(
                        (m) =>
                          String(m._id) === String(draftArticleId) ||
                          (m.category || '').trim().toLowerCase() === draftCategory.trim().toLowerCase()
                      )
                      : materials
                    ).map((m) => (
                      <option key={m._id} value={m._id}>
                        {m.code ? `${m.code} — ` : ''}{m.name} (Stock: {m.currentStock ?? 0} {m.unit})
                      </option>
                    ))}
                  </SearchableSelect>
                  <div className="hidden sm:block sm:col-span-5 text-[11px] text-slate-500 font-mono truncate">
                    {selectedArticleObj ? `Code: ${selectedArticleObj.code || '—'} · Cost: ${formatNum(selectedArticleObj.unitCost)}` : ''}
                  </div>
                </div>

                <div className="grid grid-cols-12 items-center gap-2">
                  <label className="col-span-3 sm:col-span-2 font-semibold text-slate-700">UOM</label>
                  <SearchableSelect
                    value={draftUom}
                    onChange={(e) => setDraftUom(e.target.value)}
                    className="col-span-9 sm:col-span-5 h-8 rounded border border-slate-300 bg-white px-2 text-xs text-slate-800 outline-none focus:border-blue-500"
                  >
                    {Array.from(new Set([draftUom, ...UOM_OPTIONS].filter(Boolean))).map((u) => (
                      <option key={u} value={u}>{u}</option>
                    ))}
                  </SearchableSelect>
                </div>

                <div className="grid grid-cols-12 items-center gap-2">
                  <label className="col-span-3 sm:col-span-2 font-semibold text-slate-700">Description</label>
                  <input
                    type="text"
                    value={draftDescription}
                    onChange={(e) => setDraftDescription(e.target.value)}
                    placeholder="Item description..."
                    className="col-span-9 sm:col-span-10 h-8 rounded border border-slate-300 bg-slate-100/70 focus:bg-white px-2.5 text-xs text-slate-800 outline-none focus:border-blue-500"
                  />
                </div>

                <div className="grid grid-cols-12 items-center gap-2">
                  <label className="col-span-3 sm:col-span-2 font-semibold text-slate-700">Category</label>
                  <SearchableSelect
                    value={draftCategory}
                    onChange={(e) => {
                      const nextCat = e.target.value;
                      setDraftCategory(nextCat);
                      if (nextCat && draftArticleId) {
                        const cur = materials.find((m) => String(m._id) === String(draftArticleId));
                        if (cur && (cur.category || '').trim().toLowerCase() !== nextCat.trim().toLowerCase()) {
                          setDraftArticleId('');
                          setDraftDescription('');
                          setDraftValue('');
                        }
                      }
                    }}
                    className="col-span-9 sm:col-span-4 h-8 rounded border border-slate-300 bg-white px-2 text-xs text-slate-800 outline-none focus:border-blue-500"
                  >
                    <option value="">-- Category --</option>
                    {Array.from(new Set([...categories, draftCategory].filter(Boolean))).map((cat) => (
                      <option key={cat} value={cat}>{cat}</option>
                    ))}
                  </SearchableSelect>

                  <label className="col-span-3 sm:col-span-2 font-semibold text-slate-700 sm:text-right">Location</label>
                  <SearchableSelect
                    value={draftLocation}
                    onChange={(e) => setDraftLocation(e.target.value)}
                    className="col-span-9 sm:col-span-4 h-8 rounded border border-slate-300 bg-white px-2 text-xs text-slate-800 outline-none focus:border-blue-500"
                  >
                    {locationOptions.map((loc) => (
                      <option key={loc} value={loc}>{loc}</option>
                    ))}
                  </SearchableSelect>
                </div>
              </div>
            </div>

            {/* Add / Remove Toolbar */}
            <div className="flex items-center justify-between bg-white border border-slate-300 rounded px-2.5 py-1.5">
              <div className="flex items-center gap-2">
                <button
                  type="button"
                  onClick={handleAddOrUpdateLine}
                  className="inline-flex items-center gap-1 rounded bg-blue-600 hover:bg-blue-700 text-white px-3 py-1 text-xs font-bold shadow-2xs transition"
                >
                  <Plus size={13} />
                  <span>{selectedRowIdx >= 0 ? `Update Row #${selectedRowIdx + 1}` : 'Add'}</span>
                </button>
                <button
                  type="button"
                  onClick={handleRemoveSelectedLine}
                  disabled={gridRows.length === 0}
                  className="inline-flex items-center gap-1 rounded border border-slate-300 bg-slate-50 hover:bg-rose-50 hover:border-rose-300 hover:text-rose-700 text-slate-700 px-3 py-1 text-xs font-bold transition disabled:opacity-40"
                >
                  <Trash2 size={13} />
                  <span>Remove</span>
                </button>
                {selectedRowIdx >= 0 && (
                  <button
                    type="button"
                    onClick={clearLineEditor}
                    className="text-[11px] font-semibold text-blue-600 hover:underline ml-1"
                  >
                    + Switch to New Line
                  </button>
                )}
              </div>

              <span className="text-[11px] text-slate-500 font-medium">
                {gridRows.length} line item(s)
              </span>
            </div>

            {/* LINE GRID TABLE (Exact Columns from Screenshot) */}
            <div className="rounded border border-slate-300 bg-white overflow-hidden">
              <div className="overflow-x-auto min-h-[260px] max-h-[340px]">
                <table className="w-full text-xs text-left border-collapse">
                  <thead className="bg-slate-100 text-slate-700 font-bold border-b border-slate-300 sticky top-0">
                    <tr>
                      <th className="py-2 px-3 border-r border-slate-200 w-28">Article Code</th>
                      <th className="py-2 px-3 border-r border-slate-200">Article Name</th>
                      <th className="py-2 px-3 border-r border-slate-200 text-right w-24">U.Price</th>
                      <th className="py-2 px-3 border-r border-slate-200 text-right w-24">Qty</th>
                      <th className="py-2 px-3 border-r border-slate-200 text-right w-28">Total Amount</th>
                      <th className="py-2 px-3 text-right w-28">Tax Amount</th>
                    </tr>
                  </thead>
                  <tbody className="divide-y divide-slate-200">
                    {gridRows.length === 0 ? (
                      <tr>
                        <td colSpan={6} className="py-16 text-center text-xs text-slate-400">
                          No line items added yet. Select an Article in the Direct tab and click <b>Add</b>.
                        </td>
                      </tr>
                    ) : (
                      gridRows.map((row, idx) => {
                        const isSelected = selectedRowIdx === idx;
                        return (
                          <tr
                            key={`${row.material}-${idx}`}
                            onClick={() => handleSelectGridRow(idx)}
                            className={`cursor-pointer transition ${isSelected ? 'bg-blue-50 text-blue-950 font-semibold' : 'hover:bg-slate-50 text-slate-800'
                              }`}
                          >
                            <td className="py-2 px-3 border-r border-slate-200 font-mono text-[11px]">
                              {row.articleCode}
                            </td>
                            <td className="py-2 px-3 border-r border-slate-200">
                              <div>{row.articleName}</div>
                              <div className="text-[10px] text-slate-400 flex items-center gap-2">
                                <span>{row.uom}</span>
                                <span>· {row.storeLocation}</span>
                                {row.lineNote && <span className="text-indigo-600">· Note: {row.lineNote}</span>}
                              </div>
                            </td>
                            <td className="py-2 px-3 border-r border-slate-200 text-right font-mono">
                              {formatNum(row.sellingPrice, 2)}
                            </td>
                            <td className="py-2 px-3 border-r border-slate-200 text-right font-mono font-bold">
                              {formatNum(row.quantity, 4)}
                            </td>
                            <td className="py-2 px-3 border-r border-slate-200 text-right font-mono font-bold">
                              {formatNum(row.totalAmount, 2)}
                            </td>
                            <td className="py-2 px-3 text-right font-mono text-slate-600">
                              {formatNum(row.taxAmount, 2)}
                            </td>
                          </tr>
                        );
                      })
                    )}
                  </tbody>
                </table>
              </div>

              {/* Bottom Record Navigator Footer (Matching Screenshot "Record 0 of 0") */}
              <div className="flex items-center justify-between border-t border-slate-200 bg-slate-50 px-3 py-1 text-[11px] text-amber-700 font-semibold">
                <div className="flex items-center gap-1.5">
                  <button
                    type="button"
                    disabled={gridRows.length === 0}
                    onClick={() => handleSelectGridRow(0)}
                    className="p-0.5 rounded hover:bg-slate-200 disabled:opacity-40"
                    title="First Row"
                  >
                    <ChevronsLeft size={13} />
                  </button>
                  <button
                    type="button"
                    disabled={gridRows.length === 0 || selectedRowIdx <= 0}
                    onClick={() => handleSelectGridRow(Math.max(0, selectedRowIdx - 1))}
                    className="p-0.5 rounded hover:bg-slate-200 disabled:opacity-40"
                    title="Previous Row"
                  >
                    <ChevronLeft size={13} />
                  </button>
                  <span className="px-1 font-mono">
                    Record {gridRows.length === 0 ? 0 : (selectedRowIdx >= 0 ? selectedRowIdx + 1 : 1)} of {gridRows.length}
                  </span>
                  <button
                    type="button"
                    disabled={gridRows.length === 0 || selectedRowIdx >= gridRows.length - 1}
                    onClick={() => handleSelectGridRow(Math.min(gridRows.length - 1, selectedRowIdx + 1))}
                    className="p-0.5 rounded hover:bg-slate-200 disabled:opacity-40"
                    title="Next Row"
                  >
                    <ChevronRight size={13} />
                  </button>
                  <button
                    type="button"
                    disabled={gridRows.length === 0}
                    onClick={() => handleSelectGridRow(gridRows.length - 1)}
                    className="p-0.5 rounded hover:bg-slate-200 disabled:opacity-40"
                    title="Last Row"
                  >
                    <ChevronsRight size={13} />
                  </button>
                </div>

                <span className="text-[10px] text-slate-500 font-normal">
                  {isCredit
                    ? 'Accounting: Dr Accounts Receivable · Cr Sales Revenue + Output VAT'
                    : 'Accounting: Dr Cash / Bank · Cr Sales Revenue + Output VAT'}
                </span>
              </div>
            </div>
          </div>

          {/* ─── RIGHT PANEL (4 Cols: Zones 2B + 3B + 4) ────────────────── */}
          <div className="lg:col-span-4 p-3.5 bg-white flex flex-col justify-between space-y-4">
            {/* TOP: Voucher Metadata + Line Input/Editor */}
            <div className="space-y-2.5 text-xs">
              {/* Explicit Payment Mode Control (Cash vs Credit) right at top of Right Panel */}
              <div className="grid grid-cols-12 items-center gap-2">
                <label className="col-span-4 font-semibold text-slate-700">Payment Mode</label>
                <div className="col-span-8 grid grid-cols-2 rounded border border-slate-300 bg-slate-100 p-0.5 gap-0.5">
                  <button
                    type="button"
                    onClick={() => {
                      setSalesMode('cash_sale');
                      setEditingSale(null);
                    }}
                    className={`h-7 rounded text-[11px] font-bold transition ${!isCredit ? 'bg-emerald-600 text-white shadow-2xs' : 'text-slate-600 hover:bg-white'
                      }`}
                  >
                    Cash (CSV)
                  </button>
                  <button
                    type="button"
                    onClick={() => {
                      setSalesMode('credit_sale');
                      setEditingSale(null);
                      if (selectedCustomer?.customerType === 'walk_in') {
                        setSelectedCustomer(null);
                      }
                    }}
                    className={`h-7 rounded text-[11px] font-bold transition ${isCredit ? 'bg-amber-500 text-slate-950 shadow-2xs' : 'text-slate-600 hover:bg-white'
                      }`}
                  >
                    Credit (CrSV)
                  </button>
                </div>
              </div>

              {/* Voucher No (Highlighted Blue matching screenshot) */}
              <div className="grid grid-cols-12 items-center gap-2">
                <label className="col-span-4 font-semibold text-slate-700">Voucher No</label>
                <div className="col-span-8 flex items-center gap-1">
                  <input
                    type="text"
                    readOnly
                    value={voucherNo || (fetchingVoucherNo ? 'Generating...' : 'Auto')}
                    className="w-full h-8 rounded border border-blue-600 bg-blue-600 px-2.5 text-xs font-mono font-bold text-white outline-none select-all"
                  />
                  <button
                    type="button"
                    onClick={() => fetchNextVoucherNo(salesMode)}
                    className="p-1.5 rounded border border-slate-200 hover:bg-slate-100 text-slate-500"
                    title="Refresh Next Voucher Number"
                  >
                    <RefreshCw size={12} className={fetchingVoucherNo ? 'animate-spin' : ''} />
                  </button>
                </div>
              </div>

              {/* Date & Payment Method (Cash) */}
              <div className="grid grid-cols-12 items-center gap-2">
                <label className="col-span-4 font-semibold text-slate-700">Issue Date</label>
                <div className="col-span-8 grid grid-cols-2 gap-1.5">
                  <input
                    type="date"
                    value={saleDate}
                    onChange={(e) => setSaleDate(e.target.value)}
                    className="h-8 rounded border border-slate-300 px-2 text-[11px] text-slate-800 outline-none focus:border-blue-500"
                  />
                  {!isCredit ? (
                    <SearchableSelect
                      value={paymentMethod}
                      onChange={(e) => setPaymentMethod(e.target.value)}
                      className="h-8 rounded border border-slate-300 bg-white px-2 text-[11px] text-slate-800 outline-none focus:border-blue-500"
                    >
                      {PAYMENT_METHODS.map((pm) => (
                        <option key={pm} value={pm}>{pm}</option>
                      ))}
                    </SearchableSelect>
                  ) : (
                    <div className="h-8 rounded border border-amber-300 bg-amber-50 px-2 flex items-center justify-center text-[10px] font-bold text-amber-800">
                      CREDIT SALE
                    </div>
                  )}
                </div>
              </div>

              {/* Remark */}
              <div className="grid grid-cols-12 items-center gap-2">
                <label className="col-span-4 font-semibold text-slate-700">Remark</label>
                <input
                  type="text"
                  value={remark}
                  onChange={(e) => setRemark(e.target.value)}
                  placeholder="Voucher-level remark..."
                  className="col-span-8 h-8 rounded border border-slate-300 px-2.5 text-xs text-slate-800 outline-none focus:border-blue-500"
                />
              </div>

              {/* Divider labeling Next Line Input vs Selected Row Editor */}
              <div className="pt-2 border-t border-slate-200 flex items-center justify-between">
                <span className="text-[10px] font-black uppercase tracking-wider text-indigo-700">
                  {selectedRowIdx >= 0 ? `Editing Selected Row #${selectedRowIdx + 1}` : 'Next Line Input (Before Add)'}
                </span>
                <span className="text-[10px] text-slate-400">
                  {selectedArticleObj ? selectedArticleObj.code || selectedArticleObj.name : 'Pick article on left'}
                </span>
              </div>

              {/* Quantity */}
              <div className="grid grid-cols-12 items-center gap-2">
                <label className="col-span-4 font-semibold text-slate-700">Quantity</label>
                <input
                  type="number"
                  step="0.0001"
                  min="0.0001"
                  value={draftQty}
                  onChange={(e) => setDraftQty(e.target.value)}
                  className="col-span-8 h-8 rounded border border-slate-300 px-2.5 text-xs font-mono font-bold text-right text-slate-900 outline-none focus:border-blue-500"
                />
              </div>

              {/* Value / Unit Price */}
              <div className="grid grid-cols-12 items-center gap-2">
                <label className="col-span-4 font-semibold text-slate-700">U-Price</label>
                <div className="col-span-8 space-y-1">
                  <input
                    type="number"
                    step="0.01"
                    min="0"
                    value={draftValue}
                    onChange={(e) => setDraftValue(e.target.value)}
                    placeholder="0.00"
                    className="w-full h-8 rounded border border-slate-300 px-2.5 text-xs font-mono font-bold text-right text-slate-900 outline-none focus:border-blue-500"
                  />
                  {selectedArticleObj && (
                    <div className="flex items-center justify-between text-[10px] px-1 text-slate-500">
                      <span>
                        Item Price:{' '}
                        <b className="font-mono text-emerald-700">
                          {Number(selectedArticleObj.sellingPrice || 0) > 0
                            ? formatNum(selectedArticleObj.sellingPrice, 2)
                            : '—'}
                        </b>
                      </span>
                      <span>
                        GRV WAC:{' '}
                        <b className="font-mono text-blue-700">
                          {formatNum(selectedArticleObj.unitCost || 0, 2)}
                        </b>
                      </span>
                    </div>
                  )}
                </div>
              </div>

              {/* Purpose */}
              <div className="grid grid-cols-12 items-center gap-2">
                <label className="col-span-4 font-semibold text-slate-700">Purpose</label>
                <SearchableSelect
                  value={purpose}
                  onChange={(e) => handlePurposeChange(e.target.value)}
                  className="col-span-8 h-8 rounded border border-slate-300 bg-white px-2 text-xs text-slate-800 outline-none focus:border-blue-500"
                >
                  {PURPOSE_OPTIONS.map((p) => (
                    <option key={p.id} value={p.id}>{p.label}</option>
                  ))}
                </SearchableSelect>
              </div>

              {/* Line Discount & Live Next-Line Amount Preview */}
              <div className="grid grid-cols-12 items-center gap-2">
                <label className="col-span-4 font-semibold text-slate-700">Line Discount</label>
                <div className="col-span-8 flex items-center gap-2">
                  <input
                    type="number"
                    step="0.01"
                    min="0"
                    value={draftDiscount}
                    onChange={(e) => setDraftDiscount(e.target.value)}
                    placeholder="0.00"
                    className="w-24 h-7 rounded border border-slate-300 px-2 text-xs font-mono text-right text-slate-900 outline-none focus:border-blue-500"
                  />
                  <span className="ml-auto text-[11px] text-slate-500 font-mono">
                    Line Est:{' '}
                    <b className="text-slate-900">Value
                      {formatNum(computeLineAmounts(draftQty, draftValue, draftDiscount, taxRate, isVatInclusive).totalAmount, 2)}
                    </b>
                  </span>
                </div>
              </div>

              {/* Lineitem Note (Checkbox + Textarea) */}
              <div className="grid grid-cols-12 items-start gap-2 pt-1">
                <label className="col-span-4 font-semibold text-slate-700 pt-1">Lineitem Note</label>
                <div className="col-span-8 flex items-start gap-2">
                  <input
                    type="checkbox"
                    checked={draftHasNote}
                    onChange={(e) => setDraftHasNote(e.target.checked)}
                    className="mt-1.5 rounded border-slate-300 text-blue-600 h-4 w-4 shrink-0"
                    title="Enable note for this line item"
                  />
                  <textarea
                    rows={2}
                    disabled={!draftHasNote}
                    value={draftLineNote}
                    onChange={(e) => setDraftLineNote(e.target.value)}
                    placeholder={draftHasNote ? 'Enter note for this line item...' : 'Check box to add line note'}
                    className="w-full rounded border border-slate-300 px-2 py-1 text-xs text-slate-800 outline-none focus:border-blue-500 disabled:bg-slate-50 disabled:text-slate-400"
                  />
                </div>
              </div>
            </div>

            {/* ── ZONE 4: TOTALS, TAX BREAKDOWN & WITHHOLDING SUMMARY ──── */}
            <div className="pt-3 border-t border-slate-200 space-y-2 text-xs">
              {/* Transparent Tax & Discount Breakdown */}
              <div className="flex items-center justify-between text-[11px] text-slate-600 px-1 gap-2">
                <div className="flex items-center gap-1.5">
                  <span>
                    VAT ({taxRate}%):{' '}
                    <b className="font-mono text-slate-900">{formatNum(totalTaxAmount, 2)}</b>
                  </span>
                  <button
                    type="button"
                    onClick={() => setIsVatInclusive((prev) => !prev)}
                    className="rounded border border-slate-300 bg-slate-100 hover:bg-slate-200 px-1.5 py-0.5 text-[10px] font-bold text-slate-700"
                    title="Toggle VAT Inclusive vs Exclusive pricing calculation"
                  >
                    {isVatInclusive ? 'Incl.' : 'Excl.'}
                  </button>
                </div>
                <label className="flex items-center gap-1 cursor-pointer">
                  <span>Tax %:</span>
                  <input
                    type="number"
                    min="0"
                    max="100"
                    value={taxRate}
                    onChange={(e) => setTaxRate(Number(e.target.value) || 0)}
                    className="w-12 rounded border border-slate-200 px-1 py-0.5 font-mono text-right text-[11px] text-slate-800"
                  />
                </label>
              </div>
              {totalDiscountAmount > 0 && (
                <div className="flex justify-between text-[11px] text-slate-500 px-1">
                  <span>Discount Total:</span>
                  <span className="font-mono">-{formatNum(totalDiscountAmount, 2)}</span>
                </div>
              )}

              {/* Sub Total (Sky-Blue Strip matching screenshot) */}
              <div className="grid grid-cols-12 items-center gap-1.5">
                <div className="col-span-4 rounded bg-sky-300/80 px-2.5 py-1.5 font-bold text-slate-900">
                  Sub Total
                </div>
                <div className="col-span-8 rounded bg-sky-300/80 px-2.5 py-1.5 font-mono font-black text-right text-slate-950">
                  {formatNum(subTotalNet, 2)}
                </div>
              </div>

              {/* Withholding (Sky-Blue Strip + Checkbox + Amount matching screenshot) */}
              <div className="grid grid-cols-12 items-center gap-1.5">
                <div className="col-span-4 rounded bg-sky-300/80 px-2.5 py-1.5 font-bold text-slate-900">
                  Withholding
                </div>
                <div className="col-span-3 rounded bg-sky-300/80 px-2 py-1.5 flex items-center justify-center gap-1.5">
                  <input
                    type="checkbox"
                    checked={withholdingEnabled}
                    onChange={(e) => setWithholdingEnabled(e.target.checked)}
                    className="rounded border-slate-500 text-blue-700 h-4 w-4 cursor-pointer"
                    title="Apply statutory Withholding Tax deduction"
                  />
                  {withholdingEnabled && (
                    <input
                      type="number"
                      min="0"
                      max="100"
                      step="0.5"
                      value={withholdingRate}
                      onChange={(e) => setWithholdingRate(e.target.value)}
                      className="w-10 rounded bg-white px-1 text-[10px] font-mono text-right font-bold"
                      title="Withholding %"
                    />
                  )}
                </div>
                <div className="col-span-5 rounded bg-sky-300/80 px-2.5 py-1.5 font-mono font-black text-right text-slate-950">
                  {formatNum(withholdingAmount, 2)}
                </div>
              </div>

              {/* Grand Total (Sky-Blue Strip matching screenshot) */}
              <div className="grid grid-cols-12 items-center gap-1.5">
                <div className="col-span-4 rounded bg-sky-400/90 px-2.5 py-2 font-black text-slate-950">
                  Grand Total
                </div>
                <div className="col-span-8 rounded bg-sky-400/90 px-2.5 py-2 font-mono font-black text-sm text-right text-slate-950">
                  {formatNum(grandTotal, 2)}
                </div>
              </div>

              {/* Explicit Cash vs Credit Accounting / Settlement Cue */}
              <div
                className={`rounded border px-2.5 py-1.5 text-[10px] flex items-center justify-between ${isCredit
                  ? 'border-amber-200 bg-amber-50 text-amber-900'
                  : 'border-emerald-200 bg-emerald-50 text-emerald-900'
                  }`}
              >
                <span className="font-semibold truncate">
                  {isCredit
                    ? `Dr Accounts Receivable (${creditTermsDays}d)`
                    : `Dr Cash / ${paymentMethod} Settlement`}
                </span>
                <span className="font-mono font-bold shrink-0 ml-2">
                  {isCredit ? `Due ${formatETB(creditBalance)}` : `Paid ${formatETB(grandTotal)}`}
                </span>
              </div>
            </div>
          </div>
        </div>
      </div>

      {/* ══ COLLAPSIBLE RECENT CASH / CREDIT SALES LEDGER ════════════════════ */}
      <div className="rounded-2xl bg-white p-5 shadow-soft border border-slate-200/80 space-y-4">
        <div className="flex items-center justify-between">
          <div className="flex items-center gap-2">
            <Clock size={16} className="text-slate-500" />
            <h3 className="text-sm font-bold text-slate-900 tracking-tight">
              Recent {isCredit ? 'Credit (CrSV)' : 'Cash (CSV)'} Sales Ledger
            </h3>
            <span className="text-xs text-slate-400">({recentSales.length} awaiting approval/posting)</span>
          </div>

          <div className="flex items-center gap-3">
            <button
              type="button"
              onClick={() => navigate(isCredit ? '/sub-system/sales-marketing/credit-sales' : '/sub-system/sales-marketing/cash-sales')}
              className="text-xs text-emerald-700 hover:text-emerald-900 font-bold flex items-center gap-1"
              title="Open completed/performed vouchers in Sub System"
            >
              <Eye size={12} />
              Performed Vouchers
            </button>
            <button
              type="button"
              onClick={loadRecentSales}
              className="text-xs text-blue-600 hover:text-blue-800 font-bold flex items-center gap-1"
            >
              <RefreshCw size={12} className={loadingRecent ? 'animate-spin' : ''} />
              Sync Ledger
            </button>
            <button
              type="button"
              onClick={() => setShowRecentTable(!showRecentTable)}
              className="text-xs text-slate-500 hover:text-slate-700 font-semibold"
            >
              {showRecentTable ? 'Collapse' : 'Expand'}
            </button>
          </div>
        </div>

        {privWarning && (
          <div className="p-3 rounded-xl bg-rose-50 border border-rose-200 text-xs text-rose-800 flex items-center justify-between gap-2">
            <div className="flex items-center gap-2 font-semibold">
              <ShieldAlert size={16} className="text-rose-600 shrink-0" />
              <span>{privWarning.message}</span>
            </div>
            <button
              type="button"
              onClick={() => setPrivWarning(null)}
              className="text-rose-500 hover:text-rose-700 shrink-0"
              aria-label="Dismiss privilege warning"
            >
              <X size={14} />
            </button>
          </div>
        )}

        {workflowSuccessMsg && (
          <div className="p-3 rounded-xl bg-emerald-50 border border-emerald-200 text-xs font-bold text-emerald-800 flex items-center gap-2">
            <CheckCircle size={16} className="text-emerald-600 shrink-0" />
            <span>{workflowSuccessMsg}</span>
          </div>
        )}

        {selectedSales.size > 0 && (() => {
          const deletePriv = checkActionPrivilege('delete', null, isCredit ? 'creditSales' : 'cashSales');
          return (
            <div className="flex items-center justify-between p-2.5 bg-rose-50 border border-rose-200 rounded-xl text-xs">
              <span className="font-bold text-rose-800">{selectedSales.size} sale voucher(s) selected</span>
              <div className="flex items-center gap-2">
                <button
                  type="button"
                  onClick={handleBulkDeleteSales}
                  title={deletePriv.allowed ? 'Void selected vouchers to Recycle Bin' : deletePriv.message}
                  className={`px-3 py-1 rounded-lg font-bold flex items-center gap-1 transition shadow-xs ${
                    deletePriv.allowed
                      ? 'bg-rose-600 hover:bg-rose-700 text-white'
                      : 'bg-rose-100 text-rose-700 border border-dashed border-rose-300 opacity-80'
                  }`}
                >
                  {deletePriv.allowed ? <Trash2 size={13} /> : <Lock size={12} />}
                  <span>Void Selected to Recycle Bin</span>
                </button>
                <button
                  type="button"
                  onClick={() => setSelectedSales(new Set())}
                  className="px-2.5 py-1 rounded-lg border border-slate-300 bg-white hover:bg-slate-50 text-slate-600 font-semibold transition"
                >
                  Clear
                </button>
              </div>
            </div>
          );
        })()}

        {showRecentTable && (
          <div className="overflow-x-auto rounded-xl border border-slate-200">
            <table className="w-full text-left text-xs border-collapse">
              <thead className="bg-slate-50 border-b border-slate-200 text-slate-500 font-bold text-[11px] uppercase">
                <tr>
                  <th className="py-2.5 px-3 w-8 text-center">
                    <input
                      type="checkbox"
                      checked={selectedSales.size > 0 && selectedSales.size === recentSales.length}
                      onChange={(e) => {
                        if (e.target.checked) setSelectedSales(new Set(recentSales.map((s) => s._id)));
                        else setSelectedSales(new Set());
                      }}
                      className="rounded border-slate-300 text-blue-600"
                    />
                  </th>
                  <th className="py-2.5 px-3">Voucher #</th>
                  <th className="py-2.5 px-3">Date</th>
                  <th className="py-2.5 px-3">Customer</th>
                  <th className="py-2.5 px-3">Purpose</th>
                  <th className="py-2.5 px-3 text-center">Items</th>
                  <th className="py-2.5 px-3 text-right">Grand Total</th>
                  <th className="py-2.5 px-3 text-center">Settlement</th>
                  <th className="py-2.5 px-3 text-center">Status</th>
                  <th className="py-2.5 px-3 text-center">Actions</th>
                </tr>
              </thead>
              <tbody className="divide-y divide-slate-100">
                {recentSales.length === 0 ? (
                  <tr>
                    <td colSpan={10} className="py-8 text-center text-slate-400">
                      {loadingRecent
                        ? 'Syncing sales records...'
                        : 'No pending vouchers awaiting approval/posting. Completed vouchers move to Sub System → Sales and Marketing MS.'}
                    </td>
                  </tr>
                ) : (
                  recentSales.map((sale) => (
                    <tr key={sale._id} className="hover:bg-slate-50/70 transition">
                      <td className="py-2.5 px-3 text-center" onClick={(e) => e.stopPropagation()}>
                        <input
                          type="checkbox"
                          checked={selectedSales.has(sale._id)}
                          onChange={(e) => {
                            const next = new Set(selectedSales);
                            if (e.target.checked) next.add(sale._id);
                            else next.delete(sale._id);
                            setSelectedSales(next);
                          }}
                          className="rounded border-slate-300 text-blue-600"
                        />
                      </td>
                      <td className="py-2.5 px-3 font-mono font-bold text-blue-700">{sale.voucherNo}</td>
                      <td className="py-2.5 px-3 text-slate-600">{new Date(sale.date).toLocaleDateString()}</td>
                      <td className="py-2.5 px-3 font-semibold text-slate-800">{sale.customerName || 'Walk-in Customer'}</td>
                      <td className="py-2.5 px-3 text-slate-600">{sale.purpose || 'Standard Sale'}</td>
                      <td className="py-2.5 px-3 text-center font-mono">{sale.items?.length || 1}</td>
                      <td className="py-2.5 px-3 text-right font-mono font-bold text-slate-900">
                        {formatETB(sale.grandTotal || sale.totalRevenue || sale.totalAmount)}
                      </td>
                      <td className="py-2.5 px-3 text-center">
                        <Badge
                          color={
                            sale.paymentStatus === 'paid'
                              ? 'green'
                              : sale.paymentStatus === 'partial'
                                ? 'amber'
                                : 'red'
                          }
                        >
                          {sale.paymentStatus || 'paid'}
                        </Badge>
                      </td>
                      <td className="py-2.5 px-3 text-center">
                        <WorkflowBadge status={sale.status || 'pending'} />
                      </td>
                      <td className="py-2.5 px-3 text-center">
                        <div className="flex items-center justify-center gap-1.5 flex-wrap">
                          <button
                            type="button"
                            onClick={() => {
                              setCurrentBillSale(sale);
                              setThermalBillOpen(true);
                            }}
                            className="px-2 py-1 rounded-lg bg-blue-50 hover:bg-blue-100 text-blue-700 font-bold text-[11px] flex items-center gap-1 border border-blue-200"
                          >
                            <Printer size={12} /> Slip
                          </button>
                          <button
                            type="button"
                            onClick={() => setSuccessVoucher(sale)}
                            className="p-1 rounded text-slate-400 hover:text-slate-700"
                            title="View voucher"
                          >
                            <FileText size={14} />
                          </button>
                          {!['posted', 'voided'].includes(sale.status) && (sale.status === 'pending' || isDeveloper || isAdmin) && (
                            <button
                              type="button"
                              onClick={() => handleStartEditSale(sale)}
                              className="p-1 rounded text-slate-400 hover:text-amber-600"
                              title="Edit voucher"
                            >
                              <Pencil size={14} />
                            </button>
                          )}
                          {sale.status !== 'voided' && (() => {
                            const voidPriv = checkActionPrivilege('void', sale, isCredit ? 'creditSales' : 'cashSales');
                            return (
                              <button
                                type="button"
                                onClick={() => openApproveModal(sale, 'void')}
                                className={`p-1 rounded transition ${
                                  voidPriv.allowed
                                    ? 'text-slate-400 hover:text-rose-600'
                                    : 'text-slate-300 hover:text-rose-500 opacity-75'
                                }`}
                                title={voidPriv.allowed ? 'Void voucher' : voidPriv.message}
                              >
                                <Ban size={14} />
                              </button>
                            );
                          })()}
                          {sale.status !== 'posted' && sale.status !== 'voided' && (
                            <div className="flex items-center gap-1 ml-1 pl-1 border-l border-slate-200">
                              {sale.status === 'pending' && (() => {
                                const checkPriv = checkActionPrivilege('check', sale, isCredit ? 'creditSales' : 'cashSales');
                                return (
                                  <button
                                    type="button"
                                    onClick={() => openApproveModal(sale, 'check')}
                                    title={checkPriv.allowed ? 'Check voucher' : checkPriv.message}
                                    className={`px-2 py-0.5 rounded text-[10px] font-bold inline-flex items-center gap-1 transition ${
                                      checkPriv.allowed
                                        ? 'bg-blue-100 hover:bg-blue-200 text-blue-800'
                                        : 'bg-slate-100 text-slate-500 border border-dashed border-slate-300 opacity-75'
                                    }`}
                                  >
                                    {!checkPriv.allowed && <Lock size={9} />}
                                    Check
                                  </button>
                                );
                              })()}
                              {(sale.status === 'pending' || sale.status === 'checked') && (() => {
                                const appPriv = checkActionPrivilege('approve', sale, isCredit ? 'creditSales' : 'cashSales');
                                return (
                                  <button
                                    type="button"
                                    onClick={() => openApproveModal(sale, 'approve')}
                                    title={appPriv.allowed ? 'Approve voucher' : appPriv.message}
                                    className={`px-2 py-0.5 rounded text-[10px] font-bold inline-flex items-center gap-1 transition ${
                                      appPriv.allowed
                                        ? 'bg-purple-100 hover:bg-purple-200 text-purple-800'
                                        : 'bg-slate-100 text-slate-500 border border-dashed border-slate-300 opacity-75'
                                    }`}
                                  >
                                    {!appPriv.allowed && <Lock size={9} />}
                                    Approve
                                  </button>
                                );
                              })()}
                              {(sale.status === 'approved' || sale.status === 'checked' || sale.status === 'pending') && (() => {
                                const postPriv = checkActionPrivilege('post', sale, isCredit ? 'creditSales' : 'cashSales');
                                return (
                                  <button
                                    type="button"
                                    onClick={() => openApproveModal(sale, 'post')}
                                    title={postPriv.allowed ? 'Post voucher to ledger' : postPriv.message}
                                    className={`px-2 py-0.5 rounded text-[10px] font-bold inline-flex items-center gap-1 transition ${
                                      postPriv.allowed
                                        ? 'bg-emerald-100 hover:bg-emerald-200 text-emerald-800'
                                        : 'bg-slate-100 text-slate-500 border border-dashed border-slate-300 opacity-75'
                                    }`}
                                  >
                                    {!postPriv.allowed && <Lock size={9} />}
                                    Post
                                  </button>
                                );
                              })()}
                            </div>
                          )}
                        </div>
                      </td>
                    </tr>
                  ))
                )}
              </tbody>
            </table>
          </div>
        )}
      </div>

      {/* ══ MODAL: CUSTOMER LOOKUP ('...' BUTTON) ══════════════════════════════ */}
      <Modal
        open={customerLookupOpen}
        onClose={() => setCustomerLookupOpen(false)}
        title={`Customer Lookup — ${isCredit ? 'Credit Customers' : 'Cash / Registered Customers'}`}
        width="max-w-2xl"
      >
        <div className="space-y-3 text-xs">
          <div className="flex items-center gap-2">
            <div className="relative flex-1">
              <Search size={14} className="absolute left-3 top-1/2 -translate-y-1/2 text-slate-400" />
              <input
                type="text"
                autoFocus
                value={customerSearch}
                onChange={(e) => setCustomerSearch(e.target.value)}
                placeholder="Search customer by name, TIN, phone, or address..."
                className="w-full rounded-xl border border-slate-200 pl-9 pr-3 py-2 text-xs outline-none focus:border-blue-500"
              />
            </div>
            <button
              type="button"
              onClick={() => {
                setCustomerLookupOpen(false);
                setNewCustomerModalOpen(true);
              }}
              className="inline-flex items-center gap-1.5 rounded-xl bg-blue-600 hover:bg-blue-700 text-white px-3 py-2 font-bold"
            >
              <UserPlus size={14} /> Add Customer
            </button>
          </div>

          <div className="max-h-72 overflow-y-auto border border-slate-200 rounded-xl divide-y divide-slate-100">
            {!isCredit && (
              <button
                type="button"
                onClick={() => {
                  setSelectedCustomer({ name: 'Walk-in / Cash Customer', customerType: 'walk_in' });
                  setCustomerLookupOpen(false);
                }}
                className="w-full text-left px-3.5 py-2.5 hover:bg-emerald-50 flex items-center justify-between"
              >
                <span className="font-bold text-emerald-800">Walk-in / Cash Customer</span>
                <span className="text-[10px] font-bold uppercase text-emerald-600">Default Cash</span>
              </button>
            )}
            {filteredCustomers.map((c) => (
              <button
                key={c._id}
                type="button"
                onClick={() => {
                  setSelectedCustomer(c);
                  setCustomerLookupOpen(false);
                }}
                className="w-full text-left px-3.5 py-2.5 hover:bg-blue-50 flex items-center justify-between gap-3"
              >
                <div>
                  <div className="font-bold text-slate-900">{c.name}</div>
                  <div className="text-[11px] text-slate-500">
                    TIN: <span className="font-mono">{c.tinNumber || '—'}</span> · Phone: {c.phone || '—'} · {c.address || '—'}
                  </div>
                </div>
                <div className="text-right shrink-0">
                  <div className="text-[10px] font-bold uppercase px-2 py-0.5 rounded bg-slate-100 text-slate-700">
                    {c.customerType || 'regular'}
                  </div>
                  {c.creditLimit > 0 && (
                    <div className="text-[10px] font-mono text-amber-700 mt-0.5">
                      Limit: {formatNum(c.creditLimit)}
                    </div>
                  )}
                  {Number(c.currentBalance) > 0 && (
                    <div className="text-[10px] font-mono text-slate-700">
                      AR: {formatNum(c.currentBalance)}
                    </div>
                  )}
                  {Number(c.overdueBalance) > 0 && (
                    <div className="text-[10px] font-mono font-bold text-rose-600">
                      Overdue: {formatNum(c.overdueBalance)}
                    </div>
                  )}
                </div>
              </button>
            ))}
          </div>
        </div>
      </Modal>

      {/* ══ MODAL: ATTACH FILE ═════════════════════════════════════════════════ */}
      <Modal
        open={attachModalOpen}
        onClose={() => setAttachModalOpen(false)}
        title="Voucher Supporting Attachments (Delivery Notes, LPOs, Payment Slips)"
        width="max-w-lg"
      >
        <div className="space-y-4">
          <AttachmentUploader attachments={attachments} onAttachmentsChange={setAttachments} />
          <div className="flex justify-end">
            <button
              type="button"
              onClick={() => setAttachModalOpen(false)}
              className="rounded-xl bg-blue-600 hover:bg-blue-700 text-white px-4 py-2 text-xs font-bold"
            >
              Done ({attachments.length} attached)
            </button>
          </div>
        </div>
      </Modal>

      {/* ══ MODAL: ADD NEW CUSTOMER ════════════════════════════════════════════ */}
      <Modal
        open={newCustomerModalOpen}
        onClose={() => setNewCustomerModalOpen(false)}
        title="Register New Customer Account"
        width="max-w-md"
      >
        <form onSubmit={handleCreateNewCustomer} className="space-y-4">
          <div>
            <label className="block text-xs font-bold text-slate-700 mb-1">Customer / Organization Name *</label>
            <input
              type="text"
              required
              value={newCustomerForm.name}
              onChange={(e) => setNewCustomerForm({ ...newCustomerForm, name: e.target.value })}
              placeholder="e.g. Skyline Hospitality Trading"
              className="w-full rounded-xl border border-slate-200 py-2 px-3 text-xs outline-none focus:border-blue-500"
              autoFocus
            />
          </div>
          <div className="grid grid-cols-2 gap-3">
            <div>
              <label className="block text-xs font-bold text-slate-700 mb-1">Phone Number</label>
              <input
                type="text"
                value={newCustomerForm.phone}
                onChange={(e) => setNewCustomerForm({ ...newCustomerForm, phone: e.target.value })}
                placeholder="0911..."
                className="w-full rounded-xl border border-slate-200 py-2 px-3 text-xs outline-none focus:border-blue-500"
              />
            </div>
            <div>
              <label className="block text-xs font-bold text-slate-700 mb-1">Customer Type</label>
              <SearchableSelect
                value={newCustomerForm.customerType}
                onChange={(e) => setNewCustomerForm({ ...newCustomerForm, customerType: e.target.value })}
                className="w-full rounded-xl border border-slate-200 py-2 px-3 text-xs outline-none focus:border-blue-500 bg-white"
              >
                <option value="regular">Regular Customer</option>
                <option value="corporate">Corporate Client</option>
                <option value="credit">Credit Client</option>
                <option value="walk_in">Retail / Walk-in</option>
              </SearchableSelect>
            </div>
          </div>
          <div className="grid grid-cols-2 gap-3">
            <div>
              <label className="block text-xs font-bold text-slate-700 mb-1">TIN Number</label>
              <input
                type="text"
                value={newCustomerForm.tinNumber}
                onChange={(e) => setNewCustomerForm({ ...newCustomerForm, tinNumber: e.target.value })}
                placeholder="0001234567"
                className="w-full rounded-xl border border-slate-200 py-2 px-3 text-xs outline-none focus:border-blue-500"
              />
            </div>
            <div>
              <label className="block text-xs font-bold text-slate-700 mb-1">Credit Limit (ETB)</label>
              <input
                type="number"
                min="0"
                value={newCustomerForm.creditLimit}
                onChange={(e) => setNewCustomerForm({ ...newCustomerForm, creditLimit: Number(e.target.value) || 0 })}
                className="w-full rounded-xl border border-slate-200 py-2 px-3 text-xs outline-none focus:border-blue-500 font-mono"
              />
            </div>
          </div>
          <div>
            <label className="block text-xs font-bold text-slate-700 mb-1">Address</label>
            <input
              type="text"
              value={newCustomerForm.address}
              onChange={(e) => setNewCustomerForm({ ...newCustomerForm, address: e.target.value })}
              placeholder="Bole Medhanialem, Addis Ababa"
              className="w-full rounded-xl border border-slate-200 py-2 px-3 text-xs outline-none focus:border-blue-500"
            />
          </div>
          <div className="flex justify-end gap-2 pt-2 border-t border-slate-100">
            <button
              type="button"
              onClick={() => setNewCustomerModalOpen(false)}
              className="px-4 py-2 rounded-xl border border-slate-200 text-xs font-semibold text-slate-600 hover:bg-slate-50"
            >
              Cancel
            </button>
            <button
              type="submit"
              disabled={savingCustomer}
              className="px-4 py-2 rounded-xl bg-blue-600 hover:bg-blue-700 text-xs font-bold text-white disabled:opacity-50"
            >
              {savingCustomer ? 'Saving...' : 'Save & Select Customer'}
            </button>
          </div>
        </form>
      </Modal>

      {/* ══ MODAL: SALE SUCCESS & PRINTABLE VOUCHER ════════════════════════════ */}
      {successVoucher && (
        <Modal
          open={Boolean(successVoucher)}
          onClose={() => {
            setSuccessExportDropdownOpen(false);
            setExportedFileNotice('');
            setSuccessVoucher(null);
          }}
          title={`Sales Voucher ${successVoucher.voucherNo} (${successVoucher.status === 'pending' ? 'Awaiting Approval' : 'Posted'})`}
          width="max-w-2xl"
          bodyClassName="max-h-[85vh] overflow-y-auto px-5 py-4"
        >
          <div className="space-y-4">
            <div className="flex items-center gap-3 p-3.5 bg-emerald-50 border border-emerald-200 rounded-xl text-emerald-900 text-xs">
              <CheckCircle size={20} className="text-emerald-600 shrink-0" />
              <div>
                <div className="font-bold">
                  Voucher {successVoucher.voucherNo} Saved · Purpose: {successVoucher.purpose || 'Standard Sale'}
                </div>
                <div className="text-emerald-700">
                  Total: {formatETB(successVoucher.grandTotal || successVoucher.totalRevenue || successVoucher.totalAmount)}
                  {successVoucher.withholdingEnabled ? ` (After ${formatETB(successVoucher.withholdingAmount)} Withholding)` : ''}
                </div>
              </div>
            </div>

            {exportedFileNotice && (
              <div className="flex items-center justify-between gap-2 px-3 py-2 rounded-xl bg-blue-50 border border-blue-200 text-blue-800 text-xs font-semibold">
                <span>{exportedFileNotice}</span>
              </div>
            )}

            <div ref={successExportDropdownRef} className="space-y-3">
              <div className="flex flex-wrap items-center justify-end gap-2">
                <button
                  type="button"
                  onClick={() => {
                    setSuccessExportDropdownOpen(false);
                    setExportedFileNotice('');
                    setSuccessVoucher(null);
                  }}
                  className="px-4 py-2 rounded-xl border border-slate-200 text-xs font-semibold text-slate-600 hover:bg-slate-50"
                >
                  Close
                </button>
                <button
                  type="button"
                  onClick={() => openThermalPrintWindow(successVoucher, {
                    taxRate,
                    companyLines: [companySettings?.companyName || user?.companyName || 'SHARP PLUS TRADING PLC'],
                    tinNumber: companySettings?.tinNumber || user?.tinNumber || '',
                    vatNumber: companySettings?.vatNumber || '',
                    phone: companySettings?.phone || '',
                    addressLine1: companySettings?.address || '',
                    operator: successVoucher?.performedBy?.name || successVoucher?.trail?.[0]?.byName || user?.name || 'System Operator',
                  })}
                  className="px-3.5 py-2 rounded-xl border border-blue-200 bg-blue-50 text-blue-700 hover:bg-blue-100 text-xs font-bold flex items-center gap-1.5"
                >
                  <Printer size={14} /> Print Bill
                </button>
                <button
                  type="button"
                  onClick={() => setSuccessExportDropdownOpen((prev) => !prev)}
                  className={`px-3.5 py-2 rounded-xl border text-xs font-bold flex items-center gap-1.5 transition ${
                    successExportDropdownOpen
                      ? 'border-emerald-500 bg-emerald-600 text-white shadow-xs'
                      : 'border-emerald-200 bg-emerald-50 text-emerald-800 hover:bg-emerald-100'
                  }`}
                >
                  <Download size={14} /> Export <ChevronDown size={13} className={`transition-transform ${successExportDropdownOpen ? 'rotate-180' : ''}`} />
                </button>
                <button
                  type="button"
                  onClick={() => {
                    const v = successVoucher;
                    setSuccessExportDropdownOpen(false);
                    setExportedFileNotice('');
                    setSuccessVoucher(null);
                    setCurrentBillSale(v);
                    setThermalBillOpen(true);
                  }}
                  className="px-4 py-2 rounded-xl bg-blue-600 hover:bg-blue-700 text-xs font-bold text-white flex items-center gap-1.5"
                >
                  <Eye size={14} /> View Full Bill
                </button>
              </div>

              {successExportDropdownOpen && (
                <div className="rounded-xl border border-slate-200 bg-slate-50/80 p-3 space-y-2">
                  <div className="flex items-center justify-between text-[11px] font-bold uppercase tracking-wider text-slate-600 px-0.5">
                    <span>Select Bill File Extension to Export</span>
                    <span className="text-[10px] font-semibold text-emerald-700 normal-case">Click a format to download</span>
                  </div>
                  <div className="grid grid-cols-1 sm:grid-cols-2 gap-1.5">
                    {EXPORT_FORMATS.map((fmt) => {
                      const lightBadgeStyles = {
                        pdf: 'bg-rose-100 text-rose-700 border-rose-200',
                        xlsx: 'bg-emerald-100 text-emerald-700 border-emerald-200',
                        doc: 'bg-blue-100 text-blue-700 border-blue-200',
                        csv: 'bg-cyan-100 text-cyan-800 border-cyan-200',
                        txt: 'bg-amber-100 text-amber-800 border-amber-200',
                        json: 'bg-purple-100 text-purple-700 border-purple-200',
                      };
                      return (
                        <button
                          key={fmt.id}
                          type="button"
                          onClick={() => {
                            exportBillByFormat(fmt.id, successVoucher, {
                              taxRate,
                              companyLines: [companySettings?.companyName || user?.companyName || 'SHARP PLUS TRADING PLC'],
                              tinNumber: companySettings?.tinNumber || user?.tinNumber || '',
                              vatNumber: companySettings?.vatNumber || '',
                              phone: companySettings?.phone || '',
                              addressLine1: companySettings?.address || '',
                              operator: successVoucher?.performedBy?.name || successVoucher?.trail?.[0]?.byName || user?.name || 'System Operator',
                            });
                            setExportedFileNotice(`Exported ${successVoucher.voucherNo || 'bill'} (${fmt.ext})`);
                            setSuccessExportDropdownOpen(false);
                          }}
                          className="w-full flex items-center justify-between gap-2 px-3 py-2 rounded-lg border border-slate-200 bg-white hover:border-emerald-400 hover:bg-emerald-50/60 text-left transition shadow-2xs cursor-pointer group"
                        >
                          <div className="min-w-0">
                            <div className="text-xs font-bold text-slate-800 group-hover:text-emerald-900 truncate">
                              {fmt.name}
                            </div>
                            <div className="text-[10px] text-slate-500 truncate">{fmt.desc}</div>
                          </div>
                          <span className={`shrink-0 text-[10px] px-2 py-0.5 rounded border font-mono font-extrabold ${lightBadgeStyles[fmt.id] || 'bg-slate-100 text-slate-700 border-slate-200'}`}>
                            {fmt.ext}
                          </span>
                        </button>
                      );
                    })}
                  </div>
                </div>
              )}
            </div>
          </div>
        </Modal>
      )}

      <ThermalBillModal open={thermalBillOpen} onClose={() => setThermalBillOpen(false)} sale={currentBillSale} />

      {approveOpen && approveTxn && (
        <ApproveModal
          open={approveOpen}
          onClose={() => setApproveOpen(false)}
          action={approveAction}
          txn={approveTxn}
          onConfirm={handleAdvanceConfirm}
          loading={approveLoading}
          error={approveError}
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
    </div>
  );
}
