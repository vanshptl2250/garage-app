-- ============================================================================
-- Migration 009: Developer Super Admin Separation & Strict Tenant Membership RLS
-- Goals:
--   1. Add profiles.platform_role ('super_admin' | 'admin' | NULL) assigned
--      manually ONLY in Supabase SQL Editor / service_role.
--   2. Prevent client-side API tampering of profiles.platform_role.
--   3. Keep auth.users signup trigger minimal: creates ONLY a profiles row
--      with platform_role = NULL (no auto Super Admin, no auto garage).
--   4. Strictly require an active garage_members row (has_garage_membership)
--      for ALL garage-specific data tables & garage operational RPCs.
--   5. Harden register_garage RPC so public garage owners transactionally
--      create profile + garage + garage_members(garage_owner) without ever
--      allowing Super Admin creation or mixing developer accounts with garages.
--   6. Provide get_platform_analytics() RPC for /admin/analytics.
-- ============================================================================

-- ────────────────────────────────────────────────────────────────────────────
-- 1. Add profiles.platform_role column & index
-- ────────────────────────────────────────────────────────────────────────────
ALTER TABLE public.profiles
  ADD COLUMN IF NOT EXISTS platform_role TEXT;

DO $$
BEGIN
  ALTER TABLE public.profiles DROP CONSTRAINT IF EXISTS profiles_platform_role_check;
  ALTER TABLE public.profiles
    ADD CONSTRAINT profiles_platform_role_check
    CHECK (platform_role IS NULL OR platform_role IN ('super_admin', 'admin'));
EXCEPTION WHEN OTHERS THEN NULL;
END;
$$;

CREATE INDEX IF NOT EXISTS idx_profiles_platform_role
  ON public.profiles(platform_role)
  WHERE platform_role IS NOT NULL;

-- Backfill ONLY already-manually-assigned platform admins from user_roles (never promotes regular users)
UPDATE public.profiles p
SET platform_role = ur.role,
    updated_at = NOW()
FROM public.user_roles ur
WHERE ur.user_id = p.id
  AND ur.role IN ('super_admin', 'admin')
  AND p.platform_role IS NULL;

-- Ensure every manually created auth user has a corresponding profiles row (platform_role = NULL)
INSERT INTO public.profiles (id, full_name, email, phone, is_active, platform_role)
SELECT
  au.id,
  CASE
    WHEN char_length(COALESCE(NULLIF(TRIM(au.raw_user_meta_data->>'full_name'), ''), split_part(COALESCE(au.email, 'User'), '@', 1))) >= 2
      THEN COALESCE(NULLIF(TRIM(au.raw_user_meta_data->>'full_name'), ''), split_part(COALESCE(au.email, 'User'), '@', 1))
    ELSE COALESCE(NULLIF(TRIM(au.raw_user_meta_data->>'full_name'), ''), split_part(COALESCE(au.email, 'User'), '@', 1), 'U') || ' User'
  END,
  LOWER(au.email),
  NULLIF(TRIM(au.raw_user_meta_data->>'phone'), ''),
  TRUE,
  NULL
FROM auth.users au
WHERE au.email IS NOT NULL
  AND NOT EXISTS (SELECT 1 FROM public.profiles p WHERE p.id = au.id)
ON CONFLICT (id) DO NOTHING;

-- ────────────────────────────────────────────────────────────────────────────
-- 2. Guard profiles updates & keep user_roles synced with SQL-assigned platform_role
-- ────────────────────────────────────────────────────────────────────────────
CREATE OR REPLACE FUNCTION public.guard_profile_update()
RETURNS TRIGGER
LANGUAGE plpgsql
SECURITY DEFINER
SET search_path = public
AS $$
BEGIN
  -- Whenever called through authenticated JWT / PostgREST, forbid changing platform_role.
  -- In Supabase SQL Editor / service_role sessions, auth.uid() IS NULL so SQL updates succeed.
  IF auth.uid() IS NOT NULL THEN
    IF NEW.platform_role IS DISTINCT FROM OLD.platform_role THEN
      RAISE EXCEPTION 'platform_role can only be assigned directly through Supabase SQL Editor.';
    END IF;
    IF NOT public.is_platform_admin() THEN
      IF NEW.is_active IS DISTINCT FROM OLD.is_active THEN
        RAISE EXCEPTION 'Only administrators can change account activation status.';
      END IF;
      IF NEW.email IS DISTINCT FROM OLD.email THEN
        RAISE EXCEPTION 'Email address cannot be modified directly.';
      END IF;
    END IF;
  END IF;
  RETURN NEW;
END;
$$;

CREATE OR REPLACE FUNCTION public.sync_profile_platform_role()
RETURNS TRIGGER
LANGUAGE plpgsql
SECURITY DEFINER
SET search_path = public
AS $$
BEGIN
  IF NEW.platform_role IN ('super_admin', 'admin') THEN
    INSERT INTO public.user_roles (user_id, role)
    VALUES (NEW.id, NEW.platform_role)
    ON CONFLICT (user_id) DO UPDATE
      SET role = EXCLUDED.role,
          updated_at = NOW();
  ELSIF TG_OP = 'UPDATE' AND OLD.platform_role IN ('super_admin', 'admin') AND NEW.platform_role IS NULL THEN
    DELETE FROM public.user_roles
    WHERE user_id = NEW.id AND role IN ('super_admin', 'admin');
  END IF;
  RETURN NEW;
END;
$$;

DROP TRIGGER IF EXISTS trg_sync_profile_platform_role ON public.profiles;
CREATE TRIGGER trg_sync_profile_platform_role
  AFTER INSERT OR UPDATE OF platform_role ON public.profiles
  FOR EACH ROW
  EXECUTE FUNCTION public.sync_profile_platform_role();

-- ────────────────────────────────────────────────────────────────────────────
-- 3. Auth Signup Trigger: ONLY create profile (platform_role = NULL, no garage)
-- ────────────────────────────────────────────────────────────────────────────
CREATE OR REPLACE FUNCTION public.handle_new_auth_user()
RETURNS TRIGGER
LANGUAGE plpgsql
SECURITY DEFINER
SET search_path = public
AS $$
DECLARE
  v_raw_name TEXT;
  v_full_name TEXT;
BEGIN
  v_raw_name := COALESCE(
    NULLIF(TRIM(NEW.raw_user_meta_data->>'full_name'), ''),
    NULLIF(split_part(COALESCE(NEW.email, ''), '@', 1), ''),
    'User'
  );
  v_full_name := CASE
    WHEN char_length(v_raw_name) >= 2 THEN v_raw_name
    ELSE v_raw_name || ' User'
  END;

  INSERT INTO public.profiles (id, full_name, email, phone, is_active, platform_role)
  VALUES (
    NEW.id,
    v_full_name,
    LOWER(NEW.email),
    NULLIF(TRIM(NEW.raw_user_meta_data->>'phone'), ''),
    TRUE,
    NULL
  )
  ON CONFLICT (id) DO UPDATE
    SET full_name = COALESCE(NULLIF(TRIM(EXCLUDED.full_name), ''), public.profiles.full_name),
        email = COALESCE(EXCLUDED.email, public.profiles.email),
        phone = COALESCE(EXCLUDED.phone, public.profiles.phone),
        updated_at = NOW();

  RETURN NEW;
