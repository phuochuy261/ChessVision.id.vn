import React, { createContext, useCallback, useContext, useEffect, useMemo, useState } from 'react';
import { api, getErrorMessage, type User } from '../lib/api';

interface AuthContextValue {
  user: User | null;
  token: string | null;
  loading: boolean;
  login: (email: string, password: string) => Promise<void>;
  register: (name: string, email: string, password: string) => Promise<void>;
  logout: () => void;
  refreshMe: () => Promise<void>;
  updateLocalUser: (user: User) => void;
}

const AuthContext = createContext<AuthContextValue | undefined>(undefined);

export function AuthProvider({ children }: { children: React.ReactNode }) {
  const [user, setUser] = useState<User | null>(() => {
    try {
      const raw = localStorage.getItem('user');
      return raw ? (JSON.parse(raw) as User) : null;
    } catch {
      return null;
    }
  });
  const [token, setToken] = useState<string | null>(() => localStorage.getItem('token'));
  const [loading, setLoading] = useState(true);

  const persist = useCallback((nextToken: string, nextUser: User) => {
    localStorage.setItem('token', nextToken);
    localStorage.setItem('user', JSON.stringify(nextUser));
    setToken(nextToken);
    setUser(nextUser);
  }, []);

  const logout = useCallback(() => {
    localStorage.removeItem('token');
    localStorage.removeItem('user');
    setToken(null);
    setUser(null);
  }, []);

  const refreshMe = useCallback(async () => {
    const current = localStorage.getItem('token');
    if (!current) {
      setUser(null);
      setToken(null);
      return;
    }
    const res = await api.get('/api/auth/me');
    const nextUser = res.data.data.user as User;
    localStorage.setItem('user', JSON.stringify(nextUser));
    setUser(nextUser);
    setToken(current);
  }, []);

  const updateLocalUser = useCallback((nextUser: User) => {
    localStorage.setItem('user', JSON.stringify(nextUser));
    setUser(nextUser);
  }, []);

  useEffect(() => {
    (async () => {
      try {
        if (localStorage.getItem('token')) {
          await refreshMe();
        }
      } catch {
        logout();
      } finally {
        setLoading(false);
      }
    })();
  }, [logout, refreshMe]);

  const login = useCallback(
    async (email: string, password: string) => {
      try {
        const res = await api.post('/api/auth/login', { email, password });
        const { token: nextToken, user: nextUser } = res.data.data;
        persist(nextToken, nextUser);
      } catch (err) {
        throw new Error(getErrorMessage(err, 'Đăng nhập thất bại'));
      }
    },
    [persist]
  );

  const register = useCallback(
    async (name: string, email: string, password: string) => {
      try {
        const res = await api.post('/api/auth/register', { name, email, password });
        const { token: nextToken, user: nextUser } = res.data.data;
        persist(nextToken, nextUser);
      } catch (err) {
        throw new Error(getErrorMessage(err, 'Đăng ký thất bại'));
      }
    },
    [persist]
  );

  const value = useMemo(
    () => ({ user, token, loading, login, register, logout, refreshMe, updateLocalUser }),
    [user, token, loading, login, register, logout, refreshMe, updateLocalUser]
  );

  return <AuthContext.Provider value={value}>{children}</AuthContext.Provider>;
}

export function useAuth() {
  const ctx = useContext(AuthContext);
  if (!ctx) throw new Error('useAuth must be used within AuthProvider');
  return ctx;
}
