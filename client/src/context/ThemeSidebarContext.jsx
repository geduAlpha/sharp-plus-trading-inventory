import React, { createContext, useContext, useState, useEffect, useCallback } from 'react';
import api from '../api/axios';
import { useAuth } from './AuthContext';

export const THEMES = [
  {
    id: 'navy',
    name: 'Royal Midnight Navy',
    description: 'Signature deep navy & sapphire blue glow',
    previewColor: '#0b1528',
    headerBg: '#0f172a',
    sidebarBg: '#0b1528',
    textColor: '#f8fafc',
    accentDefault: 'blue',
    border: '#1e293b',
  },
  {
    id: 'white',
    name: 'Clean White',
    description: 'Crisp pearl white canvas, soft slate borders, modern readability & clean aesthetics',
    previewColor: '#ffffff',
    headerBg: '#ffffff',
    sidebarBg: '#ffffff',
    textColor: '#0f172a',
    accentDefault: 'indigo',
    border: '#e2e8f0',
  },
  {
    id: 'black',
    name: 'Charcoal & Onyx Slate',
    description: 'Ultra modern dark carbon & indigo accents',
    previewColor: '#09090b',
    headerBg: '#121215',
    sidebarBg: '#09090b',
    textColor: '#fafafa',
    accentDefault: 'emerald',
    border: '#27272a',
  },
  {
    id: 'gray',
    name: 'Slate Gray',
    description: 'Balanced charcoal graphite, titanium neutral, soothing low-glare appearance',
    previewColor: '#1e293b',
    headerBg: '#334155',
    sidebarBg: '#1e293b',
    textColor: '#f1f5f9',
    accentDefault: 'cyan',
    border: '#334155',
  },
  {
    id: 'emerald',
    name: 'Emerald Green',
    description: 'Luxurious rainforest deep jade & mint accents, representing prosperity & balance',
    previewColor: '#022c22',
    headerBg: '#064e3b',
    sidebarBg: '#022c22',
    textColor: '#ecfdf5',
    accentDefault: 'emerald',
    border: '#065f46',
  },
  {
    id: 'purple',
    name: 'Royal Purple',
    description: 'Regal amethyst & imperial violet with soft lilac accents, ultra-premium creative palette',
    previewColor: '#2e1065',
    headerBg: '#3b0764',
    sidebarBg: '#2e1065',
    textColor: '#faf5ff',
    accentDefault: 'purple',
    border: '#4c1d95',
  },
  {
    id: 'ocean',
    name: 'Ocean Blue Gradient',
    description: 'Vivid maritime gradient from deep royal indigo to cyan teal, dynamic & refreshing',
    previewColor: '#0369a1',
    headerBg: '#0c4a6e',
    sidebarBg: 'linear-gradient(180deg, #0c4a6e 0%, #0369a1 40%, #1e3a8a 100%)',
    textColor: '#ffffff',
    accentDefault: 'blue',
    border: '#0284c7',
  },
  {
    id: 'warm',
    name: 'Espresso Caramel Dark',
    description: 'Artisan bakery dark coffee & amber highlights',
    previewColor: '#1c1917',
    headerBg: '#292524',
    sidebarBg: '#1c1917',
    textColor: '#fdfbf7',
    accentDefault: 'amber',
    border: '#44403c',
  },
  {
    id: 'teal',
    name: 'Dark Teal',
    description: 'Modern Nordic pine & deep petroleum cyan, tech-forward and calm visual presence',
    previewColor: '#042f2e',
    headerBg: '#134e4a',
    sidebarBg: '#042f2e',
    textColor: '#f0fdfa',
    accentDefault: 'cyan',
    border: '#115e59',
  },
  {
    id: 'burgundy',
    name: 'Burgundy Executive',
    description: 'Prestigious Bordeaux wine & dark crimson velvet, elite executive feel',
    previewColor: '#2e020d',
    headerBg: '#4c0519',
    sidebarBg: '#2e020d',
    textColor: '#fff1f2',
    accentDefault: 'rose',
    border: '#881337',
  },
  {
    id: 'glass',
    name: 'Glassmorphism',
    description: 'Frosted translucent glass with subtle backdrop blur & luminous glow borders',
    previewColor: '#0f172a',
    headerBg: 'rgba(15, 23, 42, 0.85)',
    sidebarBg: 'rgba(15, 23, 42, 0.82)',
    textColor: '#ffffff',
    accentDefault: 'blue',
    border: 'rgba(255, 255, 255, 0.15)',
  },
  {
    id: 'adaptive',
    name: 'Adaptive Light/Dark',
    description: 'Intelligently aligns with your operating system preference (switches light and dark automatically)',
    previewColor: '#475569',
    headerBg: '#1e293b',
    sidebarBg: '#0f172a',
    textColor: '#f8fafc',
    accentDefault: 'indigo',
    border: '#334155',
  },
  {
    id: 'nordic',
    name: 'Nordic Frost',
    description: 'Cool Scandinavian blue-grey, icy white accents, ultra-clean Scandinavian minimalism',
    previewColor: '#1a2332',
    headerBg: '#1e2d3d',
    sidebarBg: '#1a2332',
    textColor: '#e2eaf4',
    accentDefault: 'cyan',
    border: '#2d4059',
  },
  {
    id: 'amber',
    name: 'Sunset Amber',
    description: 'Rich golden harvest, warm caramel depth with sunset orange highlights, energetic & warm',
    previewColor: '#1a1200',
    headerBg: '#292000',
    sidebarBg: '#1a1200',
    textColor: '#fef9c3',
    accentDefault: 'amber',
    border: '#713f12',
  },
  {
    id: 'cyberpunk',
    name: 'Cyberpunk Neon',
    description: 'Electric neon on deep matte black, vivid cyan & hot magenta accents, futuristic sci-fi feel',
    previewColor: '#0a0012',
    headerBg: '#110020',
    sidebarBg: '#0a0012',
    textColor: '#f0e6ff',
    accentDefault: 'purple',
    border: '#4b0082',
  },
  {
    id: 'titanium',
    name: 'Titanium Pro',
    description: 'Matte titanium gray with brushed silver accents, refined ultra-premium industrial aesthetic',
    previewColor: '#1c1c1e',
    headerBg: '#2c2c2e',
    sidebarBg: '#1c1c1e',
    textColor: '#f5f5f7',
    accentDefault: 'blue',
    border: '#3a3a3c',
  },
];