END;
$$;

DROP TRIGGER IF EXISTS on_auth_user_created ON auth.users;
CREATE TRIGGER on_auth_user_created
  AFTER INSERT ON auth.users
  FOR EACH ROW
  EXECUTE FUNCTION public.handle_new_auth_user();

-- ────────────────────────────────────────────────────────────────────────────
-- 4. Role & strict membership helper functions
-- ────────────────────────────────────────────────────────────────────────────
CREATE OR REPLACE FUNCTION public.current_user_role()
RETURNS TEXT
LANGUAGE sql
STABLE
SECURITY DEFINER
SET search_path = public
AS $$
  SELECT CASE
    WHEN NOT public.current_user_is_active() THEN NULL
    ELSE COALESCE(
      (SELECT p.platform_role FROM public.profiles p WHERE p.id = auth.uid() AND p.platform_role IN ('super_admin', 'admin')),
      (
        SELECT gm.role
        FROM public.garage_members gm
        JOIN public.garages g ON g.id = gm.garage_id
        WHERE gm.user_id = auth.uid() AND gm.is_active = TRUE AND g.status = 'active'
        LIMIT 1
      ),
      (SELECT ur.role FROM public.user_roles ur WHERE ur.user_id = auth.uid())
    )
  END;
$$;

CREATE OR REPLACE FUNCTION public.is_super_admin()
RETURNS BOOLEAN
LANGUAGE sql
STABLE
SECURITY DEFINER
SET search_path = public
AS $$
  SELECT public.current_user_is_active() AND EXISTS (
    SELECT 1
    FROM public.profiles p
    WHERE p.id = auth.uid() AND p.platform_role = 'super_admin'
  );
$$;

CREATE OR REPLACE FUNCTION public.is_platform_admin()
RETURNS BOOLEAN
LANGUAGE sql
STABLE
SECURITY DEFINER
SET search_path = public
AS $$
  SELECT public.current_user_is_active() AND (
    EXISTS (
      SELECT 1 FROM public.profiles p
      WHERE p.id = auth.uid() AND p.platform_role IN ('super_admin', 'admin')
    )
    OR EXISTS (
      SELECT 1 FROM public.user_roles ur
      WHERE ur.user_id = auth.uid() AND ur.role IN ('super_admin', 'admin')
    )
  );
$$;

CREATE OR REPLACE FUNCTION public.is_admin()
RETURNS BOOLEAN
LANGUAGE sql
STABLE
SECURITY DEFINER
SET search_path = public
AS $$
  SELECT public.is_platform_admin();
$$;

CREATE OR REPLACE FUNCTION public.has_garage_membership(p_garage_id UUID)
RETURNS BOOLEAN
LANGUAGE sql
STABLE
SECURITY DEFINER
SET search_path = public
AS $$
  SELECT p_garage_id IS NOT NULL
    AND public.current_user_is_active()
    AND EXISTS (
      SELECT 1
      FROM public.garage_members gm
      JOIN public.garages g ON g.id = gm.garage_id
      WHERE gm.user_id = auth.uid()
        AND gm.garage_id = p_garage_id
        AND gm.is_active = TRUE
        AND g.status = 'active'
    );
$$;

CREATE OR REPLACE FUNCTION public.is_garage_staff()
RETURNS BOOLEAN
LANGUAGE sql
STABLE
SECURITY DEFINER
SET search_path = public
AS $$
  SELECT public.has_garage_membership(public.get_my_garage_id());
$$;

CREATE OR REPLACE FUNCTION public.is_garage_admin()
RETURNS BOOLEAN
LANGUAGE sql
STABLE
SECURITY DEFINER
SET search_path = public
AS $$
  SELECT public.has_garage_membership(public.get_my_garage_id())
    AND EXISTS (
      SELECT 1 FROM public.garage_members gm
      WHERE gm.user_id = auth.uid()
        AND gm.garage_id = public.get_my_garage_id()
        AND gm.is_active = TRUE
        AND gm.role IN ('garage_owner', 'manager')
    );
$$;

CREATE OR REPLACE FUNCTION public.is_staff()
RETURNS BOOLEAN
LANGUAGE sql
STABLE
SECURITY DEFINER
SET search_path = public
AS $$
  SELECT public.is_garage_staff();
$$;

CREATE OR REPLACE FUNCTION public.can_manage_billing()
RETURNS BOOLEAN
LANGUAGE sql
STABLE
SECURITY DEFINER
SET search_path = public
AS $$
  SELECT public.has_garage_membership(public.get_my_garage_id())
    AND EXISTS (
      SELECT 1 FROM public.garage_members gm
      WHERE gm.user_id = auth.uid()
        AND gm.garage_id = public.get_my_garage_id()
        AND gm.is_active = TRUE
        AND gm.role IN ('garage_owner', 'manager', 'billing_staff')
    );
$$;

CREATE OR REPLACE FUNCTION public.can_manage_inventory()
RETURNS BOOLEAN
LANGUAGE sql
STABLE
SECURITY DEFINER
SET search_path = public
AS $$
  SELECT public.has_garage_membership(public.get_my_garage_id())
    AND EXISTS (
      SELECT 1 FROM public.garage_members gm
      WHERE gm.user_id = auth.uid()
        AND gm.garage_id = public.get_my_garage_id()
        AND gm.is_active = TRUE
        AND gm.role IN ('garage_owner', 'manager')
    );
$$;

CREATE OR REPLACE FUNCTION public.can_access_repair_job(p_job_id UUID)
RETURNS BOOLEAN
LANGUAGE sql
STABLE
SECURITY DEFINER
SET search_path = public
AS $$
  SELECT EXISTS (
    SELECT 1
    FROM public.repair_jobs rj
    LEFT JOIN public.mechanics m ON m.id = rj.assigned_mechanic_id
    WHERE rj.id = p_job_id
      AND public.has_garage_membership(rj.garage_id)
      AND (
        public.can_manage_billing()
        OR rj.created_by = auth.uid()
        OR m.profile_id = auth.uid()
        OR rj.assigned_mechanic_id IS NULL
      )
  );
$$;

-- ────────────────────────────────────────────────────────────────────────────
-- 5. Enforce authorized garage membership on ALL garage-specific data tables
-- ────────────────────────────────────────────────────────────────────────────
DROP POLICY IF EXISTS "garage_customers_policy" ON public.customers;
CREATE POLICY "garage_customers_policy" ON public.customers
  FOR ALL TO authenticated
  USING (public.has_garage_membership(garage_id))
  WITH CHECK (public.has_garage_membership(garage_id));

