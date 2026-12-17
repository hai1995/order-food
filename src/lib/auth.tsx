import {
  createContext,
  useCallback,
  useContext,
  useEffect,
  useMemo,
  useState,
  type ReactNode,
} from 'react';
import type { AuthUser, Membership, Role } from '@shared/types';
import { api } from './api';

interface AuthContextValue {
  user: AuthUser | null;
  loading: boolean;
  activeStoreId: number | null;
  membership: Membership | null;
  role: Role | null;
  login: (username: string, password: string) => Promise<AuthUser>;
  logout: () => Promise<void>;
  switchStore: (storeId: number) => void;
  refresh: () => Promise<void>;
}

const AuthContext = createContext<AuthContextValue | null>(null);
const STORE_KEY = 'shike_active_store';

export function routeAllowed(role: Role | null, pathname: string): boolean {
  if (!role) return false;
  if (role === 'owner' || role === 'manager') return true;
  if (role === 'kitchen') return pathname === '/merchant/kitchen';
  if (role === 'cashier') {
    return ['/merchant', '/merchant/orders', '/merchant/cashier', '/merchant/tables', '/merchant/menu', '/merchant/kitchen'].includes(
      pathname,
    );
  }
  return false;
}

export function defaultRouteForRole(role: Role | null | undefined): string {
  return role === 'kitchen' ? '/merchant/kitchen' : '/merchant';
}

export function AuthProvider({ children }: { children: ReactNode }) {
  const [user, setUser] = useState<AuthUser | null>(null);
  const [loading, setLoading] = useState(true);
  const [activeStoreId, setActiveStoreId] = useState<number | null>(() => {
    const raw = localStorage.getItem(STORE_KEY);
    return raw ? Number(raw) : null;
  });

  const pickStore = useCallback((u: AuthUser | null, preferred?: number | null) => {
    if (!u || !u.memberships.length) {
      setActiveStoreId(null);
      return;
    }
    const candidates = [preferred, Number(localStorage.getItem(STORE_KEY) || 0), activeStoreId].filter(Boolean) as number[];
    const found = candidates.find((id) => u.memberships.some((m) => m.storeId === id));
    const next = found ?? u.memberships[0].storeId;
    setActiveStoreId(next);
    localStorage.setItem(STORE_KEY, String(next));
  }, [activeStoreId]);

  const refresh = useCallback(async () => {
    try {
      const data = await api<{ user: AuthUser | null }>('/api/auth/me');
      setUser(data.user);
      pickStore(data.user);
    } catch {
      setUser(null);
    } finally {
      setLoading(false);
    }
  }, [pickStore]);

  useEffect(() => {
    refresh();
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, []);

  useEffect(() => {
    const onUnauthorized = () => {
      setUser((prev) => (prev ? null : prev));
    };
    window.addEventListener('shike:unauthorized', onUnauthorized);
    return () => window.removeEventListener('shike:unauthorized', onUnauthorized);
  }, []);

  const login = useCallback(async (username: string, password: string) => {
    const data = await api<{ user: AuthUser }>('/api/auth/login', {
      method: 'POST',
      body: { username, password },
    });
    setUser(data.user);
    pickStore(data.user, data.user.memberships[0]?.storeId);
    return data.user;
  }, [pickStore]);

  const logout = useCallback(async () => {
    try {
      await api('/api/auth/logout', { method: 'POST' });
    } catch {
      // ignore
    }
    setUser(null);
    setActiveStoreId(null);
  }, []);

  const switchStore = useCallback(
    (storeId: number) => {
      if (!user?.memberships.some((m) => m.storeId === storeId)) return;
      setActiveStoreId(storeId);
      localStorage.setItem(STORE_KEY, String(storeId));
    },
    [user],
  );

  const membership = useMemo(() => {
    if (!user) return null;
    return user.memberships.find((m) => m.storeId === activeStoreId) || user.memberships[0] || null;
  }, [user, activeStoreId]);

  const value = useMemo<AuthContextValue>(
    () => ({
      user,
      loading,
      activeStoreId: membership?.storeId ?? null,
      membership,
      role: membership?.role ?? null,
      login,
      logout,
      switchStore,
      refresh,
    }),
    [user, loading, membership, login, logout, switchStore, refresh],
  );

  return <AuthContext.Provider value={value}>{children}</AuthContext.Provider>;
}

export function useAuth(): AuthContextValue {
  const ctx = useContext(AuthContext);
  if (!ctx) throw new Error('useAuth must be used within AuthProvider');
  return ctx;
}
