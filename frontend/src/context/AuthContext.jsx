import React, { createContext, useCallback, useContext, useEffect, useState } from 'react';
import api from '../services/api';

const AuthContext = createContext(null);

export function AuthProvider({ children }) {
  const [user, setUser] = useState(null);
  const [player, setPlayer] = useState(null);
  const [verification, setVerification] = useState(null);
  const [organizerRequest, setOrganizerRequest] = useState(null);
  const [loading, setLoading] = useState(true);

  const fetchMe = useCallback(async () => {
    try {
      const res = await api.get('/auth/me');
      setUser(res.data.user);
      setPlayer(res.data.player);
      setVerification(res.data.verification);
      setOrganizerRequest(res.data.organizerRequest || null);
      return res.data.user;
    } catch {
      setUser(null);
      setPlayer(null);
      setVerification(null);
      setOrganizerRequest(null);
      return null;
    } finally {
      setLoading(false);
    }
  }, []);

  useEffect(() => {
    api.get('/auth/csrf-token').catch(() => {});
    fetchMe();
  }, [fetchMe]);

  const setSession = useCallback((data) => {
    if (data?.token) localStorage.setItem('lc_auth_token', data.token);
    if (data?.csrfToken) localStorage.setItem('lc_csrf_token', data.csrfToken);
    if (data?.user) setUser(data.user);
    if (data?.player) setPlayer(data.player);
    if (data?.verification) setVerification(data.verification);
    if (data?.organizerRequest !== undefined) setOrganizerRequest(data.organizerRequest);
  }, []);

  const logout = useCallback(async () => {
    const isAdmin = user?.roles?.includes('SUPER_ADMIN');
    try {
      await api.post(isAdmin ? '/admin/logout' : '/auth/logout');
    } catch {
      // ignore error
    }
    localStorage.removeItem('lc_auth_token');
    localStorage.removeItem('lc_csrf_token');
    setUser(null);
    setPlayer(null);
    setVerification(null);
    setOrganizerRequest(null);
  }, [user]);

  const hasRole = useCallback(
    (role) => Boolean(user?.roles?.includes(role)),
    [user]
  );

  const hasAnyRole = useCallback(
    (roles = []) => Boolean(user?.roles?.some((r) => roles.includes(r))),
    [user]
  );

  return (
    <AuthContext.Provider
      value={{
        user,
        player,
        verification,
        organizerRequest,
        loading,
        fetchMe,
        setSession,
        logout,
        hasRole,
        hasAnyRole
      }}
    >
      {children}
    </AuthContext.Provider>
  );
}

export function useAuth() {
  return useContext(AuthContext);
}
