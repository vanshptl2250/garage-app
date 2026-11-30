-- ============================================================
-- Migration 007: SaaS Multi-Tenant Transformation
-- Additive migration – safe to apply on existing schema
-- ============================================================

-- ─────────────────────────────────────────────────────────────
-- 1. Extend role enum: add garage_owner
-- ─────────────────────────────────────────────────────────────
DO $$
BEGIN
  ALTER TABLE user_roles DROP CONSTRAINT IF EXISTS user_roles_role_check;
  ALTER TABLE user_roles
    ADD CONSTRAINT user_roles_role_check
    CHECK (role IN ('super_admin','admin','garage_owner','manager','mechanic','billing_staff'));
EXCEPTION WHEN OTHERS THEN NULL;
END;
$$;

-- ─────────────────────────────────────────────────────────────
-- 2. Create GARAGES table
-- ─────────────────────────────────────────────────────────────
CREATE TABLE IF NOT EXISTS garages (
  id              UUID PRIMARY KEY DEFAULT gen_random_uuid(),
  name            TEXT NOT NULL,
  owner_name      TEXT NOT NULL,
  email           TEXT,
  phone           TEXT,
  address         TEXT,
  city            TEXT,
  state           TEXT,
  gstin           TEXT,
  logo_url        TEXT,
  logo_path       TEXT,
  status          TEXT NOT NULL DEFAULT 'active'
                  CHECK (status IN ('active','inactive','suspended')),
  created_at      TIMESTAMPTZ NOT NULL DEFAULT NOW(),
  updated_at      TIMESTAMPTZ NOT NULL DEFAULT NOW()
);

-- ─────────────────────────────────────────────────────────────
-- 3. Create GARAGE_MEMBERS table
-- ─────────────────────────────────────────────────────────────
CREATE TABLE IF NOT EXISTS garage_members (
  id          UUID PRIMARY KEY DEFAULT gen_random_uuid(),
  garage_id   UUID NOT NULL REFERENCES garages(id) ON DELETE CASCADE,
  user_id     UUID NOT NULL REFERENCES auth.users(id) ON DELETE CASCADE,
  role        TEXT NOT NULL
              CHECK (role IN ('garage_owner','manager','mechanic','billing_staff')),
  is_active   BOOLEAN NOT NULL DEFAULT TRUE,
  invited_by  UUID REFERENCES auth.users(id),
  joined_at   TIMESTAMPTZ DEFAULT NOW(),
  created_at  TIMESTAMPTZ NOT NULL DEFAULT NOW(),
  UNIQUE (garage_id, user_id)
);

-- ─────────────────────────────────────────────────────────────
-- 4. Create LOGIN_LOGS table
-- ─────────────────────────────────────────────────────────────
CREATE TABLE IF NOT EXISTS login_logs (
  id            UUID PRIMARY KEY DEFAULT gen_random_uuid(),
  user_id       UUID REFERENCES auth.users(id),
  garage_id     UUID REFERENCES garages(id),
  logged_in_at  TIMESTAMPTZ NOT NULL DEFAULT NOW(),
  ip_address    TEXT,
  user_agent    TEXT
);

-- ─────────────────────────────────────────────────────────────
-- 5. Create SUBSCRIPTIONS table
-- ─────────────────────────────────────────────────────────────
CREATE TABLE IF NOT EXISTS subscriptions (
  id          UUID PRIMARY KEY DEFAULT gen_random_uuid(),
  garage_id   UUID NOT NULL REFERENCES garages(id) ON DELETE CASCADE,
  plan        TEXT NOT NULL DEFAULT 'free'
              CHECK (plan IN ('free','basic','pro','enterprise')),
  status      TEXT NOT NULL DEFAULT 'active'
              CHECK (status IN ('active','expired','cancelled','trial')),
  starts_at   TIMESTAMPTZ NOT NULL DEFAULT NOW(),
  expires_at  TIMESTAMPTZ,
  created_at  TIMESTAMPTZ NOT NULL DEFAULT NOW(),
  updated_at  TIMESTAMPTZ NOT NULL DEFAULT NOW()
);