export const ACCENT_COLORS = [
  { id: 'indigo', name: 'Indigo Spark', hex: '#4f46e5', badgeCls: 'bg-indigo-600 text-white' },
  { id: 'blue', name: 'Royal Blue', hex: '#2563eb', badgeCls: 'bg-blue-600 text-white' },
  { id: 'emerald', name: 'Emerald Mint', hex: '#059669', badgeCls: 'bg-emerald-600 text-white' },
  { id: 'amber', name: 'Warm Amber', hex: '#d97706', badgeCls: 'bg-amber-600 text-white' },
  { id: 'purple', name: 'Deep Violet', hex: '#7c3aed', badgeCls: 'bg-purple-600 text-white' },
  { id: 'cyan', name: 'Cyber Cyan', hex: '#0891b2', badgeCls: 'bg-cyan-600 text-white' },
  { id: 'rose', name: 'Crimson Rose', hex: '#e11d48', badgeCls: 'bg-rose-600 text-white' },
];

export const ICON_STYLES = [
  { id: 'rounded', label: 'Rounded Icons', description: 'Smooth, curved contours (friendly & modern)' },
  { id: 'filled', label: 'Filled Solid', description: 'Bold, high-visibility solid symbols' },
  { id: 'outlined', label: 'Outlined Crisp', description: 'Modern, slender line precision (minimalist)' },
  { id: 'sharp', label: 'Sharp Geometric', description: 'Architectural sharp edges (precise)' },
];

export const ICON_BADGE_SHAPES = [
  { id: 'squircle', label: 'Squircle', radius: 'rounded-xl' },
  { id: 'rounded', label: 'Rounded Square', radius: 'rounded-lg' },
  { id: 'circle', label: 'Circular Badge', radius: 'rounded-full' },
  { id: 'plain', label: 'Minimal / Plain', radius: 'rounded-none' },
];

export const SIDEBAR_STYLES = [
  { id: 'standard', label: 'Standard Flush', description: 'Classic full-height docked sidebar' },
  { id: 'floating', label: 'Floating Island', description: 'Detached floating container with curved border' },
  { id: 'rounded', label: 'Pill Rounded', description: 'Right edge rounded contours' },
];

export const SIDEBAR_WIDTHS = [
  { id: 'compact', label: 'Slim (240px)', width: 'w-60' },
  { id: 'normal', label: 'Standard (264px)', width: 'w-[264px]' },
  { id: 'wide', label: 'Spacious (288px)', width: 'w-72' },
  { id: 'extra', label: 'Wide (312px)', width: 'w-[312px]' },
];

export const MENU_SPACINGS = [
  { id: 'compact', label: 'Compact Spacing', py: 'py-1.5', gap: 'gap-1.5' },
  { id: 'comfortable', label: 'Comfortable', py: 'py-2', gap: 'gap-2.5' },
  { id: 'spacious', label: 'Spacious Luxury', py: 'py-2.5', gap: 'gap-3' },
];

export const ICON_SIZES = [
  { id: 'small', label: 'Small (15px)', size: 15 },
  { id: 'medium', label: 'Medium (18px)', size: 18 },
  { id: 'large', label: 'Large (20px)', size: 20 },
  { id: 'xlarge', label: 'Extra Large (22px)', size: 22 },
];