DROP POLICY IF EXISTS "garage_vehicles_policy" ON public.vehicles;
CREATE POLICY "garage_vehicles_policy" ON public.vehicles
  FOR ALL TO authenticated
  USING (public.has_garage_membership(garage_id))
  WITH CHECK (public.has_garage_membership(garage_id));

DROP POLICY IF EXISTS "garage_mechanics_policy" ON public.mechanics;
CREATE POLICY "garage_mechanics_policy" ON public.mechanics
  FOR ALL TO authenticated
  USING (public.has_garage_membership(garage_id))
  WITH CHECK (public.has_garage_membership(garage_id));

DROP POLICY IF EXISTS "garage_products_policy" ON public.products;
CREATE POLICY "garage_products_policy" ON public.products
  FOR ALL TO authenticated
  USING (public.has_garage_membership(garage_id))
  WITH CHECK (public.has_garage_membership(garage_id));

DROP POLICY IF EXISTS "garage_labour_services_policy" ON public.labour_services;
CREATE POLICY "garage_labour_services_policy" ON public.labour_services
  FOR ALL TO authenticated
  USING (public.has_garage_membership(garage_id))
  WITH CHECK (public.has_garage_membership(garage_id));

DROP POLICY IF EXISTS "garage_suppliers_policy" ON public.suppliers;
CREATE POLICY "garage_suppliers_policy" ON public.suppliers
  FOR ALL TO authenticated
  USING (public.has_garage_membership(garage_id))
  WITH CHECK (public.has_garage_membership(garage_id));

DROP POLICY IF EXISTS "garage_repair_jobs_policy" ON public.repair_jobs;
CREATE POLICY "garage_repair_jobs_policy" ON public.repair_jobs
  FOR ALL TO authenticated
  USING (public.has_garage_membership(garage_id))
  WITH CHECK (public.has_garage_membership(garage_id));

DROP POLICY IF EXISTS "garage_job_parts_policy" ON public.repair_job_parts;
CREATE POLICY "garage_job_parts_policy" ON public.repair_job_parts
  FOR ALL TO authenticated
  USING (
    EXISTS (
      SELECT 1 FROM public.repair_jobs rj
      WHERE rj.id = repair_job_id AND public.has_garage_membership(rj.garage_id)
    )
  )
  WITH CHECK (
    EXISTS (
      SELECT 1 FROM public.repair_jobs rj
      WHERE rj.id = repair_job_id AND public.has_garage_membership(rj.garage_id)
    )
  );

DROP POLICY IF EXISTS "garage_job_services_policy" ON public.repair_job_services;
CREATE POLICY "garage_job_services_policy" ON public.repair_job_services
  FOR ALL TO authenticated
  USING (
    EXISTS (
      SELECT 1 FROM public.repair_jobs rj
      WHERE rj.id = repair_job_id AND public.has_garage_membership(rj.garage_id)
    )
  )
  WITH CHECK (
    EXISTS (
      SELECT 1 FROM public.repair_jobs rj
      WHERE rj.id = repair_job_id AND public.has_garage_membership(rj.garage_id)
    )
  );

DROP POLICY IF EXISTS "garage_invoices_select" ON public.invoices;
DROP POLICY IF EXISTS "garage_invoices_insert" ON public.invoices;
DROP POLICY IF EXISTS "garage_invoices_update_draft" ON public.invoices;
DROP POLICY IF EXISTS "garage_invoices_delete_draft" ON public.invoices;
CREATE POLICY "garage_invoices_select" ON public.invoices
  FOR SELECT TO authenticated
  USING (public.has_garage_membership(garage_id));
CREATE POLICY "garage_invoices_insert" ON public.invoices
  FOR INSERT TO authenticated
  WITH CHECK (public.has_garage_membership(garage_id) AND status = 'Draft' AND stock_deducted = FALSE);
CREATE POLICY "garage_invoices_update_draft" ON public.invoices
  FOR UPDATE TO authenticated
  USING (public.has_garage_membership(garage_id) AND status = 'Draft' AND stock_deducted = FALSE)
  WITH CHECK (public.has_garage_membership(garage_id) AND status = 'Draft' AND stock_deducted = FALSE);
CREATE POLICY "garage_invoices_delete_draft" ON public.invoices
  FOR DELETE TO authenticated
  USING (public.is_garage_admin() AND public.has_garage_membership(garage_id) AND status = 'Draft' AND stock_deducted = FALSE);

DROP POLICY IF EXISTS "garage_invoice_items_select" ON public.invoice_items;
DROP POLICY IF EXISTS "garage_invoice_items_modify_draft" ON public.invoice_items;
CREATE POLICY "garage_invoice_items_select" ON public.invoice_items
  FOR SELECT TO authenticated
  USING (
    EXISTS (
      SELECT 1 FROM public.invoices inv
      WHERE inv.id = invoice_id AND public.has_garage_membership(inv.garage_id)
    )
  );
CREATE POLICY "garage_invoice_items_modify_draft" ON public.invoice_items
  FOR ALL TO authenticated
  USING (
    EXISTS (
      SELECT 1 FROM public.invoices inv
      WHERE inv.id = invoice_id
        AND public.has_garage_membership(inv.garage_id)
        AND inv.status = 'Draft'
        AND inv.stock_deducted = FALSE
    )
  )
  WITH CHECK (
    EXISTS (
      SELECT 1 FROM public.invoices inv
      WHERE inv.id = invoice_id
        AND public.has_garage_membership(inv.garage_id)
        AND inv.status = 'Draft'
        AND inv.stock_deducted = FALSE
    )
  );

DROP POLICY IF EXISTS "garage_payments_select" ON public.payments;
CREATE POLICY "garage_payments_select" ON public.payments
  FOR SELECT TO authenticated
  USING (public.has_garage_membership(garage_id));

DROP POLICY IF EXISTS "garage_stock_transactions_select" ON public.stock_transactions;
CREATE POLICY "garage_stock_transactions_select" ON public.stock_transactions
  FOR SELECT TO authenticated
  USING (public.has_garage_membership(garage_id));

DROP POLICY IF EXISTS "garage_settings_policy" ON public.garage_settings;
CREATE POLICY "garage_settings_policy" ON public.garage_settings
  FOR ALL TO authenticated
  USING (public.has_garage_membership(garage_id))
  WITH CHECK (public.has_garage_membership(garage_id));

-- Keep product_categories readable by garage staff or platform admins; writable only by platform admins
DROP POLICY IF EXISTS "categories_select_staff" ON public.product_categories;
CREATE POLICY "categories_select_staff" ON public.product_categories
  FOR SELECT TO authenticated
  USING (public.is_platform_admin() OR public.is_garage_staff());

-- Keep activity_logs readable by platform admins globally or garage admins for their own garage
DROP POLICY IF EXISTS "garage_activity_logs_select" ON public.activity_logs;
DROP POLICY IF EXISTS "garage_activity_logs_insert" ON public.activity_logs;
CREATE POLICY "garage_activity_logs_select" ON public.activity_logs
  FOR SELECT TO authenticated
  USING (
    public.is_platform_admin()
    OR (public.is_garage_admin() AND public.has_garage_membership(garage_id))
  );
