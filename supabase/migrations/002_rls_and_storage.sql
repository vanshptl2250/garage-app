-- ============================================================================
-- Two-Wheeler Garage Pro: 002_rls_and_storage.sql
-- Helper security functions, strict Row Level Security, and Storage buckets
-- ============================================================================

-- Security Helper Functions (SECURITY DEFINER to avoid recursive RLS lookups)
CREATE OR REPLACE FUNCTION public.current_user_is_active()
RETURNS BOOLEAN
LANGUAGE sql
STABLE
SECURITY DEFINER
SET search_path = public
AS $$
  SELECT COALESCE(
    (SELECT p.is_active FROM public.profiles p WHERE p.id = auth.uid()),
    false
  );
$$;

CREATE OR REPLACE FUNCTION public.current_user_role()
RETURNS TEXT
LANGUAGE sql
STABLE
SECURITY DEFINER
SET search_path = public
AS $$
  SELECT CASE
    WHEN public.current_user_is_active() THEN
      (SELECT ur.role FROM public.user_roles ur WHERE ur.user_id = auth.uid())
    ELSE NULL
  END;
$$;

CREATE OR REPLACE FUNCTION public.is_admin()
RETURNS BOOLEAN
LANGUAGE sql
STABLE
SECURITY DEFINER
SET search_path = public
AS $$
  SELECT public.current_user_role() IN ('super_admin', 'admin');
$$;

CREATE OR REPLACE FUNCTION public.is_super_admin()
RETURNS BOOLEAN
LANGUAGE sql
STABLE
SECURITY DEFINER
SET search_path = public
AS $$
  SELECT public.current_user_role() = 'super_admin';
$$;

CREATE OR REPLACE FUNCTION public.is_staff()
RETURNS BOOLEAN
LANGUAGE sql
STABLE
SECURITY DEFINER
SET search_path = public
AS $$
  SELECT public.current_user_role() IN ('super_admin', 'admin', 'manager', 'mechanic', 'billing_staff');
$$;

CREATE OR REPLACE FUNCTION public.can_manage_billing()
RETURNS BOOLEAN
LANGUAGE sql
STABLE
SECURITY DEFINER
SET search_path = public
AS $$
  SELECT public.current_user_role() IN ('super_admin', 'admin', 'manager', 'billing_staff');
$$;

CREATE OR REPLACE FUNCTION public.can_manage_inventory()
RETURNS BOOLEAN
LANGUAGE sql
STABLE
SECURITY DEFINER
SET search_path = public
AS $$
  SELECT public.current_user_role() IN ('super_admin', 'admin', 'manager');
$$;

CREATE OR REPLACE FUNCTION public.can_access_repair_job(p_job_id UUID)
RETURNS BOOLEAN
LANGUAGE sql
STABLE
SECURITY DEFINER
SET search_path = public
AS $$
  SELECT CASE
    WHEN public.can_manage_billing() THEN true
    WHEN NOT public.is_staff() THEN false
    ELSE EXISTS (
      SELECT 1
      FROM public.repair_jobs rj
      LEFT JOIN public.mechanics m ON m.id = rj.assigned_mechanic_id
      WHERE rj.id = p_job_id
        AND (
          rj.created_by = auth.uid()
          OR m.profile_id = auth.uid()
          OR rj.assigned_mechanic_id IS NULL
        )
    )
  END;
$$;

-- ============================================================================
-- Enable RLS on all 18 tables
-- ============================================================================
ALTER TABLE public.profiles ENABLE ROW LEVEL SECURITY;
ALTER TABLE public.user_roles ENABLE ROW LEVEL SECURITY;
ALTER TABLE public.customers ENABLE ROW LEVEL SECURITY;
ALTER TABLE public.vehicles ENABLE ROW LEVEL SECURITY;
ALTER TABLE public.mechanics ENABLE ROW LEVEL SECURITY;
ALTER TABLE public.product_categories ENABLE ROW LEVEL SECURITY;
ALTER TABLE public.suppliers ENABLE ROW LEVEL SECURITY;
ALTER TABLE public.products ENABLE ROW LEVEL SECURITY;
ALTER TABLE public.stock_transactions ENABLE ROW LEVEL SECURITY;
ALTER TABLE public.labour_services ENABLE ROW LEVEL SECURITY;
ALTER TABLE public.repair_jobs ENABLE ROW LEVEL SECURITY;
ALTER TABLE public.repair_job_parts ENABLE ROW LEVEL SECURITY;
ALTER TABLE public.repair_job_services ENABLE ROW LEVEL SECURITY;
ALTER TABLE public.invoices ENABLE ROW LEVEL SECURITY;
ALTER TABLE public.invoice_items ENABLE ROW LEVEL SECURITY;
ALTER TABLE public.payments ENABLE ROW LEVEL SECURITY;
ALTER TABLE public.garage_settings ENABLE ROW LEVEL SECURITY;
ALTER TABLE public.activity_logs ENABLE ROW LEVEL SECURITY;

