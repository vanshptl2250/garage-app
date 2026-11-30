-- ============================================================================
-- Migration 008: SaaS Multi-Tenant Security, Grants & RPC Hardening
-- Fixes:
--   1. Missing table grants on garages, garage_members, login_logs, subscriptions
--   2. Leftover non-tenant RLS policies from 002 / 006
--   3. Missing 'garage_owner' role in is_staff / can_manage_* / storage policies
--   4. Ambiguous overloaded write_activity_log function
--   5. Garage-scoped garage_settings & garage_id propagation in 003 RPCs/triggers
--   6. Per-garage unique constraints (SKU, reg no, job card no, invoice no, etc.)
--   7. Secure staff invite RPC by email
-- ============================================================================

-- ────────────────────────────────────────────────────────────────────────────
-- 1. Grants for SaaS tables & authenticated role
-- ────────────────────────────────────────────────────────────────────────────
GRANT USAGE ON SCHEMA public TO authenticated, service_role;
GRANT ALL PRIVILEGES ON ALL TABLES IN SCHEMA public TO service_role;
GRANT ALL PRIVILEGES ON ALL SEQUENCES IN SCHEMA public TO service_role;
GRANT ALL PRIVILEGES ON ALL FUNCTIONS IN SCHEMA public TO service_role;

GRANT SELECT, UPDATE ON public.garages TO authenticated;
GRANT SELECT, INSERT, UPDATE, DELETE ON public.garage_members TO authenticated;
GRANT SELECT ON public.login_logs TO authenticated;
GRANT SELECT, UPDATE ON public.subscriptions TO authenticated;
GRANT SELECT, INSERT, UPDATE, DELETE ON public.garage_settings TO authenticated;

-- ────────────────────────────────────────────────────────────────────────────
-- 2. Default garage_id & indexes on business tables
-- ────────────────────────────────────────────────────────────────────────────
CREATE OR REPLACE FUNCTION public.get_my_garage_id()
RETURNS UUID
LANGUAGE sql
STABLE
SECURITY DEFINER
SET search_path = public
AS $$
  SELECT gm.garage_id
  FROM public.garage_members gm
  WHERE gm.user_id = auth.uid() AND gm.is_active = TRUE
  LIMIT 1;
$$;

ALTER TABLE public.customers          ALTER COLUMN garage_id SET DEFAULT public.get_my_garage_id();
ALTER TABLE public.vehicles           ALTER COLUMN garage_id SET DEFAULT public.get_my_garage_id();
ALTER TABLE public.mechanics          ALTER COLUMN garage_id SET DEFAULT public.get_my_garage_id();
ALTER TABLE public.products           ALTER COLUMN garage_id SET DEFAULT public.get_my_garage_id();
ALTER TABLE public.labour_services    ALTER COLUMN garage_id SET DEFAULT public.get_my_garage_id();
ALTER TABLE public.repair_jobs        ALTER COLUMN garage_id SET DEFAULT public.get_my_garage_id();
ALTER TABLE public.invoices           ALTER COLUMN garage_id SET DEFAULT public.get_my_garage_id();
ALTER TABLE public.payments           ALTER COLUMN garage_id SET DEFAULT public.get_my_garage_id();
ALTER TABLE public.activity_logs      ALTER COLUMN garage_id SET DEFAULT public.get_my_garage_id();
ALTER TABLE public.stock_transactions ALTER COLUMN garage_id SET DEFAULT public.get_my_garage_id();
ALTER TABLE public.suppliers          ALTER COLUMN garage_id SET DEFAULT public.get_my_garage_id();

CREATE INDEX IF NOT EXISTS idx_customers_garage_id          ON public.customers(garage_id);
CREATE INDEX IF NOT EXISTS idx_vehicles_garage_id           ON public.vehicles(garage_id);
CREATE INDEX IF NOT EXISTS idx_mechanics_garage_id          ON public.mechanics(garage_id);
CREATE INDEX IF NOT EXISTS idx_products_garage_id           ON public.products(garage_id);
CREATE INDEX IF NOT EXISTS idx_labour_services_garage_id    ON public.labour_services(garage_id);
CREATE INDEX IF NOT EXISTS idx_repair_jobs_garage_id        ON public.repair_jobs(garage_id);
CREATE INDEX IF NOT EXISTS idx_invoices_garage_id           ON public.invoices(garage_id);
CREATE INDEX IF NOT EXISTS idx_payments_garage_id           ON public.payments(garage_id);
CREATE INDEX IF NOT EXISTS idx_activity_logs_garage_id      ON public.activity_logs(garage_id);
CREATE INDEX IF NOT EXISTS idx_stock_tx_garage_id           ON public.stock_transactions(garage_id);
CREATE INDEX IF NOT EXISTS idx_suppliers_garage_id          ON public.suppliers(garage_id);
CREATE INDEX IF NOT EXISTS idx_garage_members_user_active   ON public.garage_members(user_id, is_active);

-- ────────────────────────────────────────────────────────────────────────────
-- 3. Update role & tenant helper functions (include garage_owner!)
-- ────────────────────────────────────────────────────────────────────────────
CREATE OR REPLACE FUNCTION public.is_platform_admin()
RETURNS BOOLEAN
LANGUAGE sql
STABLE
SECURITY DEFINER
SET search_path = public
AS $$
  SELECT COALESCE(public.current_user_role() IN ('super_admin', 'admin'), FALSE);
$$;

CREATE OR REPLACE FUNCTION public.is_garage_staff()
RETURNS BOOLEAN
LANGUAGE sql
STABLE
SECURITY DEFINER
SET search_path = public
AS $$
  SELECT public.current_user_is_active() AND EXISTS (
    SELECT 1
    FROM public.garage_members gm
    JOIN public.garages g ON g.id = gm.garage_id
    WHERE gm.user_id = auth.uid()
      AND gm.is_active = TRUE
      AND g.status = 'active'
  );
$$;