CREATE POLICY "garage_activity_logs_insert" ON public.activity_logs
  FOR INSERT TO authenticated
  WITH CHECK (
    (public.is_platform_admin() OR public.is_garage_staff())
    AND (user_id IS NULL OR user_id = auth.uid())
    AND (
      (public.is_platform_admin() AND garage_id IS NULL)
      OR public.has_garage_membership(garage_id)
    )
  );

-- ────────────────────────────────────────────────────────────────────────────
-- 6. Tighten garage operational RPCs to enforce membership & harden register_garage
-- ────────────────────────────────────────────────────────────────────────────
CREATE OR REPLACE FUNCTION public.register_garage(
  p_garage_name  TEXT,
  p_owner_name   TEXT,
  p_phone        TEXT DEFAULT NULL,
  p_address      TEXT DEFAULT NULL,
  p_city         TEXT DEFAULT NULL,
  p_state        TEXT DEFAULT NULL,
  p_email        TEXT DEFAULT NULL
)
RETURNS JSONB
LANGUAGE plpgsql
SECURITY DEFINER
SET search_path = public
AS $$
DECLARE
  v_garage_id UUID;
  v_user_id   UUID := auth.uid();
  v_email     TEXT;
  v_platform_role TEXT;
BEGIN
  IF v_user_id IS NULL THEN
    RAISE EXCEPTION 'Not authenticated';
  END IF;

  IF NULLIF(TRIM(p_garage_name), '') IS NULL THEN
    RAISE EXCEPTION 'Garage name is required.';
  END IF;

  IF NULLIF(TRIM(p_owner_name), '') IS NULL THEN
    RAISE EXCEPTION 'Owner name is required.';
  END IF;

  SELECT LOWER(email) INTO v_email FROM auth.users WHERE id = v_user_id;
  SELECT p.platform_role INTO v_platform_role FROM public.profiles p WHERE p.id = v_user_id;

  IF v_platform_role IN ('super_admin', 'admin') THEN
    RAISE EXCEPTION 'Platform Super Admin / Admin accounts cannot register a garage.';
  END IF;

  IF EXISTS (
    SELECT 1 FROM public.user_roles ur
    WHERE ur.user_id = v_user_id AND ur.role IN ('super_admin', 'admin')
  ) THEN
    RAISE EXCEPTION 'Platform Super Admin / Admin accounts cannot register a garage.';
  END IF;

  -- Create or update user profile WITHOUT platform-admin privileges
  INSERT INTO public.profiles (id, full_name, email, phone, is_active, platform_role)
  VALUES (
    v_user_id,
    TRIM(p_owner_name),
    COALESCE(NULLIF(LOWER(TRIM(p_email)), ''), v_email),
    NULLIF(TRIM(p_phone), ''),
    TRUE,
    NULL
  )
  ON CONFLICT (id) DO UPDATE
    SET full_name = TRIM(EXCLUDED.full_name),
        phone = COALESCE(EXCLUDED.phone, public.profiles.phone),
        updated_at = NOW();

  -- Create garage record
  INSERT INTO public.garages (name, owner_name, phone, address, city, state, email, status)
  VALUES (
    TRIM(p_garage_name),
    TRIM(p_owner_name),
    NULLIF(TRIM(p_phone), ''),
    NULLIF(TRIM(p_address), ''),
    NULLIF(TRIM(p_city), ''),
    NULLIF(TRIM(p_state), ''),
    COALESCE(NULLIF(LOWER(TRIM(p_email)), ''), v_email),
    'active'
  )
  RETURNING id INTO v_garage_id;

  -- Connect user_id <-> garage_id with role 'garage_owner'
  INSERT INTO public.garage_members (garage_id, user_id, role, is_active, joined_at)
  VALUES (v_garage_id, v_user_id, 'garage_owner', TRUE, NOW())
  ON CONFLICT (garage_id, user_id) DO UPDATE SET role = 'garage_owner', is_active = TRUE;

  -- Assign garage_owner role (never super_admin/admin)
  INSERT INTO public.user_roles (user_id, role)
  VALUES (v_user_id, 'garage_owner')
  ON CONFLICT (user_id) DO UPDATE
    SET role = CASE
      WHEN public.user_roles.role IN ('super_admin', 'admin') THEN public.user_roles.role
      ELSE 'garage_owner'
    END,
    updated_at = NOW();

  -- Default garage settings
  INSERT INTO public.garage_settings (
    garage_id, garage_name, owner_name, contact_number, email, address, state,
    invoice_prefix, next_invoice_number, job_card_prefix, next_job_card_number,
    tax_enabled, tax_mode, default_parts_gst, default_labour_gst,
    currency, date_format
  ) VALUES (
    v_garage_id,
    TRIM(p_garage_name),
    TRIM(p_owner_name),
    NULLIF(TRIM(p_phone), ''),
    COALESCE(NULLIF(LOWER(TRIM(p_email)), ''), v_email),
    NULLIF(TRIM(p_address), ''),
    NULLIF(TRIM(p_state), ''),
    'INV', 1001, 'JC', 1001,
    TRUE, 'exclusive', 18, 18,
    'INR', 'DD/MM/YYYY'
  );

  -- Default subscription
  INSERT INTO public.subscriptions (garage_id, plan, status)
  VALUES (v_garage_id, 'free', 'active');

  -- Baseline labour services copied from defaults
  INSERT INTO public.labour_services (
    garage_id, name, description, standard_charge, estimated_duration_minutes, gst_percentage, is_active
  )
  SELECT
    v_garage_id, ls.name, ls.description, ls.standard_charge, ls.estimated_duration_minutes, ls.gst_percentage, TRUE
  FROM public.labour_services ls
  WHERE ls.garage_id IS NULL
  ON CONFLICT DO NOTHING;

  RETURN jsonb_build_object(
    'garage_id', v_garage_id,
    'garage_name', TRIM(p_garage_name)
  );
END;
$$;

CREATE OR REPLACE FUNCTION public.recalculate_invoice_totals(p_invoice_id UUID)
RETURNS public.invoices
LANGUAGE plpgsql
SECURITY DEFINER
SET search_path = public
AS $$
DECLARE
  v_inv public.invoices%ROWTYPE;
  v_parts_sub NUMERIC(12, 2) := 0;
  v_labour_sub NUMERIC(12, 2) := 0;
  v_add_sub NUMERIC(12, 2) := 0;
  v_subtotal NUMERIC(12, 2) := 0;
  v_discount NUMERIC(12, 2) := 0;
  v_factor NUMERIC := 1;
  v_taxable_total NUMERIC(12, 2) := 0;
  v_tax_total NUMERIC(12, 2) := 0;
  v_cgst NUMERIC(12, 2) := 0;
  v_sgst NUMERIC(12, 2) := 0;
  v_grand NUMERIC(12, 2) := 0;
  v_item RECORD;
  v_line_gross NUMERIC(12, 2);
  v_line_after_disc NUMERIC(12, 2);
  v_item_taxable NUMERIC(12, 2);
  v_item_tax NUMERIC(12, 2);
  v_item_total NUMERIC(12, 2);