-- ============================================================================
-- 1. profiles
-- ============================================================================
DROP POLICY IF EXISTS "profiles_select_self_or_admin" ON public.profiles;
CREATE POLICY "profiles_select_self_or_admin" ON public.profiles
  FOR SELECT TO authenticated
  USING (id = auth.uid() OR public.is_admin());

-- Users can update only their own name/phone/avatar (is_active guarded by trigger)
DROP POLICY IF EXISTS "profiles_update_self_or_admin" ON public.profiles;
CREATE POLICY "profiles_update_self_or_admin" ON public.profiles
  FOR UPDATE TO authenticated
  USING (id = auth.uid() OR public.is_admin())
  WITH CHECK (id = auth.uid() OR public.is_admin());

-- ============================================================================
-- 2. user_roles (Mutations exclusively via service_role / Edge Functions)
-- ============================================================================
DROP POLICY IF EXISTS "user_roles_select_own_or_admin" ON public.user_roles;
CREATE POLICY "user_roles_select_own_or_admin" ON public.user_roles
  FOR SELECT TO authenticated
  USING (user_id = auth.uid() OR public.is_admin());

-- ============================================================================
-- 3. customers
-- ============================================================================
DROP POLICY IF EXISTS "customers_select_staff" ON public.customers;
CREATE POLICY "customers_select_staff" ON public.customers
  FOR SELECT TO authenticated
  USING (public.is_staff());

DROP POLICY IF EXISTS "customers_insert_staff" ON public.customers;
CREATE POLICY "customers_insert_staff" ON public.customers
  FOR INSERT TO authenticated
  WITH CHECK (public.is_staff());

DROP POLICY IF EXISTS "customers_update_staff" ON public.customers;
CREATE POLICY "customers_update_staff" ON public.customers
  FOR UPDATE TO authenticated
  USING (public.is_staff())
  WITH CHECK (public.is_staff());

DROP POLICY IF EXISTS "customers_delete_admin" ON public.customers;
CREATE POLICY "customers_delete_admin" ON public.customers
  FOR DELETE TO authenticated
  USING (public.is_admin());

-- ============================================================================
-- 4. vehicles
-- ============================================================================
DROP POLICY IF EXISTS "vehicles_select_staff" ON public.vehicles;
CREATE POLICY "vehicles_select_staff" ON public.vehicles
  FOR SELECT TO authenticated
  USING (public.is_staff());

DROP POLICY IF EXISTS "vehicles_insert_staff" ON public.vehicles;
CREATE POLICY "vehicles_insert_staff" ON public.vehicles
  FOR INSERT TO authenticated
  WITH CHECK (public.is_staff());

DROP POLICY IF EXISTS "vehicles_update_staff" ON public.vehicles;
CREATE POLICY "vehicles_update_staff" ON public.vehicles
  FOR UPDATE TO authenticated
  USING (public.is_staff())
  WITH CHECK (public.is_staff());

DROP POLICY IF EXISTS "vehicles_delete_admin" ON public.vehicles;
CREATE POLICY "vehicles_delete_admin" ON public.vehicles
  FOR DELETE TO authenticated
  USING (public.is_admin());

-- ============================================================================
-- 5. mechanics
-- ============================================================================
DROP POLICY IF EXISTS "mechanics_select_staff" ON public.mechanics;
CREATE POLICY "mechanics_select_staff" ON public.mechanics
  FOR SELECT TO authenticated
  USING (public.is_staff());

DROP POLICY IF EXISTS "mechanics_manage_admin" ON public.mechanics;
CREATE POLICY "mechanics_manage_admin" ON public.mechanics
  FOR ALL TO authenticated
  USING (public.is_admin())
  WITH CHECK (public.is_admin());

-- ============================================================================
-- 6. product_categories
-- ============================================================================
DROP POLICY IF EXISTS "categories_select_staff" ON public.product_categories;
CREATE POLICY "categories_select_staff" ON public.product_categories
  FOR SELECT TO authenticated
  USING (public.is_staff());

