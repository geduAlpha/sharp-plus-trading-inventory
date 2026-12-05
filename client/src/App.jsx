import React from 'react';
import { Routes, Route, Navigate } from 'react-router-dom';
import DashboardLayout from './components/layout/DashboardLayout';
import ProtectedRoute from './components/ProtectedRoute';
import Login from './pages/Login';
import Dashboard from './pages/Dashboard';
import Items from './pages/RawMaterials';
import StockTransactions from './pages/StockTransactions';
import Suppliers from './pages/Suppliers';
import Reports from './pages/Reports';
import Purchases from './pages/Purchases';
import StockIssueRequest from './pages/StockIssueRequest';
import Users from './pages/Users';
import Products from './pages/Products';
import Settings from './pages/Settings';
import SalesImport from './pages/SalesImport';
import Analytics from './pages/Analytics';
import RecycleBin from './pages/RecycleBin';
import Consumption from './pages/Consumption';
import Employees from './pages/Employees';
import ErrorBoundary from './components/ErrorBoundary';
import { SessionTimeoutProvider } from './context/SessionTimeoutContext';
import SessionTimeoutModal from './components/common/SessionTimeoutModal';
import CashSales from './pages/CashSales';
import CreditSales from './pages/CreditSales';
import RegisterCompany from './pages/RegisterCompany';
import DeveloperConsole from './pages/DeveloperConsole';
import ModuleGuard from './components/ModuleGuard';
import SalesMarketingVoucherReport from './pages/SalesMarketingVoucherReport';
import StockManagementVoucherReport from './pages/StockManagementVoucherReport';
import SalesMarketingSubsystem from './pages/SalesMarketingSubsystem';
import ErpIntegrations from './pages/ErpIntegrations';

