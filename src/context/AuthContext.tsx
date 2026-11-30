import React, { createContext, useCallback, useContext, useEffect, useState } from 'react';
import type { User } from '@supabase/supabase-js';
import { supabase, isSupabaseConfigured } from '@/lib/supabase';
import { logActivity } from '@/lib/audit';
import { isGarageStaff } from '@/lib/permissions';
import type { AppRole, Profile } from '@/types/database';

interface RegisterGarageParams {
  fullName: string;
  email: string;
  phone: string;
  password: string;
  garageName: string;
  address?: string;
  city?: string;
  state?: string;
}

interface RegisterGarageResult {
  error: string | null;
  requiresEmailVerification: boolean;
  garageId?: string;
}

interface LoadedUserContext {
  role: AppRole | null;
  platformRole: 'super_admin' | 'admin' | null;
  error: string | null;
}

interface AuthContextValue {
  user: User | null;
  profile: Profile | null;
  role: AppRole | null;
  platformRole: 'super_admin' | 'admin' | null;
  isSuperAdmin: boolean;
  garageId: string | null;
  loading: boolean;
  passwordRecovery: boolean;
  authError: string | null;
  signIn: (email: string, password: string) => Promise<{
    error: string | null;
    role: AppRole | null;
    platformRole: 'super_admin' | 'admin' | null;
  }>;
  registerGarage: (params: RegisterGarageParams) => Promise<RegisterGarageResult>;
  updatePassword: (newPassword: string) => Promise<{ error: string | null }>;
  clearPasswordRecovery: () => void;
  signOut: () => Promise<void>;
  refreshProfile: () => Promise<void>;
}

const AuthContext = createContext<AuthContextValue | undefined>(undefined);

