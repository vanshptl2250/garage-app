-- ============================================================================
-- Two-Wheeler Garage Pro: 006_public_user_separation.sql
-- Adds customer 'user' role, secure signup trigger, ownership RLS, and public RPCs
-- ============================================================================

-- 1. Support 'user' role alongside garage staff/admin roles
ALTER TABLE public.user_roles DROP CONSTRAINT IF EXISTS user_roles_role_check;
ALTER TABLE public.user_roles
  ADD CONSTRAINT user_roles_role_check
  CHECK (role IN ('super_admin', 'admin', 'manager', 'mechanic', 'billing_staff', 'user'));

-- 2. Link customers table to auth profiles safely
ALTER TABLE public.customers
  ADD COLUMN IF NOT EXISTS user_id UUID UNIQUE REFERENCES public.profiles(id) ON DELETE SET NULL,
  ADD COLUMN IF NOT EXISTS email TEXT;

CREATE INDEX IF NOT EXISTS idx_customers_user_id ON public.customers(user_id);
CREATE INDEX IF NOT EXISTS idx_customers_email ON public.customers(email);

-- 3. Guard customer user_id / customer_code from customer tampering
CREATE OR REPLACE FUNCTION public.guard_customer_update()
RETURNS TRIGGER
LANGUAGE plpgsql
SECURITY DEFINER
SET search_path = public
AS $$
BEGIN
  IF auth.uid() IS NOT NULL AND NOT public.is_staff() THEN
    IF NEW.user_id IS DISTINCT FROM OLD.user_id THEN
      RAISE EXCEPTION 'Customer ownership link cannot be reassigned.';
    END IF;
    IF NEW.customer_code IS DISTINCT FROM OLD.customer_code THEN
      RAISE EXCEPTION 'Customer ID cannot be modified.';
    END IF;
  END IF;
  RETURN NEW;
END;
$$;

DROP TRIGGER IF EXISTS trg_guard_customer_update ON public.customers;
CREATE TRIGGER trg_guard_customer_update
  BEFORE UPDATE ON public.customers
  FOR EACH ROW
  EXECUTE FUNCTION public.guard_customer_update();

-- 4. Secure Auth Signup Trigger: ALWAYS assigns default 'user' role (never trusts client metadata role)
CREATE OR REPLACE FUNCTION public.handle_new_auth_user()
RETURNS TRIGGER
LANGUAGE plpgsql
SECURITY DEFINER
SET search_path = public
AS $$
DECLARE
  v_name TEXT;
  v_phone TEXT;
  v_existing_customer_id UUID;
BEGIN
  v_name := COALESCE(
    NULLIF(TRIM(NEW.raw_user_meta_data->>'full_name'), ''),
    split_part(COALESCE(NEW.email, 'user'), '@', 1)
  );
  v_phone := NULLIF(TRIM(NEW.raw_user_meta_data->>'phone'), '');

  INSERT INTO public.profiles (id, full_name, email, phone, is_active)
  VALUES (NEW.id, v_name, LOWER(NEW.email), v_phone, true)
  ON CONFLICT (id) DO NOTHING;

  -- HARDCODED 'user' role: prevents any client-supplied role escalation
  INSERT INTO public.user_roles (user_id, role)
  VALUES (NEW.id, 'user')
  ON CONFLICT (user_id) DO NOTHING;

  -- Link an existing unlinked garage customer matching email or mobile, or create a fresh customer profile
  SELECT id INTO v_existing_customer_id
  FROM public.customers
  WHERE user_id IS NULL
    AND (
      (email IS NOT NULL AND LOWER(email) = LOWER(NEW.email))
      OR (v_phone IS NOT NULL AND mobile_number = v_phone)
    )
  ORDER BY created_at ASC
  LIMIT 1;

  IF v_existing_customer_id IS NOT NULL THEN
    UPDATE public.customers
    SET user_id = NEW.id, email = COALESCE(email, LOWER(NEW.email))
    WHERE id = v_existing_customer_id;
  ELSIF v_phone IS NOT NULL AND char_length(v_phone) >= 7 THEN
    INSERT INTO public.customers (user_id, full_name, mobile_number, whatsapp_number, email, created_by)
    VALUES (NEW.id, v_name, v_phone, v_phone, LOWER(NEW.email), NEW.id)
    ON CONFLICT (user_id) DO NOTHING;
  END IF;

  INSERT INTO public.activity_logs (user_id, user_name, user_role, action, entity_type, entity_id, entity_label)
  VALUES (NEW.id, v_name, 'user', 'User Registered', 'user', NEW.id, LOWER(NEW.email));

  RETURN NEW;