CREATE OR REPLACE FUNCTION public.is_admin()
RETURNS BOOLEAN
LANGUAGE sql
STABLE
SECURITY DEFINER
SET search_path = public
AS $$
  SELECT COALESCE(public.current_user_role() IN ('super_admin', 'admin'), FALSE);
$$;

CREATE OR REPLACE FUNCTION public.is_garage_admin()
RETURNS BOOLEAN
LANGUAGE sql
STABLE
SECURITY DEFINER
SET search_path = public
AS $$
  SELECT COALESCE(public.current_user_role() IN ('super_admin', 'admin', 'garage_owner', 'manager'), FALSE);
$$;

CREATE OR REPLACE FUNCTION public.is_staff()
RETURNS BOOLEAN
LANGUAGE sql
STABLE
SECURITY DEFINER
SET search_path = public
AS $$
  SELECT COALESCE(
    public.current_user_role() IN ('super_admin', 'admin', 'garage_owner', 'manager', 'mechanic', 'billing_staff'),
    FALSE
  );
$$;

CREATE OR REPLACE FUNCTION public.can_manage_billing()
RETURNS BOOLEAN
LANGUAGE sql
STABLE
SECURITY DEFINER
SET search_path = public
AS $$
  SELECT COALESCE(
    public.current_user_role() IN ('super_admin', 'admin', 'garage_owner', 'manager', 'billing_staff'),
    FALSE
  );
$$;

CREATE OR REPLACE FUNCTION public.can_manage_inventory()
RETURNS BOOLEAN
LANGUAGE sql
STABLE
SECURITY DEFINER
SET search_path = public
AS $$
  SELECT COALESCE(
    public.current_user_role() IN ('super_admin', 'admin', 'garage_owner', 'manager'),
    FALSE
  );
$$;

CREATE OR REPLACE FUNCTION public.can_access_repair_job(p_job_id UUID)
RETURNS BOOLEAN
LANGUAGE sql
STABLE
SECURITY DEFINER
SET search_path = public
AS $$
  SELECT CASE
    WHEN public.is_platform_admin() THEN TRUE
    WHEN NOT public.is_staff() THEN FALSE
    ELSE EXISTS (
      SELECT 1
      FROM public.repair_jobs rj
      LEFT JOIN public.mechanics m ON m.id = rj.assigned_mechanic_id
      WHERE rj.id = p_job_id
        AND rj.garage_id = public.get_my_garage_id()
        AND (
          public.can_manage_billing()
          OR rj.created_by = auth.uid()
          OR m.profile_id = auth.uid()
          OR rj.assigned_mechanic_id IS NULL
        )
    )
  END;
$$;

-- ────────────────────────────────────────────────────────────────────────────
-- 4. Drop leftover single-tenant / customer RLS policies from 002 & 006
-- ────────────────────────────────────────────────────────────────────────────
DROP POLICY IF EXISTS "profiles_select_self_or_admin"         ON public.profiles;
CREATE POLICY "profiles_select_tenant_or_admin" ON public.profiles
  FOR SELECT TO authenticated
  USING (
    id = auth.uid()
    OR public.is_platform_admin()
    OR EXISTS (
      SELECT 1 FROM public.garage_members gm
      WHERE gm.user_id = profiles.id
        AND gm.garage_id = public.get_my_garage_id()
    )
  );

DROP POLICY IF EXISTS "customers_select_staff"                ON public.customers;
DROP POLICY IF EXISTS "customers_insert_staff"                ON public.customers;
DROP POLICY IF EXISTS "customers_update_staff"                ON public.customers;
DROP POLICY IF EXISTS "customers_delete_admin"                ON public.customers;
DROP POLICY IF EXISTS "customers_select_own_user"             ON public.customers;
DROP POLICY IF EXISTS "customers_update_own_user"             ON public.customers;

DROP POLICY IF EXISTS "vehicles_select_staff"                 ON public.vehicles;
DROP POLICY IF EXISTS "vehicles_insert_staff"                 ON public.vehicles;
DROP POLICY IF EXISTS "vehicles_update_staff"                 ON public.vehicles;
DROP POLICY IF EXISTS "vehicles_delete_admin"                 ON public.vehicles;
DROP POLICY IF EXISTS "vehicles_select_own_user"              ON public.vehicles;

DROP POLICY IF EXISTS "mechanics_select_staff"                ON public.mechanics;
DROP POLICY IF EXISTS "mechanics_manage_admin"                ON public.mechanics;

DROP POLICY IF EXISTS "suppliers_select_staff"                ON public.suppliers;
DROP POLICY IF EXISTS "suppliers_manage_admin"                ON public.suppliers;

DROP POLICY IF EXISTS "products_select_staff"                 ON public.products;
DROP POLICY IF EXISTS "products_insert_staff"                 ON public.products;
DROP POLICY IF EXISTS "products_update_inventory_managers"    ON public.products;
DROP POLICY IF EXISTS "products_delete_admin"                 ON public.products;

DROP POLICY IF EXISTS "stock_tx_select_staff"                 ON public.stock_transactions;
DROP POLICY IF EXISTS "garage_stock_transactions_policy"      ON public.stock_transactions;
CREATE POLICY "garage_stock_transactions_select" ON public.stock_transactions
  FOR SELECT TO authenticated
  USING (public.is_platform_admin() OR garage_id = public.get_my_garage_id());

DROP POLICY IF EXISTS "labour_services_select_staff"          ON public.labour_services;
DROP POLICY IF EXISTS "labour_services_manage_admin"          ON public.labour_services;

DROP POLICY IF EXISTS "categories_select_staff"               ON public.product_categories;
DROP POLICY IF EXISTS "categories_manage_admin"               ON public.product_categories;
CREATE POLICY "categories_select_staff" ON public.product_categories
  FOR SELECT TO authenticated
  USING (public.is_staff());
