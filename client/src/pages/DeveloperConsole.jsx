import React, { useState, useEffect, useMemo } from 'react';
import SearchableSelect from '../components/common/SearchableSelect';
import {
  Building2,
  Users,
  ShieldCheck,
  ShieldAlert,
  Search,
  Plus,
  RefreshCw,
  CheckCircle2,
  XCircle,
  Edit,
  Trash2,
  Lock,
  Unlock,
  KeyRound,
  Mail,
  Phone,
  MapPin,
  FileText,
  AlertCircle,
  ExternalLink,
  ChevronRight,
  UserCheck,
  UserX,
  X,
  Save,
  Server,
  Zap,
  Download,
  Database,
  RotateCcw,
  Clock,
  Globe,
  Shield,
  Layers,
  Activity,
  CreditCard,
  Receipt,
  CalendarPlus,
} from 'lucide-react';
import api from '../api/axios';
import { useAuth } from '../context/AuthContext';
import {
  sanitizeTinInput,
  sanitizePhoneInput,
  validateTinNumber,
  validatePhoneNumber,
} from '../utils/validators';

export default function DeveloperConsole() {
  const { user, isDeveloper } = useAuth();

  const [companies, setCompanies] = useState([]);
  const [loading, setLoading] = useState(true);
  const [refreshing, setRefreshing] = useState(false);
  const [search, setSearch] = useState('');
  const [statusFilter, setStatusFilter] = useState('all');

  // Modals & Drawers
  const [selectedCompany, setSelectedCompany] = useState(null);
  const [companyStaff, setCompanyStaff] = useState([]);
  const [staffLoading, setStaffLoading] = useState(false);
  const [showStaffModal, setShowStaffModal] = useState(false);
  const [showCreateCompanyModal, setShowCreateCompanyModal] = useState(false);
  const [showEditCompanyModal, setShowEditCompanyModal] = useState(false);
  const [showAddStaffModal, setShowAddStaffModal] = useState(false);

  // Form states
  const [actionLoading, setActionLoading] = useState(false);
  const [toastMessage, setToastMessage] = useState({ type: '', text: '' });

  const [newCompany, setNewCompany] = useState({
    name: '',
    tradeName: '',
    systemEmail: '',
    phone: '',
    address: '',
    city: 'Addis Ababa',
    country: 'Ethiopia',
    tinNumber: '',
    currency: 'ETB',
    taxRate: 15,
    maxUsers: 50,
    licenseType: 'free_trial',
    startDate: new Date().toLocaleDateString('en-CA'),
    ownerName: '',
    ownerEmail: '',
    ownerPassword: '',
    ownerPhone: '',
    notes: '',
  });

  const [editCompanyForm, setEditCompanyForm] = useState(null);

  const [newStaff, setNewStaff] = useState({
    name: '',
    email: '',
    password: '',
    role: 'storekeeper',
    phone: '',
  });

  // Main Developer Console Tabs: 'companies' | 'backup' | 'recovery' | 'audit'
  const [activeConsoleTab, setActiveConsoleTab] = useState('companies');

  // Backup snapshot state
  const [backupExporting, setBackupExporting] = useState(false);

  // Audited Record Recovery state
  const [recoveryModule, setRecoveryModule] = useState('stockMovements');
  const [recoveryRecordId, setRecoveryRecordId] = useState('');
  const [recoveryReason, setRecoveryReason] = useState('');
  const [recoveryLoading, setRecoveryLoading] = useState(false);
  const [recoveryResult, setRecoveryResult] = useState(null);

  // Audit Logs state for Developer
  const [auditLogs, setAuditLogs] = useState([]);
  const [auditLoading, setAuditLoading] = useState(false);
  const [auditSearch, setAuditSearch] = useState('');
  const [showLicenseModal, setShowLicenseModal] = useState(false);
  const [licenseTargetCompany, setLicenseTargetCompany] = useState(null);
  const [licenseForm, setLicenseForm] = useState({
    licenseType: 'free_trial',
    extensionDays: 30,
    amount: 0,
    paymentMethod: 'Telebirr',
    paymentReference: '',
    verificationCode: '',
  });

  const handleDownloadBackup = async () => {
    setBackupExporting(true);
    try {
      const res = await api.get('/backup/export');
      const blob = new Blob([JSON.stringify(res.data, null, 2)], { type: 'application/json' });
      const url = window.URL.createObjectURL(blob);
      const link = document.createElement('a');
      link.href = url;
      link.download = `sharp_plus_database_backup_${new Date().toISOString().slice(0, 10)}.json`;
      document.body.appendChild(link);
      link.click();
      link.remove();
      window.URL.revokeObjectURL(url);
      showToast('Database backup snapshot exported successfully.');
    } catch (err) {
      showToast(err.response?.data?.message || 'Failed to export backup snapshot', 'error');
    } finally {
      setBackupExporting(false);
    }
  };

  const handleExecuteRecovery = async (e) => {
    e.preventDefault();
    if (!recoveryRecordId.trim()) {
      showToast('Please provide a record ID or voucher number.', 'warning');
      return;
    }
    setRecoveryLoading(true);
    setRecoveryResult(null);
    try {
      const res = await api.post('/backup/recover', {
        module: recoveryModule,
        recordId: recoveryRecordId.trim(),
        reason: recoveryReason.trim(),
      });
      setRecoveryResult(res.data);
      showToast(res.data.message || 'Record recovered successfully.');
      setRecoveryRecordId('');
      setRecoveryReason('');
      fetchAuditLogs();
    } catch (err) {
      showToast(err.response?.data?.message || 'Failed to recover record', 'error');
    } finally {
      setRecoveryLoading(false);
    }
  };

  const fetchAuditLogs = async () => {
    setAuditLoading(true);
    try {
      const res = await api.get('/backup/audit-logs');
      setAuditLogs(Array.isArray(res.data) ? res.data : []);
    } catch (err) {
      console.error('Failed to load audit logs', err);
    } finally {
      setAuditLoading(false);
    }
  };

  const showToast = (text, type = 'success') => {
    setToastMessage({ type, text });
    setTimeout(() => setToastMessage({ type: '', text: '' }), 4500);
  };

  // Fetch all companies
  const fetchCompanies = async (silent = false) => {
    if (!silent) setLoading(true);
    else setRefreshing(true);
    try {
      const res = await api.get('/companies');
      setCompanies(res.data || []);
    } catch (err) {
      showToast(err.response?.data?.message || 'Failed to load companies', 'error');
    } finally {
      setLoading(false);
      setRefreshing(false);
    }
  };

  useEffect(() => {
    fetchCompanies();
  }, []);

  // Fetch staff for selected company
  const fetchStaffForCompany = async (companyId) => {
    setStaffLoading(true);
    try {
      const res = await api.get(`/companies/${companyId}/staff`);
      setCompanyStaff(res.data || []);
    } catch (err) {
      showToast(err.response?.data?.message || 'Failed to load company staff', 'error');
    } finally {
      setStaffLoading(false);
    }
  };

  // Toggle Company Access (Give Access / Deny Access)
  const handleToggleCompanyAccess = async (company) => {
    const nextAccess = !company.accessGranted;
    setActionLoading(true);
    try {
      const res = await api.put(`/companies/${company._id}/access`, {
        accessGranted: nextAccess,
        accessNotes: nextAccess
          ? `Access granted by Developer ${user?.name || ''}`
          : `Access suspended by Developer ${user?.name || ''}`,
      });
      showToast(
        nextAccess
          ? `Access granted for "${company.name}". Staff can now access the system.`
          : `Access suspended for "${company.name}". Staff access blocked.`,
        nextAccess ? 'success' : 'warning'
      );
      // Update local state
      setCompanies((prev) =>
        prev.map((c) => (c._id === company._id ? { ...c, ...res.data.company } : c))
      );
      if (selectedCompany?._id === company._id) {
        setSelectedCompany((prev) => ({ ...prev, ...res.data.company }));
      }
    } catch (err) {
      showToast(err.response?.data?.message || 'Failed to update company access', 'error');
    } finally {
      setActionLoading(false);
    }
  };

  // Update Company License (Free 5-day trial, Paid, or test-time simulation)
  const handleUpdateCompanyLicense = async (company, licensePayload, toastMsg) => {
    setActionLoading(true);
    try {
      const res = await api.put(`/companies/${company._id}/license`, licensePayload);
      const updated = res.data;
      setCompanies((prev) =>
        prev.map((c) => (c._id === company._id ? { ...c, ...updated } : c))
      );
      if (selectedCompany?._id === company._id) {
        setSelectedCompany((prev) => ({ ...prev, ...updated }));
      }
      showToast(toastMsg || `Updated license for "${company.name}".`, 'success');
    } catch (err) {
      showToast(err.response?.data?.message || 'Failed to update company license', 'error');
    } finally {
      setActionLoading(false);
    }
  };

  // Open License Billing & Extension Modal
  const handleOpenLicenseModal = (comp) => {
    setLicenseTargetCompany(comp);
    setLicenseForm({
      licenseType: comp.licenseType || 'free_trial',
      extensionDays: comp.licenseStatus?.isFreeTrial ? 15 : 30,
      amount: 0,
      paymentMethod: 'Telebirr',
      paymentReference: '',
      verificationCode: comp.licenseVerificationCode || '',
    });
    setShowLicenseModal(true);
  };

  const handleGenerateLicenseBill = async () => {
    if (!licenseTargetCompany) return;
    setActionLoading(true);
    try {
      const res = await api.post(`/companies/${licenseTargetCompany._id}/license-bill`, licenseForm);
      const updated = res.data?.company;
      if (updated) {
        setCompanies((prev) => prev.map((c) => (c._id === updated._id ? { ...c, ...updated } : c)));
        setLicenseTargetCompany((prev) => ({ ...prev, ...updated }));
      }
      if (res.data?.verificationCode) {
        setLicenseForm((f) => ({ ...f, verificationCode: res.data.verificationCode }));
      }
      showToast(res.data?.message || 'License bill & verification code generated.', 'success');
    } catch (err) {
      showToast(err.response?.data?.message || 'Failed to generate license bill', 'error');
    } finally {
      setActionLoading(false);
    }
  };

  const handleVerifyExtendLicense = async (overridePayload = null) => {
    if (!licenseTargetCompany) return;
    setActionLoading(true);
    try {
      const payload = overridePayload || licenseForm;
      const res = await api.post(`/companies/${licenseTargetCompany._id}/verify-license`, payload);
      const updated = res.data?.company;
      if (updated) {
        setCompanies((prev) => prev.map((c) => (c._id === updated._id ? { ...c, ...updated } : c)));
        setLicenseTargetCompany((prev) => ({ ...prev, ...updated }));
      }
      showToast(res.data?.message || 'License verified and extended.', 'success');
    } catch (err) {
      showToast(err.response?.data?.message || 'Failed to verify and extend license', 'error');
    } finally {
      setActionLoading(false);
    }
  };

  // Open staff modal
  const handleOpenStaffModal = (company) => {
    setSelectedCompany(company);
    setShowStaffModal(true);
    fetchStaffForCompany(company._id);
  };

  // Toggle Staff Member Access (Give Access / Deny Access)
  const handleToggleStaffAccess = async (staffMember) => {
    if (!selectedCompany) return;
    const nextActive = !staffMember.isActive;
    setActionLoading(true);
    try {
      const res = await api.put(
        `/companies/${selectedCompany._id}/staff/${staffMember._id}`,
        { isActive: nextActive }
      );
      showToast(
        nextActive
          ? `Access granted for staff "${staffMember.name}".`
          : `Access denied for staff "${staffMember.name}".`,
        nextActive ? 'success' : 'warning'
      );
      setCompanyStaff((prev) =>
        prev.map((s) => (s._id === staffMember._id ? { ...s, ...res.data } : s))
      );
      fetchCompanies(true);
    } catch (err) {
      showToast(err.response?.data?.message || 'Failed to update staff access', 'error');
    } finally {
      setActionLoading(false);
    }
  };

  // Change staff role
  const handleStaffRoleChange = async (staffMember, newRole) => {
    if (!selectedCompany) return;
    setActionLoading(true);
    try {
      const res = await api.put(
        `/companies/${selectedCompany._id}/staff/${staffMember._id}`,
        { role: newRole }
      );
      showToast(`Role for "${staffMember.name}" changed to ${newRole.toUpperCase()}.`);
      setCompanyStaff((prev) =>
        prev.map((s) => (s._id === staffMember._id ? { ...s, ...res.data } : s))
      );
    } catch (err) {
      showToast(err.response?.data?.message || 'Failed to change staff role', 'error');
    } finally {
      setActionLoading(false);
    }
  };

  // Create new staff member
  const handleCreateStaff = async (e) => {
    e.preventDefault();
    if (!selectedCompany) return;
    const phoneCheck = validatePhoneNumber(newStaff.phone, { required: false, label: 'Staff Phone' });
    if (!phoneCheck.valid) {
      showToast(phoneCheck.message, 'error');
      return;
    }
    setActionLoading(true);
    try {
      await api.post(`/companies/${selectedCompany._id}/staff`, { ...newStaff, phone: phoneCheck.value });
      showToast(`Staff member "${newStaff.name}" added to ${selectedCompany.name}.`);
      setShowAddStaffModal(false);
      setNewStaff({ name: '', email: '', password: '', role: 'storekeeper', phone: '' });
      fetchStaffForCompany(selectedCompany._id);
      fetchCompanies(true);
    } catch (err) {
      showToast(err.response?.data?.message || 'Failed to create staff member', 'error');
    } finally {
      setActionLoading(false);
    }
  };

  // Create new company
  const handleCreateCompany = async (e) => {
    e.preventDefault();
    const tinCheck = validateTinNumber(newCompany.tinNumber, { required: Boolean(newCompany.tinNumber), label: 'TIN Number' });
    if (!tinCheck.valid) {
      showToast(tinCheck.message, 'error');
      return;
    }
    const phoneCheck = validatePhoneNumber(newCompany.phone, { required: false, label: 'Company Phone' });
    if (!phoneCheck.valid) {
      showToast(phoneCheck.message, 'error');
      return;
    }
    const ownerPhoneCheck = validatePhoneNumber(newCompany.ownerPhone, { required: false, label: 'Owner Phone' });
    if (!ownerPhoneCheck.valid) {
      showToast(ownerPhoneCheck.message, 'error');
      return;
    }
    setActionLoading(true);
    try {
      const res = await api.post('/companies', {
        ...newCompany,
        tinNumber: tinCheck.value,
        phone: phoneCheck.value,
        ownerPhone: ownerPhoneCheck.value,
      });
      showToast(`Company "${res.data.name}" created and provisioned successfully!`);
      setShowCreateCompanyModal(false);
      setNewCompany({
        name: '',
        tradeName: '',
        systemEmail: '',
        phone: '',
        address: '',
        city: 'Addis Ababa',
        country: 'Ethiopia',
        tinNumber: '',
        currency: 'ETB',
        taxRate: 15,
        maxUsers: 50,
        licenseType: 'free_trial',
        startDate: new Date().toLocaleDateString('en-CA'),
        ownerName: '',
        ownerEmail: '',
        ownerPassword: '',
        ownerPhone: '',
        notes: '',
      });
      fetchCompanies(true);
    } catch (err) {
      showToast(err.response?.data?.message || 'Failed to create company', 'error');
    } finally {
      setActionLoading(false);
    }
  };

  // Open edit modal
  const handleOpenEditCompany = (company) => {
    setEditCompanyForm({ ...company });
    setShowEditCompanyModal(true);
  };

  // Save edit company
  const handleSaveEditCompany = async (e) => {
    e.preventDefault();
    if (!editCompanyForm) return;
    setActionLoading(true);
    try {
      const res = await api.put(`/companies/${editCompanyForm._id}`, editCompanyForm);
      showToast(`Company "${res.data.name}" updated successfully.`);
      setShowEditCompanyModal(false);
      setCompanies((prev) =>
        prev.map((c) => (c._id === res.data._id ? { ...c, ...res.data } : c))
      );
      if (selectedCompany?._id === res.data._id) {
        setSelectedCompany((prev) => ({ ...prev, ...res.data }));
      }
    } catch (err) {
      showToast(err.response?.data?.message || 'Failed to update company', 'error');
    } finally {
      setActionLoading(false);
    }
  };

  // Delete non-default company
  const handleDeleteCompany = async (comp) => {
    if (comp.isDefault) {
      showToast('Default root company cannot be deleted', 'error');
      return;
    }
    const confirmed = window.confirm(
      `Delete "${comp.name}" (TIN: ${comp.tinNumber || 'N/A'})?\nThis will deactivate its user accounts and remove its settings and API keys.`
    );
    if (!confirmed) return;

    setActionLoading(true);
    try {
      await api.delete(`/companies/${comp._id}`);
      showToast(`Company "${comp.name}" deleted.`);
      setCompanies((prev) => prev.filter((c) => c._id !== comp._id));
      if (selectedCompany?._id === comp._id) {
        setSelectedCompany(null);
      }
    } catch (err) {
      showToast(err.response?.data?.message || 'Failed to delete company', 'error');
    } finally {
      setActionLoading(false);
    }
  };

  // Filtered companies
  const filteredCompanies = useMemo(() => {
    return companies.filter((c) => {
      const matchSearch =
        c.name.toLowerCase().includes(search.toLowerCase()) ||
        (c.tradeName && c.tradeName.toLowerCase().includes(search.toLowerCase())) ||
        (c.ownerName && c.ownerName.toLowerCase().includes(search.toLowerCase())) ||
        (c.ownerEmail && c.ownerEmail.toLowerCase().includes(search.toLowerCase())) ||
        (c.tinNumber && c.tinNumber.includes(search));

      const matchStatus =
        statusFilter === 'all'
          ? true
          : statusFilter === 'granted'
            ? c.accessGranted === true
            : c.accessGranted === false;

      return matchSearch && matchStatus;
    });
  }, [companies, search, statusFilter]);

  // Statistics
  const stats = useMemo(() => {
    const total = companies.length;
    const granted = companies.filter((c) => c.accessGranted).length;
    const suspended = total - granted;
    const totalStaff = companies.reduce((acc, c) => acc + (c.staffCount || 0), 0);
    return { total, granted, suspended, totalStaff };
  }, [companies]);

  return (
    <div className="p-4 sm:p-6 lg:p-8 max-w-7xl mx-auto space-y-6">
      {/* Toast Notification */}
      {toastMessage.text && (
        <div
          className={`fixed top-4 right-4 z-50 px-4 py-3 rounded-2xl shadow-xl flex items-center gap-3 text-sm font-bold border transition-all ${toastMessage.type === 'error'
            ? 'bg-rose-50 text-rose-800 border-rose-200'
            : toastMessage.type === 'warning'
              ? 'bg-amber-50 text-amber-800 border-amber-200'
              : 'bg-emerald-50 text-emerald-800 border-emerald-200'
            }`}
        >
          {toastMessage.type === 'error' ? (
            <AlertCircle size={18} className="text-rose-600 shrink-0" />
          ) : toastMessage.type === 'warning' ? (
            <ShieldAlert size={18} className="text-amber-600 shrink-0" />
          ) : (
            <CheckCircle2 size={18} className="text-emerald-600 shrink-0" />
          )}
          <span>{toastMessage.text}</span>
          <button
            onClick={() => setToastMessage({ type: '', text: '' })}
            className="ml-2 text-slate-400 hover:text-slate-700"
          >
            <X size={14} />
          </button>
        </div>
      )}

      {/* Top Banner / System Owner Header */}
      <div className="rounded-3xl bg-gradient-to-r from-slate-900 via-indigo-950 to-blue-950 p-6 sm:p-8 text-white shadow-xl relative overflow-hidden border border-slate-800">
        <div className="absolute right-0 top-0 bottom-0 w-1/3 bg-radial from-blue-500/10 to-transparent pointer-events-none" />
        <div className="relative z-10 flex flex-col md:flex-row md:items-center justify-between gap-6">
          <div className="space-y-2">
            <div className="inline-flex items-center gap-2 px-3 py-1 rounded-full bg-blue-500/20 border border-blue-400/30 text-blue-300 text-xs font-bold tracking-wide uppercase">
              <Zap size={13} className="text-blue-400" />
              <span>System Developer &amp; Platform Owner</span>
            </div>
            <h1 className="text-2xl sm:text-3xl font-black tracking-tight text-white">
              Multi-Company &amp; Staff Access Governance
            </h1>
          </div>

          <div className="flex flex-wrap items-center gap-3">
            <button
              onClick={() => fetchCompanies(true)}
              disabled={refreshing}
              className="inline-flex items-center gap-2 px-4 py-2.5 rounded-xl bg-slate-800/80 hover:bg-slate-700 text-white text-xs font-bold border border-slate-700/80 shadow transition disabled:opacity-50"
            >
              <RefreshCw size={14} className={refreshing ? 'animate-spin' : ''} />
              <span>{refreshing ? 'Syncing...' : 'Sync Data'}</span>
            </button>
            <button
              onClick={() => setShowCreateCompanyModal(true)}
              className="inline-flex items-center gap-2 px-5 py-2.5 rounded-xl bg-gradient-to-r from-blue-600 to-indigo-600 hover:from-blue-500 hover:to-indigo-500 text-white text-xs font-bold shadow-lg shadow-blue-500/25 transition active:scale-95"
            >
              <Plus size={15} />
              <span>Provision New Company</span>
            </button>
          </div>
        </div>

        {/* Developer Console Subsystem Navigation */}
        <div className="relative z-10 flex flex-wrap items-center gap-2 mt-6 pt-4 border-t border-slate-800/80">
          <button
            onClick={() => setActiveConsoleTab('companies')}
            className={`inline-flex items-center gap-2 px-4 py-2 rounded-xl text-xs font-bold transition ${activeConsoleTab === 'companies'
              ? 'bg-blue-600 text-white shadow-md'
              : 'text-slate-400 hover:text-white hover:bg-slate-800/50'
              }`}
          >
            <Building2 size={14} />
            <span>Companies &amp; Staff ({companies.length})</span>
          </button>
          <button
            onClick={() => setActiveConsoleTab('backup')}
            className={`inline-flex items-center gap-2 px-4 py-2 rounded-xl text-xs font-bold transition ${activeConsoleTab === 'backup'
              ? 'bg-blue-600 text-white shadow-md'
              : 'text-slate-400 hover:text-white hover:bg-slate-800/50'
              }`}
          >
            <Database size={14} />
            <span>System Backups &amp; Snapshots</span>
          </button>
          <button
            onClick={() => setActiveConsoleTab('recovery')}
            className={`inline-flex items-center gap-2 px-4 py-2 rounded-xl text-xs font-bold transition ${activeConsoleTab === 'recovery'
              ? 'bg-blue-600 text-white shadow-md'
              : 'text-slate-400 hover:text-white hover:bg-slate-800/50'
              }`}
          >
            <RotateCcw size={14} />
            <span>Audited Record Recovery</span>
          </button>
          <button
            onClick={() => {
              setActiveConsoleTab('audit');
              fetchAuditLogs();
            }}
            className={`inline-flex items-center gap-2 px-4 py-2 rounded-xl text-xs font-bold transition ${activeConsoleTab === 'audit'
              ? 'bg-blue-600 text-white shadow-md'
              : 'text-slate-400 hover:text-white hover:bg-slate-800/50'
              }`}
          >
            <Activity size={14} />
            <span>Audit &amp; Security Trail</span>
          </button>
        </div>
      </div>

      {activeConsoleTab === 'companies' && (
        <>
          {/* Stats Cards */}
          <div className="grid grid-cols-2 lg:grid-cols-4 gap-4">
            <div className="rounded-2xl bg-white p-5 border border-slate-200/80 shadow-sm flex items-center gap-4">
              <div className="w-12 h-12 rounded-xl bg-blue-50 text-blue-600 flex items-center justify-center shrink-0">
                <Building2 size={24} />
              </div>
              <div>
                <p className="text-xs font-bold text-slate-500 uppercase tracking-wider">Total Companies</p>
                <h3 className="text-2xl font-black text-slate-900">{stats.total}</h3>
              </div>
            </div>

            <div className="rounded-2xl bg-white p-5 border border-slate-200/80 shadow-sm flex items-center gap-4">
              <div className="w-12 h-12 rounded-xl bg-emerald-50 text-emerald-600 flex items-center justify-center shrink-0">
                <ShieldCheck size={24} />
              </div>
              <div>
                <p className="text-xs font-bold text-slate-500 uppercase tracking-wider">Access Granted</p>
                <h3 className="text-2xl font-black text-emerald-600">{stats.granted}</h3>
              </div>
            </div>

            <div className="rounded-2xl bg-white p-5 border border-slate-200/80 shadow-sm flex items-center gap-4">
              <div className="w-12 h-12 rounded-xl bg-rose-50 text-rose-600 flex items-center justify-center shrink-0">
                <ShieldAlert size={24} />
              </div>
              <div>
                <p className="text-xs font-bold text-slate-500 uppercase tracking-wider">Access Suspended</p>
                <h3 className="text-2xl font-black text-rose-600">{stats.suspended}</h3>
              </div>
            </div>

            <div className="rounded-2xl bg-white p-5 border border-slate-200/80 shadow-sm flex items-center gap-4">
              <div className="w-12 h-12 rounded-xl bg-indigo-50 text-indigo-600 flex items-center justify-center shrink-0">
                <Users size={24} />
              </div>
              <div>
                <p className="text-xs font-bold text-slate-500 uppercase tracking-wider">Total Staff Members</p>
                <h3 className="text-2xl font-black text-indigo-600">{stats.totalStaff}</h3>
              </div>
            </div>
          </div>

          {/* Filter and Search Bar */}
          <div className="rounded-2xl bg-white p-4 border border-slate-200 shadow-sm flex flex-col sm:flex-row sm:items-center justify-between gap-4">
            <div className="relative flex-1 max-w-md">
              <Search size={16} className="absolute left-3.5 top-1/2 -translate-y-1/2 text-slate-400" />
              <input
                type="text"
                value={search}
                onChange={(e) => setSearch(e.target.value)}
                placeholder="Search by company name, owner, TIN, or email..."
                className="w-full pl-10 pr-4 py-2 text-xs rounded-xl border border-slate-200 bg-slate-50/70 focus:bg-white focus:outline-none focus:ring-2 focus:ring-blue-500 font-medium"
              />
            </div>

            <div className="flex items-center gap-2">
              <span className="text-xs font-bold text-slate-500">Status:</span>
              {['all', 'granted', 'suspended'].map((st) => (
                <button
                  key={st}
                  onClick={() => setStatusFilter(st)}
                  className={`px-3 py-1.5 text-xs font-bold rounded-lg transition capitalize ${statusFilter === st
                    ? 'bg-blue-600 text-white shadow-sm'
                    : 'bg-slate-100 text-slate-600 hover:bg-slate-200'
                    }`}
                >
                  {st === 'granted' ? 'Access Granted' : st === 'suspended' ? 'Access Denied' : 'All'}
                </button>
              ))}
            </div>
          </div>

          {/* Companies List / Table */}
          <div className="rounded-2xl bg-white border border-slate-200 shadow-sm overflow-hidden">
            <div className="p-4 border-b border-slate-200 bg-slate-50/60 flex items-center justify-between">
              <h2 className="text-sm font-black text-slate-900 uppercase tracking-wider flex items-center gap-2">
                <Building2 size={16} className="text-blue-600" />
                <span>Registered Companies ({filteredCompanies.length})</span>
              </h2>
              <span className="text-xs text-slate-500 font-medium">
                Click Give / Deny Access to toggle platform access in real time
              </span>
            </div>

            {loading ? (
              <div className="p-12 text-center text-slate-500 text-sm flex flex-col items-center gap-3">
                <RefreshCw size={24} className="animate-spin text-blue-600" />
                <span>Loading company directory...</span>
              </div>
            ) : filteredCompanies.length === 0 ? (
              <div className="p-12 text-center text-slate-500 text-sm flex flex-col items-center gap-2">
                <Building2 size={36} className="text-slate-300" />
                <p className="font-bold text-slate-700">No companies found</p>
                <p className="text-xs text-slate-400">
                  No registered companies match your filter or search criteria.
                </p>
              </div>
            ) : (
              <div className="divide-y divide-slate-100">
                {filteredCompanies.map((comp) => {
                  const isGranted = comp.accessGranted !== false && comp.status !== 'suspended';
                  return (
                    <div
                      key={comp._id}
                      className={`p-5 transition hover:bg-slate-50/80 flex flex-col lg:flex-row lg:items-center justify-between gap-4 ${!isGranted ? 'bg-rose-50/20' : ''
                        }`}
                    >
                      {/* Left: Info */}
                      <div className="flex items-start gap-4">
                        <div className="w-12 h-12 rounded-2xl bg-gradient-to-br from-indigo-500 to-blue-600 text-white flex items-center justify-center font-black text-lg shadow-md shrink-0 uppercase">
                          {comp.logo ? (
                            <img
                              src={comp.logo}
                              alt={comp.name}
                              className="w-full h-full object-cover rounded-2xl"
                            />
                          ) : (
                            comp.name.slice(0, 2)
                          )}
                        </div>

                        <div className="space-y-1">
                          <div className="flex flex-wrap items-center gap-2">
                            <h3 className="font-extrabold text-slate-900 text-base">{comp.name}</h3>
                            {comp.tradeName && comp.tradeName !== comp.name && (
                              <span className="text-xs text-slate-500 font-medium">({comp.tradeName})</span>
                            )}
                            {comp.isDefault && (
                              <span className="px-2 py-0.5 rounded-full text-[10px] font-black bg-indigo-100 text-indigo-700">
                                Primary Root
                              </span>
                            )}
                            <span
                              className={`inline-flex items-center gap-1 px-2.5 py-0.5 rounded-full text-xs font-bold ${isGranted
                                ? 'bg-emerald-100 text-emerald-800'
                                : 'bg-rose-100 text-rose-800'
                                }`}
                            >
                              {isGranted ? (
                                <>
                                  <CheckCircle2 size={12} className="text-emerald-600" />
                                  <span>Access Granted</span>
                                </>
                              ) : (
                                <>
                                  <XCircle size={12} className="text-rose-600" />
                                  <span>Access Denied (Suspended)</span>
                                </>
                              )}
                            </span>
                            {comp.licenseStatus?.isFreeTrial ? (
                              <span
                                className={`inline-flex items-center gap-1 px-2.5 py-0.5 rounded-full text-xs font-bold ${comp.licenseStatus.isExpired
                                  ? 'bg-rose-100 text-rose-800'
                                  : comp.licenseStatus.shouldShowPaymentNotice
                                    ? 'bg-amber-100 text-amber-800'
                                    : 'bg-indigo-100 text-indigo-800'
                                  }`}
                              >
                                <Clock size={11} />
                                <span>
                                  {comp.licenseStatus.isExpired
                                    ? '5-Day Trial Expired'
                                    : comp.licenseStatus.shouldShowPaymentNotice
                                      ? `Trial · ${comp.licenseStatus.daysLeft}d left (Notice Active)`
                                      : `Free Trial · Day ${comp.licenseStatus.currentDay}/5 (${comp.licenseStatus.daysLeft}d left)`}
                                </span>
                              </span>
                            ) : (
                              <span className="inline-flex items-center gap-1 px-2.5 py-0.5 rounded-full text-xs font-bold bg-blue-50 text-blue-700 border border-blue-200">
                                <CreditCard size={11} />
                                <span>Paid License</span>
                              </span>
                            )}
                          </div>

                          <div className="flex flex-wrap items-center gap-x-4 gap-y-1 text-xs text-slate-500">
                            <span className="flex items-center gap-1">
                              <UserCheck size={13} className="text-slate-400" />
                              <span>Owner: <strong>{comp.ownerName}</strong> ({comp.ownerEmail})</span>
                            </span>
                            {comp.phone && (
                              <span className="flex items-center gap-1">
                                <Phone size={13} className="text-slate-400" />
                                <span>{comp.phone}</span>
                              </span>
                            )}
                            {comp.tinNumber && (
                              <span className="flex items-center gap-1">
                                <FileText size={13} className="text-slate-400" />
                                <span>TIN: {comp.tinNumber}</span>
                              </span>
                            )}
                            <span className="flex items-center gap-1">
                              <Users size={13} className="text-slate-400" />
                              <span>
                                <strong>{comp.staffCount || 0}</strong> staff members (
                                {comp.activeStaffCount || 0} active)
                              </span>
                            </span>
                          </div>

                          {comp.accessNotes && (
                            <p className="text-[11px] text-slate-400 italic">
                              Developer note: {comp.accessNotes}
                            </p>
                          )}
                        </div>
                      </div>

                      {/* Right: Actions */}
                      <div className="flex flex-wrap items-center gap-2 pt-2 lg:pt-0 shrink-0">
                        {/* LICENSE & FREE-TRIAL TEST CONTROLS */}
                        {comp.licenseStatus?.isFreeTrial ? (
                          <>
                            <button
                              type="button"
                              onClick={() =>
                                handleUpdateCompanyLicense(
                                  comp,
                                  { licenseType: 'paid' },
                                  `"${comp.name}" upgraded to Paid Full License.`
                                )
                              }
                              disabled={actionLoading}
                              className="inline-flex items-center gap-1 px-3 py-2 rounded-xl bg-blue-600 hover:bg-blue-700 text-white text-xs font-bold shadow-sm disabled:opacity-50"
                            >
                              <CreditCard size={13} />
                              <span>Mark Paid</span>
                            </button>
                            <button
                              type="button"
                              onClick={() =>
                                handleUpdateCompanyLicense(
                                  comp,
                                  { licenseType: 'free_trial', trialDays: 5, simulateDaysElapsed: 2 },
                                  `Simulated Day 3 Notice Window (3 days left) for "${comp.name}".`
                                )
                              }
                              disabled={actionLoading}
                              className="inline-flex items-center gap-1 px-2.5 py-2 rounded-xl bg-amber-50 hover:bg-amber-100 text-amber-800 border border-amber-200 text-xs font-bold disabled:opacity-50"
                              title="Simulate 3 days left before expiry (triggers daily paid notice)"
                            >
                              <Clock size={12} />
                              <span>Test Notice</span>
                            </button>
                            <button
                              type="button"
                              onClick={() =>
                                handleUpdateCompanyLicense(
                                  comp,
                                  { licenseType: 'free_trial', trialDays: 5, simulateDaysElapsed: 5 },
                                  `Simulated Trial Expired for "${comp.name}".`
                                )
                              }
                              disabled={actionLoading}
                              className="inline-flex items-center gap-1 px-2.5 py-2 rounded-xl bg-rose-50 hover:bg-rose-100 text-rose-700 border border-rose-200 text-xs font-bold disabled:opacity-50"
                              title="Simulate expired 5-day free trial"
                            >
                              <span>Test Expire</span>
                            </button>
                            <button
                              type="button"
                              onClick={() => handleOpenLicenseModal(comp)}
                              disabled={actionLoading}
                              className="inline-flex items-center gap-1 px-2.5 py-2 rounded-xl bg-emerald-50 hover:bg-emerald-100 text-emerald-700 border border-emerald-200 text-xs font-bold disabled:opacity-50"
                              title="Check expiry date, create bill, or lengthen license"
                            >
                              <CalendarPlus size={12} />
                              <span>Bill / Extend</span>
                            </button>
                          </>
                        ) : (
                          <>
                            <button
                              type="button"
                              onClick={() => handleOpenLicenseModal(comp)}
                              disabled={actionLoading}
                              className="inline-flex items-center gap-1 px-2.5 py-2 rounded-xl bg-emerald-50 hover:bg-emerald-100 text-emerald-700 border border-emerald-200 text-xs font-bold disabled:opacity-50"
                              title="Check license expiry, create bill, or extend validity"
                            >
                              <CalendarPlus size={12} />
                              <span>Bill / Extend</span>
                            </button>
                            <button
                              type="button"
                              onClick={() =>
                                handleUpdateCompanyLicense(
                                  comp,
                                  { licenseType: 'free_trial', trialDays: 5, simulateDaysElapsed: 0 },
                                  `Started 5-day Free Trial test period for "${comp.name}".`
                                )
                              }
                              disabled={actionLoading}
                              className="inline-flex items-center gap-1 px-3 py-2 rounded-xl bg-indigo-50 hover:bg-indigo-100 text-indigo-700 border border-indigo-200 text-xs font-bold disabled:opacity-50"
                              title="Switch to 5-Day Free Trial (Test Time)"
                            >
                              <Clock size={13} />
                              <span>5-Day Trial</span>
                            </button>
                          </>
                        )}

                        {/* GIVE ACCESS / DENY ACCESS TOGGLE */}
                        <button
                          type="button"
                          onClick={() => handleToggleCompanyAccess(comp)}
                          disabled={actionLoading}
                          className={`inline-flex items-center gap-1.5 px-3.5 py-2 rounded-xl text-xs font-extrabold transition shadow-sm cursor-pointer disabled:opacity-50 ${isGranted
                            ? 'bg-rose-50 text-rose-700 hover:bg-rose-100 border border-rose-200'
                            : 'bg-emerald-600 text-white hover:bg-emerald-700'
                            }`}
                        >
                          {isGranted ? (
                            <>
                              <Lock size={13} />
                              <span>Deny Access</span>
                            </>
                          ) : (
                            <>
                              <Unlock size={13} />
                              <span>Give Access</span>
                            </>
                          )}
                        </button>

                        {/* MANAGE STAFF */}
                        <button
                          type="button"
                          onClick={() => handleOpenStaffModal(comp)}
                          className="inline-flex items-center gap-1.5 px-3 py-2 rounded-xl bg-slate-100 hover:bg-slate-200 text-slate-700 text-xs font-bold transition border border-slate-200 shadow-sm"
                        >
                          <Users size={13} className="text-slate-500" />
                          <span>Manage Staff ({comp.staffCount || 0})</span>
                        </button>

                        {/* EDIT PROFILE */}
                        <button
                          type="button"
                          onClick={() => handleOpenEditCompany(comp)}
                          className="p-2 rounded-xl bg-slate-50 hover:bg-slate-100 text-slate-600 text-xs transition border border-slate-200"
                          title="Edit Company Details"
                        >
                          <Edit size={14} />
                        </button>

                        {/* DELETE COMPANY */}
                        {!comp.isDefault && (
                          <button
                            type="button"
                            onClick={() => handleDeleteCompany(comp)}
                            disabled={actionLoading}
                            className="p-2 rounded-xl bg-rose-50 hover:bg-rose-100 text-rose-600 text-xs transition border border-rose-200 disabled:opacity-50"
                            title="Delete Company"
                          >
                            <Trash2 size={14} />
                          </button>
                        )}
                      </div>
                    </div>
                  );
                })}
              </div>
            )}
          </div>
        </>
      )}

      {/* ══ TAB 2: SYSTEM BACKUPS & SNAPSHOTS ══ */}
      {activeConsoleTab === 'backup' && (
        <div className="space-y-6">
          <div className="rounded-2xl bg-white p-6 border border-slate-200 shadow-sm space-y-4">
            <div className="flex flex-col sm:flex-row sm:items-center justify-between gap-4">
              <div>
                <h2 className="text-lg font-black text-slate-900 flex items-center gap-2">
                  <Database size={20} className="text-blue-600" />
                  <span>Full Database Snapshot &amp; Disaster Recovery Export</span>
                </h2>
              </div>
              <button
                type="button"
                onClick={handleDownloadBackup}
                disabled={backupExporting}
                className="inline-flex items-center gap-2 px-5 py-2.5 rounded-xl bg-blue-600 hover:bg-blue-700 text-white text-xs font-bold shadow-md transition disabled:opacity-50"
              >
                <Download size={15} className={backupExporting ? 'animate-bounce' : ''} />
                <span>{backupExporting ? 'Generating JSON Snapshot...' : 'Export Full System Snapshot (.json)'}</span>
              </button>
            </div>

            <div className="grid grid-cols-1 sm:grid-cols-3 gap-4 pt-4 border-t border-slate-100">
              <div className="p-4 rounded-xl bg-slate-50 border border-slate-200/80">
                <span className="text-[10px] font-bold text-slate-400 uppercase tracking-wider">Snapshot Scope</span>
                <p className="text-sm font-bold text-slate-800 mt-1">9 Collections Included</p>
                <p className="text-xs text-slate-500 mt-0.5">Companies, Users, Materials, Products, Movements, POs, Requests, Settings, Audit Logs</p>
              </div>

              <div className="p-4 rounded-xl bg-slate-50 border border-slate-200/80">
                <span className="text-[10px] font-bold text-slate-400 uppercase tracking-wider">Audited Non-Repudiation</span>
                <p className="text-sm font-bold text-slate-800 mt-1">Cryptographic Trace</p>
                <p className="text-xs text-slate-500 mt-0.5">Every backup generation is recorded in the permanent audit trail with IP &amp; timestamp.</p>
              </div>

              <div className="p-4 rounded-xl bg-slate-50 border border-slate-200/80">
                <span className="text-[10px] font-bold text-slate-400 uppercase tracking-wider">Developer Privilege</span>
                <p className="text-sm font-bold text-slate-800 mt-1">Restricted Access</p>
                <p className="text-xs text-slate-500 mt-0.5">Only accounts with role: 'developer' can initiate system snapshots or read raw exports.</p>
              </div>
            </div>
          </div>
        </div>
      )}

      {/* ══ TAB 3: AUDITED RECORD RECOVERY TOOL ══ */}
      {activeConsoleTab === 'recovery' && (
        <div className="space-y-6">
          <div className="rounded-2xl bg-white p-6 border border-slate-200 shadow-sm space-y-4">
            <div>
              <h2 className="text-lg font-black text-slate-900 flex items-center gap-2">
                <RotateCcw size={20} className="text-indigo-600" />
                <span>Audited Record Recovery Tool (Developer Privilege)</span>
              </h2>
            </div>

            <form onSubmit={handleExecuteRecovery} className="space-y-4 max-w-2xl pt-2">
              <div className="grid grid-cols-1 sm:grid-cols-2 gap-4">
                <div>
                  <label className="block text-xs font-bold text-slate-700 mb-1">Target Module *</label>
                  <SearchableSelect
                    value={recoveryModule}
                    onChange={(e) => setRecoveryModule(e.target.value)}
                    className="w-full rounded-xl border border-slate-200 px-3.5 py-2 text-xs font-medium outline-none focus:border-indigo-500 bg-white"
                  >
                    <option value="stockMovements">Stock Movements &amp; Vouchers</option>
                    <option value="materials">Raw Materials &amp; Items</option>
                    <option value="products">Finished Products</option>
                    <option value="purchases">Purchases &amp; Purchase Orders</option>
                    <option value="stockRequests">Stock Issue &amp; Requests</option>
                  </SearchableSelect>
                </div>

                <div>
                  <label className="block text-xs font-bold text-slate-700 mb-1">Record ID or Voucher Number *</label>
                  <input
                    type="text"
                    required
                    value={recoveryRecordId}
                    onChange={(e) => setRecoveryRecordId(e.target.value)}
                    placeholder="e.g. 64f1a... or GRV-2026-0012"
                    className="w-full rounded-xl border border-slate-200 px-3.5 py-2 text-xs font-medium outline-none focus:border-indigo-500 font-mono"
                  />
                </div>
              </div>

              <div>
                <label className="block text-xs font-bold text-slate-700 mb-1">Audit Justification Note *</label>
                <textarea
                  required
                  rows={2}
                  value={recoveryReason}
                  onChange={(e) => setRecoveryReason(e.target.value)}
                  placeholder="State the technical or business justification for recovering this record..."
                  className="w-full rounded-xl border border-slate-200 px-3.5 py-2 text-xs outline-none focus:border-indigo-500"
                />
              </div>

              <div className="flex items-center justify-between pt-2">
                <span className="text-xs text-slate-400 flex items-center gap-1">
                  <Shield size={12} className="text-indigo-500" />
                  <span>Recovery action will be permanently recorded in the Audit Log.</span>
                </span>
                <button
                  type="submit"
                  disabled={recoveryLoading}
                  className="inline-flex items-center gap-2 px-5 py-2.5 rounded-xl bg-indigo-600 hover:bg-indigo-700 text-white text-xs font-bold shadow-md transition disabled:opacity-50"
                >
                  <RotateCcw size={14} className={recoveryLoading ? 'animate-spin' : ''} />
                  <span>{recoveryLoading ? 'Restoring Record...' : 'Execute Audited Recovery'}</span>
                </button>
              </div>
            </form>

            {recoveryResult && (
              <div className="mt-4 p-4 rounded-xl bg-emerald-50 border border-emerald-200 text-xs text-emerald-800 space-y-1">
                <p className="font-bold flex items-center gap-1.5">
                  <CheckCircle2 size={15} className="text-emerald-600" />
                  <span>{recoveryResult.message}</span>
                </p>
                <p className="text-[11px] text-emerald-700 font-mono">
                  Module: {recoveryResult.module} | Record: {recoveryResult.record?._id || recoveryResult.record?.voucherNo}
                </p>
              </div>
            )}
          </div>
        </div>
      )}

      {/* ══ TAB 4: AUDIT & SECURITY TRAIL ══ */}
      {activeConsoleTab === 'audit' && (
        <div className="space-y-4">
          <div className="rounded-2xl bg-white p-4 border border-slate-200 shadow-sm flex flex-col sm:flex-row sm:items-center justify-between gap-3">
            <div className="relative flex-1 max-w-md">
              <Search size={14} className="absolute left-3 top-1/2 -translate-y-1/2 text-slate-400" />
              <input
                type="text"
                value={auditSearch}
                onChange={(e) => setAuditSearch(e.target.value)}
                placeholder="Search audit trail by user, action, module, or resource..."
                className="w-full pl-9 pr-3 py-2 text-xs rounded-xl border border-slate-200 bg-slate-50/70 focus:bg-white outline-none focus:ring-2 focus:ring-blue-500 font-medium"
              />
            </div>
            <button
              onClick={fetchAuditLogs}
              className="inline-flex items-center gap-1.5 px-3.5 py-2 rounded-xl bg-slate-100 hover:bg-slate-200 text-slate-700 text-xs font-bold transition"
            >
              <RefreshCw size={12} className={auditLoading ? 'animate-spin' : ''} />
              <span>Refresh Trail</span>
            </button>
          </div>

          <div className="overflow-hidden rounded-2xl border border-slate-200 bg-white shadow-soft">
            <div className="overflow-x-auto">
              <table className="min-w-full text-xs" style={{ borderCollapse: 'collapse' }}>
                <thead className="bg-slate-50 border-b border-slate-200">
                  <tr>
                    {['Timestamp', 'User & Role', 'Action', 'Module', 'Target Resource', 'Details', 'IP Address'].map(
                      (h) => (
                        <th
                          key={h}
                          className="px-4 py-3 text-left text-[11px] font-bold uppercase tracking-wider text-slate-600"
                        >
                          {h}
                        </th>
                      )
                    )}
                  </tr>
                </thead>
                <tbody className="divide-y divide-slate-100">
                  {auditLogs.length === 0 && (
                    <tr>
                      <td colSpan={7} className="px-4 py-12 text-center text-slate-400">
                        {auditLoading ? 'Loading audit logs...' : 'No audit records found.'}
                      </td>
                    </tr>
                  )}
                  {auditLogs
                    .filter((l) => {
                      const q = auditSearch.toLowerCase();
                      return (
                        !q ||
                        l.userName?.toLowerCase().includes(q) ||
                        l.action?.toLowerCase().includes(q) ||
                        l.module?.toLowerCase().includes(q) ||
                        l.resourceName?.toLowerCase().includes(q)
                      );
                    })
                    .map((log) => (
                      <tr key={log._id} className="hover:bg-slate-50/50 transition">
                        <td className="px-4 py-3 whitespace-nowrap text-slate-500">
                          <div className="flex items-center gap-1.5">
                            <Clock size={11} className="text-slate-400" />
                            <span>{new Date(log.createdAt).toLocaleString()}</span>
                          </div>
                        </td>
                        <td className="px-4 py-3 whitespace-nowrap">
                          <div className="font-bold text-slate-900">{log.userName || 'System'}</div>
                          <div className="text-[10px] text-slate-400 capitalize">{log.userRole || '—'}</div>
                        </td>
                        <td className="px-4 py-3 whitespace-nowrap">
                          <span
                            className={`inline-block px-2 py-0.5 rounded-full text-[10px] font-bold uppercase ${log.action?.includes('delete') || log.action?.includes('void')
                              ? 'bg-rose-50 text-rose-700 border border-rose-200'
                              : log.action?.includes('approve') || log.action?.includes('recover')
                                ? 'bg-emerald-50 text-emerald-700 border border-emerald-200'
                                : log.action?.includes('backup')
                                  ? 'bg-indigo-50 text-indigo-700 border border-indigo-200'
                                  : 'bg-slate-100 text-slate-700'
                              }`}
                          >
                            {log.action}
                          </span>
                        </td>
                        <td className="px-4 py-3 whitespace-nowrap font-semibold text-slate-700">{log.module}</td>
                        <td className="px-4 py-3 whitespace-nowrap text-slate-600 font-mono text-[11px]">
                          {log.resourceName || log.resourceId || '—'}
                        </td>
                        <td className="px-4 py-3 text-slate-500 max-w-xs truncate" title={JSON.stringify(log.details)}>
                          {typeof log.details === 'object' ? JSON.stringify(log.details) : String(log.details || '—')}
                        </td>
                        <td className="px-4 py-3 whitespace-nowrap text-slate-400 text-[11px]">
                          <span className="inline-flex items-center gap-1">
                            <Globe size={10} /> {log.ip || '127.0.0.1'}
                          </span>
                        </td>
                      </tr>
                    ))}
                </tbody>
              </table>
            </div>
          </div>
        </div>
      )}

      {/* ══ MODAL 1: COMPANY STAFF DRAWER / MODAL ══ */}
      {showStaffModal && selectedCompany && (
        <div className="fixed inset-0 z-50 flex items-center justify-center p-4 bg-slate-900/60 backdrop-blur-sm animate-fade-in">
          <div className="bg-white rounded-3xl shadow-2xl border border-slate-200 w-full max-w-4xl max-h-[90vh] flex flex-col overflow-hidden">
            {/* Modal Header */}
            <div className="p-6 border-b border-slate-200 flex items-center justify-between bg-gradient-to-r from-slate-50 to-indigo-50/50">
              <div className="space-y-1">
                <div className="inline-flex items-center gap-1.5 text-xs font-bold text-indigo-700 uppercase">
                  <Building2 size={14} />
                  <span>{selectedCompany.name}</span>
                </div>
                <h3 className="text-lg font-black text-slate-900">
                  Company Staff Access Management
                </h3>
              </div>

              <div className="flex items-center gap-2">
                <button
                  type="button"
                  onClick={() => setShowAddStaffModal(true)}
                  className="inline-flex items-center gap-1.5 px-3 py-1.5 rounded-xl bg-indigo-600 hover:bg-indigo-700 text-white text-xs font-bold shadow-sm transition"
                >
                  <Plus size={13} />
                  <span>Add Staff Member</span>
                </button>
                <button
                  onClick={() => setShowStaffModal(false)}
                  className="p-2 text-slate-400 hover:text-slate-700 rounded-xl hover:bg-slate-100 transition"
                >
                  <X size={18} />
                </button>
              </div>
            </div>

            {/* Modal Body */}
            <div className="p-6 overflow-y-auto flex-1 space-y-4">
              {staffLoading ? (
                <div className="p-10 text-center text-slate-400 text-xs flex flex-col items-center gap-2">
                  <RefreshCw size={20} className="animate-spin text-indigo-600" />
                  <span>Loading company staff...</span>
                </div>
              ) : companyStaff.length === 0 ? (
                <div className="p-8 text-center text-slate-400 text-xs flex flex-col items-center gap-2">
                  <Users size={30} className="text-slate-300" />
                  <p className="font-bold text-slate-700">No staff members enrolled yet</p>
                  <p className="text-slate-400">
                    Click "Add Staff Member" to enroll an employee under {selectedCompany.name}.
                  </p>
                </div>
              ) : (
                <div className="divide-y divide-slate-100 border border-slate-200 rounded-2xl overflow-hidden bg-white shadow-sm">
                  {companyStaff.map((staff) => (
                    <div
                      key={staff._id}
                      className="p-4 flex flex-col sm:flex-row sm:items-center justify-between gap-3 hover:bg-slate-50/60 transition"
                    >
                      <div className="flex items-center gap-3">
                        <div className="w-10 h-10 rounded-xl bg-slate-100 text-slate-700 flex items-center justify-center font-bold text-sm uppercase shrink-0">
                          {staff.name.slice(0, 2)}
                        </div>
                        <div>
                          <div className="flex items-center gap-2">
                            <h4 className="font-bold text-slate-900 text-sm">{staff.name}</h4>
                            <span
                              className={`px-2 py-0.5 rounded-full text-[10px] font-bold uppercase tracking-wider ${staff.role === 'admin'
                                ? 'bg-purple-100 text-purple-700'
                                : staff.role === 'manager'
                                  ? 'bg-blue-100 text-blue-700'
                                  : staff.role === 'cashier'
                                    ? 'bg-emerald-100 text-emerald-700'
                                    : 'bg-amber-100 text-amber-700'
                                }`}
                            >
                              {staff.role}
                            </span>
                            <span
                              className={`px-2 py-0.5 rounded-full text-[10px] font-bold ${staff.isActive
                                ? 'bg-emerald-50 text-emerald-700 border border-emerald-200'
                                : 'bg-rose-50 text-rose-700 border border-rose-200'
                                }`}
                            >
                              {staff.isActive ? 'Active' : 'Disabled'}
                            </span>
                          </div>
                          <p className="text-xs text-slate-500">{staff.email} · {staff.phone || 'No phone'}</p>
                        </div>
                      </div>

                      <div className="flex items-center gap-2 pt-2 sm:pt-0">
                        {/* Role selector */}
                        <SearchableSelect
                          value={staff.role}
                          onChange={(e) => handleStaffRoleChange(staff, e.target.value)}
                          className="text-xs font-bold rounded-lg border border-slate-200 px-2 py-1.5 bg-white text-slate-700 focus:outline-none focus:ring-1 focus:ring-blue-500"
                        >
                          <option value="admin">Admin</option>
                          <option value="manager">Manager</option>
                          <option value="storekeeper">Storekeeper</option>
                          <option value="cashier">Cashier</option>
                        </SearchableSelect>

                        {/* Give / Deny Staff Access */}
                        <button
                          type="button"
                          onClick={() => handleToggleStaffAccess(staff)}
                          disabled={actionLoading}
                          className={`inline-flex items-center gap-1 px-3 py-1.5 rounded-lg text-xs font-bold transition shadow-sm ${staff.isActive
                            ? 'bg-rose-50 text-rose-700 hover:bg-rose-100 border border-rose-200'
                            : 'bg-emerald-600 text-white hover:bg-emerald-700'
                            }`}
                        >
                          {staff.isActive ? (
                            <>
                              <UserX size={12} />
                              <span>Deny Access</span>
                            </>
                          ) : (
                            <>
                              <UserCheck size={12} />
                              <span>Give Access</span>
                            </>
                          )}
                        </button>
                      </div>
                    </div>
                  ))}
                </div>
              )}
            </div>

            {/* Modal Footer */}
            <div className="p-4 bg-slate-50 border-t border-slate-200 flex justify-end">
              <button
                type="button"
                onClick={() => setShowStaffModal(false)}
                className="px-5 py-2 text-xs font-bold rounded-xl bg-slate-200 hover:bg-slate-300 text-slate-800 transition"
              >
                Close Drawer
              </button>
            </div>
          </div>
        </div>
      )}

      {/* ══ MODAL 2: ADD STAFF MEMBER UNDER COMPANY ══ */}
      {showAddStaffModal && selectedCompany && (
        <div className="fixed inset-0 z-50 flex items-center justify-center p-4 bg-slate-900/60 backdrop-blur-sm animate-fade-in">
          <div className="bg-white rounded-3xl shadow-2xl border border-slate-200 w-full max-w-md p-6 space-y-4">
            <div className="flex items-center justify-between pb-3 border-b border-slate-100">
              <h3 className="font-extrabold text-slate-900 text-base">
                Add Staff under {selectedCompany.name}
              </h3>
              <button
                onClick={() => setShowAddStaffModal(false)}
                className="text-slate-400 hover:text-slate-700"
              >
                <X size={18} />
              </button>
            </div>

            <form onSubmit={handleCreateStaff} className="space-y-3">
              <div>
                <label className="text-xs font-bold text-slate-700 block mb-1">Full Name</label>
                <input
                  type="text"
                  required
                  value={newStaff.name}
                  onChange={(e) => setNewStaff({ ...newStaff, name: e.target.value })}
                  placeholder="e.g. Abebe Bikila"
                  className="w-full px-3 py-2 text-xs border border-slate-200 rounded-xl focus:ring-2 focus:ring-blue-500 focus:outline-none"
                />
              </div>

              <div>
                <label className="text-xs font-bold text-slate-700 block mb-1">Email Address</label>
                <input
                  type="email"
                  required
                  value={newStaff.email}
                  onChange={(e) => setNewStaff({ ...newStaff, email: e.target.value })}
                  placeholder="staff@company.com"
                  className="w-full px-3 py-2 text-xs border border-slate-200 rounded-xl focus:ring-2 focus:ring-blue-500 focus:outline-none"
                />
              </div>

              <div>
                <label className="text-xs font-bold text-slate-700 block mb-1">Password</label>
                <input
                  type="password"
                  required
                  value={newStaff.password}
                  onChange={(e) => setNewStaff({ ...newStaff, password: e.target.value })}
                  placeholder="Min. 6 characters"
                  className="w-full px-3 py-2 text-xs border border-slate-200 rounded-xl focus:ring-2 focus:ring-blue-500 focus:outline-none"
                />
              </div>

              <div className="grid grid-cols-2 gap-3">
                <div>
                  <label className="text-xs font-bold text-slate-700 block mb-1">Access Role</label>
                  <SearchableSelect
                    value={newStaff.role}
                    onChange={(e) => setNewStaff({ ...newStaff, role: e.target.value })}
                    className="w-full px-3 py-2 text-xs border border-slate-200 rounded-xl focus:ring-2 focus:ring-blue-500 focus:outline-none font-bold"
                  >
                    <option value="admin">Admin</option>
                    <option value="manager">Manager</option>
                    <option value="storekeeper">Storekeeper</option>
                    <option value="cashier">Cashier</option>
                  </SearchableSelect>
                </div>

                <div>
                  <label className="text-xs font-bold text-slate-700 block mb-1">Phone (10 digits)</label>
                  <input
                    type="tel"
                    inputMode="numeric"
                    value={newStaff.phone}
                    onChange={(e) => setNewStaff({ ...newStaff, phone: sanitizePhoneInput(e.target.value) })}
                    placeholder="0911000111"
                    className="w-full px-3 py-2 text-xs font-mono border border-slate-200 rounded-xl focus:ring-2 focus:ring-blue-500 focus:outline-none"
                  />
                </div>
              </div>

              <div className="pt-3 flex justify-end gap-2">
                <button
                  type="button"
                  onClick={() => setShowAddStaffModal(false)}
                  className="px-4 py-2 text-xs font-bold rounded-xl bg-slate-100 text-slate-700 hover:bg-slate-200"
                >
                  Cancel
                </button>
                <button
                  type="submit"
                  disabled={actionLoading}
                  className="px-5 py-2 text-xs font-bold rounded-xl bg-indigo-600 hover:bg-indigo-700 text-white shadow-md"
                >
                  {actionLoading ? 'Creating...' : 'Enroll Staff Member'}
                </button>
              </div>
            </form>
          </div>
        </div>
      )}

      {/* ══ MODAL 3: PROVISION NEW COMPANY ══ */}
      {showCreateCompanyModal && (
        <div className="fixed inset-0 z-50 flex items-center justify-center p-4 bg-slate-900/60 backdrop-blur-sm animate-fade-in">
          <div className="bg-white rounded-3xl shadow-2xl border border-slate-200 w-full max-w-2xl max-h-[90vh] flex flex-col overflow-hidden">
            <div className="p-6 border-b border-slate-100 flex items-center justify-between bg-slate-50/60">
              <div>
                <h3 className="font-extrabold text-slate-900 text-lg">
                  Provision New Company Tenant
                </h3>
              </div>
              <button
                onClick={() => setShowCreateCompanyModal(false)}
                className="text-slate-400 hover:text-slate-700"
              >
                <X size={18} />
              </button>
            </div>

            <form onSubmit={handleCreateCompany} className="p-6 overflow-y-auto space-y-4 flex-1">
              <div className="space-y-3">
                <h4 className="text-xs font-black text-blue-700 uppercase tracking-wider">
                  1. Company Profile
                </h4>
                <div className="grid grid-cols-1 sm:grid-cols-2 gap-3">
                  <div>
                    <label className="text-xs font-bold text-slate-700 block mb-1">Company Legal Name *</label>
                    <input
                      type="text"
                      required
                      value={newCompany.name}
                      onChange={(e) => setNewCompany({ ...newCompany, name: e.target.value })}
                      placeholder="e.g. Abyssinia Trading PLC"
                      className="w-full px-3 py-2 text-xs border border-slate-200 rounded-xl focus:ring-2 focus:ring-blue-500 focus:outline-none"
                    />
                  </div>
                  <div>
                    <label className="text-xs font-bold text-slate-700 block mb-1">Trade / Brand Name</label>
                    <input
                      type="text"
                      value={newCompany.tradeName}
                      onChange={(e) => setNewCompany({ ...newCompany, tradeName: e.target.value })}
                      placeholder="e.g. Abyssinia Stores"
                      className="w-full px-3 py-2 text-xs border border-slate-200 rounded-xl focus:ring-2 focus:ring-blue-500 focus:outline-none"
                    />
                  </div>
                  <div>
                    <label className="text-xs font-bold text-slate-700 block mb-1">TIN Number (10 digits)</label>
                    <input
                      type="text"
                      inputMode="numeric"
                      maxLength={10}
                      value={newCompany.tinNumber}
                      onChange={(e) => setNewCompany({ ...newCompany, tinNumber: sanitizeTinInput(e.target.value) })}
                      placeholder="10-digit TIN (e.g. 0012345678)"
                      className="w-full px-3 py-2 text-xs font-mono border border-slate-200 rounded-xl focus:ring-2 focus:ring-blue-500 focus:outline-none"
                    />
                  </div>
                  <div>
                    <label className="text-xs font-bold text-slate-700 block mb-1">Company Phone (10 digits)</label>
                    <input
                      type="tel"
                      inputMode="numeric"
                      value={newCompany.phone}
                      onChange={(e) => setNewCompany({ ...newCompany, phone: sanitizePhoneInput(e.target.value) })}
                      placeholder="0911000111 or +251..."
                      className="w-full px-3 py-2 text-xs font-mono border border-slate-200 rounded-xl focus:ring-2 focus:ring-blue-500 focus:outline-none"
                    />
                  </div>
                  <div>
                    <label className="text-xs font-bold text-slate-700 block mb-1">City / Region</label>
                    <input
                      type="text"
                      value={newCompany.city}
                      onChange={(e) => setNewCompany({ ...newCompany, city: e.target.value })}
                      className="w-full px-3 py-2 text-xs border border-slate-200 rounded-xl focus:ring-2 focus:ring-blue-500 focus:outline-none"
                    />
                  </div>
                  <div>
                    <label className="text-xs font-bold text-slate-700 block mb-1">Tax Rate (%)</label>
                    <input
                      type="number"
                      value={newCompany.taxRate}
                      onChange={(e) => setNewCompany({ ...newCompany, taxRate: e.target.value })}
                      className="w-full px-3 py-2 text-xs border border-slate-200 rounded-xl focus:ring-2 focus:ring-blue-500 focus:outline-none"
                    />
                  </div>
                  <div>
                    <label className="text-xs font-bold text-slate-700 block mb-1">System Start Date *</label>
                    <input
                      type="date"
                      required
                      value={newCompany.startDate || ''}
                      onChange={(e) => setNewCompany({ ...newCompany, startDate: e.target.value })}
                      className="w-full px-3 py-2 text-xs font-mono border border-slate-200 rounded-xl focus:ring-2 focus:ring-blue-500 focus:outline-none"
                    />
                  </div>
                  <div className="sm:col-span-2">
                    <label className="text-xs font-bold text-slate-700 block mb-1">Licensing Plan</label>
                    <select
                      value={newCompany.licenseType || 'free_trial'}
                      onChange={(e) => setNewCompany({ ...newCompany, licenseType: e.target.value })}
                      className="w-full px-3 py-2 text-xs font-semibold border border-slate-200 rounded-xl bg-white focus:ring-2 focus:ring-blue-500 focus:outline-none"
                    >
                      <option value="free_trial">Free Licensing (5-Day Free Trial — Daily Notice 3 Days Before Expiry)</option>
                      <option value="paid">Paid Full License (Unlimited)</option>
                    </select>
                  </div>
                </div>
              </div>

              <div className="space-y-3 pt-3 border-t border-slate-100">
                <h4 className="text-xs font-black text-indigo-700 uppercase tracking-wider">
                  2. Company Owner Account
                </h4>
                <div className="grid grid-cols-1 sm:grid-cols-2 gap-3">
                  <div>
                    <label className="text-xs font-bold text-slate-700 block mb-1">Owner Full Name *</label>
                    <input
                      type="text"
                      required
                      value={newCompany.ownerName}
                      onChange={(e) => setNewCompany({ ...newCompany, ownerName: e.target.value })}
                      placeholder="e.g. Dawit Tadesse"
                      className="w-full px-3 py-2 text-xs border border-slate-200 rounded-xl focus:ring-2 focus:ring-blue-500 focus:outline-none"
                    />
                  </div>
                  <div>
                    <label className="text-xs font-bold text-slate-700 block mb-1">Owner Email (Login ID) *</label>
                    <input
                      type="email"
                      required
                      value={newCompany.ownerEmail}
                      onChange={(e) => setNewCompany({ ...newCompany, ownerEmail: e.target.value })}
                      placeholder="owner@abyssinia.com"
                      className="w-full px-3 py-2 text-xs border border-slate-200 rounded-xl focus:ring-2 focus:ring-blue-500 focus:outline-none"
                    />
                  </div>
                  <div>
                    <label className="text-xs font-bold text-slate-700 block mb-1">Owner Password *</label>
                    <input
                      type="password"
                      required
                      value={newCompany.ownerPassword}
                      onChange={(e) => setNewCompany({ ...newCompany, ownerPassword: e.target.value })}
                      placeholder="Min. 6 characters"
                      className="w-full px-3 py-2 text-xs border border-slate-200 rounded-xl focus:ring-2 focus:ring-blue-500 focus:outline-none"
                    />
                  </div>
                  <div>
                    <label className="text-xs font-bold text-slate-700 block mb-1">Owner Phone (10 digits)</label>
                    <input
                      type="tel"
                      inputMode="numeric"
                      value={newCompany.ownerPhone}
                      onChange={(e) => setNewCompany({ ...newCompany, ownerPhone: sanitizePhoneInput(e.target.value) })}
                      placeholder="0911000111"
                      className="w-full px-3 py-2 text-xs font-mono border border-slate-200 rounded-xl focus:ring-2 focus:ring-blue-500 focus:outline-none"
                    />
                  </div>
                </div>
              </div>

              <div className="pt-4 flex justify-end gap-2 border-t border-slate-100">
                <button
                  type="button"
                  onClick={() => setShowCreateCompanyModal(false)}
                  className="px-4 py-2 text-xs font-bold rounded-xl bg-slate-100 text-slate-700 hover:bg-slate-200"
                >
                  Cancel
                </button>
                <button
                  type="submit"
                  disabled={actionLoading}
                  className="px-6 py-2.5 text-xs font-bold rounded-xl bg-blue-600 hover:bg-blue-700 text-white shadow-md"
                >
                  {actionLoading ? 'Provisioning...' : 'Provision Company & Grant Access'}
                </button>
              </div>
            </form>
          </div>
        </div>
      )}

      {/* ══ MODAL 4: EDIT COMPANY DETAILS ══ */}
      {showEditCompanyModal && editCompanyForm && (
        <div className="fixed inset-0 z-50 flex items-center justify-center p-4 bg-slate-900/60 backdrop-blur-sm animate-fade-in">
          <div className="bg-white rounded-3xl shadow-2xl border border-slate-200 w-full max-w-xl max-h-[90vh] flex flex-col overflow-hidden">
            <div className="p-6 border-b border-slate-100 flex items-center justify-between bg-slate-50">
              <h3 className="font-extrabold text-slate-900 text-base">
                Edit {editCompanyForm.name}
              </h3>
              <button
                onClick={() => setShowEditCompanyModal(false)}
                className="text-slate-400 hover:text-slate-700"
              >
                <X size={18} />
              </button>
            </div>

            <form onSubmit={handleSaveEditCompany} className="p-6 overflow-y-auto space-y-3 flex-1">
              <div>
                <label className="text-xs font-bold text-slate-700 block mb-1">Company Name</label>
                <input
                  type="text"
                  required
                  value={editCompanyForm.name || ''}
                  onChange={(e) => setEditCompanyForm({ ...editCompanyForm, name: e.target.value })}
                  className="w-full px-3 py-2 text-xs border border-slate-200 rounded-xl focus:ring-2 focus:ring-blue-500 focus:outline-none"
                />
              </div>

              <div className="grid grid-cols-2 gap-3">
                <div>
                  <label className="text-xs font-bold text-slate-700 block mb-1">Trade Name</label>
                  <input
                    type="text"
                    value={editCompanyForm.tradeName || ''}
                    onChange={(e) => setEditCompanyForm({ ...editCompanyForm, tradeName: e.target.value })}
                    className="w-full px-3 py-2 text-xs border border-slate-200 rounded-xl focus:ring-2 focus:ring-blue-500 focus:outline-none"
                  />
                </div>
                <div>
                  <label className="text-xs font-bold text-slate-700 block mb-1">TIN Number (10 digits)</label>
                  <input
                    type="text"
                    inputMode="numeric"
                    maxLength={10}
                    value={editCompanyForm.tinNumber || ''}
                    onChange={(e) => setEditCompanyForm({ ...editCompanyForm, tinNumber: sanitizeTinInput(e.target.value) })}
                    className="w-full px-3 py-2 text-xs font-mono border border-slate-200 rounded-xl focus:ring-2 focus:ring-blue-500 focus:outline-none"
                  />
                </div>
              </div>

              <div className="grid grid-cols-2 gap-3">
                <div>
                  <label className="text-xs font-bold text-slate-700 block mb-1">Owner Full Name</label>
                  <input
                    type="text"
                    value={editCompanyForm.ownerName || ''}
                    onChange={(e) => setEditCompanyForm({ ...editCompanyForm, ownerName: e.target.value })}
                    className="w-full px-3 py-2 text-xs border border-slate-200 rounded-xl focus:ring-2 focus:ring-blue-500 focus:outline-none"
                  />
                </div>
                <div>
                  <label className="text-xs font-bold text-slate-700 block mb-1">Owner Email</label>
                  <input
                    type="email"
                    value={editCompanyForm.ownerEmail || ''}
                    onChange={(e) => setEditCompanyForm({ ...editCompanyForm, ownerEmail: e.target.value })}
                    className="w-full px-3 py-2 text-xs border border-slate-200 rounded-xl focus:ring-2 focus:ring-blue-500 focus:outline-none"
                  />
                </div>
              </div>

              <div className="grid grid-cols-3 gap-3">
                <div>
                  <label className="text-xs font-bold text-slate-700 block mb-1">Currency</label>
                  <input
                    type="text"
                    value={editCompanyForm.currency || 'ETB'}
                    onChange={(e) => setEditCompanyForm({ ...editCompanyForm, currency: e.target.value })}
                    className="w-full px-3 py-2 text-xs border border-slate-200 rounded-xl focus:ring-2 focus:ring-blue-500 focus:outline-none"
                  />
                </div>
                <div>
                  <label className="text-xs font-bold text-slate-700 block mb-1">Tax Rate (%)</label>
                  <input
                    type="number"
                    value={editCompanyForm.taxRate ?? 15}
                    onChange={(e) => setEditCompanyForm({ ...editCompanyForm, taxRate: e.target.value })}
                    className="w-full px-3 py-2 text-xs border border-slate-200 rounded-xl focus:ring-2 focus:ring-blue-500 focus:outline-none"
                  />
                </div>
                <div>
                  <label className="text-xs font-bold text-slate-700 block mb-1">Max Users</label>
                  <input
                    type="number"
                    value={editCompanyForm.maxUsers || 50}
                    onChange={(e) => setEditCompanyForm({ ...editCompanyForm, maxUsers: e.target.value })}
                    className="w-full px-3 py-2 text-xs border border-slate-200 rounded-xl focus:ring-2 focus:ring-blue-500 focus:outline-none"
                  />
                </div>
              </div>

              <div>
                <label className="text-xs font-bold text-slate-700 block mb-1">Developer Access Note</label>
                <input
                  type="text"
                  value={editCompanyForm.accessNotes || ''}
                  onChange={(e) => setEditCompanyForm({ ...editCompanyForm, accessNotes: e.target.value })}
                  placeholder="e.g. Standard production license"
                  className="w-full px-3 py-2 text-xs border border-slate-200 rounded-xl focus:ring-2 focus:ring-blue-500 focus:outline-none"
                />
              </div>

              <div className="pt-4 flex justify-end gap-2 border-t border-slate-100">
                <button
                  type="button"
                  onClick={() => setShowEditCompanyModal(false)}
                  className="px-4 py-2 text-xs font-bold rounded-xl bg-slate-100 text-slate-700 hover:bg-slate-200"
                >
                  Cancel
                </button>
                <button
                  type="submit"
                  disabled={actionLoading}
                  className="px-5 py-2 text-xs font-bold rounded-xl bg-blue-600 hover:bg-blue-700 text-white shadow-md"
                >
                  {actionLoading ? 'Saving...' : 'Save Company Details'}
                </button>
              </div>
            </form>
          </div>
        </div>
      )}

      {/* ══════════════ LICENSE BILLING & EXTENSION MODAL ══════════════ */}
      {showLicenseModal && licenseTargetCompany && (
        <div className="fixed inset-0 bg-slate-900/50 backdrop-blur-sm z-50 flex items-center justify-center p-4">
          <div className="bg-white rounded-2xl shadow-2xl border border-slate-200 w-full max-w-xl max-h-[90vh] overflow-y-auto p-5 space-y-4 text-xs">
            <div className="flex items-center justify-between border-b border-slate-100 pb-3">
              <div>
                <h3 className="text-sm font-bold text-slate-900 flex items-center gap-2">
                  <Receipt size={16} className="text-emerald-600" />
                  License Billing &amp; Extension — {licenseTargetCompany.name}
                </h3>
                <p className="text-[11px] text-slate-500 mt-0.5">
                  Check expiry date, create renewal bill &amp; verification key, or lengthen license immediately.
                </p>
              </div>
              <button
                type="button"
                onClick={() => setShowLicenseModal(false)}
                className="p-1.5 rounded-lg text-slate-400 hover:text-slate-700 hover:bg-slate-100"
              >
                <X size={16} />
              </button>
            </div>

            <div className="grid grid-cols-3 gap-2 rounded-xl border border-slate-200 bg-slate-50 p-3">
              <div>
                <span className="text-[10px] font-bold text-slate-500 uppercase block">Plan</span>
                <span className="font-bold text-slate-900">
                  {licenseTargetCompany.licenseStatus?.isFreeTrial ? 'Free Trial' : 'Paid License'}
                </span>
              </div>
              <div>
                <span className="text-[10px] font-bold text-slate-500 uppercase block">Current Expiry Date</span>
                <span className={`font-bold ${licenseTargetCompany.licenseStatus?.isExpired ? 'text-rose-600' : 'text-slate-900'}`}>
                  {licenseTargetCompany.trialExpiresAt
                    ? new Date(licenseTargetCompany.trialExpiresAt).toLocaleDateString('en-US', { month: 'short', day: 'numeric', year: 'numeric' })
                    : 'No Expiry'}
                </span>
              </div>
              <div>
                <span className="text-[10px] font-bold text-slate-500 uppercase block">Status</span>
                <span className={`font-bold ${licenseTargetCompany.licenseStatus?.isExpired ? 'text-rose-600' : 'text-emerald-700'}`}>
                  {licenseTargetCompany.licenseStatus?.isExpired
                    ? 'Expired'
                    : licenseTargetCompany.licenseStatus?.isFreeTrial
                      ? `${licenseTargetCompany.licenseStatus.daysLeft}d left`
                      : 'Active Paid'}
                </span>
              </div>
            </div>

            <div>
              <span className="text-[11px] font-bold text-slate-700 block mb-1.5">Quick Lengthen / Extend License</span>
              <div className="flex flex-wrap gap-1.5">
                {[
                  { label: '+5 Days Trial', licenseType: 'free_trial', extensionDays: 5 },
                  { label: '+15 Days Trial', licenseType: 'free_trial', extensionDays: 15 },
                  { label: '+30 Days Paid', licenseType: 'paid', extensionDays: 30 },
                  { label: '+90 Days Paid', licenseType: 'paid', extensionDays: 90 },
                  { label: '+1 Year Paid', licenseType: 'paid', extensionDays: 365 },
                  { label: 'Paid Full (Unlimited)', licenseType: 'paid', extensionDays: 0 },
                ].map((opt) => (
                  <button
                    key={opt.label}
                    type="button"
                    disabled={actionLoading}
                    onClick={() => handleVerifyExtendLicense({ ...licenseForm, licenseType: opt.licenseType, extensionDays: opt.extensionDays })}
                    className="px-2.5 py-1.5 rounded-lg border border-emerald-200 bg-emerald-50 hover:bg-emerald-600 hover:text-white text-emerald-800 font-bold text-[11px] transition"
                  >
                    {opt.label}
                  </button>
                ))}
              </div>
            </div>

            <div className="grid grid-cols-2 gap-3 pt-2 border-t border-slate-100">
              <div>
                <label className="text-[11px] font-bold text-slate-700 block mb-1">Target Plan</label>
                <select
                  value={licenseForm.licenseType}
                  onChange={(e) => setLicenseForm((f) => ({ ...f, licenseType: e.target.value }))}
                  className="w-full px-3 py-2 border border-slate-200 rounded-xl bg-white text-xs"
                >
                  <option value="free_trial">Free Trial Extension</option>
                  <option value="paid">Paid License</option>
                  <option value="unlimited">Unlimited</option>
                </select>
              </div>
              <div>
                <label className="text-[11px] font-bold text-slate-700 block mb-1">Extension Days (0 = Permanent)</label>
                <input
                  type="number"
                  min={0}
                  value={licenseForm.extensionDays}
                  onChange={(e) => setLicenseForm((f) => ({ ...f, extensionDays: e.target.value }))}
                  className="w-full px-3 py-2 border border-slate-200 rounded-xl text-xs"
                />
              </div>
              <div>
                <label className="text-[11px] font-bold text-slate-700 block mb-1">Bill Amount (ETB)</label>
                <input
                  type="number"
                  min={0}
                  value={licenseForm.amount}
                  onChange={(e) => setLicenseForm((f) => ({ ...f, amount: e.target.value }))}
                  className="w-full px-3 py-2 border border-slate-200 rounded-xl text-xs"
                />
              </div>
              <div>
                <label className="text-[11px] font-bold text-slate-700 block mb-1">Payment Ref / Method</label>
                <input
                  type="text"
                  value={licenseForm.paymentReference}
                  onChange={(e) => setLicenseForm((f) => ({ ...f, paymentReference: e.target.value }))}
                  placeholder="e.g. Telebirr #TX1234"
                  className="w-full px-3 py-2 border border-slate-200 rounded-xl text-xs"
                />
              </div>
            </div>

            {licenseForm.verificationCode && (
              <div className="rounded-xl border border-indigo-200 bg-indigo-50 px-3 py-2 flex items-center justify-between">
                <span className="font-semibold text-indigo-800">Issued Verification Code:</span>
                <code className="font-mono font-black text-indigo-900 bg-white px-2.5 py-0.5 rounded border border-indigo-200">
                  {licenseForm.verificationCode}
                </code>
              </div>
            )}

            <div className="flex flex-wrap justify-between gap-2 pt-2 border-t border-slate-100">
              <button
                type="button"
                onClick={handleGenerateLicenseBill}
                disabled={actionLoading}
                className="inline-flex items-center gap-1.5 px-4 py-2 rounded-xl bg-indigo-600 hover:bg-indigo-700 text-white font-bold text-xs disabled:opacity-50"
              >
                <Receipt size={13} />
                <span>Create Bill &amp; Verification Key</span>
              </button>
              <button
                type="button"
                onClick={() => handleVerifyExtendLicense()}
                disabled={actionLoading}
                className="inline-flex items-center gap-1.5 px-4 py-2 rounded-xl bg-emerald-600 hover:bg-emerald-700 text-white font-bold text-xs disabled:opacity-50"
              >
                <CheckCircle2 size={13} />
                <span>Verify &amp; Lengthen Now</span>
              </button>
            </div>

            {Array.isArray(licenseTargetCompany.licensePaymentHistory) && licenseTargetCompany.licensePaymentHistory.length > 0 && (
              <div className="pt-2 border-t border-slate-100 space-y-1.5">
                <span className="text-[11px] font-bold text-slate-700 block">Recent License Bills &amp; Verifications</span>
                <div className="max-h-40 overflow-y-auto space-y-1.5">
                  {licenseTargetCompany.licensePaymentHistory.slice(0, 6).map((b, i) => (
                    <div key={b.billNo || i} className="flex items-center justify-between rounded-lg border border-slate-200 bg-slate-50 px-2.5 py-1.5 text-[11px]">
                      <div>
                        <span className="font-mono font-bold text-slate-800">{b.billNo}</span>{' '}
                        <span className="text-slate-600">· {b.planLabel}</span>
                        {b.paymentReference && <span className="text-slate-400"> · Ref: {b.paymentReference}</span>}
                      </div>
                      <div className="flex items-center gap-1.5">
                        <span className={`px-2 py-0.5 rounded-full text-[10px] font-bold ${b.status === 'verified' ? 'bg-emerald-100 text-emerald-700' : 'bg-amber-100 text-amber-800'}`}>
                          {b.status}
                        </span>
                        {b.status === 'pending' && (
                          <button
                            type="button"
                            onClick={() => handleVerifyExtendLicense({ billNo: b.billNo, extensionDays: b.extensionDays, licenseType: b.licenseType, amount: b.amount })}
                            className="px-2 py-0.5 rounded bg-emerald-600 text-white font-bold text-[10px]"
                          >
                            Verify
                          </button>
                        )}
                      </div>
                    </div>
                  ))}
                </div>
              </div>
            )}
          </div>
        </div>
      )}
    </div>
  );
}