DROP POLICY IF EXISTS "categories_manage_admin" ON public.product_categories;
CREATE POLICY "categories_manage_admin" ON public.product_categories
  FOR ALL TO authenticated
  USING (public.is_admin())
  WITH CHECK (public.is_admin());

-- ============================================================================
-- 7. suppliers
-- ============================================================================
DROP POLICY IF EXISTS "suppliers_select_staff" ON public.suppliers;
CREATE POLICY "suppliers_select_staff" ON public.suppliers
  FOR SELECT TO authenticated
  USING (public.is_staff());

DROP POLICY IF EXISTS "suppliers_manage_admin" ON public.suppliers;
CREATE POLICY "suppliers_manage_admin" ON public.suppliers
  FOR ALL TO authenticated
  USING (public.is_admin())
  WITH CHECK (public.is_admin());

-- ============================================================================
-- 8. products
-- ============================================================================
DROP POLICY IF EXISTS "products_select_staff" ON public.products;
CREATE POLICY "products_select_staff" ON public.products
  FOR SELECT TO authenticated
  USING (public.is_staff());

-- Staff can register newly scanned products if missing
DROP POLICY IF EXISTS "products_insert_staff" ON public.products;
CREATE POLICY "products_insert_staff" ON public.products
  FOR INSERT TO authenticated
  WITH CHECK (public.is_staff());

DROP POLICY IF EXISTS "products_update_inventory_managers" ON public.products;
CREATE POLICY "products_update_inventory_managers" ON public.products
  FOR UPDATE TO authenticated
  USING (public.can_manage_inventory())
  WITH CHECK (public.can_manage_inventory());

DROP POLICY IF EXISTS "products_delete_admin" ON public.products;
CREATE POLICY "products_delete_admin" ON public.products
  FOR DELETE TO authenticated
  USING (public.is_admin());

-- ============================================================================
-- 9. stock_transactions (Read by staff; mutations via RPCs)
-- ============================================================================
DROP POLICY IF EXISTS "stock_tx_select_staff" ON public.stock_transactions;
CREATE POLICY "stock_tx_select_staff" ON public.stock_transactions
  FOR SELECT TO authenticated
  USING (public.is_staff());

-- ============================================================================
-- 10. labour_services
-- ============================================================================
DROP POLICY IF EXISTS "labour_services_select_staff" ON public.labour_services;
CREATE POLICY "labour_services_select_staff" ON public.labour_services
  FOR SELECT TO authenticated
  USING (public.is_staff());

DROP POLICY IF EXISTS "labour_services_manage_admin" ON public.labour_services;
CREATE POLICY "labour_services_manage_admin" ON public.labour_services
  FOR ALL TO authenticated
  USING (public.is_admin())
  WITH CHECK (public.is_admin());

-- ============================================================================
-- 11. repair_jobs
-- ============================================================================
DROP POLICY IF EXISTS "repair_jobs_select_permitted" ON public.repair_jobs;
CREATE POLICY "repair_jobs_select_permitted" ON public.repair_jobs
  FOR SELECT TO authenticated
  USING (public.can_access_repair_job(id));

DROP POLICY IF EXISTS "repair_jobs_insert_staff" ON public.repair_jobs;
CREATE POLICY "repair_jobs_insert_staff" ON public.repair_jobs
  FOR INSERT TO authenticated
  WITH CHECK (public.is_staff());

DROP POLICY IF EXISTS "repair_jobs_update_permitted" ON public.repair_jobs;
CREATE POLICY "repair_jobs_update_permitted" ON public.repair_jobs
  FOR UPDATE TO authenticated
  USING (public.can_access_repair_job(id))
  WITH CHECK (public.can_access_repair_job(id));

DROP POLICY IF EXISTS "repair_jobs_delete_admin" ON public.repair_jobs;
CREATE POLICY "repair_jobs_delete_admin" ON public.repair_jobs
  FOR DELETE TO authenticated
  USING (public.is_admin());

-- ============================================================================
-- 12. repair_job_parts
-- ============================================================================
DROP POLICY IF EXISTS "job_parts_select_permitted" ON public.repair_job_parts;
CREATE POLICY "job_parts_select_permitted" ON public.repair_job_parts
  FOR SELECT TO authenticated
  USING (public.can_access_repair_job(repair_job_id));

DROP POLICY IF EXISTS "job_parts_modify_permitted" ON public.repair_job_parts;
CREATE POLICY "job_parts_modify_permitted" ON public.repair_job_parts
  FOR ALL TO authenticated
  USING (public.can_access_repair_job(repair_job_id))
  WITH CHECK (public.can_access_repair_job(repair_job_id));