CREATE POLICY "categories_manage_admin" ON public.product_categories
  FOR ALL TO authenticated
  USING (public.is_platform_admin())
  WITH CHECK (public.is_platform_admin());

DROP POLICY IF EXISTS "repair_jobs_select_permitted"          ON public.repair_jobs;
DROP POLICY IF EXISTS "repair_jobs_insert_staff"              ON public.repair_jobs;
DROP POLICY IF EXISTS "repair_jobs_update_permitted"          ON public.repair_jobs;
DROP POLICY IF EXISTS "repair_jobs_delete_admin"              ON public.repair_jobs;
DROP POLICY IF EXISTS "repair_jobs_select_own_user"           ON public.repair_jobs;

DROP POLICY IF EXISTS "job_parts_select_permitted"            ON public.repair_job_parts;
DROP POLICY IF EXISTS "job_parts_modify_permitted"            ON public.repair_job_parts;
CREATE POLICY "garage_job_parts_policy" ON public.repair_job_parts
  FOR ALL TO authenticated
  USING (
    public.is_platform_admin()
    OR EXISTS (
      SELECT 1 FROM public.repair_jobs rj
      WHERE rj.id = repair_job_id AND rj.garage_id = public.get_my_garage_id()
    )
  )
  WITH CHECK (
    public.is_platform_admin()
    OR EXISTS (
      SELECT 1 FROM public.repair_jobs rj
      WHERE rj.id = repair_job_id AND rj.garage_id = public.get_my_garage_id()
    )
  );

DROP POLICY IF EXISTS "job_services_select_permitted"         ON public.repair_job_services;
DROP POLICY IF EXISTS "job_services_modify_permitted"         ON public.repair_job_services;
DROP POLICY IF EXISTS "job_services_select_own_user"          ON public.repair_job_services;
CREATE POLICY "garage_job_services_policy" ON public.repair_job_services
  FOR ALL TO authenticated
  USING (
    public.is_platform_admin()
    OR EXISTS (
      SELECT 1 FROM public.repair_jobs rj
      WHERE rj.id = repair_job_id AND rj.garage_id = public.get_my_garage_id()
    )
  )
  WITH CHECK (
    public.is_platform_admin()
    OR EXISTS (
      SELECT 1 FROM public.repair_jobs rj
      WHERE rj.id = repair_job_id AND rj.garage_id = public.get_my_garage_id()
    )
  );

DROP POLICY IF EXISTS "invoices_select_permitted"             ON public.invoices;
DROP POLICY IF EXISTS "invoices_insert_staff"                 ON public.invoices;
DROP POLICY IF EXISTS "invoices_update_draft_only"            ON public.invoices;
DROP POLICY IF EXISTS "invoices_delete_admin_draft"           ON public.invoices;
DROP POLICY IF EXISTS "invoices_select_own_user"              ON public.invoices;
DROP POLICY IF EXISTS "garage_invoices_policy"                ON public.invoices;
CREATE POLICY "garage_invoices_select" ON public.invoices
  FOR SELECT TO authenticated
  USING (public.is_platform_admin() OR garage_id = public.get_my_garage_id());
CREATE POLICY "garage_invoices_insert" ON public.invoices
  FOR INSERT TO authenticated
  WITH CHECK (
    public.is_platform_admin()
    OR (garage_id = public.get_my_garage_id() AND status = 'Draft' AND stock_deducted = FALSE)
  );
CREATE POLICY "garage_invoices_update_draft" ON public.invoices
  FOR UPDATE TO authenticated
  USING (
    public.is_platform_admin()
    OR (garage_id = public.get_my_garage_id() AND status = 'Draft' AND stock_deducted = FALSE)
  )
  WITH CHECK (
    public.is_platform_admin()
    OR (garage_id = public.get_my_garage_id() AND status = 'Draft' AND stock_deducted = FALSE)
  );
CREATE POLICY "garage_invoices_delete_draft" ON public.invoices
  FOR DELETE TO authenticated
  USING (
    public.is_platform_admin()
    OR (public.is_garage_admin() AND garage_id = public.get_my_garage_id() AND status = 'Draft' AND stock_deducted = FALSE)
  );

DROP POLICY IF EXISTS "invoice_items_select_permitted"        ON public.invoice_items;
DROP POLICY IF EXISTS "invoice_items_modify_draft_only"       ON public.invoice_items;
DROP POLICY IF EXISTS "invoice_items_select_own_user"         ON public.invoice_items;
CREATE POLICY "garage_invoice_items_select" ON public.invoice_items
  FOR SELECT TO authenticated
  USING (
    public.is_platform_admin()
    OR EXISTS (
      SELECT 1 FROM public.invoices inv
      WHERE inv.id = invoice_id AND inv.garage_id = public.get_my_garage_id()
    )
  );
CREATE POLICY "garage_invoice_items_modify_draft" ON public.invoice_items
  FOR ALL TO authenticated
  USING (
    public.is_platform_admin()
    OR EXISTS (
      SELECT 1 FROM public.invoices inv
      WHERE inv.id = invoice_id
        AND inv.garage_id = public.get_my_garage_id()
        AND inv.status = 'Draft'
        AND inv.stock_deducted = FALSE
    )
  )
  WITH CHECK (
    public.is_platform_admin()
    OR EXISTS (
      SELECT 1 FROM public.invoices inv
      WHERE inv.id = invoice_id
        AND inv.garage_id = public.get_my_garage_id()
        AND inv.status = 'Draft'
        AND inv.stock_deducted = FALSE
    )
  );

DROP POLICY IF EXISTS "payments_select_permitted"             ON public.payments;
DROP POLICY IF EXISTS "payments_select_own_user"              ON public.payments;
DROP POLICY IF EXISTS "garage_payments_policy"                ON public.payments;
CREATE POLICY "garage_payments_select" ON public.payments
  FOR SELECT TO authenticated
  USING (public.is_platform_admin() OR garage_id = public.get_my_garage_id());