function App() {
  return (
    <ErrorBoundary>
      <SessionTimeoutProvider>
        <SessionTimeoutModal />
        <Routes>
          <Route path="/login" element={<Login />} />
          <Route path="/register" element={<RegisterCompany />} />
          <Route path="/register-company" element={<RegisterCompany />} />

          <Route
            element={
              <ProtectedRoute>
                <DashboardLayout />
              </ProtectedRoute>
            }
          >
            <Route path="/" element={<ProtectedRoute navKey="dashboard"><Dashboard /></ProtectedRoute>} />
            <Route path="/materials" element={<ModuleGuard moduleKey="items"><ProtectedRoute navKey="materials"><Items /></ProtectedRoute></ModuleGuard>} />
            <Route path="/products" element={<ModuleGuard moduleKey="items"><ProtectedRoute navKey="products"><Products /></ProtectedRoute></ModuleGuard>} />
            <Route path="/analytics" element={<ModuleGuard moduleKey="accounting"><ProtectedRoute capability="viewReports" navKey="analytics"><Analytics /></ProtectedRoute></ModuleGuard>} />
            <Route path="/transactions" element={<ProtectedRoute navKey="stockMovements"><StockTransactions /></ProtectedRoute>} />
            <Route path="/transactions/cash-grv" element={<ProtectedRoute navKey="movements_cash_grv"><StockTransactions defaultVoucher="cash_grv" /></ProtectedRoute>} />
            <Route path="/transactions/credit-grv" element={<ProtectedRoute navKey="movements_credit_grv"><StockTransactions defaultVoucher="credit_grv" /></ProtectedRoute>} />
            <Route path="/transactions/fresh-bazaar" element={<Navigate to="/transactions" replace />} />
            <Route path="/transactions/pos-adjustment" element={<ProtectedRoute navKey="movements_pos_adj"><StockTransactions defaultVoucher="pos_adjustment" /></ProtectedRoute>} />
            <Route path="/transactions/disposal" element={<ProtectedRoute navKey="stockMovements"><StockTransactions defaultVoucher="disposal" /></ProtectedRoute>} />
            <Route path="/transactions/neg-adjustment" element={<ProtectedRoute navKey="movements_neg_adj"><StockTransactions defaultVoucher="neg_adjustment" /></ProtectedRoute>} />
            <Route path="/sales-import" element={<ModuleGuard moduleKey="salesMarketing"><ProtectedRoute navKey="movements_sales_import"><SalesImport /></ProtectedRoute></ModuleGuard>} />
            <Route path="/sales/cash" element={<ModuleGuard moduleKey="salesMarketing"><ProtectedRoute navKey="sales_cash"><CashSales /></ProtectedRoute></ModuleGuard>} />
            <Route path="/sales/credit" element={<ModuleGuard moduleKey="salesMarketing"><ProtectedRoute navKey="sales_credit"><CreditSales /></ProtectedRoute></ModuleGuard>} />
            <Route
              path="/stock-requests"
              element={
                <ProtectedRoute navKey="stockRequests">
                  <StockIssueRequest />
                </ProtectedRoute>
              }
            />
            <Route
              path="/purchases"
              element={
                <ProtectedRoute roles={['admin', 'manager']} navKey="purchases">
                  <Purchases />
                </ProtectedRoute>
              }
            />
            <Route
              path="/suppliers"
              element={
                <ProtectedRoute roles={['admin', 'manager']} navKey="suppliers">
                  <Suppliers />
                </ProtectedRoute>
              }
            />
            <Route
              path="/reports"
              element={
                <ProtectedRoute capability="viewReports" navKey="reports">
                  <Reports />
                </ProtectedRoute>
              }
            />
            <Route path="/reports/summary" element={<ProtectedRoute capability="viewReports" navKey="report_summary"><Reports defaultTab="summary" /></ProtectedRoute>} />
            <Route path="/reports/stock-balance" element={<ProtectedRoute capability="viewReports" navKey="report_balance"><Reports defaultTab="stock_balance" /></ProtectedRoute>} />
            <Route path="/reports/inventory-count" element={<ProtectedRoute capability="viewReports" navKey="inventoryCount"><Reports defaultTab="inventory_count" /></ProtectedRoute>} />
            <Route path="/reports/daily" element={<ProtectedRoute capability="viewReports" navKey="report_daily"><Reports defaultTab="daily" /></ProtectedRoute>} />
            <Route path="/reports/cash-grv" element={<ProtectedRoute capability="viewReports" navKey="report_cash_grv"><Reports defaultTab="cash_grv" /></ProtectedRoute>} />
            <Route path="/reports/credit-grv" element={<ProtectedRoute capability="viewReports" navKey="report_credit_grv"><Reports defaultTab="credit_grv" /></ProtectedRoute>} />
            <Route path="/reports/fresh-bazaar" element={<Navigate to="/reports" replace />} />
            <Route path="/reports/pos-adjustment" element={<ProtectedRoute capability="viewReports" navKey="report_pos_adj"><Reports defaultTab="pos_adjustment" /></ProtectedRoute>} />
            <Route path="/reports/disposal" element={<ProtectedRoute capability="viewReports" navKey="reports"><Reports defaultTab="disposal" /></ProtectedRoute>} />
            <Route path="/reports/neg-adjustment" element={<ProtectedRoute capability="viewReports" navKey="report_neg_adj"><Reports defaultTab="neg_adjustment" /></ProtectedRoute>} />
            <Route path="/reports/stock-levels" element={<ProtectedRoute capability="viewReports" navKey="report_levels"><Reports defaultTab="stock" /></ProtectedRoute>} />
            <Route path="/reports/purchases" element={<ProtectedRoute capability="viewReports" navKey="report_purchases"><Reports defaultTab="purchases" /></ProtectedRoute>} />
            <Route
              path="/sub-system/sales-marketing-voucher-report"
              element={
                <ProtectedRoute navKey="subSystem">
                  <SalesMarketingVoucherReport />
                </ProtectedRoute>
              }
            />
            {/* Sales & Marketing Subsystem 6 Functional Menus */}
            <Route path="/sub-system/sales-marketing" element={<Navigate to="/sub-system/sales-marketing/cash-sales" replace />} />
            <Route path="/sub-system/sales-marketing/cash-sales" element={<ModuleGuard moduleKey="salesMarketing"><ProtectedRoute navKey="subsystem_cash_sales"><SalesMarketingSubsystem /></ProtectedRoute></ModuleGuard>} />
            <Route path="/sub-system/sales-marketing/credit-sales" element={<ModuleGuard moduleKey="salesMarketing"><ProtectedRoute navKey="subsystem_credit_sales"><SalesMarketingSubsystem /></ProtectedRoute></ModuleGuard>} />
            <Route path="/sub-system/sales-marketing/zeroing-voucher" element={<ModuleGuard moduleKey="salesMarketing"><ProtectedRoute navKey="subsystem_zeroing_voucher"><SalesMarketingSubsystem /></ProtectedRoute></ModuleGuard>} />
            <Route path="/sub-system/sales-marketing/security-report" element={<ModuleGuard moduleKey="salesMarketing"><ProtectedRoute navKey="subsystem_security_report"><SalesMarketingSubsystem /></ProtectedRoute></ModuleGuard>} />
            <Route path="/sub-system/sales-marketing/sales-closing" element={<ModuleGuard moduleKey="salesMarketing"><ProtectedRoute navKey="subsystem_sales_closing"><SalesMarketingSubsystem /></ProtectedRoute></ModuleGuard>} />
            <Route path="/sub-system/sales-marketing/sales-route-mapping" element={<ModuleGuard moduleKey="salesMarketing"><ProtectedRoute navKey="subsystem_sales_route_mapping"><SalesMarketingSubsystem /></ProtectedRoute></ModuleGuard>} />
            <Route
              path="/sub-system/stock-management-voucher-report"
              element={
                <ProtectedRoute navKey="stockManagementVoucherReportUnderStoreOps">
                  <StockManagementVoucherReport />
                </ProtectedRoute>
              }
            />
            <Route path="/sub-system/stock-vouchers" element={<Navigate to="/sub-system/stock-management-voucher-report" replace />} />
            <Route path="/stock-management-voucher-report" element={<Navigate to="/sub-system/stock-management-voucher-report" replace />} />
            <Route path="/sub-system/sales-vouchers" element={<Navigate to="/sub-system/sales-marketing-voucher-report" replace />} />
            <Route path="/sub-system" element={<Navigate to="/sub-system/sales-marketing-voucher-report" replace />} />
            <Route
              path="/users"
              element={
                <ProtectedRoute capability="manageAccounts" navKey="staffAccounts">
                  <Users />
                </ProtectedRoute>
              }
            />
            <Route
              path="/settings"
              element={
                <ProtectedRoute navKey="settings" moduleName="Settings & Studio">
                  <Settings />
                </ProtectedRoute>
              }
            />
            <Route path="/profile" element={<Settings />} />
            <Route
              path="/erp-integrations"
              element={
                <ProtectedRoute roles={['admin', 'developer']} navKey="erpIntegrations">
                  <ErpIntegrations />
                </ProtectedRoute>
              }
            />
            <Route path="/integrations" element={<Navigate to="/erp-integrations" replace />} />
            <Route
              path="/consumption"
              element={
                <ProtectedRoute>
                  <Consumption />
                </ProtectedRoute>
              }
            />
            <Route
              path="/recycle-bin"
              element={
                <ProtectedRoute roles={['admin', 'developer']} navKey="recycleBin">
                  <RecycleBin />
                </ProtectedRoute>
              }
            />
            <Route
              path="/employees"
              element={
                <ProtectedRoute navKey="employees">
                  <Employees />
                </ProtectedRoute>
              }
            />
            <Route
              path="/developer-console"
              element={
                <ProtectedRoute roles={['developer']}>
                  <DeveloperConsole />
                </ProtectedRoute>
              }
            />
            <Route
              path="/system-developer"
              element={
                <ProtectedRoute roles={['developer']}>
                  <DeveloperConsole />
                </ProtectedRoute>
              }
            />
          </Route>
        </Routes>
      </SessionTimeoutProvider>
    </ErrorBoundary>
  );
}

export default App;
