import React, { useState, useMemo, useCallback, useEffect } from 'react';
import { NavLink, useLocation } from 'react-router-dom';
import { ChevronDown, Lock, Building2, X, ArrowRight, PanelLeftOpen, PanelLeftClose } from 'lucide-react';
import { useAuth } from '../../context/AuthContext';
import { useThemeSidebar } from '../../context/ThemeSidebarContext';
import { useLanguage } from '../../context/LanguageContext';
import MuiIconResolver from '../common/MuiIconResolver';

/* ── Avoided / Inactive Navigation Items ── */
const INACTIVE_AVOIDED_SIDEBAR_IDS = [
  'movements_disposal',
  'consumption',
  'report_disposal',
];

/* ── Held / Inactive Navigation Items ── */
const DEFAULT_HELD_SIDEBAR_IDS = [
  'report_inventory_count',
  'movements_all',
  'stock_requests',
];

const isAvoidedNavItem = (it) => {
  if (!it) return false;
  if (INACTIVE_AVOIDED_SIDEBAR_IDS.includes(it.id)) return true;
  if (it.to === '/transactions/disposal' || it.to === '/consumption' || it.to === '/reports/disposal') return true;
  if (it.id === 'subsystem_stock_management') return true;
  if (it.id === 'stockManagementVoucherReport' && (it.to === '/sub-system/stock-management-voucher-report' || !it.to)) return true;
  return false;
};

const isItemOnHold = (it) => {
  if (!it) return false;
  // Products is a core active catalogue module
  if (it.id === 'products' || it.navKey === 'products' || it.to === '/products') return false;
  if (it.onHold === true || it.disabled === true || it.status === 'on_hold' || it.status === 'inactive') return true;
  if (DEFAULT_HELD_SIDEBAR_IDS.includes(it.id)) return true;
  return false;
};

/* ── Fallback resolver to map legacy / custom sidebar items to Role Privilege module keys ── */
const resolveItemNavKey = (item) => {
  if (!item) return null;
  if (item.navKey) return item.navKey;
  if (item.id === 'sales_cash' || item.to === '/sales/cash' || item.id === 'subsystem_cash_sales') return 'cashSales';
  if (item.id === 'sales_credit' || item.to === '/sales/credit' || item.id === 'subsystem_credit_sales') return 'creditSales';
  if (
    item.id === 'subsystem_zeroing_voucher' ||
    item.id === 'subsystem_security_report' ||
    item.id === 'subsystem_sales_closing' ||
    item.id === 'subsystem_sales_route_mapping'
  ) return 'salesMarketing';
  if (item.id === 'stockManagementVoucherReport' || item.id === 'stockManagementVoucherReportUnderStoreOps') return 'stockMovements';
  if (item.id === 'movements_neg_adj' || item.id === 'movements_pos_adj' || item.id === 'movements_sales_import') return 'stockMovements';
  if (item.id === 'stock_requests' || item.to === '/stock-requests') return 'stockRequests';
  if (item.to === '/reports/inventory-count') return 'inventoryCount';
  if (item.id === 'movements_cash_grv' || item.id === 'movements_credit_grv') return 'purchases';
  if (item.id === 'materials' || item.to === '/materials') return 'items';
  if (item.id === 'products' || item.to === '/products') return 'products';
  if (item.id === 'employees' || item.to === '/employees') return 'staffAccounts';
  if (item.to === '/analytics') return 'analytics';
  if (item.id === 'reports' || item.to?.startsWith('/reports')) return 'reports';
  return item.id || null;
};

/* ── Section label ── */
const SectionLabel = ({ children, collapsed, isDark, showHeaders = true }) => {
  if (!showHeaders && !collapsed) {
    return <div className={`my-1.5 border-t ${isDark ? 'border-white/5' : 'border-slate-100'}`} />;
  }
  return collapsed ? (
    <div className={`my-2 border-t ${isDark ? 'border-slate-800' : 'border-slate-200'}`} />
  ) : (
    <p
      className={`px-3 pt-3 pb-1 text-[10px] font-bold uppercase tracking-wider select-none sidebar-section-label ${
        isDark ? 'text-slate-400' : 'text-slate-400'
      }`}
    >
      {children}
    </p>
  );
};

/* ── Collapsible Group Nav ── */
const DynamicCollapsibleNav = ({
  label,
  iconName,
  isOpen,
  isActive,
  onToggle,
  collapsed,
  isDark,
  badgeRadius,
  accentHex,
  children,
}) => {
  return (
    <div>
      <button
        type="button"
        onClick={onToggle}
        title={collapsed ? label : undefined}
        className={`group w-full flex items-center gap-2.5 px-2.5 py-2 text-sm font-semibold transition-all duration-150 rounded-xl sidebar-nav-link ${
          collapsed ? 'justify-center' : ''
        } ${
          isActive || isOpen
            ? isDark
              ? 'bg-white/10 text-white font-bold'
              : 'bg-slate-100 text-slate-900 font-bold'
            : isDark
            ? 'text-slate-300 hover:bg-white/5 hover:text-white'
            : 'text-slate-600 hover:bg-slate-50 hover:text-slate-900'
        }`}
      >
        <span
          className={`flex h-7 w-7 shrink-0 items-center justify-center transition-all ${badgeRadius} sidebar-icon-badge ${
            isActive || isOpen
              ? 'text-white shadow-xs'
              : isDark
              ? 'bg-white/10 text-slate-300 group-hover:bg-white/20 group-hover:text-white'
              : 'bg-slate-100 text-slate-500 group-hover:bg-slate-200/80 group-hover:text-slate-800'
          }`}
          style={
            isActive || isOpen
              ? { backgroundColor: accentHex || '#4f46e5', color: '#ffffff' }
              : undefined
          }
        >
          <MuiIconResolver name={iconName} size={15} />
        </span>

        {!collapsed && (
          <>
            <span className="flex-1 text-left text-[13px] font-semibold tracking-tight truncate">
              {label}
            </span>
            <span
              className={`transition-transform duration-200 ${isDark ? 'text-slate-400' : 'text-slate-400'} ${
                isOpen ? 'rotate-180' : ''
              }`}
            >
              <ChevronDown size={14} />
            </span>
          </>
        )}
      </button>

      {isOpen && !collapsed && (
        <div
          className={`mt-1 ml-4 pl-2 space-y-0.5 border-l-2 sidebar-divider ${
            isDark ? 'border-slate-800' : 'border-slate-200/80'
          }`}
        >
          {children}
        </div>
      )}
    </div>
  );
};