-- ─────────────────────────────────────────────────────────────
-- 6. Add garage_id to all business tables (additive, nullable)
-- ─────────────────────────────────────────────────────────────
ALTER TABLE customers        ADD COLUMN IF NOT EXISTS garage_id UUID REFERENCES garages(id);
ALTER TABLE vehicles         ADD COLUMN IF NOT EXISTS garage_id UUID REFERENCES garages(id);
ALTER TABLE mechanics        ADD COLUMN IF NOT EXISTS garage_id UUID REFERENCES garages(id);
ALTER TABLE products         ADD COLUMN IF NOT EXISTS garage_id UUID REFERENCES garages(id);
ALTER TABLE labour_services  ADD COLUMN IF NOT EXISTS garage_id UUID REFERENCES garages(id);
ALTER TABLE repair_jobs      ADD COLUMN IF NOT EXISTS garage_id UUID REFERENCES garages(id);
ALTER TABLE invoices         ADD COLUMN IF NOT EXISTS garage_id UUID REFERENCES garages(id);
ALTER TABLE payments         ADD COLUMN IF NOT EXISTS garage_id UUID REFERENCES garages(id);
ALTER TABLE activity_logs    ADD COLUMN IF NOT EXISTS garage_id UUID REFERENCES garages(id);
ALTER TABLE stock_transactions ADD COLUMN IF NOT EXISTS garage_id UUID REFERENCES garages(id);
ALTER TABLE suppliers        ADD COLUMN IF NOT EXISTS garage_id UUID REFERENCES garages(id);

-- ─────────────────────────────────────────────────────────────
-- 7. Transform garage_settings to per-garage (add garage_id)
-- ─────────────────────────────────────────────────────────────
ALTER TABLE garage_settings ADD COLUMN IF NOT EXISTS garage_id UUID REFERENCES garages(id);
ALTER TABLE garage_settings DROP CONSTRAINT IF EXISTS garage_settings_singleton_key_check;
ALTER TABLE garage_settings DROP CONSTRAINT IF EXISTS garage_settings_singleton_key_key;

-- ─────────────────────────────────────────────────────────────
-- 8. Helper: get_my_garage_id()
-- ─────────────────────────────────────────────────────────────
CREATE OR REPLACE FUNCTION get_my_garage_id()
RETURNS UUID LANGUAGE sql STABLE SECURITY DEFINER AS $$
  SELECT garage_id FROM garage_members
  WHERE user_id = auth.uid() AND is_active = TRUE
  LIMIT 1;
$$;

-- ─────────────────────────────────────────────────────────────
-- 9. Helper: is_platform_admin()
-- ─────────────────────────────────────────────────────────────
CREATE OR REPLACE FUNCTION is_platform_admin()
RETURNS BOOLEAN LANGUAGE sql STABLE SECURITY DEFINER AS $$
  SELECT EXISTS (
    SELECT 1 FROM user_roles
    WHERE user_id = auth.uid()
      AND role IN ('super_admin','admin')
  );
$$;

-- ─────────────────────────────────────────────────────────────
-- 10. Helper: is_garage_staff() — user belongs to their garage
-- ─────────────────────────────────────────────────────────────
CREATE OR REPLACE FUNCTION is_garage_staff()
RETURNS BOOLEAN LANGUAGE sql STABLE SECURITY DEFINER AS $$
  SELECT EXISTS (
    SELECT 1 FROM garage_members
    WHERE user_id = auth.uid() AND is_active = TRUE
  );
$$;

-- ─────────────────────────────────────────────────────────────
-- 11. register_garage() RPC — creates garage + member row
-- ─────────────────────────────────────────────────────────────
CREATE OR REPLACE FUNCTION register_garage(
  p_garage_name  TEXT,
  p_owner_name   TEXT,
  p_phone        TEXT DEFAULT NULL,
  p_address      TEXT DEFAULT NULL,
  p_city         TEXT DEFAULT NULL,
  p_state        TEXT DEFAULT NULL,
  p_email        TEXT DEFAULT NULL
)
RETURNS JSONB LANGUAGE plpgsql SECURITY DEFINER AS $$
DECLARE
  v_garage_id UUID;
  v_user_id   UUID := auth.uid();