DROP POLICY IF EXISTS "garage_settings_select_staff"          ON public.garage_settings;
DROP POLICY IF EXISTS "garage_settings_update_admin"          ON public.garage_settings;

DROP POLICY IF EXISTS "activity_logs_select_admin"            ON public.activity_logs;
DROP POLICY IF EXISTS "activity_logs_insert_self_staff"       ON public.activity_logs;
DROP POLICY IF EXISTS "garage_activity_logs_policy"           ON public.activity_logs;
CREATE POLICY "garage_activity_logs_select" ON public.activity_logs
  FOR SELECT TO authenticated
  USING (
    public.is_platform_admin()
    OR (public.is_garage_admin() AND garage_id = public.get_my_garage_id())
  );
CREATE POLICY "garage_activity_logs_insert" ON public.activity_logs
  FOR INSERT TO authenticated
  WITH CHECK (
    public.is_staff()
    AND (user_id IS NULL OR user_id = auth.uid())
    AND (public.is_platform_admin() OR garage_id IS NULL OR garage_id = public.get_my_garage_id())
  );

-- Storage object policies: allow garage_owner/manager alongside platform admins
DROP POLICY IF EXISTS "product_images_admin_delete" ON storage.objects;
CREATE POLICY "product_images_admin_delete" ON storage.objects
  FOR DELETE TO authenticated
  USING (bucket_id = 'product-images' AND public.can_manage_inventory());

DROP POLICY IF EXISTS "garage_assets_admin_write" ON storage.objects;
CREATE POLICY "garage_assets_admin_write" ON storage.objects
  FOR ALL TO authenticated
  USING (bucket_id = 'garage-assets' AND public.is_garage_admin())
  WITH CHECK (bucket_id = 'garage-assets' AND public.is_garage_admin());

DROP POLICY IF EXISTS "invoice_pdfs_admin_delete" ON storage.objects;
CREATE POLICY "invoice_pdfs_admin_delete" ON storage.objects
  FOR DELETE TO authenticated
  USING (bucket_id = 'invoice-pdfs' AND public.is_garage_admin());

-- ────────────────────────────────────────────────────────────────────────────
-- 5. Per-garage unique constraints (prevent cross-tenant collisions!)
-- ────────────────────────────────────────────────────────────────────────────
ALTER TABLE public.vehicles        DROP CONSTRAINT IF EXISTS vehicles_registration_number_key;
ALTER TABLE public.labour_services DROP CONSTRAINT IF EXISTS labour_services_name_key;
ALTER TABLE public.products        DROP CONSTRAINT IF EXISTS products_sku_key;
ALTER TABLE public.products        DROP CONSTRAINT IF EXISTS products_barcode_key;
ALTER TABLE public.products        DROP CONSTRAINT IF EXISTS products_qr_code_key;
ALTER TABLE public.repair_jobs     DROP CONSTRAINT IF EXISTS repair_jobs_job_card_number_key;
ALTER TABLE public.invoices        DROP CONSTRAINT IF EXISTS invoices_invoice_number_key;

CREATE UNIQUE INDEX IF NOT EXISTS idx_vehicles_garage_reg
  ON public.vehicles(garage_id, registration_number);

CREATE UNIQUE INDEX IF NOT EXISTS idx_labour_services_garage_name
  ON public.labour_services(garage_id, name);

CREATE UNIQUE INDEX IF NOT EXISTS idx_products_garage_sku
  ON public.products(garage_id, sku);

CREATE UNIQUE INDEX IF NOT EXISTS idx_products_garage_barcode
  ON public.products(garage_id, barcode) WHERE barcode IS NOT NULL;

CREATE UNIQUE INDEX IF NOT EXISTS idx_products_garage_qr
  ON public.products(garage_id, qr_code) WHERE qr_code IS NOT NULL;

CREATE UNIQUE INDEX IF NOT EXISTS idx_repair_jobs_garage_jc
  ON public.repair_jobs(garage_id, job_card_number);

CREATE UNIQUE INDEX IF NOT EXISTS idx_invoices_garage_inv
  ON public.invoices(garage_id, invoice_number);

CREATE UNIQUE INDEX IF NOT EXISTS idx_garage_settings_garage_id
  ON public.garage_settings(garage_id) WHERE garage_id IS NOT NULL;

-- ────────────────────────────────────────────────────────────────────────────
-- 6. Remove ambiguous 5-arg write_activity_log & harden 6-arg version
-- ────────────────────────────────────────────────────────────────────────────
DROP FUNCTION IF EXISTS public.write_activity_log(TEXT, TEXT, UUID, TEXT, JSONB);

CREATE OR REPLACE FUNCTION public.write_activity_log(
  p_action       TEXT,
  p_entity_type  TEXT,
  p_entity_id    UUID    DEFAULT NULL,
  p_entity_label TEXT    DEFAULT NULL,
  p_details      JSONB   DEFAULT '{}'::JSONB,
  p_garage_id    UUID    DEFAULT NULL
)
RETURNS VOID
LANGUAGE plpgsql
SECURITY DEFINER
SET search_path = public
AS $$
DECLARE
  v_profile   public.profiles%ROWTYPE;
  v_role_row  public.user_roles%ROWTYPE;
  v_garage_id UUID;
BEGIN
  SELECT * INTO v_profile FROM public.profiles WHERE id = auth.uid();
  SELECT * INTO v_role_row FROM public.user_roles WHERE user_id = auth.uid();
  v_garage_id := COALESCE(p_garage_id, public.get_my_garage_id());

  INSERT INTO public.activity_logs (
    user_id, user_name, user_role, action, entity_type, entity_id, entity_label, details, garage_id
  ) VALUES (
    auth.uid(),
    COALESCE(v_profile.full_name, 'System'),
    v_role_row.role,
    p_action,
    p_entity_type,
    p_entity_id,
    p_entity_label,
    COALESCE(p_details, '{}'::JSONB),
    v_garage_id
  );
END;
$$;

