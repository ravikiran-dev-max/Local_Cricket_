import React from 'react';
import { Navigate, useLocation } from 'react-router-dom';
import { useAuth } from '../context/AuthContext';
import { SkeletonCards } from './SkeletonLoader';

export default function ProtectedRoute({ children, roles = [], requireAdmin = false }) {
  const { user, loading, hasAnyRole } = useAuth();
  const location = useLocation();

  if (loading) {
    return (
      <div className="lc-content">
        <SkeletonCards count={3} />
      </div>
    );
  }

  if (!user) {
    return (
      <Navigate
        to={requireAdmin ? '/admin/login' : '/login'}
        state={{ from: location }}
        replace
      />
    );
  }

  if (requireAdmin && !user.roles?.includes('SUPER_ADMIN')) {
    return <Navigate to="/" replace />;
  }

  if (roles.length > 0 && !hasAnyRole(roles)) {
    return <Navigate to="/" replace />;
  }

  return children;
}
