import React, { useState, useEffect, useRef, useCallback, useMemo } from 'react';
import SearchableSelect from '../components/common/SearchableSelect';
import { useSearchParams, Link } from 'react-router-dom';
import {
  User,
  Shield,
  Building,
  KeyRound,
  CheckCircle2,
  AlertCircle,
  Save,
  Lock,
  Mail,
  Phone,
  MapPin,
  Coins,
  BadgeAlert,
  Sparkles,
  Layers,
  Check,
  Camera,
  Upload,
  Trash2,
  Clock,
  Send,
  Building2,
  FileBadge2,
  Globe,
  Percent,
  Palette,
  Printer,
  QrCode,
  ExternalLink,
  Copy,
  Plus,
  RotateCcw,
  Receipt,
  FileText,
  ChevronDown,
  ChevronRight,
  ChevronUp,
  SlidersHorizontal,
  Sliders,
  DollarSign,
  Activity,
  BarChart3,
  Users,
  Search,
  Filter,
  CheckSquare,
  Square,
  AlertTriangle,
  UserX,
  Pencil,
  MoreVertical,
  Loader2,
  Eye,
  EyeOff,
  RefreshCw,
  Webhook,
  Server,
  Database,
} from 'lucide-react';
import api from '../api/axios';
import {
  sanitizeTinInput,
  sanitizePhoneInput,
  validateTinNumber,
  validatePhoneNumber,
} from '../utils/validators';
import { useAuth } from '../context/AuthContext';
import { useThemeSidebar, THEMES } from '../context/ThemeSidebarContext';
import { useSessionTimeout, TIMEOUT_OPTIONS } from '../context/SessionTimeoutContext';
import Card from '../components/ui/Card';
import Button from '../components/ui/Button';
import SidebarThemeSettings from '../components/admin/SidebarThemeSettings';
import ModuleManagement from '../components/admin/ModuleManagement';
import useLiveSync from '../hooks/useLiveSync';

const CAPABILITIES = [
  { key: 'recordGoods', label: 'Record Goods Receiving (Cash/Credit GRV)' },
  { key: 'checkReview', label: 'Check & Review Transactions (Stage 1)' },
  { key: 'approveGoods', label: 'Approve Goods & Vouchers (Stage 2)' },
  { key: 'postLedger', label: 'Post Documents to Ledger (Final Stage)' },
  { key: 'voidTransactions', label: 'Void / Reverse Transactions' },
  { key: 'viewReports', label: 'View Financial & Valuation Reports' },
  { key: 'manageAccounts', label: 'Manage Staff Accounts & Passwords' },
];

const MATRIX_ROLES = [
  { key: 'storekeeper', label: 'Storekeeper' },
  { key: 'cashier', label: 'Cashier' },
  { key: 'manager', label: 'Manager' },
  { key: 'admin', label: 'Admin' },
];

const DEFAULT_CAPABILITY_DEFAULTS = {
  recordGoods: { storekeeper: true, cashier: true, waiter: false, supervisor: true, manager: true, admin: true },
  checkReview: { storekeeper: false, cashier: true, waiter: false, supervisor: true, manager: true, admin: true },
  approveGoods: { storekeeper: false, cashier: false, waiter: false, supervisor: false, manager: false, admin: true },
  postLedger: { storekeeper: false, cashier: true, waiter: false, supervisor: true, manager: true, admin: true },
  voidTransactions: { storekeeper: false, cashier: false, waiter: false, supervisor: false, manager: false, admin: true },
  viewReports: { storekeeper: false, cashier: false, waiter: false, supervisor: true, manager: true, admin: true },
  manageAccounts: { storekeeper: false, cashier: false, waiter: false, supervisor: false, manager: false, admin: true },
};

export const SIDEBAR_NAV_ITEMS = [
  {
    key: 'dashboard',
    label: 'Dashboard',
    section: 'MAIN',
    route: '/',
    navKey: 'dashboard',
    desc: 'View executive inventory summary, financial KPIs, charts & recent stock activity',
    aliases: ['dashboard'],
    childrenKeys: ['dashboard'],
  },
  {
    key: 'allIds',
    label: "All ID's",
    section: 'MAIN',
    route: 'Sidebar Menu',
    navKey: 'allIds',
    isGroup: true,
    desc: 'Master registry directory for Items catalogue, Employees & Suppliers',
    children: [
      {
        key: 'materials',
        label: 'Items',
        route: '/materials',
        aliases: ['items', 'raw_materials', 'rawMaterials'],
        fallbacks: ['allIds'],
        desc: 'View, create, edit, and manage stock items & master catalogue',
      },
      {
        key: 'products',
        label: 'Products',
        route: '/products',
        aliases: [],
        fallbacks: ['allIds'],
        desc: 'View, create, edit, and manage finished products & selling prices',
      },
      {
        key: 'employees',
        label: 'Employees',
        route: '/employees',
        aliases: [],
        fallbacks: ['staffAccounts', 'allIds'],
        desc: 'View and manage company staff & employee directory profiles',
      },
      {
        key: 'suppliers',
        label: 'Suppliers',
        route: '/suppliers',
        aliases: [],
        fallbacks: ['allIds'],
        desc: 'Create, update, and manage vendor/supplier accounts & contacts',
      },
    ],
    childrenKeys: ['allIds', 'materials', 'items', 'raw_materials', 'rawMaterials', 'products', 'employees', 'suppliers'],
  },
  {
    key: 'analytics',
    label: 'Analytics & P&L',
    section: 'MAIN',
    route: '/analytics',
    navKey: 'analytics',
    aliases: ['analytics_pnl', 'finance', 'overhead_expenses', 'expenses'],
    desc: 'View Profit & Loss statements, revenue vs. expense trends & financial indicators',
    childrenKeys: ['analytics', 'analytics_pnl', 'finance', 'overhead_expenses', 'expenses'],
  },
  {
    key: 'storeOps',
    label: 'Stock Management System',
    section: 'OPERATIONS',
    route: 'Sidebar Menu',
    navKey: 'storeOps',
    isGroup: true,
    desc: 'Warehouse goods receiving (GRV), stock adjustments, sales import & voucher reports',
    children: [
      {
        key: 'movements_cash_grv',
        label: 'Cash Goods Receiving Voucher',
        route: '/transactions/cash-grv',
        aliases: [],
        fallbacks: ['purchases', 'storeOps'],
        desc: 'Create and process Cash GRV inbound stock receiving vouchers',
      },
      {
        key: 'movements_credit_grv',
        label: 'Credit Goods Receiving Voucher',
        route: '/transactions/credit-grv',
        aliases: [],
        fallbacks: ['purchases', 'storeOps'],
        desc: 'Create and process Credit GRV supplier invoice stock receipts',
      },
      {
        key: 'movements_neg_adj',
        label: 'Negative Stock Adjustment Voucher',
        route: '/transactions/neg-adjustment',
        aliases: [],
        fallbacks: ['stockMovements', 'storeOps'],
        desc: 'Record downward stock adjustments, write-offs, or shrinkage deductions',
      },
      {
        key: 'movements_pos_adj',
        label: 'Positive Stock Adjustment Voucher',
        route: '/transactions/pos-adjustment',
        aliases: [],
        fallbacks: ['stockMovements', 'storeOps'],
        desc: 'Record upward stock adjustments and inventory surplus additions',
      },
      {
        key: 'movements_sales_import',
        label: 'Import Sales Report',
        route: '/sales-import',
        aliases: [],
        fallbacks: ['stockMovements', 'storeOps'],
        desc: 'Upload and import external sales spreadsheets into stock balances',
      },
      {
        key: 'stockManagementVoucherReportUnderStoreOps',
        label: 'Stock Management Voucher Report',
        route: '/sub-system/stock-management-voucher-report',
        aliases: ['stockManagementVoucherReport'],
        fallbacks: ['stockMovements', 'storeOps'],
        desc: 'View, filter, approve, and print Stock Management Voucher reports',
      },
    ],
    childrenKeys: [
      'storeOps',
      'stock_operations',
      'purchases',
      'purchases_grv',
      'movements_cash_grv',
      'movements_credit_grv',
      'movements_neg_adj',
      'movements_pos_adj',
      'stockMovements',
      'stock_movements',
      'movements_sales_import',
      'stockManagementVoucherReportUnderStoreOps',
      'stockManagementVoucherReport',
    ],
  },
  {
    key: 'salesMarketing',
    label: 'Sales and Marketing MS',
    section: 'OPERATIONS',
    route: 'Sidebar Menu',
    navKey: 'salesMarketing',
    isGroup: true,
    desc: 'Point-of-sale customer checkout for direct Cash Sales and Credit Sales',
    children: [
      {
        key: 'sales_cash',
        label: 'Cash Sales',
        route: '/sales/cash',
        aliases: ['cashSales'],
        fallbacks: ['salesMarketing'],
        desc: 'Create, save, and print Cash Sales (CSV) customer invoices',
      },
      {
        key: 'sales_credit',
        label: 'Credit Sales',
        route: '/sales/credit',
        aliases: ['creditSales'],
        fallbacks: ['salesMarketing'],
        desc: 'Create, save, and track Credit Sales (CrSV) customer receivables',
      },
    ],
    childrenKeys: ['salesMarketing', 'sales_cash', 'cashSales', 'sales_credit', 'creditSales'],
  },
  {
    key: 'subSystem',
    label: 'Sub System',
    section: 'OPERATIONS',
    route: 'Sidebar Menu',
    navKey: 'subSystem',
    isGroup: true,
    desc: 'Subsystem workflows under Sales and Marketing Management System',
    children: [
      {
        key: 'subsystem_sales_marketing',
        label: 'Sales and Marketing Management System',
        route: 'Sub-Menu Group',
        isGroup: true,
        aliases: [],
        fallbacks: ['subSystem', 'salesMarketing'],
        desc: 'Subsystem workbench for sales vouchers, zeroing, closing, security & routes',
        children: [
          {
            key: 'subsystem_cash_sales',
            label: 'Cash Sales Voucher',
            route: '/sub-system/sales-marketing/cash-sales',
            aliases: [],
            fallbacks: ['subsystem_sales_marketing', 'subSystem', 'cashSales', 'salesMarketing'],
            desc: 'Process, review, approve & print subsystem Cash Sales Vouchers',
          },
          {
            key: 'subsystem_credit_sales',
            label: 'Credit Sales Voucher',
            route: '/sub-system/sales-marketing/credit-sales',
            aliases: [],
            fallbacks: ['subsystem_sales_marketing', 'subSystem', 'creditSales', 'salesMarketing'],
            desc: 'Process, review, approve & track subsystem Credit Sales Vouchers',
          },
          {
            key: 'subsystem_zeroing_voucher',
            label: 'Zeroing Voucher',
            route: '/sub-system/sales-marketing/zeroing-voucher',
            aliases: [],
            fallbacks: ['subsystem_sales_marketing', 'subSystem', 'salesMarketing'],
            desc: 'Create and reconcile route/shift Zeroing Vouchers',
          },
          {
            key: 'subsystem_security_report',
            label: 'Security Report',
            route: '/sub-system/sales-marketing/security-report',
            aliases: [],
            fallbacks: ['subsystem_sales_marketing', 'subSystem', 'salesMarketing'],
            desc: 'Inspect subsystem security alerts, edits & audit activity report',
          },
          {
            key: 'subsystem_sales_closing',
            label: 'Sales Closing',
            route: '/sub-system/sales-marketing/sales-closing',
            aliases: [],
            fallbacks: ['subsystem_sales_marketing', 'subSystem', 'salesMarketing'],
            desc: 'Perform daily end-of-day Cash & Credit Sales Closing reconciliation',
          },
          {
            key: 'subsystem_sales_route_mapping',
            label: 'Sales Route Mapping',
            route: '/sub-system/sales-marketing/sales-route-mapping',
            aliases: [],
            fallbacks: ['subsystem_sales_marketing', 'subSystem', 'salesMarketing'],
            desc: 'Assign and manage customer territories & delivery route mappings',
          },
        ],
      },
    ],
    childrenKeys: [
      'subSystem',
      'subsystem',
      'subsystem_sales_marketing',
      'subsystem_captain_order',
      'subsystem_cash_sales',
      'subsystem_credit_sales',
      'subsystem_pos_ordering',
      'subsystem_zeroing_voucher',
      'subsystem_security_report',
      'subsystem_sales_closing',
      'subsystem_sales_route_mapping',
    ],
  },
  {
    key: 'reports',
    label: 'Reports',
    section: 'OPERATIONS',
    route: 'Sidebar Menu',
    navKey: 'reports',
    isGroup: true,
    desc: 'View, filter, print, and export stock balances, BinCard & voucher audit reports',
    children: [
      {
        key: 'report_summary',
        label: 'Overview',
        route: '/reports/summary',
        aliases: [],
        fallbacks: ['reports', 'reports_analytics'],
        desc: 'View overall stock valuation and transaction summary report',
      },
      {
        key: 'report_balance',
        label: 'Stock Balance Report',
        route: '/reports/stock-balance',
        aliases: [],
        fallbacks: ['reports', 'reports_analytics'],
        desc: 'Run Stock Only, BinCard Summary, BinCard, Expiry, ABC & Dead Item reports',
      },
      {
        key: 'report_daily',
        label: 'Daily Report',
        route: '/reports/daily',
        aliases: [],
        fallbacks: ['reports', 'reports_analytics'],
        desc: 'View daily chronological stock movement & voucher activity report',
      },
      {
        key: 'report_cash_grv',
        label: 'Cash GRV Report',
        route: '/reports/cash-grv',
        aliases: [],
        fallbacks: ['reports', 'reports_analytics'],
        desc: 'Audit Cash Goods Receiving Voucher purchases & line values',
      },
      {
        key: 'report_credit_grv',
        label: 'Credit GRV Report',
        route: '/reports/credit-grv',
        aliases: [],
        fallbacks: ['reports', 'reports_analytics'],
        desc: 'Audit Credit Goods Receiving Voucher invoices & supplier balances',
      },
      {
        key: 'report_pos_adj',
        label: '+ve Adjustment Report',
        route: '/reports/pos-adjustment',
        aliases: [],
        fallbacks: ['reports', 'reports_analytics'],
        desc: 'View Positive Stock Adjustment voucher history & valuation',
      },
      {
        key: 'report_neg_adj',
        label: '−ve Adjustment Report',
        route: '/reports/neg-adjustment',
        aliases: [],
        fallbacks: ['reports', 'reports_analytics'],
        desc: 'View Negative Stock Adjustment & write-off audit history',
      },
      {
        key: 'report_levels',
        label: 'Stock Levels',
        route: '/reports/stock-levels',
        aliases: [],
        fallbacks: ['reports', 'reports_analytics'],
        desc: 'Monitor current stock quantities against minimum & reorder thresholds',
      },
      {
        key: 'report_purchases',
        label: 'Purchase History',
        route: '/reports/purchases',
        aliases: [],
        fallbacks: ['reports', 'reports_analytics'],
        desc: 'Review historical GRV purchases & supplier cost history',
      },
    ],
    childrenKeys: [
      'reports',
      'reports_analytics',
      'report_summary',
      'report_balance',
      'report_daily',
      'report_cash_grv',
      'report_credit_grv',
      'report_pos_adj',
      'report_neg_adj',
      'report_levels',
      'report_purchases',
    ],
  },
  {
    key: 'dev_console',
    label: 'Developer Console',
    section: 'PLATFORM_OWNER',
    route: '/developer-console',
    navKey: 'dev_console',
    developerOnly: true,
    aliases: [],
    desc: 'Platform Owner workspace (System Developer role only)',
    childrenKeys: ['dev_console'],
  },
  {
    key: 'staffAccounts',
    label: 'Staff Accounts',
    section: 'ADMIN',
    route: '/users',
    navKey: 'staffAccounts',
    aliases: ['staff', 'staff_accounts', 'users'],
    desc: 'Create user logins, assign roles, reset passwords & activate/deactivate staff',
    childrenKeys: ['staffAccounts', 'staff', 'staff_accounts', 'users'],
  },
  {
    key: 'settings',
    label: 'Settings & Studio',
    section: 'ADMIN',
    route: '/settings',
    navKey: 'settings',
    aliases: ['system_settings'],
    desc: 'Configure Role Privileges, Company Profile, Order Printers & System Settings',
    childrenKeys: ['settings', 'system_settings'],
  },
  {
    key: 'erpIntegrations',
    label: 'ERP Integrations',
    section: 'ADMIN',
    route: '/erp-integrations',
    navKey: 'erpIntegrations',
    aliases: [],
    fallbacks: ['settings'],
    adminDeveloperOnly: true,
    desc: 'Manage REST API keys, webhooks & external ERP connectors (Admin & Developer only)',
    childrenKeys: ['erpIntegrations'],
  },
  {
    key: 'recycleBin',
    label: 'Recycle Bin',
    section: 'ADMIN',
    route: '/recycle-bin',
    navKey: 'recycleBin',
    aliases: ['recycle_bin'],
    desc: 'Inspect and restore soft-deleted items, records & transaction history',
    childrenKeys: ['recycleBin', 'recycle_bin'],
  },
];

export const MAIN_SIDEBAR_NAV_ITEMS = SIDEBAR_NAV_ITEMS;

const SECTION_META = {
  MAIN: { title: 'MAIN', subtitle: 'Executive overview, registries & financial analysis' },
  OPERATIONS: { title: 'OPERATIONS', subtitle: 'Daily warehouse, sales, subsystem & report tasks' },
  PLATFORM_OWNER: { title: 'PLATFORM OWNER', subtitle: 'System developer / owner console' },
  ADMIN: { title: 'ADMIN & SYSTEM', subtitle: 'User management, integrations, vault & configuration' },
};

const SIDEBAR_NODE_INDEX = {};
const buildSidebarIndex = (nodes, parentKeys = []) => {
  nodes.forEach((node) => {
    const descendantNodes = [];
    const collectDesc = (children) => {
      (children || []).forEach((child) => {
        descendantNodes.push(child);
        if (child.children) collectDesc(child.children);
      });
    };
    collectDesc(node.children);
    const leafNodes = descendantNodes.filter((d) => !d.children || d.children.length === 0);
    SIDEBAR_NODE_INDEX[node.key] = {
      node,
      parentKeys,
      descendantNodes,
      leafNodes,
    };
    if (node.children) {
      buildSidebarIndex(node.children, [...parentKeys, node.key]);
    }
  });
};
buildSidebarIndex(SIDEBAR_NAV_ITEMS);

const getAllNavGroupKeys = () => {
  const map = {};
  Object.values(SIDEBAR_NODE_INDEX).forEach(({ node }) => {
    if (node.children && node.children.length > 0) {
      map[node.key] = true;
    }
  });
  return map;
};

const nodeMatchesQuery = (node, query) => {
  if (!query) return true;
  if (
    node.label.toLowerCase().includes(query) ||
    node.key.toLowerCase().includes(query) ||
    (node.desc && node.desc.toLowerCase().includes(query)) ||
    (node.route && node.route.toLowerCase().includes(query))
  ) {
    return true;
  }
  return Array.isArray(node.children) && node.children.some((c) => nodeMatchesQuery(c, query));
};

const flattenSidebarRows = (items, expandedMap, rawQuery = '') => {
  const query = rawQuery.toLowerCase().trim();
  const rows = [];
  let lastSection = null;

  const pushNode = (node, depth, parentKeys) => {
    const isGroup = Array.isArray(node.children) && node.children.length > 0;
    const isExpanded = query ? true : expandedMap[node.key] !== false;
    const meta = SIDEBAR_NODE_INDEX[node.key];
    rows.push({
      type: 'node',
      node,
      depth,
      parentKeys,
      isGroup,
      isExpanded,
      leafNodes: meta?.leafNodes || [],
    });
    if (isGroup && isExpanded) {
      node.children.forEach((child) => {
        if (!query || nodeMatchesQuery(child, query)) {
          pushNode(child, depth + 1, [...parentKeys, node.key]);
        }
      });
    }
  };

  items.forEach((item) => {
    if (query && !nodeMatchesQuery(item, query)) return;
    const secKey = item.section || 'MAIN';
    if (secKey !== lastSection) {
      lastSection = secKey;
      rows.push({
        type: 'section',
        sectionKey: secKey,
        meta: SECTION_META[secKey] || { title: secKey, subtitle: '' },
      });
    }
    pushNode(item, 0, []);
  });

  return rows;
};

export const MAIN_MENU_CONTROLLED_SUBMENUS = SIDEBAR_NAV_ITEMS.reduce((acc, item) => {
  const meta = SIDEBAR_NODE_INDEX[item.key];
  const allDescKeys = (meta?.descendantNodes || []).flatMap((d) => [d.key, ...(d.aliases || [])]);
  acc[item.key] = Array.from(new Set([...(item.childrenKeys || []), ...allDescKeys]));
  return acc;
}, {});

export const SCREENSHOT_NAV_DEFAULTS = {
  dashboard: { storekeeper: true, cashier: true, waiter: false, supervisor: true, manager: true, admin: true },
  allIds: { storekeeper: true, cashier: true, waiter: false, supervisor: true, manager: true, admin: true },
  analytics: { storekeeper: false, cashier: false, waiter: false, supervisor: false, manager: true, admin: true },
  storeOps: { storekeeper: true, cashier: true, waiter: false, supervisor: true, manager: true, admin: true },
  salesMarketing: { storekeeper: true, cashier: true, waiter: true, supervisor: true, manager: true, admin: true },
  subSystem: { storekeeper: true, cashier: true, waiter: true, supervisor: true, manager: true, admin: true },
  reports: { storekeeper: false, cashier: true, waiter: false, supervisor: true, manager: true, admin: true },
  staffAccounts: { storekeeper: false, cashier: false, waiter: false, supervisor: false, manager: false, admin: true },
  settings: { storekeeper: false, cashier: false, waiter: false, supervisor: false, manager: false, admin: true },
  erpIntegrations: { storekeeper: false, cashier: false, waiter: false, supervisor: false, manager: false, admin: true },
  recycleBin: { storekeeper: false, cashier: false, waiter: false, supervisor: false, manager: false, admin: true },
};

export const CRUD_ACTIONS = [
  { key: 'view', label: 'VIEW', color: 'text-emerald-600', bg: 'bg-emerald-50/60', dot: 'bg-emerald-500', desc: 'Permission to view and read records' },
  { key: 'create', label: 'CREATE', color: 'text-blue-600', bg: 'bg-blue-50/60', dot: 'bg-blue-600', desc: 'Permission to add new records' },
  { key: 'edit', label: 'EDIT', color: 'text-amber-500', bg: 'bg-amber-50/60', dot: 'bg-amber-500', desc: 'Permission to update and modify existing records' },
  { key: 'delete', label: 'DELETE', color: 'text-red-600', bg: 'bg-red-50/60', dot: 'bg-red-600', desc: 'Permission to delete records' },
  { key: 'approve', label: 'APPROVE', color: 'text-purple-600', bg: 'bg-purple-50/60', dot: 'bg-purple-600', desc: 'Permission to approve pending records, requests, or transactions' },
  { key: 'reject', label: 'REJECT', color: 'text-rose-800', bg: 'bg-rose-50/60', dot: 'bg-rose-800', desc: 'Permission to reject submitted records, requests, or transactions' },
  { key: 'export', label: 'PRINT / EXPORT', color: 'text-slate-600', bg: 'bg-slate-50/80', dot: 'bg-slate-500', desc: 'Permission to print reports and export data' },
];

export const CRUD_MODULE_ROWS = [
  { key: 'raw_materials', label: 'Raw Materials', alias: 'items', desc: 'Stock items, inventory units & master catalogue' },
  { key: 'products', label: 'Products', alias: 'products', desc: 'Finished goods, sales menu items & recipes' },
  { key: 'suppliers', label: 'Suppliers', alias: 'suppliers', desc: 'Vendor records, contracts & contact directory' },
  { key: 'overhead_expenses', label: 'Overhead Expenses', alias: 'expenses', desc: 'Operating expenses, utility vouchers & payments' },
  { key: 'stock_movements', label: 'Stock Movements', alias: 'stockMovements', desc: 'Stock transfers, adjustments & SIV vouchers' },
  { key: 'purchases', label: 'Purchases / GRV', alias: 'purchases_grv', desc: 'Goods Receiving Vouchers, invoices & purchase orders' },
  { key: 'employees', label: 'Employees', alias: 'staffAccounts', desc: 'Staff directory, permissions & login accounts' },
];

export const CRUD_SCREENSHOT_DEFAULTS = {
  raw_materials: {
    view: { storekeeper: true, cashier: true, waiter: false, supervisor: true, manager: true, admin: true },
    create: { storekeeper: true, cashier: false, waiter: false, supervisor: true, manager: true, admin: true },
    edit: { storekeeper: false, cashier: false, waiter: false, supervisor: true, manager: true, admin: true },
    delete: { storekeeper: false, cashier: false, waiter: false, supervisor: false, manager: false, admin: true },
    approve: { storekeeper: false, cashier: false, waiter: false, supervisor: false, manager: true, admin: true },
    reject: { storekeeper: false, cashier: false, waiter: false, supervisor: false, manager: true, admin: true },
    export: { storekeeper: true, cashier: true, waiter: false, supervisor: true, manager: true, admin: true },
  },
  products: {
    view: { storekeeper: true, cashier: true, waiter: true, supervisor: true, manager: true, admin: true },
    create: { storekeeper: false, cashier: false, waiter: false, supervisor: true, manager: true, admin: true },
    edit: { storekeeper: false, cashier: false, waiter: false, supervisor: true, manager: true, admin: true },
    delete: { storekeeper: false, cashier: false, waiter: false, supervisor: false, manager: false, admin: true },
    approve: { storekeeper: false, cashier: false, waiter: false, supervisor: false, manager: true, admin: true },
    reject: { storekeeper: false, cashier: false, waiter: false, supervisor: false, manager: true, admin: true },
    export: { storekeeper: true, cashier: true, waiter: false, supervisor: true, manager: true, admin: true },
  },
  suppliers: {
    view: { storekeeper: true, cashier: true, waiter: false, supervisor: true, manager: true, admin: true },
    create: { storekeeper: false, cashier: false, waiter: false, supervisor: false, manager: true, admin: true },
    edit: { storekeeper: false, cashier: false, waiter: false, supervisor: false, manager: true, admin: true },
    delete: { storekeeper: false, cashier: false, waiter: false, supervisor: false, manager: false, admin: true },
    approve: { storekeeper: false, cashier: false, waiter: false, supervisor: false, manager: true, admin: true },
    reject: { storekeeper: false, cashier: false, waiter: false, supervisor: false, manager: true, admin: true },
    export: { storekeeper: false, cashier: false, waiter: false, supervisor: true, manager: true, admin: true },
  },
  overhead_expenses: {
    view: { storekeeper: true, cashier: false, waiter: false, supervisor: true, manager: true, admin: true },
    create: { storekeeper: false, cashier: false, waiter: false, supervisor: true, manager: true, admin: true },
    edit: { storekeeper: false, cashier: false, waiter: false, supervisor: true, manager: true, admin: true },
    delete: { storekeeper: false, cashier: false, waiter: false, supervisor: false, manager: false, admin: true },
    approve: { storekeeper: false, cashier: false, waiter: false, supervisor: false, manager: true, admin: true },
    reject: { storekeeper: false, cashier: false, waiter: false, supervisor: false, manager: true, admin: true },
    export: { storekeeper: false, cashier: false, waiter: false, supervisor: true, manager: true, admin: true },
  },
  stock_movements: {
    view: { storekeeper: true, cashier: true, waiter: false, supervisor: true, manager: true, admin: true },
    create: { storekeeper: true, cashier: false, waiter: false, supervisor: true, manager: true, admin: true },
    edit: { storekeeper: false, cashier: false, waiter: false, supervisor: true, manager: true, admin: true },
    delete: { storekeeper: false, cashier: false, waiter: false, supervisor: false, manager: false, admin: true },
    approve: { storekeeper: false, cashier: false, waiter: false, supervisor: true, manager: true, admin: true },
    reject: { storekeeper: false, cashier: false, waiter: false, supervisor: true, manager: true, admin: true },
    export: { storekeeper: true, cashier: true, waiter: false, supervisor: true, manager: true, admin: true },
  },
  purchases: {
    view: { storekeeper: true, cashier: true, waiter: false, supervisor: true, manager: true, admin: true },
    create: { storekeeper: true, cashier: false, waiter: false, supervisor: true, manager: true, admin: true },
    edit: { storekeeper: false, cashier: false, waiter: false, supervisor: true, manager: true, admin: true },
    delete: { storekeeper: false, cashier: false, waiter: false, supervisor: false, manager: false, admin: true },
    approve: { storekeeper: false, cashier: false, waiter: false, supervisor: true, manager: true, admin: true },
    reject: { storekeeper: false, cashier: false, waiter: false, supervisor: true, manager: true, admin: true },
    export: { storekeeper: true, cashier: true, waiter: false, supervisor: true, manager: true, admin: true },
  },
  employees: {
    view: { storekeeper: true, cashier: false, waiter: false, supervisor: true, manager: true, admin: true },
    create: { storekeeper: false, cashier: false, waiter: false, supervisor: false, manager: false, admin: true },
    edit: { storekeeper: false, cashier: false, waiter: false, supervisor: false, manager: true, admin: true },
    delete: { storekeeper: false, cashier: false, waiter: false, supervisor: false, manager: false, admin: true },
    approve: { storekeeper: false, cashier: false, waiter: false, supervisor: false, manager: false, admin: true },
    reject: { storekeeper: false, cashier: false, waiter: false, supervisor: false, manager: false, admin: true },
    export: { storekeeper: false, cashier: false, waiter: false, supervisor: false, manager: true, admin: true },
  },
};

const NAV_ITEMS = SIDEBAR_NAV_ITEMS;

const DEFAULT_PRINTERS = [
  { id: 'pos_counter', name: 'Main Counter Thermal POS (80mm)', type: 'thermal_80mm', paperWidth: 80, autoPrint: true, isDefault: true, ip: '192.168.1.201' },
  { id: 'office_a4', name: 'Admin Office Laser (A4 Invoice)', type: 'standard_a4', paperWidth: 210, autoPrint: false, isDefault: false, ip: '192.168.1.202' },
];

const SETTINGS_TABS = [
  { id: 'profile', label: 'My Profile', icon: User },
  { id: 'security', label: 'Security & Password', icon: Shield },
  { id: 'system', label: 'Company & System Config', icon: Building2, adminOnly: true },
  { id: 'company_register', label: 'Company Registration', icon: FileBadge2, adminOnly: true },
  { id: 'permissions', label: 'Role Privileges', icon: Layers, adminOnly: true },
  { id: 'telegram', label: 'Telegram Subscribers', icon: Send, adminOnly: true },
  { id: 'printers', label: 'Order Printers', icon: Printer, adminOnly: true },
  { id: 'api', label: 'Third-Party API', icon: Globe, adminOnly: true, badge: 'API' },
  { id: 'dev', label: 'Developer Controls', icon: Lock, devOnly: true, badge: 'OWNER' },
];

export default function Settings() {
  const { user, updateUser, hasRole, refreshPermissions, companyInfo, updateCompanyInfo } = useAuth();
  const { activeTheme, activeSidebar, themeConfig, saveThemeAndSidebar, modulesEnabled: themeModules, toggleModule } = useThemeSidebar();

  const liveSidebarLabelById = useMemo(() => {
    const map = {};
    const walk = (list) => {
      if (!Array.isArray(list)) return;
      for (const item of list) {
        if (!item) continue;
        if (item.id && item.label) map[item.id] = item.label;
        if (item.navKey && item.label && !map[item.navKey]) map[item.navKey] = item.label;
        if (Array.isArray(item.children)) walk(item.children);
      }
    };
    walk(activeSidebar);
    return map;
  }, [activeSidebar]);

  const getExactSidebarLabel = (node) => {
    if (!node) return '';
    return liveSidebarLabelById[node.key] || node.label || '';
  };
  const { timeoutMinutes, setTimeoutMinutes } = useSessionTimeout();
  const [sessionTimeoutSuccess, setSessionTimeoutSuccess] = useState('');
  const [searchParams, setSearchParams] = useSearchParams();
  const currentTab = searchParams.get('tab') || 'profile';

  const setTab = (tab) => {
    setSearchParams({ tab });
  };

  // Redirect non-authorized users away from restricted tabs
  useEffect(() => {
    if ((currentTab === 'appearance' || currentTab === 'sidebar' || currentTab === 'modules' || currentTab === 'dev') && user?.role !== 'developer') {
      setTab('profile');
    }
    if (currentTab === 'permissions' && !hasRole('admin') && user?.role !== 'developer') {
      setTab('profile');
    }
    if (['system', 'company_register', 'telegram', 'printers', 'api'].includes(currentTab) && !hasRole('admin') && user?.role !== 'developer') {
      setTab('profile');
    }
    if (currentTab === 'serviceCharge' || currentTab === 'digitalMenu') {
      setTab('system');
    }
  }, [currentTab, user]);

  // UI state for additional feature tabs
  const [showGranularCRUD, setShowGranularCRUD] = useState(false);
  const [testSlipModal, setTestSlipModal] = useState(null); // printer object or null
  const [addPrinterModal, setAddPrinterModal] = useState(false);
  const [newPrinterForm, setNewPrinterForm] = useState({ name: '', type: 'thermal_80mm', paperWidth: 80, autoPrint: true, ip: '192.168.1.205' });
  const [copiedLink, setCopiedLink] = useState(false);
  const [devSubTab, setDevSubTab] = useState('modules'); // 'modules' | 'appearance' | 'delegation' | 'audit'
  const [navSearch, setNavSearch] = useState('');
  const [navRoleFilter, setNavRoleFilter] = useState('all'); // 'all' or role key
  const [userNavSearch, setUserNavSearch] = useState('');
  const [expandedRoleNavGroups, setExpandedRoleNavGroups] = useState(() => getAllNavGroupKeys());
  const [expandedUserNavGroups, setExpandedUserNavGroups] = useState(() => getAllNavGroupKeys());

  // Profile state
  const [profileForm, setProfileForm] = useState({
    name: user?.name || '',
    email: user?.email || '',
    phone: user?.phone || '',
  });
  const [profileSaving, setProfileSaving] = useState(false);
  const [profileSuccess, setProfileSuccess] = useState('');
  const [profileError, setProfileError] = useState('');
  const [avatarUploading, setAvatarUploading] = useState(false);

  // Password state
  const [passwordForm, setPasswordForm] = useState({
    currentPassword: '',
    newPassword: '',
    confirmPassword: '',
  });
  const [passwordSaving, setPasswordSaving] = useState(false);
  const [passwordSuccess, setPasswordSuccess] = useState('');
  const [passwordError, setPasswordError] = useState('');

  // System settings state (Admin)
  const [systemForm, setSystemForm] = useState({
    companyName: 'Sharp Plus',
    tradeName: '',
    tinNumber: '',
    vatNumber: '',
    systemEmail: 'info@Sharp Plus.com',
    phone: '+251 911 000 111',
    address: 'Addis Ababa, Ethiopia',
    city: 'Addis Ababa',
    country: 'Ethiopia',
    currency: 'ETB',
    currencySymbol: 'ETB',
    companyLogo: '',
    ownerName: '',
    ownerEmail: '',
    ownerPhone: '',
    registeredAt: null,
    isConfigured: false,
    lowStockThresholdDefault: 15,
    taxRate: 15,
    taxMode: 'inclusive',
    autoGenerateVoucherNo: true,
    allowNegativeStock: false,
    // Pricing & Cost Parameters
    contingencyPercent: 10,
    overheadPercent: 25,
    defaultArticleCostPercent: 30,
    rawMaterialPriceAdjustType: 'percent',
    rawMaterialPriceAdjustValue: 0,
    productSellingPriceAdjustPercent: 0,
    printers: DEFAULT_PRINTERS,
    serviceChargePercent: 0,
    digitalMenuEnabled: true,
    externalApiConfig: {
      enabled: true,
      apiBasePath: '/api/external/v1',
      authHeaderName: 'X-API-Key',
      defaultFormat: 'json',
      rateLimitPerMinute: 120,
      allowedIps: '',
      exposeStockBalance: true,
      exposeTransactions: true,
      exposeSalesAudit: true,
      exposeReports: true,
      thirdPartyName: '',
      thirdPartyPlatform: 'generic_rest',
      thirdPartyBaseUrl: '',
      thirdPartyAuthType: 'api_key',
      thirdPartyAuthHeader: 'X-API-Key',
      thirdPartyApiKey: '',
      thirdPartySecretKey: '',
      webhookCallbackUrl: '',
      webhookSigningSecret: '',
      autoSyncEnabled: false,
      syncIntervalMinutes: 15,
    },
    allowAdminThemeCustomization: true,
    allowAdminManagePermissions: false,
    allowAdminVoidDelete: false,
    modulesEnabled: { salesMarketing: true, accounting: true, items: true, digitalMenu: true },
    rolePermissions: {
      ...DEFAULT_CAPABILITY_DEFAULTS,
      ...CRUD_SCREENSHOT_DEFAULTS,
    },
    navVisibility: {
      dashboard: { cashier: true, storekeeper: true, manager: true, admin: true },
      items: { cashier: false, storekeeper: true, manager: true, admin: true },
      products: { cashier: true, storekeeper: true, manager: true, admin: true },
      stockMovements: { cashier: false, storekeeper: true, manager: true, admin: true },
      stockRequests: { cashier: false, storekeeper: true, manager: true, admin: true },
      purchases: { cashier: false, storekeeper: true, manager: true, admin: true },
      suppliers: { cashier: false, storekeeper: false, manager: true, admin: true },
      reports: { cashier: false, storekeeper: false, manager: true, admin: true },
      analytics: { cashier: false, storekeeper: false, manager: true, admin: true },
      staffAccounts: { cashier: false, storekeeper: false, manager: false, admin: true },
    },
    notes: '',
  });
  const [systemLoading, setSystemLoading] = useState(false);
  const [systemSaving, setSystemSaving] = useState(false);
  const [systemSuccess, setSystemSuccess] = useState('');
  const [systemError, setSystemError] = useState('');
  const [hasUnsavedPerms, setHasUnsavedPerms] = useState(false);
  const [selectedSettingsCompanyId, setSelectedSettingsCompanyId] = useState(() =>
    user?.company ? String(user.company) : ''
  );
  const settingsLoadedRef = useRef(false);

  // Selected User Access Control state
  const [privilegeScope, setPrivilegeScope] = useState('role'); // 'role' | 'user'
  const [usersList, setUsersList] = useState([]);
  const [usersLoading, setUsersLoading] = useState(false);
  const [selectedUserId, setSelectedUserId] = useState('');
  const [selectedUserObj, setSelectedUserObj] = useState(null);
  const [userPermissionsForm, setUserPermissionsForm] = useState({});
  const [hasUnsavedUserPerms, setHasUnsavedUserPerms] = useState(false);
  const [savingUserPerms, setSavingUserPerms] = useState(false);
  const [userPermSearch, setUserPermSearch] = useState('');
  const [userRoleFilter, setUserRoleFilter] = useState('all');

  // Bulk product price adjustment state
  const [bulkPricePercent, setBulkPricePercent] = useState('');
  const [bulkPriceApplying, setBulkPriceApplying] = useState(false);
  const [bulkPriceSuccess, setBulkPriceSuccess] = useState('');
  const [bulkPriceError, setBulkPriceError] = useState('');

  // Telegram subscribers state (Admin)
  const [tgSubscribers, setTgSubscribers] = useState([]);
  const [tgLoading, setTgLoading] = useState(false);
  const [tgRemoving, setTgRemoving] = useState(null);
  const [tgSuccess, setTgSuccess] = useState('');
  const [tgError, setTgError] = useState('');
  // Phone registration inline edit state
  const [tgEditPhone, setTgEditPhone] = useState(null);  // chatId being edited
  const [tgPhoneVal, setTgPhoneVal] = useState('');
  const [tgPhoneSaving, setTgPhoneSaving] = useState(false);
  // Manual add subscriber modal
  const [tgAddOpen, setTgAddOpen] = useState(false);
  const [tgAddForm, setTgAddForm] = useState({ name: '', phone: '', username: '', chatId: '' });
  const [tgAddSaving, setTgAddSaving] = useState(false);
  // Action dropdown & edit modal state for Telegram subscribers
  const [activeActionMenu, setActiveActionMenu] = useState(null);
  const [tgEditModalSub, setTgEditModalSub] = useState(null);
  const [tgEditForm, setTgEditForm] = useState({ name: '', username: '', phone: '' });
  const [tgEditSaving, setTgEditSaving] = useState(false);

  // Close active action dropdown when clicking anywhere outside
  useEffect(() => {
    const handleOutsideClick = () => setActiveActionMenu(null);
    window.addEventListener('click', handleOutsideClick);
    return () => window.removeEventListener('click', handleOutsideClick);
  }, []);

  // Sync profile when user updates
  useEffect(() => {
    if (user) {
      setProfileForm({
        name: user.name || '',
        email: user.email || '',
        phone: user.phone || '',
      });
    }
  }, [user]);

  useEffect(() => {
    if (user && (!settingsLoadedRef.current || user.role === 'developer')) {
      setSystemLoading(true);
      const params =
        user.role === 'developer' && selectedSettingsCompanyId
          ? { companyId: selectedSettingsCompanyId }
          : undefined;
      api
        .get('/settings', { params })
        .then((res) => {
          if (res.data) {
            settingsLoadedRef.current = true;
            setSystemForm((prev) => ({ ...prev, ...res.data }));
            if (user.role === 'developer' && !selectedSettingsCompanyId && res.data.companyId) {
              setSelectedSettingsCompanyId(String(res.data.companyId));
            }
          }
        })
        .catch((err) => console.error('Failed to load settings', err))
        .finally(() => setSystemLoading(false));
    }
  }, [user?._id, user?.role, selectedSettingsCompanyId]);

  // Load Telegram subscribers (admin only)
  const loadTgSubscribers = () => {
    if (!hasRole('admin')) return;
    setTgLoading(true);
    setTgError('');
    api.get('/telegram/subscribers')
      .then(res => setTgSubscribers(res.data || []))
      .catch(() => {
        setTgError('Failed to load subscribers.');
        setTimeout(() => setTgError(''), 3000);
      })
      .finally(() => setTgLoading(false));
  };
  useEffect(() => {
    if (currentTab === 'telegram' && hasRole('admin')) loadTgSubscribers();
  }, [currentTab]);

  // Third-Party API Integration quick state (Settings -> Third-Party API tab)
  const [settingsApiKeys, setSettingsApiKeys] = useState([]);
  const [settingsApiKeysLoading, setSettingsApiKeysLoading] = useState(false);
  const [quickKeyName, setQuickKeyName] = useState('');
  const [quickKeyGenerating, setQuickKeyGenerating] = useState(false);
  const [generatedKeyPlain, setGeneratedKeyPlain] = useState('');
  const [showThirdPartySecrets, setShowThirdPartySecrets] = useState(false);
  const [apiTabCopyId, setApiTabCopyId] = useState('');
  const [directCommStatus, setDirectCommStatus] = useState(null);
  const [thirdPartyFetchLoading, setThirdPartyFetchLoading] = useState(false);
  const [thirdPartyFetchResult, setThirdPartyFetchResult] = useState(null);

  const loadSettingsApiKeys = useCallback(async () => {
    if (!hasRole('admin') && user?.role !== 'developer') return;
    setSettingsApiKeysLoading(true);
    try {
      const res = await api.get('/integrations/api-keys');
      setSettingsApiKeys(Array.isArray(res.data) ? res.data : []);
    } catch {
      // ignore if unavailable
    } finally {
      setSettingsApiKeysLoading(false);
    }
  }, [user?.role]);

  useEffect(() => {
    if (currentTab === 'api') loadSettingsApiKeys();
  }, [currentTab, loadSettingsApiKeys]);

  const updateApiCfg = (patch) => {
    setHasUnsavedPerms(true);
    setSystemForm((prev) => ({
      ...prev,
      externalApiConfig: {
        ...(prev.externalApiConfig || {}),
        ...patch,
      },
    }));
  };

  const handleGenerateQuickApiKey = async () => {
    const label = quickKeyName.trim() || `${systemForm.externalApiConfig?.thirdPartyName || 'Third-Party System'} Key`;
    setQuickKeyGenerating(true);
    try {
      const res = await api.post('/integrations/api-keys', {
        name: label,
        rateLimitPerMinute: Number(systemForm.externalApiConfig?.rateLimitPerMinute) || 120,
        allowedIps: systemForm.externalApiConfig?.allowedIps || '',
      });
      setGeneratedKeyPlain(res.data?.plainTextKey || '');
      setQuickKeyName('');
      loadSettingsApiKeys();
    } catch (err) {
      setSystemError(err.response?.data?.message || 'Failed to generate API key.');
      setTimeout(() => setSystemError(''), 5000);
    } finally {
      setQuickKeyGenerating(false);
    }
  };

  const handleSyncThirdPartyConnector = async () => {
    const cfg = systemForm.externalApiConfig || {};
    if (!cfg.thirdPartyBaseUrl?.trim()) {
      setSystemError('Enter the Third-Party API Base URL before registering the remote connector.');
      setTimeout(() => setSystemError(''), 5000);
      return;
    }
    setSystemSaving(true);
    setSystemError('');
    setSystemSuccess('');
    setDirectCommStatus(null);
    try {
      const targetCompanyId =
        user?.role === 'developer' && selectedSettingsCompanyId
          ? selectedSettingsCompanyId
          : user?.company || systemForm.companyId || null;
      const payload =
        user?.role === 'developer' && selectedSettingsCompanyId
          ? { ...systemForm, companyId: selectedSettingsCompanyId }
          : systemForm;
      const saveRes = await api.put('/settings', payload);
      setSystemForm((prev) => ({ ...prev, ...saveRes.data }));
      const dc = saveRes.data?.directCommunication || null;
      setDirectCommStatus(dc);
      setHasUnsavedPerms(false);
      await refreshPermissions(saveRes.data, targetCompanyId);

      // Immediately pull transactions & stock balances by item code if connected
      if (dc?.connected) {
        try {
          const pullRes = await api.post('/integrations/remote-erp/fetch-from-settings', {
            ...(saveRes.data?.externalApiConfig || cfg),
            companyId: targetCompanyId,
            applyTransactions: true,
            syncStockBalances: true,
            createMissingItems: true,
          });
          setThirdPartyFetchResult(pullRes.data);
          setSystemSuccess(
            `✓ Integrated & Synced! ${pullRes.data?.message || dc.message}`
          );
          setTimeout(() => setSystemSuccess(''), 9000);
          return;
        } catch {
          // Fall back to direct communication notice if pull endpoint returned error
        }
      }

      setSystemSuccess(
        dc?.connected
          ? `✓ Integrated & Connected Directly! ${dc.message} (${dc.durationMs}ms)`
          : `✓ Third-Party API settings saved & registered for this company only. ${dc?.message || 'Waiting for remote ERP endpoint to respond.'}`
      );
      setTimeout(() => setSystemSuccess(''), 7000);
    } catch (err) {
      setSystemError(err.response?.data?.message || 'Failed to sync third-party connector.');
      setTimeout(() => setSystemError(''), 6000);
    } finally {
      setSystemSaving(false);
    }
  };

  const handleFetchFromThirdParty = async () => {
    const cfg = systemForm.externalApiConfig || {};
    if (!cfg.thirdPartyBaseUrl?.trim()) {
      setSystemError('Enter the Third-Party API address (e.g. 196.191.244.129:7864) first.');
      setTimeout(() => setSystemError(''), 5000);
      return;
    }
    setThirdPartyFetchLoading(true);
    setSystemError('');
    setSystemSuccess('');
    setThirdPartyFetchResult(null);
    try {
      const targetCompanyId =
        user?.role === 'developer' && selectedSettingsCompanyId
          ? selectedSettingsCompanyId
          : user?.company || systemForm.companyId || null;
      const res = await api.post('/integrations/remote-erp/fetch-from-settings', {
        ...cfg,
        companyId: targetCompanyId,
        applyTransactions: true,
        syncStockBalances: true,
        createMissingItems: true,
      });
      setThirdPartyFetchResult(res.data);
      setDirectCommStatus({
        attempted: true,
        connected: Boolean(res.data?.connected),
        message: res.data?.message || 'Sync complete',
        durationMs: res.data?.durationMs || 0,
      });
      setSystemSuccess(`✓ ${res.data?.message || 'Fetched third-party transactions & synced stock value.'}`);
      setTimeout(() => setSystemSuccess(''), 9000);
    } catch (err) {
      const msg = err.response?.data?.message || 'Failed to fetch transactions from Third-Party API.';
      setSystemError(msg);
      setDirectCommStatus({
        attempted: true,
        connected: false,
        message: msg,
        durationMs: err.response?.data?.durationMs || 0,
      });
      setTimeout(() => setSystemError(''), 7000);
    } finally {
      setThirdPartyFetchLoading(false);
    }
  };

  // Company Registration from Settings (Grants full system access + TIN-bound API key)
  const [compRegForm, setCompRegForm] = useState({
    companyName: '',
    tradeName: '',
    tinNumber: '',
    vatNumber: '',
    systemEmail: '',
    phone: '',
    address: '',
    city: 'Addis Ababa',
    country: 'Ethiopia',
    currency: 'ETB',
    currencySymbol: 'ETB',
    taxRate: 15,
    maxUsers: 100,
    licenseType: 'free_trial',
    startDate: new Date().toLocaleDateString('en-CA'),
    notes: '',
    ownerName: '',
    ownerEmail: '',
    ownerPhone: '',
    ownerPassword: '',
    applyAsActiveProfile: true,
  });
  const [compRegSubmitting, setCompRegSubmitting] = useState(false);
  const [compRegError, setCompRegError] = useState('');
  const [compRegResult, setCompRegResult] = useState(null);
  const [registeredCompanies, setRegisteredCompanies] = useState([]);
  const [companiesLoading, setCompaniesLoading] = useState(false);
  const [tinSearchQuery, setTinSearchQuery] = useState('');
  const [issuingKeyCompanyId, setIssuingKeyCompanyId] = useState('');
  const [rotatedCompanyKeyInfo, setRotatedCompanyKeyInfo] = useState(null);
  const [showCompRegPassword, setShowCompRegPassword] = useState(false);
  const [editingCompModal, setEditingCompModal] = useState(null);
  const [editingCompForm, setEditingCompForm] = useState({});
  const [editingCompSaving, setEditingCompSaving] = useState(false);
  const [editingCompError, setEditingCompError] = useState('');
  const [deletingCompanyId, setDeletingCompanyId] = useState('');

  const loadRegisteredCompanies = useCallback(async (tinQ = '') => {
    if (!hasRole('admin') && user?.role !== 'developer') return;
    setCompaniesLoading(true);
    try {
      const qs = tinQ?.trim() ? `?tinNumber=${encodeURIComponent(tinQ.trim())}` : '';
      const res = await api.get(`/companies${qs}`);
      setRegisteredCompanies(Array.isArray(res.data) ? res.data : []);
    } catch {
      // silent
    } finally {
      setCompaniesLoading(false);
    }
  }, [user?.role]);

  useEffect(() => {
    if (currentTab === 'company_register' || user?.role === 'developer') {
      loadRegisteredCompanies(currentTab === 'company_register' ? tinSearchQuery : '');
    }
  }, [currentTab, user?.role, loadRegisteredCompanies]);

  const handleCompanyRegisterSubmit = async (e) => {
    e.preventDefault();
    setCompRegError('');
    setCompRegResult(null);

    if (!compRegForm.companyName.trim()) return setCompRegError('Company Legal Name is required.');
    const tinCheck = validateTinNumber(compRegForm.tinNumber, { required: true, label: 'TIN Number' });
    if (!tinCheck.valid) return setCompRegError(tinCheck.message);
    const compPhoneCheck = validatePhoneNumber(compRegForm.phone, { required: false, label: 'Company Phone' });
    if (!compPhoneCheck.valid) return setCompRegError(compPhoneCheck.message);
    const ownerPhoneCheck = validatePhoneNumber(compRegForm.ownerPhone, { required: false, label: 'Owner Phone' });
    if (!ownerPhoneCheck.valid) return setCompRegError(ownerPhoneCheck.message);
    if (!compRegForm.ownerName.trim()) return setCompRegError('Customer / Owner Full Name is required.');
    if (!compRegForm.ownerEmail.trim()) return setCompRegError('Customer / Owner Email is required.');
    if (!compRegForm.ownerPassword || compRegForm.ownerPassword.length < 6) {
      return setCompRegError('Initial Password must be at least 6 characters.');
    }

    setCompRegSubmitting(true);
    try {
      const res = await api.post('/companies/register-from-settings', compRegForm);
      setCompRegResult(res.data);
      if (compRegForm.applyAsActiveProfile && res.data?.company) {
        setSystemForm((prev) => ({
          ...prev,
          companyName: res.data.company.name || prev.companyName,
          tradeName: res.data.company.tradeName || prev.tradeName,
          tinNumber: res.data.company.tinNumber || prev.tinNumber,
          vatNumber: res.data.company.vatNumber || prev.vatNumber,
          systemEmail: res.data.company.systemEmail || prev.systemEmail,
          phone: res.data.company.phone || prev.phone,
          address: res.data.company.address || prev.address,
          city: res.data.company.city || prev.city,
          country: res.data.company.country || prev.country,
          currency: res.data.company.currency || prev.currency,
          currencySymbol: res.data.company.currencySymbol || prev.currencySymbol,
          taxRate: res.data.company.taxRate ?? prev.taxRate,
          ownerName: res.data.company.ownerName || prev.ownerName,
          ownerEmail: res.data.company.ownerEmail || prev.ownerEmail,
          ownerPhone: res.data.company.ownerPhone || prev.ownerPhone,
          isConfigured: true,
        }));
        if (updateCompanyInfo) {
          updateCompanyInfo(res.data.company);
        }
        await refreshPermissions();
      }
      setCompRegForm({
        companyName: '',
        tradeName: '',
        tinNumber: '',
        vatNumber: '',
        systemEmail: '',
        phone: '',
        address: '',
        city: 'Addis Ababa',
        country: 'Ethiopia',
        currency: 'ETB',
        currencySymbol: 'ETB',
        taxRate: 15,
        maxUsers: 100,
        notes: '',
        ownerName: '',
        ownerEmail: '',
        ownerPhone: '',
        ownerPassword: '',
        applyAsActiveProfile: true,
      });
      loadRegisteredCompanies(tinSearchQuery);
    } catch (err) {
      setCompRegError(err.response?.data?.message || 'Company registration failed.');
    } finally {
      setCompRegSubmitting(false);
    }
  };

  const handleIssueCompanyApiKey = async (companyId) => {
    setIssuingKeyCompanyId(companyId);
    setRotatedCompanyKeyInfo(null);
    try {
      const res = await api.post(`/companies/${companyId}/issue-api-key`);
      setRotatedCompanyKeyInfo(res.data);
      loadRegisteredCompanies(tinSearchQuery);
    } catch (err) {
      setCompRegError(err.response?.data?.message || 'Failed to issue API key.');
    } finally {
      setIssuingKeyCompanyId('');
    }
  };

  const handleOpenEditCompanyModal = (comp) => {
    setCompRegError('');
    setEditingCompError('');
    const toDateInput = (d) => {
      if (!d) return new Date().toLocaleDateString('en-CA');
      const parsed = new Date(d);
      return Number.isNaN(parsed.getTime())
        ? new Date().toLocaleDateString('en-CA')
        : parsed.toLocaleDateString('en-CA');
    };
    setEditingCompForm({
      name: comp.name || '',
      tradeName: comp.tradeName || '',
      tinNumber: comp.tinNumber || '',
      vatNumber: comp.vatNumber || '',
      systemEmail: comp.systemEmail || '',
      phone: comp.phone || '',
      address: comp.address || '',
      city: comp.city || '',
      country: comp.country || 'Ethiopia',
      currency: comp.currency || 'ETB',
      currencySymbol: comp.currencySymbol || 'ETB',
      taxRate: comp.taxRate ?? 15,
      maxUsers: comp.maxUsers ?? 50,
      ownerName: comp.ownerName || '',
      ownerEmail: comp.ownerEmail || '',
      ownerPhone: comp.ownerPhone || '',
      licenseType: comp.licenseType || 'paid',
      startDate: toDateInput(comp.trialStartedAt || comp.createdAt),
    });
    setEditingCompModal(comp);
  };

  const handleSaveCompanyEdit = async (e) => {
    e.preventDefault();
    if (!editingCompModal) return;
    setEditingCompError('');

    if (!editingCompForm.name?.trim()) {
      return setEditingCompError('Company Legal Name is required.');
    }
    const tinCheck = validateTinNumber(editingCompForm.tinNumber, { required: false, label: 'TIN Number' });
    if (!tinCheck.valid) return setEditingCompError(tinCheck.message);
    const compPhoneCheck = validatePhoneNumber(editingCompForm.phone, { required: false, label: 'Company Phone' });
    if (!compPhoneCheck.valid) return setEditingCompError(compPhoneCheck.message);
    const ownerPhoneCheck = validatePhoneNumber(editingCompForm.ownerPhone, { required: false, label: 'Owner Phone' });
    if (!ownerPhoneCheck.valid) return setEditingCompError(ownerPhoneCheck.message);

    setEditingCompSaving(true);
    try {
      const payload = { ...editingCompForm };
      if (user?.role !== 'developer') {
        delete payload.licenseType;
        delete payload.startDate;
      }
      await api.put(`/companies/${editingCompModal._id}`, payload);
      setEditingCompModal(null);
      loadRegisteredCompanies(tinSearchQuery);
    } catch (err) {
      setEditingCompError(err.response?.data?.message || 'Failed to update company.');
    } finally {
      setEditingCompSaving(false);
    }
  };

  const handleDeleteCompanyFromSettings = async (comp) => {
    if (comp.isDefault) {
      return setCompRegError('Default root company cannot be deleted.');
    }
    const ok = window.confirm(
      `Delete company "${comp.name}" (TIN: ${comp.tinNumber || 'N/A'})?\n\nThis will deactivate its user accounts and remove its isolated settings and API keys.`
    );
    if (!ok) return;

    setCompRegError('');
    setDeletingCompanyId(comp._id);
    try {
      await api.delete(`/companies/${comp._id}`);
      loadRegisteredCompanies(tinSearchQuery);
    } catch (err) {
      setCompRegError(err.response?.data?.message || 'Failed to delete company.');
    } finally {
      setDeletingCompanyId('');
    }
  };

  // Handle Telegram subscriber removal
  const handleRemoveTgSubscriber = async (chatId, name) => {
    if (!window.confirm(`Remove "${name}" from bot subscribers? They will stop receiving notifications.`)) return;
    setTgRemoving(chatId);
    setTgError('');
    try {
      await api.delete(`/telegram/subscribers/${chatId}`);
      setTgSuccess(`"${name}" removed from subscribers.`);
      setTimeout(() => setTgSuccess(''), 4000);
      loadTgSubscribers();
    } catch (err) {
      setTgError(err.response?.data?.message || 'Failed to remove subscriber.');
    } finally {
      setTgRemoving(null);
    }
  };

  // Handle phone number registration for a subscriber
  const handleRegisterPhone = async (chatId) => {
    if (!tgPhoneVal.trim()) return;
    setTgPhoneSaving(true);
    setTgError('');
    try {
      await api.put(`/telegram/subscribers/${chatId}/phone`, { phone: tgPhoneVal.trim() });
      setTgSuccess('Phone number registered — this number can now receive OTP codes.');
      setTimeout(() => setTgSuccess(''), 5000);
      setTgEditPhone(null);
      setTgPhoneVal('');
      loadTgSubscribers();
    } catch (err) {
      setTgError(err.response?.data?.message || 'Failed to register phone.');
    } finally {
      setTgPhoneSaving(false);
    }
  };

  // Handle manually adding a new subscriber
  const handleAddSubscriber = async (e) => {
    e.preventDefault();
    setTgAddSaving(true);
    setTgError('');
    try {
      await api.post('/telegram/subscribers', tgAddForm);
      setTgSuccess(`"${tgAddForm.name}" added successfully.`);
      setTimeout(() => setTgSuccess(''), 4000);
      setTgAddOpen(false);
      setTgAddForm({ name: '', phone: '', username: '', chatId: '' });
      loadTgSubscribers();
    } catch (err) {
      setTgError(err.response?.data?.message || 'Failed to add subscriber.');
    } finally {
      setTgAddSaving(false);
    }
  };

  const handleOpenEditModal = (sub) => {
    setTgEditModalSub(sub);
    setTgEditForm({
      name: sub.name || '',
      username: sub.username || '',
      phone: sub.phone || '',
    });
    setActiveActionMenu(null);
  };

  const handleUpdateSubscriber = async (e) => {
    e.preventDefault();
    if (!tgEditModalSub) return;
    setTgEditSaving(true);
    setTgError('');
    try {
      await api.put(`/telegram/subscribers/${tgEditModalSub.chatId}`, tgEditForm);
      setTgSuccess(`Subscriber "${tgEditForm.name || tgEditModalSub.name}" updated successfully.`);
      setTimeout(() => setTgSuccess(''), 4000);
      setTgEditModalSub(null);
      loadTgSubscribers();
    } catch (err) {
      setTgError(err.response?.data?.message || 'Failed to update subscriber.');
    } finally {
      setTgEditSaving(false);
    }
  };

  const handleDeleteSubscriber = async (chatId, name) => {
    if (!window.confirm(`Permanently delete subscriber record for "${name}"? This will completely remove them.`)) return;
    setTgRemoving(chatId);
    setTgError('');
    try {
      await api.delete(`/telegram/subscribers/${chatId}`);
      setTgSuccess(`Subscriber "${name}" deleted permanently.`);
      setTimeout(() => setTgSuccess(''), 4000);
      loadTgSubscribers();
    } catch (err) {
      setTgError(err.response?.data?.message || 'Failed to delete subscriber.');
    } finally {
      setTgRemoving(null);
    }
  };

  // Handle Profile Update
  const handleProfileSubmit = async (e) => {
    e.preventDefault();
    setProfileSaving(true);
    setProfileSuccess('');
    setProfileError('');

    try {
      const res = await api.put('/auth/profile', profileForm);
      updateUser(res.data);
      setProfileSuccess('Profile details successfully updated.');
      setTimeout(() => setProfileSuccess(''), 4000);
    } catch (err) {
      setProfileError(err.response?.data?.message || 'Failed to update profile.');
    } finally {
      setProfileSaving(false);
    }
  };

  // Handle Profile Photo Upload
  const handleAvatarUpload = async (e) => {
    const file = e.target.files?.[0];
    if (!file) return;

    if (!file.type.startsWith('image/')) {
      setProfileError('Please select a valid image file (PNG, JPG, or WEBP).');
      return;
    }

    setAvatarUploading(true);
    setProfileError('');
    setProfileSuccess('');

    try {
      // Compress image client-side to max 500x500 JPEG
      const compressedBase64 = await new Promise((resolve, reject) => {
        const reader = new FileReader();
        reader.readAsDataURL(file);
        reader.onload = (event) => {
          const img = new Image();
          img.src = event.target.result;
          img.onload = () => {
            const maxWidth = 500;
            const maxHeight = 500;
            let width = img.width;
            let height = img.height;

            if (width > height) {
              if (width > maxWidth) {
                height = Math.round((height * maxWidth) / width);
                width = maxWidth;
              }
            } else {
              if (height > maxHeight) {
                width = Math.round((width * maxHeight) / height);
                height = maxHeight;
              }
            }

            const canvas = document.createElement('canvas');
            canvas.width = width;
            canvas.height = height;
            const ctx = canvas.getContext('2d');
            ctx.drawImage(img, 0, 0, width, height);
            resolve(canvas.toDataURL('image/jpeg', 0.85));
          };
          img.onerror = reject;
        };
        reader.onerror = reject;
      });

      const res = await api.put('/auth/profile', { avatar: compressedBase64 });
      updateUser(res.data);
      setProfileSuccess('Profile photo updated successfully!');
      setTimeout(() => setProfileSuccess(''), 4000);
    } catch (err) {
      setProfileError(err.response?.data?.message || 'Failed to upload profile photo.');
    } finally {
      setAvatarUploading(false);
      e.target.value = '';
    }
  };
  // Handle Remove Profile Photo
  const handleRemoveAvatar = async () => {
    if (!window.confirm('Are you sure you want to remove your profile photo?')) return;
    setAvatarUploading(true);
    setProfileError('');
    try {
      const res = await api.put('/auth/profile', { avatar: '' });
      updateUser(res.data);
      setProfileSuccess('Profile photo removed.');
      setTimeout(() => setProfileSuccess(''), 4000);
    } catch (err) {
      setProfileError(err.response?.data?.message || 'Failed to remove profile photo.');
    } finally {
      setAvatarUploading(false);
    }
  };
  // Handle Password Update
  const handlePasswordSubmit = async (e) => {
    e.preventDefault();
    setPasswordSaving(true);
    setPasswordSuccess('');
    setPasswordError('');

    if (passwordForm.newPassword !== passwordForm.confirmPassword) {
      setPasswordError('New password and confirm password do not match.');
      setPasswordSaving(false);
      return;
    }
    if (passwordForm.newPassword.length < 6) {
      setPasswordError('New password must be at least 6 characters long.');
      setPasswordSaving(false);
      return;
    }
    try {
      await api.put('/auth/password', {
        currentPassword: passwordForm.currentPassword,
        newPassword: passwordForm.newPassword,
      });
      setPasswordSuccess('Password successfully updated!');
      setPasswordForm({ currentPassword: '', newPassword: '', confirmPassword: '' });
      setTimeout(() => setPasswordSuccess(''), 4000);
    } catch (err) {
      setPasswordError(err.response?.data?.message || 'Failed to update password.');
    } finally {
      setPasswordSaving(false);
    }
  };
  // Handle System Settings Update
  const handleSystemSubmit = async (e) => {
    if (e && typeof e.preventDefault === 'function') {
      e.preventDefault();
    }
    setSystemSaving(true);
    setSystemSuccess('');
    setSystemError('');
    try {
      const targetCompanyId =
        user?.role === 'developer' && selectedSettingsCompanyId
          ? selectedSettingsCompanyId
          : user?.company || systemForm.companyId || null;
      const payload =
        user?.role === 'developer' && selectedSettingsCompanyId
          ? { ...systemForm, companyId: selectedSettingsCompanyId }
          : systemForm;
      const res = await api.put('/settings', payload);
      setSystemForm((prev) => ({ ...prev, ...res.data }));
      if (res.data?.directCommunication) {
        setDirectCommStatus(res.data.directCommunication);
      }
      setHasUnsavedPerms(false);
      settingsLoadedRef.current = true;
      const isOwnCompany = !targetCompanyId || !user?.company || String(targetCompanyId) === String(user.company);
      if (isOwnCompany && updateCompanyInfo) {
        updateCompanyInfo(res.data);
      }
      await refreshPermissions(res.data, targetCompanyId);
      const dcMsg = res.data?.directCommunication?.attempted
        ? ` Direct API status: ${res.data.directCommunication.message}.`
        : '';
      const companyLabel = res.data?.companyName ? ` for "${res.data.companyName}"` : '';
      setSystemSuccess(
        `✓ Settings saved${companyLabel}!${dcMsg} Updates applied immediately to this company's active sessions.`
      );
      setTimeout(() => setSystemSuccess(''), 7000);
    } catch (err) {
      console.error('Failed to update system settings:', err);
      setSystemError(err.response?.data?.message || 'Failed to update system settings.');
      setTimeout(() => setSystemError(''), 7000);
    } finally {
      setSystemSaving(false);
    }
  };

  // Handle Bulk Product Price Adjustment
  const handleBulkPriceApply = async () => {
    const pct = Number(bulkPricePercent);
    if (!pct || pct <= 0) { setBulkPriceError('Enter a valid percentage greater than 0.'); return; }
    if (!window.confirm(`This will permanently increase ALL product selling prices by +${pct}%. This cannot be undone automatically. Continue?`)) return;
    setBulkPriceApplying(true);
    setBulkPriceError('');
    setBulkPriceSuccess('');
    try {
      const res = await api.post('/settings/apply-product-price-adjustment', { percent: pct });
      setBulkPriceSuccess(`✓ ${res.data.message}`);
      setBulkPricePercent('');
      setTimeout(() => setBulkPriceSuccess(''), 6000);
    } catch (err) {
      setBulkPriceError(err.response?.data?.message || 'Failed to apply price adjustment.');
    } finally {
      setBulkPriceApplying(false);
    }
  };

  // Handle Role Capability Toggle
  const handleCapabilityToggle = (capKey, roleKey, checked) => {
    setHasUnsavedPerms(true);
    setSystemForm((prev) => {
      const currentCap = prev.rolePermissions?.[capKey] || DEFAULT_CAPABILITY_DEFAULTS[capKey] || {};
      return {
        ...prev,
        rolePermissions: {
          ...prev.rolePermissions,
          [capKey]: {
            ...currentCap,
            [roleKey]: checked,
          },
        },
      };
    });
  };

  // Bulk Capability Handlers (Syncs both Workflow Capabilities and Sidebar Menu Access under Capability Controls)
  const handleSelectAllCapabilities = (forceValue = true) => {
    setHasUnsavedPerms(true);
    setSystemForm((prev) => {
      const perms = { ...(prev.rolePermissions || {}) };
      CAPABILITIES.forEach((cap) => {
        const currentCap = { ...(perms[cap.key] || DEFAULT_CAPABILITY_DEFAULTS[cap.key] || {}) };
        MATRIX_ROLES.forEach((r) => {
          currentCap[r.key] = forceValue;
        });
        perms[cap.key] = currentCap;
      });
      const nav = { ...(prev.navVisibility || {}) };
      applyBulkRoleNav(nav, MATRIX_ROLES.map((r) => r.key), forceValue);
      return { ...prev, rolePermissions: perms, navVisibility: nav };
    });
  };

  const handleBulkToggleCapabilityRole = (roleKey, forceValue) => {
    setHasUnsavedPerms(true);
    setSystemForm((prev) => {
      const perms = { ...(prev.rolePermissions || {}) };
      let targetVal = forceValue;
      if (typeof targetVal !== 'boolean') {
        const allChecked = CAPABILITIES.every((cap) => {
          const capObj = perms[cap.key] || DEFAULT_CAPABILITY_DEFAULTS[cap.key] || {};
          return Boolean(capObj[roleKey]);
        });
        targetVal = !allChecked;
      }
      CAPABILITIES.forEach((cap) => {
        const currentCap = { ...(perms[cap.key] || DEFAULT_CAPABILITY_DEFAULTS[cap.key] || {}) };
        currentCap[roleKey] = targetVal;
        perms[cap.key] = currentCap;
      });
      const nav = { ...(prev.navVisibility || {}) };
      applyBulkRoleNav(nav, [roleKey], targetVal);
      return { ...prev, rolePermissions: perms, navVisibility: nav };
    });
  };

  const handleToggleCapabilityRow = (capKey, forceValue) => {
    setHasUnsavedPerms(true);
    setSystemForm((prev) => {
      const perms = { ...(prev.rolePermissions || {}) };
      const currentCap = { ...(perms[capKey] || DEFAULT_CAPABILITY_DEFAULTS[capKey] || {}) };
      let targetVal = forceValue;
      if (typeof targetVal !== 'boolean') {
        const allChecked = MATRIX_ROLES.every((r) => Boolean(currentCap[r.key]));
        targetVal = !allChecked;
      }
      MATRIX_ROLES.forEach((r) => {
        currentCap[r.key] = targetVal;
      });
      perms[capKey] = currentCap;
      return { ...prev, rolePermissions: perms };
    });
  };

  // Reset Role Capabilities to default
  const handleResetCapabilityDefaults = () => {
    if (!window.confirm('Reset all role capabilities to system standard defaults?')) return;
    setHasUnsavedPerms(true);
    setSystemForm((prev) => ({
      ...prev,
      rolePermissions: JSON.parse(JSON.stringify(DEFAULT_CAPABILITY_DEFAULTS)),
    }));
    setSystemSuccess('Role capabilities reset to standard defaults. Click Save Changes to apply permanently.');
    setTimeout(() => setSystemSuccess(''), 6000);
  };

  // Helper: Resolve effective role visibility respecting ancestor cascade, exact key, aliases, and legacy fallbacks
  const resolveRoleNavEffective = useCallback((navObj, itemKey, roleKey) => {
    const meta = SIDEBAR_NODE_INDEX[itemKey];
    const nav = navObj || {};
    if (meta?.node?.developerOnly && roleKey !== 'developer') {
      return false;
    }
    if (meta?.node?.adminDeveloperOnly && roleKey !== 'admin' && roleKey !== 'developer') {
      return false;
    }

    // 1. Check ancestor hierarchy (if any parent/grandparent group is disabled for this role, return false)
    if (meta?.parentKeys?.length) {
      for (const ancKey of meta.parentKeys) {
        const ancVal = nav[ancKey]?.[roleKey] !== undefined
          ? Boolean(nav[ancKey][roleKey])
          : SCREENSHOT_NAV_DEFAULTS[ancKey]?.[roleKey];
        if (ancVal === false) return false;
      }
    }

    // 2. Exact item key
    if (nav[itemKey]?.[roleKey] !== undefined) {
      return Boolean(nav[itemKey][roleKey]);
    }

    // 3. Exact aliases
    if (meta?.node?.aliases?.length) {
      for (const alias of meta.node.aliases) {
        if (nav[alias]?.[roleKey] !== undefined) {
          return Boolean(nav[alias][roleKey]);
        }
      }
    }

    // 4. Legacy fallbacks (when granular child key has not been explicitly configured yet)
    if (meta?.node?.fallbacks?.length) {
      for (const fb of meta.node.fallbacks) {
        if (nav[fb]?.[roleKey] !== undefined) {
          return Boolean(nav[fb][roleKey]);
        }
      }
    }

    // 5. System baseline default
    if (meta?.node?.navKey && nav[meta.node.navKey]?.[roleKey] !== undefined) {
      return Boolean(nav[meta.node.navKey][roleKey]);
    }
    const defaultVal = SCREENSHOT_NAV_DEFAULTS[itemKey]?.[roleKey];
    if (defaultVal !== undefined) return Boolean(defaultVal);
    return true;
  }, []);

  // Dedicated helper to safely resolve navigation visibility for any sidebar menu/submenu and role
  const getNavVisibility = (itemKey, roleKey) => {
    return resolveRoleNavEffective(systemForm.navVisibility, itemKey, roleKey);
  };

  // Handle Hierarchical Sidebar Navigation Visibility Toggle (Parent <-> Submenu Bidirectional Sync)
  const handleNavVisibilityToggle = (itemKey, roleKey, checked) => {
    const meta = SIDEBAR_NODE_INDEX[itemKey];
    if (meta?.node?.developerOnly && roleKey !== 'developer') {
      return;
    }
    if (meta?.node?.adminDeveloperOnly && roleKey !== 'admin' && roleKey !== 'developer') {
      return;
    }
    setHasUnsavedPerms(true);
    setSystemForm((prev) => {
      const prevNav = prev.navVisibility || {};
      const nav = { ...prevNav };

      const writeKey = (k, val) => {
        nav[k] = { ...(nav[k] || {}), [roleKey]: val };
      };
      const writeNodeAndAliases = (nodeObj, val) => {
        if (!nodeObj) return;
        writeKey(nodeObj.key, val);
        (nodeObj.aliases || []).forEach((ak) => writeKey(ak, val));
      };

      // If enabling a child while an ancestor group was previously OFF, snapshot sibling states first
      if (checked && meta?.parentKeys?.length) {
        meta.parentKeys.forEach((ancKey) => {
          const ancEffective = resolveRoleNavEffective(prevNav, ancKey, roleKey);
          if (!ancEffective) {
            const ancMeta = SIDEBAR_NODE_INDEX[ancKey];
            (ancMeta?.descendantNodes || []).forEach((descNode) => {
              if (descNode.key !== itemKey && !meta.descendantNodes?.some((d) => d.key === descNode.key)) {
                const sibVal = resolveRoleNavEffective(prevNav, descNode.key, roleKey);
                writeNodeAndAliases(descNode, sibVal);
              }
            });
          }
          writeNodeAndAliases(SIDEBAR_NODE_INDEX[ancKey]?.node, true);
        });
      }

      // Apply to clicked node & aliases
      writeNodeAndAliases(meta?.node || { key: itemKey }, checked);

      // If group/sub-group, cascade to all descendants cleanly
      if (meta?.descendantNodes?.length) {
        meta.descendantNodes.forEach((descNode) => {
          writeNodeAndAliases(descNode, checked);
        });
      }

      // If disabling a leaf/sub-group made all siblings under immediate parent OFF, auto-disable parent too
      if (!checked && meta?.parentKeys?.length) {
        for (let idx = meta.parentKeys.length - 1; idx >= 0; idx -= 1) {
          const ancKey = meta.parentKeys[idx];
          const ancNode = SIDEBAR_NODE_INDEX[ancKey]?.node;
          if (ancNode?.children?.length) {
            const anyChildOn = ancNode.children.some((c) => {
              if (c.adminDeveloperOnly && roleKey !== 'admin' && roleKey !== 'developer') return false;
              return resolveRoleNavEffective(nav, c.key, roleKey);
            });
            if (!anyChildOn) {
              writeNodeAndAliases(ancNode, false);
            }
          }
        }
      }

      return { ...prev, navVisibility: nav };
    });
  };

  // Bulk helper to apply role visibility across a list of roles & entire sidebar hierarchy
  const applyBulkRoleNav = (nav, targetRoles, forceValue) => {
    Object.values(SIDEBAR_NODE_INDEX).forEach(({ node }) => {
      targetRoles.forEach((rKey) => {
        const val = node.developerOnly && rKey !== 'developer'
          ? false
          : (node.adminDeveloperOnly && rKey !== 'admin' && rKey !== 'developer' ? false : forceValue);
        nav[node.key] = { ...(nav[node.key] || {}), [rKey]: val };
        (node.aliases || []).forEach((ak) => {
          nav[ak] = { ...(nav[ak] || {}), [rKey]: val };
        });
      });
    });
  };

  // Bulk Navigation Visibility actions across all displayed roles
  const handleSelectAllNav = (forceValue = true) => {
    setHasUnsavedPerms(true);
    setSystemForm((prev) => {
      const nav = { ...(prev.navVisibility || {}) };
      applyBulkRoleNav(nav, displayedRoles.map((r) => r.key), forceValue);
      return { ...prev, navVisibility: nav };
    });
  };

  const handleSelectAllNavForRole = (roleKey) => {
    setHasUnsavedPerms(true);
    setSystemForm((prev) => {
      const nav = { ...(prev.navVisibility || {}) };
      applyBulkRoleNav(nav, [roleKey], true);
      return { ...prev, navVisibility: nav };
    });
  };

  const handleDeselectAllNavForRole = (roleKey) => {
    setHasUnsavedPerms(true);
    setSystemForm((prev) => {
      const nav = { ...(prev.navVisibility || {}) };
      applyBulkRoleNav(nav, [roleKey], false);
      return { ...prev, navVisibility: nav };
    });
  };

  const handleToggleNavRow = (itemKey, forceValue) => {
    const meta = SIDEBAR_NODE_INDEX[itemKey];
    let targetVal = forceValue;
    if (typeof targetVal !== 'boolean') {
      const allChecked = displayedRoles
        .filter((r) => !(meta?.node?.adminDeveloperOnly && r.key !== 'admin'))
        .every((r) => getNavVisibility(itemKey, r.key));
      targetVal = !allChecked;
    }
    displayedRoles.forEach((r) => {
      if (!(meta?.node?.adminDeveloperOnly && r.key !== 'admin')) {
        handleNavVisibilityToggle(itemKey, r.key, targetVal);
      }
    });
  };

  const handleResetNavDefaults = () => {
    if (!window.confirm('Reset all sidebar navigation visibility settings to standard system defaults?')) return;
    setHasUnsavedPerms(true);
    setSystemForm((prev) => {
      const nav = {};
      Object.entries(SCREENSHOT_NAV_DEFAULTS).forEach(([key, roleMap]) => {
        nav[key] = { ...roleMap };
        const meta = SIDEBAR_NODE_INDEX[key];
        (meta?.node?.aliases || []).forEach((ak) => {
          nav[ak] = { ...roleMap };
        });
        (meta?.descendantNodes || []).forEach((descNode) => {
          nav[descNode.key] = { ...roleMap };
          (descNode.aliases || []).forEach((ak) => {
            nav[ak] = { ...roleMap };
          });
        });
      });
      return { ...prev, navVisibility: nav };
    });
    setSystemSuccess('Sidebar navigation visibility reset to standard defaults. Click Save Changes to apply permanently.');
    setTimeout(() => setSystemSuccess(''), 6000);
  };

  // CRUD Action Privileges Handlers (Matching Screenshot 3)
  const getCrudPermission = (moduleKey, actionKey, roleKey) => {
    const aliasMap = {
      raw_materials: 'items',
      items: 'raw_materials',
      overhead_expenses: 'expenses',
      expenses: 'overhead_expenses',
      stock_movements: 'stockMovements',
      stockMovements: 'stock_movements',
      purchases: 'purchases_grv',
      purchases_grv: 'purchases',
      employees: 'staffAccounts',
      staffAccounts: 'employees',
    };
    const altKey = aliasMap[moduleKey];

    const perms = systemForm.rolePermissions;
    if (perms?.[moduleKey]?.[actionKey]?.[roleKey] !== undefined) {
      return Boolean(perms[moduleKey][actionKey][roleKey]);
    }
    if (altKey && perms?.[altKey]?.[actionKey]?.[roleKey] !== undefined) {
      return Boolean(perms[altKey][actionKey][roleKey]);
    }

    const defaultVal =
      CRUD_SCREENSHOT_DEFAULTS[moduleKey]?.[actionKey]?.[roleKey] ??
      CRUD_SCREENSHOT_DEFAULTS[altKey]?.[actionKey]?.[roleKey] ??
      (roleKey === 'admin');
    return Boolean(defaultVal);
  };

  const handleCrudToggle = (moduleKey, actionKey, roleKey, checked) => {
    setHasUnsavedPerms(true);
    const aliasMap = {
      raw_materials: 'items',
      items: 'raw_materials',
      overhead_expenses: 'expenses',
      expenses: 'overhead_expenses',
      stock_movements: 'stockMovements',
      stockMovements: 'stock_movements',
      purchases: 'purchases_grv',
      purchases_grv: 'purchases',
      employees: 'staffAccounts',
      staffAccounts: 'employees',
    };
    const altKey = aliasMap[moduleKey];

    setSystemForm((prev) => {
      const perms = { ...(prev.rolePermissions || {}) };

      const updateTarget = (key) => {
        const modObj = { ...(perms[key] || {}) };
        const actObj = { ...(modObj[actionKey] || {}) };
        actObj[roleKey] = checked;
        if (roleKey === 'storekeeper') actObj['employee'] = checked;
        modObj[actionKey] = actObj;
        perms[key] = modObj;
      };

      updateTarget(moduleKey);
      if (altKey) updateTarget(altKey);

      return {
        ...prev,
        rolePermissions: perms,
      };
    });
  };

  // Bulk Permission Controls for 7 Actions & Individual Roles
  const handleBulkToggleAction = (actionKey, forceValue) => {
    setHasUnsavedPerms(true);
    setSystemForm((prev) => {
      const perms = { ...(prev.rolePermissions || {}) };

      let targetVal = forceValue;
      if (typeof targetVal !== 'boolean') {
        // Determine if all visible checkboxes for this action are currently checked
        let allChecked = true;
        for (const mod of CRUD_MODULE_ROWS) {
          for (const role of displayedRoles) {
            if (!getCrudPermission(mod.key, actionKey, role.key)) {
              allChecked = false;
              break;
            }
          }
          if (!allChecked) break;
        }
        targetVal = !allChecked;
      }

      CRUD_MODULE_ROWS.forEach((mod) => {
        const aliasMap = {
          raw_materials: 'items',
          items: 'raw_materials',
          overhead_expenses: 'expenses',
          expenses: 'overhead_expenses',
          stock_movements: 'stockMovements',
          stockMovements: 'stock_movements',
          purchases: 'purchases_grv',
          purchases_grv: 'purchases',
          employees: 'staffAccounts',
          staffAccounts: 'employees',
        };
        const altKey = aliasMap[mod.key];

        const updateKey = (k) => {
          const modObj = { ...(perms[k] || {}) };
          const actObj = { ...(modObj[actionKey] || {}) };
          displayedRoles.forEach((r) => {
            actObj[r.key] = targetVal;
            if (r.key === 'storekeeper') actObj['employee'] = targetVal;
          });
          modObj[actionKey] = actObj;
          perms[k] = modObj;
        };

        updateKey(mod.key);
        if (altKey) updateKey(altKey);
      });

      return { ...prev, rolePermissions: perms };
    });
  };

  const handleToggleCrudModuleRow = (moduleKey, forceValue) => {
    setHasUnsavedPerms(true);
    setSystemForm((prev) => {
      const perms = { ...(prev.rolePermissions || {}) };
      const aliasMap = {
        raw_materials: 'items',
        items: 'raw_materials',
        overhead_expenses: 'expenses',
        expenses: 'overhead_expenses',
        stock_movements: 'stockMovements',
        stockMovements: 'stock_movements',
        purchases: 'purchases_grv',
        purchases_grv: 'purchases',
        employees: 'staffAccounts',
        staffAccounts: 'employees',
      };
      const altKey = aliasMap[moduleKey];

      let targetVal = forceValue;
      if (typeof targetVal !== 'boolean') {
        let allChecked = true;
        for (const act of CRUD_ACTIONS) {
          for (const r of displayedRoles) {
            if (!getCrudPermission(moduleKey, act.key, r.key)) {
              allChecked = false;
              break;
            }
          }
          if (!allChecked) break;
        }
        targetVal = !allChecked;
      }

      const updateKey = (k) => {
        const modObj = { ...(perms[k] || {}) };
        CRUD_ACTIONS.forEach((act) => {
          const actObj = { ...(modObj[act.key] || {}) };
          displayedRoles.forEach((r) => {
            actObj[r.key] = targetVal;
            if (r.key === 'storekeeper') actObj['employee'] = targetVal;
          });
          modObj[act.key] = actObj;
        });
        perms[k] = modObj;
      };

      updateKey(moduleKey);
      if (altKey) updateKey(altKey);

      return { ...prev, rolePermissions: perms };
    });
  };

  const handleBulkToggleRole = (roleKey, forceValue) => {
    setHasUnsavedPerms(true);
    setSystemForm((prev) => {
      const perms = { ...(prev.rolePermissions || {}) };

      let targetVal = forceValue;
      if (typeof targetVal !== 'boolean') {
        let allChecked = true;
        for (const mod of CRUD_MODULE_ROWS) {
          for (const act of CRUD_ACTIONS) {
            if (!getCrudPermission(mod.key, act.key, roleKey)) {
              allChecked = false;
              break;
            }
          }
          if (!allChecked) break;
        }
        targetVal = !allChecked;
      }

      CRUD_MODULE_ROWS.forEach((mod) => {
        const aliasMap = {
          raw_materials: 'items',
          items: 'raw_materials',
          overhead_expenses: 'expenses',
          expenses: 'overhead_expenses',
          stock_movements: 'stockMovements',
          stockMovements: 'stock_movements',
          purchases: 'purchases_grv',
          purchases_grv: 'purchases',
          employees: 'staffAccounts',
          staffAccounts: 'employees',
        };
        const altKey = aliasMap[mod.key];

        const updateKey = (k) => {
          const modObj = { ...(perms[k] || {}) };
          CRUD_ACTIONS.forEach((act) => {
            const actObj = { ...(modObj[act.key] || {}) };
            actObj[roleKey] = targetVal;
            modObj[act.key] = actObj;
          });
          perms[k] = modObj;
        };

        updateKey(mod.key);
        if (altKey) updateKey(altKey);
      });

      return { ...prev, rolePermissions: perms };
    });
  };

  const handleSelectAllCrud = () => {
    setHasUnsavedPerms(true);
    setSystemForm((prev) => {
      const perms = { ...(prev.rolePermissions || {}) };
      CRUD_MODULE_ROWS.forEach((mod) => {
        const aliasMap = {
          raw_materials: 'items',
          items: 'raw_materials',
          overhead_expenses: 'expenses',
          expenses: 'overhead_expenses',
          stock_movements: 'stockMovements',
          stockMovements: 'stock_movements',
          purchases: 'purchases_grv',
          purchases_grv: 'purchases',
          employees: 'staffAccounts',
          staffAccounts: 'employees',
        };
        const altKey = aliasMap[mod.key];

        const updateKey = (k) => {
          const modObj = { ...(perms[k] || {}) };
          CRUD_ACTIONS.forEach((act) => {
            const actObj = { ...(modObj[act.key] || {}) };
            displayedRoles.forEach((r) => {
              actObj[r.key] = true;
              if (r.key === 'storekeeper') actObj['employee'] = true;
            });
            modObj[act.key] = actObj;
          });
          perms[k] = modObj;
        };

        updateKey(mod.key);
        if (altKey) updateKey(altKey);
      });
      return { ...prev, rolePermissions: perms };
    });
  };

  const handleDeselectAllCrud = () => {
    setHasUnsavedPerms(true);
    setSystemForm((prev) => {
      const perms = { ...(prev.rolePermissions || {}) };
      CRUD_MODULE_ROWS.forEach((mod) => {
        const aliasMap = {
          raw_materials: 'items',
          items: 'raw_materials',
          overhead_expenses: 'expenses',
          expenses: 'overhead_expenses',
          stock_movements: 'stockMovements',
          stockMovements: 'stock_movements',
          purchases: 'purchases_grv',
          purchases_grv: 'purchases',
          employees: 'staffAccounts',
          staffAccounts: 'employees',
        };
        const altKey = aliasMap[mod.key];

        const updateKey = (k) => {
          const modObj = { ...(perms[k] || {}) };
          CRUD_ACTIONS.forEach((act) => {
            const actObj = { ...(modObj[act.key] || {}) };
            displayedRoles.forEach((r) => {
              actObj[r.key] = false;
              if (r.key === 'storekeeper') actObj['employee'] = false;
            });
            modObj[act.key] = actObj;
          });
          perms[k] = modObj;
        };

        updateKey(mod.key);
        if (altKey) updateKey(altKey);
      });
      return { ...prev, rolePermissions: perms };
    });
  };

  const handleResetCrudDefaults = () => {
    if (!window.confirm('Reset all 7 CRUD Action Privileges to system standard defaults?')) return;
    setHasUnsavedPerms(true);
    setSystemForm((prev) => {
      const perms = { ...(prev.rolePermissions || {}) };
      Object.entries(CRUD_SCREENSHOT_DEFAULTS).forEach(([modKey, modVal]) => {
        perms[modKey] = JSON.parse(JSON.stringify(modVal));
        const aliasMap = {
          raw_materials: 'items',
          overhead_expenses: 'expenses',
          stock_movements: 'stockMovements',
          purchases: 'purchases_grv',
          employees: 'staffAccounts',
        };
        if (aliasMap[modKey]) {
          perms[aliasMap[modKey]] = JSON.parse(JSON.stringify(modVal));
        }
      });
      return { ...prev, rolePermissions: perms };
    });
    setSystemSuccess('Role action privileges reset to defaults. Click "Save Changes" to apply permanently.');
    setTimeout(() => setSystemSuccess(''), 6000);
  };

  // ── Selected User Access Control Logic ──
  const loadUsersList = useCallback(async () => {
    setUsersLoading(true);
    try {
      const res = await api.get('/users');
      const list = Array.isArray(res.data) ? res.data : [];
      setUsersList(list);
      if (list.length > 0 && !selectedUserId) {
        const defaultUser = list.find((u) => u.role !== 'developer' && u._id !== user?._id) || list[0];
        if (defaultUser) {
          setSelectedUserId(defaultUser._id);
          setSelectedUserObj(defaultUser);
          setUserPermissionsForm(defaultUser.customPermissions ? JSON.parse(JSON.stringify(defaultUser.customPermissions)) : {});
        }
      }
    } catch (err) {
      console.error('Failed to load users for privilege configuration:', err);
    } finally {
      setUsersLoading(false);
    }
  }, [selectedUserId, user?._id]);

  useEffect(() => {
    if (user && (hasRole('admin') || user?.role === 'developer')) {
      loadUsersList();
    }
  }, [user, loadUsersList]);

  useLiveSync(['users', 'settings', 'companies', 'remoteerpconnections', 'apikeys'], () => {
    if (user && (hasRole('admin') || user?.role === 'developer')) {
      loadUsersList();
      loadRegisteredCompanies();
      loadSettingsApiKeys();
    }
  });

  const handleSelectUser = (userId) => {
    const target = usersList.find((u) => u._id === userId);
    if (!target) return;
    setSelectedUserId(userId);
    setSelectedUserObj(target);
    setUserPermissionsForm(target.customPermissions ? JSON.parse(JSON.stringify(target.customPermissions)) : {});
    setHasUnsavedUserPerms(false);
  };

  const getUserCapability = (capKey) => {
    if (userPermissionsForm[capKey] !== undefined) {
      return Boolean(userPermissionsForm[capKey]);
    }
    const roleKey = selectedUserObj?.role || 'employee';
    const roleVal = systemForm.rolePermissions?.[capKey]?.[roleKey];
    if (roleVal !== undefined) return Boolean(roleVal);
    return Boolean(DEFAULT_CAPABILITY_DEFAULTS[capKey]?.[roleKey] ?? false);
  };

  const isUserCapabilityOverridden = (capKey) => {
    return userPermissionsForm[capKey] !== undefined;
  };

  const handleUserCapabilityToggle = (capKey, checked) => {
    setHasUnsavedUserPerms(true);
    setUserPermissionsForm((prev) => ({
      ...prev,
      [capKey]: checked,
    }));
  };

  const handleBulkToggleUserCapabilities = (forceValue) => {
    const roleKey = selectedUserObj?.role || 'employee';
    setHasUnsavedUserPerms(true);
    setUserPermissionsForm((prev) => {
      const next = { ...prev };
      CAPABILITIES.forEach((c) => {
        next[c.key] = forceValue;
      });
      const newNav = { ...(prev.navVisibility || {}) };
      Object.values(SIDEBAR_NODE_INDEX).forEach(({ node }) => {
        const val = node.developerOnly && roleKey !== 'developer'
          ? false
          : (node.adminDeveloperOnly && roleKey !== 'admin' && roleKey !== 'developer' ? false : forceValue);
        newNav[node.key] = val;
        (node.aliases || []).forEach((ak) => {
          newNav[ak] = val;
        });
      });
      next.navVisibility = newNav;
      return next;
    });
  };

  const handleRevertUserCapability = (capKey) => {
    setHasUnsavedUserPerms(true);
    setUserPermissionsForm((prev) => {
      const next = { ...prev };
      delete next[capKey];
      return next;
    });
  };

  const readUserCustomNavKey = (formObj, k) => {
    if (!formObj || !k) return undefined;
    const customNav = formObj.navVisibility || {};
    if (typeof customNav[k] === 'boolean') return customNav[k];
    if (typeof formObj[k] === 'boolean') return formObj[k];
    return undefined;
  };

  const resolveUserNavEffective = useCallback((customForm, roleKey, navKey) => {
    const meta = SIDEBAR_NODE_INDEX[navKey];
    if (meta?.node?.developerOnly && roleKey !== 'developer') {
      return false;
    }
    if (meta?.node?.adminDeveloperOnly && roleKey !== 'admin' && roleKey !== 'developer') {
      return false;
    }

    // 1. Check ancestors bottom-up (user custom parent override takes precedence over role default)
    if (meta?.parentKeys?.length) {
      for (const ancKey of meta.parentKeys) {
        const ancCustom = readUserCustomNavKey(customForm, ancKey);
        if (ancCustom === false) return false;
        if (ancCustom === undefined) {
          const ancRole = resolveRoleNavEffective(systemForm.navVisibility, ancKey, roleKey);
          if (ancRole === false) return false;
        }
      }
    }

    // 2. Direct user custom key or alias override
    const directVal = readUserCustomNavKey(customForm, navKey);
    if (directVal !== undefined) return directVal;
    if (meta?.node?.aliases?.length) {
      for (const ak of meta.node.aliases) {
        const aliasVal = readUserCustomNavKey(customForm, ak);
        if (aliasVal !== undefined) return aliasVal;
      }
    }

    // 3. Fallback to base role effective permission
    return resolveRoleNavEffective(systemForm.navVisibility, navKey, roleKey);
  }, [resolveRoleNavEffective, systemForm.navVisibility]);

  const getUserNavVisibility = (navKey) => {
    const roleKey = selectedUserObj?.role || 'employee';
    return resolveUserNavEffective(userPermissionsForm, roleKey, navKey);
  };

  const isUserNavOverridden = (navKey) => {
    const meta = SIDEBAR_NODE_INDEX[navKey];
    if (readUserCustomNavKey(userPermissionsForm, navKey) !== undefined) return true;
    return Boolean(meta?.node?.aliases?.some((ak) => readUserCustomNavKey(userPermissionsForm, ak) !== undefined));
  };

  const handleUserNavVisibilityToggle = (navKey, checked) => {
    const roleKey = selectedUserObj?.role || 'employee';
    const meta = SIDEBAR_NODE_INDEX[navKey];
    if (meta?.node?.developerOnly && roleKey !== 'developer') {
      return;
    }
    if (meta?.node?.adminDeveloperOnly && roleKey !== 'admin' && roleKey !== 'developer') {
      return;
    }
    setHasUnsavedUserPerms(true);
    setUserPermissionsForm((prev) => {
      const prevNav = { ...(prev.navVisibility || {}) };
      const writeUserKey = (nodeObj, val) => {
        if (!nodeObj) return;
        prevNav[nodeObj.key] = val;
        (nodeObj.aliases || []).forEach((ak) => {
          prevNav[ak] = val;
        });
      };

      // If enabling a child whose ancestor was OFF for this user/role, snapshot siblings cleanly before flipping ancestor ON
      if (checked && meta?.parentKeys?.length) {
        meta.parentKeys.forEach((ancKey) => {
          const ancEff = resolveUserNavEffective({ ...prev, navVisibility: prevNav }, roleKey, ancKey);
          if (!ancEff) {
            const ancMeta = SIDEBAR_NODE_INDEX[ancKey];
            (ancMeta?.descendantNodes || []).forEach((descNode) => {
              if (descNode.key !== navKey && !meta.descendantNodes?.some((d) => d.key === descNode.key)) {
                const sibVal = resolveUserNavEffective(prev, roleKey, descNode.key);
                writeUserKey(descNode, sibVal);
              }
            });
          }
          writeUserKey(SIDEBAR_NODE_INDEX[ancKey]?.node, true);
        });
      }

      // Update clicked node + aliases
      writeUserKey(meta?.node || { key: navKey }, checked);

      // Cascade to descendants if this is a group or sub-group
      if (meta?.descendantNodes?.length) {
        meta.descendantNodes.forEach((descNode) => {
          writeUserKey(descNode, checked);
        });
      }

      // If disabling made all children under parent OFF, turn parent OFF automatically
      if (!checked && meta?.parentKeys?.length) {
        const tempForm = { ...prev, navVisibility: prevNav };
        for (let idx = meta.parentKeys.length - 1; idx >= 0; idx -= 1) {
          const ancKey = meta.parentKeys[idx];
          const ancNode = SIDEBAR_NODE_INDEX[ancKey]?.node;
          if (ancNode?.children?.length) {
            const anyChildOn = ancNode.children.some((c) =>
              resolveUserNavEffective(tempForm, roleKey, c.key)
            );
            if (!anyChildOn) {
              writeUserKey(ancNode, false);
            }
          }
        }
      }

      return {
        ...prev,
        navVisibility: prevNav,
      };
    });
  };

  const handleBulkToggleUserNav = (forceValue) => {
    const roleKey = selectedUserObj?.role || 'employee';
    setHasUnsavedUserPerms(true);
    setUserPermissionsForm((prev) => {
      const newNav = { ...(prev.navVisibility || {}) };
      Object.values(SIDEBAR_NODE_INDEX).forEach(({ node }) => {
        const val = node.adminDeveloperOnly && roleKey !== 'admin' && roleKey !== 'developer' ? false : forceValue;
        newNav[node.key] = val;
        (node.aliases || []).forEach((ak) => {
          newNav[ak] = val;
        });
      });
      return {
        ...prev,
        navVisibility: newNav,
      };
    });
  };

  const handleRevertUserNav = (navKey) => {
    setHasUnsavedUserPerms(true);
    const meta = SIDEBAR_NODE_INDEX[navKey];
    setUserPermissionsForm((prev) => {
      const next = { ...prev };
      const nextNav = { ...(next.navVisibility || {}) };
      const clearNode = (nodeObj) => {
        if (!nodeObj) return;
        delete nextNav[nodeObj.key];
        if (typeof next[nodeObj.key] === 'boolean') delete next[nodeObj.key];
        (nodeObj.aliases || []).forEach((ak) => {
          delete nextNav[ak];
          if (typeof next[ak] === 'boolean') delete next[ak];
        });
      };
      clearNode(meta?.node || { key: navKey });
      (meta?.descendantNodes || []).forEach(clearNode);
      next.navVisibility = nextNav;
      return next;
    });
  };

  const getUserCrudPermission = (modKey, actKey) => {
    const modObj = userPermissionsForm[modKey];
    if (modObj && typeof modObj === 'object' && modObj[actKey] !== undefined) {
      return Boolean(modObj[actKey]);
    }
    const roleKey = selectedUserObj?.role || 'employee';
    return getCrudPermission(modKey, actKey, roleKey);
  };

  const isUserCrudOverridden = (modKey, actKey) => {
    const modObj = userPermissionsForm[modKey];
    return modObj && typeof modObj === 'object' && modObj[actKey] !== undefined;
  };

  const CRUD_ALIAS_MAP = {
    raw_materials: 'items',
    items: 'raw_materials',
    overhead_expenses: 'expenses',
    expenses: 'overhead_expenses',
    stock_movements: 'stockMovements',
    stockMovements: 'stock_movements',
    purchases: 'purchases_grv',
    purchases_grv: 'purchases',
    employees: 'staffAccounts',
    staffAccounts: 'employees',
  };

  const handleUserCrudToggle = (modKey, actKey, checked) => {
    setHasUnsavedUserPerms(true);
    const altKey = CRUD_ALIAS_MAP[modKey];
    setUserPermissionsForm((prev) => {
      const next = { ...prev };
      const currentMod = { ...(next[modKey] || {}) };
      currentMod[actKey] = checked;
      next[modKey] = currentMod;
      if (altKey) {
        const altMod = { ...(next[altKey] || {}) };
        altMod[actKey] = checked;
        next[altKey] = altMod;
      }
      return next;
    });
  };

  const handleBulkToggleUserCrudRow = (modKey, forceValue) => {
    setHasUnsavedUserPerms(true);
    const altKey = CRUD_ALIAS_MAP[modKey];
    setUserPermissionsForm((prev) => {
      const next = { ...prev };
      const currentMod = { ...(next[modKey] || {}) };
      CRUD_ACTIONS.forEach((a) => {
        currentMod[a.key] = forceValue;
      });
      next[modKey] = currentMod;
      if (altKey) {
        const altMod = { ...(next[altKey] || {}) };
        CRUD_ACTIONS.forEach((a) => {
          altMod[a.key] = forceValue;
        });
        next[altKey] = altMod;
      }
      return next;
    });
  };

  const handleSelectAllUserCrud = (forceValue) => {
    setHasUnsavedUserPerms(true);
    setUserPermissionsForm((prev) => {
      const next = { ...prev };
      CRUD_MODULE_ROWS.forEach((mod) => {
        const currentMod = { ...(next[mod.key] || {}) };
        CRUD_ACTIONS.forEach((a) => {
          currentMod[a.key] = forceValue;
        });
        next[mod.key] = currentMod;
        const altKey = CRUD_ALIAS_MAP[mod.key];
        if (altKey) {
          const altMod = { ...(next[altKey] || {}) };
          CRUD_ACTIONS.forEach((a) => {
            altMod[a.key] = forceValue;
          });
          next[altKey] = altMod;
        }
      });
      return next;
    });
  };

  const handleRevertUserCrud = (modKey) => {
    setHasUnsavedUserPerms(true);
    setUserPermissionsForm((prev) => {
      const next = { ...prev };
      delete next[modKey];
      return next;
    });
  };

  const handleResetUserToBaseRole = () => {
    if (!selectedUserObj) return;
    if (!window.confirm(`Reset all custom privileges for ${selectedUserObj.name} back to their base role (${selectedUserObj.role}) defaults?`)) return;
    setHasUnsavedUserPerms(true);
    setUserPermissionsForm({});
  };

  const handleGrantAllUserAccess = () => {
    const roleKey = selectedUserObj?.role || 'employee';
    setHasUnsavedUserPerms(true);
    const newPerms = {};
    CAPABILITIES.forEach((c) => { newPerms[c.key] = true; });
    const newNav = {};
    Object.values(SIDEBAR_NODE_INDEX).forEach(({ node }) => {
      const val = node.adminDeveloperOnly && roleKey !== 'admin' && roleKey !== 'developer' ? false : true;
      newNav[node.key] = val;
      (node.aliases || []).forEach((ak) => { newNav[ak] = val; });
    });
    newPerms.navVisibility = newNav;
    CRUD_MODULE_ROWS.forEach((m) => {
      newPerms[m.key] = { view: true, create: true, edit: true, delete: true, approve: true, reject: true, export: true };
    });
    setUserPermissionsForm(newPerms);
  };

  const handleRestrictAllUserAccess = () => {
    setHasUnsavedUserPerms(true);
    const newPerms = {};
    CAPABILITIES.forEach((c) => { newPerms[c.key] = false; });
    const newNav = {};
    Object.values(SIDEBAR_NODE_INDEX).forEach(({ node }) => {
      newNav[node.key] = false;
      (node.aliases || []).forEach((ak) => { newNav[ak] = false; });
    });
    newPerms.navVisibility = newNav;
    CRUD_MODULE_ROWS.forEach((m) => {
      newPerms[m.key] = { view: false, create: false, edit: false, delete: false, approve: false, reject: false, export: false };
    });
    setUserPermissionsForm(newPerms);
  };

  const handleSaveUserPermissions = async () => {
    if (!selectedUserId) return;
    setSavingUserPerms(true);
    setSystemSuccess('');
    setSystemError('');
    try {
      await api.put(`/users/${selectedUserId}`, {
        customPermissions: userPermissionsForm,
      });
      setUsersList((prev) =>
        prev.map((u) => (u._id === selectedUserId ? { ...u, customPermissions: userPermissionsForm } : u))
      );
      if (selectedUserObj) {
        setSelectedUserObj((prev) => ({ ...prev, customPermissions: userPermissionsForm }));
      }
      setHasUnsavedUserPerms(false);
      if (selectedUserId === user?._id) {
        await refreshPermissions();
      }
      setSystemSuccess(
        `✓ Selected user privileges saved successfully! Permissions and visibility for ${selectedUserObj?.name || 'user'} are permanently stored and active immediately.`
      );
      setTimeout(() => setSystemSuccess(''), 7000);
    } catch (err) {
      console.error('Failed to save selected user permissions:', err);
      setSystemError(err.response?.data?.message || 'Failed to update selected user access.');
      setTimeout(() => setSystemError(''), 7000);
    } finally {
      setSavingUserPerms(false);
    }
  };

  // ── Developer / Owner Controls Handlers (Matching Screenshots) ──
  const handleDevModuleToggle = async (moduleKey, newValue) => {
    const targetCompanyId =
      user?.role === 'developer' && selectedSettingsCompanyId
        ? selectedSettingsCompanyId
        : user?.company || systemForm.companyId || null;

    const modulePatch =
      moduleKey === 'salesMarketing'
        ? { salesMarketing: newValue, cashSales: newValue, creditSales: newValue }
        : (moduleKey === 'cashSales' || moduleKey === 'creditSales') && newValue === true
          ? { [moduleKey]: true, salesMarketing: true }
          : { [moduleKey]: newValue };

    setSystemForm((prev) => {
      const updatedModules = { ...(prev.modulesEnabled || {}), ...modulePatch };
      const next = { ...prev, modulesEnabled: updatedModules };
      if (moduleKey === 'digitalMenu') {
        next.digitalMenuEnabled = newValue;
      }
      return next;
    });

    try {
      if (toggleModule) {
        const res = await toggleModule(modulePatch, newValue, targetCompanyId);
        if (res?.data) {
          setSystemForm((prev) => ({ ...prev, ...res.data }));
          await refreshPermissions(res.data, targetCompanyId);
        }
      } else {
        const payload = { modulesEnabled: modulePatch };
        if (targetCompanyId) payload.companyId = targetCompanyId;
        if (moduleKey === 'digitalMenu') payload.digitalMenuEnabled = newValue;
        const res = await api.put('/settings', payload);
        if (res.data) {
          setSystemForm((prev) => ({ ...prev, ...res.data }));
          await refreshPermissions(res.data, targetCompanyId);
        }
      }
      const labelMap = {
        salesMarketing: 'Sales and Marketing MS',
        cashSales: 'Cash Sales',
        creditSales: 'Credit Sales',
        accounting: 'Finance & Expenses Suite',
        items: 'Inventory & Items Suite',
        digitalMenu: 'Digital Menu Suite',
      };
      setSystemSuccess(`"${labelMap[moduleKey] || moduleKey}" updated for this company.`);
      setTimeout(() => setSystemSuccess(''), 3000);
    } catch (err) {
      setSystemError(err.response?.data?.message || 'Failed to update module licensing status.');
      setTimeout(() => setSystemError(''), 4000);
    }
  };

  const handleDevAdminThemeToggle = async (newValue) => {
    const targetCompanyId =
      user?.role === 'developer' && selectedSettingsCompanyId
        ? selectedSettingsCompanyId
        : user?.company || systemForm.companyId || null;
    setSystemForm((prev) => ({ ...prev, allowAdminThemeCustomization: newValue }));
    try {
      const payload = { allowAdminThemeCustomization: newValue };
      if (targetCompanyId) payload.companyId = targetCompanyId;
      const res = await api.put('/settings', payload);
      if (res.data) {
        setSystemForm((prev) => ({ ...prev, ...res.data }));
        await refreshPermissions(res.data, targetCompanyId);
      }
      setSystemSuccess(`Company Admin Theme & Icon Customization set to ${newValue ? 'ALLOWED (VISIBLE TO ADMIN)' : 'RESTRICTED / HIDDEN'}.`);
      setTimeout(() => setSystemSuccess(''), 3000);
    } catch (err) {
      setSystemError(err.response?.data?.message || 'Failed to update theme customization delegation.');
      setTimeout(() => setSystemError(''), 4000);
    }
  };

  const handleDevIconModeToggle = async (newValue) => {
    const targetCompanyId =
      user?.role === 'developer' && selectedSettingsCompanyId
        ? selectedSettingsCompanyId
        : user?.company || systemForm.companyId || null;
    const updatedTheme = {
      ...(themeConfig || {}),
      iconLibrary: newValue ? 'material' : 'classic',
      colorfulIcons: newValue,
    };
    if (saveThemeAndSidebar) {
      await saveThemeAndSidebar(updatedTheme, undefined, targetCompanyId);
    }
    setSystemSuccess(`Icon mode updated to ${newValue ? 'Modern Material UI Icons Mode' : 'Classic Clean Mode'}.`);
    setTimeout(() => setSystemSuccess(''), 3000);
  };

  const handleDevThemeSelect = async (themeId) => {
    const selectedTheme = THEMES?.find((t) => t.id === themeId);
    if (!selectedTheme) return;
    const targetCompanyId =
      user?.role === 'developer' && selectedSettingsCompanyId
        ? selectedSettingsCompanyId
        : user?.company || systemForm.companyId || null;
    const updatedTheme = {
      ...(themeConfig || {}),
      theme: selectedTheme.id,
      accentColor: selectedTheme.accentDefault || 'blue',
    };
    if (saveThemeAndSidebar) {
      await saveThemeAndSidebar(updatedTheme, undefined, targetCompanyId);
    }
    setSystemSuccess(`Sidebar appearance theme updated to "${selectedTheme.name}".`);
    setTimeout(() => setSystemSuccess(''), 3000);
  };

  // Printer Management Handlers
  const handleAddPrinter = (e) => {
    e.preventDefault();
    if (!newPrinterForm.name.trim()) return;
    const newPrinter = {
      id: 'printer_' + Date.now(),
      name: newPrinterForm.name.trim(),
      type: newPrinterForm.type,
      paperWidth: Number(newPrinterForm.paperWidth) || 80,
      autoPrint: Boolean(newPrinterForm.autoPrint),
      ip: newPrinterForm.ip.trim() || '192.168.1.100',
      isDefault: (systemForm.printers || []).length === 0,
    };
    const updatedPrinters = [...(systemForm.printers || []), newPrinter];
    setSystemForm((prev) => ({ ...prev, printers: updatedPrinters }));
    setAddPrinterModal(false);
    setNewPrinterForm({ name: '', type: 'thermal_80mm', paperWidth: 80, autoPrint: true, ip: '192.168.1.205' });
  };

  const handleDeletePrinter = (id) => {
    if (!window.confirm('Are you sure you want to remove this printer?')) return;
    const updated = (systemForm.printers || []).filter((p) => p.id !== id);
    setSystemForm((prev) => ({ ...prev, printers: updated }));
  };

  const handleSetDefaultPrinter = (id) => {
    const updated = (systemForm.printers || []).map((p) => ({
      ...p,
      isDefault: p.id === id,
    }));
    setSystemForm((prev) => ({ ...prev, printers: updated }));
  };

  // Copy Catalog Link
  const handleCopyCatalogLink = () => {
    const url = `${window.location.origin}/catalog`;
    navigator.clipboard.writeText(url);
    setCopiedLink(true);
    setTimeout(() => setCopiedLink(false), 2500);
  };

  // Flattened hierarchical sidebar rows for Role & User Access matrices
  const roleNavRows = React.useMemo(
    () => flattenSidebarRows(SIDEBAR_NAV_ITEMS, expandedRoleNavGroups, navSearch),
    [expandedRoleNavGroups, navSearch]
  );

  const userNavRows = React.useMemo(
    () => flattenSidebarRows(SIDEBAR_NAV_ITEMS, expandedUserNavGroups, userNavSearch),
    [expandedUserNavGroups, userNavSearch]
  );

  const toggleRoleNavGroup = (key) => {
    setExpandedRoleNavGroups((prev) => ({ ...prev, [key]: prev[key] === false }));
  };

  const toggleUserNavGroup = (key) => {
    setExpandedUserNavGroups((prev) => ({ ...prev, [key]: prev[key] === false }));
  };

  const displayedRoles = React.useMemo(() => {
    if (navRoleFilter === 'all') return MATRIX_ROLES;
    return MATRIX_ROLES.filter((r) => r.key === navRoleFilter);
  }, [navRoleFilter]);

  const filteredUsersList = React.useMemo(() => {
    return usersList.filter((u) => {
      if (userRoleFilter !== 'all' && u.role !== userRoleFilter) return false;
      if (!userPermSearch.trim()) return true;
      const q = userPermSearch.toLowerCase().trim();
      return (
        (u.name && u.name.toLowerCase().includes(q)) ||
        (u.username && u.username.toLowerCase().includes(q)) ||
        (u.email && u.email.toLowerCase().includes(q)) ||
        (u.role && u.role.toLowerCase().includes(q))
      );
    });
  }, [usersList, userRoleFilter, userPermSearch]);

  const userOverrideCount = React.useMemo(() => {
    if (!userPermissionsForm || typeof userPermissionsForm !== 'object') return 0;
    let count = 0;
    Object.keys(userPermissionsForm).forEach((k) => {
      if (k === 'navVisibility') {
        count += Object.keys(userPermissionsForm.navVisibility || {}).length;
      } else if (typeof userPermissionsForm[k] === 'object' && userPermissionsForm[k] !== null) {
        count += Object.keys(userPermissionsForm[k]).length;
      } else {
        count += 1;
      }
    });
    return count;
  }, [userPermissionsForm]);

  const roleBadgeColor = {
    admin: 'bg-brass-100 text-brass-800 border-brass-300',
    manager: 'bg-emerald-50 text-emerald-700 border-emerald-200',
    storekeeper: 'bg-blue-50 text-blue-700 border-blue-200',
  }[user?.role || 'storekeeper'];

  return (
    <div className="space-y-6 pb-12">
      {/* ── Modern Account & System Settings Header (Matching Screenshot) ── */}
      <div className="flex flex-col sm:flex-row sm:items-start sm:justify-between gap-4 pb-2">
        <div>
          <h1 className="font-display text-2xl sm:text-3xl font-black tracking-tight text-ink-900">
            Account &amp; System Settings
          </h1>
        </div>

        <div className="flex items-center gap-3 self-start sm:self-center flex-wrap">
          {/* Developer-Only Target Company Selector (isolates updates to chosen company) */}
          {user?.role === 'developer' && registeredCompanies.length > 0 && (
            <div className="flex items-center gap-1.5 rounded-full border border-indigo-200 bg-indigo-50/70 pl-2.5 pr-1 py-0.5 text-xs">
              <Building2 size={13} className="text-indigo-600 shrink-0" />
              <span className="text-[11px] font-bold text-indigo-800 whitespace-nowrap">Company:</span>
              <SearchableSelect
                value={selectedSettingsCompanyId}
                onChange={(e) => {
                  setHasUnsavedPerms(false);
                  setSelectedSettingsCompanyId(e.target.value);
                }}
                searchPlaceholder="Search company..."
                className="w-44 h-7 rounded-full border border-indigo-200 bg-white px-2.5 text-[11px] font-bold text-indigo-900 outline-none"
              >
                {registeredCompanies.map((c) => (
                  <option key={c._id} value={c._id}>
                    {c.name} {c.tinNumber ? `(${c.tinNumber})` : ''}
                  </option>
                ))}
              </SearchableSelect>
            </div>
          )}

          {/* Real-Time Functional Save Badge (Header Location — shown only outside Role Privileges tab) */}
          {hasUnsavedPerms && currentTab !== 'permissions' && (
            <button
              type="button"
              onClick={handleSystemSubmit}
              disabled={systemSaving}
              className="inline-flex items-center gap-2 rounded-xl bg-gradient-to-r from-amber-500 to-amber-600 hover:from-amber-600 hover:to-amber-700 text-white px-3.5 py-1.5 text-xs font-bold shadow-md hover:shadow-amber-500/25 transition active:scale-95 disabled:opacity-60 cursor-pointer animate-in fade-in"
              title="You have unsaved changes. Click to save now!"
            >
              <span className="relative flex h-2 w-2">
                <span className="animate-ping absolute inline-flex h-full w-full rounded-full bg-white opacity-80" />
                <span className="relative inline-flex rounded-full h-2 w-2 bg-white" />
              </span>
              <Save size={13} className={systemSaving ? 'animate-spin' : ''} />
              <span>{systemSaving ? 'Saving…' : 'Save Changes'}</span>
            </button>
          )}

          {/* Session Timeout Pill */}
          <div className="inline-flex items-center gap-1.5 rounded-full border border-ink-200 bg-white px-3 py-1.5 text-xs font-semibold text-ink-600 shadow-xs">
            <Clock size={13} className="text-ink-400" />
            <span>Timeout: {timeoutMinutes > 0 ? `${timeoutMinutes}m` : 'Off'}</span>
          </div>

          {/* Active User Pill (Matching Screenshot top-right) */}
          <div className="inline-flex items-center gap-2.5 rounded-full border border-ink-200 bg-white px-3 py-1 text-xs font-semibold text-ink-700 shadow-xs">
            <div className="flex h-7 w-7 items-center justify-center rounded-full bg-blue-600 text-xs font-black text-white uppercase shadow-xs">
              {user?.name?.[0] || 'S'}
            </div>
            <div className="text-left leading-tight pr-1">
              <p className="font-bold text-ink-900 text-xs">{user?.name || 'System Developer'}</p>
              <p className="text-[10px] text-ink-400 font-semibold">{user?.role === 'developer' ? 'Dev' : user?.role}</p>
            </div>
          </div>
        </div>
      </div>

      {/* ── Single Horizontal Settings Navigation Bar (Exact Match to Screenshot) ── */}
      <div className="flex border-b border-ink-200 space-x-1 sm:space-x-3 overflow-x-auto no-scrollbar scroll-smooth bg-white px-1">
        {SETTINGS_TABS.map((tab) => {
          if (tab.devOnly && user?.role !== 'developer') return null;
          if (tab.adminOnly && !hasRole('admin') && user?.role !== 'developer') return null;
          const isActive = currentTab === tab.id || (tab.id === 'dev' && (currentTab === 'modules' || currentTab === 'appearance' || currentTab === 'sidebar'));
          const Icon = tab.icon;
          const isDevTab = tab.id === 'dev';

          return (
            <button
              key={tab.id}
              onClick={() => setTab(tab.id)}
              className={`flex items-center gap-2 border-b-2 px-3 py-3 text-xs sm:text-sm font-semibold transition whitespace-nowrap ${isActive
                ? isDevTab
                  ? 'border-amber-500 text-amber-600 font-bold'
                  : 'border-blue-600 text-blue-600 font-bold'
                : isDevTab
                  ? 'border-transparent text-amber-700 hover:text-amber-900'
                  : 'border-transparent text-ink-500 hover:text-ink-800'
                }`}
            >
              <Icon size={16} className={isDevTab ? 'text-amber-500' : isActive ? 'text-blue-600' : 'text-ink-400'} />
              <span>{tab.label}</span>
              {tab.id === 'permissions' && hasUnsavedPerms && (
                <span className="relative flex h-2 w-2" title="Unsaved changes pending">
                  <span className="animate-ping absolute inline-flex h-full w-full rounded-full bg-amber-400 opacity-75" />
                  <span className="relative inline-flex rounded-full h-2 w-2 bg-amber-500" />
                </span>
              )}
              {tab.badge && (
                <span className="rounded-full bg-amber-100 text-amber-900 text-[9px] font-black px-2 py-0.5 uppercase tracking-wide border border-amber-200 shadow-xs">
                  {tab.badge}
                </span>
              )}
            </button>
          );
        })}
      </div>

      {/* ── Tab 1: Profile ── */}
      {currentTab === 'profile' && (
        <div className="grid grid-cols-1 gap-6 lg:grid-cols-3">
          {/* Identity Card */}
          <Card className="lg:col-span-1 flex flex-col items-center text-center p-6">
            {/* Avatar with Photo Upload */}
            <div className="relative mb-3 group">
              <div className="flex h-24 w-24 items-center justify-center rounded-2xl bg-gradient-to-br from-blue-600 to-indigo-700 text-3xl font-black text-white shadow-md overflow-hidden ring-4 ring-white border border-ink-100">
                {user?.avatar ? (
                  <img
                    src={user.avatar}
                    alt={user?.name}
                    className="h-full w-full object-cover"
                  />
                ) : (
                  user?.name?.[0]?.toUpperCase() || 'U'
                )}
              </div>

              {/* Upload Badge Button */}
              <label
                className={`absolute -bottom-1 -right-1 flex h-8 w-8 cursor-pointer items-center justify-center rounded-full bg-blue-600 text-white shadow-md ring-2 ring-white transition hover:bg-blue-700 hover:scale-105 ${avatarUploading ? 'animate-pulse pointer-events-none opacity-80' : ''
                  }`}
                title="Upload profile photo"
              >
                <Camera size={15} />
                <input
                  type="file"
                  accept="image/png, image/jpeg, image/webp"
                  className="hidden"
                  onChange={handleAvatarUpload}
                  disabled={avatarUploading}
                />
              </label>
            </div>
            {/* Photo Action Buttons */}
            <div className="flex items-center gap-2 mb-2">
              <label className="cursor-pointer inline-flex items-center gap-1.5 rounded-lg border border-ink-200 bg-white px-2.5 py-1 text-[11px] font-semibold text-ink-700 shadow-xs hover:bg-ink-50 hover:border-ink-300 transition">
                <Upload size={12} className="text-blue-600" />
                {avatarUploading ? 'Uploading...' : user?.avatar ? 'Change Photo' : 'Upload Photo'}
                <input
                  type="file"
                  accept="image/png, image/jpeg, image/webp"
                  className="hidden"
                  onChange={handleAvatarUpload}
                  disabled={avatarUploading}
                />
              </label>

              {user?.avatar && (
                <button
                  type="button"
                  onClick={handleRemoveAvatar}
                  disabled={avatarUploading}
                  className="inline-flex items-center gap-1 rounded-lg border border-red-200 bg-red-50/50 px-2 py-1 text-[11px] font-semibold text-red-600 hover:bg-red-100 transition"
                  title="Remove profile photo"
                >
                  <Trash2 size={11} /> Remove
                </button>
              )}
            </div>
            <h3 className="font-display text-lg font-bold text-ink-900">{user?.name}</h3>
            <p className="text-xs text-ink-400 mt-0.5">{user?.email}</p>

            <span className={`mt-3 inline-flex items-center rounded-full border px-3 py-1 text-xs font-bold capitalize ${roleBadgeColor}`}>
              {user?.role} Account
            </span>

            <div className="mt-6 w-full border-t border-ink-100 pt-4 text-left text-xs space-y-2.5 text-ink-500">
              <div className="flex justify-between">
                <span>Account Status:</span>
                <span className="font-semibold text-emerald-600 flex items-center gap-1">
                  <CheckCircle2 size={13} /> Active
                </span>
              </div>
              <div className="flex justify-between">
                <span>Enterprise:</span>
                <span className="font-semibold text-ink-800">Sharp Plus</span>
              </div>
              <div className="flex justify-between">
                <span>Contact Phone:</span>
                <span className="font-semibold text-ink-800">{user?.phone || 'Not specified'}</span>
              </div>
            </div>
          </Card>
          {/* Edit Profile Form */}
          <Card className="lg:col-span-2">
            <h3 className="font-display text-base font-bold text-ink-900 mb-5">
              Personal Information
            </h3>

            {profileSuccess && (
              <div className="mb-4 flex items-center gap-2 rounded-xl bg-emerald-50 border border-emerald-200 p-3 text-xs text-emerald-700">
                <CheckCircle2 size={16} className="flex-shrink-0" />
                <span>{profileSuccess}</span>
              </div>
            )}
            {profileError && (
              <div className="mb-4 flex items-center gap-2 rounded-xl bg-red-50 border border-red-200 p-3 text-xs text-red-600">
                <AlertCircle size={16} className="flex-shrink-0" />
                <span>{profileError}</span>
              </div>
            )}

            <form onSubmit={handleProfileSubmit} className="space-y-4">
              <div>
                <label className="block text-xs font-semibold text-ink-700 mb-1">
                  Full Name
                </label>
                <div className="relative">
                  <User size={15} className="absolute left-3 top-1/2 -translate-y-1/2 text-ink-300" />
                  <input
                    type="text"
                    required
                    value={profileForm.name}
                    onChange={(e) => setProfileForm({ ...profileForm, name: e.target.value })}
                    className="w-full rounded-xl border border-ink-200 py-2.5 pl-9 pr-3 text-sm outline-none focus:border-blue-500 focus:ring-1 focus:ring-blue-500"
                    placeholder="e.g. company Admin"
                  />
                </div>
              </div>
              <div>
                <label className="block text-xs font-semibold text-ink-700 mb-1">
                  Email Address (Login Account)
                </label>
                <div className="relative">
                  <Mail size={15} className="absolute left-3 top-1/2 -translate-y-1/2 text-ink-300" />
                  <input
                    type="email"
                    required
                    value={profileForm.email}
                    onChange={(e) => setProfileForm({ ...profileForm, email: e.target.value })}
                    className="w-full rounded-xl border border-ink-200 py-2.5 pl-9 pr-3 text-sm outline-none focus:border-blue-500 focus:ring-1 focus:ring-blue-500"
                    placeholder="admin@company.com"
                  />
                </div>
              </div>
              <div>
                <label className="block text-xs font-semibold text-ink-700 mb-1">
                  Contact Phone Number
                </label>
                <div className="relative">
                  <Phone size={15} className="absolute left-3 top-1/2 -translate-y-1/2 text-ink-300" />
                  <input
                    type="text"
                    value={profileForm.phone}
                    onChange={(e) => setProfileForm({ ...profileForm, phone: e.target.value })}
                    className="w-full rounded-xl border border-ink-200 py-2.5 pl-9 pr-3 text-sm outline-none focus:border-blue-500 focus:ring-1 focus:ring-blue-500"
                    placeholder="+251 911 000 000"
                  />
                </div>
              </div>
              <div className="pt-2 flex justify-end">
                <Button type="submit" disabled={profileSaving} className="bg-blue-600 hover:bg-blue-700 text-white">
                  <Save size={15} /> {profileSaving ? 'Saving…' : 'Save Changes'}
                </Button>
              </div>
            </form>
          </Card>
        </div>
      )}
      {/* ── Tab 2: Security & Password ── */}
      {currentTab === 'security' && (
        <div className="max-w-2xl">
          <Card>
            <div className="flex items-center gap-2 mb-5">
              <span className="rounded-lg bg-blue-50 p-1.5 text-blue-600">
                <KeyRound size={16} />
              </span>
              <h3 className="font-display text-base font-bold text-ink-900">
                Change Password
              </h3>
            </div>

            {passwordSuccess && (
              <div className="mb-4 flex items-center gap-2 rounded-xl bg-emerald-50 border border-emerald-200 p-3 text-xs text-emerald-700">
                <CheckCircle2 size={16} className="flex-shrink-0" />
                <span>{passwordSuccess}</span>
              </div>
            )}
            {passwordError && (
              <div className="mb-4 flex items-center gap-2 rounded-xl bg-red-50 border border-red-200 p-3 text-xs text-red-600">
                <AlertCircle size={16} className="flex-shrink-0" />
                <span>{passwordError}</span>
              </div>
            )}

            <form onSubmit={handlePasswordSubmit} className="space-y-4">
              <div>
                <label className="block text-xs font-semibold text-ink-700 mb-1">
                  Current Password
                </label>
                <div className="relative">
                  <Lock size={15} className="absolute left-3 top-1/2 -translate-y-1/2 text-ink-300" />
                  <input
                    type="password"
                    required
                    value={passwordForm.currentPassword}
                    onChange={(e) => setPasswordForm({ ...passwordForm, currentPassword: e.target.value })}
                    className="w-full rounded-xl border border-ink-200 py-2.5 pl-9 pr-3 text-sm outline-none focus:border-blue-500 focus:ring-1 focus:ring-blue-500"
                    placeholder="••••••••"
                  />
                </div>
              </div>

              <div>
                <label className="block text-xs font-semibold text-ink-700 mb-1">
                  New Password
                </label>
                <div className="relative">
                  <KeyRound size={15} className="absolute left-3 top-1/2 -translate-y-1/2 text-ink-300" />
                  <input
                    type="password"
                    required
                    minLength={6}
                    value={passwordForm.newPassword}
                    onChange={(e) => setPasswordForm({ ...passwordForm, newPassword: e.target.value })}
                    className="w-full rounded-xl border border-ink-200 py-2.5 pl-9 pr-3 text-sm outline-none focus:border-blue-500 focus:ring-1 focus:ring-blue-500"
                    placeholder="At least 6 characters"
                  />
                </div>
              </div>

              <div>
                <label className="block text-xs font-semibold text-ink-700 mb-1">
                  Confirm New Password
                </label>
                <div className="relative">
                  <KeyRound size={15} className="absolute left-3 top-1/2 -translate-y-1/2 text-ink-300" />
                  <input
                    type="password"
                    required
                    minLength={6}
                    value={passwordForm.confirmPassword}
                    onChange={(e) => setPasswordForm({ ...passwordForm, confirmPassword: e.target.value })}
                    className="w-full rounded-xl border border-ink-200 py-2.5 pl-9 pr-3 text-sm outline-none focus:border-blue-500 focus:ring-1 focus:ring-blue-500"
                    placeholder="Repeat new password"
                  />
                </div>
              </div>

              <div className="rounded-xl bg-ink-50 p-3 text-xs text-ink-500 space-y-1">
                <p className="font-semibold text-ink-700">Security Recommendation:</p>
                <p>• Avoid reusing common passwords.</p>
                <p>• Remember that this password is also used for voucher check, approval, and receipt gates.</p>
              </div>

              <div className="pt-2 flex justify-end">
                <Button type="submit" disabled={passwordSaving} className="bg-blue-600 hover:bg-blue-700 text-white">
                  <Lock size={15} /> {passwordSaving ? 'Updating…' : 'Update Password'}
                </Button>
              </div>
            </form>
          </Card>

          {/* Session Inactivity Timeout Card */}
          <Card className="mt-6">
            <div className="flex items-center justify-between mb-5">
              <div className="flex items-center gap-2">
                <span className="rounded-lg bg-amber-50 p-1.5 text-amber-600">
                  <Clock size={16} />
                </span>
                <h3 className="font-display text-base font-bold text-ink-900">
                  Session Inactivity &amp; Auto-Logout
                </h3>
              </div>
              <span className={`text-[11px] font-bold px-2.5 py-1 rounded-full border ${timeoutMinutes === 0
                ? 'bg-slate-100 text-slate-600 border-slate-300'
                : 'bg-emerald-50 text-emerald-700 border-emerald-200'
                }`}>
                {timeoutMinutes === 0 ? 'Auto-Logout: Disabled' : `Active Policy: ${timeoutMinutes} min idle`}
              </span>
            </div>

            {sessionTimeoutSuccess && (
              <div className="mb-4 flex items-center gap-2 rounded-xl bg-emerald-50 border border-emerald-200 p-3 text-xs text-emerald-700 animate-in fade-in">
                <CheckCircle2 size={16} className="flex-shrink-0" />
                <span>{sessionTimeoutSuccess}</span>
              </div>
            )}

            <div className="space-y-4">
              <div>
                <label className="block text-xs font-semibold text-ink-700 mb-2">
                  Choose Inactivity Idle Timeout Duration:
                </label>
                <div className="grid grid-cols-1 sm:grid-cols-2 gap-2.5">
                  {TIMEOUT_OPTIONS.map((opt) => {
                    const isSelected = timeoutMinutes === opt.value;
                    return (
                      <button
                        key={opt.value}
                        type="button"
                        onClick={() => {
                          setTimeoutMinutes(opt.value);
                          setSessionTimeoutSuccess(`Session timeout updated to ${opt.label}.`);
                          setTimeout(() => setSessionTimeoutSuccess(''), 3500);
                        }}
                        className={`flex items-center justify-between p-3 rounded-xl border text-left transition ${isSelected
                          ? 'border-blue-600 bg-blue-50/70 text-blue-900 ring-1 ring-blue-500'
                          : 'border-ink-200 bg-white text-ink-700 hover:border-ink-300 hover:bg-ink-50/50'
                          }`}
                      >
                        <div>
                          <p className="text-xs font-bold leading-tight">{opt.label}</p>
                          <p className="text-[10px] text-ink-400 mt-0.5">
                            {opt.value === 0
                              ? 'Remain logged in indefinitely'
                              : opt.value === 2
                                ? 'Recommended security standard'
                                : `Signs out after ${opt.value} minutes idle`}
                          </p>
                        </div>
                        {isSelected && (
                          <span className="flex h-5 w-5 shrink-0 items-center justify-center rounded-full bg-blue-600 text-white">
                            <Check size={12} strokeWidth={3} />
                          </span>
                        )}
                      </button>
                    );
                  })}
                </div>
              </div>

              <div className="rounded-xl border border-amber-200/80 bg-amber-50/60 p-3 text-xs text-amber-900 space-y-1">
                <p className="font-semibold flex items-center gap-1.5 text-amber-900">
                  <Shield size={14} className="text-amber-600" />
                  How Auto-Logout Protects You:
                </p>
                <p className="text-[11px] text-amber-800 leading-relaxed">
                  • 35 seconds prior to auto-logout, a warning dialog appears allowing you to extend your session with 1 click.
                </p>
                <p className="text-[11px] text-amber-800 leading-relaxed">
                  • Any active keystrokes, item scanning, or navigation instantly refreshes your session timer.
                </p>
              </div>
            </div>
          </Card>
        </div>
      )}

      {/* ── Tab 3: company & System Config (Admin Only) ── */}
      {currentTab === 'system' && hasRole('admin') && (
        <div className="space-y-6">
          <Card className="max-w-3xl">
            <div className="flex items-center justify-between mb-6">
              <div className="flex items-center gap-2">
                <span className="rounded-lg bg-brass-100 p-1.5 text-brass-700">
                  <Building size={16} />
                </span>
                <h3 className="font-display text-base font-bold text-ink-900">
                  company &amp; Inventory Parameters
                </h3>
              </div>
              <span className="rounded-full bg-brass-50 border border-brass-200 px-2.5 py-0.5 text-xs font-bold text-brass-800">
                Admin Exclusive
              </span>
            </div>

            {systemSuccess && (
              <div className="mb-4 flex items-center gap-2 rounded-xl bg-emerald-50 border border-emerald-200 p-3 text-xs text-emerald-700">
                <CheckCircle2 size={16} className="flex-shrink-0" />
                <span>{systemSuccess}</span>
              </div>
            )}
            {systemError && (
              <div className="mb-4 flex items-center gap-2 rounded-xl bg-red-50 border border-red-200 p-3 text-xs text-red-600">
                <AlertCircle size={16} className="flex-shrink-0" />
                <span>{systemError}</span>
              </div>
            )}

            {/* Active Company Ownership Badge */}
            <div className="mb-6 rounded-2xl bg-gradient-to-r from-indigo-900/10 via-slate-900/5 to-indigo-900/10 border border-indigo-200/60 p-4">
              <div className="flex flex-col sm:flex-row sm:items-center justify-between gap-3">
                <div className="flex items-center gap-3">
                  <div className="flex h-12 w-12 items-center justify-center rounded-2xl bg-white border border-slate-200 p-1 text-white font-black text-lg shadow-sm overflow-hidden">
                    <img
                      src={systemForm.companyLogo || '/logo.png'}
                      alt={systemForm.companyName || 'Company Logo'}
                      className="h-full w-full object-contain rounded-xl"
                    />
                  </div>
                  <div>
                    <h3 className="text-base font-black text-ink-900">{systemForm.companyName}</h3>
                    <p className="text-xs text-indigo-600 font-semibold">
                      Registered Owner: {systemForm.ownerName || user?.name || 'Primary Admin'} {systemForm.ownerEmail ? `(${systemForm.ownerEmail})` : ''}
                    </p>
                  </div>
                </div>
                <div className="flex items-center gap-2">
                  <span className="inline-flex items-center gap-1 px-2.5 py-1 rounded-full text-[11px] font-bold bg-emerald-100 text-emerald-800">
                    <CheckCircle2 size={12} /> System Active
                  </span>
                  {systemForm.tinNumber && (
                    <span className="text-xs text-ink-500 font-medium">
                      TIN: <strong>{systemForm.tinNumber}</strong>
                    </span>
                  )}
                </div>
              </div>
            </div>

            <form onSubmit={handleSystemSubmit} className="space-y-5">
              <div className="grid grid-cols-1 gap-4 sm:grid-cols-2">
                <div>
                  <label className="block text-xs font-semibold text-ink-700 mb-1">
                    Company / Organization Name
                  </label>
                  <div className="relative">
                    <Building2 size={15} className="absolute left-3 top-1/2 -translate-y-1/2 text-ink-300" />
                    <input
                      type="text"
                      required
                      value={systemForm.companyName}
                      onChange={(e) => setSystemForm({ ...systemForm, companyName: e.target.value })}
                      className="w-full rounded-xl border border-ink-200 py-2.5 pl-9 pr-3 text-sm outline-none focus:border-blue-500 font-medium"
                      placeholder="e.g. Acme Trading PLC"
                    />
                  </div>
                </div>

                <div>
                  <label className="block text-xs font-semibold text-ink-700 mb-1">
                    Trade / Brand Name
                  </label>
                  <div className="relative">
                    <Building size={15} className="absolute left-3 top-1/2 -translate-y-1/2 text-ink-300" />
                    <input
                      type="text"
                      value={systemForm.tradeName || ''}
                      onChange={(e) => setSystemForm({ ...systemForm, tradeName: e.target.value })}
                      className="w-full rounded-xl border border-ink-200 py-2.5 pl-9 pr-3 text-sm outline-none focus:border-blue-500"
                      placeholder="e.g. Acme Stores"
                    />
                  </div>
                </div>

                <div>
                  <label className="block text-xs font-semibold text-ink-700 mb-1">
                    TIN / Business Registration Number
                  </label>
                  <div className="relative">
                    <FileBadge2 size={15} className="absolute left-3 top-1/2 -translate-y-1/2 text-ink-300" />
                    <input
                      type="text"
                      value={systemForm.tinNumber || ''}
                      onChange={(e) => setSystemForm({ ...systemForm, tinNumber: e.target.value })}
                      className="w-full rounded-xl border border-ink-200 py-2.5 pl-9 pr-3 text-sm outline-none focus:border-blue-500"
                      placeholder="e.g. 0012345678"
                    />
                  </div>
                </div>

                <div>
                  <label className="block text-xs font-semibold text-ink-700 mb-1">
                    VAT Registration Number (Separate from TIN)
                  </label>
                  <div className="relative">
                    <FileBadge2 size={15} className="absolute left-3 top-1/2 -translate-y-1/2 text-ink-300" />
                    <input
                      type="text"
                      value={systemForm.vatNumber || ''}
                      onChange={(e) => setSystemForm({ ...systemForm, vatNumber: e.target.value })}
                      className="w-full rounded-xl border border-ink-200 py-2.5 pl-9 pr-3 text-sm outline-none focus:border-blue-500"
                      placeholder="e.g. 1023580012"
                    />
                  </div>
                </div>

                <div>
                  <label className="block text-xs font-semibold text-ink-700 mb-1">
                    Currency Symbol / Code
                  </label>
                  <div className="relative">
                    <Coins size={15} className="absolute left-3 top-1/2 -translate-y-1/2 text-ink-300" />
                    <input
                      type="text"
                      required
                      value={systemForm.currency}
                      onChange={(e) => setSystemForm({ ...systemForm, currency: e.target.value })}
                      className="w-full rounded-xl border border-ink-200 py-2.5 pl-9 pr-3 text-sm outline-none focus:border-blue-500 font-bold"
                      placeholder="ETB"
                    />
                  </div>
                </div>

                <div>
                  <label className="block text-xs font-semibold text-ink-700 mb-1">
                    Official Contact Email
                  </label>
                  <div className="relative">
                    <Mail size={15} className="absolute left-3 top-1/2 -translate-y-1/2 text-ink-300" />
                    <input
                      type="email"
                      value={systemForm.systemEmail}
                      onChange={(e) => setSystemForm({ ...systemForm, systemEmail: e.target.value })}
                      className="w-full rounded-xl border border-ink-200 py-2.5 pl-9 pr-3 text-sm outline-none focus:border-blue-500"
                      placeholder="info@Sharp Plus.com"
                    />
                  </div>
                </div>

                <div>
                  <label className="block text-xs font-semibold text-ink-700 mb-1">
                    Official Phone
                  </label>
                  <div className="relative">
                    <Phone size={15} className="absolute left-3 top-1/2 -translate-y-1/2 text-ink-300" />
                    <input
                      type="text"
                      value={systemForm.phone}
                      onChange={(e) => setSystemForm({ ...systemForm, phone: e.target.value })}
                      className="w-full rounded-xl border border-ink-200 py-2.5 pl-9 pr-3 text-sm outline-none focus:border-blue-500"
                      placeholder="+251 911 000 111"
                    />
                  </div>
                </div>

                <div className="sm:col-span-2">
                  <label className="block text-xs font-semibold text-ink-700 mb-1">
                    Physical Address / Headquarters Location
                  </label>
                  <div className="relative">
                    <MapPin size={15} className="absolute left-3 top-1/2 -translate-y-1/2 text-ink-300" />
                    <input
                      type="text"
                      value={systemForm.address}
                      onChange={(e) => setSystemForm({ ...systemForm, address: e.target.value })}
                      className="w-full rounded-xl border border-ink-200 py-2.5 pl-9 pr-3 text-sm outline-none focus:border-blue-500"
                      placeholder="Addis Ababa, Ethiopia"
                    />
                  </div>
                </div>

                <div>
                  <label className="block text-xs font-semibold text-ink-700 mb-1">
                    City / Region
                  </label>
                  <input
                    type="text"
                    value={systemForm.city || ''}
                    onChange={(e) => setSystemForm({ ...systemForm, city: e.target.value })}
                    className="w-full rounded-xl border border-ink-200 py-2.5 px-3 text-sm outline-none focus:border-blue-500"
                    placeholder="Addis Ababa"
                  />
                </div>

                <div>
                  <label className="block text-xs font-semibold text-ink-700 mb-1">
                    Country
                  </label>
                  <input
                    type="text"
                    value={systemForm.country || ''}
                    onChange={(e) => setSystemForm({ ...systemForm, country: e.target.value })}
                    className="w-full rounded-xl border border-ink-200 py-2.5 px-3 text-sm outline-none focus:border-blue-500"
                    placeholder="Ethiopia"
                  />
                </div>

                <div className="sm:col-span-2">
                  <label className="block text-xs font-semibold text-ink-700 mb-1">
                    Company Logo URL
                  </label>
                  <input
                    type="text"
                    value={systemForm.companyLogo || ''}
                    onChange={(e) => setSystemForm({ ...systemForm, companyLogo: e.target.value })}
                    className="w-full rounded-xl border border-ink-200 py-2.5 px-3 text-sm outline-none focus:border-blue-500"
                    placeholder="https://... or /logo.png"
                  />
                </div>

                <div>
                  <label className="block text-xs font-semibold text-ink-700 mb-1">
                    Default Low Stock Safety Threshold (Units)
                  </label>
                  <input
                    type="number"
                    min={1}
                    value={systemForm.lowStockThresholdDefault}
                    onChange={(e) => setSystemForm({ ...systemForm, lowStockThresholdDefault: Number(e.target.value) })}
                    className="w-full rounded-xl border border-ink-200 py-2.5 px-3 text-sm outline-none focus:border-blue-500"
                  />
                </div>

                <div>
                  <label className="block text-xs font-semibold text-ink-700 mb-1">
                    Applicable VAT / Tax Rate (%)
                  </label>
                  <input
                    type="number"
                    min={0}
                    max={100}
                    value={systemForm.taxRate}
                    onChange={(e) => setSystemForm({ ...systemForm, taxRate: Number(e.target.value) })}
                    className="w-full rounded-xl border border-ink-200 py-2.5 px-3 text-sm outline-none focus:border-blue-500"
                  />
                </div>
              </div>

              {/* Toggles */}
              <div className="space-y-3 pt-2 border-t border-ink-100">
                <label className="flex items-center gap-3 cursor-pointer">
                  <input
                    type="checkbox"
                    checked={systemForm.autoGenerateVoucherNo}
                    onChange={(e) => setSystemForm({ ...systemForm, autoGenerateVoucherNo: e.target.checked })}
                    className="h-4 w-4 rounded border-ink-300 text-blue-600 focus:ring-blue-500"
                  />
                  <div>
                    <p className="text-xs font-semibold text-ink-900">Auto-generate Voucher Numbers</p>
                    <p className="text-[11px] text-ink-400">Automatically creates serial voucher codes (e.g. CGRV-2026-001) if left blank</p>
                  </div>
                </label>

                <label className="flex items-center gap-3 cursor-pointer">
                  <input
                    type="checkbox"
                    checked={systemForm.allowNegativeStock}
                    onChange={(e) => setSystemForm({ ...systemForm, allowNegativeStock: e.target.checked })}
                    className="h-4 w-4 rounded border-ink-300 text-blue-600 focus:ring-blue-500"
                  />
                  <div>
                    <p className="text-xs font-semibold text-ink-900">Permit Negative Stock Quantities</p>
                    <p className="text-[11px] text-ink-400">Allows issuing or disposing stock even when logged balance is below zero</p>
                  </div>
                </label>
              </div>

              <div className="pt-3 flex justify-end">
                <Button type="submit" disabled={systemSaving} className="bg-blue-600 hover:bg-blue-700 text-white">
                  <Save size={15} /> {systemSaving ? 'Saving Settings…' : 'Save company Settings'}
                </Button>
              </div>
            </form>
          </Card>

          {/* ── Pricing & Cost Parameters Card ── */}
          <Card className="mt-6 max-w-3xl">
            <div className="flex items-center justify-between mb-6">
              <div className="flex items-center gap-2">
                <span className="rounded-lg bg-emerald-50 p-1.5 text-emerald-600">
                  <Coins size={16} />
                </span>
                <h3 className="font-display text-base font-bold text-ink-900">Pricing &amp; Cost Parameters</h3>
              </div>
              <span className="rounded-full border border-amber-200 bg-amber-50 px-2.5 py-0.5 text-[11px] font-bold text-amber-700">Admin Exclusive</span>
            </div>

            {/* Live Preview */}
            {(() => {
              const adjType = systemForm.rawMaterialPriceAdjustType;
              const adjVal = Number(systemForm.rawMaterialPriceAdjustValue) || 0;
              const cont = Number(systemForm.contingencyPercent) || 0;
              const ovhd = Number(systemForm.overheadPercent) || 0;
              const fc = Math.max(Number(systemForm.defaultArticleCostPercent) || 30, 1);
              // Example: raw material cost = 357.90 ETB (from the screenshot)
              const exampleRaw = 357.90;
              const adjCost = adjType === 'percent'
                ? exampleRaw * (1 + adjVal / 100)
                : exampleRaw + adjVal;
              const withCont = adjCost * (1 + cont / 100);
              const total = withCont * (1 + ovhd / 100);
              const selling = total / (fc / 100);
              const fmt = (n) => `ETB ${n.toLocaleString('en-US', { minimumFractionDigits: 2, maximumFractionDigits: 2 })}`;

              return (
                <div className="rounded-2xl border border-emerald-100 bg-gradient-to-br from-emerald-50 to-teal-50 p-4 mb-6">
                  <p className="text-[11px] font-bold uppercase tracking-wider text-emerald-700 mb-3">Live Preview (example: {fmt(exampleRaw)} raw material cost)</p>
                  <div className="grid grid-cols-2 gap-2 sm:grid-cols-3 lg:grid-cols-6 text-xs">
                    {[
                      { label: 'Adjusted Cost', value: fmt(adjCost), color: 'text-ink-700' },
                      { label: `+ Contingency ${cont}%`, value: fmt(withCont - adjCost), color: 'text-amber-600' },
                      { label: 'After Contingency', value: fmt(withCont), color: 'text-ink-700' },
                      { label: `+ Overhead ${ovhd}%`, value: fmt(total - withCont), color: 'text-violet-600' },
                      { label: 'Total Cost', value: fmt(total), color: 'text-ink-900 font-black' },
                      { label: `Selling @ ${fc}% FC`, value: fmt(selling), color: 'text-emerald-700 font-black' },
                    ].map(({ label, value, color }) => (
                      <div key={label} className="rounded-xl bg-white border border-emerald-100 px-3 py-2 text-center">
                        <p className="text-[10px] text-ink-400 mb-0.5">{label}</p>
                        <p className={`font-bold ${color}`}>{value}</p>
                      </div>
                    ))}
                  </div>
                  {/* Selling price at all benchmarks */}
                  <div className="mt-3 flex flex-wrap gap-2">
                    {[30, 35, 40, 50].map(pct => (
                      <span key={pct} className="rounded-lg bg-white border border-emerald-200 px-2.5 py-1 text-[11px] font-semibold text-emerald-800">
                        Article cost {pct}% → Sell at {fmt(total / (pct / 100))}
                      </span>
                    ))}
                  </div>
                </div>
              );
            })()}

            <form onSubmit={handleSystemSubmit} className="space-y-5">
              {/* Raw Material Price Adjustment */}
              <div className="rounded-2xl border border-ink-100 bg-ink-50/30 p-4 space-y-3">
                <p className="text-xs font-bold text-ink-800">Raw Material Price Adjustment</p>
                <p className="text-[11px] text-ink-400">Apply a global adjustment to all raw material unit costs before calculating recipe costs. Use this to simulate future price increases.</p>
                <div className="flex items-center gap-3">
                  <div className="flex rounded-xl border border-ink-200 overflow-hidden">
                    {[
                      { val: 'percent', label: '% Percent' },
                      { val: 'fixed', label: 'ETB Fixed' },
                    ].map(opt => (
                      <button
                        key={opt.val}
                        type="button"
                        onClick={() => setSystemForm(p => ({ ...p, rawMaterialPriceAdjustType: opt.val }))}
                        className={`px-4 py-2 text-xs font-semibold transition ${systemForm.rawMaterialPriceAdjustType === opt.val
                          ? 'bg-blue-600 text-white'
                          : 'bg-white text-ink-600 hover:bg-ink-50'
                          }`}
                      >
                        {opt.label}
                      </button>
                    ))}
                  </div>
                  <div className="relative flex-1 max-w-[160px]">
                    <input
                      type="number"
                      min="0"
                      step="0.01"
                      value={systemForm.rawMaterialPriceAdjustValue}
                      onChange={e => setSystemForm(p => ({ ...p, rawMaterialPriceAdjustValue: e.target.value }))}
                      className="w-full rounded-xl border border-ink-200 py-2.5 pl-3 pr-10 text-sm outline-none focus:border-blue-500 focus:ring-1 focus:ring-blue-500"
                      placeholder="0"
                    />
                    <span className="absolute right-3 top-1/2 -translate-y-1/2 text-xs font-bold text-ink-400">
                      {systemForm.rawMaterialPriceAdjustType === 'percent' ? '%' : 'ETB'}
                    </span>
                  </div>
                  {Number(systemForm.rawMaterialPriceAdjustValue) > 0 && (
                    <span className="text-[11px] font-semibold text-amber-600 bg-amber-50 border border-amber-200 px-2.5 py-1 rounded-lg">
                      {systemForm.rawMaterialPriceAdjustType === 'percent'
                        ? `+${systemForm.rawMaterialPriceAdjustValue}% on all material costs`
                        : `+ETB ${systemForm.rawMaterialPriceAdjustValue} per unit`}
                    </span>
                  )}
                </div>
              </div>

              {/* Contingency & Overhead */}
              <div className="grid grid-cols-1 gap-4 sm:grid-cols-2">
                <div>
                  <label className="block text-xs font-bold text-ink-700 mb-1.5">
                    Contingency % <span className="font-normal text-ink-400">(waste, spoilage, price buffer)</span>
                  </label>
                  <div className="relative">
                    <input
                      type="number"
                      min="0"
                      max="100"
                      step="0.1"
                      value={systemForm.contingencyPercent}
                      onChange={e => setSystemForm(p => ({ ...p, contingencyPercent: e.target.value }))}
                      className="w-full rounded-xl border border-ink-200 py-2.5 pl-3 pr-10 text-sm outline-none focus:border-blue-500 focus:ring-1 focus:ring-blue-500"
                      placeholder="10"
                    />
                    <span className="absolute right-3 top-1/2 -translate-y-1/2 text-xs font-bold text-amber-500">%</span>
                  </div>
                  <p className="text-[10px] text-ink-400 mt-1">Added to raw material cost. Industry standard: 5–15%</p>
                </div>
                <div>
                  <label className="block text-xs font-bold text-ink-700 mb-1.5">
                    Overhead % <span className="font-normal text-ink-400">(electricity, labour, equipment)</span>
                  </label>
                  <div className="relative">
                    <input
                      type="number"
                      min="0"
                      max="100"
                      step="0.1"
                      value={systemForm.overheadPercent}
                      onChange={e => setSystemForm(p => ({ ...p, overheadPercent: e.target.value }))}
                      className="w-full rounded-xl border border-ink-200 py-2.5 pl-3 pr-10 text-sm outline-none focus:border-blue-500 focus:ring-1 focus:ring-blue-500"
                      placeholder="25"
                    />
                    <span className="absolute right-3 top-1/2 -translate-y-1/2 text-xs font-bold text-violet-500">%</span>
                  </div>
                  <p className="text-[10px] text-ink-400 mt-1">Applied after contingency. Industry standard: 20–30%</p>
                </div>
              </div>

              {/* Default Article Cost % */}
              <div>
                <label className="block text-xs font-bold text-ink-700 mb-1.5">
                  Default Article Cost % <span className="font-normal text-ink-400">(used to calculate suggested selling price)</span>
                </label>
                <div className="flex items-center gap-4">
                  <div className="relative w-48">
                    <input
                      type="number"
                      min="1"
                      max="100"
                      step="1"
                      value={systemForm.defaultArticleCostPercent}
                      onChange={e => setSystemForm(p => ({ ...p, defaultArticleCostPercent: e.target.value }))}
                      className="w-full rounded-xl border border-ink-200 py-2.5 pl-3 pr-10 text-sm outline-none focus:border-blue-500 focus:ring-1 focus:ring-blue-500"
                      placeholder="30"
                    />
                    <span className="absolute right-3 top-1/2 -translate-y-1/2 text-xs font-bold text-emerald-600">%</span>
                  </div>
                  <div className="flex gap-2">
                    {[25, 30, 35, 40].map(pct => (
                      <button
                        key={pct}
                        type="button"
                        onClick={() => setSystemForm(p => ({ ...p, defaultArticleCostPercent: pct }))}
                        className={`rounded-lg px-3 py-1.5 text-xs font-bold transition border ${Number(systemForm.defaultArticleCostPercent) === pct
                          ? 'bg-emerald-600 text-white border-emerald-600'
                          : 'bg-white text-ink-600 border-ink-200 hover:border-emerald-400 hover:text-emerald-700'
                          }`}
                      >
                        {pct}%
                      </button>
                    ))}
                  </div>
                </div>
                <p className="text-[10px] text-ink-400 mt-1">
                  If total cost = ETB 492, at 30% Article cost → suggested price = ETB 1,640. Industry standard: 28–35%
                </p>
              </div>

              {systemSuccess && (
                <div className="flex items-center gap-2 rounded-xl bg-emerald-50 border border-emerald-200 p-3 text-xs text-emerald-700">
                  <CheckCircle2 size={14} className="flex-shrink-0" /> {systemSuccess}
                </div>
              )}
              {systemError && (
                <div className="flex items-center gap-2 rounded-xl bg-red-50 border border-red-200 p-3 text-xs text-red-700">
                  <AlertCircle size={14} className="flex-shrink-0" /> {systemError}
                </div>
              )}

              {/* ── Bulk Product Selling Price Adjustment ── */}
              <div className="rounded-2xl overflow-hidden border border-blue-100">
                {/* Header */}
                <div className="flex items-center justify-between px-5 py-4 bg-gradient-to-r from-blue-600 to-indigo-600">
                  <div className="flex items-center gap-3">
                    <div className="flex h-9 w-9 items-center justify-center rounded-xl bg-white/20">
                      <Sparkles size={18} className="text-white" />
                    </div>
                    <div>
                      <p className="text-sm font-black text-white">Bulk Product Price Increase</p>
                      <p className="text-[11px] text-blue-200">Apply a % increase to all product selling prices at once</p>
                    </div>
                  </div>
                  <span className="rounded-full bg-white/20 px-3 py-1 text-[11px] font-bold text-white">Permanent Action</span>
                </div>

                <div className="p-5 space-y-4 bg-blue-50/30">
                  <p className="text-xs text-ink-600">
                    Use this when your menu prices need to increase across the board — for example, a 10% price rise due to inflation.
                    This <strong>permanently updates</strong> the selling price stored on every active product.
                  </p>

                  {/* Input row */}
                  <div className="flex items-center gap-3 flex-wrap">
                    <div className="relative">
                      <input
                        type="number"
                        min="0.01"
                        max="500"
                        step="0.1"
                        value={bulkPricePercent}
                        onChange={e => { setBulkPricePercent(e.target.value); setBulkPriceError(''); setBulkPriceSuccess(''); }}
                        placeholder="e.g. 10"
                        className="w-36 rounded-xl border-2 border-blue-200 bg-white py-2.5 pl-4 pr-10 text-sm font-bold outline-none focus:border-blue-500 focus:ring-2 focus:ring-blue-200"
                      />
                      <span className="absolute right-3 top-1/2 -translate-y-1/2 text-sm font-black text-blue-500">%</span>
                    </div>

                    {/* Live example */}
                    {Number(bulkPricePercent) > 0 && (
                      <div className="flex items-center gap-2 flex-wrap">
                        {[100, 250, 500, 1000].map(ex => (
                          <div key={ex} className="rounded-xl border border-blue-200 bg-white px-3 py-2 text-center">
                            <p className="text-[10px] text-ink-400">ETB {ex} →</p>
                            <p className="text-xs font-black text-blue-700">
                              ETB {(ex * (1 + Number(bulkPricePercent) / 100)).toFixed(2)}
                            </p>
                          </div>
                        ))}
                      </div>
                    )}
                  </div>

                  {/* Quick % buttons */}
                  <div className="flex gap-2 flex-wrap">
                    <p className="text-[11px] font-semibold text-ink-500 self-center">Quick:</p>
                    {[5, 10, 15, 20, 25].map(pct => (
                      <button
                        key={pct}
                        type="button"
                        onClick={() => { setBulkPricePercent(pct); setBulkPriceError(''); }}
                        className={`rounded-lg px-3 py-1.5 text-xs font-bold border transition ${Number(bulkPricePercent) === pct
                          ? 'bg-blue-600 text-white border-blue-600'
                          : 'bg-white text-ink-600 border-ink-200 hover:border-blue-400 hover:text-blue-700'
                          }`}
                      >
                        +{pct}%
                      </button>
                    ))}
                  </div>

                  {/* Feedback */}
                  {bulkPriceSuccess && (
                    <div className="flex items-center gap-2 rounded-xl bg-emerald-50 border border-emerald-200 p-3 text-xs font-semibold text-emerald-700">
                      <CheckCircle2 size={14} className="flex-shrink-0" /> {bulkPriceSuccess}
                    </div>
                  )}
                  {bulkPriceError && (
                    <div className="flex items-center gap-2 rounded-xl bg-red-50 border border-red-200 p-3 text-xs font-semibold text-red-700">
                      <AlertCircle size={14} className="flex-shrink-0" /> {bulkPriceError}
                    </div>
                  )}

                  <button
                    type="button"
                    onClick={handleBulkPriceApply}
                    disabled={bulkPriceApplying || !Number(bulkPricePercent)}
                    className="inline-flex items-center gap-2 rounded-xl bg-blue-600 px-5 py-2.5 text-sm font-bold text-white hover:bg-blue-700 transition disabled:opacity-40 disabled:cursor-not-allowed shadow-sm"
                  >
                    {bulkPriceApplying
                      ? <><Sparkles size={15} className="animate-spin" /> Applying…</>
                      : <><Sparkles size={15} /> Apply +{bulkPricePercent || '0'}% to All Products</>
                    }
                  </button>
                </div>
              </div>

              <div className="pt-2 flex justify-end">
                <Button type="submit" disabled={systemSaving} className="bg-emerald-600 hover:bg-emerald-700 text-white">
                  <Save size={15} /> {systemSaving ? 'Saving…' : 'Save Pricing Settings'}
                </Button>
              </div>
            </form>
          </Card>

          {/* Company Appearance Customizer (Controlled by Developer) */}
          {systemForm.allowAdminThemeCustomization !== false && (
            <Card className="max-w-3xl">
              <div className="flex items-center justify-between pb-4 border-b border-ink-100 mb-4">
                <div className="flex items-center gap-3">
                  <div className="flex h-10 w-10 items-center justify-center rounded-xl bg-purple-50 text-purple-600 border border-purple-100">
                    <Palette size={20} />
                  </div>
                  <div>
                    <h3 className="font-bold text-sm text-ink-900">Company Appearance &amp; Brand Color Theme</h3>
                  </div>
                </div>
                <span className="rounded-md bg-emerald-50 text-emerald-700 text-[10px] font-bold px-2 py-0.5 border border-emerald-200">
                  DELEGATED TO ADMIN
                </span>
              </div>

              <div className="grid grid-cols-1 sm:grid-cols-3 gap-4 pt-1">
                {[
                  { id: 'navy', name: 'Royal Midnight Navy', description: 'Signature deep navy & sapphire blue glow', swatchBg: '#0b1528', glowBg: '#2563eb' },
                  { id: 'black', name: 'Charcoal & Onyx Slate', description: 'Ultra modern dark carbon & indigo accents', swatchBg: '#09090b', glowBg: '#6366f1' },
                  { id: 'warm', name: 'Espresso Caramel Dark', description: 'Artisan bakery dark coffee & amber highlights', swatchBg: '#1c1917', glowBg: '#d97706' },
                ].map((th) => {
                  const isSelected = activeTheme?.id === th.id || themeConfig?.theme === th.id;
                  return (
                    <div
                      key={th.id}
                      onClick={() => handleDevThemeSelect(th.id)}
                      className={`p-3.5 rounded-2xl border cursor-pointer transition relative flex flex-col justify-between ${isSelected
                        ? 'border-amber-400 bg-amber-50/20 ring-2 ring-amber-400/20 shadow-xs'
                        : 'border-ink-200 bg-white hover:border-ink-300'
                        }`}
                    >
                      <div>
                        <div className="flex items-center justify-between mb-3">
                          <div className="h-10 w-20 rounded-xl relative flex items-center justify-center border border-white/10 shadow-xs" style={{ backgroundColor: th.swatchBg }}>
                            <div className="h-4 w-4 rounded-full shadow-xs" style={{ backgroundColor: th.glowBg }} />
                          </div>
                          <div className="flex items-center gap-2">
                            <span className="rounded bg-slate-100 text-slate-600 text-[10px] font-bold px-1.5 py-0.5">DARK</span>
                            <div className={`h-5 w-5 rounded-full flex items-center justify-center transition ${isSelected ? 'bg-amber-500 text-white shadow-xs' : 'border border-ink-300'}`}>
                              {isSelected && <Check size={12} strokeWidth={3} />}
                            </div>
                          </div>
                        </div>
                        <h5 className="font-bold text-xs text-ink-900">{th.name}</h5>
                      </div>
                    </div>
                  );
                })}
              </div>
            </Card>
          )}
        </div>
      )}

      {/* ── Tab: Role Privileges ── */}
      {currentTab === 'permissions' && (hasRole('admin') || user?.role === 'developer') && (
        <div className="w-full flex flex-col lg:flex-row items-start gap-4">
          {/* Flexible Settings Content Column */}
          <div className="flex-1 min-w-0 w-full space-y-6 order-2 lg:order-1">
            {systemSuccess && currentTab === 'permissions' && (
              <div className="flex items-center justify-between gap-3 rounded-2xl bg-emerald-600 text-white p-4 shadow-sm border border-emerald-500 animate-in fade-in duration-300">
                <div className="flex items-center gap-3">
                  <span className="flex h-9 w-9 items-center justify-center rounded-xl bg-white/20 text-white flex-shrink-0">
                    <CheckCircle2 size={22} className="stroke-[2.5]" />
                  </span>
                  <div>
                    <p className="text-xs font-black uppercase tracking-wider text-emerald-100">
                      Changes Successfully Saved &amp; Active
                    </p>
                    <p className="text-xs font-semibold text-white mt-0.5 leading-relaxed">
                      {systemSuccess}
                    </p>
                  </div>
                </div>
                <button
                  type="button"
                  onClick={() => setSystemSuccess('')}
                  className="text-white/80 hover:text-white text-xs font-bold px-2 py-1 rounded-lg hover:bg-white/10 transition"
                  title="Dismiss notice"
                >
                  ✕
                </button>
              </div>
            )}

            {systemError && currentTab === 'permissions' && (
              <div className="flex items-center justify-between gap-3 rounded-2xl bg-rose-600 text-white p-4 shadow-sm border border-rose-500 animate-in fade-in duration-300">
                <div className="flex items-center gap-3">
                  <span className="flex h-9 w-9 items-center justify-center rounded-xl bg-white/20 text-white flex-shrink-0">
                    <AlertCircle size={22} className="stroke-[2.5]" />
                  </span>
                  <div>
                    <p className="text-xs font-black uppercase tracking-wider text-rose-100">
                      Save Failed
                    </p>
                    <p className="text-xs font-semibold text-white mt-0.5">
                      {systemError}
                    </p>
                  </div>
                </div>
                <button
                  type="button"
                  onClick={() => setSystemError('')}
                  className="text-white/80 hover:text-white text-xs font-bold px-2 py-1 rounded-lg hover:bg-white/10 transition"
                  title="Dismiss error"
                >
                  ✕
                </button>
              </div>
            )}

            {/* Role Privileges Header: Scope Switcher */}
            <div className="flex flex-col sm:flex-row sm:items-center justify-between gap-3 bg-white p-4 rounded-2xl border border-ink-100 shadow-xs">
              <div className="flex items-center gap-3 min-w-0">
                <div className="flex h-11 w-11 items-center justify-center rounded-xl bg-gradient-to-br from-blue-600 to-indigo-700 text-white shadow-xs flex-shrink-0">
                  {privilegeScope === 'user' ? <User size={22} /> : <Shield size={22} />}
                </div>
                <h3 className="text-base font-black text-ink-900 tracking-tight">
                  {privilegeScope === 'user' ? 'Selected User Access & Individual Privileges' : 'System Role Privileges & Visibility Matrix'}
                </h3>
              </div>

              <div className="flex items-center gap-1.5 p-1 bg-slate-100 rounded-xl border border-slate-200 shrink-0 self-start sm:self-auto">
                <button
                  type="button"
                  onClick={() => setPrivilegeScope('role')}
                  className={`flex items-center gap-2 px-3.5 py-2 rounded-lg text-xs font-bold whitespace-nowrap transition cursor-pointer ${privilegeScope === 'role'
                    ? 'bg-white text-blue-700 shadow-xs'
                    : 'text-slate-600 hover:text-slate-900'
                    }`}
                >
                  <Shield size={14} className={privilegeScope === 'role' ? 'text-blue-600' : 'text-slate-400'} />
                  <span>By System Role</span>
                </button>
                <button
                  type="button"
                  onClick={() => setPrivilegeScope('user')}
                  className={`flex items-center gap-2 px-3.5 py-2 rounded-lg text-xs font-bold whitespace-nowrap transition cursor-pointer ${privilegeScope === 'user'
                    ? 'bg-blue-600 text-white shadow-xs'
                    : 'text-slate-600 hover:text-slate-900'
                    }`}
                >
                  <Users size={14} className={privilegeScope === 'user' ? 'text-white' : 'text-slate-400'} />
                  <span>By Selected User</span>
                  {usersList.length > 0 && (
                    <span className={`px-1.5 py-0.2 rounded-full text-[10px] font-bold ${privilegeScope === 'user' ? 'bg-white/20 text-white' : 'bg-slate-200 text-slate-700'
                      }`}>
                      {usersList.length}
                    </span>
                  )}
                </button>
              </div>
            </div>

            {privilegeScope === 'role' && (
              <>
                {/* Main Matrix Card */}
                <Card className="p-6 border border-ink-100 shadow-sm rounded-2xl bg-white">
                  {/* Header with shield icon */}
                  <div className="flex flex-col sm:flex-row sm:items-start justify-between gap-4 pb-5 border-b border-ink-100">
                    <div className="flex items-center gap-3">
                      <div className="flex h-11 w-11 items-center justify-center rounded-xl bg-blue-50 border border-blue-100 text-blue-600">
                        <Shield size={22} className="stroke-[2.2]" />
                      </div>
                      <h2 className="text-lg font-black text-ink-900 tracking-tight">
                        System Roles &amp; Permissions Matrix
                      </h2>
                    </div>

                    <div className="flex items-center gap-2 self-end sm:self-auto">
                      <button
                        type="button"
                        onClick={handleResetCapabilityDefaults}
                        className="inline-flex items-center gap-1.5 rounded-xl border border-ink-200 bg-white px-3.5 py-2 text-xs font-semibold text-ink-600 hover:bg-ink-50 transition shadow-xs"
                      >
                        <RotateCcw size={13} /> Reset Defaults
                      </button>
                    </div>
                  </div>

                  {/* Bulk Action Controls Bar for Capabilities */}
                  <div className="mt-4 rounded-xl border border-ink-200/80 bg-slate-50/70 p-3.5 space-y-3">
                    <div className="flex flex-col sm:flex-row sm:items-center justify-between gap-2.5">
                      <div className="flex items-center gap-2">
                        <span className="flex h-6 w-6 items-center justify-center rounded-md bg-blue-100 text-blue-700">
                          <SlidersHorizontal size={13} />
                        </span>
                        <span className="text-xs font-bold text-ink-800 uppercase tracking-wide">
                          Capability Controls
                        </span>
                      </div>

                      <div className="flex flex-wrap items-center gap-2 text-xs">
                        <button
                          type="button"
                          onClick={() => setExpandedRoleNavGroups(getAllNavGroupKeys())}
                          className="inline-flex items-center gap-1 rounded-lg border border-ink-200 bg-white hover:bg-slate-100 px-2.5 py-1 text-[11px] font-bold text-ink-600 shadow-xs transition"
                        >
                          <ChevronDown size={13} /> Expand All
                        </button>
                        <button
                          type="button"
                          onClick={() => {
                            const collapsedMap = {};
                            Object.keys(getAllNavGroupKeys()).forEach((k) => { collapsedMap[k] = false; });
                            setExpandedRoleNavGroups(collapsedMap);
                          }}
                          className="inline-flex items-center gap-1 rounded-lg border border-ink-200 bg-white hover:bg-slate-100 px-2.5 py-1 text-[11px] font-bold text-ink-600 shadow-xs transition"
                        >
                          <ChevronRight size={13} /> Collapse All
                        </button>
                        <button
                          type="button"
                          onClick={() => handleSelectAllCapabilities(true)}
                          className="inline-flex items-center gap-1.5 rounded-lg border border-ink-200 bg-white hover:bg-blue-50 hover:border-blue-300 hover:text-blue-700 px-2.5 py-1 text-[11px] font-bold text-ink-700 shadow-xs transition"
                        >
                          <CheckSquare size={13} className="text-blue-600" />
                          <span>All ON</span>
                        </button>
                        <button
                          type="button"
                          onClick={() => handleSelectAllCapabilities(false)}
                          className="inline-flex items-center gap-1.5 rounded-lg border border-ink-200 bg-white hover:bg-red-50 hover:border-red-300 hover:text-red-700 px-2.5 py-1 text-[11px] font-bold text-ink-700 shadow-xs transition"
                        >
                          <Square size={13} className="text-red-600" />
                          <span>None (OFF)</span>
                        </button>
                      </div>
                    </div>
                  </div>

                  {/* Matrix Table matching exact Sidebar Menus (word by word) + Workflow Capabilities */}
                  <div className="overflow-x-auto mt-4 rounded-xl border border-ink-100">
                    <table className="w-full text-left text-sm">
                      <thead>
                        <tr className="border-b border-ink-100 bg-slate-50/70 text-xs font-bold text-ink-700">
                          <th className="py-3.5 px-4 font-bold">System Capability / Sidebar Menu</th>
                          {MATRIX_ROLES.map((r) => (
                            <th key={r.key} className="py-3.5 px-3 text-center font-bold">
                              <div className="flex flex-col items-center gap-1">
                                <span>{r.label}</span>
                                <div className="flex items-center gap-1 text-[10px] font-normal text-ink-400">
                                  <button
                                    type="button"
                                    onClick={() => handleBulkToggleCapabilityRole(r.key, true)}
                                    className="hover:text-blue-600 hover:underline font-bold"
                                    title={`Enable all capabilities & menus for ${r.label}`}
                                  >
                                    All
                                  </button>
                                  <span>/</span>
                                  <button
                                    type="button"
                                    onClick={() => handleBulkToggleCapabilityRole(r.key, false)}
                                    className="hover:text-red-600 hover:underline font-bold"
                                    title={`Disable all capabilities & menus for ${r.label}`}
                                  >
                                    None
                                  </button>
                                </div>
                              </div>
                            </th>
                          ))}
                        </tr>
                      </thead>
                      <tbody className="divide-y divide-ink-50 text-xs text-ink-800">
                        {roleNavRows.map((row) => {
                          if (row.type === 'section') {
                            return (
                              <tr key={`cap-sec-${row.sectionKey}`} className="bg-slate-100/80 border-y border-slate-200/80">
                                <td colSpan={MATRIX_ROLES.length + 1} className="py-2 px-4">
                                  <span className="text-[11px] font-black uppercase tracking-widest text-slate-700">
                                    {row.meta.title}
                                  </span>
                                </td>
                              </tr>
                            );
                          }

                          const { node, depth, isGroup, isExpanded } = row;
                          const paddingLeft = depth === 0 ? 'pl-4' : depth === 1 ? 'pl-9' : 'pl-14';
                          const exactLabel = getExactSidebarLabel(node);

                          return (
                            <tr
                              key={`cap-nav-${node.key}`}
                              className={`transition-colors ${isGroup ? 'bg-slate-50/55 hover:bg-slate-100/60' : 'hover:bg-slate-50/60'}`}
                            >
                              <td className={`py-2.5 pr-4 ${paddingLeft} font-medium text-ink-800 text-[13px]`}>
                                <div className="flex items-center justify-between gap-2">
                                  <div className="flex items-center gap-2 min-w-0">
                                    {isGroup ? (
                                      <button
                                        type="button"
                                        onClick={() => toggleRoleNavGroup(node.key)}
                                        className="flex h-5 w-5 shrink-0 items-center justify-center rounded-md border border-slate-200 bg-white text-slate-600 hover:bg-slate-100 cursor-pointer"
                                        title={isExpanded ? 'Collapse sub-menus' : 'Expand sub-menus'}
                                      >
                                        {isExpanded ? <ChevronDown size={13} /> : <ChevronRight size={13} />}
                                      </button>
                                    ) : depth > 0 ? (
                                      <span className="text-slate-300 font-mono text-xs select-none shrink-0">└─</span>
                                    ) : (
                                      <span className="h-1.5 w-1.5 rounded-full bg-blue-500 shrink-0" />
                                    )}
                                    <span className={`${isGroup ? 'font-bold text-ink-900' : 'font-medium text-ink-800'} truncate`}>
                                      {exactLabel}
                                    </span>
                                    {node.developerOnly && (
                                      <span className="px-1.5 py-0.5 rounded bg-purple-100 text-purple-700 text-[9px] font-black uppercase tracking-wider shrink-0">
                                        OWNER
                                      </span>
                                    )}
                                  </div>
                                  {!node.developerOnly && (
                                    <div className="flex items-center gap-1 text-[10px] font-bold opacity-75 hover:opacity-100 shrink-0">
                                      <button
                                        type="button"
                                        onClick={() => handleToggleNavRow(node.key, true)}
                                        className="px-1.5 py-0.5 rounded bg-blue-50 text-blue-700 hover:bg-blue-100 transition"
                                        title={`Allow ${exactLabel} for all roles`}
                                      >
                                        All
                                      </button>
                                      <button
                                        type="button"
                                        onClick={() => handleToggleNavRow(node.key, false)}
                                        className="px-1.5 py-0.5 rounded bg-red-50 text-red-700 hover:bg-red-100 transition"
                                        title={`Deny ${exactLabel} for all roles`}
                                      >
                                        None
                                      </button>
                                    </div>
                                  )}
                                </div>
                              </td>
                              {MATRIX_ROLES.map((r) => {
                                const locked = Boolean(node.developerOnly || (node.adminDeveloperOnly && r.key !== 'admin'));
                                const isChecked = locked ? false : getNavVisibility(node.key, r.key);
                                return (
                                  <td key={r.key} className="py-2.5 px-3 text-center">
                                    {locked ? (
                                      <span
                                        className="inline-flex items-center justify-center text-slate-300"
                                        title={node.developerOnly ? 'Platform Owner (Developer) only' : 'Admin & Developer only'}
                                      >
                                        <Lock size={13} />
                                      </span>
                                    ) : (
                                      <input
                                        type="checkbox"
                                        checked={isChecked}
                                        onChange={(e) => handleNavVisibilityToggle(node.key, r.key, e.target.checked)}
                                        className="h-4 w-4 rounded border-ink-300 text-blue-600 focus:ring-blue-500 cursor-pointer transition hover:border-blue-400"
                                      />
                                    )}
                                  </td>
                                );
                              })}
                            </tr>
                          );
                        })}

                        <tr className="bg-blue-50/70 border-y border-blue-200/70">
                          <td colSpan={MATRIX_ROLES.length + 1} className="py-2 px-4">
                            <span className="text-[11px] font-black uppercase tracking-widest text-blue-900">
                              WORKFLOW &amp; APPROVAL CAPABILITIES
                            </span>
                          </td>
                        </tr>

                        {CAPABILITIES.map((cap) => (
                          <tr key={cap.key} className="hover:bg-slate-50/60 transition-colors">
                            <td className="py-3 px-4 font-medium text-ink-800 text-[13px]">
                              <div className="flex items-center justify-between gap-2">
                                <span>{cap.label}</span>
                                <div className="flex items-center gap-1 text-[10px] font-bold opacity-75 hover:opacity-100">
                                  <button
                                    type="button"
                                    onClick={() => handleToggleCapabilityRow(cap.key, true)}
                                    className="px-1.5 py-0.5 rounded bg-blue-50 text-blue-700 hover:bg-blue-100 transition"
                                    title={`Enable ${cap.label} for all roles`}
                                  >
                                    All
                                  </button>
                                  <button
                                    type="button"
                                    onClick={() => handleToggleCapabilityRow(cap.key, false)}
                                    className="px-1.5 py-0.5 rounded bg-red-50 text-red-700 hover:bg-red-100 transition"
                                    title={`Disable ${cap.label} for all roles`}
                                  >
                                    None
                                  </button>
                                </div>
                              </div>
                            </td>
                            {MATRIX_ROLES.map((r) => {
                              const isChecked = systemForm.rolePermissions?.[cap.key]?.[r.key] !== undefined
                                ? Boolean(systemForm.rolePermissions[cap.key][r.key])
                                : (DEFAULT_CAPABILITY_DEFAULTS[cap.key]?.[r.key] ?? false);

                              return (
                                <td key={r.key} className="py-3 px-3 text-center">
                                  <input
                                    type="checkbox"
                                    checked={isChecked}
                                    onChange={(e) => handleCapabilityToggle(cap.key, r.key, e.target.checked)}
                                    className="h-4 w-4 rounded border-ink-300 text-blue-600 focus:ring-blue-500 cursor-pointer transition hover:border-blue-400"
                                  />
                                </td>
                              );
                            })}
                          </tr>
                        ))}
                      </tbody>
                    </table>
                  </div>
                </Card>

                {/* ── Sidebar Navigation Visibility Matrix Card (Matching Screenshot) ── */}
                <Card className="p-6 border border-ink-100 shadow-sm rounded-2xl bg-white space-y-4">
                  {/* Header */}
                  <div className="flex flex-col sm:flex-row sm:items-start justify-between pb-4 border-b border-ink-100 gap-4">
                    <div className="flex items-center gap-3">
                      <div className="flex h-11 w-11 items-center justify-center rounded-xl bg-emerald-50 border border-emerald-100 text-emerald-600">
                        <Layers size={22} className="stroke-[2.2]" />
                      </div>
                      <h3 className="text-lg font-black text-ink-900 tracking-tight">
                        Sidebar Menus &amp; Task Access Visibility
                      </h3>
                    </div>

                    <div className="flex items-center gap-2 self-end sm:self-auto">
                      <button
                        type="button"
                        onClick={handleResetNavDefaults}
                        className="inline-flex items-center gap-1.5 rounded-xl border border-ink-200 bg-white px-3.5 py-2 text-xs font-semibold text-ink-600 hover:bg-ink-50 transition shadow-xs"
                      >
                        <RotateCcw size={13} /> Reset Defaults
                      </button>
                    </div>
                  </div>

                  {/* Visibility Bulk Controls Bar */}
                  <div className="rounded-xl border border-ink-200/80 bg-slate-50/70 p-3.5 space-y-3">
                    <div className="flex flex-col sm:flex-row sm:items-center justify-between gap-2.5">
                      <div className="flex items-center gap-2">
                        <span className="flex h-6 w-6 items-center justify-center rounded-md bg-emerald-100 text-emerald-700">
                          <SlidersHorizontal size={13} />
                        </span>
                        <span className="text-xs font-bold text-ink-800 uppercase tracking-wide">
                          Visibility Controls
                        </span>
                      </div>

                      <div className="flex flex-wrap items-center gap-2 text-xs">
                        <button
                          type="button"
                          onClick={() => setExpandedRoleNavGroups(getAllNavGroupKeys())}
                          className="inline-flex items-center gap-1 rounded-lg border border-ink-200 bg-white hover:bg-slate-100 px-2.5 py-1 text-[11px] font-bold text-ink-600 shadow-xs transition"
                        >
                          <ChevronDown size={13} /> Expand All
                        </button>
                        <button
                          type="button"
                          onClick={() => {
                            const collapsedMap = {};
                            Object.keys(getAllNavGroupKeys()).forEach((k) => { collapsedMap[k] = false; });
                            setExpandedRoleNavGroups(collapsedMap);
                          }}
                          className="inline-flex items-center gap-1 rounded-lg border border-ink-200 bg-white hover:bg-slate-100 px-2.5 py-1 text-[11px] font-bold text-ink-600 shadow-xs transition"
                        >
                          <ChevronRight size={13} /> Collapse All
                        </button>
                        <button
                          type="button"
                          onClick={() => handleSelectAllNav(true)}
                          className="inline-flex items-center gap-1.5 rounded-lg border border-ink-200 bg-white hover:bg-emerald-50 hover:border-emerald-300 hover:text-emerald-700 px-2.5 py-1 text-[11px] font-bold text-ink-700 shadow-xs transition"
                        >
                          <CheckSquare size={13} className="text-emerald-600" />
                          <span>All Allowed (ON)</span>
                        </button>
                        <button
                          type="button"
                          onClick={() => handleSelectAllNav(false)}
                          className="inline-flex items-center gap-1.5 rounded-lg border border-ink-200 bg-white hover:bg-red-50 hover:border-red-300 hover:text-red-700 px-2.5 py-1 text-[11px] font-bold text-ink-700 shadow-xs transition"
                        >
                          <Square size={13} className="text-red-600" />
                          <span>Deny All (OFF)</span>
                        </button>
                      </div>
                    </div>
                  </div>

                  {/* Filter & Search Toolbar */}
                  <div className="flex flex-col sm:flex-row sm:items-center justify-between gap-3 pt-1">
                    <div className="relative flex-1 max-w-sm">
                      <Search size={14} className="absolute left-3.5 top-3 text-ink-400" />
                      <input
                        type="text"
                        value={navSearch}
                        onChange={(e) => setNavSearch(e.target.value)}
                        placeholder="Search exact sidebar menus or tasks..."
                        className="w-full rounded-xl border border-ink-200 pl-9 pr-8 py-2 text-xs outline-none focus:border-emerald-500 bg-white"
                      />
                      {navSearch && (
                        <button
                          type="button"
                          onClick={() => setNavSearch('')}
                          className="absolute right-2.5 top-2.5 text-xs text-ink-400 hover:text-ink-600"
                        >
                          ✕
                        </button>
                      )}
                    </div>

                    <div className="flex items-center gap-2">
                      <div className="flex items-center gap-1.5 text-xs font-semibold text-ink-600">
                        <Filter size={13} className="text-ink-400" />
                        <span>Role:</span>
                      </div>
                      <SearchableSelect
                        value={navRoleFilter}
                        onChange={(e) => setNavRoleFilter(e.target.value)}
                        className="rounded-xl border border-ink-200 px-3 py-1.5 text-xs font-bold text-ink-700 bg-white outline-none focus:border-emerald-500"
                      >
                        <option value="all">All Roles ({MATRIX_ROLES.length})</option>
                        {MATRIX_ROLES.map((r) => (
                          <option key={r.key} value={r.key}>{r.label}</option>
                        ))}
                      </SearchableSelect>
                    </div>
                  </div>

                  {/* Matrix Table */}
                  <div className="overflow-x-auto rounded-xl border border-ink-100">
                    <table className="min-w-full text-xs text-left">
                      <thead>
                        <tr className="border-b border-ink-100 bg-slate-50/80 text-ink-700 font-bold">
                          <th className="py-3 px-4 font-bold text-[13px] min-w-[360px]">Sidebar Menu / Task Context</th>
                          {displayedRoles.map((r) => (
                            <th key={r.key} className="py-3 px-3 text-center font-bold text-[13px] min-w-[100px]">
                              <div className="flex flex-col items-center gap-1">
                                <span>{r.label}</span>
                                <div className="flex items-center gap-1 text-[10px] font-normal text-ink-400">
                                  <button
                                    type="button"
                                    onClick={() => handleSelectAllNavForRole(r.key)}
                                    className="hover:text-emerald-600 hover:underline"
                                  >
                                    All
                                  </button>
                                  <span>/</span>
                                  <button
                                    type="button"
                                    onClick={() => handleDeselectAllNavForRole(r.key)}
                                    className="hover:text-red-600 hover:underline"
                                  >
                                    None
                                  </button>
                                </div>
                              </div>
                            </th>
                          ))}
                        </tr>
                      </thead>
                      <tbody className="divide-y divide-ink-50 text-ink-700">
                        {roleNavRows.length === 0 ? (
                          <tr>
                            <td colSpan={displayedRoles.length + 1} className="py-8 text-center text-xs text-ink-400 italic">
                              No sidebar menus or tasks match "{navSearch}".
                            </td>
                          </tr>
                        ) : (
                          roleNavRows.map((row) => {
                            if (row.type === 'section') {
                              return (
                                <tr key={`sec-${row.sectionKey}`} className="bg-slate-100/80 border-y border-slate-200/80">
                                  <td colSpan={displayedRoles.length + 1} className="py-2 px-4">
                                    <div className="flex items-center gap-2">
                                      <span className="text-[11px] font-black uppercase tracking-widest text-slate-700">
                                        {row.meta.title}
                                      </span>
                                    </div>
                                  </td>
                                </tr>
                              );
                            }

                            const { node, depth, isGroup, isExpanded, leafNodes } = row;
                            const paddingLeft = depth === 0 ? 'pl-4' : depth === 1 ? 'pl-9' : 'pl-14';

                            return (
                              <tr
                                key={node.key}
                                className={`transition-colors ${isGroup ? 'bg-slate-50/55 hover:bg-slate-100/60' : 'bg-white hover:bg-emerald-50/20'
                                  }`}
                              >
                                <td className={`py-2.5 pr-4 ${paddingLeft}`}>
                                  <div className="flex items-start justify-between gap-2">
                                    <div className="flex items-start gap-2 min-w-0">
                                      {isGroup ? (
                                        <button
                                          type="button"
                                          onClick={() => toggleRoleNavGroup(node.key)}
                                          className="mt-0.5 flex h-5 w-5 shrink-0 items-center justify-center rounded-md border border-slate-200 bg-white text-slate-600 hover:bg-slate-100 cursor-pointer"
                                          title={isExpanded ? 'Collapse menu tasks' : 'Expand menu tasks'}
                                        >
                                          {isExpanded ? <ChevronDown size={13} /> : <ChevronRight size={13} />}
                                        </button>
                                      ) : depth > 0 ? (
                                        <span className="mt-0.5 text-slate-300 font-mono text-xs select-none shrink-0">└─</span>
                                      ) : (
                                        <span className="mt-1.5 h-1.5 w-1.5 rounded-full bg-emerald-500 shrink-0" />
                                      )}

                                      <div className="min-w-0">
                                        <div className="flex items-center gap-2 flex-wrap">
                                          <span className={`text-[13px] ${isGroup ? 'font-extrabold text-ink-900' : 'font-semibold text-ink-800'}`} title={node.desc || ''}>
                                            {node.label}
                                          </span>
                                          {isGroup && leafNodes.length > 0 && (
                                            <span className="rounded-full bg-indigo-50 border border-indigo-200 px-2 py-0.5 text-[10px] font-bold text-indigo-700">
                                              {leafNodes.length} {leafNodes.length === 1 ? 'task' : 'tasks'}
                                            </span>
                                          )}
                                          {node.adminDeveloperOnly && (
                                            <span className="rounded-full bg-amber-50 border border-amber-200 px-2 py-0.5 text-[10px] font-bold text-amber-800">
                                              Admin &amp; Developer Only
                                            </span>
                                          )}
                                        </div>
                                      </div>
                                    </div>

                                    <div className="flex items-center gap-1 text-[10px] font-bold opacity-75 hover:opacity-100 shrink-0 mt-0.5">
                                      <button
                                        type="button"
                                        onClick={() => handleToggleNavRow(node.key, true)}
                                        className="px-1.5 py-0.5 rounded bg-emerald-50 text-emerald-700 hover:bg-emerald-100 transition"
                                        title={`Allow "${node.label}" for roles`}
                                      >
                                        All
                                      </button>
                                      <button
                                        type="button"
                                        onClick={() => handleToggleNavRow(node.key, false)}
                                        className="px-1.5 py-0.5 rounded bg-red-50 text-red-700 hover:bg-red-100 transition"
                                        title={`Deny "${node.label}" for roles`}
                                      >
                                        None
                                      </button>
                                    </div>
                                  </div>
                                </td>
                                {displayedRoles.map((r) => {
                                  const isChecked = getNavVisibility(node.key, r.key);
                                  const isLocked = Boolean(node.adminDeveloperOnly && r.key !== 'admin');

                                  return (
                                    <td key={r.key} className="py-3 px-3 text-center align-middle">
                                      <input
                                        type="checkbox"
                                        checked={isChecked}
                                        disabled={isLocked}
                                        onChange={(e) => handleNavVisibilityToggle(node.key, r.key, e.target.checked)}
                                        title={
                                          isLocked
                                            ? `${node.label} is restricted strictly to System Admin & Developer`
                                            : `${r.label}: ${node.label} — ${isChecked ? 'Allowed' : 'Denied'}`
                                        }
                                        className={`h-4 w-4 rounded border-ink-300 text-emerald-600 focus:ring-emerald-500 transition ${isLocked ? 'opacity-35 cursor-not-allowed' : 'cursor-pointer hover:border-emerald-400'
                                          }`}
                                      />
                                    </td>
                                  );
                                })}
                              </tr>
                            );
                          })
                        )}
                      </tbody>
                    </table>
                  </div>
                </Card>

                {/* ── Upgraded 7-Action Role-Based Permission Matrix Card ── */}
                <Card className="p-6 border border-ink-100 shadow-sm rounded-2xl bg-white space-y-5">
                  {/* Header with Title, Description & Action Buttons */}
                  <div className="flex flex-col lg:flex-row lg:items-start justify-between pb-4 border-b border-ink-100 gap-4">
                    <div className="flex items-center gap-3.5">
                      <div className="flex h-10 w-10 items-center justify-center rounded-xl bg-blue-50 text-blue-600 border border-blue-200/60 shadow-xs flex-shrink-0">
                        <Shield size={20} />
                      </div>
                      <div className="flex items-center gap-2">
                        <h3 className="font-display text-base font-bold text-ink-900">
                          CRUD Action Privileges — Role-Based Permission Matrix
                        </h3>
                        <span className="rounded-full bg-blue-50 border border-blue-200 px-2.5 py-0.5 text-[10px] font-black uppercase tracking-wider text-blue-700">
                          7 Actions
                        </span>
                      </div>
                    </div>

                    {/* Reset Control */}
                    <div className="flex items-center gap-2.5 self-end lg:self-center">
                      <button
                        type="button"
                        onClick={handleResetCrudDefaults}
                        className="inline-flex items-center gap-1.5 rounded-xl border border-ink-200 bg-white hover:bg-ink-50 px-3.5 py-2 text-xs font-bold text-ink-600 transition shadow-xs"
                        title="Reset CRUD permissions to standard defaults"
                      >
                        <RotateCcw size={13} className="text-ink-500" />
                        <span>Reset Defaults</span>
                      </button>
                    </div>
                  </div>

                  {/* Bulk Permission Controls Bar */}
                  <div className="rounded-xl border border-ink-200/80 bg-slate-50/70 p-3.5">
                    <div className="flex flex-col sm:flex-row sm:items-center justify-between gap-2.5">
                      <div className="flex items-center gap-2">
                        <span className="flex h-6 w-6 items-center justify-center rounded-md bg-blue-100 text-blue-700">
                          <SlidersHorizontal size={13} />
                        </span>
                        <span className="text-xs font-bold text-ink-800 uppercase tracking-wide">
                          Bulk Permission Controls
                        </span>
                      </div>

                      <div className="flex items-center gap-2 text-xs">
                        <button
                          type="button"
                          onClick={handleSelectAllCrud}
                          className="inline-flex items-center gap-1.5 rounded-lg border border-ink-200 bg-white hover:bg-blue-50 hover:border-blue-300 hover:text-blue-700 px-2.5 py-1 text-[11px] font-bold text-ink-700 shadow-xs transition"
                        >
                          <CheckSquare size={13} className="text-blue-600" />
                          <span>Select All</span>
                        </button>
                        <button
                          type="button"
                          onClick={handleDeselectAllCrud}
                          className="inline-flex items-center gap-1.5 rounded-lg border border-ink-200 bg-white hover:bg-red-50 hover:border-red-300 hover:text-red-700 px-2.5 py-1 text-[11px] font-bold text-ink-700 shadow-xs transition"
                        >
                          <Square size={13} className="text-red-600" />
                          <span>Clear All</span>
                        </button>
                      </div>
                    </div>
                  </div>

                  {/* Upgraded 7-Action Role-Based Permission Matrix Table */}
                  <div className="overflow-x-auto rounded-xl border border-ink-200 shadow-2xs max-h-[640px] overflow-y-auto">
                    <table className="w-full text-left text-xs border-collapse">
                      <thead className="sticky top-0 z-30 bg-white shadow-2xs">
                        {/* Top Level: Module Header & Grouped Role Headers */}
                        <tr className="border-b border-ink-200 bg-slate-100/90 text-ink-900">
                          <th
                            rowSpan={2}
                            className="sticky left-0 top-0 z-40 py-3 px-4 font-black text-xs text-ink-900 align-middle border-r-2 border-b border-ink-200 bg-slate-100 min-w-[200px] shadow-sm uppercase tracking-wider"
                          >
                            Module / Feature
                          </th>
                          {displayedRoles.map((role) => (
                            <th
                              key={role.key}
                              colSpan={7}
                              className="py-2.5 px-3 text-center font-extrabold text-xs text-ink-900 border-r-2 border-b border-ink-200 bg-slate-100/90 min-w-[480px]"
                            >
                              <div className="flex items-center justify-between px-2">
                                <span className="font-extrabold text-xs uppercase tracking-wider text-ink-900 flex items-center gap-1.5">
                                  <span className="w-2 h-2 rounded-full bg-blue-600 inline-block" />
                                  {role.label}
                                </span>
                                <div className="flex items-center gap-1 text-[10px] font-bold">
                                  <button
                                    type="button"
                                    onClick={() => handleBulkToggleRole(role.key, true)}
                                    className="rounded px-2 py-0.5 bg-blue-50 text-blue-700 hover:bg-blue-100 transition"
                                    title={`Check all 7 permissions for ${role.label}`}
                                  >
                                    ✓ All
                                  </button>
                                  <span className="text-ink-300">|</span>
                                  <button
                                    type="button"
                                    onClick={() => handleBulkToggleRole(role.key, false)}
                                    className="rounded px-2 py-0.5 bg-red-50 text-red-700 hover:bg-red-100 transition"
                                    title={`Uncheck all permissions for ${role.label}`}
                                  >
                                    ✕ None
                                  </button>
                                </div>
                              </div>
                            </th>
                          ))}
                        </tr>

                        {/* Second Level: 7 Individual Action Headers per Role */}
                        <tr className="border-b border-ink-200 bg-slate-50 text-[10px] font-black">
                          {displayedRoles.map((role) => (
                            <React.Fragment key={role.key}>
                              {CRUD_ACTIONS.map((act) => (
                                <th
                                  key={`${role.key}-${act.key}`}
                                  className={`py-2 px-1 text-center font-black tracking-wider ${act.color} ${act.bg} ${act.key === 'export' ? 'border-r-2 border-ink-200' : 'border-r border-ink-100'
                                    }`}
                                  title={`${role.label}: ${act.desc}`}
                                >
                                  {act.label}
                                </th>
                              ))}
                            </React.Fragment>
                          ))}
                        </tr>
                      </thead>

                      <tbody className="divide-y divide-ink-100 text-ink-800 bg-white">
                        {CRUD_MODULE_ROWS.map((mod) => (
                          <tr key={mod.key} className="hover:bg-blue-50/20 transition-colors">
                            {/* Sticky Left Column: Module / Feature */}
                            <td className="sticky left-0 z-20 py-2.5 px-4 font-bold text-ink-900 border-r-2 border-ink-200 bg-white whitespace-nowrap shadow-xs">
                              <div className="pr-2 flex items-center justify-between gap-3">
                                <span className="text-xs font-bold text-slate-900 leading-tight" title={mod.desc}>
                                  {mod.label}
                                </span>
                                <div className="flex items-center gap-1 text-[10px] font-bold">
                                  <button
                                    type="button"
                                    onClick={() => handleToggleCrudModuleRow(mod.key, true)}
                                    className="px-1.5 py-0.5 rounded bg-blue-50 text-blue-700 hover:bg-blue-100 transition cursor-pointer"
                                    title={`Enable all 7 actions for ${mod.label}`}
                                  >
                                    All
                                  </button>
                                  <button
                                    type="button"
                                    onClick={() => handleToggleCrudModuleRow(mod.key, false)}
                                    className="px-1.5 py-0.5 rounded bg-red-50 text-red-700 hover:bg-red-100 transition cursor-pointer"
                                    title={`Disable all 7 actions for ${mod.label}`}
                                  >
                                    None
                                  </button>
                                </div>
                              </div>
                            </td>

                            {/* 7 Permission Checkboxes per Role */}
                            {displayedRoles.map((role) => (
                              <React.Fragment key={role.key}>
                                {CRUD_ACTIONS.map((act) => (
                                  <td
                                    key={`${mod.key}-${role.key}-${act.key}`}
                                    className={`py-3 px-1 text-center align-middle ${act.key === 'export' ? 'border-r-2 border-ink-200' : 'border-r border-ink-100'
                                      } hover:bg-blue-50/40 transition-colors`}
                                  >
                                    <div className="flex items-center justify-center">
                                      <input
                                        type="checkbox"
                                        checked={getCrudPermission(mod.key, act.key, role.key)}
                                        onChange={(e) => handleCrudToggle(mod.key, act.key, role.key, e.target.checked)}
                                        className="h-4 w-4 rounded border-ink-300 text-blue-600 focus:ring-blue-500 cursor-pointer transition hover:border-blue-500"
                                        title={`${mod.label} • ${role.label} • ${act.label} (${act.desc})`}
                                      />
                                    </div>
                                  </td>
                                ))}
                              </React.Fragment>
                            ))}
                          </tr>
                        ))}
                      </tbody>
                    </table>
                  </div>
                </Card>
              </>
            )}

            {/* ═══════════════════════════════════════════════════════════════ */}
            {/* SCOPE 2: BY SELECTED USER ACCESS                              */}
            {/* ═══════════════════════════════════════════════════════════════ */}
            {privilegeScope === 'user' && (
              <div className="space-y-6">
                {/* 1. Selected User Picker & Profile Card */}
                <Card className="p-6 border border-ink-100 shadow-sm rounded-2xl bg-white space-y-5">
                  {/* Header */}
                  <div className="flex flex-col sm:flex-row sm:items-start justify-between gap-4 pb-4 border-b border-ink-100">
                    <div className="flex items-center gap-3">
                      <div className="flex h-11 w-11 items-center justify-center rounded-xl bg-blue-50 border border-blue-100 text-blue-600">
                        <User size={22} className="stroke-[2.2]" />
                      </div>
                      <h3 className="text-lg font-black text-ink-900 tracking-tight">
                        Selected User Access &amp; Individual Privileges
                      </h3>
                    </div>

                    <div className="flex items-center gap-2 self-end sm:self-auto">
                      <button
                        type="button"
                        onClick={loadUsersList}
                        disabled={usersLoading}
                        className="inline-flex items-center gap-1.5 rounded-xl border border-ink-200 bg-white px-3.5 py-2 text-xs font-semibold text-ink-600 hover:bg-ink-50 transition shadow-xs"
                        title="Reload employee roster"
                      >
                        <RotateCcw size={13} className={usersLoading ? 'animate-spin' : ''} />
                        <span>{usersLoading ? 'Loading…' : 'Refresh Staff'}</span>
                      </button>
                    </div>
                  </div>

                  {/* Filter and User Search Toolbar */}
                  <div className="grid grid-cols-1 md:grid-cols-12 gap-3 pt-1">
                    {/* Search Input */}
                    <div className="md:col-span-5 relative">
                      <Search size={15} className="absolute left-3.5 top-3 text-ink-400" />
                      <input
                        type="text"
                        value={userPermSearch}
                        onChange={(e) => setUserPermSearch(e.target.value)}
                        placeholder="Search staff by name, username, or email…"
                        className="w-full rounded-xl border border-ink-200 pl-9 pr-8 py-2 text-xs font-medium outline-none focus:border-blue-500 bg-white"
                      />
                      {userPermSearch && (
                        <button
                          type="button"
                          onClick={() => setUserPermSearch('')}
                          className="absolute right-3 top-2.5 text-xs text-ink-400 hover:text-ink-600"
                        >
                          ✕
                        </button>
                      )}
                    </div>

                    {/* Role Filter */}
                    <div className="md:col-span-3 flex items-center gap-2">
                      <Filter size={14} className="text-ink-400 flex-shrink-0" />
                      <SearchableSelect
                        value={userRoleFilter}
                        onChange={(e) => setUserRoleFilter(e.target.value)}
                        className="w-full rounded-xl border border-ink-200 px-3 py-2 text-xs font-semibold text-ink-700 bg-white outline-none focus:border-blue-500"
                      >
                        <option value="all">All Roles ({usersList.length})</option>
                        <option value="admin">Admin</option>
                        <option value="manager">Manager</option>
                        <option value="storekeeper">Storekeeper</option>
                        <option value="cashier">Cashier</option>
                        <option value="employee">Employee</option>
                      </SearchableSelect>
                    </div>

                    {/* User Select Dropdown */}
                    <div className="md:col-span-4">
                      <SearchableSelect
                        value={selectedUserId}
                        onChange={(e) => handleSelectUser(e.target.value)}
                        className="w-full rounded-xl border-2 border-blue-500 bg-blue-50/40 px-3 py-2 text-xs font-bold text-blue-900 outline-none focus:border-blue-600"
                      >
                        {filteredUsersList.length === 0 ? (
                          <option value="">No users match search</option>
                        ) : (
                          filteredUsersList.map((u) => {
                            const hasCustom = u.customPermissions && Object.keys(u.customPermissions).length > 0;
                            return (
                              <option key={u._id} value={u._id}>
                                {u.name} (@{u.username}) — [{u.role?.toUpperCase()}]{hasCustom ? ' ★ Custom Overrides' : ''}
                              </option>
                            );
                          })
                        )}
                      </SearchableSelect>
                    </div>
                  </div>

                  {/* Selected User Highlight Card Banner */}
                  {selectedUserObj ? (
                    <div className="rounded-2xl border border-ink-150 bg-gradient-to-r from-slate-50 via-blue-50/20 to-indigo-50/30 p-4 space-y-4">
                      <div className="flex flex-col sm:flex-row sm:items-center justify-between gap-4">
                        <div className="flex items-center gap-3.5">
                          <div className="flex h-12 w-12 items-center justify-center rounded-2xl bg-gradient-to-br from-blue-600 to-indigo-600 text-white font-black text-lg shadow-md flex-shrink-0">
                            {selectedUserObj.name ? selectedUserObj.name.charAt(0).toUpperCase() : 'U'}
                          </div>
                          <div>
                            <div className="flex items-center gap-2.5 flex-wrap">
                              <h4 className="text-base font-black text-ink-900 leading-tight">
                                {selectedUserObj.name}
                              </h4>
                              <span className="text-xs font-mono font-bold text-ink-500">
                                @{selectedUserObj.username}
                              </span>
                              <span className={`px-2.5 py-0.5 rounded-full text-[11px] font-black uppercase tracking-wider border ${selectedUserObj.role === 'admin'
                                ? 'bg-amber-100 text-amber-800 border-amber-300'
                                : selectedUserObj.role === 'manager'
                                  ? 'bg-purple-100 text-purple-800 border-purple-300'
                                  : selectedUserObj.role === 'storekeeper'
                                    ? 'bg-blue-100 text-blue-800 border-blue-300'
                                    : selectedUserObj.role === 'cashier'
                                      ? 'bg-emerald-100 text-emerald-800 border-emerald-300'
                                      : 'bg-slate-100 text-slate-800 border-slate-300'
                                }`}>
                                Base Role: {selectedUserObj.role}
                              </span>
                            </div>

                            <div className="flex items-center gap-4 text-xs text-ink-500 mt-1 flex-wrap">
                              {selectedUserObj.email && (
                                <span className="flex items-center gap-1">
                                  <Mail size={12} className="text-ink-400" />
                                  <span>{selectedUserObj.email}</span>
                                </span>
                              )}
                              {selectedUserObj.phone && (
                                <span className="flex items-center gap-1">
                                  <Phone size={12} className="text-ink-400" />
                                  <span>{selectedUserObj.phone}</span>
                                </span>
                              )}
                              <span className="flex items-center gap-1.5 font-bold">
                                <span className="w-2 h-2 rounded-full bg-emerald-500" />
                                <span className="text-emerald-700">Account Active</span>
                              </span>
                            </div>
                          </div>
                        </div>

                        {/* Overrides indicator pill */}
                        <div className="flex flex-col items-start sm:items-end">
                          {userOverrideCount > 0 ? (
                            <div className="inline-flex items-center gap-1.5 px-3 py-1.5 rounded-xl bg-amber-100 border border-amber-300 text-amber-900 text-xs font-bold shadow-xs">
                              <Sparkles size={13} className="text-amber-600" />
                              <span>{userOverrideCount} Custom Overrides Active</span>
                            </div>
                          ) : (
                            <div className="inline-flex items-center gap-1.5 px-3 py-1.5 rounded-xl bg-emerald-100 border border-emerald-300 text-emerald-900 text-xs font-bold shadow-xs">
                              <CheckCircle2 size={13} className="text-emerald-600" />
                              <span>100% Inherited from Role ({selectedUserObj.role})</span>
                            </div>
                          )}
                          <span className="text-[11px] text-ink-400 mt-1">
                            User ID: <span className="font-mono text-ink-600">{selectedUserObj._id}</span>
                          </span>
                        </div>
                      </div>

                      {/* Quick Action Toolbar for Selected User */}
                      <div className="flex flex-wrap items-center justify-between gap-2.5 pt-3 border-t border-ink-100/70 text-xs">
                        <div className="flex items-center gap-2 flex-wrap">
                          <span className="text-ink-400 font-semibold text-[11px] uppercase tracking-wider">Quick Actions:</span>
                          <button
                            type="button"
                            onClick={handleGrantAllUserAccess}
                            className="inline-flex items-center gap-1.5 rounded-lg border border-emerald-300 bg-emerald-50 hover:bg-emerald-100 text-emerald-800 px-3 py-1 font-bold transition shadow-xs"
                            title="Grant full capabilities, sidebar visibility, and CRUD access to this user"
                          >
                            <CheckSquare size={13} className="text-emerald-600" />
                            <span>Grant Full Access</span>
                          </button>
                          <button
                            type="button"
                            onClick={handleRestrictAllUserAccess}
                            className="inline-flex items-center gap-1.5 rounded-lg border border-rose-300 bg-rose-50 hover:bg-rose-100 text-rose-800 px-3 py-1 font-bold transition shadow-xs"
                            title="Restrict all capabilities, sidebar visibility, and CRUD actions for this user"
                          >
                            <UserX size={13} className="text-rose-600" />
                            <span>Restrict All Access</span>
                          </button>
                          <button
                            type="button"
                            onClick={handleResetUserToBaseRole}
                            className="inline-flex items-center gap-1.5 rounded-lg border border-ink-200 bg-white hover:bg-slate-100 text-ink-700 px-3 py-1 font-bold transition shadow-xs"
                            title="Clear all user custom overrides and revert 100% to role defaults"
                          >
                            <RotateCcw size={13} className="text-ink-500" />
                            <span>Revert to Base Role Defaults</span>
                          </button>
                        </div>
                      </div>
                    </div>
                  ) : (
                    <div className="p-8 text-center bg-slate-50 rounded-2xl border border-dashed border-ink-200">
                      <User size={36} className="mx-auto text-ink-300 mb-2" />
                      <p className="text-sm font-bold text-ink-700">No User Selected</p>
                      <p className="text-xs text-ink-400 mt-1">Please select an employee above to manage their individual permissions.</p>
                    </div>
                  )}
                </Card>

                {selectedUserObj && (
                  <>
                    {/* 2. Selected User Capabilities Matrix */}
                    <Card className="p-6 border border-ink-100 shadow-sm rounded-2xl bg-white space-y-4">
                      <div className="flex flex-col sm:flex-row sm:items-start justify-between gap-4 pb-4 border-b border-ink-100">
                        <div className="flex items-center gap-3">
                          <div className="flex h-10 w-10 items-center justify-center rounded-xl bg-blue-50 border border-blue-100 text-blue-600">
                            <SlidersHorizontal size={20} className="stroke-[2.2]" />
                          </div>
                          <h3 className="text-base font-black text-ink-900 tracking-tight">
                            System Capabilities for {selectedUserObj.name}
                          </h3>
                        </div>

                        <div className="flex items-center gap-2 text-xs">
                          <button
                            type="button"
                            onClick={() => handleBulkToggleUserCapabilities(true)}
                            className="inline-flex items-center gap-1.5 rounded-lg border border-ink-200 bg-white hover:bg-blue-50 hover:text-blue-700 px-2.5 py-1 text-[11px] font-bold text-ink-700 shadow-xs transition"
                          >
                            <CheckSquare size={13} className="text-blue-600" />
                            <span>All ON</span>
                          </button>
                          <button
                            type="button"
                            onClick={() => handleBulkToggleUserCapabilities(false)}
                            className="inline-flex items-center gap-1.5 rounded-lg border border-ink-200 bg-white hover:bg-red-50 hover:text-red-700 px-2.5 py-1 text-[11px] font-bold text-ink-700 shadow-xs transition"
                          >
                            <Square size={13} className="text-red-600" />
                            <span>All OFF</span>
                          </button>
                        </div>
                      </div>

                      <div className="overflow-x-auto rounded-xl border border-ink-100">
                        <table className="w-full text-left text-xs">
                          <thead>
                            <tr className="border-b border-ink-100 bg-slate-50/70 text-ink-700 font-bold">
                              <th className="py-3 px-4 w-12 text-center text-ink-400">#</th>
                              <th className="py-3 px-4">System Capability / Sidebar Menu</th>
                              <th className="py-3 px-4 w-36 text-center">Base Role ({selectedUserObj.role})</th>
                              <th className="py-3 px-4 w-44 text-center">Effective Access</th>
                              <th className="py-3 px-4 w-40 text-center">Configuration Source</th>
                              <th className="py-3 px-4 w-28 text-center">Action</th>
                            </tr>
                          </thead>
                          <tbody className="divide-y divide-ink-50 text-ink-700">
                            {userNavRows.map((row) => {
                              if (row.type === 'section') {
                                return (
                                  <tr key={`ucap-sec-${row.sectionKey}`} className="bg-slate-100/80 border-y border-slate-200/80">
                                    <td colSpan={6} className="py-2 px-4">
                                      <span className="text-[11px] font-black uppercase tracking-widest text-slate-700">
                                        {row.meta.title}
                                      </span>
                                    </td>
                                  </tr>
                                );
                              }

                              const { node, depth, isGroup, isExpanded } = row;
                              const paddingLeft = depth === 0 ? 'pl-4' : depth === 1 ? 'pl-8' : 'pl-12';
                              const exactLabel = getExactSidebarLabel(node);
                              const lockedDev = Boolean(node.developerOnly && selectedUserObj.role !== 'developer');
                              const lockedAdminDev = Boolean(node.adminDeveloperOnly && selectedUserObj.role !== 'admin' && selectedUserObj.role !== 'developer');
                              const locked = lockedDev || lockedAdminDev;
                              const effectiveVal = locked ? false : getUserNavVisibility(node.key);
                              const overridden = !locked && isUserNavOverridden(node.key);
                              const roleDefault = locked
                                ? false
                                : resolveRoleNavEffective(systemForm.navVisibility, node.key, selectedUserObj.role);

                              return (
                                <tr
                                  key={`ucap-nav-${node.key}`}
                                  className={`transition ${isGroup ? 'bg-slate-50/55 hover:bg-slate-100/60' : 'hover:bg-slate-50/60'} ${overridden ? 'bg-blue-50/20' : ''}`}
                                >
                                  <td className="py-2.5 px-4 text-center font-mono text-[10px] text-ink-400">
                                    {isGroup ? 'GRP' : '—'}
                                  </td>
                                  <td className={`py-2.5 pr-4 ${paddingLeft}`}>
                                    <div className="flex items-center gap-2">
                                      {isGroup ? (
                                        <button
                                          type="button"
                                          onClick={() => toggleUserNavGroup(node.key)}
                                          className="flex h-5 w-5 shrink-0 items-center justify-center rounded-md border border-slate-200 bg-white text-slate-600 hover:bg-slate-100 cursor-pointer"
                                        >
                                          {isExpanded ? <ChevronDown size={13} /> : <ChevronRight size={13} />}
                                        </button>
                                      ) : depth > 0 ? (
                                        <span className="text-slate-300 font-mono text-xs select-none shrink-0">└─</span>
                                      ) : (
                                        <span className="h-1.5 w-1.5 rounded-full bg-blue-500 shrink-0" />
                                      )}
                                      <span className={isGroup ? 'font-bold text-ink-900' : 'font-semibold text-ink-800'}>
                                        {exactLabel}
                                      </span>
                                    </div>
                                  </td>
                                  <td className="py-2.5 px-4 text-center">
                                    <span className={`px-2 py-0.5 rounded-md text-[11px] font-bold ${roleDefault ? 'bg-emerald-50 text-emerald-700 border border-emerald-200' : 'bg-slate-100 text-slate-500 border border-slate-200'}`}>
                                      {roleDefault ? 'Allowed' : 'Denied'}
                                    </span>
                                  </td>
                                  <td className="py-2.5 px-4 text-center">
                                    {locked ? (
                                      <span className="inline-flex items-center gap-1 text-[11px] font-semibold text-slate-400">
                                        <Lock size={12} /> {node.developerOnly ? 'Owner Only' : 'Admin/Dev Only'}
                                      </span>
                                    ) : (
                                      <label className="inline-flex items-center gap-2 cursor-pointer select-none">
                                        <input
                                          type="checkbox"
                                          checked={effectiveVal}
                                          onChange={(e) => handleUserNavVisibilityToggle(node.key, e.target.checked)}
                                          className="h-5 w-5 rounded border-ink-300 text-blue-600 focus:ring-blue-500 cursor-pointer"
                                        />
                                        <span className={`text-xs font-bold ${effectiveVal ? 'text-blue-700' : 'text-rose-600'}`}>
                                          {effectiveVal ? 'GRANT (ON)' : 'DENY (OFF)'}
                                        </span>
                                      </label>
                                    )}
                                  </td>
                                  <td className="py-2.5 px-4 text-center">
                                    {overridden ? (
                                      <span className="inline-flex items-center gap-1 px-2.5 py-0.5 rounded-full text-[10px] font-black uppercase tracking-wider bg-blue-100 text-blue-800 border border-blue-300">
                                        <Sparkles size={11} className="text-blue-600" /> Custom Override
                                      </span>
                                    ) : (
                                      <span className="inline-flex items-center gap-1 px-2.5 py-0.5 rounded-full text-[10px] font-semibold text-slate-600 bg-slate-100 border border-slate-200">
                                        Inherited ({selectedUserObj.role})
                                      </span>
                                    )}
                                  </td>
                                  <td className="py-2.5 px-4 text-center">
                                    {overridden ? (
                                      <button
                                        type="button"
                                        onClick={() => handleRevertUserNav(node.key)}
                                        className="inline-flex items-center gap-1 text-[11px] font-bold text-amber-700 hover:text-amber-900 hover:underline"
                                        title="Revert back to role default"
                                      >
                                        <RotateCcw size={11} /> Revert
                                      </button>
                                    ) : (
                                      <span className="text-[11px] text-ink-300">—</span>
                                    )}
                                  </td>
                                </tr>
                              );
                            })}

                            <tr className="bg-blue-50/70 border-y border-blue-200/70">
                              <td colSpan={6} className="py-2 px-4">
                                <span className="text-[11px] font-black uppercase tracking-widest text-blue-900">
                                  WORKFLOW &amp; APPROVAL CAPABILITIES
                                </span>
                              </td>
                            </tr>

                            {CAPABILITIES.map((cap, idx) => {
                              const effectiveVal = getUserCapability(cap.key);
                              const overridden = isUserCapabilityOverridden(cap.key);
                              const roleDefault = Boolean(
                                systemForm.rolePermissions?.[cap.key]?.[selectedUserObj.role] ??
                                DEFAULT_CAPABILITY_DEFAULTS[cap.key]?.[selectedUserObj.role] ??
                                false
                              );

                              return (
                                <tr key={cap.key} className={`hover:bg-slate-50/60 transition ${overridden ? 'bg-blue-50/20' : ''}`}>
                                  <td className="py-3 px-4 text-center font-mono text-[11px] text-ink-400">
                                    {idx + 1}
                                  </td>
                                  <td className="py-3 px-4">
                                    <div className="font-bold text-ink-900">{cap.label}</div>
                                  </td>
                                  <td className="py-3 px-4 text-center">
                                    <span className={`px-2 py-0.5 rounded-md text-[11px] font-bold ${roleDefault ? 'bg-emerald-50 text-emerald-700 border border-emerald-200' : 'bg-slate-100 text-slate-500 border border-slate-200'
                                      }`}>
                                      {roleDefault ? 'Allowed' : 'Denied'}
                                    </span>
                                  </td>
                                  <td className="py-3 px-4 text-center">
                                    <label className="inline-flex items-center gap-2 cursor-pointer select-none">
                                      <input
                                        type="checkbox"
                                        checked={effectiveVal}
                                        onChange={(e) => handleUserCapabilityToggle(cap.key, e.target.checked)}
                                        className="h-5 w-5 rounded border-ink-300 text-blue-600 focus:ring-blue-500 cursor-pointer"
                                      />
                                      <span className={`text-xs font-bold ${effectiveVal ? 'text-blue-700' : 'text-slate-500'}`}>
                                        {effectiveVal ? 'GRANTEE (ON)' : 'RESTRICT (OFF)'}
                                      </span>
                                    </label>
                                  </td>
                                  <td className="py-3 px-4 text-center">
                                    {overridden ? (
                                      <span className="inline-flex items-center gap-1 px-2.5 py-0.5 rounded-full text-[10px] font-black uppercase tracking-wider bg-blue-100 text-blue-800 border border-blue-300">
                                        <Sparkles size={11} className="text-blue-600" /> Custom Override
                                      </span>
                                    ) : (
                                      <span className="inline-flex items-center gap-1 px-2.5 py-0.5 rounded-full text-[10px] font-semibold text-slate-600 bg-slate-100 border border-slate-200">
                                        Inherited ({selectedUserObj.role})
                                      </span>
                                    )}
                                  </td>
                                  <td className="py-3 px-4 text-center">
                                    {overridden ? (
                                      <button
                                        type="button"
                                        onClick={() => handleRevertUserCapability(cap.key)}
                                        className="inline-flex items-center gap-1 text-[11px] font-bold text-amber-700 hover:text-amber-900 hover:underline"
                                        title="Revert back to role default"
                                      >
                                        <RotateCcw size={11} /> Revert
                                      </button>
                                    ) : (
                                      <span className="text-[11px] text-ink-300">—</span>
                                    )}
                                  </td>
                                </tr>
                              );
                            })}
                          </tbody>
                        </table>
                      </div>
                    </Card>

                    {/* 3. Selected User Sidebar Navigation Visibility Matrix */}
                    <Card className="p-6 border border-ink-100 shadow-sm rounded-2xl bg-white space-y-4">
                      <div className="flex flex-col sm:flex-row sm:items-start justify-between gap-4 pb-4 border-b border-ink-100">
                        <div className="flex items-center gap-3">
                          <div className="flex h-10 w-10 items-center justify-center rounded-xl bg-emerald-50 border border-emerald-100 text-emerald-600">
                            <Layers size={20} className="stroke-[2.2]" />
                          </div>
                          <h3 className="text-base font-black text-ink-900 tracking-tight">
                            Sidebar Menus &amp; Task Access for {selectedUserObj.name}
                          </h3>
                        </div>

                        <div className="flex flex-wrap items-center gap-2 text-xs">
                          <button
                            type="button"
                            onClick={() => setExpandedUserNavGroups(getAllNavGroupKeys())}
                            className="inline-flex items-center gap-1 rounded-lg border border-ink-200 bg-white hover:bg-slate-100 px-2.5 py-1 text-[11px] font-bold text-ink-600 shadow-xs transition"
                          >
                            <ChevronDown size={13} /> Expand All
                          </button>
                          <button
                            type="button"
                            onClick={() => {
                              const collapsedMap = {};
                              Object.keys(getAllNavGroupKeys()).forEach((k) => { collapsedMap[k] = false; });
                              setExpandedUserNavGroups(collapsedMap);
                            }}
                            className="inline-flex items-center gap-1 rounded-lg border border-ink-200 bg-white hover:bg-slate-100 px-2.5 py-1 text-[11px] font-bold text-ink-600 shadow-xs transition"
                          >
                            <ChevronRight size={13} /> Collapse All
                          </button>
                          <button
                            type="button"
                            onClick={() => handleBulkToggleUserNav(true)}
                            className="inline-flex items-center gap-1.5 rounded-lg border border-ink-200 bg-white hover:bg-emerald-50 hover:text-emerald-700 px-2.5 py-1 text-[11px] font-bold text-ink-700 shadow-xs transition"
                          >
                            <CheckSquare size={13} className="text-emerald-600" />
                            <span>Allow All</span>
                          </button>
                          <button
                            type="button"
                            onClick={() => handleBulkToggleUserNav(false)}
                            className="inline-flex items-center gap-1.5 rounded-lg border border-ink-200 bg-white hover:bg-red-50 hover:text-red-700 px-2.5 py-1 text-[11px] font-bold text-ink-700 shadow-xs transition"
                          >
                            <Square size={13} className="text-red-600" />
                            <span>Deny All</span>
                          </button>
                        </div>
                      </div>

                      {/* Search filter for selected user sidebar tasks */}
                      <div className="relative max-w-sm">
                        <Search size={14} className="absolute left-3.5 top-2.5 text-ink-400" />
                        <input
                          type="text"
                          value={userNavSearch}
                          onChange={(e) => setUserNavSearch(e.target.value)}
                          placeholder={`Search sidebar menus & tasks for ${selectedUserObj.name}...`}
                          className="w-full rounded-xl border border-ink-200 pl-9 pr-8 py-1.5 text-xs outline-none focus:border-emerald-500 bg-white"
                        />
                        {userNavSearch && (
                          <button
                            type="button"
                            onClick={() => setUserNavSearch('')}
                            className="absolute right-2.5 top-2 text-xs text-ink-400 hover:text-ink-600"
                          >
                            ✕
                          </button>
                        )}
                      </div>

                      <div className="overflow-x-auto rounded-xl border border-ink-100">
                        <table className="w-full text-left text-xs">
                          <thead>
                            <tr className="border-b border-ink-100 bg-slate-50/70 text-ink-700 font-bold">
                              <th className="py-3 px-4 min-w-[360px]">Sidebar Menu / Task Context</th>
                              <th className="py-3 px-4 w-36 text-center">Base Role ({selectedUserObj.role})</th>
                              <th className="py-3 px-4 w-44 text-center">Task Access for User</th>
                              <th className="py-3 px-4 w-40 text-center">Source</th>
                              <th className="py-3 px-4 w-28 text-center">Action</th>
                            </tr>
                          </thead>
                          <tbody className="divide-y divide-ink-50 text-ink-700">
                            {userNavRows.length === 0 ? (
                              <tr>
                                <td colSpan={5} className="py-8 text-center text-xs text-ink-400 italic">
                                  No sidebar menus or tasks match "{userNavSearch}".
                                </td>
                              </tr>
                            ) : (
                              userNavRows.map((row) => {
                                if (row.type === 'section') {
                                  return (
                                    <tr key={`u-sec-${row.sectionKey}`} className="bg-slate-100/80 border-y border-slate-200/80">
                                      <td colSpan={5} className="py-2 px-4">
                                        <div className="flex items-center gap-2">
                                          <span className="text-[11px] font-black uppercase tracking-widest text-slate-700">
                                            {row.meta.title}
                                          </span>
                                        </div>
                                      </td>
                                    </tr>
                                  );
                                }

                                const { node, depth, isGroup, isExpanded, leafNodes } = row;
                                const paddingLeft = depth === 0 ? 'pl-4' : depth === 1 ? 'pl-9' : 'pl-14';
                                const isVisible = getUserNavVisibility(node.key);
                                const overridden = isUserNavOverridden(node.key);
                                const roleDefault = Boolean(getNavVisibility(node.key, selectedUserObj.role));
                                const isLocked = Boolean(
                                  node.adminDeveloperOnly &&
                                  selectedUserObj.role !== 'admin' &&
                                  selectedUserObj.role !== 'developer'
                                );

                                return (
                                  <tr
                                    key={node.key}
                                    className={`transition ${overridden
                                        ? 'bg-emerald-50/25 hover:bg-emerald-50/40'
                                        : isGroup
                                          ? 'bg-slate-50/55 hover:bg-slate-100/60'
                                          : 'hover:bg-slate-50/60'
                                      }`}
                                  >
                                    <td className={`py-2.5 pr-4 ${paddingLeft}`}>
                                      <div className="flex items-start gap-2 min-w-0">
                                        {isGroup ? (
                                          <button
                                            type="button"
                                            onClick={() => toggleUserNavGroup(node.key)}
                                            className="mt-0.5 flex h-5 w-5 shrink-0 items-center justify-center rounded-md border border-slate-200 bg-white text-slate-600 hover:bg-slate-100 cursor-pointer"
                                            title={isExpanded ? 'Collapse menu tasks' : 'Expand menu tasks'}
                                          >
                                            {isExpanded ? <ChevronDown size={13} /> : <ChevronRight size={13} />}
                                          </button>
                                        ) : depth > 0 ? (
                                          <span className="mt-0.5 text-slate-300 font-mono text-xs select-none shrink-0">└─</span>
                                        ) : (
                                          <span className="mt-1.5 h-1.5 w-1.5 rounded-full bg-emerald-500 shrink-0" />
                                        )}

                                        <div className="min-w-0">
                                          <div className="flex items-center gap-2 flex-wrap">
                                            <span className={`text-[13px] ${isGroup ? 'font-extrabold text-ink-900' : 'font-semibold text-ink-800'}`} title={node.desc || ''}>
                                              {node.label}
                                            </span>
                                            {isGroup && leafNodes.length > 0 && (
                                              <span className="rounded-full bg-indigo-50 border border-indigo-200 px-2 py-0.5 text-[10px] font-bold text-indigo-700">
                                                {leafNodes.length} {leafNodes.length === 1 ? 'task' : 'tasks'}
                                              </span>
                                            )}
                                            {node.adminDeveloperOnly && (
                                              <span className="rounded-full bg-amber-50 border border-amber-200 px-2 py-0.5 text-[10px] font-bold text-amber-800">
                                                Admin &amp; Developer Only
                                              </span>
                                            )}
                                          </div>
                                        </div>
                                      </div>
                                    </td>
                                    <td className="py-3 px-4 text-center">
                                      <span className={`px-2 py-0.5 rounded-md text-[11px] font-bold ${roleDefault ? 'bg-emerald-50 text-emerald-700 border border-emerald-200' : 'bg-slate-100 text-slate-500 border border-slate-200'
                                        }`}>
                                        {roleDefault ? 'Allowed' : 'Denied'}
                                      </span>
                                    </td>
                                    <td className="py-3 px-4 text-center">
                                      <label className={`inline-flex items-center gap-2 select-none ${isLocked ? 'opacity-40 cursor-not-allowed' : 'cursor-pointer'}`}>
                                        <input
                                          type="checkbox"
                                          checked={isVisible}
                                          disabled={isLocked}
                                          onChange={(e) => handleUserNavVisibilityToggle(node.key, e.target.checked)}
                                          className="h-5 w-5 rounded border-ink-300 text-emerald-600 focus:ring-emerald-500 cursor-pointer disabled:cursor-not-allowed"
                                        />
                                        <span className={`text-xs font-bold ${isVisible ? 'text-emerald-700' : 'text-rose-600'}`}>
                                          {isVisible ? 'ALLOWED' : 'DENIED'}
                                        </span>
                                      </label>
                                    </td>
                                    <td className="py-3 px-4 text-center">
                                      {overridden ? (
                                        <span className="inline-flex items-center gap-1 px-2.5 py-0.5 rounded-full text-[10px] font-black uppercase tracking-wider bg-emerald-100 text-emerald-800 border border-emerald-300">
                                          <Sparkles size={11} className="text-emerald-600" /> Custom Override
                                        </span>
                                      ) : (
                                        <span className="inline-flex items-center gap-1 px-2.5 py-0.5 rounded-full text-[10px] font-semibold text-slate-600 bg-slate-100 border border-slate-200">
                                          Inherited ({selectedUserObj.role})
                                        </span>
                                      )}
                                    </td>
                                    <td className="py-3 px-4 text-center">
                                      {overridden ? (
                                        <button
                                          type="button"
                                          onClick={() => handleRevertUserNav(node.key)}
                                          className="inline-flex items-center gap-1 text-[11px] font-bold text-amber-700 hover:text-amber-900 hover:underline"
                                          title="Revert back to role default"
                                        >
                                          <RotateCcw size={11} /> Revert
                                        </button>
                                      ) : (
                                        <span className="text-[11px] text-ink-300">—</span>
                                      )}
                                    </td>
                                  </tr>
                                );
                              })
                            )}
                          </tbody>
                        </table>
                      </div>
                    </Card>

                    {/* 4. Selected User 7-Action CRUD Privileges Matrix */}
                    <Card className="p-6 border border-ink-100 shadow-sm rounded-2xl bg-white space-y-4">
                      <div className="flex flex-col sm:flex-row sm:items-start justify-between gap-4 pb-4 border-b border-ink-100">
                        <div className="flex items-center gap-3">
                          <div className="flex h-10 w-10 items-center justify-center rounded-xl bg-purple-50 border border-purple-100 text-purple-600">
                            <KeyRound size={20} className="stroke-[2.2]" />
                          </div>
                          <h3 className="text-base font-black text-ink-900 tracking-tight">
                            Module Action Privileges (7 Actions) for {selectedUserObj.name}
                          </h3>
                        </div>

                        <div className="flex items-center gap-2 text-xs">
                          <button
                            type="button"
                            onClick={() => handleSelectAllUserCrud(true)}
                            className="inline-flex items-center gap-1.5 rounded-lg border border-ink-200 bg-white hover:bg-purple-50 hover:text-purple-700 px-2.5 py-1 text-[11px] font-bold text-ink-700 shadow-xs transition"
                          >
                            <CheckSquare size={13} className="text-purple-600" />
                            <span>All Actions ON</span>
                          </button>
                          <button
                            type="button"
                            onClick={() => handleSelectAllUserCrud(false)}
                            className="inline-flex items-center gap-1.5 rounded-lg border border-ink-200 bg-white hover:bg-red-50 hover:text-red-700 px-2.5 py-1 text-[11px] font-bold text-ink-700 shadow-xs transition"
                          >
                            <Square size={13} className="text-red-600" />
                            <span>All Actions OFF</span>
                          </button>
                        </div>
                      </div>

                      <div className="overflow-x-auto rounded-xl border border-ink-100">
                        <table className="w-full text-left text-xs">
                          <thead>
                            <tr className="border-b border-ink-100 bg-slate-50/70 text-ink-700 font-bold">
                              <th className="py-3 px-4">Business Module</th>
                              {CRUD_ACTIONS.map((act) => (
                                <th key={act.key} className="py-3 px-2 text-center font-bold">
                                  <span className={`text-[11px] ${act.color}`}>{act.label}</span>
                                </th>
                              ))}
                              <th className="py-3 px-3 text-center">Row Quick Toggle</th>
                              <th className="py-3 px-3 text-center">Status</th>
                            </tr>
                          </thead>
                          <tbody className="divide-y divide-ink-50 text-ink-700">
                            {CRUD_MODULE_ROWS.map((mod) => {
                              const modHasOverride = Boolean(
                                userPermissionsForm[mod.key] &&
                                typeof userPermissionsForm[mod.key] === 'object' &&
                                Object.keys(userPermissionsForm[mod.key]).length > 0
                              );

                              return (
                                <tr key={mod.key} className={`hover:bg-slate-50/60 transition ${modHasOverride ? 'bg-purple-50/20' : ''}`}>
                                  <td className="py-2.5 px-4">
                                    <div className="font-bold text-ink-900 text-xs" title={mod.desc}>{mod.label}</div>
                                  </td>
                                  {CRUD_ACTIONS.map((act) => {
                                    const permitted = getUserCrudPermission(mod.key, act.key);
                                    const cellOverridden = isUserCrudOverridden(mod.key, act.key);

                                    return (
                                      <td key={act.key} className="py-3 px-2 text-center">
                                        <input
                                          type="checkbox"
                                          checked={permitted}
                                          onChange={(e) => handleUserCrudToggle(mod.key, act.key, e.target.checked)}
                                          className={`h-4 w-4 rounded cursor-pointer transition ${cellOverridden
                                            ? 'border-purple-400 text-purple-600 ring-2 ring-purple-200'
                                            : 'border-ink-300 text-blue-600'
                                            }`}
                                          title={`${act.label} permission for ${mod.label} (${permitted ? 'ON' : 'OFF'}${cellOverridden ? ' • Custom Override' : ''})`}
                                        />
                                      </td>
                                    );
                                  })}
                                  <td className="py-3 px-3 text-center">
                                    <div className="flex items-center justify-center gap-1 text-[11px]">
                                      <button
                                        type="button"
                                        onClick={() => handleBulkToggleUserCrudRow(mod.key, true)}
                                        className="hover:text-blue-600 hover:underline font-bold text-ink-600"
                                        title="Turn all actions ON for this module"
                                      >
                                        All
                                      </button>
                                      <span className="text-ink-300">/</span>
                                      <button
                                        type="button"
                                        onClick={() => handleBulkToggleUserCrudRow(mod.key, false)}
                                        className="hover:text-red-600 hover:underline font-bold text-ink-600"
                                        title="Turn all actions OFF for this module"
                                      >
                                        None
                                      </button>
                                    </div>
                                  </td>
                                  <td className="py-3 px-3 text-center">
                                    {modHasOverride ? (
                                      <button
                                        type="button"
                                        onClick={() => handleRevertUserCrud(mod.key)}
                                        className="inline-flex items-center gap-1 px-2 py-0.5 rounded-full text-[10px] font-bold bg-purple-100 text-purple-800 border border-purple-300 hover:bg-purple-200 transition"
                                        title="Clear override and revert this module back to role defaults"
                                      >
                                        <RotateCcw size={10} /> Revert
                                      </button>
                                    ) : (
                                      <span className="text-[10px] text-ink-400">Inherited</span>
                                    )}
                                  </td>
                                </tr>
                              );
                            })}
                          </tbody>
                        </table>
                      </div>

                      {/* Bottom Reset Bar for User */}
                      <div className="pt-4 border-t border-ink-100 flex justify-end">
                        <button
                          type="button"
                          onClick={handleResetUserToBaseRole}
                          className="inline-flex items-center gap-1.5 rounded-xl border border-ink-200 bg-white hover:bg-slate-100 text-ink-700 px-3.5 py-2 text-xs font-bold transition shadow-xs"
                        >
                          <RotateCcw size={13} />
                          <span>Reset to Base Role</span>
                        </button>
                      </div>
                    </Card>
                  </>
                )}
              </div>
            )}
          </div>

          {/* Dedicated Right-Side Sticky Save Rail (aligned beside every setting row without overlaying) */}
          <div className="w-full lg:w-auto shrink-0 lg:sticky lg:top-4 z-20 flex justify-end order-1 lg:order-2">
            <button
              type="button"
              onClick={privilegeScope === 'user' ? handleSaveUserPermissions : handleSystemSubmit}
              disabled={privilegeScope === 'user' ? (savingUserPerms || !selectedUserId) : systemSaving}
              className={`inline-flex items-center justify-center gap-2 rounded-xl px-4 py-3 text-xs font-bold text-white whitespace-nowrap shadow-md transition active:scale-[0.98] disabled:opacity-50 cursor-pointer ${(privilegeScope === 'user' ? hasUnsavedUserPerms : hasUnsavedPerms)
                  ? 'bg-gradient-to-r from-amber-500 to-amber-600 hover:from-amber-600 hover:to-amber-700 ring-2 ring-amber-300/60'
                  : 'bg-blue-600 hover:bg-blue-700'
                }`}
              title={
                privilegeScope === 'user'
                  ? `Save ${selectedUserObj?.name || 'selected user'} access changes`
                  : 'Save role privilege changes'
              }
            >
              {(privilegeScope === 'user' ? hasUnsavedUserPerms : hasUnsavedPerms) && !(privilegeScope === 'user' ? savingUserPerms : systemSaving) && (
                <span className="relative flex h-2 w-2">
                  <span className="animate-ping absolute inline-flex h-full w-full rounded-full bg-white opacity-80" />
                  <span className="relative inline-flex rounded-full h-2 w-2 bg-white" />
                </span>
              )}
              <Save size={14} className={(privilegeScope === 'user' ? savingUserPerms : systemSaving) ? 'animate-spin' : ''} />
              <span>
                {(privilegeScope === 'user' ? savingUserPerms : systemSaving)
                  ? 'Saving Changes…'
                  : 'Save Changes'}
              </span>
            </button>
          </div>
        </div>
      )}

      {/* ── Tab 5: Telegram Subscribers (Admin only) ── */}
      {currentTab === 'telegram' && hasRole('admin') && (
        <Card className="max-w-3xl">
          <div className="flex items-center justify-between mb-4">
            <div className="flex items-center gap-2">
              <span className="rounded-lg bg-blue-50 p-1.5 text-blue-600">
                <Send size={16} />
              </span>
              <h3 className="font-bold text-base text-ink-900">Telegram Bot Subscribers</h3>
            </div>
            <button
              onClick={loadTgSubscribers}
              disabled={tgLoading}
              className="inline-flex items-center gap-1.5 rounded-lg border border-ink-200 bg-white px-3 py-1.5 text-xs font-semibold text-ink-600 hover:bg-ink-50 transition"
            >
              {tgLoading ? 'Loading…' : '↻ Refresh'}
            </button>
            <button
              onClick={() => { setTgAddOpen(true); setTgError(''); }}
              className="inline-flex items-center gap-1.5 rounded-lg bg-blue-600 hover:bg-blue-700 px-3 py-1.5 text-xs font-semibold text-white transition"
            >
              + Add Manually
            </button>
          </div>

          {/* How to add people */}
          <div className="mb-4 rounded-xl border border-blue-200 bg-blue-50 px-4 py-3 text-xs text-blue-800">
            <p className="font-bold mb-1">📢 How to add someone</p>
            <p>1. Share <strong>t.me/Sharp PlusBot</strong> — they tap Start to subscribe.</p>
            <p className="mt-0.5">2. Come back here and click <strong>"Register Phone"</strong> next to their name.</p>
            <p className="mt-0.5 text-blue-600">Only subscribers with a registered phone can receive OTP login codes.</p>
          </div>

          {tgSuccess && (
            <div className="mb-3 flex items-center gap-2 rounded-xl bg-emerald-50 border border-emerald-200 p-3 text-xs text-emerald-700">
              <CheckCircle2 size={15} className="flex-shrink-0" />
              {tgSuccess}
            </div>
          )}
          {tgError && (
            <div className="mb-3 flex items-center gap-2 rounded-xl bg-red-50 border border-red-200 p-3 text-xs text-red-600">
              <AlertCircle size={15} className="flex-shrink-0" />
              {tgError}
            </div>
          )}

          {/* Subscriber list */}
          {tgLoading ? (
            <div className="py-8 text-center text-xs text-ink-400">Loading subscribers…</div>
          ) : tgSubscribers.length === 0 ? (
            <div className="py-8 text-center">
              <Send size={28} className="mx-auto mb-2 text-ink-200" />
              <p className="text-sm font-semibold text-ink-400">No subscribers yet</p>
              <p className="text-xs text-ink-300 mt-1">Share t.me/Sharp PlusBot to get started</p>
            </div>
          ) : (
            <div className="overflow-x-auto overflow-y-visible rounded-xl border border-ink-100 min-h-[180px]">
              <table className="min-w-full text-sm" style={{ borderCollapse: 'collapse' }}>
                <thead style={{ background: 'linear-gradient(90deg, #1e3a8a 0%, #1d4ed8 50%, #2563eb 100%)' }}>
                  <tr>
                    {['#', 'Name', 'Username', 'Phone (OTP)', 'Subscribed At', 'Action'].map((h, idx) => (
                      <th
                        key={h}
                        className={`px-4 py-2.5 text-[11px] font-bold uppercase tracking-wider text-blue-100 ${idx === 5 ? 'text-right' : 'text-left'
                          }`}
                        style={{ borderBottom: '1px solid rgba(147,197,253,0.3)' }}
                      >
                        {h}
                      </th>
                    ))}
                  </tr>
                </thead>
                <tbody>
                  {tgSubscribers.map((sub, i) => (
                    <tr
                      key={sub.chatId}
                      className={`hover:bg-ink-50/40 ${activeActionMenu === sub.chatId ? 'relative z-20 bg-blue-50/20' : ''}`}
                      style={{ borderBottom: '1px solid #f1f5f9' }}
                    >
                      <td className="px-4 py-3 text-xs text-ink-400 tabular-nums">{i + 1}</td>
                      <td className="px-4 py-3 font-semibold text-ink-800">{sub.name || '—'}</td>
                      <td className="px-4 py-3 text-xs text-blue-600">
                        {sub.username ? `@${sub.username}` : '—'}
                      </td>

                      {/* Phone column with inline register/edit */}
                      <td className="px-4 py-3 min-w-[180px]">
                        {tgEditPhone === sub.chatId ? (
                          <div className="flex items-center gap-1.5">
                            <input
                              type="tel"
                              value={tgPhoneVal}
                              onChange={e => setTgPhoneVal(e.target.value)}
                              onKeyDown={e => {
                                if (e.key === 'Enter') handleRegisterPhone(sub.chatId);
                                if (e.key === 'Escape') { setTgEditPhone(null); setTgPhoneVal(''); }
                              }}
                              placeholder="e.g. 0912627366"
                              autoFocus
                              className="w-32 rounded-lg border border-blue-300 px-2 py-1 text-xs outline-none focus:border-blue-500"
                            />
                            <button
                              onClick={() => handleRegisterPhone(sub.chatId)}
                              disabled={tgPhoneSaving}
                              className="rounded-lg bg-blue-600 hover:bg-blue-700 px-2 py-1 text-[10px] font-bold text-white transition disabled:opacity-50"
                            >
                              {tgPhoneSaving ? '…' : 'Save'}
                            </button>
                            <button
                              onClick={() => { setTgEditPhone(null); setTgPhoneVal(''); }}
                              className="text-ink-400 hover:text-ink-600 text-xs"
                            >✕</button>
                          </div>
                        ) : (
                          <div className="flex items-center gap-2">
                            {sub.phone ? (
                              <span className="inline-flex items-center gap-1 rounded-full bg-emerald-50 border border-emerald-200 px-2 py-0.5 text-[11px] font-semibold text-emerald-700">
                                ✅ {sub.phone}
                              </span>
                            ) : (
                              <span className="text-[11px] text-ink-300 italic">Not registered</span>
                            )}
                            <button
                              onClick={() => { setTgEditPhone(sub.chatId); setTgPhoneVal(sub.phone || ''); setTgError(''); }}
                              className="text-[10px] font-semibold text-blue-500 hover:text-blue-700 hover:underline"
                            >
                              {sub.phone ? 'Edit' : '+ Register'}
                            </button>
                          </div>
                        )}
                      </td>

                      <td className="px-4 py-3 text-xs text-ink-400 whitespace-nowrap">
                        {sub.subscribedAt ? new Date(sub.subscribedAt).toLocaleString() : '—'}
                      </td>
                      <td className="px-4 py-3 text-right whitespace-nowrap">
                        <div className="relative inline-block text-left">
                          <button
                            type="button"
                            onClick={(e) => {
                              e.stopPropagation();
                              setActiveActionMenu(activeActionMenu === sub.chatId ? null : sub.chatId);
                            }}
                            className="inline-flex items-center gap-1.5 rounded-lg border border-ink-200 bg-white hover:bg-blue-50/50 hover:border-blue-400 px-3 py-1.5 text-xs font-bold text-ink-700 shadow-xs transition focus:outline-none focus:ring-2 focus:ring-blue-500/20"
                          >
                            <span>Action</span>
                            <ChevronDown
                              size={13}
                              className={`text-ink-400 transition-transform duration-150 ${activeActionMenu === sub.chatId ? 'rotate-180 text-blue-600' : ''}`}
                            />
                          </button>

                          {activeActionMenu === sub.chatId && (
                            <div
                              onClick={(e) => e.stopPropagation()}
                              className="absolute right-0 z-50 mt-1.5 w-52 rounded-xl border border-ink-200 bg-white py-1.5 shadow-xl ring-1 ring-black/5 animate-in fade-in zoom-in-95 duration-100 text-left"
                            >
                              <div className="px-3.5 py-1.5 text-[10px] font-bold uppercase tracking-wider text-ink-400 border-b border-ink-100 mb-1">
                                Action Menu
                              </div>

                              {/* 1. Edit */}
                              <button
                                type="button"
                                onClick={() => handleOpenEditModal(sub)}
                                className="flex w-full items-center gap-2.5 px-3.5 py-2 text-left text-xs font-medium text-ink-700 hover:bg-blue-50 hover:text-blue-700 transition"
                              >
                                <div className="flex h-7 w-7 items-center justify-center rounded-lg bg-blue-50 text-blue-600">
                                  <Pencil size={13} />
                                </div>
                                <div>
                                  <div className="font-bold text-ink-900">Edit Details</div>
                                  <div className="text-[10px] text-ink-400">Name, username &amp; phone</div>
                                </div>
                              </button>

                              {/* 2. Remove */}
                              <button
                                type="button"
                                onClick={() => {
                                  setActiveActionMenu(null);
                                  handleRemoveTgSubscriber(sub.chatId, sub.name);
                                }}
                                disabled={tgRemoving === sub.chatId}
                                className="flex w-full items-center gap-2.5 px-3.5 py-2 text-left text-xs font-medium text-amber-700 hover:bg-amber-50 transition"
                              >
                                <div className="flex h-7 w-7 items-center justify-center rounded-lg bg-amber-50 text-amber-600">
                                  <UserX size={13} />
                                </div>
                                <div>
                                  <div className="font-bold text-amber-900">Remove</div>
                                  <div className="text-[10px] text-amber-700/70">Unsubscribe from bot</div>
                                </div>
                              </button>

                              <div className="my-1 border-t border-ink-100" />

                              {/* 3. Delete */}
                              <button
                                type="button"
                                onClick={() => {
                                  setActiveActionMenu(null);
                                  handleDeleteSubscriber(sub.chatId, sub.name);
                                }}
                                disabled={tgRemoving === sub.chatId}
                                className="flex w-full items-center gap-2.5 px-3.5 py-2 text-left text-xs font-medium text-red-600 hover:bg-red-50 transition"
                              >
                                <div className="flex h-7 w-7 items-center justify-center rounded-lg bg-red-50 text-red-600">
                                  <Trash2 size={13} />
                                </div>
                                <div>
                                  <div className="font-bold text-red-700">Delete</div>
                                  <div className="text-[10px] text-red-500/70">Permanently delete record</div>
                                </div>
                              </button>
                            </div>
                          )}
                        </div>
                      </td>
                    </tr>
                  ))}
                </tbody>
              </table>
              <div className="border-t border-ink-100 px-4 py-2 text-xs text-ink-400">
                {tgSubscribers.length} subscriber{tgSubscribers.length !== 1 ? 's' : ''} total
                {' · '}
                {tgSubscribers.filter(s => s.phone).length} with registered phone
              </div>
            </div>
          )}

          {/* ── Add Subscriber Modal ── */}
          {tgAddOpen && (
            <div className="fixed inset-0 z-50 flex items-center justify-center bg-black/40 p-4">
              <div className="w-full max-w-md rounded-2xl bg-white shadow-2xl">
                <div className="flex items-center justify-between border-b border-ink-100 px-5 py-4">
                  <h3 className="font-bold text-ink-900">Add Subscriber Manually</h3>
                  <button onClick={() => setTgAddOpen(false)} className="text-ink-400 hover:text-ink-700 text-lg font-bold">✕</button>
                </div>
                <form onSubmit={handleAddSubscriber} className="p-5 space-y-3">
                  <p className="text-xs text-ink-500 bg-blue-50 border border-blue-200 rounded-lg px-3 py-2">
                    Add a person who hasn't messaged the bot yet. They can still receive OTP codes if their phone is registered. To also receive system notifications, they need to message <strong>@Sharp PlusBot</strong>.
                  </p>

                  <div>
                    <label className="block text-xs font-semibold text-ink-700 mb-1">Full Name *</label>
                    <input required value={tgAddForm.name}
                      onChange={e => setTgAddForm(f => ({ ...f, name: e.target.value }))}
                      placeholder="e.g. Anteneh Bekele"
                      className="w-full rounded-lg border border-ink-200 px-3 py-2 text-sm outline-none focus:border-blue-500" />
                  </div>

                  <div>
                    <label className="block text-xs font-semibold text-ink-700 mb-1">Phone Number * <span className="text-blue-600">(used for OTP login)</span></label>
                    <input required type="tel" value={tgAddForm.phone}
                      onChange={e => setTgAddForm(f => ({ ...f, phone: e.target.value }))}
                      placeholder="e.g. 0911000000"
                      className="w-full rounded-lg border border-ink-200 px-3 py-2 text-sm outline-none focus:border-blue-500" />
                  </div>

                  <div>
                    <label className="block text-xs font-semibold text-ink-700 mb-1">Telegram Username <span className="text-ink-400">(optional, without @)</span></label>
                    <input value={tgAddForm.username}
                      onChange={e => setTgAddForm(f => ({ ...f, username: e.target.value.replace(/^@/, '') }))}
                      placeholder="e.g. anteneh21"
                      className="w-full rounded-lg border border-ink-200 px-3 py-2 text-sm outline-none focus:border-blue-500" />
                  </div>

                  <div>
                    <label className="block text-xs font-semibold text-ink-700 mb-1">Telegram Chat ID <span className="text-ink-400">(optional — needed for notifications)</span></label>
                    <input value={tgAddForm.chatId}
                      onChange={e => setTgAddForm(f => ({ ...f, chatId: e.target.value }))}
                      placeholder="e.g. 1234567890"
                      className="w-full rounded-lg border border-ink-200 px-3 py-2 text-sm outline-none focus:border-blue-500" />
                    <p className="mt-1 text-[10px] text-ink-400">To get their Chat ID: have them message @Sharp PlusBot, then you'll see them appear in this list with their ID.</p>
                  </div>

                  {tgError && (
                    <div className="flex items-center gap-2 rounded-lg bg-red-50 border border-red-200 p-2.5 text-xs text-red-600">
                      ⚠ {tgError}
                    </div>
                  )}

                  <div className="flex justify-end gap-2 pt-1">
                    <button type="button" onClick={() => setTgAddOpen(false)}
                      className="rounded-lg border border-ink-200 px-4 py-2 text-xs font-semibold text-ink-600 hover:bg-ink-50 transition">
                      Cancel
                    </button>
                    <button type="submit" disabled={tgAddSaving}
                      className="rounded-lg bg-blue-600 hover:bg-blue-700 px-4 py-2 text-xs font-semibold text-white transition disabled:opacity-50">
                      {tgAddSaving ? 'Adding…' : 'Add Subscriber'}
                    </button>
                  </div>
                </form>
              </div>
            </div>
          )}

          {/* ── Edit Subscriber Modal ── */}
          {tgEditModalSub && (
            <div className="fixed inset-0 z-50 flex items-center justify-center bg-black/40 p-4 backdrop-blur-xs animate-in fade-in duration-150">
              <div className="w-full max-w-md rounded-2xl bg-white shadow-2xl border border-ink-100 overflow-hidden">
                <div className="flex items-center justify-between border-b border-ink-100 px-5 py-4 bg-gradient-to-r from-blue-50 to-indigo-50/50">
                  <div className="flex items-center gap-2.5">
                    <div className="flex h-8 w-8 items-center justify-center rounded-lg bg-blue-600 text-white shadow-xs">
                      <Pencil size={15} />
                    </div>
                    <div>
                      <h3 className="font-bold text-ink-900 text-sm">Edit Telegram Subscriber</h3>
                    </div>
                  </div>
                  <button
                    onClick={() => { setTgEditModalSub(null); setTgError(''); }}
                    className="flex h-7 w-7 items-center justify-center rounded-lg text-ink-400 hover:bg-white hover:text-ink-700 text-base font-bold transition"
                  >
                    ✕
                  </button>
                </div>

                <form onSubmit={handleUpdateSubscriber} className="p-5 space-y-3.5">
                  <div>
                    <label className="block text-xs font-semibold text-ink-700 mb-1">Full Name *</label>
                    <input
                      required
                      type="text"
                      value={tgEditForm.name}
                      onChange={e => setTgEditForm(f => ({ ...f, name: e.target.value }))}
                      placeholder="e.g. Gedamu Waleigh"
                      className="w-full rounded-xl border border-ink-200 px-3.5 py-2 text-sm outline-none focus:border-blue-500 focus:ring-2 focus:ring-blue-100 transition"
                    />
                  </div>

                  <div>
                    <label className="block text-xs font-semibold text-ink-700 mb-1">
                      Phone Number * <span className="text-blue-600 font-normal">(used for OTP verification)</span>
                    </label>
                    <input
                      required
                      type="tel"
                      value={tgEditForm.phone}
                      onChange={e => setTgEditForm(f => ({ ...f, phone: e.target.value }))}
                      placeholder="e.g. 0912627366"
                      className="w-full rounded-xl border border-ink-200 px-3.5 py-2 text-sm outline-none focus:border-blue-500 focus:ring-2 focus:ring-blue-100 transition"
                    />
                  </div>

                  <div>
                    <label className="block text-xs font-semibold text-ink-700 mb-1">
                      Telegram Username <span className="text-ink-400 font-normal">(without @)</span>
                    </label>
                    <input
                      type="text"
                      value={tgEditForm.username}
                      onChange={e => setTgEditForm(f => ({ ...f, username: e.target.value.replace(/^@/, '') }))}
                      placeholder="e.g. GreatestValue"
                      className="w-full rounded-xl border border-ink-200 px-3.5 py-2 text-sm outline-none focus:border-blue-500 focus:ring-2 focus:ring-blue-100 transition"
                    />
                  </div>

                  <div className="rounded-xl bg-ink-50 p-3 border border-ink-200/70">
                    <div className="flex items-center justify-between text-[11px]">
                      <span className="font-semibold text-ink-500">Telegram Chat ID:</span>
                      <span className="font-mono text-ink-700 font-bold">{tgEditModalSub.chatId || '—'}</span>
                    </div>
                    {tgEditModalSub.subscribedAt && (
                      <div className="flex items-center justify-between text-[11px] mt-1 pt-1 border-t border-ink-200/50">
                        <span className="font-semibold text-ink-500">Subscribed At:</span>
                        <span className="text-ink-600">{new Date(tgEditModalSub.subscribedAt).toLocaleString()}</span>
                      </div>
                    )}
                  </div>

                  {tgError && (
                    <div className="flex items-center gap-2 rounded-xl bg-red-50 border border-red-200 p-2.5 text-xs text-red-600">
                      <AlertCircle size={14} className="flex-shrink-0" />
                      <span>{tgError}</span>
                    </div>
                  )}

                  <div className="flex justify-end gap-2.5 pt-2">
                    <button
                      type="button"
                      onClick={() => { setTgEditModalSub(null); setTgError(''); }}
                      className="rounded-xl border border-ink-200 px-4 py-2 text-xs font-semibold text-ink-600 hover:bg-ink-50 transition"
                    >
                      Cancel
                    </button>
                    <button
                      type="submit"
                      disabled={tgEditSaving}
                      className="inline-flex items-center gap-1.5 rounded-xl bg-blue-600 hover:bg-blue-700 px-4 py-2 text-xs font-semibold text-white transition disabled:opacity-50 shadow-xs"
                    >
                      <Save size={14} />
                      {tgEditSaving ? 'Saving…' : 'Save Changes'}
                    </button>
                  </div>
                </form>
              </div>
            </div>
          )}
        </Card>
      )}

      {/* ── Tab: Order Printers ── */}
      {currentTab === 'printers' && (hasRole('admin') || user?.role === 'developer') && (
        <div className="space-y-6 w-full max-w-5xl">
          <Card className="p-6 border border-ink-100 shadow-sm rounded-2xl bg-white">
            <div className="flex flex-col sm:flex-row sm:items-center justify-between pb-4 border-b border-ink-100 gap-3">
              <div className="flex items-center gap-3">
                <div className="flex h-10 w-10 items-center justify-center rounded-xl bg-cyan-50 border border-cyan-100 text-cyan-600">
                  <Printer size={20} />
                </div>
                <h3 className="text-base font-bold text-ink-900">Order &amp; POS Receipt Printers</h3>
              </div>

              <div className="flex items-center gap-2">
                <Button
                  type="button"
                  onClick={() => setAddPrinterModal(true)}
                  className="bg-blue-600 hover:bg-blue-700 text-white text-xs py-1.5 px-3"
                >
                  <Plus size={14} /> Add Printer
                </Button>
                <Button
                  type="button"
                  onClick={handleSystemSubmit}
                  disabled={systemSaving}
                  className="bg-emerald-600 hover:bg-emerald-700 text-white text-xs py-1.5 px-3.5"
                >
                  <Save size={13} /> {systemSaving ? 'Saving…' : 'Save Printers'}
                </Button>
              </div>
            </div>

            {/* Printers Grid */}
            <div className="mt-5 grid grid-cols-1 md:grid-cols-2 gap-4">
              {(systemForm.printers || []).map((p) => (
                <div
                  key={p.id}
                  className={`p-4 rounded-xl border-2 transition-all ${p.isDefault ? 'border-blue-500 bg-blue-50/20' : 'border-ink-100 bg-white hover:border-ink-200'
                    }`}
                >
                  <div className="flex items-start justify-between">
                    <div className="flex items-center gap-2.5">
                      <div className="flex h-9 w-9 items-center justify-center rounded-lg bg-slate-100 text-slate-700">
                        <Printer size={18} />
                      </div>
                      <div>
                        <h4 className="font-bold text-ink-900 text-sm flex items-center gap-2">
                          {p.name}
                          {p.isDefault && (
                            <span className="rounded-full bg-blue-100 text-blue-700 text-[10px] font-black px-2 py-0.5 uppercase tracking-wide">
                              Default
                            </span>
                          )}
                        </h4>
                        <p className="text-xs text-ink-400">
                          {p.type === 'thermal_80mm' ? '80mm ESC/POS Thermal' : p.type === 'thermal_58mm' ? '58mm ESC/POS Thermal' : 'Standard A4 Laser / Inkjet'} • {p.paperWidth}mm width
                        </p>
                      </div>
                    </div>

                    <button
                      type="button"
                      onClick={() => handleDeletePrinter(p.id)}
                      className="text-red-400 hover:text-red-600 p-1"
                      title="Delete Printer"
                    >
                      <Trash2 size={15} />
                    </button>
                  </div>

                  <div className="mt-4 pt-3 border-t border-ink-50 flex items-center justify-between text-xs">
                    <div className="flex items-center gap-2 text-ink-500 font-medium">
                      <span>IP / Host:</span>
                      <code className="text-ink-700 bg-slate-100 px-1.5 py-0.5 rounded text-[11px] font-mono">{p.ip || '127.0.0.1'}</code>
                    </div>

                    <div className="flex items-center gap-2">
                      {!p.isDefault && (
                        <button
                          type="button"
                          onClick={() => handleSetDefaultPrinter(p.id)}
                          className="text-[11px] font-bold text-blue-600 hover:text-blue-800"
                        >
                          Make Default
                        </button>
                      )}
                      <button
                        type="button"
                        onClick={() => setTestSlipModal(p)}
                        className="inline-flex items-center gap-1 rounded-lg bg-slate-100 hover:bg-slate-200 text-slate-800 px-2.5 py-1 text-xs font-bold transition"
                      >
                        <Receipt size={13} /> Print Test Slip
                      </button>
                    </div>
                  </div>
                </div>
              ))}
            </div>

            <div className="mt-5 rounded-xl bg-blue-50/70 border border-blue-100 p-3.5 text-xs text-blue-800 flex items-center justify-between">
              <div className="flex items-center gap-2">
                <Receipt size={16} className="text-blue-600 flex-shrink-0" />
                <span>Thermal receipt printing directly handles over-the-counter Cash Sales and GRV Receiving slips.</span>
              </div>
              <button
                type="button"
                onClick={() => setTestSlipModal(systemForm.printers?.[0] || DEFAULT_PRINTERS[0])}
                className="font-bold underline text-blue-700 hover:text-blue-900 shrink-0 ml-3"
              >
                Simulate 80mm Slip
              </button>
            </div>
          </Card>
        </div>
      )}

      {/* ── Tab: Third-Party System API Integration Fields ── */}
      {currentTab === 'api' && (hasRole('admin') || user?.role === 'developer') && (
        <div className="space-y-6 w-full max-w-6xl">
          {systemSuccess && (
            <div className="flex items-center gap-2 rounded-xl border border-emerald-200 bg-emerald-50 px-4 py-3 text-xs font-semibold text-emerald-800">
              <CheckCircle2 size={16} />
              <span>{systemSuccess}</span>
            </div>
          )}
          {systemError && (
            <div className="flex items-center gap-2 rounded-xl border border-rose-200 bg-rose-50 px-4 py-3 text-xs font-semibold text-rose-800">
              <AlertCircle size={16} />
              <span>{systemError}</span>
            </div>
          )}
          {directCommStatus?.attempted && (
            <div
              className={`flex items-center justify-between gap-2 rounded-xl border px-4 py-3 text-xs font-semibold ${directCommStatus.connected
                  ? 'border-emerald-300 bg-emerald-50 text-emerald-900'
                  : 'border-amber-300 bg-amber-50 text-amber-900'
                }`}
            >
              <div className="flex items-center gap-2">
                {directCommStatus.connected ? <CheckCircle2 size={16} className="text-emerald-600" /> : <AlertTriangle size={16} className="text-amber-600" />}
                <span>
                  Direct API Communication: {directCommStatus.message} ({directCommStatus.durationMs}ms)
                </span>
              </div>
              {directCommStatus.initialSyncPushed && (
                <span className="rounded-full bg-emerald-600 text-white px-2.5 py-0.5 text-[10px] font-bold">
                  Auto-Synced {directCommStatus.pushedCount} Records
                </span>
              )}
            </div>
          )}

          {/* Card 1: Inbound API Gateway Fields for External/Third-Party Access */}
          <Card className="p-6 border border-ink-100 shadow-sm rounded-2xl bg-white space-y-5">
            <div className="flex flex-col sm:flex-row sm:items-center justify-between pb-4 border-b border-ink-100 gap-3">
              <div className="flex items-center gap-3">
                <div className="flex h-10 w-10 items-center justify-center rounded-xl bg-indigo-50 border border-indigo-100 text-indigo-600">
                  <Globe size={20} />
                </div>
                <h3 className="text-base font-bold text-ink-900">Third-Party System API Integration Fields</h3>
              </div>

              <div className="flex items-center gap-2 flex-wrap">
                <Link
                  to="/erp-integrations"
                  className="inline-flex items-center gap-1.5 rounded-xl border border-indigo-200 bg-indigo-50 hover:bg-indigo-100 text-indigo-700 px-3 py-1.5 text-xs font-bold transition"
                >
                  <ExternalLink size={13} />
                  <span>Open Full API Explorer &amp; Audit</span>
                </Link>
                <label className="inline-flex items-center gap-2 rounded-xl border border-slate-200 bg-slate-50 px-3 py-1.5 text-xs font-bold text-slate-700 cursor-pointer">
                  <input
                    type="checkbox"
                    checked={systemForm.externalApiConfig?.enabled !== false}
                    onChange={(e) => updateApiCfg({ enabled: e.target.checked })}
                    className="rounded border-slate-300 text-indigo-600"
                  />
                  <span>API Gateway Enabled</span>
                </label>
              </div>
            </div>

            <div className="grid grid-cols-1 sm:grid-cols-2 lg:grid-cols-3 gap-4">
              {/* Public External Endpoint URL */}
              <div className="lg:col-span-2">
                <label className="block text-xs font-bold text-ink-700 mb-1">
                  System External API Endpoint URL (Share with Third-Party ERP)
                </label>
                <div className="flex items-center gap-2">
                  <input
                    type="text"
                    readOnly
                    value={`${typeof window !== 'undefined' ? window.location.origin : 'http://localhost:5000'}${systemForm.externalApiConfig?.apiBasePath || '/api/external/v1'}`}
                    className="flex-1 rounded-xl border border-ink-200 bg-slate-50 px-3 py-2 text-xs font-mono text-indigo-700 outline-none"
                  />
                  <button
                    type="button"
                    onClick={() => {
                      const u = `${typeof window !== 'undefined' ? window.location.origin : 'http://localhost:5000'}${systemForm.externalApiConfig?.apiBasePath || '/api/external/v1'}`;
                      navigator.clipboard.writeText(u);
                      setApiTabCopyId('apiUrl');
                      setTimeout(() => setApiTabCopyId(''), 2000);
                    }}
                    className="inline-flex items-center gap-1 rounded-xl border border-ink-200 bg-white hover:bg-slate-50 px-3 py-2 text-xs font-bold text-ink-700"
                  >
                    {apiTabCopyId === 'apiUrl' ? <Check size={13} className="text-emerald-600" /> : <Copy size={13} />}
                    <span>{apiTabCopyId === 'apiUrl' ? 'Copied' : 'Copy'}</span>
                  </button>
                </div>
              </div>

              {/* Auth Header Field */}
              <div>
                <label className="block text-xs font-bold text-ink-700 mb-1">
                  API Auth Header Name <span className="text-[10px] font-normal text-ink-400">(HTTP Header)</span>
                </label>
                <input
                  type="text"
                  value={systemForm.externalApiConfig?.authHeaderName || 'X-API-Key'}
                  onChange={(e) => updateApiCfg({ authHeaderName: e.target.value })}
                  placeholder="e.g. X-API-Key or Authorization"
                  className="w-full rounded-xl border border-ink-200 px-3 py-2 text-xs font-mono outline-none focus:border-indigo-500"
                />
              </div>

              {/* Default Response Format */}
              <div>
                <label className="block text-xs font-bold text-ink-700 mb-1">Default Response Format</label>
                <SearchableSelect
                  value={systemForm.externalApiConfig?.defaultFormat || 'json'}
                  onChange={(e) => updateApiCfg({ defaultFormat: e.target.value })}
                  className="w-full rounded-xl border border-ink-200 px-3 py-2 text-xs bg-white outline-none focus:border-indigo-500"
                >
                  <option value="json">JSON (REST Standard)</option>
                  <option value="csv">CSV (Spreadsheet / ERP Import)</option>
                </SearchableSelect>
              </div>

              {/* Rate Limit */}
              <div>
                <label className="block text-xs font-bold text-ink-700 mb-1">Rate Limit (Requests / Min)</label>
                <input
                  type="number"
                  min={10}
                  max={5000}
                  value={systemForm.externalApiConfig?.rateLimitPerMinute ?? 120}
                  onChange={(e) => updateApiCfg({ rateLimitPerMinute: Number(e.target.value) || 120 })}
                  className="w-full rounded-xl border border-ink-200 px-3 py-2 text-xs font-mono outline-none focus:border-indigo-500"
                />
              </div>

              {/* Allowed IPs */}
              <div>
                <label className="block text-xs font-bold text-ink-700 mb-1">Allowed Third-Party IPs (optional)</label>
                <input
                  type="text"
                  value={systemForm.externalApiConfig?.allowedIps || ''}
                  onChange={(e) => updateApiCfg({ allowedIps: e.target.value })}
                  placeholder="e.g. 196.188.1.10, localhost (blank = all)"
                  className="w-full rounded-xl border border-ink-200 px-3 py-2 text-xs font-mono outline-none focus:border-indigo-500"
                />
              </div>
            </div>

            {/* Exposed Data Scopes */}
            <div className="pt-2">
              <label className="block text-xs font-bold text-ink-700 mb-2">
                Exposed Endpoints for Third-Party Access
              </label>
              <div className="grid grid-cols-1 sm:grid-cols-2 lg:grid-cols-4 gap-2.5">
                {[
                  { key: 'exposeStockBalance', label: 'Stock Balance API', path: '/stock-balance' },
                  { key: 'exposeTransactions', label: 'Transactions API', path: '/transactions' },
                  { key: 'exposeSalesAudit', label: 'Sales Audit API', path: '/sales-audit' },
                  { key: 'exposeReports', label: 'Reports & Ledger API', path: '/reports/*' },
                ].map((sc) => (
                  <label
                    key={sc.key}
                    className={`flex items-start gap-2.5 rounded-xl border p-3 cursor-pointer transition ${systemForm.externalApiConfig?.[sc.key] !== false
                        ? 'border-indigo-200 bg-indigo-50/50'
                        : 'border-slate-200 bg-slate-50/50'
                      }`}
                  >
                    <input
                      type="checkbox"
                      checked={systemForm.externalApiConfig?.[sc.key] !== false}
                      onChange={(e) => updateApiCfg({ [sc.key]: e.target.checked })}
                      className="mt-0.5 rounded border-slate-300 text-indigo-600"
                    />
                    <div className="text-xs">
                      <div className="font-bold text-ink-800">{sc.label}</div>
                      <div className="font-mono text-[10px] text-indigo-600">{sc.path}</div>
                    </div>
                  </label>
                ))}
              </div>
            </div>
          </Card>

          {/* Card 2: Outbound Third-Party Remote ERP & Webhook Fields */}
          <Card className="p-6 border border-ink-100 shadow-sm rounded-2xl bg-white space-y-5">
            <div className="flex flex-col sm:flex-row sm:items-center justify-between pb-4 border-b border-ink-100 gap-3">
              <div className="flex items-center gap-3">
                <div className="flex h-10 w-10 items-center justify-center rounded-xl bg-emerald-50 border border-emerald-100 text-emerald-600">
                  <Server size={20} />
                </div>
                <h3 className="text-base font-bold text-ink-900">Third-Party Remote ERP Connection Fields</h3>
              </div>

              <button
                type="button"
                onClick={() => setShowThirdPartySecrets((v) => !v)}
                className="inline-flex items-center gap-1.5 rounded-xl border border-slate-200 bg-white hover:bg-slate-50 px-3 py-1.5 text-xs font-bold text-slate-700"
              >
                {showThirdPartySecrets ? <EyeOff size={13} /> : <Eye size={13} />}
                <span>{showThirdPartySecrets ? 'Hide Secrets' : 'Show Secrets'}</span>
              </button>
            </div>

            <div className="grid grid-cols-1 sm:grid-cols-2 lg:grid-cols-3 gap-4">
              <div>
                <label className="block text-xs font-bold text-ink-700 mb-1">Third-Party System Name</label>
                <input
                  type="text"
                  value={systemForm.externalApiConfig?.thirdPartyName || ''}
                  onChange={(e) => updateApiCfg({ thirdPartyName: e.target.value })}
                  placeholder="e.g. Head Office Odoo / SAP / Peachtree"
                  className="w-full rounded-xl border border-ink-200 px-3 py-2 text-xs outline-none focus:border-emerald-500"
                />
              </div>

              <div>
                <label className="block text-xs font-bold text-ink-700 mb-1">Third-Party Platform</label>
                <SearchableSelect
                  value={systemForm.externalApiConfig?.thirdPartyPlatform || 'generic_rest'}
                  onChange={(e) => updateApiCfg({ thirdPartyPlatform: e.target.value })}
                  className="w-full rounded-xl border border-ink-200 px-3 py-2 text-xs bg-white outline-none focus:border-emerald-500"
                >
                  <option value="generic_rest">Generic REST ERP</option>
                  <option value="odoo">Odoo ERP</option>
                  <option value="sap">SAP Business One / S/4HANA</option>
                  <option value="erpnext">ERPNext / Frappe</option>
                  <option value="dynamics365">Microsoft Dynamics 365</option>
                  <option value="sage">Sage / Peachtree</option>
                  <option value="custom">Custom Middleware</option>
                </SearchableSelect>
              </div>

              <div>
                <label className="block text-xs font-bold text-ink-700 mb-1">Third-Party API Base URL or IP:Port</label>
                <input
                  type="text"
                  value={systemForm.externalApiConfig?.thirdPartyBaseUrl || ''}
                  onChange={(e) => updateApiCfg({ thirdPartyBaseUrl: e.target.value })}
                  placeholder="e.g. 196.191.244.129:7864 or https://erp.example.com/api/v1"
                  className="w-full rounded-xl border border-ink-200 px-3 py-2 text-xs font-mono outline-none focus:border-emerald-500"
                />
              </div>

              <div>
                <label className="block text-xs font-bold text-ink-700 mb-1">Remote Authentication Type</label>
                <SearchableSelect
                  value={systemForm.externalApiConfig?.thirdPartyAuthType || 'api_key'}
                  onChange={(e) => updateApiCfg({ thirdPartyAuthType: e.target.value })}
                  className="w-full rounded-xl border border-ink-200 px-3 py-2 text-xs bg-white outline-none focus:border-emerald-500"
                >
                  <option value="api_key">API Key Header</option>
                  <option value="bearer">Bearer Token</option>
                  <option value="basic">Basic Auth (user:pass)</option>
                  <option value="custom_header">Custom Header</option>
                  <option value="none">No Authentication</option>
                </SearchableSelect>
              </div>

              <div>
                <label className="block text-xs font-bold text-ink-700 mb-1">
                  Remote Auth Header Name <span className="text-[10px] font-normal text-ink-400">(HTTP Header)</span>
                </label>
                <input
                  type="text"
                  value={systemForm.externalApiConfig?.thirdPartyAuthHeader || 'X-API-Key'}
                  onChange={(e) => updateApiCfg({ thirdPartyAuthHeader: e.target.value })}
                  placeholder="e.g. X-API-Key or Authorization"
                  className="w-full rounded-xl border border-ink-200 px-3 py-2 text-xs font-mono outline-none focus:border-emerald-500"
                />
              </div>

              <div>
                <label className="block text-xs font-bold text-ink-700 mb-1">Third-Party API Key / Access Token</label>
                <input
                  type={showThirdPartySecrets ? 'text' : 'password'}
                  value={systemForm.externalApiConfig?.thirdPartyApiKey || ''}
                  onChange={(e) => updateApiCfg({ thirdPartyApiKey: e.target.value })}
                  placeholder="Enter remote ERP API key or bearer token"
                  className="w-full rounded-xl border border-ink-200 px-3 py-2 text-xs font-mono outline-none focus:border-emerald-500"
                />
              </div>

              <div>
                <label className="block text-xs font-bold text-ink-700 mb-1">Client Secret / Secondary Token</label>
                <input
                  type={showThirdPartySecrets ? 'text' : 'password'}
                  value={systemForm.externalApiConfig?.thirdPartySecretKey || ''}
                  onChange={(e) => updateApiCfg({ thirdPartySecretKey: e.target.value })}
                  placeholder="Optional client secret / HMAC key"
                  className="w-full rounded-xl border border-ink-200 px-3 py-2 text-xs font-mono outline-none focus:border-emerald-500"
                />
              </div>

              <div>
                <label className="block text-xs font-bold text-ink-700 mb-1">Webhook Callback URL</label>
                <input
                  type="url"
                  value={systemForm.externalApiConfig?.webhookCallbackUrl || ''}
                  onChange={(e) => updateApiCfg({ webhookCallbackUrl: e.target.value })}
                  placeholder="https://remote-erp.example.com/webhooks/sharpplus"
                  className="w-full rounded-xl border border-ink-200 px-3 py-2 text-xs font-mono outline-none focus:border-emerald-500"
                />
              </div>

              <div>
                <label className="block text-xs font-bold text-ink-700 mb-1">Webhook Signing Secret</label>
                <input
                  type={showThirdPartySecrets ? 'text' : 'password'}
                  value={systemForm.externalApiConfig?.webhookSigningSecret || ''}
                  onChange={(e) => updateApiCfg({ webhookSigningSecret: e.target.value })}
                  placeholder="whsec_..."
                  className="w-full rounded-xl border border-ink-200 px-3 py-2 text-xs font-mono outline-none focus:border-emerald-500"
                />
              </div>

              <div>
                <label className="block text-xs font-bold text-ink-700 mb-1">
                  Health / Status Check Path <span className="text-[10px] font-normal text-ink-400">(auto-detected if 404)</span>
                </label>
                <input
                  type="text"
                  value={systemForm.externalApiConfig?.thirdPartyHealthPath || '/'}
                  onChange={(e) => updateApiCfg({ thirdPartyHealthPath: e.target.value })}
                  placeholder="e.g. / or /api/health or /ping"
                  className="w-full rounded-xl border border-ink-200 px-3 py-2 text-xs font-mono outline-none focus:border-emerald-500"
                />
              </div>

              <div>
                <label className="block text-xs font-bold text-ink-700 mb-1">Push Sync Endpoint Path</label>
                <input
                  type="text"
                  value={systemForm.externalApiConfig?.thirdPartyPushPath || '/sync/receive'}
                  onChange={(e) => updateApiCfg({ thirdPartyPushPath: e.target.value })}
                  placeholder="/sync/receive"
                  className="w-full rounded-xl border border-ink-200 px-3 py-2 text-xs font-mono outline-none focus:border-emerald-500"
                />
              </div>

              <div>
                <label className="block text-xs font-bold text-ink-700 mb-1">Stock Balance Fetch Path</label>
                <input
                  type="text"
                  value={systemForm.externalApiConfig?.thirdPartyStockPath || '/stock-balance'}
                  onChange={(e) => updateApiCfg({ thirdPartyStockPath: e.target.value })}
                  placeholder="/stock-balance"
                  className="w-full rounded-xl border border-ink-200 px-3 py-2 text-xs font-mono outline-none focus:border-emerald-500"
                />
              </div>

              <div>
                <label className="block text-xs font-bold text-ink-700 mb-1">Transactions Fetch Path</label>
                <input
                  type="text"
                  value={systemForm.externalApiConfig?.thirdPartyTransactionsPath || '/transactions'}
                  onChange={(e) => updateApiCfg({ thirdPartyTransactionsPath: e.target.value })}
                  placeholder="/transactions"
                  className="w-full rounded-xl border border-ink-200 px-3 py-2 text-xs font-mono outline-none focus:border-emerald-500"
                />
              </div>
            </div>

            <div className="flex flex-wrap items-center justify-between gap-3 pt-4 border-t border-ink-100">
              <div className="flex items-center gap-4 flex-wrap text-xs">
                <label className="inline-flex items-center gap-2 font-semibold text-ink-700 cursor-pointer">
                  <input
                    type="checkbox"
                    checked={Boolean(systemForm.externalApiConfig?.autoSyncEnabled)}
                    onChange={(e) => updateApiCfg({ autoSyncEnabled: e.target.checked })}
                    className="rounded border-slate-300 text-emerald-600"
                  />
                  <span>Enable Auto-Sync Schedule</span>
                </label>
                <div className="flex items-center gap-2">
                  <span className="text-ink-500">Interval (min):</span>
                  <input
                    type="number"
                    min={1}
                    max={1440}
                    value={systemForm.externalApiConfig?.syncIntervalMinutes ?? 15}
                    onChange={(e) => updateApiCfg({ syncIntervalMinutes: Number(e.target.value) || 15 })}
                    className="w-20 rounded-lg border border-ink-200 px-2 py-1 text-xs font-mono outline-none"
                  />
                </div>
              </div>

              <div className="flex items-center gap-2 flex-wrap">
                <Button
                  type="button"
                  variant="ghost"
                  onClick={handleFetchFromThirdParty}
                  disabled={thirdPartyFetchLoading || systemSaving}
                  className="border border-indigo-200 bg-indigo-50 text-indigo-800 hover:bg-indigo-100 text-xs"
                >
                  {thirdPartyFetchLoading ? <Loader2 size={14} className="animate-spin" /> : <RotateCcw size={14} />}
                  <span>{thirdPartyFetchLoading ? 'Fetching…' : 'Fetch Transactions & Stock Value'}</span>
                </Button>
                <Button
                  type="button"
                  variant="ghost"
                  onClick={handleSyncThirdPartyConnector}
                  disabled={systemSaving || thirdPartyFetchLoading}
                  className="border border-emerald-200 bg-emerald-50 text-emerald-800 hover:bg-emerald-100 text-xs"
                >
                  <Webhook size={14} />
                  <span>Save &amp; Sync Remote Connector</span>
                </Button>
                <Button
                  type="button"
                  onClick={handleSystemSubmit}
                  disabled={systemSaving}
                  className="bg-blue-600 hover:bg-blue-700 text-white text-xs"
                >
                  <Save size={14} />
                  <span>{systemSaving ? 'Saving…' : 'Save API Settings'}</span>
                </Button>
              </div>
            </div>

            {thirdPartyFetchResult && (
              <div className="mt-4 rounded-2xl border border-indigo-200 bg-indigo-50/40 p-4 space-y-4">
                <div className="flex flex-wrap items-center justify-between gap-2">
                  <div className="flex items-center gap-2">
                    <CheckCircle2 size={16} className="text-emerald-600" />
                    <span className="text-xs font-black text-ink-900">
                      Item Code &amp; Whole Stock Value Sync ({thirdPartyFetchResult.baseUrl})
                    </span>
                  </div>
                  <span className="text-[11px] font-mono text-indigo-700">
                    {thirdPartyFetchResult.durationMs}ms
                    {thirdPartyFetchResult.resolvedTransactionsPath ? ` · Txns: ${thirdPartyFetchResult.resolvedTransactionsPath}` : ''}
                    {thirdPartyFetchResult.resolvedStockPath ? ` · Stock: ${thirdPartyFetchResult.resolvedStockPath}` : ''}
                  </span>
                </div>

                <div className="grid grid-cols-2 sm:grid-cols-4 gap-3 text-xs">
                  <div className="rounded-xl bg-white border border-ink-100 p-3">
                    <div className="text-[10px] font-bold uppercase text-ink-400">Our Whole Stock Value</div>
                    <div className="text-sm font-black text-ink-900 font-mono mt-0.5">
                      {systemForm.currencySymbol || 'ETB'} {Number(thirdPartyFetchResult.wholeStockValue?.localAfter || 0).toLocaleString()}
                    </div>
                  </div>
                  <div className="rounded-xl bg-white border border-ink-100 p-3">
                    <div className="text-[10px] font-bold uppercase text-ink-400">Third-Party Stock Value</div>
                    <div className="text-sm font-black text-blue-700 font-mono mt-0.5">
                      {systemForm.currencySymbol || 'ETB'} {Number(thirdPartyFetchResult.wholeStockValue?.remoteReported || 0).toLocaleString()}
                    </div>
                  </div>
                  <div className="rounded-xl bg-white border border-ink-100 p-3">
                    <div className="text-[10px] font-bold uppercase text-ink-400">Matched Item Codes</div>
                    <div className="text-sm font-black text-emerald-700 font-mono mt-0.5">
                      {thirdPartyFetchResult.wholeStockValue?.matchedItemCodesCount || 0} / {thirdPartyFetchResult.wholeStockValue?.totalRemoteItems || 0}
                    </div>
                  </div>
                  <div className="rounded-xl bg-white border border-ink-100 p-3">
                    <div className="text-[10px] font-bold uppercase text-ink-400">Fetched / Imported Txns</div>
                    <div className="text-sm font-black text-indigo-700 font-mono mt-0.5">
                      {thirdPartyFetchResult.transactions?.fetchedCount || 0} ({thirdPartyFetchResult.transactions?.importedCount || 0} new)
                    </div>
                  </div>
                </div>

                {thirdPartyFetchResult.matchedItems?.length > 0 && (
                  <div className="max-h-52 overflow-auto rounded-xl border border-ink-200 bg-white">
                    <table className="w-full text-[11px] text-left">
                      <thead className="bg-slate-50 text-ink-700 font-bold sticky top-0 border-b border-ink-100">
                        <tr>
                          <th className="p-2">Item Code</th>
                          <th className="p-2">Item Name</th>
                          <th className="p-2 text-right">Our Qty</th>
                          <th className="p-2 text-right">Remote Qty</th>
                          <th className="p-2 text-right">Unit Cost</th>
                          <th className="p-2 text-right">Our Stock Value</th>
                          <th className="p-2 text-right">Remote Value</th>
                        </tr>
                      </thead>
                      <tbody className="divide-y divide-ink-50">
                        {thirdPartyFetchResult.matchedItems.map((it, idx) => (
                          <tr key={idx}>
                            <td className="p-2 font-mono font-bold text-indigo-700">{it.itemCode || '—'}</td>
                            <td className="p-2 font-medium text-ink-900">{it.itemName}</td>
                            <td className="p-2 text-right font-mono">{it.localQty}</td>
                            <td className="p-2 text-right font-mono">{it.remoteQty}</td>
                            <td className="p-2 text-right font-mono">{it.unitCost}</td>
                            <td className="p-2 text-right font-mono font-bold">{it.localStockValue?.toLocaleString()}</td>
                            <td className="p-2 text-right font-mono font-bold text-blue-700">{it.remoteStockValue?.toLocaleString()}</td>
                          </tr>
                        ))}
                      </tbody>
                    </table>
                  </div>
                )}

                {thirdPartyFetchResult.transactions?.recentSynced?.length > 0 && (
                  <div className="max-h-52 overflow-auto rounded-xl border border-ink-200 bg-white">
                    <table className="w-full text-[11px] text-left">
                      <thead className="bg-slate-50 text-ink-700 font-bold sticky top-0 border-b border-ink-100">
                        <tr>
                          <th className="p-2">Voucher No</th>
                          <th className="p-2">Type</th>
                          <th className="p-2">Matched Item Codes</th>
                          <th className="p-2 text-right">Amount</th>
                          <th className="p-2">Sync Status</th>
                        </tr>
                      </thead>
                      <tbody className="divide-y divide-ink-50">
                        {thirdPartyFetchResult.transactions.recentSynced.map((tx, idx) => (
                          <tr key={idx}>
                            <td className="p-2 font-mono font-bold text-ink-900">{tx.voucherNo}</td>
                            <td className="p-2 uppercase text-[10px] font-bold">{tx.voucherType}</td>
                            <td className="p-2 font-mono text-indigo-700">{(tx.itemCodes || []).join(', ') || '—'}</td>
                            <td className="p-2 text-right font-mono font-bold">{Number(tx.totalAmount || 0).toLocaleString()}</td>
                            <td className="p-2">
                              <span className={`px-2 py-0.5 rounded-full text-[10px] font-bold ${tx.syncStatus === 'imported'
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
              </div>
            )}
          </Card>

          {/* Card 3: Quick Issued API Keys for Third-Party Clients */}
          <Card className="p-6 border border-ink-100 shadow-sm rounded-2xl bg-white space-y-4">
            <div className="flex flex-col sm:flex-row sm:items-center justify-between gap-3 pb-3 border-b border-ink-100">
              <div className="flex items-center gap-2.5">
                <KeyRound size={18} className="text-indigo-600" />
                <h3 className="text-sm font-bold text-ink-900">Issued Third-Party API Keys</h3>
              </div>

              <div className="flex items-center gap-2">
                <input
                  type="text"
                  value={quickKeyName}
                  onChange={(e) => setQuickKeyName(e.target.value)}
                  placeholder="Key label (e.g. Odoo Production)"
                  className="rounded-xl border border-ink-200 px-3 py-1.5 text-xs outline-none focus:border-indigo-500"
                />
                <Button
                  type="button"
                  onClick={handleGenerateQuickApiKey}
                  disabled={quickKeyGenerating}
                  className="text-xs py-1.5 px-3"
                >
                  {quickKeyGenerating ? <Loader2 size={13} className="animate-spin" /> : <Plus size={13} />}
                  <span>Generate Key</span>
                </Button>
              </div>
            </div>

            {generatedKeyPlain && (
              <div className="rounded-xl border border-emerald-300 bg-emerald-50 p-3 text-xs space-y-1.5">
                <div className="font-bold text-emerald-900">New API Key Generated (copy now — shown once):</div>
                <div className="flex items-center gap-2">
                  <code className="flex-1 rounded-lg bg-white border border-emerald-200 px-2.5 py-1.5 font-mono text-slate-900 break-all">
                    {generatedKeyPlain}
                  </code>
                  <button
                    type="button"
                    onClick={() => {
                      navigator.clipboard.writeText(generatedKeyPlain);
                      setApiTabCopyId('plainKey');
                      setTimeout(() => setApiTabCopyId(''), 2000);
                    }}
                    className="rounded-lg bg-emerald-600 hover:bg-emerald-700 text-white px-3 py-1.5 font-bold shrink-0"
                  >
                    {apiTabCopyId === 'plainKey' ? 'Copied!' : 'Copy'}
                  </button>
                </div>
              </div>
            )}

            {settingsApiKeysLoading ? (
              <div className="py-6 text-center text-xs text-ink-400">Loading issued keys…</div>
            ) : settingsApiKeys.length === 0 ? (
              <div className="py-6 text-center text-xs text-ink-400">
                No API keys issued yet. Click &ldquo;Generate Key&rdquo; above to create one for your third-party system.
              </div>
            ) : (
              <div className="space-y-2">
                {settingsApiKeys.map((k) => (
                  <div
                    key={k._id}
                    className="flex flex-wrap items-center justify-between gap-2 rounded-xl border border-slate-200 px-3.5 py-2.5 text-xs"
                  >
                    <div className="flex items-center gap-2.5 flex-wrap">
                      <span className="font-bold text-ink-900">{k.name}</span>
                      <code className="rounded bg-slate-100 px-2 py-0.5 font-mono text-[11px] text-slate-700">
                        {k.keyPrefix}
                      </code>
                      <span
                        className={`rounded-full px-2 py-0.5 text-[10px] font-bold ${k.isActive ? 'bg-emerald-100 text-emerald-800' : 'bg-slate-200 text-slate-600'
                          }`}
                      >
                        {k.isActive ? 'Active' : 'Disabled'}
                      </span>
                    </div>
                    <div className="flex items-center gap-3 text-[11px] text-ink-500">
                      <span>Calls: <b>{k.requestCount || 0}</b></span>
                      <button
                        type="button"
                        onClick={async () => {
                          if (!window.confirm(`Revoke API key "${k.name}"?`)) return;
                          await api.delete(`/integrations/api-keys/${k._id}`);
                          loadSettingsApiKeys();
                        }}
                        className="text-rose-600 hover:underline font-semibold"
                      >
                        Revoke
                      </button>
                    </div>
                  </div>
                ))}
              </div>
            )}
          </Card>
        </div>
      )}

      {/* ── Tab: Company Registration (Full System Access + TIN & API Provisioning) ── */}
      {currentTab === 'company_register' && (hasRole('admin') || user?.role === 'developer') && (
        <div className="space-y-6 w-full max-w-6xl">
          {/* Registration Form Card */}
          <Card className="p-6 border border-ink-100 shadow-sm rounded-2xl bg-white space-y-5">
            <div className="flex flex-col sm:flex-row sm:items-center justify-between pb-4 border-b border-ink-100 gap-3">
              <div className="flex items-center gap-3">
                <div className="flex h-10 w-10 items-center justify-center rounded-xl bg-blue-50 border border-blue-100 text-blue-600">
                  <FileBadge2 size={20} />
                </div>
                <h3 className="text-base font-bold text-ink-900">Company &amp; Customer Registration Form</h3>
              </div>
              <span className="inline-flex items-center gap-1.5 rounded-full bg-emerald-50 border border-emerald-200 px-3 py-1 text-[11px] font-bold text-emerald-700">
                <CheckCircle2 size={13} />
                <span>Grants Full System Access + Auto API Key</span>
              </span>
            </div>

            {compRegError && (
              <div className="flex items-center gap-2 rounded-xl border border-rose-200 bg-rose-50 px-4 py-3 text-xs font-semibold text-rose-800">
                <AlertCircle size={16} />
                <span>{compRegError}</span>
              </div>
            )}

            {compRegResult && (
              <div className="rounded-2xl border-2 border-emerald-400 bg-emerald-50/80 p-5 space-y-3">
                <div className="flex flex-wrap items-center justify-between gap-2">
                  <div className="flex items-center gap-2 text-emerald-900 font-black text-sm">
                    <CheckCircle2 size={18} className="text-emerald-600" />
                    <span>{compRegResult.message}</span>
                  </div>
                  <span className="rounded-full bg-emerald-600 text-white text-[10px] font-black px-2.5 py-0.5 uppercase tracking-wider">
                    Whole System Functionality Granted
                  </span>
                </div>

                <div className="grid grid-cols-1 sm:grid-cols-3 gap-3 text-xs">
                  <div className="rounded-xl bg-white border border-emerald-200 p-3">
                    <div className="text-[10px] font-bold uppercase text-slate-400">Customer TIN Identifier</div>
                    <div className="mt-1 font-mono text-sm font-black text-slate-900">
                      {compRegResult.company?.tinNumber}
                    </div>
                    <div className="text-[11px] text-slate-500 mt-0.5">{compRegResult.company?.name}</div>
                  </div>

                  <div className="rounded-xl bg-white border border-emerald-200 p-3">
                    <div className="text-[10px] font-bold uppercase text-slate-400">Customer Admin Login</div>
                    <div className="mt-1 font-semibold text-slate-900">{compRegResult.owner?.email}</div>
                    <div className="text-[11px] text-slate-500 mt-0.5">
                      Can also sign in using TIN: <span className="font-mono font-bold">{compRegResult.owner?.tinNumber}</span>
                    </div>
                  </div>

                  <div className="rounded-xl bg-white border border-emerald-200 p-3">
                    <div className="text-[10px] font-bold uppercase text-slate-400">All ERP Modules</div>
                    <div className="mt-1 font-bold text-emerald-700">Unlocked &amp; Active</div>
                    <div className="text-[11px] text-slate-500 mt-0.5">Inventory, Sales, GRV, Audit, Reports, API</div>
                  </div>
                </div>

                {compRegResult.apiKey?.plainTextKey && (
                  <div className="rounded-xl bg-white border border-emerald-300 p-3.5 space-y-2">
                    <div className="flex items-center justify-between">
                      <span className="text-xs font-black text-emerald-900">
                        Provisioned Customer API Key (Copy now — shown once)
                      </span>
                      <span className="text-[10px] font-mono text-slate-500">
                        Use with headers: X-API-Key &amp; X-TIN-Number: {compRegResult.company?.tinNumber}
                      </span>
                    </div>
                    <div className="flex items-center gap-2">
                      <code className="flex-1 rounded-lg bg-slate-950 text-emerald-300 px-3 py-2 text-xs font-mono break-all">
                        {compRegResult.apiKey.plainTextKey}
                      </code>
                      <button
                        type="button"
                        onClick={() => {
                          navigator.clipboard.writeText(compRegResult.apiKey.plainTextKey);
                          setApiTabCopyId('regApiKey');
                          setTimeout(() => setApiTabCopyId(''), 2500);
                        }}
                        className="inline-flex items-center gap-1 rounded-lg bg-emerald-600 hover:bg-emerald-700 text-white px-3.5 py-2 text-xs font-bold shrink-0"
                      >
                        {apiTabCopyId === 'regApiKey' ? <Check size={13} /> : <Copy size={13} />}
                        <span>{apiTabCopyId === 'regApiKey' ? 'Copied' : 'Copy Key'}</span>
                      </button>
                    </div>
                  </div>
                )}
              </div>
            )}

            <form onSubmit={handleCompanyRegisterSubmit} className="space-y-6">
              {/* Section 1: Company Details */}
              <div>
                <h4 className="text-xs font-black uppercase tracking-wider text-ink-500 mb-3 flex items-center gap-1.5">
                  <Building2 size={14} className="text-blue-600" />
                  1. Company &amp; Fiscal Identity Details
                </h4>
                <div className="grid grid-cols-1 sm:grid-cols-2 lg:grid-cols-3 gap-4">
                  <div>
                    <label className="block text-xs font-bold text-ink-700 mb-1">Company Legal Name *</label>
                    <input
                      type="text"
                      required
                      value={compRegForm.companyName}
                      onChange={(e) => setCompRegForm({ ...compRegForm, companyName: e.target.value })}
                      placeholder="e.g. Gedu Z-Great Trading PLC"
                      className="w-full rounded-xl border border-ink-200 px-3 py-2 text-xs outline-none focus:border-blue-500"
                    />
                  </div>

                  <div>
                    <label className="block text-xs font-bold text-ink-700 mb-1">Trade / Brand Name</label>
                    <input
                      type="text"
                      value={compRegForm.tradeName}
                      onChange={(e) => setCompRegForm({ ...compRegForm, tradeName: e.target.value })}
                      placeholder="Optional short trade name"
                      className="w-full rounded-xl border border-ink-200 px-3 py-2 text-xs outline-none focus:border-blue-500"
                    />
                  </div>

                  <div>
                    <label className="block text-xs font-bold text-ink-700 mb-1">
                      TIN Number (10 Digits Only) *
                    </label>
                    <div className="relative">
                      <input
                        type="text"
                        inputMode="numeric"
                        maxLength={10}
                        required
                        value={compRegForm.tinNumber}
                        onChange={(e) => setCompRegForm({ ...compRegForm, tinNumber: sanitizeTinInput(e.target.value) })}
                        placeholder="10 digits (e.g. 0001234567)"
                        className="w-full rounded-xl border-2 border-indigo-200 bg-indigo-50/30 px-3 py-2 pr-12 text-xs font-mono font-bold text-ink-900 outline-none focus:border-indigo-500"
                      />
                      <span className="absolute right-2.5 top-1/2 -translate-y-1/2 text-[10px] font-mono text-ink-400">
                        {(compRegForm.tinNumber || '').length}/10
                      </span>
                    </div>
                  </div>

                  <div>
                    <label className="block text-xs font-bold text-ink-700 mb-1">
                      VAT Registration Number (Separate from TIN)
                    </label>
                    <input
                      type="text"
                      value={compRegForm.vatNumber || ''}
                      onChange={(e) => setCompRegForm({ ...compRegForm, vatNumber: e.target.value })}
                      placeholder="e.g. 1023580012"
                      className="w-full rounded-xl border border-ink-200 px-3 py-2 text-xs font-mono outline-none focus:border-blue-500"
                    />
                  </div>

                  <div>
                    <label className="block text-xs font-bold text-ink-700 mb-1">Company Email</label>
                    <input
                      type="email"
                      value={compRegForm.systemEmail}
                      onChange={(e) => setCompRegForm({ ...compRegForm, systemEmail: e.target.value })}
                      placeholder="info@company.com"
                      className="w-full rounded-xl border border-ink-200 px-3 py-2 text-xs outline-none focus:border-blue-500"
                    />
                  </div>

                  <div>
                    <label className="block text-xs font-bold text-ink-700 mb-1">Company Phone (10 digits)</label>
                    <input
                      type="tel"
                      inputMode="numeric"
                      value={compRegForm.phone}
                      onChange={(e) => setCompRegForm({ ...compRegForm, phone: sanitizePhoneInput(e.target.value) })}
                      placeholder="0911000000 or +251911000000"
                      className="w-full rounded-xl border border-ink-200 px-3 py-2 text-xs font-mono outline-none focus:border-blue-500"
                    />
                  </div>

                  <div>
                    <label className="block text-xs font-bold text-ink-700 mb-1">Address</label>
                    <input
                      type="text"
                      value={compRegForm.address}
                      onChange={(e) => setCompRegForm({ ...compRegForm, address: e.target.value })}
                      placeholder="Street / Sub-city / Building"
                      className="w-full rounded-xl border border-ink-200 px-3 py-2 text-xs outline-none focus:border-blue-500"
                    />
                  </div>

                  <div>
                    <label className="block text-xs font-bold text-ink-700 mb-1">City</label>
                    <input
                      type="text"
                      value={compRegForm.city}
                      onChange={(e) => setCompRegForm({ ...compRegForm, city: e.target.value })}
                      className="w-full rounded-xl border border-ink-200 px-3 py-2 text-xs outline-none focus:border-blue-500"
                    />
                  </div>

                  <div>
                    <label className="block text-xs font-bold text-ink-700 mb-1">Country</label>
                    <input
                      type="text"
                      value={compRegForm.country}
                      onChange={(e) => setCompRegForm({ ...compRegForm, country: e.target.value })}
                      className="w-full rounded-xl border border-ink-200 px-3 py-2 text-xs outline-none focus:border-blue-500"
                    />
                  </div>

                  <div className="grid grid-cols-3 gap-2">
                    <div>
                      <label className="block text-xs font-bold text-ink-700 mb-1">Currency</label>
                      <input
                        type="text"
                        value={compRegForm.currency}
                        onChange={(e) => setCompRegForm({ ...compRegForm, currency: e.target.value, currencySymbol: e.target.value })}
                        className="w-full rounded-xl border border-ink-200 px-2.5 py-2 text-xs font-mono outline-none"
                      />
                    </div>
                    <div>
                      <label className="block text-xs font-bold text-ink-700 mb-1">VAT %</label>
                      <input
                        type="number"
                        min={0}
                        max={100}
                        value={compRegForm.taxRate}
                        onChange={(e) => setCompRegForm({ ...compRegForm, taxRate: Number(e.target.value) })}
                        className="w-full rounded-xl border border-ink-200 px-2.5 py-2 text-xs font-mono outline-none"
                      />
                    </div>
                    <div>
                      <label className="block text-xs font-bold text-ink-700 mb-1">Max Users</label>
                      <input
                        type="number"
                        min={1}
                        value={compRegForm.maxUsers}
                        onChange={(e) => setCompRegForm({ ...compRegForm, maxUsers: Number(e.target.value) || 100 })}
                        className="w-full rounded-xl border border-ink-200 px-2.5 py-2 text-xs font-mono outline-none"
                      />
                    </div>
                  </div>
                  <div className="mt-3 grid grid-cols-1 sm:grid-cols-2 gap-3">
                    <div>
                      <label className="block text-xs font-bold text-ink-700 mb-1">System Start Date *</label>
                      <input
                        type="date"
                        required
                        value={compRegForm.startDate || ''}
                        onChange={(e) => setCompRegForm({ ...compRegForm, startDate: e.target.value })}
                        className="w-full rounded-xl border border-ink-200 px-3 py-2 text-xs font-mono outline-none bg-white focus:border-blue-500"
                      />
                    </div>
                    <div>
                      <label className="block text-xs font-bold text-ink-700 mb-1">Licensing Plan</label>
                      <select
                        value={compRegForm.licenseType || 'free_trial'}
                        onChange={(e) => setCompRegForm({ ...compRegForm, licenseType: e.target.value })}
                        className="w-full rounded-xl border border-ink-200 px-3 py-2 text-xs font-semibold outline-none bg-white"
                      >
                        <option value="free_trial">Free Licensing — 5-Day Trial (Daily Notice 3 Days Before Expiry)</option>
                        <option value="paid">Paid Full License (Unlimited)</option>
                      </select>
                    </div>
                  </div>
                </div>
              </div>

              {/* Section 2: Customer / Owner Account Details */}
              <div className="pt-4 border-t border-ink-100">
                <h4 className="text-xs font-black uppercase tracking-wider text-ink-500 mb-3 flex items-center gap-1.5">
                  <User size={14} className="text-emerald-600" />
                  2. Customer Administrator Account (Receives Whole System Functionality)
                </h4>
                <div className="grid grid-cols-1 sm:grid-cols-2 lg:grid-cols-4 gap-4">
                  <div>
                    <label className="block text-xs font-bold text-ink-700 mb-1">Customer / Owner Name *</label>
                    <input
                      type="text"
                      required
                      value={compRegForm.ownerName}
                      onChange={(e) => setCompRegForm({ ...compRegForm, ownerName: e.target.value })}
                      placeholder="Full Name"
                      className="w-full rounded-xl border border-ink-200 px-3 py-2 text-xs outline-none focus:border-emerald-500"
                    />
                  </div>

                  <div>
                    <label className="block text-xs font-bold text-ink-700 mb-1">Owner Login Email *</label>
                    <input
                      type="email"
                      required
                      value={compRegForm.ownerEmail}
                      onChange={(e) => setCompRegForm({ ...compRegForm, ownerEmail: e.target.value })}
                      placeholder="owner@customer.com"
                      className="w-full rounded-xl border border-ink-200 px-3 py-2 text-xs outline-none focus:border-emerald-500"
                    />
                  </div>

                  <div>
                    <label className="block text-xs font-bold text-ink-700 mb-1">Owner Phone (10 digits)</label>
                    <input
                      type="tel"
                      inputMode="numeric"
                      value={compRegForm.ownerPhone}
                      onChange={(e) => setCompRegForm({ ...compRegForm, ownerPhone: sanitizePhoneInput(e.target.value) })}
                      placeholder="0911000000 or +2519..."
                      className="w-full rounded-xl border border-ink-200 px-3 py-2 text-xs font-mono outline-none focus:border-emerald-500"
                    />
                  </div>

                  <div>
                    <label className="block text-xs font-bold text-ink-700 mb-1">Account Password *</label>
                    <div className="relative">
                      <input
                        type={showCompRegPassword ? 'text' : 'password'}
                        required
                        minLength={6}
                        value={compRegForm.ownerPassword}
                        onChange={(e) => setCompRegForm({ ...compRegForm, ownerPassword: e.target.value })}
                        placeholder="Min 6 characters"
                        className="w-full rounded-xl border border-ink-200 px-3 py-2 pr-8 text-xs outline-none focus:border-emerald-500"
                      />
                      <button
                        type="button"
                        onClick={() => setShowCompRegPassword((v) => !v)}
                        className="absolute right-2.5 top-1/2 -translate-y-1/2 text-slate-400 hover:text-slate-700"
                      >
                        {showCompRegPassword ? <EyeOff size={13} /> : <Eye size={13} />}
                      </button>
                    </div>
                  </div>
                </div>
              </div>

              <div className="flex flex-wrap items-center justify-between gap-3 pt-4 border-t border-ink-100">
                <label className="inline-flex items-center gap-2 text-xs font-semibold text-ink-700 cursor-pointer">
                  <input
                    type="checkbox"
                    checked={Boolean(compRegForm.applyAsActiveProfile)}
                    onChange={(e) => setCompRegForm({ ...compRegForm, applyAsActiveProfile: e.target.checked })}
                    className="rounded border-slate-300 text-blue-600"
                  />
                  <span>Activate as current system company profile &amp; unlock all ERP modules immediately</span>
                </label>

                <Button type="submit" disabled={compRegSubmitting} className="bg-blue-600 hover:bg-blue-700 text-white text-xs">
                  {compRegSubmitting ? <Loader2 size={14} className="animate-spin" /> : <CheckCircle2 size={14} />}
                  <span>{compRegSubmitting ? 'Registering…' : 'Register Company, Grant Full Access & Issue API'}</span>
                </Button>
              </div>
            </form>
          </Card>

          {/* Directory: Registered Companies Identified by TIN No & API Key */}
          <Card className="p-6 border border-ink-100 shadow-sm rounded-2xl bg-white space-y-4">
            <div className="flex flex-col sm:flex-row sm:items-center justify-between gap-3 pb-3 border-b border-ink-100">
              <h3 className="text-sm font-bold text-ink-900">
                Registered Customer Companies (Identified by TIN No &amp; API Key)
              </h3>

              <div className="flex items-center gap-2">
                <div className="relative">
                  <Search size={13} className="absolute left-2.5 top-1/2 -translate-y-1/2 text-slate-400" />
                  <input
                    type="text"
                    value={tinSearchQuery}
                    onChange={(e) => setTinSearchQuery(e.target.value)}
                    placeholder="Filter by TIN No..."
                    className="rounded-xl border border-ink-200 pl-8 pr-3 py-1.5 text-xs font-mono outline-none focus:border-blue-500"
                  />
                </div>
                <Button
                  type="button"
                  variant="ghost"
                  onClick={() => loadRegisteredCompanies(tinSearchQuery)}
                  className="border border-ink-200 text-xs py-1.5 px-3"
                >
                  <RefreshCw size={13} className={companiesLoading ? 'animate-spin' : ''} />
                  <span>Lookup</span>
                </Button>
              </div>
            </div>

            {rotatedCompanyKeyInfo?.apiKey?.plainTextKey && (
              <div className="rounded-xl border border-indigo-300 bg-indigo-50 p-3.5 text-xs space-y-1.5">
                <div className="font-bold text-indigo-900">
                  API Key Issued for {rotatedCompanyKeyInfo.companyName} (TIN: {rotatedCompanyKeyInfo.tinNumber || 'N/A'}) — copy now:
                </div>
                <div className="flex items-center gap-2">
                  <code className="flex-1 rounded-lg bg-white border border-indigo-200 px-2.5 py-1.5 font-mono text-slate-900 break-all">
                    {rotatedCompanyKeyInfo.apiKey.plainTextKey}
                  </code>
                  <button
                    type="button"
                    onClick={() => {
                      navigator.clipboard.writeText(rotatedCompanyKeyInfo.apiKey.plainTextKey);
                      setApiTabCopyId('rotApiKey');
                      setTimeout(() => setApiTabCopyId(''), 2000);
                    }}
                    className="rounded-lg bg-indigo-600 hover:bg-indigo-700 text-white px-3 py-1.5 font-bold shrink-0"
                  >
                    {apiTabCopyId === 'rotApiKey' ? 'Copied!' : 'Copy'}
                  </button>
                </div>
              </div>
            )}

            {companiesLoading ? (
              <div className="py-8 text-center text-xs text-ink-400">Loading registered companies…</div>
            ) : registeredCompanies.length === 0 ? (
              <div className="py-8 text-center text-xs text-ink-400">
                No companies matched{tinSearchQuery ? ` TIN "${tinSearchQuery}"` : ''}. Register one above.
              </div>
            ) : (
              <div className="overflow-x-auto border border-slate-200 rounded-xl">
                <table className="w-full text-xs text-left">
                  <thead className="bg-slate-50 text-slate-700 font-bold border-b border-slate-200">
                    <tr>
                      <th className="py-2.5 px-3">TIN Number</th>
                      <th className="py-2.5 px-3">Company Name</th>
                      <th className="py-2.5 px-3">Customer Owner</th>
                      <th className="py-2.5 px-3">System Access</th>
                      <th className="py-2.5 px-3">Assigned API Key</th>
                      <th className="py-2.5 px-3 text-right">Actions</th>
                    </tr>
                  </thead>
                  <tbody className="divide-y divide-slate-100">
                    {registeredCompanies.map((c) => (
                      <tr key={c._id} className="hover:bg-slate-50/70">
                        <td className="py-2.5 px-3 font-mono font-bold text-indigo-700">
                          {c.tinNumber || '—'}
                        </td>
                        <td className="py-2.5 px-3">
                          <div className="font-bold text-ink-900">{c.name}</div>
                          <div className="text-[10px] text-ink-400">{c.city}, {c.country}</div>
                        </td>
                        <td className="py-2.5 px-3">
                          <div className="font-semibold text-ink-800">{c.ownerName}</div>
                          <div className="text-[10px] text-ink-400">{c.ownerEmail}</div>
                        </td>
                        <td className="py-2.5 px-3">
                          <div className="flex flex-wrap items-center gap-1.5">
                            <span
                              className={`inline-flex items-center gap-1 rounded-full px-2 py-0.5 text-[10px] font-bold ${c.accessGranted !== false && c.status !== 'suspended'
                                  ? 'bg-emerald-100 text-emerald-800'
                                  : 'bg-rose-100 text-rose-800'
                                }`}
                            >
                              {c.accessGranted !== false && c.status !== 'suspended'
                                ? 'Full Access Active'
                                : 'Suspended'}
                            </span>
                            {c.licenseStatus?.isFreeTrial && (
                              <span
                                className={`inline-flex items-center gap-1 rounded-full px-2 py-0.5 text-[10px] font-bold ${c.licenseStatus.isExpired
                                    ? 'bg-rose-100 text-rose-800'
                                    : c.licenseStatus.shouldShowPaymentNotice
                                      ? 'bg-amber-100 text-amber-800'
                                      : 'bg-indigo-100 text-indigo-800'
                                  }`}
                              >
                                {c.licenseStatus.isExpired
                                  ? 'Trial Expired'
                                  : `Free Trial · ${c.licenseStatus.daysLeft}d left`}
                              </span>
                            )}
                          </div>
                        </td>
                        <td className="py-2.5 px-3 font-mono text-[11px] text-slate-700">
                          {c.apiKeyPrefix || <span className="text-slate-400">Not issued</span>}
                        </td>
                        <td className="py-2.5 px-3 text-right">
                          <div className="inline-flex items-center justify-end gap-1.5 flex-wrap">
                            <button
                              type="button"
                              onClick={() => handleIssueCompanyApiKey(c._id)}
                              disabled={issuingKeyCompanyId === c._id}
                              className="inline-flex items-center gap-1 rounded-lg border border-indigo-200 bg-indigo-50 hover:bg-indigo-100 text-indigo-700 px-2.5 py-1 text-[11px] font-bold transition"
                              title={c.apiKeyPrefix ? 'Rotate API Key' : 'Issue API Key'}
                            >
                              {issuingKeyCompanyId === c._id ? (
                                <Loader2 size={11} className="animate-spin" />
                              ) : (
                                <KeyRound size={11} />
                              )}
                              <span>{c.apiKeyPrefix ? 'Rotate API Key' : 'Issue API Key'}</span>
                            </button>
                            <button
                              type="button"
                              onClick={() => handleOpenEditCompanyModal(c)}
                              className="inline-flex items-center gap-1 rounded-lg border border-slate-200 bg-white hover:bg-slate-100 text-slate-700 px-2.5 py-1 text-[11px] font-bold transition"
                              title="Edit Company"
                            >
                              <Pencil size={11} />
                              <span>Edit</span>
                            </button>
                            {!c.isDefault && (
                              <button
                                type="button"
                                onClick={() => handleDeleteCompanyFromSettings(c)}
                                disabled={deletingCompanyId === c._id}
                                className="inline-flex items-center gap-1 rounded-lg border border-rose-200 bg-rose-50 hover:bg-rose-100 text-rose-700 px-2.5 py-1 text-[11px] font-bold transition disabled:opacity-50"
                                title="Delete Company"
                              >
                                {deletingCompanyId === c._id ? (
                                  <Loader2 size={11} className="animate-spin" />
                                ) : (
                                  <Trash2 size={11} />
                                )}
                                <span>Delete</span>
                              </button>
                            )}
                          </div>
                        </td>
                      </tr>
                    ))}
                  </tbody>
                </table>
              </div>
            )}
          </Card>
        </div>
      )}

      {/* ── Tab: Developer Controls [OWNER] (Exact Match to Screenshots) ── */}
      {(currentTab === 'dev' || currentTab === 'modules' || currentTab === 'appearance' || currentTab === 'sidebar') && user?.role === 'developer' && (
        <div className="space-y-6 w-full max-w-6xl">
          {/* Main Developer / System Owner Controls Card */}
          <Card className="p-6 border border-ink-100 shadow-sm rounded-2xl bg-white space-y-6">
            {/* Header with Gold squircle lock icon and OWNER ONLY badge */}
            <div className="flex flex-col sm:flex-row sm:items-center justify-between pb-4 border-b border-ink-100 gap-4">
              <div className="flex items-center gap-3.5">
                <div className="flex h-11 w-11 items-center justify-center rounded-2xl bg-amber-500 text-white shadow-sm flex-shrink-0">
                  <Lock size={22} />
                </div>
                <div>
                  <div className="flex items-center gap-2 flex-wrap">
                    <h3 className="font-display text-lg font-black text-ink-900">
                      Developer / System Owner Controls
                    </h3>
                    <span className="rounded-full bg-amber-100 text-amber-900 text-[10px] font-black px-2.5 py-0.5 uppercase tracking-wide border border-amber-200">
                      OWNER ONLY
                    </span>
                  </div>
                </div>
              </div>

              {/* Developer badge */}
              <div className="inline-flex items-center gap-2 rounded-xl border border-amber-200 bg-amber-50/50 px-3 py-1.5 text-xs font-bold text-amber-900 shadow-xs">
                <Sparkles size={14} className="text-amber-600" />
                <span>Dev Master Licensing</span>
              </div>
            </div>

            {/* Warning / Security Notice Box */}
            <div className="rounded-2xl border border-amber-200 bg-amber-50/70 p-4 text-xs text-amber-900 flex items-start gap-3">
              <AlertTriangle size={18} className="text-amber-600 flex-shrink-0 mt-0.5" />
              <div className="leading-relaxed">
                <strong>⚠ Developer Security Area:</strong> Modules disabled here (Sales and Marketing MS, Cash Sales, Credit Sales, Finance &amp; Expenses, or Company Appearance Customizer) are locked and hidden across all Company accounts including Admin. Only users with the Developer (dev) role can re-enable or manage them.
              </div>
            </div>

            {/* ── Section 1: Module & Interface Licensing ── */}
            <div className="space-y-4">
              <div className="flex items-center gap-2 text-ink-900 font-bold text-sm">
                <SlidersHorizontal size={16} className="text-amber-600" />
                <span>Module &amp; Interface Licensing</span>
              </div>

              <div className="space-y-3">
                {/* 1. Sales and Marketing MS (with Cash Sales & Credit Sales word-for-word from sidebar) */}
                {(() => {
                  const isSalesLicensed = systemForm.modulesEnabled?.salesMarketing !== false;
                  const isCashLicensed = isSalesLicensed && systemForm.modulesEnabled?.cashSales !== false;
                  const isCreditLicensed = isSalesLicensed && systemForm.modulesEnabled?.creditSales !== false;
                  const salesLabel = liveSidebarLabelById['salesMarketing'] || 'Sales and Marketing MS';
                  const cashLabel = liveSidebarLabelById['sales_cash'] || 'Cash Sales';
                  const creditLabel = liveSidebarLabelById['sales_credit'] || 'Credit Sales';

                  return (
                    <div className="rounded-2xl border border-ink-100 bg-white hover:border-ink-200 transition overflow-hidden">
                      <div className="flex items-center justify-between p-4">
                        <div className="space-y-1 pr-4">
                          <div className="flex items-center gap-2.5 flex-wrap">
                            <h4 className="font-bold text-sm text-ink-900">
                              {salesLabel}
                            </h4>
                            {isSalesLicensed ? (
                              <span className="rounded-md bg-purple-50 text-purple-700 text-[10px] font-bold px-2 py-0.5 border border-purple-200">
                                LICENSED &amp; ACTIVE
                              </span>
                            ) : (
                              <span className="rounded-md bg-slate-100 text-slate-600 text-[10px] font-bold px-2 py-0.5 border border-slate-200">
                                LOCKED / HIDDEN (OFF)
                              </span>
                            )}
                          </div>
                        </div>

                        <button
                          type="button"
                          role="switch"
                          aria-checked={isSalesLicensed}
                          onClick={() => handleDevModuleToggle('salesMarketing', !isSalesLicensed)}
                          className={`relative inline-flex h-6 w-11 flex-shrink-0 cursor-pointer rounded-full border-2 border-transparent transition-colors duration-200 ease-in-out focus:outline-none ${isSalesLicensed ? 'bg-amber-500' : 'bg-slate-200'
                            }`}
                        >
                          <span
                            aria-hidden="true"
                            className={`pointer-events-none inline-block h-5 w-5 transform rounded-full bg-white shadow-md ring-0 transition duration-200 ease-in-out ${isSalesLicensed ? 'translate-x-5' : 'translate-x-0'
                              }`}
                          />
                        </button>
                      </div>

                      {/* Sub-menus under Sales and Marketing MS: Cash Sales & Credit Sales */}
                      <div className="border-t border-ink-100 bg-slate-50/60 divide-y divide-ink-100">
                        <div className="flex items-center justify-between py-3 pl-9 pr-4">
                          <div className="flex items-center gap-2.5 flex-wrap">
                            <span className="h-1.5 w-1.5 rounded-full bg-indigo-500" />
                            <span className="font-semibold text-xs text-ink-800">{cashLabel}</span>
                            {isCashLicensed ? (
                              <span className="rounded-md bg-purple-50 text-purple-700 text-[9.5px] font-bold px-2 py-0.5 border border-purple-200">
                                LICENSED &amp; ACTIVE
                              </span>
                            ) : (
                              <span className="rounded-md bg-slate-100 text-slate-600 text-[9.5px] font-bold px-2 py-0.5 border border-slate-200">
                                LOCKED / HIDDEN (OFF)
                              </span>
                            )}
                          </div>
                          <button
                            type="button"
                            role="switch"
                            aria-checked={isCashLicensed}
                            onClick={() => handleDevModuleToggle('cashSales', !isCashLicensed)}
                            className={`relative inline-flex h-5 w-10 flex-shrink-0 cursor-pointer rounded-full border-2 border-transparent transition-colors duration-200 ease-in-out focus:outline-none ${isCashLicensed ? 'bg-amber-500' : 'bg-slate-200'
                              }`}
                          >
                            <span
                              aria-hidden="true"
                              className={`pointer-events-none inline-block h-4 w-4 transform rounded-full bg-white shadow-md ring-0 transition duration-200 ease-in-out ${isCashLicensed ? 'translate-x-5' : 'translate-x-0'
                                }`}
                            />
                          </button>
                        </div>

                        <div className="flex items-center justify-between py-3 pl-9 pr-4">
                          <div className="flex items-center gap-2.5 flex-wrap">
                            <span className="h-1.5 w-1.5 rounded-full bg-indigo-500" />
                            <span className="font-semibold text-xs text-ink-800">{creditLabel}</span>
                            {isCreditLicensed ? (
                              <span className="rounded-md bg-purple-50 text-purple-700 text-[9.5px] font-bold px-2 py-0.5 border border-purple-200">
                                LICENSED &amp; ACTIVE
                              </span>
                            ) : (
                              <span className="rounded-md bg-slate-100 text-slate-600 text-[9.5px] font-bold px-2 py-0.5 border border-slate-200">
                                LOCKED / HIDDEN (OFF)
                              </span>
                            )}
                          </div>
                          <button
                            type="button"
                            role="switch"
                            aria-checked={isCreditLicensed}
                            onClick={() => handleDevModuleToggle('creditSales', !isCreditLicensed)}
                            className={`relative inline-flex h-5 w-10 flex-shrink-0 cursor-pointer rounded-full border-2 border-transparent transition-colors duration-200 ease-in-out focus:outline-none ${isCreditLicensed ? 'bg-amber-500' : 'bg-slate-200'
                              }`}
                          >
                            <span
                              aria-hidden="true"
                              className={`pointer-events-none inline-block h-4 w-4 transform rounded-full bg-white shadow-md ring-0 transition duration-200 ease-in-out ${isCreditLicensed ? 'translate-x-5' : 'translate-x-0'
                                }`}
                            />
                          </button>
                        </div>
                      </div>
                    </div>
                  );
                })()}

                {/* 2. Digital Menu Suite (Customer QR & Self-Ordering) */}
                {(() => {
                  const isLicensed = systemForm.digitalMenuEnabled !== false && systemForm.modulesEnabled?.digitalMenu !== false;
                  return (
                    <div className="flex items-center justify-between p-4 rounded-2xl border border-ink-100 bg-white hover:border-ink-200 transition">
                      <div className="space-y-1 pr-4">
                        <div className="flex items-center gap-2.5 flex-wrap">
                          <h4 className="font-bold text-sm text-ink-900">
                            Digital Menu Suite (Customer QR &amp; Self-Ordering)
                          </h4>
                          {isLicensed ? (
                            <span className="rounded-md bg-purple-50 text-purple-700 text-[10px] font-bold px-2 py-0.5 border border-purple-200">
                              LICENSED &amp; ACTIVE
                            </span>
                          ) : (
                            <span className="rounded-md bg-slate-100 text-slate-600 text-[10px] font-bold px-2 py-0.5 border border-slate-200">
                              LOCKED / HIDDEN (OFF)
                            </span>
                          )}
                        </div>
                      </div>

                      <button
                        type="button"
                        role="switch"
                        aria-checked={isLicensed}
                        onClick={() => handleDevModuleToggle('digitalMenu', !isLicensed)}
                        className={`relative inline-flex h-6 w-11 flex-shrink-0 cursor-pointer rounded-full border-2 border-transparent transition-colors duration-200 ease-in-out focus:outline-none ${isLicensed ? 'bg-amber-500' : 'bg-slate-200'
                          }`}
                      >
                        <span
                          aria-hidden="true"
                          className={`pointer-events-none inline-block h-5 w-5 transform rounded-full bg-white shadow-md ring-0 transition duration-200 ease-in-out ${isLicensed ? 'translate-x-5' : 'translate-x-0'
                            }`}
                        />
                      </button>
                    </div>
                  );
                })()}

                {/* 3. Finance & Expenses Suite */}
                {(() => {
                  const isLicensed = systemForm.modulesEnabled?.accounting !== false;
                  return (
                    <div className="flex items-center justify-between p-4 rounded-2xl border border-ink-100 bg-white hover:border-ink-200 transition">
                      <div className="space-y-1 pr-4">
                        <div className="flex items-center gap-2.5 flex-wrap">
                          <h4 className="font-bold text-sm text-ink-900">
                            Finance &amp; Expenses Suite
                          </h4>
                          {isLicensed ? (
                            <span className="rounded-md bg-purple-50 text-purple-700 text-[10px] font-bold px-2 py-0.5 border border-purple-200">
                              LICENSED &amp; ACTIVE
                            </span>
                          ) : (
                            <span className="rounded-md bg-slate-100 text-slate-600 text-[10px] font-bold px-2 py-0.5 border border-slate-200">
                              LOCKED / HIDDEN (OFF)
                            </span>
                          )}
                        </div>
                      </div>

                      <button
                        type="button"
                        role="switch"
                        aria-checked={isLicensed}
                        onClick={() => handleDevModuleToggle('accounting', !isLicensed)}
                        className={`relative inline-flex h-6 w-11 flex-shrink-0 cursor-pointer rounded-full border-2 border-transparent transition-colors duration-200 ease-in-out focus:outline-none ${isLicensed ? 'bg-amber-500' : 'bg-slate-200'
                          }`}
                      >
                        <span
                          aria-hidden="true"
                          className={`pointer-events-none inline-block h-5 w-5 transform rounded-full bg-white shadow-md ring-0 transition duration-200 ease-in-out ${isLicensed ? 'translate-x-5' : 'translate-x-0'
                            }`}
                        />
                      </button>
                    </div>
                  );
                })()}

                {/* 4. Inventory & Items Suite (Raw Materials & Products) */}
                {(() => {
                  const isLicensed = systemForm.modulesEnabled?.items !== false;
                  return (
                    <div className="flex items-center justify-between p-4 rounded-2xl border border-ink-100 bg-white hover:border-ink-200 transition">
                      <div className="space-y-1 pr-4">
                        <div className="flex items-center gap-2.5 flex-wrap">
                          <h4 className="font-bold text-sm text-ink-900">
                            Inventory &amp; Items Suite (Raw Materials &amp; Products)
                          </h4>
                          {isLicensed ? (
                            <span className="rounded-md bg-purple-50 text-purple-700 text-[10px] font-bold px-2 py-0.5 border border-purple-200">
                              LICENSED &amp; ACTIVE
                            </span>
                          ) : (
                            <span className="rounded-md bg-slate-100 text-slate-600 text-[10px] font-bold px-2 py-0.5 border border-slate-200">
                              LOCKED / HIDDEN (OFF)
                            </span>
                          )}
                        </div>
                      </div>

                      <button
                        type="button"
                        role="switch"
                        aria-checked={isLicensed}
                        onClick={() => handleDevModuleToggle('items', !isLicensed)}
                        className={`relative inline-flex h-6 w-11 flex-shrink-0 cursor-pointer rounded-full border-2 border-transparent transition-colors duration-200 ease-in-out focus:outline-none ${isLicensed ? 'bg-amber-500' : 'bg-slate-200'
                          }`}
                      >
                        <span
                          aria-hidden="true"
                          className={`pointer-events-none inline-block h-5 w-5 transform rounded-full bg-white shadow-md ring-0 transition duration-200 ease-in-out ${isLicensed ? 'translate-x-5' : 'translate-x-0'
                            }`}
                        />
                      </button>
                    </div>
                  );
                })()}

                {/* 5. Allow Company Admin Theme & Icon Customization */}
                {(() => {
                  const isAllowed = systemForm.allowAdminThemeCustomization !== false;
                  return (
                    <div className="flex items-center justify-between p-4 rounded-2xl border border-ink-100 bg-white hover:border-ink-200 transition">
                      <div className="space-y-1 pr-4">
                        <div className="flex items-center gap-2.5 flex-wrap">
                          <h4 className="font-bold text-sm text-ink-900">
                            Allow Company Admin Theme &amp; Icon Customization
                          </h4>
                          {isAllowed ? (
                            <span className="rounded-md bg-emerald-50 text-emerald-700 text-[10px] font-bold px-2 py-0.5 border border-emerald-200">
                              ALLOWED (VISIBLE TO ADMIN)
                            </span>
                          ) : (
                            <span className="rounded-md bg-slate-100 text-slate-600 text-[10px] font-bold px-2 py-0.5 border border-slate-200">
                              RESTRICTED / HIDDEN (OFF)
                            </span>
                          )}
                        </div>
                      </div>

                      <button
                        type="button"
                        role="switch"
                        aria-checked={isAllowed}
                        onClick={() => handleDevAdminThemeToggle(!isAllowed)}
                        className={`relative inline-flex h-6 w-11 flex-shrink-0 cursor-pointer rounded-full border-2 border-transparent transition-colors duration-200 ease-in-out focus:outline-none ${isAllowed ? 'bg-amber-500' : 'bg-slate-200'
                          }`}
                      >
                        <span
                          aria-hidden="true"
                          className={`pointer-events-none inline-block h-5 w-5 transform rounded-full bg-white shadow-md ring-0 transition duration-200 ease-in-out ${isAllowed ? 'translate-x-5' : 'translate-x-0'
                            }`}
                        />
                      </button>
                    </div>
                  );
                })()}

                {/* 6. Modern Material UI Icons Mode */}
                {(() => {
                  const isMaterial = themeConfig?.iconLibrary === 'material' || Boolean(themeConfig?.colorfulIcons);
                  return (
                    <div className="flex items-center justify-between p-4 rounded-2xl border border-ink-100 bg-white hover:border-ink-200 transition">
                      <div className="space-y-1 pr-4">
                        <div className="flex items-center gap-2.5 flex-wrap">
                          <h4 className="font-bold text-sm text-ink-900">
                            Modern Material UI Icons Mode
                          </h4>
                          {isMaterial ? (
                            <span className="rounded-md bg-blue-50 text-blue-700 text-[10px] font-bold px-2 py-0.5 border border-blue-200">
                              MODERN MATERIAL (ON)
                            </span>
                          ) : (
                            <span className="rounded-md bg-slate-100 text-slate-600 text-[10px] font-bold px-2 py-0.5 border border-slate-200">
                              CLASSIC CLEAN (OFF)
                            </span>
                          )}
                        </div>
                      </div>

                      <button
                        type="button"
                        role="switch"
                        aria-checked={isMaterial}
                        onClick={() => handleDevIconModeToggle(!isMaterial)}
                        className={`relative inline-flex h-6 w-11 flex-shrink-0 cursor-pointer rounded-full border-2 border-transparent transition-colors duration-200 ease-in-out focus:outline-none ${isMaterial ? 'bg-amber-500' : 'bg-slate-200'
                          }`}
                      >
                        <span
                          aria-hidden="true"
                          className={`pointer-events-none inline-block h-5 w-5 transform rounded-full bg-white shadow-md ring-0 transition duration-200 ease-in-out ${isMaterial ? 'translate-x-5' : 'translate-x-0'
                            }`}
                        />
                      </button>
                    </div>
                  );
                })()}
              </div>
            </div>

            {/* ── Section 2: Sidebar Appearance & Brand Color Theme (Exact Match to Screenshot 2) ── */}
            <div className="space-y-3 pt-4 border-t border-ink-100">
              <div className="flex items-center gap-2 text-ink-900 font-bold text-sm">
                <Palette size={16} className="text-amber-600" />
                <span>Sidebar Appearance &amp; Brand Color Theme</span>
              </div>

              {/* 3 Theme Cards matching Screenshot 2 */}
              <div className="grid grid-cols-1 sm:grid-cols-3 gap-4 pt-2">
                {[
                  {
                    id: 'navy',
                    name: 'Royal Midnight Navy',
                    description: 'Signature deep navy & sapphire blue glow',
                    swatchBg: '#0b1528',
                    glowBg: '#2563eb',
                  },
                  {
                    id: 'black',
                    name: 'Charcoal & Onyx Slate',
                    description: 'Ultra modern dark carbon & indigo accents',
                    swatchBg: '#09090b',
                    glowBg: '#6366f1',
                  },
                  {
                    id: 'warm',
                    name: 'Espresso Caramel Dark',
                    description: 'Artisan bakery dark coffee & amber highlights',
                    swatchBg: '#1c1917',
                    glowBg: '#d97706',
                  },
                ].map((th) => {
                  const isSelected = activeTheme?.id === th.id || themeConfig?.theme === th.id;
                  return (
                    <div
                      key={th.id}
                      onClick={() => handleDevThemeSelect(th.id)}
                      className={`p-3.5 rounded-2xl border cursor-pointer transition relative flex flex-col justify-between ${isSelected
                        ? 'border-amber-400 bg-amber-50/20 ring-2 ring-amber-400/20 shadow-xs'
                        : 'border-ink-200 bg-white hover:border-ink-300'
                        }`}
                    >
                      <div>
                        <div className="flex items-center justify-between mb-3">
                          {/* Color preview swatch with center circle */}
                          <div
                            className="h-10 w-20 rounded-xl relative flex items-center justify-center border border-white/10 shadow-xs"
                            style={{ backgroundColor: th.swatchBg }}
                          >
                            <div
                              className="h-4 w-4 rounded-full shadow-xs"
                              style={{ backgroundColor: th.glowBg }}
                            />
                          </div>

                          <div className="flex items-center gap-2">
                            <span className="rounded bg-slate-100 text-slate-600 text-[10px] font-bold px-1.5 py-0.5">
                              DARK
                            </span>
                            <div
                              className={`h-5 w-5 rounded-full flex items-center justify-center transition ${isSelected ? 'bg-amber-500 text-white shadow-xs' : 'border border-ink-300'
                                }`}
                            >
                              {isSelected && <Check size={12} strokeWidth={3} />}
                            </div>
                          </div>
                        </div>

                        <h5 className="font-bold text-xs text-ink-900">{th.name}</h5>
                      </div>
                    </div>
                  );
                })}
              </div>
            </div>

            {/* ── Section 3: Administrator Authority Delegation ── */}
            <div className="space-y-3 pt-4 border-t border-ink-100">
              <div className="flex items-center gap-2 text-ink-900 font-bold text-sm">
                <Shield size={16} className="text-amber-600" />
                <span>Administrator Authority Delegation</span>
              </div>

              <div className="space-y-3 pt-1">
                <div className="flex items-center justify-between p-4 rounded-2xl border border-ink-100 bg-slate-50/50">
                  <h5 className="font-bold text-xs text-ink-900 pr-4">Grant Admin Role Permission Management Authority</h5>
                  <input
                    type="checkbox"
                    checked={Boolean(systemForm.allowAdminManagePermissions)}
                    onChange={(e) => setSystemForm({ ...systemForm, allowAdminManagePermissions: e.target.checked })}
                    className="h-5 w-5 rounded border-ink-300 text-blue-600 focus:ring-blue-500 cursor-pointer"
                  />
                </div>

                <div className="flex items-center justify-between p-4 rounded-2xl border border-ink-100 bg-slate-50/50">
                  <h5 className="font-bold text-xs text-ink-900 pr-4">Grant Admin Transaction Void &amp; Delete Authority</h5>
                  <input
                    type="checkbox"
                    checked={Boolean(systemForm.allowAdminVoidDelete)}
                    onChange={(e) => setSystemForm({ ...systemForm, allowAdminVoidDelete: e.target.checked })}
                    className="h-5 w-5 rounded border-ink-300 text-blue-600 focus:ring-blue-500 cursor-pointer"
                  />
                </div>
              </div>
            </div>

            {/* Bottom Footer Actions */}
            <div className="flex flex-col sm:flex-row sm:items-center justify-between gap-4 pt-4 border-t border-ink-100">
              <div className="flex items-center gap-2 text-xs text-ink-500 font-semibold">
                <Sparkles size={14} className="text-amber-600" />
                <span>Changes apply live across all devices and persist permanently in the database.</span>
              </div>

              <button
                type="button"
                onClick={handleSystemSubmit}
                disabled={systemSaving}
                className="inline-flex items-center justify-center gap-2 rounded-xl bg-slate-900 px-5 py-2.5 text-xs font-bold text-white shadow-md hover:bg-slate-800 transition active:scale-[0.98] disabled:opacity-50 self-end sm:self-auto"
              >
                <Save size={15} />
                {systemSaving ? 'Saving…' : 'Save Developer Configurations'}
              </button>
            </div>
          </Card>

          {/* Optional Collapsible Advanced Enterprise Tools */}
          <div className="rounded-2xl border border-ink-200 bg-white shadow-xs overflow-hidden">
            <button
              type="button"
              onClick={() => setShowGranularCRUD(!showGranularCRUD)}
              className="w-full flex items-center justify-between p-4 bg-slate-50 hover:bg-slate-100/80 transition text-left"
            >
              <div className="flex items-center gap-3">
                <div className="flex h-8 w-8 items-center justify-center rounded-lg bg-indigo-50 text-indigo-600 border border-indigo-100">
                  <SlidersHorizontal size={16} />
                </div>
                <h4 className="text-sm font-bold text-ink-900">
                  Full Enterprise Module Catalog &amp; Advanced Theme Studio
                </h4>
              </div>
              <div className="flex items-center gap-1.5 text-xs font-semibold text-indigo-600">
                <span>{showGranularCRUD ? 'Collapse' : 'Expand Advanced Studio'}</span>
                {showGranularCRUD ? <ChevronUp size={16} /> : <ChevronDown size={16} />}
              </div>
            </button>

            {showGranularCRUD && (
              <div className="p-4 border-t border-ink-100 bg-white space-y-6">
                <div>
                  <h4 className="text-sm font-bold text-ink-900 mb-2">Advanced Theme Studio</h4>
                  <SidebarThemeSettings
                    targetCompanyId={
                      user?.role === 'developer' && selectedSettingsCompanyId
                        ? selectedSettingsCompanyId
                        : user?.company || systemForm.companyId || null
                    }
                  />
                </div>
                <div className="border-t border-ink-100 pt-6">
                  <h4 className="text-sm font-bold text-ink-900 mb-2">12-Module Enterprise Catalog</h4>
                  <ModuleManagement
                    targetCompanyId={
                      user?.role === 'developer' && selectedSettingsCompanyId
                        ? selectedSettingsCompanyId
                        : user?.company || systemForm.companyId || null
                    }
                  />
                </div>
              </div>
            )}
          </div>
        </div>
      )}

      {/* ── Test Slip Modal ── */}
      {testSlipModal && (
        <div className="fixed inset-0 z-50 flex items-center justify-center bg-black/60 p-4 backdrop-blur-xs">
          <div className="w-full max-w-sm rounded-2xl bg-white shadow-2xl border border-ink-200 overflow-hidden">
            <div className="flex items-center justify-between bg-slate-900 px-4 py-3 text-white">
              <div className="flex items-center gap-2">
                <Receipt size={16} />
                <span className="font-bold text-xs">Simulated POS Slip • {testSlipModal.name}</span>
              </div>
              <button
                type="button"
                onClick={() => setTestSlipModal(null)}
                className="text-slate-400 hover:text-white text-sm font-bold"
              >
                ✕
              </button>
            </div>

            <div className="p-5 font-mono text-[12px] bg-amber-50/30 text-ink-900 space-y-2 border-b border-ink-100">
              <div className="text-center font-bold pb-2 border-b border-dashed border-ink-300">
                <p className="text-sm">SHARP PLUS TRADING PLC</p>
                <p className="text-[10px] text-ink-500 font-sans">Stock Control &amp; Trade Inventory</p>
                <p className="text-[10px] text-ink-400 font-sans">Addis Ababa, Ethiopia</p>
              </div>

              <div className="text-[11px] space-y-0.5 text-ink-600">
                <div className="flex justify-between">
                  <span>RECEIPT NO:</span>
                  <span className="font-bold text-ink-900">TEST-RCP-0841</span>
                </div>
                <div className="flex justify-between">
                  <span>DATE:</span>
                  <span>{new Date().toLocaleDateString()}</span>
                </div>
                <div className="flex justify-between">
                  <span>CASHIER:</span>
                  <span>{user?.name || 'Dev Operator'}</span>
                </div>
              </div>

              <div className="py-2 border-t border-b border-dashed border-ink-300 text-[11px] space-y-1">
                <div className="flex justify-between font-bold">
                  <span>1x Industrial Valve</span>
                  <span>450.00 ETB</span>
                </div>
                <div className="flex justify-between font-bold">
                  <span>2x Fitting Connector</span>
                  <span>240.00 ETB</span>
                </div>
              </div>

              <div className="text-[11px] space-y-0.5 pt-1">
                <div className="flex justify-between">
                  <span>Subtotal:</span>
                  <span>690.00 ETB</span>
                </div>
                <div className="flex justify-between">
                  <span>VAT ({systemForm.taxRate}%):</span>
                  <span>{((690 * Number(systemForm.taxRate || 15)) / 100).toFixed(2)} ETB</span>
                </div>
                <div className="flex justify-between font-black text-[13px] pt-1 text-blue-700">
                  <span>TOTAL:</span>
                  <span>{(690 + (690 * Number(systemForm.taxRate || 15)) / 100).toFixed(2)} ETB</span>
                </div>
              </div>

              <div className="text-center pt-3 text-[10px] text-ink-400 border-t border-dashed border-ink-300">
                <p>Hardware Communication: SUCCESS</p>
                <p>ESC/POS 80mm Thermal Emulation OK</p>
              </div>
            </div>

            <div className="p-3 bg-slate-50 flex justify-end gap-2">
              <Button
                type="button"
                variant="ghost"
                onClick={() => setTestSlipModal(null)}
                className="text-xs"
              >
                Close
              </Button>
              <Button
                type="button"
                onClick={() => {
                  window.print();
                }}
                className="bg-blue-600 hover:bg-blue-700 text-white text-xs"
              >
                <Printer size={13} /> Print Slip
              </Button>
            </div>
          </div>
        </div>
      )}

      {/* ── Add Printer Modal ── */}
      {addPrinterModal && (
        <div className="fixed inset-0 z-50 flex items-center justify-center bg-black/60 p-4 backdrop-blur-xs">
          <div className="w-full max-w-md rounded-2xl bg-white shadow-2xl border border-ink-200 overflow-hidden">
            <div className="flex items-center justify-between border-b border-ink-100 px-5 py-4">
              <h3 className="font-bold text-ink-900 text-base">Add New Printer</h3>
              <button
                type="button"
                onClick={() => setAddPrinterModal(false)}
                className="text-ink-400 hover:text-ink-700 text-lg font-bold"
              >
                ✕
              </button>
            </div>

            <form onSubmit={handleAddPrinter} className="p-5 space-y-4">
              <div>
                <label className="block text-xs font-bold text-ink-700 mb-1">Printer Name *</label>
                <input
                  required
                  value={newPrinterForm.name}
                  onChange={(e) => setNewPrinterForm({ ...newPrinterForm, name: e.target.value })}
                  placeholder="e.g. Sales Counter Thermal 80mm"
                  className="w-full rounded-xl border border-ink-200 px-3 py-2 text-sm outline-none focus:border-blue-500"
                />
              </div>

              <div>
                <label className="block text-xs font-bold text-ink-700 mb-1">Printer Type *</label>
                <SearchableSelect
                  value={newPrinterForm.type}
                  onChange={(e) => {
                    const type = e.target.value;
                    const paperWidth = type === 'thermal_80mm' ? 80 : type === 'thermal_58mm' ? 58 : 210;
                    setNewPrinterForm({ ...newPrinterForm, type, paperWidth });
                  }}
                  className="w-full rounded-xl border border-ink-200 px-3 py-2 text-sm outline-none focus:border-blue-500 bg-white"
                >
                  <option value="thermal_80mm">Thermal POS (80mm ESC/POS)</option>
                  <option value="thermal_58mm">Thermal POS (58mm ESC/POS)</option>
                  <option value="standard_a4">Standard A4 Laser / Inkjet</option>
                </SearchableSelect>
              </div>

              <div>
                <label className="block text-xs font-bold text-ink-700 mb-1">IP Address / Network Host</label>
                <input
                  value={newPrinterForm.ip}
                  onChange={(e) => setNewPrinterForm({ ...newPrinterForm, ip: e.target.value })}
                  placeholder="e.g. 192.168.1.200"
                  className="w-full rounded-xl border border-ink-200 px-3 py-2 text-sm outline-none focus:border-blue-500 font-mono text-xs"
                />
              </div>

              <label className="flex items-center gap-2 cursor-pointer pt-1">
                <input
                  type="checkbox"
                  checked={newPrinterForm.autoPrint}
                  onChange={(e) => setNewPrinterForm({ ...newPrinterForm, autoPrint: e.target.checked })}
                  className="h-4 w-4 rounded border-ink-300 text-blue-600 focus:ring-blue-500"
                />
                <span className="text-xs font-semibold text-ink-700">Auto-cut and print slip on completed sale</span>
              </label>

              <div className="flex justify-end gap-2 pt-3">
                <Button
                  type="button"
                  variant="ghost"
                  onClick={() => setAddPrinterModal(false)}
                  className="text-xs"
                >
                  Cancel
                </Button>
                <Button
                  type="submit"
                  className="bg-blue-600 hover:bg-blue-700 text-white text-xs font-bold"
                >
                  Add Printer
                </Button>
              </div>
            </form>
          </div>
        </div>
      )}

      {/* Edit Registered Company Modal */}
      {editingCompModal && (
        <div className="fixed inset-0 bg-black/50 backdrop-blur-sm z-50 flex items-center justify-center p-4">
          <div className="bg-white rounded-2xl shadow-2xl border border-slate-200 max-w-2xl w-full p-5 max-h-[90vh] overflow-y-auto space-y-4">
            <div className="flex items-center justify-between border-b border-slate-100 pb-3">
              <div>
                <h3 className="text-sm font-bold text-slate-900 flex items-center gap-2">
                  <Building2 size={16} className="text-indigo-600" />
                  Edit Company — {editingCompModal.name}
                </h3>
                <p className="text-[11px] text-slate-500 mt-0.5">
                  Update profile, TIN, contact details{user?.role === 'developer' ? ', and licensing plan' : ''}.
                </p>
              </div>
              <button
                type="button"
                onClick={() => setEditingCompModal(null)}
                className="p-1.5 rounded-lg text-slate-400 hover:text-slate-700 hover:bg-slate-100 text-sm font-bold"
                aria-label="Close modal"
              >
                ✕
              </button>
            </div>

            {editingCompError && (
              <div className="p-2.5 rounded-xl bg-rose-50 border border-rose-200 text-rose-700 text-xs flex items-center gap-2">
                <AlertCircle size={14} className="shrink-0" />
                <span>{editingCompError}</span>
              </div>
            )}

            <form onSubmit={handleSaveCompanyEdit} className="space-y-3 text-xs">
              <div className="grid grid-cols-1 md:grid-cols-2 gap-3">
                <div>
                  <label className="block text-[11px] font-bold text-slate-600 mb-1">Company Legal Name *</label>
                  <input
                    type="text"
                    required
                    value={editingCompForm.name || ''}
                    onChange={(e) => setEditingCompForm((p) => ({ ...p, name: e.target.value }))}
                    className="w-full px-3 py-2 border border-slate-300 rounded-lg text-xs"
                  />
                </div>
                <div>
                  <label className="block text-[11px] font-bold text-slate-600 mb-1">Trade Name</label>
                  <input
                    type="text"
                    value={editingCompForm.tradeName || ''}
                    onChange={(e) => setEditingCompForm((p) => ({ ...p, tradeName: e.target.value }))}
                    className="w-full px-3 py-2 border border-slate-300 rounded-lg text-xs"
                  />
                </div>
                <div>
                  <label className="block text-[11px] font-bold text-slate-600 mb-1">TIN Number</label>
                  <input
                    type="text"
                    maxLength={10}
                    inputMode="numeric"
                    value={editingCompForm.tinNumber || ''}
                    onChange={(e) =>
                      setEditingCompForm((p) => ({ ...p, tinNumber: sanitizeTinInput(e.target.value) }))
                    }
                    className="w-full px-3 py-2 border border-slate-300 rounded-lg text-xs font-mono"
                  />
                </div>
                <div>
                  <label className="block text-[11px] font-bold text-slate-600 mb-1">VAT Number</label>
                  <input
                    type="text"
                    value={editingCompForm.vatNumber || ''}
                    onChange={(e) => setEditingCompForm((p) => ({ ...p, vatNumber: e.target.value }))}
                    className="w-full px-3 py-2 border border-slate-300 rounded-lg text-xs font-mono"
                  />
                </div>
                <div>
                  <label className="block text-[11px] font-bold text-slate-600 mb-1">Company Email</label>
                  <input
                    type="email"
                    value={editingCompForm.systemEmail || ''}
                    onChange={(e) => setEditingCompForm((p) => ({ ...p, systemEmail: e.target.value }))}
                    className="w-full px-3 py-2 border border-slate-300 rounded-lg text-xs"
                  />
                </div>
                <div>
                  <label className="block text-[11px] font-bold text-slate-600 mb-1">Company Phone (10 digits)</label>
                  <input
                    type="tel"
                    maxLength={10}
                    inputMode="numeric"
                    value={editingCompForm.phone || ''}
                    onChange={(e) =>
                      setEditingCompForm((p) => ({ ...p, phone: sanitizePhoneInput(e.target.value) }))
                    }
                    className="w-full px-3 py-2 border border-slate-300 rounded-lg text-xs"
                  />
                </div>
                <div>
                  <label className="block text-[11px] font-bold text-slate-600 mb-1">City</label>
                  <input
                    type="text"
                    value={editingCompForm.city || ''}
                    onChange={(e) => setEditingCompForm((p) => ({ ...p, city: e.target.value }))}
                    className="w-full px-3 py-2 border border-slate-300 rounded-lg text-xs"
                  />
                </div>
                <div>
                  <label className="block text-[11px] font-bold text-slate-600 mb-1">Country</label>
                  <input
                    type="text"
                    value={editingCompForm.country || ''}
                    onChange={(e) => setEditingCompForm((p) => ({ ...p, country: e.target.value }))}
                    className="w-full px-3 py-2 border border-slate-300 rounded-lg text-xs"
                  />
                </div>
                <div className="md:col-span-2">
                  <label className="block text-[11px] font-bold text-slate-600 mb-1">Address</label>
                  <input
                    type="text"
                    value={editingCompForm.address || ''}
                    onChange={(e) => setEditingCompForm((p) => ({ ...p, address: e.target.value }))}
                    className="w-full px-3 py-2 border border-slate-300 rounded-lg text-xs"
                  />
                </div>
                <div>
                  <label className="block text-[11px] font-bold text-slate-600 mb-1">Currency Code</label>
                  <input
                    type="text"
                    value={editingCompForm.currency || ''}
                    onChange={(e) => setEditingCompForm((p) => ({ ...p, currency: e.target.value }))}
                    className="w-full px-3 py-2 border border-slate-300 rounded-lg text-xs"
                  />
                </div>
                <div>
                  <label className="block text-[11px] font-bold text-slate-600 mb-1">Tax Rate (%) & Max Users</label>
                  <div className="grid grid-cols-2 gap-2">
                    <input
                      type="number"
                      step="0.01"
                      value={editingCompForm.taxRate ?? 15}
                      onChange={(e) => setEditingCompForm((p) => ({ ...p, taxRate: e.target.value }))}
                      className="w-full px-3 py-2 border border-slate-300 rounded-lg text-xs"
                      title="Tax Rate %"
                    />
                    <input
                      type="number"
                      value={editingCompForm.maxUsers ?? 50}
                      onChange={(e) => setEditingCompForm((p) => ({ ...p, maxUsers: e.target.value }))}
                      className="w-full px-3 py-2 border border-slate-300 rounded-lg text-xs"
                      title="Max Users"
                    />
                  </div>
                </div>
                <div>
                  <label className="block text-[11px] font-bold text-slate-600 mb-1">Customer Owner Name</label>
                  <input
                    type="text"
                    value={editingCompForm.ownerName || ''}
                    onChange={(e) => setEditingCompForm((p) => ({ ...p, ownerName: e.target.value }))}
                    className="w-full px-3 py-2 border border-slate-300 rounded-lg text-xs"
                  />
                </div>
                <div>
                  <label className="block text-[11px] font-bold text-slate-600 mb-1">Owner Email</label>
                  <input
                    type="email"
                    value={editingCompForm.ownerEmail || ''}
                    onChange={(e) => setEditingCompForm((p) => ({ ...p, ownerEmail: e.target.value }))}
                    className="w-full px-3 py-2 border border-slate-300 rounded-lg text-xs"
                  />
                </div>
                <div>
                  <label className="block text-[11px] font-bold text-slate-600 mb-1">Owner Phone (10 digits)</label>
                  <input
                    type="tel"
                    maxLength={10}
                    inputMode="numeric"
                    value={editingCompForm.ownerPhone || ''}
                    onChange={(e) =>
                      setEditingCompForm((p) => ({ ...p, ownerPhone: sanitizePhoneInput(e.target.value) }))
                    }
                    className="w-full px-3 py-2 border border-slate-300 rounded-lg text-xs"
                  />
                </div>
                {user?.role === 'developer' && (
                  <>
                    <div>
                      <label className="block text-[11px] font-bold text-slate-600 mb-1">Licensing Plan</label>
                      <select
                        value={editingCompForm.licenseType || 'paid'}
                        onChange={(e) => setEditingCompForm((p) => ({ ...p, licenseType: e.target.value }))}
                        className="w-full px-3 py-2 border border-slate-300 rounded-lg text-xs bg-white"
                      >
                        <option value="free_trial">Free Trial (5 Days)</option>
                        <option value="paid">Paid License</option>
                        <option value="unlimited">Unlimited</option>
                      </select>
                    </div>
                    <div>
                      <label className="block text-[11px] font-bold text-slate-600 mb-1">Start Date</label>
                      <input
                        type="date"
                        value={editingCompForm.startDate || ''}
                        onChange={(e) => setEditingCompForm((p) => ({ ...p, startDate: e.target.value }))}
                        className="w-full px-3 py-2 border border-slate-300 rounded-lg text-xs"
                      />
                    </div>
                  </>
                )}
              </div>

              <div className="flex justify-end gap-2 pt-3 border-t border-slate-100">
                <Button
                  type="button"
                  variant="ghost"
                  onClick={() => setEditingCompModal(null)}
                  className="text-xs"
                >
                  Cancel
                </Button>
                <Button
                  type="submit"
                  disabled={editingCompSaving}
                  className="bg-indigo-600 hover:bg-indigo-700 text-white text-xs font-bold flex items-center gap-1.5"
                >
                  {editingCompSaving ? <Loader2 size={13} className="animate-spin" /> : <Save size={13} />}
                  <span>Save Changes</span>
                </Button>
              </div>
            </form>
          </div>
        </div>
      )}
    </div>
  );
}