-- ────────────────────────────────────────────────────────────────────────────
-- 7. Update handle_new_auth_user, record_user_login, get_platform_stats, etc.
-- ────────────────────────────────────────────────────────────────────────────
CREATE OR REPLACE FUNCTION public.handle_new_auth_user()
RETURNS TRIGGER
LANGUAGE plpgsql
SECURITY DEFINER
SET search_path = public
AS $$
BEGIN
  INSERT INTO public.profiles (id, full_name, email, phone, is_active)
  VALUES (
    NEW.id,
    COALESCE(NULLIF(TRIM(NEW.raw_user_meta_data->>'full_name'), ''), split_part(COALESCE(NEW.email, 'user'), '@', 1)),
    LOWER(NEW.email),
    NULLIF(TRIM(NEW.raw_user_meta_data->>'phone'), ''),
    TRUE
  )
  ON CONFLICT (id) DO UPDATE
    SET full_name = COALESCE(NULLIF(TRIM(EXCLUDED.full_name), ''), public.profiles.full_name),
        email = COALESCE(EXCLUDED.email, public.profiles.email),
        phone = COALESCE(EXCLUDED.phone, public.profiles.phone),
        updated_at = NOW();
  RETURN NEW;
END;
$$;

CREATE OR REPLACE FUNCTION public.record_user_login()
RETURNS VOID
LANGUAGE plpgsql
SECURITY DEFINER
SET search_path = public
AS $$
DECLARE
  v_uid       UUID := auth.uid();
  v_garage_id UUID;
BEGIN
  IF v_uid IS NULL OR NOT public.current_user_is_active() THEN
    RETURN;
  END IF;

  v_garage_id := public.get_my_garage_id();

  UPDATE public.profiles
  SET last_login_at = NOW(), updated_at = NOW()
  WHERE id = v_uid;

  INSERT INTO public.login_logs (user_id, garage_id, logged_in_at)
  VALUES (v_uid, v_garage_id, NOW());
END;
$$;

-- Fix register_garage: clean INV/JC prefixes, defensive profile upsert, seed labour services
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
BEGIN
  IF v_user_id IS NULL THEN
    RAISE EXCEPTION 'Not authenticated';
  END IF;

  SELECT LOWER(email) INTO v_email FROM auth.users WHERE id = v_user_id;

  -- Ensure profile row exists
  INSERT INTO public.profiles (id, full_name, email, phone, is_active)
  VALUES (
    v_user_id,
    TRIM(p_owner_name),
    COALESCE(NULLIF(LOWER(TRIM(p_email)), ''), v_email),
    NULLIF(TRIM(p_phone), ''),
    TRUE
  )
  ON CONFLICT (id) DO UPDATE
    SET full_name = TRIM(EXCLUDED.full_name),
        phone = COALESCE(EXCLUDED.phone, public.profiles.phone),
        updated_at = NOW();

  -- Create garage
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

  -- Link as garage_owner in garage_members
  INSERT INTO public.garage_members (garage_id, user_id, role, is_active, joined_at)
  VALUES (v_garage_id, v_user_id, 'garage_owner', TRUE, NOW())
  ON CONFLICT (garage_id, user_id) DO UPDATE SET role = 'garage_owner', is_active = TRUE;

  -- Assign garage_owner role (never overwrites super_admin/admin)
  INSERT INTO public.user_roles (user_id, role)
  VALUES (v_user_id, 'garage_owner')
  ON CONFLICT (user_id) DO UPDATE
    SET role = CASE
      WHEN public.user_roles.role IN ('super_admin', 'admin') THEN public.user_roles.role
      ELSE 'garage_owner'
    END,
    updated_at = NOW();

  -- Create default garage_settings for this garage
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

  -- Create free subscription
  INSERT INTO public.subscriptions (garage_id, plan, status)
  VALUES (v_garage_id, 'free', 'active');

  -- Seed baseline labour services for the new garage (copied from global defaults)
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

-- Secure email-based staff invitation RPC (avoids exposing all platform profiles)
CREATE OR REPLACE FUNCTION public.invite_garage_staff_by_email(
  p_email      TEXT,
  p_role       TEXT,
  p_garage_id  UUID DEFAULT NULL
)
RETURNS JSONB
LANGUAGE plpgsql
SECURITY DEFINER
SET search_path = public
AS $$
DECLARE
  v_garage_id   UUID;
  v_caller_role TEXT;
  v_target_id   UUID;
BEGIN
  v_garage_id := COALESCE(p_garage_id, public.get_my_garage_id());
  IF v_garage_id IS NULL THEN
    RAISE EXCEPTION 'Caller is not a garage member.';
  END IF;

  SELECT role INTO v_caller_role
  FROM public.garage_members
  WHERE user_id = auth.uid() AND garage_id = v_garage_id AND is_active = TRUE;

  IF v_caller_role IS NULL OR v_caller_role NOT IN ('garage_owner', 'manager') THEN
    RAISE EXCEPTION 'Only garage owners or managers can add staff.';
  END IF;

  IF p_role NOT IN ('manager', 'mechanic', 'billing_staff') THEN
    RAISE EXCEPTION 'Invalid staff role: %', p_role;
  END IF;

  SELECT id INTO v_target_id
  FROM public.profiles
  WHERE LOWER(email) = LOWER(TRIM(p_email))
  LIMIT 1;

  IF v_target_id IS NULL THEN
    RAISE EXCEPTION 'No registered user found with email: %', TRIM(p_email);
  END IF;

  IF EXISTS (
    SELECT 1 FROM public.user_roles
    WHERE user_id = v_target_id AND role IN ('super_admin', 'admin')
  ) THEN
    RAISE EXCEPTION 'Platform administrators cannot be added as garage staff.';
  END IF;

  INSERT INTO public.garage_members (garage_id, user_id, role, is_active, invited_by, joined_at)
  VALUES (v_garage_id, v_target_id, p_role, TRUE, auth.uid(), NOW())
  ON CONFLICT (garage_id, user_id)
  DO UPDATE SET role = p_role, is_active = TRUE, invited_by = auth.uid();

  INSERT INTO public.user_roles (user_id, role, assigned_by)
  VALUES (v_target_id, p_role, auth.uid())
  ON CONFLICT (user_id) DO UPDATE SET role = p_role, assigned_by = auth.uid(), updated_at = NOW();

  RETURN jsonb_build_object('success', TRUE, 'staff_user_id', v_target_id, 'role', p_role);