END;
$$;

DROP TRIGGER IF EXISTS on_auth_user_created ON auth.users;
CREATE TRIGGER on_auth_user_created
  AFTER INSERT ON auth.users
  FOR EACH ROW
  EXECUTE FUNCTION public.handle_new_auth_user();

-- 5. Update record_user_login so both customers ('user') and staff record login timestamps & audit entries
CREATE OR REPLACE FUNCTION public.record_user_login()
RETURNS VOID
LANGUAGE plpgsql
SECURITY DEFINER
SET search_path = public
AS $$
DECLARE
  v_uid UUID := auth.uid();
BEGIN
  IF v_uid IS NULL OR NOT public.current_user_is_active() THEN
    RETURN;
  END IF;

  UPDATE public.profiles
  SET last_login_at = now()
  WHERE id = v_uid;

  PERFORM public.write_activity_log('User Login', 'auth', v_uid, 'Session authenticated', '{}'::JSONB);
END;
$$;

-- 6. Customer Ownership RLS Helper & Policies
CREATE OR REPLACE FUNCTION public.is_own_customer(p_customer_id UUID)
RETURNS BOOLEAN
LANGUAGE sql
STABLE
SECURITY DEFINER
SET search_path = public
AS $$
  SELECT public.current_user_is_active() AND EXISTS (
    SELECT 1
    FROM public.customers c
    WHERE c.id = p_customer_id AND c.user_id = auth.uid()
  );
$$;

-- Customers can view and update only their own customer record
DROP POLICY IF EXISTS "customers_select_own_user" ON public.customers;
CREATE POLICY "customers_select_own_user" ON public.customers
  FOR SELECT TO authenticated
  USING (user_id = auth.uid() AND public.current_user_is_active());

DROP POLICY IF EXISTS "customers_update_own_user" ON public.customers;
CREATE POLICY "customers_update_own_user" ON public.customers
  FOR UPDATE TO authenticated
  USING (user_id = auth.uid() AND public.current_user_is_active())
  WITH CHECK (user_id = auth.uid() AND public.current_user_is_active());

-- Customers can view only their own vehicles
DROP POLICY IF EXISTS "vehicles_select_own_user" ON public.vehicles;
CREATE POLICY "vehicles_select_own_user" ON public.vehicles
  FOR SELECT TO authenticated
  USING (public.is_own_customer(customer_id));

-- Customers can view only their own repair jobs and labour services (read-only)
DROP POLICY IF EXISTS "repair_jobs_select_own_user" ON public.repair_jobs;
CREATE POLICY "repair_jobs_select_own_user" ON public.repair_jobs
  FOR SELECT TO authenticated
  USING (public.is_own_customer(customer_id));

DROP POLICY IF EXISTS "job_services_select_own_user" ON public.repair_job_services;
CREATE POLICY "job_services_select_own_user" ON public.repair_job_services
  FOR SELECT TO authenticated
  USING (
    EXISTS (
      SELECT 1 FROM public.repair_jobs rj
      WHERE rj.id = repair_job_id AND public.is_own_customer(rj.customer_id)
    )
  );