BEGIN
  SELECT * INTO v_inv FROM public.invoices WHERE id = p_invoice_id FOR UPDATE;
  IF NOT FOUND THEN
    RAISE EXCEPTION 'Invoice not found.';
  END IF;

  IF NOT public.has_garage_membership(v_inv.garage_id) THEN
    RAISE EXCEPTION 'Permission denied: authorized garage membership required.';
  END IF;

  IF v_inv.status <> 'Draft' THEN
    RAISE EXCEPTION 'Only Draft invoices can be recalculated.';
  END IF;

  SELECT
    COALESCE(SUM(CASE WHEN item_type = 'part' THEN quantity * unit_price ELSE 0 END), 0),
    COALESCE(SUM(CASE WHEN item_type = 'labour' THEN quantity * unit_price ELSE 0 END), 0),
    COALESCE(SUM(CASE WHEN item_type = 'additional' THEN quantity * unit_price ELSE 0 END), 0)
  INTO v_parts_sub, v_labour_sub, v_add_sub
  FROM public.invoice_items
  WHERE invoice_id = p_invoice_id;

  IF v_add_sub = 0 AND COALESCE(v_inv.additional_charges, 0) > 0 THEN
    v_add_sub := v_inv.additional_charges;
  END IF;

  v_subtotal := ROUND(v_parts_sub + v_labour_sub + v_add_sub, 2);

  IF v_inv.discount_type = 'percentage' THEN
    v_discount := ROUND(v_subtotal * LEAST(GREATEST(v_inv.discount_value, 0), 100) / 100.0, 2);
  ELSE
    v_discount := ROUND(LEAST(GREATEST(v_inv.discount_value, 0), v_subtotal), 2);
  END IF;

  IF v_subtotal > 0 THEN
    v_factor := (v_subtotal - v_discount) / v_subtotal;
  ELSE
    v_factor := 0;
  END IF;

  FOR v_item IN
    SELECT * FROM public.invoice_items WHERE invoice_id = p_invoice_id
  LOOP
    v_line_gross := ROUND(v_item.quantity * v_item.unit_price, 2);
    v_line_after_disc := ROUND(v_line_gross * v_factor, 2);

    IF v_inv.tax_mode = 'none' OR v_item.gst_percentage = 0 THEN
      v_item_taxable := v_line_after_disc;
      v_item_tax := 0;
      v_item_total := v_line_after_disc;
    ELSIF v_inv.tax_mode = 'inclusive' THEN
      v_item_taxable := ROUND(v_line_after_disc / (1.0 + (v_item.gst_percentage / 100.0)), 2);
      v_item_tax := ROUND(v_line_after_disc - v_item_taxable, 2);
      v_item_total := v_line_after_disc;
    ELSE
      v_item_taxable := v_line_after_disc;
      v_item_tax := ROUND(v_line_after_disc * (v_item.gst_percentage / 100.0), 2);
      v_item_total := ROUND(v_item_taxable + v_item_tax, 2);
    END IF;

    UPDATE public.invoice_items
    SET
      taxable_amount = v_item_taxable,
      tax_amount = v_item_tax,
      line_total = v_item_total
    WHERE id = v_item.id;

    v_taxable_total := v_taxable_total + v_item_taxable;
    v_tax_total := v_tax_total + v_item_tax;
    v_grand := v_grand + v_item_total;
  END LOOP;

  v_cgst := ROUND(v_tax_total / 2.0, 2);
  v_sgst := ROUND(v_tax_total - v_cgst, 2);

  UPDATE public.invoices
  SET
    parts_subtotal = v_parts_sub,
    labour_subtotal = v_labour_sub,
    additional_charges = v_add_sub,
    subtotal = v_subtotal,
    discount_amount = v_discount,
    taxable_amount = ROUND(v_taxable_total, 2),
    cgst_amount = v_cgst,
    sgst_amount = v_sgst,
    igst_amount = 0,
    tax_amount = ROUND(v_tax_total, 2),
    grand_total = ROUND(v_grand, 2),
    balance_due = GREATEST(ROUND(v_grand - amount_paid, 2), 0)
  WHERE id = p_invoice_id
  RETURNING * INTO v_inv;

  RETURN v_inv;
END;
$$;

CREATE OR REPLACE FUNCTION public.adjust_product_stock(
  p_product_id       UUID,
  p_transaction_type TEXT,
  p_quantity_change  INTEGER,
  p_unit_cost        NUMERIC DEFAULT NULL,
  p_supplier_id      UUID    DEFAULT NULL,
  p_notes            TEXT    DEFAULT NULL
)
RETURNS public.products
LANGUAGE plpgsql
SECURITY DEFINER
SET search_path = public
AS $$
DECLARE
  v_product   public.products%ROWTYPE;
  v_new_stock INTEGER;
BEGIN
  IF NOT public.can_manage_inventory() THEN
    RAISE EXCEPTION 'Only authorized garage managers and owners can adjust inventory stock.';
  END IF;

  IF p_transaction_type NOT IN ('purchase', 'adjustment_in', 'adjustment_out', 'opening_stock') THEN
    RAISE EXCEPTION 'Invalid stock adjustment type: %', p_transaction_type;
  END IF;

  IF p_quantity_change = 0 THEN
    RAISE EXCEPTION 'Quantity change must be non-zero.';
  END IF;

  IF p_transaction_type IN ('purchase', 'adjustment_in', 'opening_stock') AND p_quantity_change < 0 THEN
    RAISE EXCEPTION 'Quantity change must be positive for incoming stock.';
  END IF;

  IF p_transaction_type = 'adjustment_out' AND p_quantity_change > 0 THEN
    p_quantity_change := -p_quantity_change;
  END IF;

  SELECT * INTO v_product FROM public.products WHERE id = p_product_id FOR UPDATE;
  IF NOT FOUND THEN
    RAISE EXCEPTION 'Product not found.';
  END IF;

  IF NOT public.has_garage_membership(v_product.garage_id) THEN
    RAISE EXCEPTION 'Permission denied: authorized garage membership required for this product.';
  END IF;

  v_new_stock := v_product.available_stock + p_quantity_change;
  IF v_new_stock < 0 THEN
    RAISE EXCEPTION 'Insufficient stock for %. Available: %, requested deduction: %',
      v_product.name, v_product.available_stock, abs(p_quantity_change);
  END IF;

  PERFORM set_config('garage.allow_stock_mutation', 'true', TRUE);

  UPDATE public.products
  SET
    available_stock = v_new_stock,
    purchase_price = CASE
      WHEN p_transaction_type = 'purchase' AND p_unit_cost IS NOT NULL AND p_unit_cost >= 0
      THEN p_unit_cost ELSE purchase_price
    END
  WHERE id = p_product_id
  RETURNING * INTO v_product;

  INSERT INTO public.stock_transactions (
    garage_id, product_id, transaction_type, quantity_change, previous_stock, new_stock,
    unit_cost, supplier_id, reference_type, reference_id, notes, created_by
  ) VALUES (
    v_product.garage_id, p_product_id, p_transaction_type, p_quantity_change,
    v_product.available_stock - p_quantity_change, v_new_stock,
    COALESCE(p_unit_cost, v_product.purchase_price), COALESCE(p_supplier_id, v_product.supplier_id),
    'manual_adjustment', p_product_id, p_notes, auth.uid()
  );

  PERFORM public.write_activity_log(
    'Inventory Stock Adjusted',
    'product',
    v_product.id,
    v_product.name,
    jsonb_build_object(
      'transaction_type', p_transaction_type,
      'quantity_change', p_quantity_change,
      'new_stock', v_new_stock
    ),
    v_product.garage_id
  );

  RETURN v_product;
