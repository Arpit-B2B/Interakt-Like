'use client';

import React, { createContext, useContext, useEffect, useRef, useState } from 'react';
import { api } from '@/lib/apiClient';
import { Tenant, User } from '@/lib/types';
import { usePathname, useRouter } from 'next/navigation';

export interface LoginStepResult {
  requires2fa: boolean;
  challengeToken?: string;
  maskedEmail?: string;
  expiresInSeconds?: number;
  message?: string;
}

interface AuthContextType {
  user: User | null;
  tenant: Tenant | null;
  token: string | null;
  isLoading: boolean;
  login: (email: string, password: string) => Promise<LoginStepResult>;
  verifyOtp: (challengeToken: string, otp: string) => Promise<void>;
  resendOtp: (challengeToken: string) => Promise<{
    message: string;
    maskedEmail?: string;
    expiresInSeconds?: number;
  }>;
  logout: () => Promise<void>;
  refreshProfile: () => Promise<void>;
}

const AuthContext = createContext<AuthContextType | undefined>(undefined);

export function AuthProvider({ children }: { children: React.ReactNode }) {
  const [user, setUser] = useState<User | null>(null);
  const [tenant, setTenant] = useState<Tenant | null>(null);
  const [token, setToken] = useState<string | null>(null);
  const [isLoading, setIsLoading] = useState(true);
  const router = useRouter();
  const pathname = usePathname();
  const isInitialPathRef = useRef(true);

  const refreshProfile = async () => {
    try {
      const res = await api.get('/auth/me');
      setUser(res.user);
      setTenant(res.tenant);
      if (typeof window !== 'undefined') {
        localStorage.setItem('auth_user', JSON.stringify(res.user));
        if (res.tenant) {
          localStorage.setItem('auth_tenant', JSON.stringify(res.tenant));
        }
      }
    } catch (err) {
      console.error('Failed to refresh user profile:', err);
    }
  };

  useEffect(() => {
    const storedToken = localStorage.getItem('auth_token');
    const storedUser = localStorage.getItem('auth_user');
    const storedTenant = localStorage.getItem('auth_tenant');

    if (storedToken) {
      setToken(storedToken);
      if (storedUser) setUser(JSON.parse(storedUser));
      if (storedTenant) setTenant(JSON.parse(storedTenant));

      // Refresh in background
      refreshProfile().finally(() => setIsLoading(false));
    } else {
      setIsLoading(false);
    }

    const handleFocus = () => {
      if (localStorage.getItem('auth_token')) {
        refreshProfile();
      }
    };
    const handleVisibilityChange = () => {
      if (document.visibilityState === 'visible' && localStorage.getItem('auth_token')) {
        refreshProfile();
      }
    };
    window.addEventListener('focus', handleFocus);
    document.addEventListener('visibilitychange', handleVisibilityChange);
    return () => {
      window.removeEventListener('focus', handleFocus);
      document.removeEventListener('visibilitychange', handleVisibilityChange);
    };
  }, []);

  useEffect(() => {
    if (isInitialPathRef.current) {
      isInitialPathRef.current = false;
      return;
    }
    if (typeof window !== 'undefined' && localStorage.getItem('auth_token')) {
      refreshProfile();
    }
  }, [pathname]);

  const completeSession = async (data: { token: string; user: User; tenant?: Tenant | null }) => {
    setToken(data.token);
    setUser(data.user);
    if (data.tenant !== undefined) {
      setTenant(data.tenant);
    }
    localStorage.setItem('auth_token', data.token);
    localStorage.setItem('auth_user', JSON.stringify(data.user));
    if (data.tenant) {
      localStorage.setItem('auth_tenant', JSON.stringify(data.tenant));
    }

    await refreshProfile();
    router.push('/dashboard');
  };

  const login = async (email: string, password: string): Promise<LoginStepResult> => {
    setIsLoading(true);
    try {
      const data = await api.post('/auth/login', { email, password });
      if (data?.requires_2fa && data?.challenge_token) {
        return {
          requires2fa: true,
          challengeToken: data.challenge_token,
          maskedEmail: data.masked_email,
          expiresInSeconds: data.expires_in_seconds,
          message: data.message,
        };
      }

      await completeSession(data);
      return { requires2fa: false };
    } catch (err) {
      throw err;
    } finally {
      setIsLoading(false);
    }
  };

  const verifyOtp = async (challengeToken: string, otp: string) => {
    setIsLoading(true);
    try {
      const data = await api.post('/auth/verify-otp', {
        challenge_token: challengeToken,
        otp,
      });
      await completeSession(data);
    } catch (err) {
      throw err;
    } finally {
      setIsLoading(false);
    }
  };

  const resendOtp = async (challengeToken: string) => {
    const data = await api.post('/auth/resend-otp', {
      challenge_token: challengeToken,
    });
    return {
      message: data.message,
      maskedEmail: data.masked_email,
      expiresInSeconds: data.expires_in_seconds,
    };
  };

  const logout = async () => {
    try {
      if (typeof window !== 'undefined' && 'serviceWorker' in navigator) {
        const reg = await navigator.serviceWorker.getRegistration('/');
        const sub = reg?.pushManager
          ? await reg.pushManager.getSubscription().catch(() => null)
          : null;
        if (sub) {
          await api.delete('/push/subscribe', { endpoint: sub.endpoint }).catch(() => {});
          await sub.unsubscribe().catch(() => {});
        }
      }
      await api.post('/auth/logout');
    } catch {
      // Continue client cleanup even if request fails
    } finally {
      setUser(null);
      setTenant(null);
      setToken(null);
      localStorage.removeItem('auth_token');
      localStorage.removeItem('auth_user');
      localStorage.removeItem('auth_tenant');
      try {
        sessionStorage.clear();
      } catch {
        // Ignore restricted sessionStorage contexts
      }
      if (typeof window !== 'undefined' && 'serviceWorker' in navigator) {
        navigator.serviceWorker
          .getRegistration('/')
          .then((reg) => {
            const worker = navigator.serviceWorker.controller || reg?.active;
            worker?.postMessage({ type: 'CLEAR_USER_DATA' });
          })
          .catch(() => {});
      }
      router.push('/login');
    }
  };

  return (
    <AuthContext.Provider value={{ user, tenant, token, isLoading, login, verifyOtp, resendOtp, logout, refreshProfile }}>
      {children}
    </AuthContext.Provider>
  );
}

export function useAuth() {
  const context = useContext(AuthContext);
  if (!context) {
    throw new Error('useAuth must be used within an AuthProvider');
  }
  return context;
}