END;
$$;

-- ────────────────────────────────────────────────────────────────────────────
-- 8. Make 003 triggers & transactional RPCs multi-tenant aware
-- ────────────────────────────────────────────────────────────────────────────
CREATE OR REPLACE FUNCTION public.log_opening_product_stock()
RETURNS TRIGGER
LANGUAGE plpgsql
SECURITY DEFINER
SET search_path = public
AS $$
BEGIN
  IF NEW.available_stock > 0 THEN
    INSERT INTO public.stock_transactions (
      garage_id,
      product_id,
      transaction_type,
      quantity_change,
      previous_stock,
      new_stock,
      unit_cost,
      supplier_id,
      reference_type,
      reference_id,
      notes,
      created_by
    ) VALUES (
      NEW.garage_id,
      NEW.id,
      'opening_stock',
      NEW.available_stock,
      0,
      NEW.available_stock,
      NEW.purchase_price,
      NEW.supplier_id,
      'product_creation',
      NEW.id,
      'Initial opening stock',
      COALESCE(NEW.created_by, auth.uid())
    );
  END IF;
  RETURN NEW;
END;
$$;

CREATE OR REPLACE FUNCTION public.prepare_repair_job()
RETURNS TRIGGER
LANGUAGE plpgsql
SECURITY DEFINER
SET search_path = public
AS $$
DECLARE
  v_settings  public.garage_settings%ROWTYPE;
  v_user_name TEXT := 'Staff';
BEGIN
  NEW.garage_id := COALESCE(NEW.garage_id, public.get_my_garage_id());

  IF NEW.job_card_number IS NULL OR TRIM(NEW.job_card_number) = '' THEN
    SELECT * INTO v_settings
    FROM public.garage_settings
    WHERE garage_id = NEW.garage_id
    FOR UPDATE;

    IF NOT FOUND THEN
      SELECT * INTO v_settings FROM public.garage_settings WHERE garage_id IS NULL LIMIT 1 FOR UPDATE;
    END IF;

    IF NOT FOUND THEN
      NEW.job_card_number = 'JC-' || lpad(floor(random() * 9000 + 1000)::TEXT, 4, '0');
    ELSE
      NEW.job_card_number = rtrim(v_settings.job_card_prefix, '-') || '-' || lpad(v_settings.next_job_card_number::TEXT, 4, '0');
      UPDATE public.garage_settings
      SET next_job_card_number = v_settings.next_job_card_number + 1
      WHERE id = v_settings.id;
    END IF;
  END IF;

  IF NEW.created_by IS NULL THEN
    NEW.created_by = auth.uid();
  END IF;

  IF jsonb_array_length(COALESCE(NEW.status_history, '[]'::JSONB)) = 0 THEN
    SELECT COALESCE(full_name, 'Staff') INTO v_user_name
    FROM public.profiles WHERE id = COALESCE(NEW.created_by, auth.uid());

    NEW.status_history = jsonb_build_array(
      jsonb_build_object(
        'status', NEW.status,
        'changed_at', NOW(),
        'changed_by', COALESCE(NEW.created_by, auth.uid()),
        'changed_by_name', COALESCE(v_user_name, 'Staff'),
        'note', 'Job card created'
      )
    );
  END IF;

  UPDATE public.vehicles
  SET current_odometer = GREATEST(current_odometer, NEW.odometer_reading)
  WHERE id = NEW.vehicle_id;

  RETURN NEW;
END;
$$;

CREATE OR REPLACE FUNCTION public.compute_repair_job_estimate(p_job_id UUID)
RETURNS VOID
LANGUAGE plpgsql
SECURITY DEFINER
SET search_path = public
AS $$
DECLARE
  v_job          public.repair_jobs%ROWTYPE;
  v_settings     public.garage_settings%ROWTYPE;
  v_parts_sum    NUMERIC(12, 2) := 0;
  v_services_sum NUMERIC(12, 2) := 0;
  v_subtotal     NUMERIC(12, 2) := 0;
  v_discount     NUMERIC(12, 2) := 0;
  v_factor       NUMERIC := 1;
  v_tax          NUMERIC(12, 2) := 0;
  v_total        NUMERIC(12, 2) := 0;
BEGIN
  SELECT * INTO v_job FROM public.repair_jobs WHERE id = p_job_id;
  IF NOT FOUND THEN
    RETURN;
  END IF;

  SELECT * INTO v_settings FROM public.garage_settings WHERE garage_id = v_job.garage_id LIMIT 1;

  SELECT COALESCE(SUM(line_total), 0) INTO v_parts_sum
  FROM public.repair_job_parts WHERE repair_job_id = p_job_id;

  SELECT COALESCE(SUM(charge), 0) INTO v_services_sum
  FROM public.repair_job_services WHERE repair_job_id = p_job_id;

  v_subtotal := ROUND(v_parts_sum + v_services_sum + COALESCE(v_job.additional_charges, 0), 2);

  IF v_job.discount_type = 'percentage' THEN
    v_discount := ROUND(v_subtotal * LEAST(GREATEST(v_job.discount_value, 0), 100) / 100.0, 2);
  ELSE
    v_discount := ROUND(LEAST(GREATEST(v_job.discount_value, 0), v_subtotal), 2);
  END IF;

  IF v_subtotal > 0 THEN
    v_factor := (v_subtotal - v_discount) / v_subtotal;
  ELSE
    v_factor := 0;
  END IF;

  IF COALESCE(v_settings.tax_enabled, TRUE) AND COALESCE(v_settings.tax_mode, 'exclusive') = 'exclusive' THEN
    SELECT COALESCE(SUM(ROUND((line_total * v_factor) * (gst_percentage / 100.0), 2)), 0)
    INTO v_tax
    FROM public.repair_job_parts WHERE repair_job_id = p_job_id;

    v_tax := v_tax + COALESCE((
      SELECT SUM(ROUND((charge * v_factor) * (gst_percentage / 100.0), 2))
      FROM public.repair_job_services WHERE repair_job_id = p_job_id
    ), 0);

    v_total := ROUND((v_subtotal - v_discount) + v_tax, 2);
  ELSE
    v_total := ROUND(v_subtotal - v_discount, 2);
  END IF;

  UPDATE public.repair_jobs
  SET estimated_total = GREATEST(v_total, 0)
  WHERE id = p_job_id;