END;
$$;

CREATE OR REPLACE FUNCTION public.finalize_invoice(p_invoice_id UUID)
RETURNS public.invoices
LANGUAGE plpgsql
SECURITY DEFINER
SET search_path = public
AS $$
DECLARE
  v_inv          public.invoices%ROWTYPE;
  v_settings     public.garage_settings%ROWTYPE;
  v_customer     public.customers%ROWTYPE;
  v_vehicle      public.vehicles%ROWTYPE;
  v_part_req     RECORD;
  v_product      public.products%ROWTYPE;
  v_final_number TEXT;
  v_new_status   TEXT;
BEGIN
  IF NOT public.is_garage_staff() THEN
    RAISE EXCEPTION 'Unauthorized: active garage membership required.';
  END IF;

  SELECT * INTO v_inv FROM public.invoices WHERE id = p_invoice_id FOR UPDATE;
  IF NOT FOUND THEN
    RAISE EXCEPTION 'Invoice not found.';
  END IF;

  IF NOT public.has_garage_membership(v_inv.garage_id) THEN
    RAISE EXCEPTION 'Permission denied: authorized garage membership required to finalize this invoice.';
  END IF;

  IF NOT (
    public.can_manage_billing()
    OR (v_inv.repair_job_id IS NOT NULL AND public.can_access_repair_job(v_inv.repair_job_id))
    OR v_inv.created_by = auth.uid()
  ) THEN
    RAISE EXCEPTION 'Permission denied to finalize this invoice.';
  END IF;

  IF v_inv.status <> 'Draft' OR v_inv.stock_deducted THEN
    RAISE EXCEPTION 'Invoice is already finalized or cannot be finalized in status: %', v_inv.status;
  END IF;

  v_inv := public.recalculate_invoice_totals(p_invoice_id);

  IF NOT EXISTS (SELECT 1 FROM public.invoice_items WHERE invoice_id = p_invoice_id) THEN
    RAISE EXCEPTION 'Cannot finalize an empty invoice. Add at least one spare part, service, or charge.';
  END IF;

  FOR v_part_req IN
    SELECT ii.product_id, SUM(ii.quantity)::INTEGER AS req_qty
    FROM public.invoice_items ii
    WHERE ii.invoice_id = p_invoice_id AND ii.item_type = 'part' AND ii.product_id IS NOT NULL
    GROUP BY ii.product_id
    ORDER BY ii.product_id
  LOOP
    SELECT * INTO v_product FROM public.products WHERE id = v_part_req.product_id FOR UPDATE;
    IF NOT FOUND THEN
      RAISE EXCEPTION 'Referenced spare part no longer exists.';
    END IF;
    IF v_product.available_stock < v_part_req.req_qty THEN
      RAISE EXCEPTION 'Insufficient stock for "%" (SKU: %). Available: %, Required: %',
        v_product.name, v_product.sku, v_product.available_stock, v_part_req.req_qty;
    END IF;
  END LOOP;

  SELECT * INTO v_settings FROM public.garage_settings WHERE garage_id = v_inv.garage_id FOR UPDATE;
  IF v_inv.invoice_number LIKE 'DRAFT-%' AND FOUND THEN
    v_final_number := rtrim(v_settings.invoice_prefix, '-') || '-' || lpad(v_settings.next_invoice_number::TEXT, 4, '0');
    UPDATE public.garage_settings
    SET next_invoice_number = v_settings.next_invoice_number + 1
    WHERE id = v_settings.id;
  ELSE
    v_final_number := v_inv.invoice_number;
  END IF;

  PERFORM set_config('garage.allow_stock_mutation', 'true', TRUE);
  FOR v_part_req IN
    SELECT ii.product_id, SUM(ii.quantity)::INTEGER AS req_qty
    FROM public.invoice_items ii
    WHERE ii.invoice_id = p_invoice_id AND ii.item_type = 'part' AND ii.product_id IS NOT NULL
    GROUP BY ii.product_id
    ORDER BY ii.product_id
  LOOP
    SELECT * INTO v_product FROM public.products WHERE id = v_part_req.product_id;

    UPDATE public.products
    SET available_stock = available_stock - v_part_req.req_qty
    WHERE id = v_part_req.product_id;

    INSERT INTO public.stock_transactions (
      garage_id, product_id, transaction_type, quantity_change, previous_stock, new_stock,
      unit_cost, reference_type, reference_id, notes, created_by
    ) VALUES (
      v_inv.garage_id, v_part_req.product_id, 'sale_deduction', -v_part_req.req_qty,
      v_product.available_stock, v_product.available_stock - v_part_req.req_qty,
      v_product.purchase_price, 'invoice', p_invoice_id,
      'Deducted on invoice finalization: ' || v_final_number, auth.uid()
    );
  END LOOP;

  SELECT * INTO v_customer FROM public.customers WHERE id = v_inv.customer_id;
  SELECT * INTO v_vehicle FROM public.vehicles WHERE id = v_inv.vehicle_id;

  v_new_status := CASE
    WHEN v_inv.balance_due <= 0 AND (v_inv.grand_total = 0 OR v_inv.amount_paid >= v_inv.grand_total) THEN 'Paid'
    WHEN v_inv.amount_paid > 0 THEN 'Partially Paid'
    ELSE 'Finalized'
  END;

  UPDATE public.invoices
  SET
    invoice_number = v_final_number,
    status = v_new_status,
    stock_deducted = TRUE,
    finalized_at = NOW(),
    finalized_by = auth.uid(),
    terms_and_conditions = COALESCE(NULLIF(TRIM(v_inv.terms_and_conditions), ''), v_settings.terms_and_conditions),
    snapshot_garage = jsonb_build_object(
      'garage_name', v_settings.garage_name,
      'logo_url', v_settings.logo_url,
      'address', v_settings.address,
      'state', v_settings.state,
      'contact_number', v_settings.contact_number,
      'whatsapp_number', v_settings.whatsapp_number,
      'email', v_settings.email,
      'gstin', v_settings.gstin,
      'invoice_footer', v_settings.invoice_footer,
      'currency', v_settings.currency
    ),
    snapshot_customer = jsonb_build_object(
      'customer_code', v_customer.customer_code,
      'full_name', v_customer.full_name,
      'mobile_number', v_customer.mobile_number,
      'whatsapp_number', v_customer.whatsapp_number,
      'address', v_customer.address,
      'city', v_customer.city
    ),
    snapshot_vehicle = jsonb_build_object(
      'vehicle_code', v_vehicle.vehicle_code,
      'vehicle_type', v_vehicle.vehicle_type,
      'brand', v_vehicle.brand,
      'model', v_vehicle.model,
      'registration_number', v_vehicle.registration_number,
      'current_odometer', v_vehicle.current_odometer
    )
  WHERE id = p_invoice_id
  RETURNING * INTO v_inv;

  IF v_inv.repair_job_id IS NOT NULL THEN
    UPDATE public.repair_jobs
    SET final_bill_amount = v_inv.grand_total
    WHERE id = v_inv.repair_job_id;
  END IF;

  PERFORM public.write_activity_log(
    'Invoice Finalized',
    'invoice',
    v_inv.id,
    v_inv.invoice_number,
    jsonb_build_object('grand_total', v_inv.grand_total, 'status', v_inv.status),
    v_inv.garage_id
  );

  RETURN v_inv;
