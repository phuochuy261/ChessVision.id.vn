import React, { createContext, useCallback, useContext, useEffect, useMemo, useState } from 'react';
import { api, getErrorMessage, type User } from '../lib/api';

interface AuthContextValue {
  user: User | null;
  token: string | null;
  loading: boolean;
  /** Using the app without an account: nothing is saved to history. */
  isGuest: boolean;
  continueAsGuest: () => void;
  login: (email: string, password: string) => Promise<void>;
  register: (name: string, email: string, password: string, username: string) => Promise<void>;
  logout: () => void;
  refreshMe: () => Promise<void>;
  updateLocalUser: (user: User) => void;
}

const GUEST_KEY = 'guestMode';

/** Stable anonymous id for online play (kept across reloads so a guest can reconnect to a game). */
export function getGuestId(): string {
  let id = localStorage.getItem('guestId');
  if (!id) {
    id = typeof crypto !== 'undefined' && 'randomUUID' in crypto ? crypto.randomUUID() : `${Date.now().toString(36)}-${Math.random().toString(36).slice(2, 12)}`;
    localStorage.setItem('guestId', id);
  }
  return id;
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
  const [isGuest, setIsGuest] = useState(() => localStorage.getItem(GUEST_KEY) === '1');

  const continueAsGuest = useCallback(() => {
    localStorage.setItem(GUEST_KEY, '1');
    setIsGuest(true);
  }, []);

  const persist = useCallback((nextToken: string, nextUser: User) => {
    localStorage.setItem('token', nextToken);
    localStorage.setItem('user', JSON.stringify(nextUser));
    localStorage.removeItem(GUEST_KEY);
    setIsGuest(false);
    setToken(nextToken);
    setUser(nextUser);
  }, []);

  const logout = useCallback(() => {
    localStorage.removeItem('token');
    localStorage.removeItem('user');
    localStorage.removeItem(GUEST_KEY);
    setIsGuest(false);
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
    async (name: string, email: string, password: string, username: string) => {
      try {
        const res = await api.post('/api/auth/register', { name, email, password, username });
        const { token: nextToken, user: nextUser } = res.data.data;
        persist(nextToken, nextUser);
      } catch (err) {
        throw new Error(getErrorMessage(err, 'Đăng ký thất bại'));
      }
    },
    [persist]
  );

  const value = useMemo(
    () => ({ user, token, loading, isGuest: !user && isGuest, continueAsGuest, login, register, logout, refreshMe, updateLocalUser }),
    [user, token, loading, isGuest, continueAsGuest, login, register, logout, refreshMe, updateLocalUser]
  );

  return <AuthContext.Provider value={value}>{children}</AuthContext.Provider>;
}

export function useAuth() {
  const ctx = useContext(AuthContext);
  if (!ctx) throw new Error('useAuth must be used within AuthProvider');
  return ctx;
}