BEGIN
  IF v_user_id IS NULL THEN
    RAISE EXCEPTION 'Not authenticated';
  END IF;

  -- Create garage
  INSERT INTO garages (name, owner_name, phone, address, city, state, email, status)
  VALUES (p_garage_name, p_owner_name, p_phone, p_address, p_city, p_state, p_email, 'active')
  RETURNING id INTO v_garage_id;

  -- Link as garage_owner in garage_members
  INSERT INTO garage_members (garage_id, user_id, role, is_active, joined_at)
  VALUES (v_garage_id, v_user_id, 'garage_owner', TRUE, NOW())
  ON CONFLICT (garage_id, user_id) DO UPDATE SET role = 'garage_owner', is_active = TRUE;

  -- Upsert user_roles
  INSERT INTO user_roles (user_id, role)
  VALUES (v_user_id, 'garage_owner')
  ON CONFLICT (user_id) DO UPDATE SET role = 'garage_owner', updated_at = NOW();

  -- Create default garage_settings for this garage
  INSERT INTO garage_settings (
    garage_id, garage_name, owner_name, contact_number, email, address,
    invoice_prefix, next_invoice_number, job_card_prefix, next_job_card_number,
    tax_enabled, tax_mode, default_parts_gst, default_labour_gst,
    currency, date_format
  ) VALUES (
    v_garage_id, p_garage_name, p_owner_name, p_phone, p_email, p_address,
    'INV-', 1, 'JC-', 1,
    TRUE, 'exclusive', 18, 18,
    'INR', 'DD/MM/YYYY'
  )
  ON CONFLICT DO NOTHING;

  -- Create free subscription
  INSERT INTO subscriptions (garage_id, plan, status)
  VALUES (v_garage_id, 'free', 'active')
  ON CONFLICT DO NOTHING;

  RETURN jsonb_build_object(
    'garage_id', v_garage_id,
    'garage_name', p_garage_name
  );
END;
$$;

-- ─────────────────────────────────────────────────────────────
-- 12. invite_garage_staff() — garage owner invites staff
-- ─────────────────────────────────────────────────────────────
CREATE OR REPLACE FUNCTION invite_garage_staff(
  p_staff_user_id UUID,
  p_role          TEXT,
  p_garage_id     UUID DEFAULT NULL
)
RETURNS JSONB LANGUAGE plpgsql SECURITY DEFINER AS $$
DECLARE
  v_garage_id UUID;
  v_caller_role TEXT;
BEGIN
  v_garage_id := COALESCE(p_garage_id, get_my_garage_id());
  IF v_garage_id IS NULL THEN
    RAISE EXCEPTION 'Caller is not a garage member';
  END IF;

  SELECT role INTO v_caller_role
  FROM garage_members
  WHERE user_id = auth.uid() AND garage_id = v_garage_id;

  IF v_caller_role NOT IN ('garage_owner','manager') THEN
    RAISE EXCEPTION 'Only garage_owner or manager can invite staff';
  END IF;

  IF p_role NOT IN ('manager','mechanic','billing_staff') THEN
    RAISE EXCEPTION 'Invalid staff role: %', p_role;
  END IF;

  INSERT INTO garage_members (garage_id, user_id, role, is_active, invited_by, joined_at)
  VALUES (v_garage_id, p_staff_user_id, p_role, TRUE, auth.uid(), NOW())
  ON CONFLICT (garage_id, user_id)
  DO UPDATE SET role = p_role, is_active = TRUE, invited_by = auth.uid();

  INSERT INTO user_roles (user_id, role, assigned_by)
  VALUES (p_staff_user_id, p_role, auth.uid())
  ON CONFLICT (user_id) DO UPDATE SET role = p_role, assigned_by = auth.uid(), updated_at = NOW();

  RETURN jsonb_build_object('success', TRUE, 'staff_user_id', p_staff_user_id, 'role', p_role);
END;
$$;

-- ─────────────────────────────────────────────────────────────
-- 13. Update handle_new_auth_user trigger
--     Only create profile row; no customer row; no role
-- ─────────────────────────────────────────────────────────────
CREATE OR REPLACE FUNCTION handle_new_auth_user()
RETURNS TRIGGER LANGUAGE plpgsql SECURITY DEFINER AS $$
BEGIN
  INSERT INTO profiles (id, full_name, email, phone, is_active)
  VALUES (
    NEW.id,
    COALESCE(NEW.raw_user_meta_data->>'full_name', split_part(NEW.email, '@', 1)),
    NEW.email,
    NEW.raw_user_meta_data->>'phone',
    TRUE
  )
  ON CONFLICT (id) DO UPDATE
    SET full_name = COALESCE(EXCLUDED.full_name, profiles.full_name),
        email = COALESCE(EXCLUDED.email, profiles.email),
        phone = COALESCE(EXCLUDED.phone, profiles.phone),
        updated_at = NOW();
  RETURN NEW;