END;
$$;

CREATE OR REPLACE FUNCTION public.cancel_invoice(p_invoice_id UUID, p_reason TEXT DEFAULT 'Cancelled by staff')
RETURNS public.invoices
LANGUAGE plpgsql
SECURITY DEFINER
SET search_path = public
AS $$
DECLARE
  v_inv      public.invoices%ROWTYPE;
  v_part_req RECORD;
  v_product  public.products%ROWTYPE;
BEGIN
  IF NOT public.can_manage_billing() THEN
    RAISE EXCEPTION 'Only authorized garage billing staff, managers, or owners can cancel invoices.';
  END IF;

  SELECT * INTO v_inv FROM public.invoices WHERE id = p_invoice_id FOR UPDATE;
  IF NOT FOUND THEN
    RAISE EXCEPTION 'Invoice not found.';
  END IF;

  IF NOT public.has_garage_membership(v_inv.garage_id) THEN
    RAISE EXCEPTION 'Permission denied: authorized garage membership required.';
  END IF;

  IF v_inv.status = 'Cancelled' THEN
    RAISE EXCEPTION 'Invoice is already cancelled.';
  END IF;

  IF v_inv.stock_deducted THEN
    PERFORM set_config('garage.allow_stock_mutation', 'true', TRUE);
    FOR v_part_req IN
      SELECT ii.product_id, SUM(ii.quantity)::INTEGER AS restore_qty
      FROM public.invoice_items ii
      WHERE ii.invoice_id = p_invoice_id AND ii.item_type = 'part' AND ii.product_id IS NOT NULL
      GROUP BY ii.product_id
      ORDER BY ii.product_id
    LOOP
      SELECT * INTO v_product FROM public.products WHERE id = v_part_req.product_id FOR UPDATE;

      UPDATE public.products
      SET available_stock = available_stock + v_part_req.restore_qty
      WHERE id = v_part_req.product_id;

      INSERT INTO public.stock_transactions (
        garage_id, product_id, transaction_type, quantity_change, previous_stock, new_stock,
        unit_cost, reference_type, reference_id, notes, created_by
      ) VALUES (
        v_inv.garage_id, v_part_req.product_id, 'sale_reversal', v_part_req.restore_qty,
        v_product.available_stock, v_product.available_stock + v_part_req.restore_qty,
        v_product.purchase_price, 'invoice', p_invoice_id,
        'Restored on invoice cancellation: ' || v_inv.invoice_number, auth.uid()
      );
    END LOOP;
  END IF;

  UPDATE public.invoices
  SET
    status = 'Cancelled',
    stock_deducted = FALSE,
    cancelled_at = NOW(),
    cancellation_reason = COALESCE(NULLIF(TRIM(p_reason), ''), 'Cancelled')
  WHERE id = p_invoice_id
  RETURNING * INTO v_inv;

  PERFORM public.write_activity_log(
    'Invoice Cancelled',
    'invoice',
    v_inv.id,
    v_inv.invoice_number,
    jsonb_build_object('reason', v_inv.cancellation_reason),
    v_inv.garage_id
  );

  RETURN v_inv;
END;
$$;

CREATE OR REPLACE FUNCTION public.record_invoice_payment(
  p_invoice_id       UUID,
  p_amount           NUMERIC,
  p_payment_method   TEXT,
  p_payment_type     TEXT DEFAULT 'Payment',
  p_reference_number TEXT DEFAULT NULL,
  p_notes            TEXT DEFAULT NULL
)
RETURNS public.payments
LANGUAGE plpgsql
SECURITY DEFINER
SET search_path = public
AS $$
DECLARE
  v_inv         public.invoices%ROWTYPE;
  v_payment     public.payments%ROWTYPE;
  v_new_paid    NUMERIC(12, 2);
  v_new_balance NUMERIC(12, 2);
  v_new_status  TEXT;
  v_amount      NUMERIC(12, 2) := ROUND(p_amount, 2);
BEGIN
  IF NOT public.is_garage_staff() THEN
    RAISE EXCEPTION 'Unauthorized: active garage membership required.';
  END IF;

  IF v_amount <= 0 THEN
    RAISE EXCEPTION 'Payment amount must be greater than zero.';
  END IF;

  SELECT * INTO v_inv FROM public.invoices WHERE id = p_invoice_id FOR UPDATE;
  IF NOT FOUND THEN
    RAISE EXCEPTION 'Invoice not found.';
  END IF;

  IF NOT public.has_garage_membership(v_inv.garage_id) THEN
    RAISE EXCEPTION 'Permission denied: authorized garage membership required.';
  END IF;

  IF NOT (
    public.can_manage_billing()
    OR (v_inv.repair_job_id IS NOT NULL AND public.can_access_repair_job(v_inv.repair_job_id))
    OR v_inv.created_by = auth.uid()
  ) THEN
    RAISE EXCEPTION 'Permission denied to record payment for this invoice.';
  END IF;

  IF p_payment_type IN ('Payment', 'Advance') THEN
    IF v_inv.status = 'Cancelled' THEN
      RAISE EXCEPTION 'Cannot record payments against a cancelled invoice.';
    END IF;
    IF p_payment_type = 'Payment' AND v_inv.status = 'Draft' THEN
      RAISE EXCEPTION 'Finalize the invoice before recording a standard payment (or select Advance).';
    END IF;
    IF v_amount > v_inv.balance_due THEN
      RAISE EXCEPTION 'Payment amount (₹%) exceeds remaining balance (₹%).', v_amount, v_inv.balance_due;
    END IF;
    v_new_paid := ROUND(v_inv.amount_paid + v_amount, 2);
  ELSIF p_payment_type IN ('Refund', 'Reversal') THEN
    IF v_amount > v_inv.amount_paid THEN
      RAISE EXCEPTION 'Refund/reversal (₹%) cannot exceed total amount paid (₹%).', v_amount, v_inv.amount_paid;
    END IF;
    v_new_paid := ROUND(v_inv.amount_paid - v_amount, 2);
  ELSE
    RAISE EXCEPTION 'Invalid payment type: %', p_payment_type;
  END IF;

  v_new_balance := GREATEST(ROUND(v_inv.grand_total - v_new_paid, 2), 0);

  IF v_inv.status IN ('Draft', 'Cancelled') THEN
    v_new_status := v_inv.status;
  ELSIF v_new_balance = 0 AND v_new_paid >= v_inv.grand_total THEN
    v_new_status := 'Paid';
  ELSIF v_new_paid > 0 THEN
    v_new_status := 'Partially Paid';
  ELSE
    v_new_status := 'Finalized';
  END IF;

  INSERT INTO public.payments (
    garage_id, invoice_id, customer_id, amount, payment_method, payment_type,
    reference_number, notes, received_by
  ) VALUES (
    v_inv.garage_id, p_invoice_id, v_inv.customer_id, v_amount, p_payment_method, p_payment_type,
    NULLIF(TRIM(p_reference_number), ''), NULLIF(TRIM(p_notes), ''), auth.uid()
  )
  RETURNING * INTO v_payment;

  UPDATE public.invoices
  SET
    amount_paid = v_new_paid,
    balance_due = v_new_balance,
    status = v_new_status
  WHERE id = p_invoice_id;

  PERFORM public.write_activity_log(
    p_payment_type || ' Recorded',
    'payment',
    v_payment.id,
    v_payment.receipt_number || ' (' || v_inv.invoice_number || ')',
    jsonb_build_object(
      'invoice_id', p_invoice_id,
      'amount', v_amount,
      'method', p_payment_method,
      'type', p_payment_type
    ),
    v_inv.garage_id
  );

  RETURN v_payment;
