import React, { createContext, useCallback, useContext, useEffect, useState } from 'react';
import { supabase, isSupabaseConfigured } from '@/lib/supabase';
import { useAuth } from '@/context/AuthContext';
import { isGarageStaff } from '@/lib/permissions';
import type { GarageSettings } from '@/types/database';

interface GarageContextValue {
  settings: GarageSettings | null;
  garageId: string | null;
  loading: boolean;
  refreshSettings: () => Promise<void>;
}

const GarageContext = createContext<GarageContextValue | undefined>(undefined);

export function GarageProvider({ children }: { children: React.ReactNode }) {
  const { user, role, garageId: authGarageId } = useAuth();
  const [settings, setSettings] = useState<GarageSettings | null>(null);
  const [loading, setLoading] = useState(false);

  const refreshSettings = useCallback(async () => {
    if (!isSupabaseConfigured || !user || !authGarageId || (!isGarageStaff(role) && role !== 'super_admin')) {
      setSettings(null);
      return;
    }

    setLoading(true);
    try {
      const { data, error } = await supabase
        .from('garage_settings')
        .select('*')
        .eq('garage_id', authGarageId)
        .maybeSingle();

      if (!error && data) {
        setSettings(data as GarageSettings);
      } else {
        setSettings(null);
      }
    } finally {
      setLoading(false);
    }
  }, [user, role, authGarageId]);

  useEffect(() => {
    refreshSettings();
  }, [refreshSettings]);

  return (
    <GarageContext.Provider value={{ settings, garageId: authGarageId, loading, refreshSettings }}>
      {children}
    </GarageContext.Provider>
  );
}

export function useGarage(): GarageContextValue {
  const ctx = useContext(GarageContext);
  if (!ctx) throw new Error('useGarage must be used within a GarageProvider');
  return ctx;
}