export const DEFAULT_THEME_CONFIG = {
  theme: 'nordic',
  displayMode: 'system',
  accentColor: 'cyan',
  iconStyle: 'rounded',
  iconBadgeShape: 'squircle',
  sidebarCompact: false,
  sidebarStyle: 'standard',
  sidebarWidth: 'normal',
  menuSpacing: 'comfortable',
  iconSize: 'medium',
  colorfulIcons: false,
  showSectionHeaders: true,
  iconLibrary: 'material',
};

export const DEFAULT_MODULES_ENABLED = {
  salesMarketing: true,
  accounting: true,
  items: true,
  digitalMenu: true,
};

export const DEFAULT_SIDEBAR_CONFIG = [
  {
    id: 'dashboard',
    label: 'Dashboard',
    to: '/',
    icon: 'DashboardRounded',
    iconType: 'mui',
    section: 'main',
    navKey: 'dashboard',
    order: 1,
    visible: true,
    exact: true,
  },
  {
    id: 'allIds',
    label: "All ID's",
    icon: 'FolderRounded',
    iconType: 'mui',
    section: 'main',
    isGroup: true,
    order: 2,
    visible: true,
    children: [
      { id: 'materials', label: 'Items', to: '/materials', icon: 'Inventory2Rounded', iconType: 'mui', navKey: 'items', order: 1, visible: true },
      { id: 'products', label: 'Products', to: '/products', icon: 'RestaurantMenuRounded', iconType: 'mui', navKey: 'products', order: 2, visible: true, onHold: true, disabled: true },
      { id: 'employees', label: 'Employees', to: '/employees', icon: 'BadgeRounded', iconType: 'mui', navKey: 'staffAccounts', order: 3, visible: true },
      { id: 'suppliers', label: 'Suppliers', to: '/suppliers', icon: 'LocalShippingRounded', iconType: 'mui', navKey: 'suppliers', order: 4, visible: true },
    ]
  },
  {
    id: 'analytics',
    label: 'Analytics',
    to: '/analytics',
    icon: 'TrendingUpRounded',
    iconType: 'mui',
    section: 'main',
    navKey: 'analytics',
    order: 3,
    visible: true,
  },
  {
    id: 'storeOps',
    label: 'Stock Management System',
    icon: 'AllInboxRounded',
    iconType: 'mui',
    section: 'operations',
    isGroup: true,
    order: 4,
    visible: true,
    children: [
      { id: 'movements_cash_grv', label: 'Cash Goods Receiving Voucher', to: '/transactions/cash-grv', icon: 'ShoppingBagRounded', iconType: 'mui', navKey: 'purchases', order: 1, visible: true },
      { id: 'movements_credit_grv', label: 'Credit Goods Receiving Voucher', to: '/transactions/credit-grv', icon: 'CreditCardRounded', iconType: 'mui', navKey: 'purchases', order: 2, visible: true },
      { id: 'movements_neg_adj', label: 'Negative Stock Adjustment Voucher', to: '/transactions/neg-adjustment', icon: 'RemoveCircleOutlineRounded', iconType: 'mui', navKey: 'stockMovements', order: 3, visible: true },
      { id: 'movements_pos_adj', label: 'Positive Stock Adjustment Voucher', to: '/transactions/pos-adjustment', icon: 'AddCircleOutlineRounded', iconType: 'mui', navKey: 'stockMovements', order: 4, visible: true },
      { id: 'report_inventory_count', label: 'Inventory Count', to: '/reports/inventory-count', icon: 'FactCheckRounded', iconType: 'mui', navKey: 'inventoryCount', order: 5, visible: true, onHold: true, disabled: true },
      { id: 'movements_all', label: 'All Documents', to: '/transactions', icon: 'SwapHorizRounded', iconType: 'mui', navKey: 'stockMovements', order: 6, visible: true, exact: true, onHold: true, disabled: true },
      { id: 'movements_sales_import', label: 'Import Sales Report', to: '/sales-import', icon: 'CloudUploadRounded', iconType: 'mui', navKey: 'stockMovements', order: 7, visible: true },
      { id: 'stock_requests', label: 'Stock Issue & Request', to: '/stock-requests', icon: 'CallSplitRounded', iconType: 'mui', navKey: 'stockRequests', order: 8, visible: true, onHold: true, disabled: true },
      { id: 'stockManagementVoucherReportUnderStoreOps', label: 'Stock Management Voucher Report', to: '/sub-system/stock-management-voucher-report', icon: 'AssessmentRounded', iconType: 'mui', navKey: 'stockMovements', order: 9, visible: true },
    ]
  },
  {
    id: 'salesMarketing',
    label: 'Sales and Marketing MS',
    icon: 'PointOfSaleRounded',
    iconType: 'mui',
    section: 'operations',
    isGroup: true,
    navKey: 'salesMarketing',
    order: 5,
    visible: true,
    children: [
      { id: 'sales_cash', label: 'Cash Sales', to: '/sales/cash', icon: 'PaymentsRounded', iconType: 'mui', navKey: 'cashSales', order: 1, visible: true },
      { id: 'sales_credit', label: 'Credit Sales', to: '/sales/credit', icon: 'ReceiptLongRounded', iconType: 'mui', navKey: 'creditSales', order: 2, visible: true },
    ]
  },
  {
    id: 'subSystem',
    label: 'Sub System',
    icon: 'LayersRounded',
    iconType: 'mui',
    section: 'operations',
    isGroup: true,
    order: 5.5,
    visible: true,
    children: [
      {
        id: 'subsystem_sales_marketing',
        label: 'Sales and Marketing Management System',
        icon: 'PointOfSaleRounded',
        iconType: 'mui',
        isGroup: true,
        order: 1,
        visible: true,
        children: [
          {
            id: 'subsystem_cash_sales',
            label: 'Cash Sales Voucher',
            to: '/sub-system/sales-marketing/cash-sales',
            icon: 'PaymentsRounded',
            iconType: 'mui',
            order: 1,
            visible: true,
          },
          {
            id: 'subsystem_credit_sales',
            label: 'Credit Sales Voucher',
            to: '/sub-system/sales-marketing/credit-sales',
            icon: 'ReceiptLongRounded',
            iconType: 'mui',
            order: 2,
            visible: true,
          },
          {
            id: 'subsystem_zeroing_voucher',
            label: 'Zeroing Voucher',
            to: '/sub-system/sales-marketing/zeroing-voucher',
            icon: 'RotateLeftRounded',
            iconType: 'mui',
            order: 3,
            visible: true,
          },
          {
            id: 'subsystem_security_report',
            label: 'Security Report',
            to: '/sub-system/sales-marketing/security-report',
            icon: 'SecurityRounded',
            iconType: 'mui',
            order: 4,
            visible: true,
          },
          {
            id: 'subsystem_sales_closing',
            label: 'Sales Closing',
            to: '/sub-system/sales-marketing/sales-closing',
            icon: 'FactCheckRounded',
            iconType: 'mui',
            order: 5,
            visible: true,
          },
          {
            id: 'subsystem_sales_route_mapping',
            label: 'Sales Route Mapping',
            to: '/sub-system/sales-marketing/sales-route-mapping',
            icon: 'AltRouteRounded',
            iconType: 'mui',
            order: 6,
            visible: true,
          },
        ],
      },
    ]
  },
  {
    id: 'reports',
    label: 'Reports',
    icon: 'AssessmentRounded',
    iconType: 'mui',
    section: 'operations',
    isGroup: true,
    navKey: 'reports',
    order: 6,
    visible: true,
    children: [
      { id: 'report_summary', label: 'Overview', to: '/reports/summary', icon: 'BarChartRounded', iconType: 'mui', order: 1, visible: true },
      { id: 'report_balance', label: 'Stock Balance Report', to: '/reports/stock-balance', icon: 'BalanceRounded', iconType: 'mui', order: 2, visible: true },
      { id: 'report_inventory_count', label: 'Inventory Count', to: '/reports/inventory-count', icon: 'FactCheckRounded', iconType: 'mui', order: 3, visible: true },
      { id: 'report_daily', label: 'Daily Report', to: '/reports/daily', icon: 'TodayRounded', iconType: 'mui', order: 4, visible: true },
      { id: 'report_cash_grv', label: 'Cash GRV Report', to: '/reports/cash-grv', icon: 'ShoppingBagRounded', iconType: 'mui', order: 5, visible: true },
      { id: 'report_credit_grv', label: 'Credit GRV Report', to: '/reports/credit-grv', icon: 'CreditCardRounded', iconType: 'mui', order: 6, visible: true },
      { id: 'report_pos_adj', label: '+ve Adjustment Report', to: '/reports/pos-adjustment', icon: 'TrendingUpRounded', iconType: 'mui', order: 7, visible: true },
      { id: 'report_disposal', label: 'Disposal Report', to: '/reports/disposal', icon: 'LocalFireDepartmentRounded', iconType: 'mui', order: 8, visible: false },
      { id: 'report_neg_adj', label: '−ve Adjustment Report', to: '/reports/neg-adjustment', icon: 'TrendingDownRounded', iconType: 'mui', order: 9, visible: true },
      { id: 'report_levels', label: 'Stock Levels', to: '/reports/stock-levels', icon: 'AllInboxRounded', iconType: 'mui', order: 10, visible: true },
      { id: 'report_purchases', label: 'Purchase History', to: '/reports/purchases', icon: 'ShoppingCartRounded', iconType: 'mui', order: 11, visible: true },
    ]
  },
  {
    id: 'staffAccounts',
    label: 'Staff Accounts',
    to: '/users',
    icon: 'GroupRounded',
    iconType: 'mui',
    section: 'admin',
    navKey: 'staffAccounts',
    order: 7,
    visible: true,
  },
  {
    id: 'settings',
    label: 'Settings',
    to: '/settings',
    icon: 'SettingsRounded',
    iconType: 'mui',
    section: 'admin',
    order: 8,
    visible: true,
  },
  {
    id: 'erpIntegrations',
    label: 'ERP Integrations',
    to: '/erp-integrations',
    icon: 'SwapHorizRounded',
    iconType: 'mui',
    section: 'admin',
    navKey: 'settings',
    order: 8.5,
    visible: true,
  },
  {
    id: 'recycleBin',
    label: 'Recycle Bin',
    to: '/recycle-bin',
    icon: 'DeleteOutlineRounded',
    iconType: 'mui',
    section: 'admin',
    navKey: 'recycleBin',
    order: 9,
    visible: true,
  }
];