export function AuthProvider({ children }: { children: React.ReactNode }) {
  const [user, setUser] = useState<User | null>(null);
  const [profile, setProfile] = useState<Profile | null>(null);
  const [role, setRole] = useState<AppRole | null>(null);
  const [platformRole, setPlatformRole] = useState<'super_admin' | 'admin' | null>(null);
  const [garageId, setGarageId] = useState<string | null>(null);
  const [loading, setLoading] = useState(true);
  const [passwordRecovery, setPasswordRecovery] = useState(false);
  const [authError, setAuthError] = useState<string | null>(null);

  const loadUserContext = useCallback(async (authUser: User | null): Promise<LoadedUserContext> => {
    if (!authUser || !isSupabaseConfigured) {
      setUser(null);
      setProfile(null);
      setRole(null);
      setPlatformRole(null);
      setGarageId(null);
      setLoading(false);
      return { role: null, platformRole: null, error: null };
    }

    try {
      const [
        { data: profileData, error: profileErr },
        { data: roleData, error: roleErr },
        { data: memberData },
        { data: garageIdData },
      ] = await Promise.all([
        supabase.from('profiles').select('*').eq('id', authUser.id).maybeSingle(),
        supabase.from('user_roles').select('role').eq('user_id', authUser.id).maybeSingle(),
        supabase
          .from('garage_members')
          .select('garage_id, role, is_active')
          .eq('user_id', authUser.id)
          .eq('is_active', true)
          .limit(1)
          .maybeSingle(),
        supabase.rpc('get_my_garage_id'),
      ]);

      if (profileErr || roleErr) {
        const msg = profileErr?.message || roleErr?.message || 'Unable to verify user permissions.';
        setAuthError(msg);
        setUser(null);
        setProfile(null);
        setRole(null);
        setPlatformRole(null);
        setGarageId(null);
        setLoading(false);
        return { role: null, platformRole: null, error: msg };
      }

      const rawProfile = profileData as Profile | null;
      const dbPlatformRole: 'super_admin' | 'admin' | null =
        rawProfile?.platform_role === 'super_admin' || rawProfile?.platform_role === 'admin'
          ? rawProfile.platform_role
          : roleData?.role === 'super_admin' || roleData?.role === 'admin'
            ? (roleData.role as 'super_admin' | 'admin')
            : null;

      const resolvedRole = (dbPlatformRole ??
        (memberData?.role as AppRole | undefined) ??
        (roleData?.role as AppRole | undefined) ??
        null) as AppRole | null;

      if (!rawProfile || !rawProfile.is_active || !resolvedRole) {
        await supabase.auth.signOut();
        const msg = !rawProfile
          ? 'Your user profile is not provisioned yet. Contact the platform administrator.'
          : !rawProfile.is_active
            ? 'Your account has been deactivated.'
            : 'No role or garage membership has been assigned to your account.';
        setAuthError(msg);
        setUser(null);
        setProfile(null);
        setRole(null);
        setPlatformRole(null);
        setGarageId(null);
        setLoading(false);
        return { role: null, platformRole: null, error: msg };
      }

      const resolvedGarageId =
        dbPlatformRole ? null : ((garageIdData as string | null) ?? memberData?.garage_id ?? null);

      if (!dbPlatformRole && isGarageStaff(resolvedRole) && resolvedGarageId) {
        const { data: garageRow } = await supabase
          .from('garages')
          .select('status')
          .eq('id', resolvedGarageId)
          .maybeSingle();

        if (garageRow && garageRow.status !== 'active') {
          await supabase.auth.signOut();
          const msg =
            garageRow.status === 'suspended'
              ? 'Your garage account has been suspended. Please contact the platform administrator.'
              : 'Your garage account is currently inactive. Please contact the platform administrator.';
          setAuthError(msg);
          setUser(null);
          setProfile(null);
          setRole(null);
          setPlatformRole(null);
          setGarageId(null);
          setLoading(false);
          return { role: null, platformRole: null, error: msg };
        }
      }

      setAuthError(null);
      setUser(authUser);
      setProfile(rawProfile);
      setRole(resolvedRole);
      setPlatformRole(dbPlatformRole);
      setGarageId(resolvedGarageId);
      setLoading(false);
      return { role: resolvedRole, platformRole: dbPlatformRole, error: null };
    } catch {
      const msg = 'Failed to connect to Supabase authentication.';
      setAuthError(msg);
      setUser(null);
      setProfile(null);
      setRole(null);
      setPlatformRole(null);
      setGarageId(null);
      setLoading(false);
      return { role: null, platformRole: null, error: msg };
    }
  }, []);

  useEffect(() => {
    if (!isSupabaseConfigured) {
      setLoading(false);
      return;
    }

    let mounted = true;
    supabase.auth.getSession().then(({ data }) => {
      if (mounted) loadUserContext(data.session?.user ?? null);
    });

    const { data: listener } = supabase.auth.onAuthStateChange((event, session) => {
      if (!mounted) return;
      if (event === 'SIGNED_OUT') {
        setPasswordRecovery(false);
        setUser(null);
        setProfile(null);
        setRole(null);
        setPlatformRole(null);
        setGarageId(null);
        setLoading(false);
      } else if (event === 'PASSWORD_RECOVERY' && session?.user) {
        setPasswordRecovery(true);
        loadUserContext(session.user);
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
    async (
      email: string,
      password: string,
    ): Promise<{ error: string | null; role: AppRole | null; platformRole: 'super_admin' | 'admin' | null }> => {
      setAuthError(null);
      const { data, error } = await supabase.auth.signInWithPassword({
        email: email.trim().toLowerCase(),
        password,
      });

      if (error || !data.user) {
        const msg = error?.message || 'Invalid login credentials.';
        setAuthError(msg);
        return { error: msg, role: null, platformRole: null };
      }

      const loaded = await loadUserContext(data.user);
      if (!loaded.role) {
        return { error: loaded.error || 'Account inactive or profile missing.', role: null, platformRole: null };
      }

      try {
        await supabase.rpc('record_user_login');
      } catch {
        // Non-blocking login audit
      }

      return { error: null, role: loaded.role, platformRole: loaded.platformRole };
    },
    [loadUserContext],
  );

  const registerGarage = useCallback(
    async ({
      fullName,
      email,
      phone,
      password,
      garageName,
      address,
      city,
      state,
    }: RegisterGarageParams): Promise<RegisterGarageResult> => {
      setAuthError(null);

      // Step 1: Create Supabase auth user (no role or platform_role metadata allowed)
      const { data: signUpData, error: signUpError } = await supabase.auth.signUp({
        email: email.trim().toLowerCase(),
        password,
        options: {
          data: {
            full_name: fullName.trim(),
            phone: phone.trim(),
          },
          emailRedirectTo: `${window.location.origin}/login`,
        },
      });

      if (signUpError) {
        return { error: signUpError.message, requiresEmailVerification: false };
      }

      if (!signUpData.session || !signUpData.user) {
        return { error: null, requiresEmailVerification: true };
      }

      // Step 2: Transactionally create garage + garage_members (garage_owner) + settings + subscription
      const { data: garageData, error: garageError } = await supabase.rpc('register_garage', {
        p_garage_name: garageName.trim(),
        p_owner_name: fullName.trim(),
        p_phone: phone.trim() || null,
        p_address: address?.trim() || null,
        p_city: city?.trim() || null,
        p_state: state?.trim() || null,
        p_email: email.trim().toLowerCase(),
      });

      if (garageError) {
        await supabase.auth.signOut();
        return { error: garageError.message, requiresEmailVerification: false };
      }

      const loaded = await loadUserContext(signUpData.user);
      if (!loaded.role) {
        return {
          error: loaded.error || 'Garage created but could not load session. Please sign in.',
          requiresEmailVerification: false,
        };
      }

      try {
        await supabase.rpc('record_user_login');
      } catch {
        // Non-blocking
      }

      return {
        error: null,
        requiresEmailVerification: false,
        garageId: (garageData as { garage_id?: string })?.garage_id,
      };
    },
    [loadUserContext],
  );

  const clearPasswordRecovery = useCallback(() => {
    setPasswordRecovery(false);
  }, []);

  const updatePassword = useCallback(async (newPassword: string): Promise<{ error: string | null }> => {
    const { error } = await supabase.auth.updateUser({ password: newPassword });
    if (!error) {
      setPasswordRecovery(false);
    }
    return { error: error?.message ?? null };
  }, []);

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
    setPasswordRecovery(false);
    setUser(null);
    setProfile(null);
    setRole(null);
    setPlatformRole(null);
    setGarageId(null);
  }, [user, profile]);

  const refreshProfile = useCallback(async () => {
    if (user) await loadUserContext(user);
  }, [user, loadUserContext]);

  return (
    <AuthContext.Provider
      value={{
        user,
        profile,
        role,
        platformRole,
        isSuperAdmin: platformRole === 'super_admin',
        garageId,
        loading,
        passwordRecovery,
        authError,
        signIn,
        registerGarage,
        updatePassword,
        clearPasswordRecovery,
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