-- ============================================================================
-- 13. repair_job_services
-- ============================================================================
DROP POLICY IF EXISTS "job_services_select_permitted" ON public.repair_job_services;
CREATE POLICY "job_services_select_permitted" ON public.repair_job_services
  FOR SELECT TO authenticated
  USING (public.can_access_repair_job(repair_job_id));

DROP POLICY IF EXISTS "job_services_modify_permitted" ON public.repair_job_services;
CREATE POLICY "job_services_modify_permitted" ON public.repair_job_services
  FOR ALL TO authenticated
  USING (public.can_access_repair_job(repair_job_id))
  WITH CHECK (public.can_access_repair_job(repair_job_id));

-- ============================================================================
-- 14. invoices (Finalized/Paid/Cancelled invoices immutable except via RPCs)
-- ============================================================================
DROP POLICY IF EXISTS "invoices_select_permitted" ON public.invoices;
CREATE POLICY "invoices_select_permitted" ON public.invoices
  FOR SELECT TO authenticated
  USING (
    public.can_manage_billing()
    OR (repair_job_id IS NOT NULL AND public.can_access_repair_job(repair_job_id))
    OR created_by = auth.uid()
  );

DROP POLICY IF EXISTS "invoices_insert_staff" ON public.invoices;
CREATE POLICY "invoices_insert_staff" ON public.invoices
  FOR INSERT TO authenticated
  WITH CHECK (
    public.is_staff()
    AND status = 'Draft'
    AND stock_deducted = false
  );

DROP POLICY IF EXISTS "invoices_update_draft_only" ON public.invoices;
CREATE POLICY "invoices_update_draft_only" ON public.invoices
  FOR UPDATE TO authenticated
  USING (
    public.is_staff()
    AND status = 'Draft'
    AND stock_deducted = false
    AND (
      public.can_manage_billing()
      OR (repair_job_id IS NOT NULL AND public.can_access_repair_job(repair_job_id))
      OR created_by = auth.uid()
    )
  )
  WITH CHECK (
    public.is_staff()
    AND status = 'Draft'
    AND stock_deducted = false
  );

DROP POLICY IF EXISTS "invoices_delete_admin_draft" ON public.invoices;
CREATE POLICY "invoices_delete_admin_draft" ON public.invoices
  FOR DELETE TO authenticated
  USING (public.is_admin() AND status = 'Draft' AND stock_deducted = false);

-- ============================================================================
-- 15. invoice_items (Immutable once parent invoice leaves Draft)
-- ============================================================================
DROP POLICY IF EXISTS "invoice_items_select_permitted" ON public.invoice_items;
CREATE POLICY "invoice_items_select_permitted" ON public.invoice_items
  FOR SELECT TO authenticated
  USING (
    EXISTS (
      SELECT 1 FROM public.invoices inv
      WHERE inv.id = invoice_id
        AND (
          public.can_manage_billing()
          OR (inv.repair_job_id IS NOT NULL AND public.can_access_repair_job(inv.repair_job_id))
          OR inv.created_by = auth.uid()
        )
    )
  );

DROP POLICY IF EXISTS "invoice_items_modify_draft_only" ON public.invoice_items;
CREATE POLICY "invoice_items_modify_draft_only" ON public.invoice_items
  FOR ALL TO authenticated
  USING (
    public.is_staff()
    AND EXISTS (
      SELECT 1 FROM public.invoices inv
      WHERE inv.id = invoice_id
        AND inv.status = 'Draft'
        AND inv.stock_deducted = false
    )
  )
  WITH CHECK (
    public.is_staff()
    AND EXISTS (
      SELECT 1 FROM public.invoices inv
      WHERE inv.id = invoice_id
        AND inv.status = 'Draft'
        AND inv.stock_deducted = false
    )
  );

-- ============================================================================
-- 16. payments (Insertions strictly through record_invoice_payment RPC)
-- ============================================================================
DROP POLICY IF EXISTS "payments_select_permitted" ON public.payments;
CREATE POLICY "payments_select_permitted" ON public.payments
  FOR SELECT TO authenticated
  USING (
    public.can_manage_billing()
    OR received_by = auth.uid()
    OR EXISTS (
      SELECT 1 FROM public.invoices inv
      WHERE inv.id = invoice_id
        AND inv.repair_job_id IS NOT NULL
        AND public.can_access_repair_job(inv.repair_job_id)
    )
  );

-- ============================================================================
-- 17. garage_settings
-- ============================================================================
DROP POLICY IF EXISTS "garage_settings_select_staff" ON public.garage_settings;
CREATE POLICY "garage_settings_select_staff" ON public.garage_settings
  FOR SELECT TO authenticated
  USING (public.is_staff());