export const sanitizeSidebarConfig = (config) => {
  if (!Array.isArray(config)) return config;
  const avoidedIds = ['movements_disposal', 'consumption', 'report_disposal'];
  const heldSubIds = ['report_inventory_count', 'movements_all', 'stock_requests', 'products'];

  const sanitized = config.map((item) => {
    const isAvoided = avoidedIds.includes(item.id) || item.to === '/transactions/disposal' || item.to === '/consumption' || item.to === '/reports/disposal';
    let children = item.children;
    if (Array.isArray(children)) {
      children = children.map((c) => {
        if (c.id === 'report_balance' || c.to === '/reports/stock-balance') {
          c = { ...c, label: 'Stock Balance Report' };
        }
        if (avoidedIds.includes(c.id) || c.to === '/transactions/disposal' || c.to === '/consumption' || c.to === '/reports/disposal') {
          return { ...c, visible: false };
        }
        if (heldSubIds.includes(c.id)) {
          return { ...c, onHold: true, disabled: true };
        }
        return c;
      });
    }
    return {
      ...item,
      ...(isAvoided ? { visible: false } : {}),
      ...(children ? { children } : {}),
    };
  });

  // Ensure "ERP Integrations" is present under admin for existing saved configs
  const hasErpIntegrations = sanitized.some((i) => i.id === 'erpIntegrations' || i.to === '/erp-integrations');
  if (!hasErpIntegrations) {
    const integrationsEntry = {
      id: 'erpIntegrations',
      label: 'ERP Integrations',
      to: '/erp-integrations',
      icon: 'SwapHorizRounded',
      iconType: 'mui',
      section: 'admin',
      navKey: 'settings',
      order: 8.5,
      visible: true,
    };
    const settingsIdx = sanitized.findIndex((i) => i.id === 'settings' || i.to === '/settings');
    if (settingsIdx !== -1) {
      sanitized.splice(settingsIdx + 1, 0, integrationsEntry);
    } else {
      sanitized.push(integrationsEntry);
    }
  }

  // Ensure "Sub System" -> "Stock Management System" and "Sales and Marketing MS" are present
  const subSystemExists = sanitized.some((i) => i.id === 'subSystem' || i.label === 'Sub System');
  if (!subSystemExists) {
    const subSystemEntry = {
      id: 'subSystem',
      label: 'Sub System',
      icon: 'LayersRounded',
      iconType: 'mui',
      section: 'operations',
      isGroup: true,
      order: 5.5,
      visible: true,
      children: [
        {
          id: 'subsystem_sales_marketing',
          label: 'Sales and Marketing Management System',
          icon: 'PointOfSaleRounded',
          iconType: 'mui',
          isGroup: true,
          order: 1,
          visible: true,
          children: [
            { id: 'subsystem_cash_sales', label: 'Cash Sales Voucher', to: '/sub-system/sales-marketing/cash-sales', icon: 'PaymentsRounded', iconType: 'mui', order: 1, visible: true },
            { id: 'subsystem_credit_sales', label: 'Credit Sales Voucher', to: '/sub-system/sales-marketing/credit-sales', icon: 'ReceiptLongRounded', iconType: 'mui', order: 2, visible: true },
            { id: 'subsystem_zeroing_voucher', label: 'Zeroing Voucher', to: '/sub-system/sales-marketing/zeroing-voucher', icon: 'RotateLeftRounded', iconType: 'mui', order: 3, visible: true },
            { id: 'subsystem_security_report', label: 'Security Report', to: '/sub-system/sales-marketing/security-report', icon: 'SecurityRounded', iconType: 'mui', order: 4, visible: true },
            { id: 'subsystem_sales_closing', label: 'Sales Closing', to: '/sub-system/sales-marketing/sales-closing', icon: 'FactCheckRounded', iconType: 'mui', order: 5, visible: true },
            { id: 'subsystem_sales_route_mapping', label: 'Sales Route Mapping', to: '/sub-system/sales-marketing/sales-route-mapping', icon: 'AltRouteRounded', iconType: 'mui', order: 6, visible: true },
          ],
        },
      ],
    };
    const salesIdx = sanitized.findIndex((i) => i.id === 'salesMarketing');
    if (salesIdx !== -1) {
      sanitized.splice(salesIdx + 1, 0, subSystemEntry);
    } else {
      sanitized.push(subSystemEntry);
    }
    return sanitized;
  }

  return sanitized.map((item) => {
    if (item.id === 'storeOps' || item.label === 'Stock Management System') {
      const kids = Array.isArray(item.children) ? [...item.children] : [];
      const hasReport = kids.some((c) => c.id === 'stockManagementVoucherReportUnderStoreOps' || c.to === '/sub-system/stock-management-voucher-report');
      if (!hasReport) {
        kids.push({
          id: 'stockManagementVoucherReportUnderStoreOps',
          label: 'Stock Management Voucher Report',
          to: '/sub-system/stock-management-voucher-report',
          icon: 'AssessmentRounded',
          iconType: 'mui',
          navKey: 'stockMovements',
          order: 9,
          visible: true,
        });
      }
      return { ...item, children: kids };
    }

    if (item.id === 'subSystem' || item.label === 'Sub System') {
      let kids = Array.isArray(item.children) ? [...item.children] : [];

      // Avoid duplicate Stock Management Voucher / System under Sub System
      kids = kids.filter((c) => c.id !== 'subsystem_stock_management' && c.label !== 'Stock Management System' && c.id !== 'stockManagementVoucherReport');

      // 2. Ensure subsystem_sales_marketing exists with all 6 functional menus
      const targetSalesKids = [
        { id: 'subsystem_cash_sales', label: 'Cash Sales Voucher', to: '/sub-system/sales-marketing/cash-sales', icon: 'PaymentsRounded', iconType: 'mui', order: 1, visible: true },
        { id: 'subsystem_credit_sales', label: 'Credit Sales Voucher', to: '/sub-system/sales-marketing/credit-sales', icon: 'ReceiptLongRounded', iconType: 'mui', order: 2, visible: true },
        { id: 'subsystem_zeroing_voucher', label: 'Zeroing Voucher', to: '/sub-system/sales-marketing/zeroing-voucher', icon: 'RotateLeftRounded', iconType: 'mui', order: 3, visible: true },
        { id: 'subsystem_security_report', label: 'Security Report', to: '/sub-system/sales-marketing/security-report', icon: 'SecurityRounded', iconType: 'mui', order: 4, visible: true },
        { id: 'subsystem_sales_closing', label: 'Sales Closing', to: '/sub-system/sales-marketing/sales-closing', icon: 'FactCheckRounded', iconType: 'mui', order: 5, visible: true },
        { id: 'subsystem_sales_route_mapping', label: 'Sales Route Mapping', to: '/sub-system/sales-marketing/sales-route-mapping', icon: 'AltRouteRounded', iconType: 'mui', order: 6, visible: true },
      ];

      const salesGroupIdx = kids.findIndex((c) => c.id === 'subsystem_sales_marketing' || c.label === 'Sales and Marketing Management System');
      if (salesGroupIdx === -1) {
        kids.push({
          id: 'subsystem_sales_marketing',
          label: 'Sales and Marketing Management System',
          icon: 'PointOfSaleRounded',
          iconType: 'mui',
          isGroup: true,
          order: 2,
          visible: true,
          children: targetSalesKids,
        });
      } else {
        kids[salesGroupIdx] = {
          ...kids[salesGroupIdx],
          children: targetSalesKids,
        };
      }

      // 3. Remove direct loose items under Sub System so only sub-system groups are shown
      const cleanKids = kids.filter((c) => c.isGroup);

      return {
        ...item,
        isGroup: true,
        children: cleanKids,
      };
    }
    return item;
  });
};

