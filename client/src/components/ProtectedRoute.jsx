import React from 'react';
import { Navigate } from 'react-router-dom';
import { useAuth } from '../context/AuthContext';
import ComingSoonNotice from './common/ComingSoonNotice';

const ProtectedRoute = ({ children, roles, capability, navKey }) => {
  const { user, loading, can, canSeeNav } = useAuth();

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
    return <ComingSoonNotice showDashboardLink />;
  }

  return children;
};

export default ProtectedRoute;