END;
$$;

CREATE OR REPLACE FUNCTION public.update_repair_job_status(
  p_job_id     UUID,
  p_new_status TEXT,
  p_note       TEXT DEFAULT ''
)
RETURNS public.repair_jobs
LANGUAGE plpgsql
SECURITY DEFINER
SET search_path = public
AS $$
DECLARE
  v_job       public.repair_jobs%ROWTYPE;
  v_user_name TEXT := 'Staff';
  v_entry     JSONB;
BEGIN
  IF NOT public.can_access_repair_job(p_job_id) THEN
    RAISE EXCEPTION 'Permission denied to update this repair job.';
  END IF;

  SELECT * INTO v_job FROM public.repair_jobs WHERE id = p_job_id FOR UPDATE;
  IF NOT FOUND THEN
    RAISE EXCEPTION 'Repair job not found.';
  END IF;

  SELECT COALESCE(full_name, email, 'Staff') INTO v_user_name
  FROM public.profiles WHERE id = auth.uid();

  v_entry := jsonb_build_object(
    'status', p_new_status,
    'changed_at', NOW(),
    'changed_by', auth.uid(),
    'changed_by_name', v_user_name,
    'note', COALESCE(NULLIF(TRIM(p_note), ''), 'Status updated to ' || p_new_status)
  );

  UPDATE public.repair_jobs
  SET
    status = p_new_status,
    completed_at = CASE WHEN p_new_status = 'Completed' AND completed_at IS NULL THEN NOW() ELSE completed_at END,
    delivered_at = CASE WHEN p_new_status = 'Delivered' AND delivered_at IS NULL THEN NOW() ELSE delivered_at END,
    status_history = COALESCE(status_history, '[]'::JSONB) || v_entry
  WHERE id = p_job_id
  RETURNING * INTO v_job;

  PERFORM public.write_activity_log(
    'Repair Job Status Updated',
    'repair_job',
    v_job.id,
    v_job.job_card_number,
    jsonb_build_object('status', p_new_status, 'note', p_note),
    v_job.garage_id
  );

  RETURN v_job;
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
    RAISE EXCEPTION 'Only managers and administrators can adjust inventory stock.';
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

  IF NOT public.is_platform_admin() AND v_product.garage_id IS DISTINCT FROM public.get_my_garage_id() THEN
    RAISE EXCEPTION 'Permission denied for this product.';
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
    garage_id,
    product_id,
    transaction_type,
    quantity_change,
    previous_stock,
    new_stock,
    unit_cost,
    supplier_id,
    reference_type,
    reference_id,
    notes,
    created_by
  ) VALUES (
    v_product.garage_id,
    p_product_id,
    p_transaction_type,
    p_quantity_change,
    v_product.available_stock - p_quantity_change,
    v_new_stock,
    COALESCE(p_unit_cost, v_product.purchase_price),
    COALESCE(p_supplier_id, v_product.supplier_id),
    'manual_adjustment',
    p_product_id,
    p_notes,
    auth.uid()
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

CREATE OR REPLACE FUNCTION public.create_invoice_from_repair_job(p_repair_job_id UUID)
RETURNS public.invoices
LANGUAGE plpgsql
SECURITY DEFINER
SET search_path = public
AS $$
DECLARE
  v_job      public.repair_jobs%ROWTYPE;
  v_existing public.invoices%ROWTYPE;
  v_settings public.garage_settings%ROWTYPE;
  v_inv_id   UUID;
  v_tax_mode TEXT;
  v_part     RECORD;
  v_srv      RECORD;
BEGIN
  IF NOT public.can_access_repair_job(p_repair_job_id) THEN
    RAISE EXCEPTION 'Permission denied to generate invoice for this repair job.';
  END IF;

  SELECT * INTO v_existing
  FROM public.invoices
  WHERE repair_job_id = p_repair_job_id AND status <> 'Cancelled'
  ORDER BY created_at DESC
  LIMIT 1;

  IF FOUND THEN
    RETURN v_existing;
  END IF;

  SELECT * INTO v_job FROM public.repair_jobs WHERE id = p_repair_job_id;
  IF NOT FOUND THEN
    RAISE EXCEPTION 'Repair job not found.';
  END IF;

  SELECT * INTO v_settings FROM public.garage_settings WHERE garage_id = v_job.garage_id LIMIT 1;
  v_tax_mode := CASE
    WHEN COALESCE(v_settings.tax_enabled, TRUE) = FALSE THEN 'none'
    ELSE COALESCE(v_settings.tax_mode, 'exclusive')
  END;

  INSERT INTO public.invoices (
    garage_id,
    invoice_number,
    repair_job_id,
    customer_id,
    vehicle_id,
    status,
    tax_mode,
    additional_charges,
    additional_charges_note,
    discount_type,
    discount_value,
    terms_and_conditions,
    created_by
  ) VALUES (
    v_job.garage_id,
    'DRAFT-' || UPPER(substr(replace(gen_random_uuid()::TEXT, '-', ''), 1, 8)),
    v_job.id,
    v_job.customer_id,
    v_job.vehicle_id,
    'Draft',
    v_tax_mode,
    v_job.additional_charges,
    v_job.additional_charges_note,
    v_job.discount_type,
    v_job.discount_value,
    v_settings.terms_and_conditions,
    auth.uid()
  )
  RETURNING id INTO v_inv_id;

  FOR v_part IN
    SELECT rjp.*, p.name AS product_name, p.part_number, p.sku
    FROM public.repair_job_parts rjp
    JOIN public.products p ON p.id = rjp.product_id
    WHERE rjp.repair_job_id = p_repair_job_id
  LOOP
    INSERT INTO public.invoice_items (
      invoice_id, item_type, product_id, item_name, part_number, sku,
      quantity, unit_price, gst_percentage
    ) VALUES (
      v_inv_id, 'part', v_part.product_id, v_part.product_name, v_part.part_number, v_part.sku,
      v_part.quantity, v_part.unit_price, v_part.gst_percentage
    );
  END LOOP;

  FOR v_srv IN
    SELECT * FROM public.repair_job_services WHERE repair_job_id = p_repair_job_id
  LOOP
    INSERT INTO public.invoice_items (
      invoice_id, item_type, labour_service_id, mechanic_id, item_name,
      quantity, unit_price, gst_percentage
    ) VALUES (
      v_inv_id, 'labour', v_srv.labour_service_id, v_srv.mechanic_id, v_srv.service_name,
      1, v_srv.charge, v_srv.gst_percentage
    );
  END LOOP;

  IF COALESCE(v_job.additional_charges, 0) > 0 THEN
    INSERT INTO public.invoice_items (
      invoice_id, item_type, item_name, quantity, unit_price, gst_percentage
    ) VALUES (
      v_inv_id,
      'additional',
      COALESCE(NULLIF(TRIM(v_job.additional_charges_note), ''), 'Additional Charges'),
      1,
      v_job.additional_charges,
      0
    );
  END IF;

  RETURN public.recalculate_invoice_totals(v_inv_id);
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
  IF NOT public.is_staff() THEN
    RAISE EXCEPTION 'Unauthorized.';
  END IF;

  SELECT * INTO v_inv FROM public.invoices WHERE id = p_invoice_id FOR UPDATE;
  IF NOT FOUND THEN
    RAISE EXCEPTION 'Invoice not found.';
  END IF;

  IF NOT public.is_platform_admin() AND v_inv.garage_id IS DISTINCT FROM public.get_my_garage_id() THEN
    RAISE EXCEPTION 'Permission denied to finalize this invoice.';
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
      garage_id,
      product_id,
      transaction_type,
      quantity_change,
      previous_stock,
      new_stock,
      unit_cost,
      reference_type,
      reference_id,
      notes,
      created_by
    ) VALUES (
      v_inv.garage_id,
      v_part_req.product_id,
      'sale_deduction',
      -v_part_req.req_qty,
      v_product.available_stock,
      v_product.available_stock - v_part_req.req_qty,
      v_product.purchase_price,
      'invoice',
      p_invoice_id,
      'Deducted on invoice finalization: ' || v_final_number,
      auth.uid()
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
    RAISE EXCEPTION 'Only billing staff, managers, or owners can cancel invoices.';
  END IF;

  SELECT * INTO v_inv FROM public.invoices WHERE id = p_invoice_id FOR UPDATE;
  IF NOT FOUND THEN
    RAISE EXCEPTION 'Invoice not found.';
  END IF;

  IF NOT public.is_platform_admin() AND v_inv.garage_id IS DISTINCT FROM public.get_my_garage_id() THEN
    RAISE EXCEPTION 'Permission denied to cancel this invoice.';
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
        garage_id,
        product_id,
        transaction_type,
        quantity_change,
        previous_stock,
        new_stock,
        unit_cost,
        reference_type,
        reference_id,
        notes,
        created_by
      ) VALUES (
        v_inv.garage_id,
        v_part_req.product_id,
        'sale_reversal',
        v_part_req.restore_qty,
        v_product.available_stock,
        v_product.available_stock + v_part_req.restore_qty,
        v_product.purchase_price,
        'invoice',
        p_invoice_id,
        'Restored on invoice cancellation: ' || v_inv.invoice_number,
        auth.uid()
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
  IF NOT public.is_staff() THEN
    RAISE EXCEPTION 'Unauthorized.';
  END IF;

  IF v_amount <= 0 THEN
    RAISE EXCEPTION 'Payment amount must be greater than zero.';
  END IF;

  SELECT * INTO v_inv FROM public.invoices WHERE id = p_invoice_id FOR UPDATE;
  IF NOT FOUND THEN
    RAISE EXCEPTION 'Invoice not found.';
  END IF;

  IF NOT public.is_platform_admin() AND v_inv.garage_id IS DISTINCT FROM public.get_my_garage_id() THEN
    RAISE EXCEPTION 'Permission denied to record payment for this invoice.';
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
    garage_id,
    invoice_id,
    customer_id,
    amount,
    payment_method,
    payment_type,
    reference_number,
    notes,
    received_by
  ) VALUES (
    v_inv.garage_id,
    p_invoice_id,
    v_inv.customer_id,
    v_amount,
    p_payment_method,
    p_payment_type,
    NULLIF(TRIM(p_reference_number), ''),
    NULLIF(TRIM(p_notes), ''),
    auth.uid()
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
-- 9. Grants on updated/new RPCs
-- ────────────────────────────────────────────────────────────────────────────
GRANT EXECUTE ON FUNCTION public.is_garage_admin() TO authenticated;
GRANT EXECUTE ON FUNCTION public.invite_garage_staff_by_email(TEXT, TEXT, UUID) TO authenticated;
GRANT EXECUTE ON FUNCTION public.write_activity_log(TEXT, TEXT, UUID, TEXT, JSONB, UUID) TO authenticated;
