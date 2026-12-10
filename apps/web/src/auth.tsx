import { createContext, useContext, useEffect, useState, type ReactNode } from 'react';
import { api, getToken, setToken } from './api';
import type { DriverProfile, User } from './types';

type AuthState = {
  user: User | null;
  driverProfile: DriverProfile | null;
  loading: boolean;
  signIn: (token: string, user: User) => void;
  signOut: () => void;
  refresh: () => Promise<void>;
};

const AuthContext = createContext<AuthState | null>(null);

export function AuthProvider({ children }: { children: ReactNode }) {
  const [user, setUser] = useState<User | null>(null);
  const [driverProfile, setDriverProfile] = useState<DriverProfile | null>(null);
  const [loading, setLoading] = useState(true);

  async function refresh() {
    if (!getToken()) {
      setUser(null);
      setDriverProfile(null);
      setLoading(false);
      return;
    }
    try {
      const data = await api<{ user: User; driverProfile: DriverProfile | null }>('/auth/me');
      setUser(data.user);
      setDriverProfile(data.driverProfile);
    } catch {
      setToken(null);
      setUser(null);
      setDriverProfile(null);
    }
    setLoading(false);
  }

  useEffect(() => {
    void refresh();
  }, []);

  function signIn(token: string, nextUser: User) {
    setToken(token);
    setUser(nextUser);
    setDriverProfile(null);
    void refresh();
  }

  function signOut() {
    setToken(null);
    setUser(null);
    setDriverProfile(null);
  }

  return (
    <AuthContext.Provider value={{ user, driverProfile, loading, signIn, signOut, refresh }}>
      {children}
    </AuthContext.Provider>
  );
}

export function useAuth(): AuthState {
  const ctx = useContext(AuthContext);
  if (!ctx) throw new Error('useAuth must be used within AuthProvider');
  return ctx;
}
