import React from 'react';
import { useAuth } from '../context/AuthContext';
import { useThemeSidebar } from '../context/ThemeSidebarContext';
import ComingSoonNotice from './common/ComingSoonNotice';

/**
 * ModuleGuard wraps routes that belong to a specific module.
 * If the module is disabled by the System Owner/Developer, it shows a blocked screen.
 * The developer role always bypasses module gates.
 *
 * @param {string} moduleKey - 'salesMarketing' | 'accounting'
 * @param {ReactNode} children
 */
const ModuleGuard = ({ moduleKey, children }) => {
  const { user } = useAuth();
  const { modulesEnabled } = useThemeSidebar();

  // Developer always has bypass access
  if (user?.role === 'developer') return children;

  const isEnabled = modulesEnabled?.[moduleKey] !== false;

  if (!isEnabled) {
    const moduleNames = {
      salesMarketing: 'Subsystem Suite (Restaurant POS & Ordering)',
      accounting: 'Finance & Expenses Suite',
      items: 'Inventory & Items Suite (Raw Materials & Products)',
      digitalMenu: 'Digital Menu Suite (Customer QR & Self-Ordering)',
    };
    const moduleName = moduleNames[moduleKey] || moduleKey;

    return <ComingSoonNotice moduleName={moduleName} showDashboardLink />;
  }

  return children;
};

export default ModuleGuard;
