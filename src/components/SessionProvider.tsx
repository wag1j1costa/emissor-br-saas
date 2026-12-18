'use client';

import React, { createContext, useCallback, useContext, useEffect, useState } from 'react';
import { usePathname, useRouter } from 'next/navigation';

export interface SessionData {
  authenticated: boolean;
  user: {
    id: string;
    email: string;
    name: string;
    emailVerified: boolean;
    mfaEnabled: boolean;
    mfaVerified: boolean;
    isPlatformAdmin: boolean;
  };
  org: {
    id: string;
    name: string;
    slug: string;
    activityProfile: string;
    healthModuleEnabled: boolean;
    trainingMode: boolean;
    onboardingCompleted: boolean;
    isDemoSandbox: boolean;
  };
  membership: {
    id: string;
    role: string;
    roleLabel: string;
    clinicalAccessGranted: boolean;
    hasClinicalAccess: boolean;
  };
  permissions: string[];
  workspaces: Array<{
    org_id: string;
    org_name: string;
    role: string;
    health_module_enabled: boolean;
    training_mode: boolean;
  }>;
  activeSessions: Array<{
    id: string;
    ip_address: string;
    user_agent: string;
    created_at: string;
    expires_at: string;
  }>;
}

interface SessionContextValue {
  session: SessionData | null;
  loading: boolean;
  refresh: () => Promise<void>;
  switchOrg: (orgId: string) => Promise<void>;
  logout: () => Promise<void>;
  hasPermission: (perm: string) => boolean;
}

const SessionContext = createContext<SessionContextValue>({
  session: null,
  loading: true,
  refresh: async () => {},
  switchOrg: async () => {},
  logout: async () => {},
  hasPermission: () => false,
});

export function SessionProvider({ children }: { children: React.ReactNode }) {
  const [session, setSession] = useState<SessionData | null>(null);
  const [loading, setLoading] = useState(true);
  const router = useRouter();
  const pathname = usePathname();

  const refresh = useCallback(async () => {
    try {
      const res = await fetch('/api/auth/me', { cache: 'no-store' });
      if (res.ok) {
        const data = await res.json();
        setSession(data);
      } else {
        setSession(null);
      }
    } catch {
      setSession(null);
    } finally {
      setLoading(false);
    }
  }, []);

  useEffect(() => {
    refresh();
  }, [refresh]);

  useEffect(() => {
    if (!loading && !session && pathname !== '/login' && pathname !== '/') {
      router.push('/login');
    }
  }, [loading, session, pathname, router]);

  const switchOrg = useCallback(
    async (orgId: string) => {
      const res = await fetch('/api/auth/me', {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({ action: 'switch_org', orgId }),
      });
      if (res.ok) {
        await refresh();
        router.refresh();
      }
    },
    [refresh, router],
  );

  const logout = useCallback(async () => {
    await fetch('/api/auth/logout', { method: 'POST' });
    setSession(null);
    router.push('/login');
  }, [router]);

  const hasPermission = useCallback(
    (perm: string) => Boolean(session?.permissions.includes(perm)),
    [session],
  );

  return (
    <SessionContext.Provider value={{ session, loading, refresh, switchOrg, logout, hasPermission }}>
      {children}
    </SessionContext.Provider>
  );
}

export function useSession() {
  return useContext(SessionContext);
}
