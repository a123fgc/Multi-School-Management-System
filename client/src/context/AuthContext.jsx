import { createContext, useCallback, useContext, useEffect, useMemo, useState } from 'react';
import { authService } from '../services/auth.service.js';
import { getSession } from '../services/tokenStore.js';

const AuthContext = createContext(null);

export function AuthProvider({ children }) {
  const [user, setUser] = useState(null);
  const [loading, setLoading] = useState(true);

  useEffect(() => {
    let active = true;
    const session = getSession();
    if (!session?.accessToken) {
      setLoading(false);
      return () => {
        active = false;
      };
    }

    authService.getCurrentUser()
      .then((currentUser) => {
        if (active) {
          setUser(currentUser);
        }
      })
      .catch((error) => {
        if (active) {
          if (error.response?.status === 401) {
            authService.clearSession();
            setUser(null);
          } else {
            setUser(session.user ?? null);
          }
        }
      })
      .finally(() => {
        if (active) {
          setLoading(false);
        }
      });

    const onExpired = () => {
      if (active) {
        setUser(null);
      }
    };
    window.addEventListener('auth:expired', onExpired);
    return () => {
      active = false;
      window.removeEventListener('auth:expired', onExpired);
    };
  }, []);

  const login = useCallback(async (credentials) => {
    const currentUser = await authService.loginPlatform(credentials);
    setUser(currentUser);
    return currentUser;
  }, []);

  const loginSchool = useCallback(async (credentials) => {
    const currentUser = await authService.loginSchool(credentials);
    setUser(currentUser);
    return currentUser;
  }, []);

  const logout = useCallback(async () => {
    try {
      await authService.logout();
    } finally {
      setUser(null);
    }
  }, []);

  const value = useMemo(() => ({
    user,
    loading,
    login,
    loginSchool,
    logout,
  }), [user, loading, login, loginSchool, logout]);
  return <AuthContext.Provider value={value}>{children}</AuthContext.Provider>;
}

export function useAuth() {
  const context = useContext(AuthContext);
  if (!context) {
    throw new Error('useAuth must be used within AuthProvider.');
  }
  return context;
}