END;
$$;

-- ─────────────────────────────────────────────────────────────
-- 14. Update record_user_login to log garage context
-- ─────────────────────────────────────────────────────────────
CREATE OR REPLACE FUNCTION record_user_login()
RETURNS VOID LANGUAGE plpgsql SECURITY DEFINER AS $$
DECLARE
  v_garage_id UUID;
BEGIN
  v_garage_id := get_my_garage_id();

  UPDATE profiles
  SET last_login_at = NOW(), updated_at = NOW()
  WHERE id = auth.uid();

  INSERT INTO login_logs (user_id, garage_id, logged_in_at)
  VALUES (auth.uid(), v_garage_id, NOW());
END;
$$;

-- ─────────────────────────────────────────────────────────────
-- 15. Update write_activity_log to accept garage_id
-- ─────────────────────────────────────────────────────────────
CREATE OR REPLACE FUNCTION write_activity_log(
  p_action       TEXT,
  p_entity_type  TEXT,
  p_entity_id    UUID    DEFAULT NULL,
  p_entity_label TEXT    DEFAULT NULL,
  p_details      JSONB   DEFAULT '{}',
  p_garage_id    UUID    DEFAULT NULL
)
RETURNS VOID LANGUAGE plpgsql SECURITY DEFINER AS $$
DECLARE
  v_profile  profiles%ROWTYPE;
  v_role_row user_roles%ROWTYPE;
  v_garage_id UUID;
BEGIN
  SELECT * INTO v_profile FROM profiles WHERE id = auth.uid();
  SELECT * INTO v_role_row FROM user_roles WHERE user_id = auth.uid();
  v_garage_id := COALESCE(p_garage_id, get_my_garage_id());

  INSERT INTO activity_logs (user_id, user_name, user_role, action, entity_type, entity_id, entity_label, details, garage_id)
  VALUES (
    auth.uid(),
    COALESCE(v_profile.full_name, 'System'),
    v_role_row.role,
    p_action,
    p_entity_type,
    p_entity_id,
    p_entity_label,
    COALESCE(p_details, '{}'),
    v_garage_id
  );
END;
$$;

-- ─────────────────────────────────────────────────────────────
-- 16. Platform admin stats RPC
-- ─────────────────────────────────────────────────────────────
CREATE OR REPLACE FUNCTION get_platform_stats()
RETURNS JSONB LANGUAGE plpgsql SECURITY DEFINER AS $$
BEGIN
  IF NOT is_platform_admin() THEN
    RAISE EXCEPTION 'Platform admin access required';
  END IF;

  RETURN jsonb_build_object(
    'total_garages',    (SELECT COUNT(*) FROM garages),
    'active_garages',   (SELECT COUNT(*) FROM garages WHERE status = 'active'),
    'inactive_garages', (SELECT COUNT(*) FROM garages WHERE status = 'inactive'),
    'suspended_garages',(SELECT COUNT(*) FROM garages WHERE status = 'suspended'),
    'total_users',      (SELECT COUNT(*) FROM profiles),
    'total_staff',      (SELECT COUNT(*) FROM garage_members WHERE is_active = TRUE),
    'total_repair_jobs',(SELECT COUNT(*) FROM repair_jobs),
    'total_invoices',   (SELECT COUNT(*) FROM invoices),
    'today_logins',     (SELECT COUNT(*) FROM login_logs WHERE logged_in_at >= CURRENT_DATE),
    'month_logins',     (SELECT COUNT(*) FROM login_logs WHERE logged_in_at >= date_trunc('month', NOW()))
  );
END;
$$;

-- ─────────────────────────────────────────────────────────────
-- 17. Garage dashboard stats RPC
-- ─────────────────────────────────────────────────────────────
CREATE OR REPLACE FUNCTION get_garage_dashboard_stats()
RETURNS JSONB LANGUAGE plpgsql SECURITY DEFINER AS $$
DECLARE
  v_garage_id UUID := get_my_garage_id();