END;
$$;

-- ────────────────────────────────────────────────────────────────────────────
-- 7. Platform Analytics RPC (/admin/analytics) — platform admins only
-- ────────────────────────────────────────────────────────────────────────────
CREATE OR REPLACE FUNCTION public.get_platform_analytics()
RETURNS JSONB
LANGUAGE plpgsql
SECURITY DEFINER
SET search_path = public
AS $$
DECLARE
  v_daily_logins JSONB;
  v_daily_garages JSONB;
  v_top_garages JSONB;
  v_recent_logins JSONB;
BEGIN
  IF NOT public.is_platform_admin() THEN
    RAISE EXCEPTION 'Platform admin access required';
  END IF;

  SELECT COALESCE(jsonb_agg(row_to_json(d) ORDER BY d.day), '[]'::JSONB)
  INTO v_daily_logins
  FROM (
    SELECT
      to_char(gs.day, 'YYYY-MM-DD') AS day,
      COALESCE(COUNT(ll.id), 0)::INTEGER AS logins
    FROM generate_series(CURRENT_DATE - INTERVAL '13 days', CURRENT_DATE, INTERVAL '1 day') AS gs(day)
    LEFT JOIN public.login_logs ll
      ON ll.logged_in_at >= gs.day AND ll.logged_in_at < gs.day + INTERVAL '1 day'
    GROUP BY gs.day
  ) d;

  SELECT COALESCE(jsonb_agg(row_to_json(r) ORDER BY r.day), '[]'::JSONB)
  INTO v_daily_garages
  FROM (
    SELECT
      to_char(gs.day, 'YYYY-MM-DD') AS day,
      COALESCE(COUNT(g.id), 0)::INTEGER AS registrations
    FROM generate_series(CURRENT_DATE - INTERVAL '13 days', CURRENT_DATE, INTERVAL '1 day') AS gs(day)
    LEFT JOIN public.garages g
      ON g.created_at >= gs.day AND g.created_at < gs.day + INTERVAL '1 day'
    GROUP BY gs.day
  ) r;

  SELECT COALESCE(jsonb_agg(row_to_json(t)), '[]'::JSONB)
  INTO v_top_garages
  FROM (
    SELECT
      g.id,
      g.name,
      g.owner_name,
      g.status,
      g.created_at,
      (SELECT COUNT(*)::INTEGER FROM public.garage_members gm WHERE gm.garage_id = g.id AND gm.is_active = TRUE) AS staff_count,
      (SELECT COUNT(*)::INTEGER FROM public.repair_jobs rj WHERE rj.garage_id = g.id) AS repair_jobs_count,
      (SELECT COUNT(*)::INTEGER FROM public.invoices inv WHERE inv.garage_id = g.id) AS invoices_count
    FROM public.garages g
    ORDER BY repair_jobs_count DESC, g.created_at DESC
    LIMIT 20
  ) t;

  SELECT COALESCE(jsonb_agg(row_to_json(l)), '[]'::JSONB)
  INTO v_recent_logins
  FROM (
    SELECT
      ll.id,
      ll.logged_in_at,
      p.full_name,
      p.email,
      COALESCE(p.platform_role, ur.role) AS role,
      g.name AS garage_name
    FROM public.login_logs ll
    LEFT JOIN public.profiles p ON p.id = ll.user_id
    LEFT JOIN public.user_roles ur ON ur.user_id = ll.user_id
    LEFT JOIN public.garages g ON g.id = ll.garage_id
    ORDER BY ll.logged_in_at DESC
    LIMIT 25
  ) l;

  RETURN jsonb_build_object(
    'daily_logins', v_daily_logins,
    'daily_registrations', v_daily_garages,
    'garage_usage', v_top_garages,
    'recent_logins', v_recent_logins
  );
END;
$$;

GRANT EXECUTE ON FUNCTION public.is_super_admin() TO authenticated;
GRANT EXECUTE ON FUNCTION public.has_garage_membership(UUID) TO authenticated;
GRANT EXECUTE ON FUNCTION public.get_platform_analytics() TO authenticated;

-- Tighten garage_members policies so only platform admins or garage owners/managers manage members
DROP POLICY IF EXISTS "platform_admin_all_members"  ON public.garage_members;
DROP POLICY IF EXISTS "garage_owner_manage_members" ON public.garage_members;
DROP POLICY IF EXISTS "garage_member_read_own"      ON public.garage_members;
DROP POLICY IF EXISTS "garage_members_select_policy" ON public.garage_members;
DROP POLICY IF EXISTS "garage_members_write_policy"  ON public.garage_members;

CREATE POLICY "garage_members_select_policy" ON public.garage_members
  FOR SELECT TO authenticated
  USING (
    public.is_platform_admin()
    OR user_id = auth.uid()
    OR public.has_garage_membership(garage_id)
  );

CREATE POLICY "garage_members_write_policy" ON public.garage_members
  FOR ALL TO authenticated
  USING (
    public.is_platform_admin()
    OR (public.is_garage_admin() AND garage_id = public.get_my_garage_id())
  )
  WITH CHECK (
    public.is_platform_admin()
    OR (public.is_garage_admin() AND garage_id = public.get_my_garage_id() AND role <> 'garage_owner')
  );