const ThemeSidebarContext = createContext(null);

export const ThemeSidebarProvider = ({ children }) => {
  const { user } = useAuth();

  // Load initial theme from localStorage cache
  const [themeConfig, setThemeConfig] = useState(() => {
    try {
      const saved = localStorage.getItem('sharp_plus_theme_config');
      return saved ? { ...DEFAULT_THEME_CONFIG, ...JSON.parse(saved) } : DEFAULT_THEME_CONFIG;
    } catch {
      return DEFAULT_THEME_CONFIG;
    }
  });

  // Load initial sidebar items from localStorage cache
  const [sidebarConfig, setSidebarConfig] = useState(() => {
    try {
      const saved = localStorage.getItem('sharp_plus_sidebar_config');
      return saved ? sanitizeSidebarConfig(JSON.parse(saved)) : DEFAULT_SIDEBAR_CONFIG;
    } catch {
      return DEFAULT_SIDEBAR_CONFIG;
    }
  });

  // Module activation state (ON/OFF per system module)
  const [modulesEnabled, setModulesEnabled] = useState(() => {
    try {
      const saved = localStorage.getItem('sharp_plus_modules_enabled');
      return saved ? JSON.parse(saved) : DEFAULT_MODULES_ENABLED;
    } catch {
      return DEFAULT_MODULES_ENABLED;
    }
  });

  // Live preview states (in-memory edits in settings before saving)
  const [previewTheme, setPreviewTheme] = useState(null);
  const [previewSidebar, setPreviewSidebar] = useState(null);
  const [saving, setSaving] = useState(false);

  const activeTheme = previewTheme || themeConfig;
  const activeSidebar = previewSidebar || sidebarConfig;

  // Apply theme attributes and CSS variables to document root
  useEffect(() => {
    const root = document.documentElement;
    const theme = activeTheme.theme || 'nordic';
    const accent = activeTheme.accentColor || 'cyan';

    root.setAttribute('data-theme', theme);
    root.setAttribute('data-accent', accent);

    // Class toggling
    THEMES.forEach((t) => root.classList.remove(`theme-${t.id}`));
    root.classList.add(`theme-${theme}`);

    // If dark theme active, flag for high contrast
    const darkThemes = ['navy', 'blue', 'black', 'gray', 'emerald', 'purple', 'warm', 'teal', 'burgundy', 'glass', 'nordic', 'amber', 'cyberpunk', 'titanium'];
    if (darkThemes.includes(theme)) {
      root.classList.add('dark-theme-active');
    } else {
      root.classList.remove('dark-theme-active');
    }
  }, [activeTheme]);

  // Fetch from server on mount / user login
  const fetchSettings = useCallback(async () => {
    try {
      const res = await api.get('/settings');
      if (res.data?.themeConfig) {
        setThemeConfig(res.data.themeConfig);
        localStorage.setItem('sharp_plus_theme_config', JSON.stringify(res.data.themeConfig));
      }
      if (res.data?.sidebarConfig && Array.isArray(res.data.sidebarConfig) && res.data.sidebarConfig.length > 0) {
        const sanitized = sanitizeSidebarConfig(res.data.sidebarConfig);
        setSidebarConfig(sanitized);
        localStorage.setItem('sharp_plus_sidebar_config', JSON.stringify(sanitized));
      }
      if (res.data?.modulesEnabled && typeof res.data.modulesEnabled === 'object') {
        setModulesEnabled(res.data.modulesEnabled);
        localStorage.setItem('sharp_plus_modules_enabled', JSON.stringify(res.data.modulesEnabled));
      }
    } catch (err) {
      console.warn('[ThemeSidebar] Using cached or default configuration:', err.message);
    }
  }, []);

  useEffect(() => {
    if (user) {
      fetchSettings();
    } else {
      setPreviewTheme(null);
      setPreviewSidebar(null);
      setThemeConfig(DEFAULT_THEME_CONFIG);
      setSidebarConfig(DEFAULT_SIDEBAR_CONFIG);
      setModulesEnabled(DEFAULT_MODULES_ENABLED);
    }
  }, [user?._id, user?.company, fetchSettings]);

  // Real-time company-scoped synchronization for Theme, Sidebar and Module Licensing
  useEffect(() => {
    const activeCompanyId = user?.company ? String(user.company) : null;
    let bc = null;
    try {
      if (typeof window !== 'undefined' && 'BroadcastChannel' in window) {
        bc = new BroadcastChannel('sharp_plus_sync');
        bc.onmessage = (event) => {
          if (event.data?.type === 'SETTINGS_CHANGED' || event.data?.type === 'PERMISSIONS_CHANGED') {
            if (event.data?.companyId && activeCompanyId && String(event.data.companyId) !== activeCompanyId) {
              return;
            }
            fetchSettings();
          }
        };
      }
    } catch (e) { }

    const handleCustomSync = (e) => {
      const incomingCompanyId = e?.detail?.companyId || e?.detail?.company;
      if (incomingCompanyId && activeCompanyId && String(incomingCompanyId) !== activeCompanyId) {
        return;
      }
      if (e?.detail && (e.detail.themeConfig || e.detail.sidebarConfig || e.detail.modulesEnabled)) {
        if (e.detail.themeConfig) {
          setThemeConfig(e.detail.themeConfig);
          localStorage.setItem('sharp_plus_theme_config', JSON.stringify(e.detail.themeConfig));
        }
        if (Array.isArray(e.detail.sidebarConfig) && e.detail.sidebarConfig.length > 0) {
          const sanitized = sanitizeSidebarConfig(e.detail.sidebarConfig);
          setSidebarConfig(sanitized);
          localStorage.setItem('sharp_plus_sidebar_config', JSON.stringify(sanitized));
        }
        if (e.detail.modulesEnabled && typeof e.detail.modulesEnabled === 'object') {
          setModulesEnabled(e.detail.modulesEnabled);
          localStorage.setItem('sharp_plus_modules_enabled', JSON.stringify(e.detail.modulesEnabled));
        }
        return;
      }
      fetchSettings();
    };
    const handleDbChanged = (e) => {
      const coll = e?.detail?.collection;
      if (coll === 'settings' || coll === 'users' || coll === 'companies') {
        fetchSettings();
      }
    };

    window.addEventListener('settings:updated', handleCustomSync);
    window.addEventListener('db:changed', handleDbChanged);
    window.addEventListener('focus', handleCustomSync);

    return () => {
      if (bc) bc.close();
      window.removeEventListener('settings:updated', handleCustomSync);
      window.removeEventListener('db:changed', handleDbChanged);
      window.removeEventListener('focus', handleCustomSync);
    };
  }, [user?._id, user?.company, fetchSettings]);

  const broadcastCompanySettingsUpdate = (payloadData, targetCompanyId = null) => {
    const companyId =
      targetCompanyId ||
      payloadData?.companyId ||
      (typeof payloadData?.company === 'string' ? payloadData.company : payloadData?.company?._id) ||
      (user?.company ? String(user.company) : null);
    try {
      if (typeof window !== 'undefined' && 'BroadcastChannel' in window) {
        const bc = new BroadcastChannel('sharp_plus_sync');
        bc.postMessage({ type: 'SETTINGS_CHANGED', companyId, timestamp: Date.now() });
        bc.close();
      }
    } catch (e) { }
    window.dispatchEvent(new CustomEvent('settings:updated', { detail: { ...(payloadData || {}), companyId } }));
  };

  // Toggle a system module (salesMarketing, cashSales, creditSales, accounting, etc.) scoped to a company
  const toggleModule = async (moduleKeyOrPatch, enabled, targetCompanyId = null) => {
    try {
      const modulePatch =
        moduleKeyOrPatch && typeof moduleKeyOrPatch === 'object'
          ? moduleKeyOrPatch
          : { [moduleKeyOrPatch]: enabled };
      const payload = {
        modulesEnabled: modulePatch,
      };
      if (targetCompanyId) payload.companyId = targetCompanyId;
      const res = await api.put('/settings', payload);
      const isOwnCompany = !targetCompanyId || !user?.company || String(targetCompanyId) === String(user.company);
      const updatedModules = res.data?.modulesEnabled || { ...modulesEnabled, ...modulePatch };
      if (isOwnCompany) {
        setModulesEnabled(updatedModules);
        localStorage.setItem('sharp_plus_modules_enabled', JSON.stringify(updatedModules));
      }

      broadcastCompanySettingsUpdate(res.data, targetCompanyId);

      return { success: true, data: res.data };
    } catch (err) {
      console.error('[ThemeSidebar] Failed to toggle module:', err);
      return { success: false, error: err.response?.data?.message || err.message || 'Failed to update module status' };
    }
  };

  // Save changes to database (company-scoped and propagated immediately)
  const saveThemeAndSidebar = async (newTheme, newSidebar, targetCompanyId = null) => {
    setSaving(true);
    try {
      const payload = {};
      if (newTheme) payload.themeConfig = newTheme;
      if (newSidebar) payload.sidebarConfig = newSidebar;
      if (targetCompanyId) payload.companyId = targetCompanyId;

      const res = await api.put('/settings', payload);
      const isOwnCompany = !targetCompanyId || !user?.company || String(targetCompanyId) === String(user.company);

      if (isOwnCompany) {
        if (res.data?.themeConfig) {
          setThemeConfig(res.data.themeConfig);
          localStorage.setItem('sharp_plus_theme_config', JSON.stringify(res.data.themeConfig));
        } else if (newTheme) {
          setThemeConfig(newTheme);
          localStorage.setItem('sharp_plus_theme_config', JSON.stringify(newTheme));
        }

        if (res.data?.sidebarConfig) {
          setSidebarConfig(res.data.sidebarConfig);
          localStorage.setItem('sharp_plus_sidebar_config', JSON.stringify(res.data.sidebarConfig));
        } else if (newSidebar) {
          setSidebarConfig(newSidebar);
          localStorage.setItem('sharp_plus_sidebar_config', JSON.stringify(newSidebar));
        }
      }

      // Clear live preview once saved & propagate to active sessions of that company
      setPreviewTheme(null);
      setPreviewSidebar(null);
      broadcastCompanySettingsUpdate(res.data, targetCompanyId);
      return { success: true, data: res.data };
    } catch (err) {
      console.error('[ThemeSidebar] Error saving theme/sidebar:', err);
      return {
        success: false,
        error: err.response?.data?.message || err.message || 'Failed to save theme and sidebar settings'
      };
    } finally {
      setSaving(false);
    }
  };

  // Reset to default settings
  const resetToDefaults = async () => {
    return await saveThemeAndSidebar(DEFAULT_THEME_CONFIG, DEFAULT_SIDEBAR_CONFIG);
  };

  return (
    <ThemeSidebarContext.Provider
      value={{
        themeConfig,
        sidebarConfig,
        modulesEnabled,
        activeTheme,
        activeSidebar,
        previewTheme,
        previewSidebar,
        setPreviewTheme,
        setPreviewSidebar,
        saveThemeAndSidebar,
        resetToDefaults,
        toggleModule,
        saving,
        refreshSettings: fetchSettings,
      }}
    >
      {children}
    </ThemeSidebarContext.Provider>
  );
};

export const useThemeSidebar = () => {
  const ctx = useContext(ThemeSidebarContext);
  if (!ctx) {
    throw new Error('useThemeSidebar must be used within a ThemeSidebarProvider');
  }
  return ctx;
};