BEGIN
  IF v_garage_id IS NULL THEN
    RAISE EXCEPTION 'Not a garage member';
  END IF;

  RETURN jsonb_build_object(
    'total_customers',    (SELECT COUNT(*) FROM customers     WHERE garage_id = v_garage_id),
    'total_vehicles',     (SELECT COUNT(*) FROM vehicles      WHERE garage_id = v_garage_id),
    'active_jobs',        (SELECT COUNT(*) FROM repair_jobs   WHERE garage_id = v_garage_id AND status NOT IN ('Completed','Delivered','Cancelled')),
    'completed_jobs',     (SELECT COUNT(*) FROM repair_jobs   WHERE garage_id = v_garage_id AND status = 'Completed'),
    'total_invoices',     (SELECT COUNT(*) FROM invoices      WHERE garage_id = v_garage_id),
    'pending_invoices',   (SELECT COUNT(*) FROM invoices      WHERE garage_id = v_garage_id AND status NOT IN ('Paid','Cancelled')),
    'total_revenue',      (SELECT COALESCE(SUM(amount),0) FROM payments WHERE garage_id = v_garage_id),
    'low_stock_count',    (SELECT COUNT(*) FROM products      WHERE garage_id = v_garage_id AND is_active AND available_stock <= minimum_stock),
    'total_mechanics',    (SELECT COUNT(*) FROM mechanics     WHERE garage_id = v_garage_id AND status = 'Active')
  );
END;
$$;

-- ─────────────────────────────────────────────────────────────
-- 18. Enable RLS on new tables
-- ─────────────────────────────────────────────────────────────
ALTER TABLE garages        ENABLE ROW LEVEL SECURITY;
ALTER TABLE garage_members ENABLE ROW LEVEL SECURITY;
ALTER TABLE login_logs     ENABLE ROW LEVEL SECURITY;
ALTER TABLE subscriptions  ENABLE ROW LEVEL SECURITY;

-- ─────────────────────────────────────────────────────────────
-- 19. RLS policies for garages
-- ─────────────────────────────────────────────────────────────
DROP POLICY IF EXISTS "platform_admin_all_garages"  ON garages;
DROP POLICY IF EXISTS "garage_member_read_own"       ON garages;

CREATE POLICY "platform_admin_all_garages" ON garages
  FOR ALL TO authenticated USING (is_platform_admin());

CREATE POLICY "garage_member_read_own" ON garages
  FOR SELECT TO authenticated
  USING (id = get_my_garage_id());

-- ─────────────────────────────────────────────────────────────
-- 20. RLS policies for garage_members
-- ─────────────────────────────────────────────────────────────
DROP POLICY IF EXISTS "platform_admin_all_members"   ON garage_members;
DROP POLICY IF EXISTS "garage_owner_manage_members"  ON garage_members;
DROP POLICY IF EXISTS "garage_member_read_own"       ON garage_members;

CREATE POLICY "platform_admin_all_members" ON garage_members
  FOR ALL TO authenticated USING (is_platform_admin());

CREATE POLICY "garage_owner_manage_members" ON garage_members
  FOR ALL TO authenticated
  USING (garage_id = get_my_garage_id())
  WITH CHECK (garage_id = get_my_garage_id());

-- ─────────────────────────────────────────────────────────────
-- 21. RLS policies for login_logs
-- ─────────────────────────────────────────────────────────────
DROP POLICY IF EXISTS "platform_admin_all_logs" ON login_logs;
DROP POLICY IF EXISTS "user_own_logs"            ON login_logs;

CREATE POLICY "platform_admin_all_logs" ON login_logs
  FOR ALL TO authenticated USING (is_platform_admin());

CREATE POLICY "user_own_logs" ON login_logs
  FOR SELECT TO authenticated USING (user_id = auth.uid());

-- ─────────────────────────────────────────────────────────────
-- 22. RLS policies for subscriptions
-- ─────────────────────────────────────────────────────────────
DROP POLICY IF EXISTS "platform_admin_all_subs"   ON subscriptions;
DROP POLICY IF EXISTS "garage_read_own_sub"       ON subscriptions;

CREATE POLICY "platform_admin_all_subs" ON subscriptions
  FOR ALL TO authenticated USING (is_platform_admin());

