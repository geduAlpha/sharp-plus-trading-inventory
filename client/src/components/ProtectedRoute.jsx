import React from 'react';
import { Navigate, useLocation } from 'react-router-dom';
import { useAuth } from '../context/AuthContext';
import ComingSoonNotice from './common/ComingSoonNotice';

const NAV_KEY_LABELS = {
  dashboard: 'Dashboard',
  allIds: "All ID's",
  materials: 'Items',
  items: 'Items',
  products: 'Products',
  employees: 'Employees',
  suppliers: 'Suppliers',
  analytics: 'Analytics & P&L',
  storeOps: 'Stock Management System',
  stockMovements: 'Stock Management System',
  movements_cash_grv: 'Cash Goods Receiving Voucher',
  movements_credit_grv: 'Credit Goods Receiving Voucher',
  movements_neg_adj: 'Negative Stock Adjustment Voucher',
  movements_pos_adj: 'Positive Stock Adjustment Voucher',
  movements_sales_import: 'Import Sales Report',
  stockManagementVoucherReportUnderStoreOps: 'Stock Management Voucher Report',
  salesMarketing: 'Sales and Marketing MS',
  sales_cash: 'Cash Sales',
  sales_credit: 'Credit Sales',
  subSystem: 'Sub System',
  subsystem_sales_marketing: 'Sales and Marketing Management System',
  subsystem_cash_sales: 'Cash Sales Voucher',
  subsystem_credit_sales: 'Credit Sales Voucher',
  subsystem_zeroing_voucher: 'Zeroing Voucher',
  subsystem_security_report: 'Security Report',
  subsystem_sales_closing: 'Sales Closing',
  subsystem_sales_route_mapping: 'Sales Route Mapping',
  reports: 'Reports',
  report_summary: 'Overview',
  report_balance: 'Stock Balance Report',
  report_daily: 'Daily Report',
  report_cash_grv: 'Cash GRV Report',
  report_credit_grv: 'Credit GRV Report',
  report_pos_adj: '+ve Adjustment Report',
  report_neg_adj: '−ve Adjustment Report',
  report_levels: 'Stock Levels',
  report_purchases: 'Purchase History',
  purchases: 'Purchases',
  stockRequests: 'Stock Issue & Request',
  inventoryCount: 'Inventory Count',
  staffAccounts: 'Staff Accounts',
  settings: 'Settings & Studio',
  erpIntegrations: 'ERP Integrations',
  recycleBin: 'Recycle Bin',
};

const ProtectedRoute = ({ children, roles, capability, navKey, moduleName }) => {
  const { user, loading, can, canSeeNav } = useAuth();
  const location = useLocation();

  if (loading) {
    return (
      <div className="flex h-screen flex-col items-center justify-center bg-slate-50 gap-3">
        <div className="h-9 w-9 animate-spin rounded-full border-3 border-slate-200 border-t-blue-600" />
        <span className="text-xs font-semibold text-slate-500 tracking-wide">Loading Sharp Plus System...</span>
      </div>
    );
  }

  if (!user) return <Navigate to="/login" replace />;

  // Developer role has universal master access over all routes
  if (user.role === 'developer') return children;

  // Enforce navigation visibility restrictions configured by Admin/Developer
  const hasNavAccess = navKey ? canSeeNav(navKey) : false;
  const hasCapAccess = capability ? can(capability) : false;

  const isNavDenied = navKey && !hasNavAccess;
  // When a route binds to a sidebar menu item via navKey, sidebar visibility controls entry cleanly;
  // capability checks still enforce entry on routes without navKey.
  const isCapDenied = !navKey && capability && !hasCapAccess;
  // If access was explicitly granted via navKey or capability matrix by Admin/Developer, do NOT block by hardcoded role!
  const isRoleDenied = roles && !hasNavAccess && !hasCapAccess && !roles.includes(user.role);

  if (isNavDenied || isCapDenied || isRoleDenied) {
    const resolvedModuleName =
      moduleName ||
      (navKey ? NAV_KEY_LABELS[navKey] : '') ||
      (location.pathname && location.pathname !== '/'
        ? location.pathname
            .split('/')
            .filter(Boolean)
            .slice(-1)[0]
            .replace(/-/g, ' ')
            .replace(/\b\w/g, (c) => c.toUpperCase())
        : '');
    return <ComingSoonNotice moduleName={resolvedModuleName} showDashboardLink />;
  }

  return children;
};

export default ProtectedRoute;