DROP POLICY IF EXISTS "garage_settings_update_admin" ON public.garage_settings;
CREATE POLICY "garage_settings_update_admin" ON public.garage_settings
  FOR UPDATE TO authenticated
  USING (public.is_admin())
  WITH CHECK (public.is_admin());

-- ============================================================================
-- 18. activity_logs (Admin read-only; immutable audit ledger)
-- ============================================================================
DROP POLICY IF EXISTS "activity_logs_select_admin" ON public.activity_logs;
CREATE POLICY "activity_logs_select_admin" ON public.activity_logs
  FOR SELECT TO authenticated
  USING (public.is_admin());

DROP POLICY IF EXISTS "activity_logs_insert_self_staff" ON public.activity_logs;
CREATE POLICY "activity_logs_insert_self_staff" ON public.activity_logs
  FOR INSERT TO authenticated
  WITH CHECK (public.is_staff() AND (user_id IS NULL OR user_id = auth.uid()));

-- ============================================================================
-- Supabase Storage Buckets & Policies
-- ============================================================================
INSERT INTO storage.buckets (id, name, public, file_size_limit, allowed_mime_types)
VALUES
  ('product-images', 'product-images', true, 5242880, ARRAY['image/jpeg', 'image/png', 'image/webp']),
  ('garage-assets', 'garage-assets', true, 5242880, ARRAY['image/jpeg', 'image/png', 'image/webp', 'image/svg+xml']),
  ('invoice-pdfs', 'invoice-pdfs', false, 10485760, ARRAY['application/pdf'])
ON CONFLICT (id) DO UPDATE SET
  public = EXCLUDED.public,
  file_size_limit = EXCLUDED.file_size_limit,
  allowed_mime_types = EXCLUDED.allowed_mime_types;

-- Product images: public read, staff upload/update, manager/admin delete
DROP POLICY IF EXISTS "product_images_public_read" ON storage.objects;
CREATE POLICY "product_images_public_read" ON storage.objects
  FOR SELECT USING (bucket_id = 'product-images');

DROP POLICY IF EXISTS "product_images_staff_upload" ON storage.objects;
CREATE POLICY "product_images_staff_upload" ON storage.objects
  FOR INSERT TO authenticated
  WITH CHECK (bucket_id = 'product-images' AND public.is_staff());

DROP POLICY IF EXISTS "product_images_staff_update" ON storage.objects;
CREATE POLICY "product_images_staff_update" ON storage.objects
  FOR UPDATE TO authenticated
  USING (bucket_id = 'product-images' AND public.can_manage_inventory());

DROP POLICY IF EXISTS "product_images_admin_delete" ON storage.objects;
CREATE POLICY "product_images_admin_delete" ON storage.objects
  FOR DELETE TO authenticated
  USING (bucket_id = 'product-images' AND public.is_admin());

-- Garage assets: public read (for invoice headers), admin write
DROP POLICY IF EXISTS "garage_assets_public_read" ON storage.objects;
CREATE POLICY "garage_assets_public_read" ON storage.objects
  FOR SELECT USING (bucket_id = 'garage-assets');

DROP POLICY IF EXISTS "garage_assets_admin_write" ON storage.objects;
CREATE POLICY "garage_assets_admin_write" ON storage.objects
  FOR ALL TO authenticated
  USING (bucket_id = 'garage-assets' AND public.is_admin())
  WITH CHECK (bucket_id = 'garage-assets' AND public.is_admin());

-- Invoice PDFs: PRIVATE bucket, authenticated staff read/insert only
DROP POLICY IF EXISTS "invoice_pdfs_staff_read" ON storage.objects;
CREATE POLICY "invoice_pdfs_staff_read" ON storage.objects
  FOR SELECT TO authenticated
  USING (bucket_id = 'invoice-pdfs' AND public.is_staff());

DROP POLICY IF EXISTS "invoice_pdfs_staff_insert" ON storage.objects;
CREATE POLICY "invoice_pdfs_staff_insert" ON storage.objects
  FOR INSERT TO authenticated
  WITH CHECK (bucket_id = 'invoice-pdfs' AND public.is_staff());

DROP POLICY IF EXISTS "invoice_pdfs_admin_delete" ON storage.objects;
CREATE POLICY "invoice_pdfs_admin_delete" ON storage.objects
  FOR DELETE TO authenticated
  USING (bucket_id = 'invoice-pdfs' AND public.is_admin());