CREATE POLICY "garage_read_own_sub" ON subscriptions
  FOR SELECT TO authenticated USING (garage_id = get_my_garage_id());

-- ─────────────────────────────────────────────────────────────
-- 23. Update RLS on business tables to enforce garage_id
-- ─────────────────────────────────────────────────────────────

-- customers
DROP POLICY IF EXISTS "garage_customers_policy" ON customers;
DROP POLICY IF EXISTS "customers_staff_policy"  ON customers;
DROP POLICY IF EXISTS "customers_admin_policy"  ON customers;
CREATE POLICY "garage_customers_policy" ON customers
  FOR ALL TO authenticated
  USING (is_platform_admin() OR garage_id = get_my_garage_id())
  WITH CHECK (is_platform_admin() OR garage_id = get_my_garage_id());

-- vehicles
DROP POLICY IF EXISTS "garage_vehicles_policy" ON vehicles;
DROP POLICY IF EXISTS "vehicles_staff_policy"  ON vehicles;
DROP POLICY IF EXISTS "vehicles_admin_policy"  ON vehicles;
CREATE POLICY "garage_vehicles_policy" ON vehicles
  FOR ALL TO authenticated
  USING (is_platform_admin() OR garage_id = get_my_garage_id())
  WITH CHECK (is_platform_admin() OR garage_id = get_my_garage_id());

-- mechanics
DROP POLICY IF EXISTS "garage_mechanics_policy" ON mechanics;
DROP POLICY IF EXISTS "mechanics_staff_policy"  ON mechanics;
DROP POLICY IF EXISTS "mechanics_admin_policy"  ON mechanics;
CREATE POLICY "garage_mechanics_policy" ON mechanics
  FOR ALL TO authenticated
  USING (is_platform_admin() OR garage_id = get_my_garage_id())
  WITH CHECK (is_platform_admin() OR garage_id = get_my_garage_id());

-- products
DROP POLICY IF EXISTS "garage_products_policy" ON products;
DROP POLICY IF EXISTS "products_staff_policy"  ON products;
DROP POLICY IF EXISTS "products_admin_policy"  ON products;
CREATE POLICY "garage_products_policy" ON products
  FOR ALL TO authenticated
  USING (is_platform_admin() OR garage_id = get_my_garage_id())
  WITH CHECK (is_platform_admin() OR garage_id = get_my_garage_id());

-- labour_services
DROP POLICY IF EXISTS "garage_labour_services_policy" ON labour_services;
DROP POLICY IF EXISTS "labour_services_staff_policy"  ON labour_services;
DROP POLICY IF EXISTS "labour_services_admin_policy"  ON labour_services;
CREATE POLICY "garage_labour_services_policy" ON labour_services
  FOR ALL TO authenticated
  USING (is_platform_admin() OR garage_id = get_my_garage_id())
  WITH CHECK (is_platform_admin() OR garage_id = get_my_garage_id());

-- repair_jobs
DROP POLICY IF EXISTS "garage_repair_jobs_policy" ON repair_jobs;
DROP POLICY IF EXISTS "repair_jobs_staff_policy"  ON repair_jobs;
DROP POLICY IF EXISTS "repair_jobs_admin_policy"  ON repair_jobs;
CREATE POLICY "garage_repair_jobs_policy" ON repair_jobs
  FOR ALL TO authenticated
  USING (is_platform_admin() OR garage_id = get_my_garage_id())
  WITH CHECK (is_platform_admin() OR garage_id = get_my_garage_id());

-- invoices
DROP POLICY IF EXISTS "garage_invoices_policy" ON invoices;
DROP POLICY IF EXISTS "invoices_staff_policy"  ON invoices;
DROP POLICY IF EXISTS "invoices_admin_policy"  ON invoices;
CREATE POLICY "garage_invoices_policy" ON invoices
  FOR ALL TO authenticated
  USING (is_platform_admin() OR garage_id = get_my_garage_id())
  WITH CHECK (is_platform_admin() OR garage_id = get_my_garage_id());

-- payments
DROP POLICY IF EXISTS "garage_payments_policy" ON payments;
DROP POLICY IF EXISTS "payments_staff_policy"  ON payments;
DROP POLICY IF EXISTS "payments_admin_policy"  ON payments;
CREATE POLICY "garage_payments_policy" ON payments
  FOR ALL TO authenticated
  USING (is_platform_admin() OR garage_id = get_my_garage_id())
  WITH CHECK (is_platform_admin() OR garage_id = get_my_garage_id());

