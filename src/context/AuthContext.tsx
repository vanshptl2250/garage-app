import React, { createContext, useCallback, useContext, useEffect, useState } from 'react';
import type { User } from '@supabase/supabase-js';
import { supabase, isSupabaseConfigured } from '@/lib/supabase';
import { logActivity } from '@/lib/audit';
import type { AppRole, Profile } from '@/types/database';

interface AuthContextValue {
  user: User | null;
  profile: Profile | null;
  role: AppRole | null;
  loading: boolean;
  authError: string | null;
  signIn: (email: string, password: string) => Promise<{ error: string | null }>;
  signOut: () => Promise<void>;
  refreshProfile: () => Promise<void>;
}

const AuthContext = createContext<AuthContextValue | undefined>(undefined);

export function AuthProvider({ children }: { children: React.ReactNode }) {
  const [user, setUser] = useState<User | null>(null);
  const [profile, setProfile] = useState<Profile | null>(null);
  const [role, setRole] = useState<AppRole | null>(null);
  const [loading, setLoading] = useState(true);
  const [authError, setAuthError] = useState<string | null>(null);

  const loadUserContext = useCallback(async (authUser: User | null) => {
    if (!authUser || !isSupabaseConfigured) {
      setUser(null);
      setProfile(null);
      setRole(null);
      setLoading(false);
      return;
    }

    try {
      const [{ data: profileData, error: profileErr }, { data: roleData, error: roleErr }] = await Promise.all([
        supabase.from('profiles').select('*').eq('id', authUser.id).maybeSingle(),
        supabase.from('user_roles').select('role').eq('user_id', authUser.id).maybeSingle(),
      ]);

      if (profileErr || roleErr) {
        setAuthError(profileErr?.message || roleErr?.message || 'Unable to verify user permissions.');
        setUser(null);
        setProfile(null);
        setRole(null);
        setLoading(false);
        return;
      }

      if (!profileData || !profileData.is_active || !roleData?.role) {
        await supabase.auth.signOut();
        setAuthError(
          !profileData
            ? 'Your user profile is not provisioned yet. Contact an administrator.'
            : !profileData.is_active
              ? 'Your account has been deactivated by an administrator.'
              : 'No role has been assigned to your account.',
        );
        setUser(null);
        setProfile(null);
        setRole(null);
        setLoading(false);
        return;
      }

      setAuthError(null);
      setUser(authUser);
      setProfile(profileData as Profile);
      setRole(roleData.role as AppRole);
    } catch {
      setAuthError('Failed to connect to Supabase authentication.');
      setUser(null);
      setProfile(null);
      setRole(null);
    } finally {
      setLoading(false);
    }
  }, []);

  useEffect(() => {
    if (!isSupabaseConfigured) {
      setLoading(false);
      return;
    }

    let mounted = true;
    supabase.auth.getSession().then(({ data }) => {
      if (mounted) {
        loadUserContext(data.session?.user ?? null);
      }
    });

    const { data: listener } = supabase.auth.onAuthStateChange((event, session) => {
      if (!mounted) return;
      if (event === 'SIGNED_OUT') {
        setUser(null);
        setProfile(null);
        setRole(null);
        setLoading(false);
      } else if (session?.user) {
        loadUserContext(session.user);
      }
    });

    return () => {
      mounted = false;
      listener.subscription.unsubscribe();
    };
  }, [loadUserContext]);

  const signIn = useCallback(
    async (email: string, password: string): Promise<{ error: string | null }> => {
      setAuthError(null);
      const { data, error } = await supabase.auth.signInWithPassword({
        email: email.trim().toLowerCase(),
        password,
      });

      if (error || !data.user) {
        const msg = error?.message || 'Invalid login credentials.';
        setAuthError(msg);
        return { error: msg };
      }

      await loadUserContext(data.user);

      // Update last_login_at and record audit log entry
      try {
        await supabase.rpc('record_user_login');
      } catch {
        // Non-blocking audit hook
      }

      return { error: null };
    },
    [loadUserContext],
  );

  const signOut = useCallback(async () => {
    if (user) {
      await logActivity({
        action: 'User Logout',
        entityType: 'auth',
        entityId: user.id,
        entityLabel: profile?.email || user.email || user.id,
      });
    }
    await supabase.auth.signOut();
    setUser(null);
    setProfile(null);
    setRole(null);
  }, [user, profile]);

  const refreshProfile = useCallback(async () => {
    if (user) {
      await loadUserContext(user);
    }
  }, [user, loadUserContext]);

  return (
    <AuthContext.Provider
      value={{
        user,
        profile,
        role,
        loading,
        authError,
        signIn,
        signOut,
        refreshProfile,
      }}
    >
      {children}
    </AuthContext.Provider>
  );
}

export function useAuth(): AuthContextValue {
  const ctx = useContext(AuthContext);
  if (!ctx) throw new Error('useAuth must be used within an AuthProvider');
  return ctx;
}
