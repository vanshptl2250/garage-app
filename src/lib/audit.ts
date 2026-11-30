import { supabase } from '@/lib/supabase';

export async function logActivity(params: {
  action: string;
  entityType: string;
  entityId?: string | null;
  entityLabel?: string | null;
  details?: Record<string, unknown>;
}): Promise<void> {
  try {
    await supabase.rpc('write_activity_log', {
      p_action: params.action,
      p_entity_type: params.entityType,
      p_entity_id: params.entityId ?? null,
      p_entity_label: params.entityLabel ?? null,
      p_details: params.details ?? {},
    });
  } catch {
    // Audit logging should not block primary user workflow if transient error occurs
  }
}