-- activity_logs
DROP POLICY IF EXISTS "garage_activity_logs_policy" ON activity_logs;
DROP POLICY IF EXISTS "activity_logs_staff_policy"  ON activity_logs;
DROP POLICY IF EXISTS "activity_logs_admin_policy"  ON activity_logs;
CREATE POLICY "garage_activity_logs_policy" ON activity_logs
  FOR ALL TO authenticated
  USING (is_platform_admin() OR garage_id = get_my_garage_id())
  WITH CHECK (is_platform_admin() OR garage_id = get_my_garage_id());

-- stock_transactions
DROP POLICY IF EXISTS "garage_stock_transactions_policy" ON stock_transactions;
DROP POLICY IF EXISTS "stock_transactions_staff_policy"  ON stock_transactions;
DROP POLICY IF EXISTS "stock_transactions_admin_policy"  ON stock_transactions;
CREATE POLICY "garage_stock_transactions_policy" ON stock_transactions
  FOR ALL TO authenticated
  USING (is_platform_admin() OR garage_id = get_my_garage_id())
  WITH CHECK (is_platform_admin() OR garage_id = get_my_garage_id());

-- suppliers
DROP POLICY IF EXISTS "garage_suppliers_policy" ON suppliers;
DROP POLICY IF EXISTS "suppliers_staff_policy"  ON suppliers;
DROP POLICY IF EXISTS "suppliers_admin_policy"  ON suppliers;
CREATE POLICY "garage_suppliers_policy" ON suppliers
  FOR ALL TO authenticated
  USING (is_platform_admin() OR garage_id = get_my_garage_id())
  WITH CHECK (is_platform_admin() OR garage_id = get_my_garage_id());

-- garage_settings
DROP POLICY IF EXISTS "garage_settings_policy"       ON garage_settings;
DROP POLICY IF EXISTS "garage_settings_staff_policy" ON garage_settings;
DROP POLICY IF EXISTS "garage_settings_admin_policy" ON garage_settings;
CREATE POLICY "garage_settings_policy" ON garage_settings
  FOR ALL TO authenticated
  USING (is_platform_admin() OR garage_id = get_my_garage_id())
  WITH CHECK (is_platform_admin() OR garage_id = get_my_garage_id());

-- ─────────────────────────────────────────────────────────────
-- 24. Grant execute on new RPCs
-- ─────────────────────────────────────────────────────────────
GRANT EXECUTE ON FUNCTION get_my_garage_id()           TO authenticated;
GRANT EXECUTE ON FUNCTION is_platform_admin()          TO authenticated;
GRANT EXECUTE ON FUNCTION is_garage_staff()            TO authenticated;
GRANT EXECUTE ON FUNCTION register_garage(TEXT,TEXT,TEXT,TEXT,TEXT,TEXT,TEXT) TO authenticated;
GRANT EXECUTE ON FUNCTION invite_garage_staff(UUID,TEXT,UUID) TO authenticated;
GRANT EXECUTE ON FUNCTION record_user_login()          TO authenticated;
GRANT EXECUTE ON FUNCTION write_activity_log(TEXT,TEXT,UUID,TEXT,JSONB,UUID) TO authenticated;
GRANT EXECUTE ON FUNCTION get_platform_stats()         TO authenticated;
GRANT EXECUTE ON FUNCTION get_garage_dashboard_stats() TO authenticated;

-- ─────────────────────────────────────────────────────────────
-- 25. Timestamps trigger for new tables
-- ─────────────────────────────────────────────────────────────
DO $$
BEGIN
  CREATE TRIGGER set_garages_updated_at
    BEFORE UPDATE ON garages
    FOR EACH ROW EXECUTE FUNCTION update_updated_at_column();
EXCEPTION WHEN duplicate_object THEN NULL;
END;
$$;

DO $$
BEGIN
  CREATE TRIGGER set_subscriptions_updated_at
    BEFORE UPDATE ON subscriptions
    FOR EACH ROW EXECUTE FUNCTION update_updated_at_column();
EXCEPTION WHEN duplicate_object THEN NULL;
END;
$$;
