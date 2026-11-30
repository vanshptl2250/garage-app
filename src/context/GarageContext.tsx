import React, { createContext, useCallback, useContext, useEffect, useState } from 'react';
import { supabase, isSupabaseConfigured } from '@/lib/supabase';
import { useAuth } from '@/context/AuthContext';
import type { GarageSettings } from '@/types/database';

interface GarageContextValue {
  settings: GarageSettings | null;
  loading: boolean;
  refreshSettings: () => Promise<void>;
}

const GarageContext = createContext<GarageContextValue | undefined>(undefined);

export function GarageProvider({ children }: { children: React.ReactNode }) {
  const { user } = useAuth();
  const [settings, setSettings] = useState<GarageSettings | null>(null);
  const [loading, setLoading] = useState(false);

  const refreshSettings = useCallback(async () => {
    if (!user || !isSupabaseConfigured) {
      setSettings(null);
      return;
    }
    setLoading(true);
    try {
      const { data, error } = await supabase.from('garage_settings').select('*').limit(1).maybeSingle();
      if (!error && data) {
        setSettings(data as GarageSettings);
      }
    } finally {
      setLoading(false);
    }
  }, [user]);

  useEffect(() => {
    refreshSettings();
  }, [refreshSettings]);

  return (
    <GarageContext.Provider value={{ settings, loading, refreshSettings }}>
      {children}
    </GarageContext.Provider>
  );
}

export function useGarage(): GarageContextValue {
  const ctx = useContext(GarageContext);
  if (!ctx) throw new Error('useGarage must be used within a GarageProvider');
  return ctx;
}