/* ── Dynamic Sidebar ── */
export default function Sidebar({ open, onClose, collapsed = true, onToggleCollapse }) {
  const { user, isDeveloper, canSeeNav, companyInfo, modulesEnabled: authModulesEnabled } = useAuth();
  const isDev = Boolean(isDeveloper || user?.role === 'developer');
  const { activeTheme, activeSidebar, modulesEnabled: themeModulesEnabled } = useThemeSidebar();
  const { t } = useLanguage();
  const modulesEnabled = themeModulesEnabled || authModulesEnabled;
  const location = useLocation();

  useEffect(() => {
    if (!collapsed) setFlyoutMenu(null);
  }, [collapsed]);

  const themeMode = activeTheme?.theme || 'white';
  const darkThemes = ['navy', 'blue', 'black', 'gray', 'emerald', 'purple', 'warm', 'teal', 'burgundy', 'glass', 'nordic', 'amber', 'cyberpunk', 'titanium'];
  const isDark = darkThemes.includes(themeMode);

  // Badge shape radius
  const badgeRadius = useMemo(() => {
    switch (activeTheme?.iconBadgeShape) {
      case 'circle':
        return 'rounded-full';
      case 'rounded':
        return 'rounded-lg';
      case 'plain':
        return 'rounded-none bg-transparent';
      case 'squircle':
      default:
        return 'rounded-xl';
    }
  }, [activeTheme?.iconBadgeShape]);

  // Accent color mapping
  const accentHex = useMemo(() => {
    switch (activeTheme?.accentColor) {
      case 'blue':
        return '#2563eb';
      case 'emerald':
        return '#059669';
      case 'amber':
        return '#d97706';
      case 'purple':
        return '#7c3aed';
      case 'cyan':
        return '#0891b2';
      case 'rose':
        return '#e11d48';
      case 'indigo':
      default:
        return '#4f46e5';
    }
  }, [activeTheme?.accentColor]);

  // Sidebar Width class
  const sidebarWidthClass = useMemo(() => {
    if (collapsed) return 'w-[72px]';
    switch (activeTheme?.sidebarWidth) {
      case 'compact':
        return 'w-60';
      case 'wide':
        return 'w-72';
      case 'extra':
        return 'w-[312px]';
      case 'normal':
      default:
        return 'w-[264px]';
    }
  }, [collapsed, activeTheme?.sidebarWidth]);

  // Sidebar container style (standard, floating, rounded)
  const sidebarStyleClass = useMemo(() => {
    if (activeTheme?.sidebarStyle === 'floating') return 'sidebar-style-floating';
    if (activeTheme?.sidebarStyle === 'rounded') return 'sidebar-style-rounded';
    return '';
  }, [activeTheme?.sidebarStyle]);

  // Menu item spacing
  const spacingClass = useMemo(() => {
    switch (activeTheme?.menuSpacing) {
      case 'compact':
        return 'py-1.5 px-2';
      case 'spacious':
        return 'py-2.5 px-3';
      case 'comfortable':
      default:
        return 'py-2 px-2.5';
    }
  }, [activeTheme?.menuSpacing]);

  // Dynamic icon size
  const resolvedIconSize = useMemo(() => {
    switch (activeTheme?.iconSize) {
      case 'small':
        return 14;
      case 'large':
        return 19;
      case 'xlarge':
        return 21;
      case 'medium':
      default:
        return 16;
    }
  }, [activeTheme?.iconSize]);

  // Colorful icon accent helper
  const getItemAccent = (item) => {
    if (!activeTheme?.colorfulIcons) return accentHex;
    const sec = (item.section || 'main').toLowerCase();
    if (item.id === 'dashboard') return '#2563eb';
    if (item.id === 'analytics') return '#059669';
    if (sec === 'operations') return '#d97706';
    if (sec === 'admin') return '#7c3aed';
    return accentHex;
  };

  // Accordion state (top-level and sub-level)
  const [openMenu, setOpenMenu] = useState(null);
  const [openSubMenu, setOpenSubMenu] = useState(null);

  // Floating Expandable Submenu Flyout for Collapsed Sidebar Mode
  const [flyoutMenu, setFlyoutMenu] = useState(null);
  const flyoutRef = React.useRef(null);
  const flyoutTimeoutRef = React.useRef(null);

  const calculateFlyoutPos = useCallback((triggerEl, items = []) => {
    if (!triggerEl) return { top: 80, left: 74 };
    const rect = triggerEl.getBoundingClientRect();
    const count = items?.length || 1;
    const approxHeight = Math.min(window.innerHeight - 30, Math.max(100, count * 42 + 70));
    const top = Math.max(12, Math.min(rect.top, window.innerHeight - approxHeight - 16));
    const left = Math.round(rect.right + 6);
    return { top, left };
  }, []);

  const handleOpenFlyout = useCallback((e, group, items = [], color = null, directTo = null) => {
    if (!collapsed) return;
    if (flyoutTimeoutRef.current) clearTimeout(flyoutTimeoutRef.current);
    const pos = calculateFlyoutPos(e.currentTarget, items);
    setFlyoutMenu({
      id: group.id,
      label: group.label,
      icon: group.icon,
      color,
      items: items || [],
      to: directTo || group.to,
      top: pos.top,
      left: pos.left,
    });
  }, [collapsed, calculateFlyoutPos]);

  const handleToggleFlyout = useCallback((e, group, items = [], color = null, directTo = null) => {
    if (!collapsed) return;
    if (flyoutTimeoutRef.current) clearTimeout(flyoutTimeoutRef.current);
    if (flyoutMenu?.id === group.id) {
      setFlyoutMenu(null);
    } else {
      const pos = calculateFlyoutPos(e.currentTarget, items);
      setFlyoutMenu({
        id: group.id,
        label: group.label,
        icon: group.icon,
        color,
        items: items || [],
        to: directTo || group.to,
        top: pos.top,
        left: pos.left,
      });
    }
  }, [collapsed, flyoutMenu?.id, calculateFlyoutPos]);

  const handleScheduleCloseFlyout = useCallback(() => {
    if (flyoutTimeoutRef.current) clearTimeout(flyoutTimeoutRef.current);
    flyoutTimeoutRef.current = setTimeout(() => {
      setFlyoutMenu(null);
    }, 350);
  }, []);

  const handleCancelCloseFlyout = useCallback(() => {
    if (flyoutTimeoutRef.current) clearTimeout(flyoutTimeoutRef.current);
  }, []);

  // Close flyout on outside click or Escape key
  React.useEffect(() => {
    const handleClickOutside = (e) => {
      if (flyoutRef.current && !flyoutRef.current.contains(e.target)) {
        setFlyoutMenu(null);
      }
    };
    const handleKeyDown = (e) => {
      if (e.key === 'Escape') setFlyoutMenu(null);
    };
    if (flyoutMenu) {
      document.addEventListener('mousedown', handleClickOutside);
      document.addEventListener('keydown', handleKeyDown);
    }
    return () => {
      document.removeEventListener('mousedown', handleClickOutside);
      document.removeEventListener('keydown', handleKeyDown);
      if (flyoutTimeoutRef.current) clearTimeout(flyoutTimeoutRef.current);
    };
  }, [flyoutMenu]);

  // When uncollapsing sidebar, automatically close any active flyout
  React.useEffect(() => {
    if (!collapsed) setFlyoutMenu(null);
  }, [collapsed]);

  // Auto-detect which group is active on initial load or route change
  React.useEffect(() => {
    const currentPath = location.pathname;
    const matchingGroup = activeSidebar.find(
      (item) =>
        item.isGroup &&
        item.children?.some(
          (c) =>
            currentPath === c.to ||
            (c.to !== '/' && currentPath.startsWith(c.to)) ||
            (c.isGroup && c.children?.some(sc => currentPath === sc.to || (sc.to !== '/' && currentPath.startsWith(sc.to))))
        )
    );
    if (matchingGroup) {
      setOpenMenu(matchingGroup.id);
      const matchingSub = matchingGroup.children?.find(
        (c) => c.isGroup && c.children?.some(sc => currentPath === sc.to || (sc.to !== '/' && currentPath.startsWith(sc.to)))
      );
      if (matchingSub) {
        setOpenSubMenu(matchingSub.id);
      }
    }
  }, [location.pathname, activeSidebar]);

  const toggleMenu = (key) => setOpenMenu((prev) => (prev === key ? null : key));
  const toggleSubMenu = (key) => setOpenSubMenu((prev) => (prev === key ? null : key));

  // Sort top-level items by order
  const sortedSidebar = useMemo(() => {
    return [...(activeSidebar || [])].sort((a, b) => (a.order || 0) - (b.order || 0));
  }, [activeSidebar]);

  // Helper to test if a leaf nav item or group is allowed for current user based on Role Privileges and Company Module Activation
  const canDisplayItem = useCallback((item) => {
    if (!item) return false;
    if (isAvoidedNavItem(item)) return false;
    if (item.visible === false) return false;

    // For groups, verify if the parent group itself is permitted AND at least one leaf child is displayable
    if (item.isGroup) {
      const groupKey = item.id || item.navKey;
      if (groupKey && !canSeeNav(groupKey)) {
        return false;
      }
      return (item.children || []).some((kid) => {
        if (kid.isGroup) {
          return (kid.children || []).some(sub => canDisplayItem(sub));
        }
        return canDisplayItem(kid);
      });
    }

    // STRICT REQUIREMENT: Hide ERP Integrations from all roles except System Developer and System Admin
    if (item.id === 'erpIntegrations' || item.to === '/erp-integrations') {
      return user?.role === 'developer' || user?.role === 'admin';
    }

    // STRICT REQUIREMENT: Hide all on-hold sidebar buttons from other users rather than System Developer side only!
    if (!isDev && isItemOnHold(item)) {
      return false;
    }

    // Company-level Sales & Marketing gate: Owner must have enabled it for company users to see it
    const isSales =
      item.id === 'salesMarketing' ||
      item.navKey === 'salesMarketing' ||
      item.navKey === 'cashSales' ||
      item.navKey === 'creditSales' ||
      item.id === 'sales_cash' ||
      item.id === 'sales_credit' ||
      (typeof item.to === 'string' && (item.to.startsWith('/sales') || item.to === '/sales-import'));

    // Centralized Module Gates: When disabled by System Owner/Developer, completely hide from non-developers
    if (!isDev && modulesEnabled) {
      if (modulesEnabled.dashboard === false && (item.id === 'dashboard' || item.to === '/')) return false;
      if (modulesEnabled.items === false && (item.id === 'items' || item.id === 'products' || item.id === 'allIds' || item.id === 'raw_materials' || item.to === '/items' || item.to === '/products' || item.to === '/materials')) return false;
      if (modulesEnabled.stockMovements === false && (item.id === 'stockMovements' || item.id === 'stock_movements' || item.to?.startsWith('/transactions/transfer') || item.to === '/stock-movements')) return false;
      if (modulesEnabled.stockRequests === false && (item.id === 'stockRequests' || item.id === 'stock_requests' || item.to === '/stock-requests')) return false;
      if (modulesEnabled.salesMarketing === false && isSales) return false;
      if (modulesEnabled.purchases === false && (item.id === 'purchases' || item.id === 'movements_cash_grv' || item.id === 'movements_credit_grv' || item.id === 'suppliers' || item.to?.includes('grv') || item.to === '/suppliers')) return false;
      if (modulesEnabled.adjustments === false && (item.id === 'adjustments' || item.to?.includes('adjustment'))) return false;
      if (modulesEnabled.accounting === false && (item.id === 'accounting' || item.id === 'analytics' || item.id === 'finance' || item.to === '/analytics' || item.to === '/finance')) return false;
      if (modulesEnabled.reports === false && (item.id === 'reports' || item.to?.startsWith('/reports'))) return false;
      if (modulesEnabled.staff === false && (item.id === 'staff' || item.id === 'staffAccounts' || item.to?.startsWith('/staff'))) return false;
    }

    const resolvedKey = resolveItemNavKey(item);
    if (resolvedKey && canSeeNav(resolvedKey)) return true;
    if (item.navKey && canSeeNav(item.navKey)) return true;
    if (item.id && canSeeNav(item.id)) return true;
    if (resolvedKey && !canSeeNav(resolvedKey)) return false;
    if (item.id && !canSeeNav(item.id)) return false;
    if (item.navKey && !canSeeNav(item.navKey)) return false;
    return true;
  }, [canSeeNav, isDev, modulesEnabled]);

  // Group items by section — respect modulesEnabled and role privileges
  const sections = useMemo(() => {
    const main = [];
    const operations = [];
    const admin = [];

    sortedSidebar.forEach((item) => {
      // If group, verify parent menu is enabled, has at least one accessible child, and render ONLY permitted submenus
      if (item.isGroup) {
        const groupKey = item.id || item.navKey;
        if (groupKey && !canSeeNav(groupKey)) return;

        const visibleKids = (item.children || []).map((kid) => {
          if (kid.isGroup) {
            const subKey = kid.id || kid.navKey;
            if (subKey && !canSeeNav(subKey)) return null;
            const subKids = (kid.children || []).filter(canDisplayItem);
            return subKids.length > 0 ? { ...kid, children: subKids } : null;
          }
          return canDisplayItem(kid) ? kid : null;
        }).filter(Boolean);

        // Parent menu should automatically become OFF when all its children are disabled
        if (visibleKids.length === 0) return;
        const cloned = { ...item, children: visibleKids };

        // If salesMarketing module is disabled, hide the salesMarketing sidebar section
        if (cloned.id === 'salesMarketing' || cloned.navKey === 'salesMarketing') {
          if (modulesEnabled?.salesMarketing === false && !isDev) return;
        }

        const sec = (cloned.section || 'main').toLowerCase();
        if (sec === 'operations') operations.push(cloned);
        else if (sec === 'admin') admin.push(cloned);
        else main.push(cloned);
        return;
      }

      if (!canDisplayItem(item)) return;

      const sec = (item.section || 'main').toLowerCase();
      if (sec === 'operations') operations.push(item);
      else if (sec === 'admin') admin.push(item);
      else main.push(item);
    });

    return { main, operations, admin };
  }, [sortedSidebar, canDisplayItem, modulesEnabled, isDev]);

  // Check if a group currently has an active child (including nested sub-groups)
  const isGroupActive = (item) => {
    if (!item.children) return false;
    return item.children.some(
      (c) =>
        (!isItemOnHold(c) && (
          location.pathname === c.to ||
          (c.to !== '/' && location.pathname.startsWith(c.to))
        )) ||
        (c.isGroup && c.children?.some(sc => !isItemOnHold(sc) && (
          location.pathname === sc.to ||
          (sc.to !== '/' && location.pathname.startsWith(sc.to))
        )))
    );
  };

  // NavLink styling generator
  const getLinkClasses = (isActive) => {
    const base = `group flex items-center gap-2.5 rounded-xl ${spacingClass} font-semibold transition-all duration-150 sidebar-nav-link ${
      collapsed ? 'justify-center' : ''
    }`;

    if (isActive) {
      if (isDark) {
        return `${base} bg-white/15 text-white font-bold active-link shadow-xs`;
      }
      return `${base} bg-indigo-50 text-indigo-700 font-bold border border-indigo-100/80 active-link shadow-xs`;
    }

    if (isDark) {
      return `${base} text-slate-300 hover:bg-white/5 hover:text-white font-medium`;
    }
    return `${base} text-slate-600 hover:bg-slate-50 hover:text-slate-900 font-medium`;
  };

  // Icon Badge styling generator
  const getIconBadgeClasses = (isActive) => {
    const base = `flex h-7 w-7 shrink-0 items-center justify-center transition-all ${badgeRadius} sidebar-icon-badge`;

    if (isActive) {
      return `${base} text-white shadow-xs active-badge`;
    }

    if (isDark) {
      return `${base} bg-white/10 text-slate-300 group-hover:bg-white/20 group-hover:text-white`;
    }
    return `${base} bg-slate-100 text-slate-500 group-hover:bg-slate-200/80 group-hover:text-slate-800`;
  };

  // Render a single leaf navigation link
  const renderNavLink = (item) => {
    const isHeld = isItemOnHold(item);
    const itemColor = getItemAccent(item);

    if (isHeld) {
      if (!isDev) return null;
      if (collapsed) {
        return (
          <div
            key={item.id}
            className="relative"
            onMouseEnter={(e) => handleOpenFlyout(e, { ...item, label: `${item.label} (On Hold)` }, [], itemColor, null)}
            onMouseLeave={handleScheduleCloseFlyout}
          >
            <div
              className={`w-full flex items-center justify-center rounded-xl ${spacingClass} text-xs select-none cursor-not-allowed opacity-50 ${
                isDark ? 'text-slate-400 bg-white/[0.02]' : 'text-slate-400 bg-slate-100/50'
              }`}
              onClick={(e) => {
                e.preventDefault();
                e.stopPropagation();
              }}
            >
              <span className={getIconBadgeClasses(false)}>
                <MuiIconResolver name={item.icon} size={resolvedIconSize} />
              </span>
            </div>
          </div>
        );
      }
      return (
        <div
          key={item.id}
          title={`${item.label} — Feature on hold / Developer view`}
          className={`group flex items-center justify-between gap-2.5 rounded-xl ${spacingClass} text-xs select-none cursor-not-allowed opacity-50 transition-all ${
            isDark ? 'text-slate-400 bg-white/[0.02]' : 'text-slate-400 bg-slate-100/50'
          }`}
          onClick={(e) => {
            e.preventDefault();
            e.stopPropagation();
          }}
        >
          <span className={getIconBadgeClasses(false)}>
            <MuiIconResolver name={item.icon} size={resolvedIconSize} />
          </span>
          <span className="text-[13px] tracking-tight truncate flex-1 font-semibold">
            {item.label}
          </span>
          <span className="shrink-0 text-[9px] font-bold uppercase tracking-wider px-1.5 py-0.5 rounded bg-amber-500/15 text-amber-500 border border-amber-500/25">
            Hold
          </span>
        </div>
      );
    }

    if (collapsed) {
      const isFlyoutOpen = flyoutMenu?.id === item.id;
      return (
        <div
          key={item.id}
          className="relative"
          onMouseEnter={(e) => handleOpenFlyout(e, item, [], itemColor, item.to)}
          onMouseLeave={handleScheduleCloseFlyout}
        >
          <NavLink
            to={item.to}
            end={Boolean(item.exact)}
            onClick={() => {
              setFlyoutMenu(null);
              onClose();
            }}
            className={({ isActive }) =>
              `w-full ${getLinkClasses(isFlyoutOpen || isActive)} ${
                isFlyoutOpen
                  ? isDark
                    ? 'bg-white/20 text-white font-bold ring-2 ring-indigo-500/50'
                    : 'bg-indigo-100 text-indigo-800 font-bold ring-2 ring-indigo-500/30'
                  : ''
              }`
            }
          >
            {({ isActive }) => (
              <span
                className={getIconBadgeClasses(isFlyoutOpen || isActive)}
                style={isFlyoutOpen || isActive ? { backgroundColor: itemColor, color: '#ffffff' } : undefined}
              >
                <MuiIconResolver name={item.icon} size={resolvedIconSize} />
              </span>
            )}
          </NavLink>
        </div>
      );
    }

    return (
      <NavLink
        key={item.id}
        to={item.to}
        end={Boolean(item.exact)}
        onClick={onClose}
        title={collapsed ? t(item.label) : undefined}
        className={({ isActive }) => getLinkClasses(isActive)}
      >
        {({ isActive }) => (
          <>
            <span
              className={getIconBadgeClasses(isActive)}
              style={isActive ? { backgroundColor: itemColor, color: '#ffffff' } : undefined}
            >
              <MuiIconResolver name={item.icon} size={resolvedIconSize} />
            </span>
            {!collapsed && (
              <span className="text-[13px] tracking-tight truncate flex-1">
                {t(item.label)}
              </span>
            )}
            {isActive && !collapsed && (
              <span
                className="ml-auto h-1.5 w-1.5 rounded-full shrink-0"
                style={{ backgroundColor: itemColor }}
              />
            )}
          </>
        )}
      </NavLink>
    );
  };

  // Render a collapsible folder with sub-items
  const renderGroup = (group) => {
    const active = isGroupActive(group);
    const isOpen = openMenu === group.id;
    const groupColor = getItemAccent(group);
    const rawKids = (group.id === 'subSystem' || group.id === 'subsystem')
      ? (group.children || []).filter((c) => c.id !== 'subsystem_stock_management' && c.label !== 'Stock Management System' && c.id !== 'stockManagementVoucherReport')
      : (group.children || []);
    const visibleChildren = rawKids
      .filter(canDisplayItem)
      .sort((a, b) => (a.order || 0) - (b.order || 0));

    if (visibleChildren.length === 0) return null;

    if (collapsed) {
      const isFlyoutOpen = flyoutMenu?.id === group.id;
      return (
        <div
          key={group.id}
          className="relative"
          onMouseEnter={(e) => handleOpenFlyout(e, group, visibleChildren, groupColor)}
          onMouseLeave={handleScheduleCloseFlyout}
        >
          <button
            type="button"
            onClick={(e) => handleToggleFlyout(e, group, visibleChildren, groupColor)}
            title={t(group.label)}
            className={`w-full ${getLinkClasses(isFlyoutOpen || active)} ${
              isFlyoutOpen
                ? isDark
                  ? 'bg-white/20 text-white font-bold ring-2 ring-indigo-500/50'
                  : 'bg-indigo-100 text-indigo-800 font-bold ring-2 ring-indigo-500/30'
                : ''
            }`}
          >
            <span
              className={getIconBadgeClasses(isFlyoutOpen || active)}
              style={isFlyoutOpen || active ? { backgroundColor: groupColor, color: '#ffffff' } : undefined}
            >
              <MuiIconResolver name={group.icon} size={resolvedIconSize} />
            </span>
          </button>
        </div>
      );
    }

    return (
      <DynamicCollapsibleNav
        key={group.id}
        label={t(group.label)}
        iconName={group.icon}
        isOpen={isOpen}
        isActive={active}
        onToggle={() => toggleMenu(group.id)}
        collapsed={collapsed}
        isDark={isDark}
        badgeRadius={badgeRadius}
        accentHex={groupColor}
      >
        {visibleChildren.map((sub) => {
          // Render Nested Sub-Accordion (e.g. Subsystems -> Sales and Marketing Management System)
          if (sub.isGroup && sub.children?.length > 0) {
            const visibleKids = sub.children.filter(canDisplayItem);
            if (visibleKids.length === 0) return null;
            const isSubActive = visibleKids.some(
              (c) => location.pathname === c.to || (c.to !== '/' && location.pathname.startsWith(c.to))
            );
            const isSubOpen = openSubMenu === sub.id || isSubActive;

            return (
              <div key={sub.id} className="mt-1 space-y-0.5">
                <button
                  type="button"
                  onClick={() => toggleSubMenu(sub.id)}
                  className={`w-full flex items-center justify-between gap-2 px-2.5 py-1.5 rounded-lg text-xs font-semibold transition ${
                    isSubActive
                      ? isDark
                        ? 'bg-white/10 text-white font-bold'
                        : 'bg-indigo-50/90 text-indigo-900 font-bold'
                      : isDark
                      ? 'text-slate-300 hover:bg-white/5 hover:text-white'
                      : 'text-slate-700 hover:bg-slate-100 hover:text-slate-900'
                  }`}
                >
                  <div className="flex items-center gap-2 min-w-0">
                    <span
                      className={`h-1.5 w-1.5 rounded-full transition-colors shrink-0 ${
                        isSubActive ? 'bg-indigo-500' : isDark ? 'bg-slate-600' : 'bg-slate-300'
                      }`}
                    />
                    <MuiIconResolver name={sub.icon} size={Math.max(12, resolvedIconSize - 3)} className="shrink-0 text-slate-400" />
                    <span className="truncate">{t(sub.label)}</span>
                  </div>
                  <ChevronDown
                    size={12}
                    className={`transition-transform duration-200 text-slate-400 shrink-0 ${isSubOpen ? 'rotate-180' : ''}`}
                  />
                </button>
                {isSubOpen && (
                  <div className={`ml-3.5 pl-2 space-y-0.5 border-l-2 ${isDark ? 'border-slate-800' : 'border-slate-200/80'}`}>
                    {visibleKids.map((kid) => (
                      <NavLink
                        key={kid.id}
                        to={kid.to}
                        end={Boolean(kid.exact)}
                        onClick={onClose}
                        className={({ isActive }) =>
                          `group flex items-center gap-2 rounded-lg px-2.5 py-1.5 text-xs transition-all duration-150 ${
                            isActive
                              ? isDark
                                ? 'bg-white/15 text-white font-bold'
                                : 'bg-indigo-50 text-indigo-700 font-bold'
                              : isDark
                              ? 'text-slate-400 hover:bg-white/5 hover:text-white font-medium'
                              : 'text-slate-500 hover:bg-slate-100/70 hover:text-slate-900 font-medium'
                          }`
                        }
                      >
                        {({ isActive }) => (
                          <>
                            <span
                              className={`h-1.5 w-1.5 rounded-full transition-colors shrink-0 ${
                                isActive ? 'bg-indigo-500' : isDark ? 'bg-slate-600' : 'bg-slate-300'
                              }`}
                              style={isActive ? { backgroundColor: groupColor } : undefined}
                            />
                            <MuiIconResolver name={kid.icon} size={Math.max(11, resolvedIconSize - 4)} className="shrink-0" />
                            <span className="truncate">{t(kid.label)}</span>
                          </>
                        )}
                      </NavLink>
                    ))}
                  </div>
                )}
              </div>
            );
          }

          const isHeld = isItemOnHold(sub);

          if (isHeld) {
            if (!isDev) return null;
            return (
              <NavLink
                key={sub.id}
                to={sub.to}
                end={Boolean(sub.exact)}
                onClick={onClose}
                title={`${sub.label} — Feature on hold (Visible to System Developer / Owner only)`}
                className={({ isActive }) =>
                  `group flex items-center justify-between gap-2 rounded-lg px-2.5 py-1.5 text-xs transition-all duration-150 ${
                    isActive
                      ? isDark
                        ? 'bg-amber-500/20 text-amber-300 font-bold border border-amber-500/30'
                        : 'bg-amber-50 text-amber-800 font-bold border border-amber-200'
                      : isDark
                      ? 'text-amber-400/90 hover:bg-white/5 hover:text-amber-300 font-medium'
                      : 'text-amber-800 hover:bg-amber-50/80 hover:text-amber-950 font-medium'
                  }`
                }
              >
                <div className="flex items-center gap-2 min-w-0">
                  <span className="h-1.5 w-1.5 rounded-full shrink-0 bg-amber-500" />
                  <MuiIconResolver
                    name={sub.icon}
                    size={Math.max(12, resolvedIconSize - 3)}
                    className="shrink-0 text-amber-500"
                  />
                  <span className="truncate">{t(sub.label)}</span>
                </div>
                <span className="shrink-0 text-[9px] font-bold uppercase tracking-wider px-1.5 py-0.5 rounded bg-amber-500/20 text-amber-600 dark:text-amber-400 border border-amber-500/30">
                  Hold
                </span>
              </NavLink>
            );
          }

          return (
            <NavLink
              key={sub.id}
              to={sub.to}
              end={Boolean(sub.exact)}
              onClick={onClose}
              className={({ isActive }) =>
                `group flex items-center gap-2.5 rounded-lg px-2.5 py-1.5 text-xs transition-all duration-150 sidebar-nav-link ${
                  isActive
                    ? isDark
                      ? 'bg-white/15 text-white font-bold'
                      : 'bg-indigo-50 text-indigo-700 font-bold'
                    : isDark
                    ? 'text-slate-400 hover:bg-white/5 hover:text-white font-medium'
                    : 'text-slate-500 hover:bg-slate-100/70 hover:text-slate-900 font-medium'
                }`
              }
            >
              {({ isActive }) => (
                <>
                  <span
                    className={`h-1.5 w-1.5 rounded-full transition-colors shrink-0 ${
                      isActive
                        ? 'bg-indigo-500'
                        : isDark
                        ? 'bg-slate-600 group-hover:bg-slate-400'
                        : 'bg-slate-300 group-hover:bg-indigo-500'
                    }`}
                    style={isActive ? { backgroundColor: groupColor } : undefined}
                  />
                  <MuiIconResolver name={sub.icon} size={Math.max(12, resolvedIconSize - 3)} className="shrink-0" />
                  <span className="truncate">{t(sub.label)}</span>
                </>
              )}
            </NavLink>
          );
        })}
      </DynamicCollapsibleNav>
    );
  };

  return (
    <>
      {open && (
        <div
          className="fixed inset-0 z-30 bg-slate-900/50 backdrop-blur-xs lg:hidden transition-opacity"
          onClick={onClose}
        />
      )}

      <aside
        className={`
          fixed z-40 flex h-full flex-col dynamic-themed-sidebar border-r
          transition-all duration-300 ease-in-out
          lg:static lg:translate-x-0
          ${open ? 'translate-x-0' : '-translate-x-full'}
          ${sidebarWidthClass}
          ${sidebarStyleClass}
        `}
      >
        {/* ── Brand Logo Header ── */}
        <div
          className={`flex items-center gap-2 py-4 border-b sidebar-divider ${
            isDark ? 'border-slate-800' : 'border-slate-100'
          } ${collapsed ? 'flex-col justify-center px-2' : 'justify-between px-4'}`}
        >
          <NavLink
            to="/"
            onClick={onClose}
            className="flex items-center gap-3 hover:opacity-90 transition-opacity min-w-0"
          >
            <img
              src={companyInfo?.companyLogo || '/logo.png'}
              alt={companyInfo?.companyName || 'Sharp Plus'}
              className="h-9 w-9 shrink-0 rounded-xl object-contain bg-white border border-slate-200 p-0.5 shadow-sm"
            />
            {!collapsed && (
              <div className="min-w-0">
                <p className="text-[14px] font-black leading-tight sidebar-brand-title tracking-tight truncate max-w-[155px]">
                  {companyInfo?.companyName || 'Sharp Plus'}
                </p>
                <p
                  className="text-[10px] sidebar-brand-sub mt-0.5 tracking-wide font-semibold uppercase truncate max-w-[155px]"
                  style={{ color: isDark ? '#38bdf8' : accentHex }}
                >
                  {companyInfo?.tradeName ? companyInfo.tradeName : 'Trading & Stock'}
                </p>
              </div>
            )}
          </NavLink>
          {typeof onToggleCollapse === 'function' && (
            <button
              type="button"
              onClick={onToggleCollapse}
              title={collapsed ? 'Expand sidebar' : 'Collapse sidebar'}
              className={`hidden lg:inline-flex items-center justify-center p-1.5 rounded-lg transition shrink-0 ${
                isDark
                  ? 'text-slate-400 hover:bg-white/10 hover:text-white'
                  : 'text-slate-500 hover:bg-slate-100 hover:text-slate-800'
              }`}
            >
              {collapsed ? <PanelLeftOpen size={16} /> : <PanelLeftClose size={16} />}
            </button>
          )}
        </div>

        {/* ── Nav Sections ── */}
        <nav className="relative flex-1 space-y-0.5 overflow-y-auto overflow-x-hidden px-2.5 py-2 scrollbar-thin scrollbar-track-transparent">
          {/* Main Section */}
          {sections.main.length > 0 && (
            <>
              <SectionLabel collapsed={collapsed} isDark={isDark} showHeaders={activeTheme?.showSectionHeaders !== false}>
                Main
              </SectionLabel>
              {sections.main.map((item) =>
                item.isGroup ? renderGroup(item) : renderNavLink(item)
              )}
            </>
          )}

          {/* Operations Section */}
          {sections.operations.length > 0 && (
            <>
              <SectionLabel collapsed={collapsed} isDark={isDark} showHeaders={activeTheme?.showSectionHeaders !== false}>
                Operations
              </SectionLabel>
              {sections.operations.map((item) =>
                item.isGroup ? renderGroup(item) : renderNavLink(item)
              )}
            </>
          )}

          {/* Developer Console (Exclusive to Developer Role) */}
          {user?.role === 'developer' && (
            <>
              <SectionLabel collapsed={collapsed} isDark={isDark} showHeaders={activeTheme?.showSectionHeaders !== false}>
                Platform Owner
              </SectionLabel>
              <div
                className="relative"
                onMouseEnter={(e) =>
                  handleOpenFlyout(
                    e,
                    { id: 'dev_console', label: 'Developer Console', icon: 'Building2' },
                    [],
                    '#2563eb',
                    '/developer-console'
                  )
                }
                onMouseLeave={handleScheduleCloseFlyout}
              >
                <NavLink
                  to="/developer-console"
                  onClick={() => {
                    setFlyoutMenu(null);
                    onClose();
                  }}
                  title={collapsed ? 'System Developer Console' : undefined}
                  className={({ isActive }) =>
                    `group flex items-center gap-2.5 rounded-xl px-2.5 py-2 text-sm font-semibold transition-all duration-150 ${
                      collapsed ? 'justify-center' : ''
                    } ${
                      isActive
                        ? 'bg-gradient-to-r from-blue-600 to-indigo-600 text-white font-extrabold shadow-md'
                        : isDark
                        ? 'bg-indigo-950/60 text-indigo-300 hover:bg-indigo-900/60 border border-indigo-800/40'
                        : 'bg-indigo-50/70 text-indigo-700 hover:bg-indigo-100 border border-indigo-200/80'
                    }`
                  }
                >
                  {({ isActive }) => (
                    <>
                      <span
                        className={`flex h-7 w-7 shrink-0 items-center justify-center ${badgeRadius} transition-all ${
                          isActive
                            ? 'bg-white/20 text-white'
                            : isDark
                            ? 'bg-indigo-900 text-indigo-200'
                            : 'bg-indigo-200/70 text-indigo-800'
                        }`}
                      >
                        <Building2 size={15} strokeWidth={2.5} />
                      </span>
                      {!collapsed && (
                        <div className="flex items-center gap-1.5 truncate">
                          <span className="text-[13px] font-bold">Developer Console</span>
                          <span className="px-1.5 py-0.5 rounded-full text-[9px] font-black bg-blue-700 text-white uppercase tracking-wider">
                            Owner
                          </span>
                        </div>
                      )}
                    </>
                  )}
                </NavLink>
              </div>
            </>
          )}

          {/* Admin & System Section */}
          {sections.admin.length > 0 && (
            <>
              <SectionLabel collapsed={collapsed} isDark={isDark} showHeaders={activeTheme?.showSectionHeaders !== false}>
                Admin &amp; System
              </SectionLabel>
              {sections.admin.map((item) =>
                item.isGroup ? renderGroup(item) : renderNavLink(item)
              )}
            </>
          )}
        </nav>

        {/* ── Footer Quick Icons ── */}
        <div
          className={`border-t sidebar-divider p-2.5 flex items-center ${
            collapsed ? 'justify-center' : 'justify-around'
          } ${isDark ? 'border-slate-800 text-slate-400' : 'border-slate-100 text-slate-400'}`}
        >
          <NavLink
            to="/settings?tab=sidebar"
            title="Sidebar & Theme Customization"
            className={`p-1.5 rounded-lg transition ${
              isDark ? 'hover:bg-white/10 hover:text-white' : 'hover:bg-slate-100 hover:text-slate-700'
            }`}
          >
            <MuiIconResolver name="TuneRounded" size={17} />
          </NavLink>
          <NavLink
            to="/settings"
            title="System Settings"
            className={`p-1.5 rounded-lg transition ${
              isDark ? 'hover:bg-white/10 hover:text-white' : 'hover:bg-slate-100 hover:text-slate-700'
            }`}
          >
            <MuiIconResolver name="SettingsRounded" size={17} />
          </NavLink>
          {!collapsed && (
            <>
              {isDev && (
                <div
                  title="Stock Issue & Request (On Hold - Developer Preview)"
                  className={`p-1.5 rounded-lg select-none cursor-not-allowed opacity-40 transition ${
                    isDark ? 'text-slate-500' : 'text-slate-400'
                  }`}
                  onClick={(e) => {
                    e.preventDefault();
                    e.stopPropagation();
                  }}
                >
                  <MuiIconResolver name="CallSplitRounded" size={17} />
                </div>
              )}
              <NavLink
                to="/settings?tab=security"
                title="Security & Passwords"
                className={`p-1.5 rounded-lg transition ${
                  isDark
                    ? 'hover:bg-white/10 hover:text-white'
                    : 'hover:bg-slate-100 hover:text-slate-700'
                }`}
              >
                <Lock size={15} />
              </NavLink>
            </>
          )}
        </div>
      </aside>

      {/* ── Collapsed Flyout Submenu Panel (Responsive interactive expandable submenu for collapsed sidebar) ── */}
      {collapsed && flyoutMenu && (
        <div
          ref={flyoutRef}
          className="fixed z-[60] flex flex-col rounded-2xl shadow-2xl border animate-in fade-in zoom-in-95 duration-150 select-none overflow-hidden before:absolute before:-left-3 before:top-0 before:bottom-0 before:w-3 before:content-['']"
          style={{
            left: `${flyoutMenu.left || 74}px`,
            top: `${flyoutMenu.top}px`,
            width: '280px',
            maxHeight: 'calc(100vh - 24px)',
            backgroundColor: isDark ? '#0f172a' : '#ffffff',
            borderColor: isDark ? 'rgba(51, 65, 85, 0.8)' : 'rgba(226, 232, 240, 0.9)',
            boxShadow: isDark
              ? '0 25px 50px -12px rgba(0, 0, 0, 0.8), 0 0 0 1px rgba(255, 255, 255, 0.08)'
              : '0 20px 45px -10px rgba(15, 23, 42, 0.18), 0 0 0 1px rgba(0, 0, 0, 0.05)',
          }}
          onMouseEnter={handleCancelCloseFlyout}
          onMouseLeave={handleScheduleCloseFlyout}
        >
          {/* Header */}
          <div
            className={`px-3.5 py-3 border-b flex items-center justify-between gap-2 ${
              isDark ? 'border-slate-800 bg-slate-900/90' : 'border-slate-100 bg-slate-50/90'
            }`}
          >
            <div className="flex items-center gap-2.5 min-w-0">
              <span
                className="flex h-7 w-7 shrink-0 items-center justify-center rounded-xl text-white shadow-xs"
                style={{ backgroundColor: flyoutMenu.color || accentHex }}
              >
                <MuiIconResolver name={flyoutMenu.icon} size={15} />
              </span>
              <div className="min-w-0">
                <h4 className={`text-xs font-black tracking-tight truncate ${isDark ? 'text-white' : 'text-slate-900'}`}>
                  {t(flyoutMenu.label)}
                </h4>
                <span className={`text-[10px] font-semibold tracking-wide ${isDark ? 'text-slate-400' : 'text-slate-500'}`}>
                  {flyoutMenu.items.length > 0
                    ? `${flyoutMenu.items.length} ${flyoutMenu.items.length === 1 ? 'sub-menu' : 'sub-menus'}`
                    : 'Quick Navigation'}
                </span>
              </div>
            </div>
            <button
              type="button"
              onClick={() => setFlyoutMenu(null)}
              className={`p-1 rounded-lg text-slate-400 hover:text-slate-600 transition ${
                isDark ? 'hover:bg-white/10' : 'hover:bg-slate-200/60'
              }`}
              title="Close sub-menu"
            >
              <X size={13} />
            </button>
          </div>

          {/* Body: Direct Action Card for leaf links, or List of Sub-menus */}
          {flyoutMenu.items.length === 0 ? (
            <div className="p-2">
              <NavLink
                to={flyoutMenu.to || '/'}
                end
                onClick={() => {
                  setFlyoutMenu(null);
                  onClose();
                }}
                className={`flex items-center justify-between gap-2 px-3.5 py-2.5 rounded-xl font-bold text-xs transition ${
                  isDark
                    ? 'bg-white/10 hover:bg-white/20 text-white shadow-xs'
                    : 'bg-indigo-50 hover:bg-indigo-100 text-indigo-700 border border-indigo-100 shadow-xs'
                }`}
              >
                <span>Open {t(flyoutMenu.label)}</span>
                <ArrowRight size={13} className="shrink-0" />
              </NavLink>
            </div>
          ) : (
            /* Submenu Item List */
            <div className="p-1.5 space-y-0.5 overflow-y-auto max-h-[calc(100vh-140px)] scrollbar-thin">
            {flyoutMenu.items.map((sub) => {
              // Nested Sub-Group (e.g. Sales and Marketing Management System under Sub System)
              if (sub.isGroup && sub.children?.length > 0) {
                const subKids = sub.children.filter(canDisplayItem);
                if (subKids.length === 0) return null;
                return (
                  <div key={sub.id} className="pt-1.5 pb-0.5 first:pt-0">
                    <div className="px-2 py-1 flex items-center gap-1.5 text-[10px] font-bold uppercase tracking-wider text-slate-400">
                      <MuiIconResolver name={sub.icon} size={12} className="text-slate-400" />
                      <span className="truncate">{t(sub.label)}</span>
                    </div>
                    <div className={`space-y-0.5 pl-1.5 border-l-2 ml-2 ${isDark ? 'border-slate-800' : 'border-slate-200/60'}`}>
                      {subKids.map((kid) => {
                        const isKidHeld = isItemOnHold(kid);
                        if (isKidHeld) {
                          if (!isDev) return null;
                          return (
                            <div
                              key={kid.id}
                              className="flex items-center justify-between gap-2 px-2.5 py-1.5 rounded-lg text-xs opacity-50 select-none cursor-not-allowed"
                            >
                              <span className="truncate">{t(kid.label)}</span>
                              <span className="text-[9px] font-bold px-1.5 py-0.5 rounded bg-amber-500/15 text-amber-500">Hold</span>
                            </div>
                          );
                        }
                        return (
                          <NavLink
                            key={kid.id}
                            to={kid.to}
                            end={Boolean(kid.exact)}
                            onClick={() => {
                              setFlyoutMenu(null);
                              onClose();
                            }}
                            className={({ isActive }) =>
                              `group flex items-center gap-2 rounded-lg px-2.5 py-1.5 text-xs font-medium transition ${
                                isActive
                                  ? isDark
                                    ? 'bg-white/15 text-white font-bold'
                                    : 'bg-indigo-50 text-indigo-700 font-bold'
                                  : isDark
                                  ? 'text-slate-300 hover:bg-white/10 hover:text-white'
                                  : 'text-slate-600 hover:bg-slate-100 hover:text-slate-900'
                              }`
                            }
                          >
                            {({ isActive }) => (
                              <>
                                <span
                                  className={`h-1.5 w-1.5 rounded-full shrink-0 transition-colors ${
                                    isActive ? 'bg-indigo-500' : isDark ? 'bg-slate-600' : 'bg-slate-300'
                                  }`}
                                />
                                <MuiIconResolver name={kid.icon} size={13} className="shrink-0 text-slate-400 group-hover:text-slate-600" />
                                <span className="truncate flex-1">{t(kid.label)}</span>
                              </>
                            )}
                          </NavLink>
                        );
                      })}
                    </div>
                  </div>
                );
              }

              // Standard Leaf Sub-Item
              const isHeld = isItemOnHold(sub);
              if (isHeld) {
                if (!isDev) return null;
                return (
                  <div
                    key={sub.id}
                    className="flex items-center justify-between gap-2 px-3 py-2 rounded-xl text-xs opacity-50 select-none cursor-not-allowed"
                  >
                    <div className="flex items-center gap-2 min-w-0">
                      <MuiIconResolver name={sub.icon} size={14} className="text-slate-400 shrink-0" />
                      <span className="truncate">{t(sub.label)}</span>
                    </div>
                    <span className="text-[9px] font-bold px-1.5 py-0.5 rounded bg-amber-500/15 text-amber-500">Hold</span>
                  </div>
                );
              }

              return (
                <NavLink
                  key={sub.id}
                  to={sub.to}
                  end={Boolean(sub.exact)}
                  onClick={() => {
                    setFlyoutMenu(null);
                    onClose();
                  }}
                  className={({ isActive }) =>
                    `group flex items-center gap-2.5 px-3 py-2 rounded-xl text-xs font-semibold transition-all duration-150 ${
                      isActive
                        ? isDark
                          ? 'bg-white/15 text-white font-bold shadow-xs'
                          : 'bg-indigo-50 text-indigo-700 font-bold border border-indigo-100/80 shadow-xs'
                        : isDark
                        ? 'text-slate-300 hover:bg-white/10 hover:text-white font-medium'
                        : 'text-slate-700 hover:bg-slate-100/80 hover:text-slate-900 font-medium'
                    }`
                  }
                >
                  {({ isActive }) => (
                    <>
                      <span
                        className={`flex h-6 w-6 shrink-0 items-center justify-center rounded-lg transition-all ${
                          isActive
                            ? 'text-white shadow-xs'
                            : isDark
                            ? 'bg-white/10 text-slate-300 group-hover:bg-white/20 group-hover:text-white'
                            : 'bg-slate-100 text-slate-500 group-hover:bg-slate-200/80 group-hover:text-slate-800'
                        }`}
                        style={isActive ? { backgroundColor: flyoutMenu.color || accentHex, color: '#ffffff' } : undefined}
                      >
                        <MuiIconResolver name={sub.icon} size={13} />
                      </span>
                      <span className="truncate flex-1 tracking-tight">{t(sub.label)}</span>
                      {isActive && (
                        <span
                          className="h-1.5 w-1.5 rounded-full shrink-0"
                          style={{ backgroundColor: flyoutMenu.color || accentHex }}
                        />
                      )}
                    </>
                  )}
                </NavLink>
              );
            })}
          </div>
        )}
      </div>
    )}
    </>
  );
}
