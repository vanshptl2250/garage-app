import { createClient } from 'https://esm.sh/@supabase/supabase-js@2.119.2';
import { corsHeaders, jsonResponse } from '../_shared/cors.ts';

function timingSafeEquals(a: string, b: string): boolean {
  const enc = new TextEncoder();
  const ab = enc.encode(a);
  const bb = enc.encode(b);
  if (ab.length !== bb.length) return false;
  let diff = 0;
  for (let i = 0; i < ab.length; i++) {
    diff |= ab[i] ^ bb[i];
  }
  return diff === 0;
}

Deno.serve(async (req) => {
  if (req.method === 'OPTIONS') {
    return new Response('ok', { headers: corsHeaders });
  }

  if (req.method !== 'POST') {
    return jsonResponse({ error: 'Method not allowed' }, 405);
  }

  try {
    const supabaseUrl = Deno.env.get('SUPABASE_URL');
    const serviceRoleKey = Deno.env.get('SUPABASE_SERVICE_ROLE_KEY');
    const bootstrapSecret = Deno.env.get('BOOTSTRAP_SECRET');

    if (!supabaseUrl || !serviceRoleKey) {
      return jsonResponse({ error: 'Server environment is not configured.' }, 500);
    }
    if (!bootstrapSecret || bootstrapSecret.length < 12) {
      return jsonResponse({
        error: 'BOOTSTRAP_SECRET is not configured on the server. Set it in Supabase Edge Function secrets.',
      }, 500);
    }

    const payload = await req.json();
    const { full_name, email, password, phone, bootstrap_secret } = payload ?? {};

    if (typeof bootstrap_secret !== 'string' || !timingSafeEquals(bootstrap_secret, bootstrapSecret)) {
      return jsonResponse({ error: 'Invalid bootstrap secret.' }, 403);
    }

    if (!full_name || typeof full_name !== 'string' || full_name.trim().length < 2) {
      return jsonResponse({ error: 'Full name must be at least 2 characters.' }, 400);
    }
    if (!email || typeof email !== 'string' || !email.includes('@')) {
      return jsonResponse({ error: 'Valid email is required.' }, 400);
    }
    if (!password || typeof password !== 'string' || password.length < 8) {
      return jsonResponse({ error: 'Password must be at least 8 characters.' }, 400);
    }

    const adminClient = createClient(supabaseUrl, serviceRoleKey, {
      auth: { autoRefreshToken: false, persistSession: false },
    });

    const { count, error: countError } = await adminClient
      .from('user_roles')
      .select('id', { count: 'exact', head: true })
      .eq('role', 'super_admin');

    if (countError) {
      return jsonResponse({ error: countError.message }, 500);
    }
    if ((count ?? 0) > 0) {
      return jsonResponse({
        error: 'An initial Super Admin already exists. Additional admins must be created inside User Management.',
      }, 409);
    }

    const normalizedEmail = email.trim().toLowerCase();
    const { data: created, error: createError } = await adminClient.auth.admin.createUser({
      email: normalizedEmail,
      password,
      email_confirm: true,
      user_metadata: { full_name: full_name.trim() },
    });

    if (createError || !created.user) {
      return jsonResponse({ error: createError?.message || 'Failed to create auth user.' }, 400);
    }

    const userId = created.user.id;

    const { error: profileError } = await adminClient.from('profiles').insert({
      id: userId,
      full_name: full_name.trim(),
      email: normalizedEmail,
      phone: typeof phone === 'string' && phone.trim() ? phone.trim() : null,
      is_active: true,
    });

    if (profileError) {
      await adminClient.auth.admin.deleteUser(userId);
      return jsonResponse({ error: profileError.message }, 400);
    }

    const { error: roleError } = await adminClient.from('user_roles').insert({
      user_id: userId,
      role: 'super_admin',
      assigned_by: userId,
    });

    if (roleError) {
      await adminClient.auth.admin.deleteUser(userId);
      return jsonResponse({ error: roleError.message }, 400);
    }

    await adminClient.from('activity_logs').insert({
      user_id: userId,
      user_name: full_name.trim(),
      user_role: 'super_admin',
      action: 'Initial Super Admin Created',
      entity_type: 'user',
      entity_id: userId,
      entity_label: normalizedEmail,
      details: { method: 'bootstrap-super-admin' },
    });

    return jsonResponse({
      message: 'Initial Super Admin created successfully.',
      user: { id: userId, email: normalizedEmail, role: 'super_admin' },
    }, 201);
  } catch (err) {
    return jsonResponse({ error: err instanceof Error ? err.message : 'Unexpected server error.' }, 500);
  }
});
