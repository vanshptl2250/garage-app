-- ============================================================================
-- Secure Initial Super Admin Setup (SQL Editor Fallback)
-- Use this if you created your first user in Supabase Dashboard -> Authentication -> Users
-- Replace the placeholder values below and run in Supabase SQL Editor.
-- ============================================================================

DO $$
DECLARE
  v_email TEXT := 'owner@yourgarage.com';
  v_full_name TEXT := 'Garage Super Admin';
  v_auth_uid UUID;
  v_existing_super_admins INTEGER;
BEGIN
  SELECT count(*) INTO v_existing_super_admins
  FROM public.user_roles WHERE role = 'super_admin';

  IF v_existing_super_admins > 0 THEN
    RAISE EXCEPTION 'A Super Admin already exists. Add additional admins from the User Management panel.';
  END IF;

  SELECT id INTO v_auth_uid
  FROM auth.users WHERE lower(email) = lower(v_email) LIMIT 1;

  IF v_auth_uid IS NULL THEN
    RAISE EXCEPTION 'No auth.users record found for %. Create the user in Supabase Auth first.', v_email;
  END IF;

  INSERT INTO public.profiles (id, full_name, email, is_active)
  VALUES (v_auth_uid, v_full_name, lower(v_email), true)
  ON CONFLICT (id) DO UPDATE SET
    full_name = EXCLUDED.full_name,
    is_active = true;

  INSERT INTO public.user_roles (user_id, role, assigned_by)
  VALUES (v_auth_uid, 'super_admin', v_auth_uid)
  ON CONFLICT (user_id) DO UPDATE SET role = 'super_admin';

  INSERT INTO public.activity_logs (user_id, user_name, user_role, action, entity_type, entity_id, entity_label)
  VALUES (v_auth_uid, v_full_name, 'super_admin', 'Initial Super Admin Bootstrapped (SQL)', 'user', v_auth_uid, lower(v_email));
END;
$$;