-- Customers can view only their own non-draft invoices & items (read-only)
DROP POLICY IF EXISTS "invoices_select_own_user" ON public.invoices;
CREATE POLICY "invoices_select_own_user" ON public.invoices
  FOR SELECT TO authenticated
  USING (public.is_own_customer(customer_id) AND status <> 'Draft');

DROP POLICY IF EXISTS "invoice_items_select_own_user" ON public.invoice_items;
CREATE POLICY "invoice_items_select_own_user" ON public.invoice_items
  FOR SELECT TO authenticated
  USING (
    EXISTS (
      SELECT 1 FROM public.invoices inv
      WHERE inv.id = invoice_id
        AND public.is_own_customer(inv.customer_id)
        AND inv.status <> 'Draft'
    )
  );

-- Customers can view only their own payments (read-only)
DROP POLICY IF EXISTS "payments_select_own_user" ON public.payments;
CREATE POLICY "payments_select_own_user" ON public.payments
  FOR SELECT TO authenticated
  USING (public.is_own_customer(customer_id));

-- 7. Safe Public Website RPCs (no sensitive settings, stock, or user PII exposed)
CREATE OR REPLACE FUNCTION public.get_public_garage_info()
RETURNS TABLE (
  garage_name TEXT,
  logo_url TEXT,
  contact_number TEXT,
  whatsapp_number TEXT,
  email TEXT,
  address TEXT,
  state TEXT,
  opening_hours TEXT,
  currency TEXT
)
LANGUAGE sql
STABLE
SECURITY DEFINER
SET search_path = public
AS $$
  SELECT
    gs.garage_name,
    gs.logo_url,
    gs.contact_number,
    gs.whatsapp_number,
    gs.email,
    gs.address,
    gs.state,
    gs.opening_hours,
    gs.currency
  FROM public.garage_settings gs
  LIMIT 1;
$$;

CREATE OR REPLACE FUNCTION public.get_public_services()
RETURNS TABLE (
  id UUID,
  service_code TEXT,
  name TEXT,
  description TEXT,
  standard_charge NUMERIC,
  estimated_duration_minutes INTEGER
)
LANGUAGE sql
STABLE
SECURITY DEFINER
SET search_path = public
AS $$
  SELECT
    ls.id,
    ls.service_code,
    ls.name,
    ls.description,
    ls.standard_charge,
    ls.estimated_duration_minutes
  FROM public.labour_services ls
  WHERE ls.is_active = true
  ORDER BY ls.name ASC;
$$;

-- Safe repair job parts projection for customers (omits inventory stock counts & supplier purchase prices)
CREATE OR REPLACE FUNCTION public.get_my_repair_job_parts(p_job_id UUID)
RETURNS TABLE (
  id UUID,
  repair_job_id UUID,
  product_name TEXT,
  brand TEXT,
  part_number TEXT,
  quantity INTEGER,
  unit_price NUMERIC,
  gst_percentage NUMERIC,
  line_total NUMERIC
)
LANGUAGE sql
STABLE
SECURITY DEFINER
SET search_path = public
AS $$
  SELECT
    rjp.id,
    rjp.repair_job_id,
    p.name AS product_name,
    p.brand,
    p.part_number,
    rjp.quantity,
    rjp.unit_price,
    rjp.gst_percentage,
    rjp.line_total
  FROM public.repair_job_parts rjp
  JOIN public.repair_jobs rj ON rj.id = rjp.repair_job_id
  JOIN public.products p ON p.id = rjp.product_id
  WHERE rjp.repair_job_id = p_job_id
    AND (public.is_staff() OR public.is_own_customer(rj.customer_id));
$$;

-- Safe Grants
GRANT EXECUTE ON FUNCTION public.is_own_customer(UUID) TO authenticated;
GRANT EXECUTE ON FUNCTION public.get_public_garage_info() TO anon, authenticated;
GRANT EXECUTE ON FUNCTION public.get_public_services() TO anon, authenticated;
GRANT EXECUTE ON FUNCTION public.get_my_repair_job_parts(UUID) TO authenticated;
