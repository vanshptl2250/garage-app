import { createClient } from 'https://esm.sh/@supabase/supabase-js@2.119.2';
import { corsHeaders, jsonResponse } from '../_shared/cors.ts';

const ALLOWED_ROLES = new Set(['super_admin', 'admin', 'manager', 'mechanic', 'billing_staff', 'user']);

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

    if (!supabaseUrl || !serviceRoleKey) {
      return jsonResponse({ error: 'Missing Supabase server configuration.' }, 500);
    }

    const authHeader = req.headers.get('Authorization');
    if (!authHeader || !authHeader.toLowerCase().startsWith('bearer ')) {
      return jsonResponse({ error: 'Missing Authorization Bearer token.' }, 401);
    }

    const jwt = authHeader.slice(7).trim();
    const adminClient = createClient(supabaseUrl, serviceRoleKey, {
      auth: { autoRefreshToken: false, persistSession: false },
    });

    const { data: authData, error: authError } = await adminClient.auth.getUser(jwt);
    if (authError || !authData.user) {
      return jsonResponse({ error: 'Invalid or expired authentication session.' }, 401);
    }

    const callerId = authData.user.id;

    const { data: callerProfile } = await adminClient
      .from('profiles')
      .select('id, full_name, is_active')
      .eq('id', callerId)
      .single();

    const { data: callerRoleRow } = await adminClient
      .from('user_roles')
      .select('role')
      .eq('user_id', callerId)
      .single();

    const callerRole = callerRoleRow?.role;
    if (!callerProfile?.is_active || (callerRole !== 'super_admin' && callerRole !== 'admin')) {
      return jsonResponse({ error: 'Forbidden: Admin privileges required.' }, 403);
    }

    const body = await req.json();
    const action = body?.action;

    if (action === 'list_users') {
      const [{ data: profiles, error: pErr }, { data: roles, error: rErr }, { data: authList, error: aErr }] =
        await Promise.all([
          adminClient.from('profiles').select('*').order('created_at', { ascending: false }),
          adminClient.from('user_roles').select('*'),
          adminClient.auth.admin.listUsers({ page: 1, perPage: 500 }),
        ]);

      if (pErr || rErr || aErr) {
        return jsonResponse({ error: pErr?.message || rErr?.message || aErr?.message || 'Failed to list users.' }, 500);
      }

      const roleMap = new Map((roles ?? []).map((r) => [r.user_id, r.role]));
      const authMap = new Map((authList?.users ?? []).map((u) => [u.id, u]));

      const users = (profiles ?? []).map((p) => {
        const authUser = authMap.get(p.id);
        return {
          ...p,
          role: roleMap.get(p.id) ?? 'billing_staff',
          auth_last_sign_in_at: authUser?.last_sign_in_at ?? p.last_login_at,
          auth_created_at: authUser?.created_at ?? p.created_at,
        };
      });

      return jsonResponse({ users });
    }

    if (action === 'create_user') {
      const { full_name, email, password, phone, role } = body;
      if (!full_name || typeof full_name !== 'string' || full_name.trim().length < 2) {
        return jsonResponse({ error: 'Full name must be at least 2 characters.' }, 400);
      }
      if (!email || typeof email !== 'string' || !email.includes('@')) {
        return jsonResponse({ error: 'Valid email is required.' }, 400);
      }
      if (!password || typeof password !== 'string' || password.length < 8) {
        return jsonResponse({ error: 'Password must be at least 8 characters.' }, 400);
      }
      if (!ALLOWED_ROLES.has(role)) {
        return jsonResponse({ error: 'Invalid role selected.' }, 400);
      }
      if (role === 'super_admin' && callerRole !== 'super_admin') {
        return jsonResponse({ error: 'Only a Super Admin can assign the Super Admin role.' }, 403);
      }

      const normalizedEmail = email.trim().toLowerCase();
      const { data: created, error: createErr } = await adminClient.auth.admin.createUser({
        email: normalizedEmail,
        password,
        email_confirm: true,
        user_metadata: { full_name: full_name.trim() },
      });

      if (createErr || !created.user) {
        return jsonResponse({ error: createErr?.message || 'Unable to create auth user.' }, 400);
      }

      const newId = created.user.id;
      const { error: pErr } = await adminClient.from('profiles').upsert({
        id: newId,
        full_name: full_name.trim(),
        email: normalizedEmail,
        phone: typeof phone === 'string' && phone.trim() ? phone.trim() : null,
        is_active: true,
      }, { onConflict: 'id' });

      if (pErr) {
        await adminClient.auth.admin.deleteUser(newId);
        return jsonResponse({ error: pErr.message }, 400);
      }

      const { error: rErr } = await adminClient.from('user_roles').upsert({
        user_id: newId,
        role,
        assigned_by: callerId,
      }, { onConflict: 'user_id' });

      if (rErr) {
        await adminClient.auth.admin.deleteUser(newId);
        return jsonResponse({ error: rErr.message }, 400);
      }

      if (role !== 'user') {
        await adminClient.from('customers').delete().eq('user_id', newId);
      }

      await adminClient.from('activity_logs').insert({
        user_id: callerId,
        user_name: callerProfile.full_name,
        user_role: callerRole,
        action: 'Staff User Created',
        entity_type: 'user',
        entity_id: newId,
        entity_label: `${full_name.trim()} (${role})`,
        details: { email: normalizedEmail, role },
      });

      return jsonResponse({ id: newId, email: normalizedEmail, role }, 201);
    }

    if (action === 'update_user') {
      const { user_id, full_name, phone, role, is_active } = body;
      if (!user_id) {
        return jsonResponse({ error: 'user_id is required.' }, 400);
      }
      if (user_id === callerId && is_active === false) {
        return jsonResponse({ error: 'You cannot deactivate your own account.' }, 400);
      }

      const { data: targetRoleRow } = await adminClient
        .from('user_roles')
        .select('role')
        .eq('user_id', user_id)
        .single();

      if (targetRoleRow?.role === 'super_admin' && callerRole !== 'super_admin') {
        return jsonResponse({ error: 'Only a Super Admin can modify another Super Admin account.' }, 403);
      }
      if (role && !ALLOWED_ROLES.has(role)) {
        return jsonResponse({ error: 'Invalid role.' }, 400);
      }
      if (role === 'super_admin' && callerRole !== 'super_admin') {
        return jsonResponse({ error: 'Only a Super Admin can promote a user to Super Admin.' }, 403);
      }
      if (user_id === callerId && role && role !== callerRole) {
        return jsonResponse({ error: 'You cannot change your own role.' }, 400);
      }

      const profileUpdates: Record<string, unknown> = {};
      if (typeof full_name === 'string' && full_name.trim().length >= 2) {
        profileUpdates.full_name = full_name.trim();
      }
      if (phone !== undefined) {
        profileUpdates.phone = typeof phone === 'string' && phone.trim() ? phone.trim() : null;
      }
      if (typeof is_active === 'boolean') {
        profileUpdates.is_active = is_active;
      }

      if (Object.keys(profileUpdates).length > 0) {
        const { error: uErr } = await adminClient.from('profiles').update(profileUpdates).eq('id', user_id);
        if (uErr) return jsonResponse({ error: uErr.message }, 400);
      }

      if (typeof is_active === 'boolean') {
        await adminClient.auth.admin.updateUserById(user_id, {
          ban_duration: is_active ? 'none' : '876000h',
        });
      }

      if (role) {
        const { error: rErr } = await adminClient
          .from('user_roles')
          .upsert({ user_id, role, assigned_by: callerId }, { onConflict: 'user_id' });
        if (rErr) return jsonResponse({ error: rErr.message }, 400);
      }

      await adminClient.from('activity_logs').insert({
        user_id: callerId,
        user_name: callerProfile.full_name,
        user_role: callerRole,
        action: 'Staff User Updated',
        entity_type: 'user',
        entity_id: user_id,
        entity_label: typeof full_name === 'string' ? full_name : user_id,
        details: { role, is_active },
      });

      return jsonResponse({ success: true });
    }

    if (action === 'reset_password') {
      const { user_id, new_password } = body;
      if (!user_id || typeof new_password !== 'string' || new_password.length < 8) {
        return jsonResponse({ error: 'Valid user_id and password (min 8 chars) are required.' }, 400);
      }

      const { data: targetRoleRow } = await adminClient
        .from('user_roles')
        .select('role')
        .eq('user_id', user_id)
        .single();

      if (targetRoleRow?.role === 'super_admin' && callerRole !== 'super_admin') {
        return jsonResponse({ error: 'Only a Super Admin can reset another Super Admin password.' }, 403);
      }

      const { error: pwErr } = await adminClient.auth.admin.updateUserById(user_id, {
        password: new_password,
      });

      if (pwErr) return jsonResponse({ error: pwErr.message }, 400);

      await adminClient.from('activity_logs').insert({
        user_id: callerId,
        user_name: callerProfile.full_name,
        user_role: callerRole,
        action: 'User Password Reset',
        entity_type: 'user',
        entity_id: user_id,
        entity_label: user_id,
        details: {},
      });

      return jsonResponse({ success: true });
    }

    if (action === 'delete_user') {
      const { user_id } = body;
      if (!user_id) {
        return jsonResponse({ error: 'user_id is required.' }, 400);
      }
      if (user_id === callerId) {
        return jsonResponse({ error: 'You cannot delete your own account.' }, 400);
      }

      const { data: targetRoleRow } = await adminClient
        .from('user_roles')
        .select('role')
        .eq('user_id', user_id)
        .single();

      if (targetRoleRow?.role === 'super_admin' && callerRole !== 'super_admin') {
        return jsonResponse({ error: 'Only a Super Admin can delete a Super Admin account.' }, 403);
      }

      const { error: delErr } = await adminClient.auth.admin.deleteUser(user_id);
      if (delErr) return jsonResponse({ error: delErr.message }, 400);

      await adminClient.from('activity_logs').insert({
        user_id: callerId,
        user_name: callerProfile.full_name,
        user_role: callerRole,
        action: 'Staff User Deleted',
        entity_type: 'user',
        entity_id: user_id,
        entity_label: user_id,
        details: {},
      });

      return jsonResponse({ success: true });
    }

    return jsonResponse({ error: 'Unknown action.' }, 400);
  } catch (err) {
    return jsonResponse({ error: err instanceof Error ? err.message : 'Unexpected server error.' }, 500);
  }
});
