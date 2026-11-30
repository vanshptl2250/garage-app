-- ============================================================================
-- Two-Wheeler Garage Pro: 001_schema.sql
-- Complete normalized PostgreSQL schema (18 tables) with constraints & indexes
-- ============================================================================

CREATE EXTENSION IF NOT EXISTS pgcrypto;

-- Sequences for human-friendly auto-generated codes
CREATE SEQUENCE IF NOT EXISTS public.seq_customer_code START WITH 1001;
CREATE SEQUENCE IF NOT EXISTS public.seq_vehicle_code START WITH 1001;
CREATE SEQUENCE IF NOT EXISTS public.seq_mechanic_code START WITH 101;
CREATE SEQUENCE IF NOT EXISTS public.seq_supplier_code START WITH 101;
CREATE SEQUENCE IF NOT EXISTS public.seq_product_code START WITH 1001;
CREATE SEQUENCE IF NOT EXISTS public.seq_service_code START WITH 101;
CREATE SEQUENCE IF NOT EXISTS public.seq_receipt_code START WITH 1001;

-- Updated-at trigger function
CREATE OR REPLACE FUNCTION public.update_updated_at_column()
RETURNS TRIGGER
LANGUAGE plpgsql
AS $$
BEGIN
  NEW.updated_at = now();
  RETURN NEW;
END;
$$;

-- ============================================================================
-- 1. profiles
-- ============================================================================
CREATE TABLE IF NOT EXISTS public.profiles (
  id UUID PRIMARY KEY REFERENCES auth.users(id) ON DELETE CASCADE,
  full_name TEXT NOT NULL CHECK (char_length(trim(full_name)) >= 2),
  email TEXT NOT NULL UNIQUE,
  phone TEXT,
  avatar_url TEXT,
  is_active BOOLEAN NOT NULL DEFAULT true,
  last_login_at TIMESTAMPTZ,
  created_at TIMESTAMPTZ NOT NULL DEFAULT now(),
  updated_at TIMESTAMPTZ NOT NULL DEFAULT now()
);

CREATE INDEX IF NOT EXISTS idx_profiles_email ON public.profiles(email);
CREATE INDEX IF NOT EXISTS idx_profiles_active ON public.profiles(is_active);

-- ============================================================================
-- 2. user_roles
-- ============================================================================
CREATE TABLE IF NOT EXISTS public.user_roles (
  id UUID PRIMARY KEY DEFAULT gen_random_uuid(),
  user_id UUID NOT NULL UNIQUE REFERENCES public.profiles(id) ON DELETE CASCADE,
  role TEXT NOT NULL CHECK (role IN ('super_admin', 'admin', 'manager', 'mechanic', 'billing_staff')),
  assigned_by UUID REFERENCES public.profiles(id) ON DELETE SET NULL,
  created_at TIMESTAMPTZ NOT NULL DEFAULT now(),
  updated_at TIMESTAMPTZ NOT NULL DEFAULT now()
);

CREATE INDEX IF NOT EXISTS idx_user_roles_user_id ON public.user_roles(user_id);
CREATE INDEX IF NOT EXISTS idx_user_roles_role ON public.user_roles(role);

-- ============================================================================
-- 3. customers
-- ============================================================================
CREATE TABLE IF NOT EXISTS public.customers (
  id UUID PRIMARY KEY DEFAULT gen_random_uuid(),
  customer_code TEXT NOT NULL UNIQUE DEFAULT ('CUS-' || lpad(nextval('public.seq_customer_code')::TEXT, 4, '0')),
  full_name TEXT NOT NULL CHECK (char_length(trim(full_name)) >= 2),
  mobile_number TEXT NOT NULL CHECK (char_length(trim(mobile_number)) >= 7),
  whatsapp_number TEXT,
  alternate_phone TEXT,
  address TEXT,
  city TEXT,
  notes TEXT,
  registration_date DATE NOT NULL DEFAULT CURRENT_DATE,
  created_by UUID REFERENCES public.profiles(id) ON DELETE SET NULL,
  created_at TIMESTAMPTZ NOT NULL DEFAULT now(),
  updated_at TIMESTAMPTZ NOT NULL DEFAULT now()
);

CREATE INDEX IF NOT EXISTS idx_customers_full_name ON public.customers(full_name);
CREATE INDEX IF NOT EXISTS idx_customers_mobile ON public.customers(mobile_number);
CREATE INDEX IF NOT EXISTS idx_customers_code ON public.customers(customer_code);

-- ============================================================================
-- 4. vehicles
-- ============================================================================
CREATE TABLE IF NOT EXISTS public.vehicles (
  id UUID PRIMARY KEY DEFAULT gen_random_uuid(),
  vehicle_code TEXT NOT NULL UNIQUE DEFAULT ('VEH-' || lpad(nextval('public.seq_vehicle_code')::TEXT, 4, '0')),
  customer_id UUID NOT NULL REFERENCES public.customers(id) ON DELETE RESTRICT,
  vehicle_type TEXT NOT NULL CHECK (vehicle_type IN ('Motorcycle', 'Scooter')),
  brand TEXT NOT NULL CHECK (char_length(trim(brand)) >= 1),
  model TEXT NOT NULL CHECK (char_length(trim(model)) >= 1),
  registration_number TEXT NOT NULL UNIQUE CHECK (char_length(trim(registration_number)) >= 4),
  engine_number TEXT,
  chassis_number TEXT,
  fuel_type TEXT NOT NULL DEFAULT 'Petrol' CHECK (fuel_type IN ('Petrol', 'Electric', 'CNG', 'Hybrid')),
  manufacturing_year INTEGER CHECK (manufacturing_year IS NULL OR (manufacturing_year >= 1950 AND manufacturing_year <= 2100)),
  current_odometer INTEGER NOT NULL DEFAULT 0 CHECK (current_odometer >= 0),
  notes TEXT,
  created_by UUID REFERENCES public.profiles(id) ON DELETE SET NULL,
  created_at TIMESTAMPTZ NOT NULL DEFAULT now(),
  updated_at TIMESTAMPTZ NOT NULL DEFAULT now()
);

CREATE INDEX IF NOT EXISTS idx_vehicles_customer_id ON public.vehicles(customer_id);
CREATE INDEX IF NOT EXISTS idx_vehicles_reg_number ON public.vehicles(registration_number);
CREATE INDEX IF NOT EXISTS idx_vehicles_brand ON public.vehicles(brand);

-- ============================================================================
-- 5. mechanics
-- ============================================================================
CREATE TABLE IF NOT EXISTS public.mechanics (
  id UUID PRIMARY KEY DEFAULT gen_random_uuid(),
  mechanic_code TEXT NOT NULL UNIQUE DEFAULT ('MEC-' || lpad(nextval('public.seq_mechanic_code')::TEXT, 4, '0')),
  profile_id UUID UNIQUE REFERENCES public.profiles(id) ON DELETE SET NULL,
  full_name TEXT NOT NULL CHECK (char_length(trim(full_name)) >= 2),
  mobile_number TEXT NOT NULL CHECK (char_length(trim(mobile_number)) >= 7),
  specialization TEXT,
  address TEXT,
  joining_date DATE NOT NULL DEFAULT CURRENT_DATE,
  status TEXT NOT NULL DEFAULT 'Active' CHECK (status IN ('Active', 'Inactive', 'On Leave')),
  created_at TIMESTAMPTZ NOT NULL DEFAULT now(),
  updated_at TIMESTAMPTZ NOT NULL DEFAULT now()
);

CREATE INDEX IF NOT EXISTS idx_mechanics_status ON public.mechanics(status);
CREATE INDEX IF NOT EXISTS idx_mechanics_profile_id ON public.mechanics(profile_id);

-- ============================================================================
-- 6. product_categories
-- ============================================================================
CREATE TABLE IF NOT EXISTS public.product_categories (
  id UUID PRIMARY KEY DEFAULT gen_random_uuid(),
  name TEXT NOT NULL UNIQUE,
  description TEXT,
  sort_order INTEGER NOT NULL DEFAULT 0,
  created_at TIMESTAMPTZ NOT NULL DEFAULT now(),
  updated_at TIMESTAMPTZ NOT NULL DEFAULT now()
);

-- ============================================================================
-- 7. suppliers
-- ============================================================================
CREATE TABLE IF NOT EXISTS public.suppliers (
  id UUID PRIMARY KEY DEFAULT gen_random_uuid(),
  supplier_code TEXT NOT NULL UNIQUE DEFAULT ('SUP-' || lpad(nextval('public.seq_supplier_code')::TEXT, 4, '0')),
  name TEXT NOT NULL CHECK (char_length(trim(name)) >= 2),
  contact_person TEXT,
  mobile_number TEXT NOT NULL CHECK (char_length(trim(mobile_number)) >= 7),
  email TEXT,
  gstin TEXT,
  address TEXT,
  city TEXT,
  notes TEXT,
  is_active BOOLEAN NOT NULL DEFAULT true,
  created_at TIMESTAMPTZ NOT NULL DEFAULT now(),
  updated_at TIMESTAMPTZ NOT NULL DEFAULT now()
);

CREATE INDEX IF NOT EXISTS idx_suppliers_name ON public.suppliers(name);

-- ============================================================================
-- 8. products
-- ============================================================================
CREATE TABLE IF NOT EXISTS public.products (
  id UUID PRIMARY KEY DEFAULT gen_random_uuid(),
  product_code TEXT NOT NULL UNIQUE DEFAULT ('PRD-' || lpad(nextval('public.seq_product_code')::TEXT, 4, '0')),
  name TEXT NOT NULL CHECK (char_length(trim(name)) >= 2),
  category_id UUID REFERENCES public.product_categories(id) ON DELETE SET NULL,
  brand TEXT NOT NULL DEFAULT '',
  manufacturer TEXT,
  part_number TEXT,
  sku TEXT NOT NULL UNIQUE,
  barcode TEXT UNIQUE,
  qr_code TEXT UNIQUE,
  purchase_price NUMERIC(12, 2) NOT NULL DEFAULT 0 CHECK (purchase_price >= 0),
  selling_price NUMERIC(12, 2) NOT NULL CHECK (selling_price >= 0),
  gst_percentage NUMERIC(5, 2) NOT NULL DEFAULT 18 CHECK (gst_percentage >= 0 AND gst_percentage <= 100),
  available_stock INTEGER NOT NULL DEFAULT 0 CHECK (available_stock >= 0),
  minimum_stock INTEGER NOT NULL DEFAULT 5 CHECK (minimum_stock >= 0),
  description TEXT,
  supplier_id UUID REFERENCES public.suppliers(id) ON DELETE SET NULL,
  image_url TEXT,
  image_path TEXT,
  is_active BOOLEAN NOT NULL DEFAULT true,
  created_by UUID REFERENCES public.profiles(id) ON DELETE SET NULL,
  created_at TIMESTAMPTZ NOT NULL DEFAULT now(),
  updated_at TIMESTAMPTZ NOT NULL DEFAULT now()
);

CREATE INDEX IF NOT EXISTS idx_products_name ON public.products(name);
CREATE INDEX IF NOT EXISTS idx_products_category ON public.products(category_id);
CREATE INDEX IF NOT EXISTS idx_products_sku ON public.products(sku);
CREATE INDEX IF NOT EXISTS idx_products_barcode ON public.products(barcode);
CREATE INDEX IF NOT EXISTS idx_products_qr_code ON public.products(qr_code);
CREATE INDEX IF NOT EXISTS idx_products_part_number ON public.products(part_number);
CREATE INDEX IF NOT EXISTS idx_products_stock ON public.products(available_stock, minimum_stock);

-- ============================================================================
-- 9. stock_transactions
-- ============================================================================
CREATE TABLE IF NOT EXISTS public.stock_transactions (
  id UUID PRIMARY KEY DEFAULT gen_random_uuid(),
  product_id UUID NOT NULL REFERENCES public.products(id) ON DELETE RESTRICT,
  transaction_type TEXT NOT NULL CHECK (
    transaction_type IN ('purchase', 'sale_deduction', 'sale_reversal', 'adjustment_in', 'adjustment_out', 'opening_stock')
  ),
  quantity_change INTEGER NOT NULL CHECK (quantity_change <> 0),
  previous_stock INTEGER NOT NULL CHECK (previous_stock >= 0),
  new_stock INTEGER NOT NULL CHECK (new_stock >= 0),
  unit_cost NUMERIC(12, 2) CHECK (unit_cost IS NULL OR unit_cost >= 0),
  supplier_id UUID REFERENCES public.suppliers(id) ON DELETE SET NULL,
  reference_type TEXT,
  reference_id UUID,
  notes TEXT,
  created_by UUID REFERENCES public.profiles(id) ON DELETE SET NULL,
  created_at TIMESTAMPTZ NOT NULL DEFAULT now(),
  updated_at TIMESTAMPTZ NOT NULL DEFAULT now()
);

CREATE INDEX IF NOT EXISTS idx_stock_tx_product ON public.stock_transactions(product_id, created_at DESC);
CREATE INDEX IF NOT EXISTS idx_stock_tx_ref ON public.stock_transactions(reference_type, reference_id);

-- ============================================================================
-- 10. labour_services
-- ============================================================================
CREATE TABLE IF NOT EXISTS public.labour_services (
  id UUID PRIMARY KEY DEFAULT gen_random_uuid(),
  service_code TEXT NOT NULL UNIQUE DEFAULT ('SRV-' || lpad(nextval('public.seq_service_code')::TEXT, 4, '0')),
  name TEXT NOT NULL UNIQUE,
  description TEXT,
  standard_charge NUMERIC(12, 2) NOT NULL DEFAULT 0 CHECK (standard_charge >= 0),
  estimated_duration_minutes INTEGER NOT NULL DEFAULT 30 CHECK (estimated_duration_minutes >= 0),
  default_mechanic_id UUID REFERENCES public.mechanics(id) ON DELETE SET NULL,
  gst_percentage NUMERIC(5, 2) NOT NULL DEFAULT 18 CHECK (gst_percentage >= 0 AND gst_percentage <= 100),
  is_active BOOLEAN NOT NULL DEFAULT true,
  created_at TIMESTAMPTZ NOT NULL DEFAULT now(),
  updated_at TIMESTAMPTZ NOT NULL DEFAULT now()
);

-- ============================================================================
-- 11. repair_jobs
-- ============================================================================
CREATE TABLE IF NOT EXISTS public.repair_jobs (
  id UUID PRIMARY KEY DEFAULT gen_random_uuid(),
  job_card_number TEXT NOT NULL UNIQUE,
  customer_id UUID NOT NULL REFERENCES public.customers(id) ON DELETE RESTRICT,
  vehicle_id UUID NOT NULL REFERENCES public.vehicles(id) ON DELETE RESTRICT,
  assigned_mechanic_id UUID REFERENCES public.mechanics(id) ON DELETE SET NULL,
  odometer_reading INTEGER NOT NULL DEFAULT 0 CHECK (odometer_reading >= 0),
  complaint TEXT NOT NULL CHECK (char_length(trim(complaint)) >= 2),
  inspection_notes TEXT,
  received_date TIMESTAMPTZ NOT NULL DEFAULT now(),
  expected_delivery_date TIMESTAMPTZ,
  completed_at TIMESTAMPTZ,
  delivered_at TIMESTAMPTZ,
  status TEXT NOT NULL DEFAULT 'Received' CHECK (
    status IN (
      'Received',
      'Inspection Pending',
      'Waiting for Approval',
      'In Progress',
      'Waiting for Spare Parts',
      'Completed',
      'Delivered',
      'Cancelled'
    )
  ),
  additional_charges NUMERIC(12, 2) NOT NULL DEFAULT 0 CHECK (additional_charges >= 0),
  additional_charges_note TEXT,
  discount_type TEXT NOT NULL DEFAULT 'fixed' CHECK (discount_type IN ('fixed', 'percentage')),
  discount_value NUMERIC(12, 2) NOT NULL DEFAULT 0 CHECK (discount_value >= 0),
  estimated_total NUMERIC(12, 2) NOT NULL DEFAULT 0 CHECK (estimated_total >= 0),
  final_bill_amount NUMERIC(12, 2) NOT NULL DEFAULT 0 CHECK (final_bill_amount >= 0),
  status_history JSONB NOT NULL DEFAULT '[]'::JSONB,
  created_by UUID REFERENCES public.profiles(id) ON DELETE SET NULL,
  created_at TIMESTAMPTZ NOT NULL DEFAULT now(),
  updated_at TIMESTAMPTZ NOT NULL DEFAULT now()
);

CREATE INDEX IF NOT EXISTS idx_repair_jobs_customer ON public.repair_jobs(customer_id);
CREATE INDEX IF NOT EXISTS idx_repair_jobs_vehicle ON public.repair_jobs(vehicle_id);
CREATE INDEX IF NOT EXISTS idx_repair_jobs_mechanic ON public.repair_jobs(assigned_mechanic_id);
CREATE INDEX IF NOT EXISTS idx_repair_jobs_status ON public.repair_jobs(status);
CREATE INDEX IF NOT EXISTS idx_repair_jobs_received ON public.repair_jobs(received_date DESC);

-- ============================================================================
-- 12. repair_job_parts
-- ============================================================================
CREATE TABLE IF NOT EXISTS public.repair_job_parts (
  id UUID PRIMARY KEY DEFAULT gen_random_uuid(),
  repair_job_id UUID NOT NULL REFERENCES public.repair_jobs(id) ON DELETE CASCADE,
  product_id UUID NOT NULL REFERENCES public.products(id) ON DELETE RESTRICT,
  quantity INTEGER NOT NULL CHECK (quantity > 0),
  unit_price NUMERIC(12, 2) NOT NULL CHECK (unit_price >= 0),
  gst_percentage NUMERIC(5, 2) NOT NULL DEFAULT 18 CHECK (gst_percentage >= 0 AND gst_percentage <= 100),
  line_total NUMERIC(12, 2) NOT NULL CHECK (line_total >= 0),
  created_at TIMESTAMPTZ NOT NULL DEFAULT now(),
  updated_at TIMESTAMPTZ NOT NULL DEFAULT now()
);

CREATE INDEX IF NOT EXISTS idx_job_parts_job_id ON public.repair_job_parts(repair_job_id);
CREATE INDEX IF NOT EXISTS idx_job_parts_product_id ON public.repair_job_parts(product_id);

-- ============================================================================
-- 13. repair_job_services
-- ============================================================================
CREATE TABLE IF NOT EXISTS public.repair_job_services (
  id UUID PRIMARY KEY DEFAULT gen_random_uuid(),
  repair_job_id UUID NOT NULL REFERENCES public.repair_jobs(id) ON DELETE CASCADE,
  labour_service_id UUID REFERENCES public.labour_services(id) ON DELETE SET NULL,
  service_name TEXT NOT NULL CHECK (char_length(trim(service_name)) >= 1),
  mechanic_id UUID REFERENCES public.mechanics(id) ON DELETE SET NULL,
  charge NUMERIC(12, 2) NOT NULL CHECK (charge >= 0),
  gst_percentage NUMERIC(5, 2) NOT NULL DEFAULT 18 CHECK (gst_percentage >= 0 AND gst_percentage <= 100),
  notes TEXT,
  created_at TIMESTAMPTZ NOT NULL DEFAULT now(),
  updated_at TIMESTAMPTZ NOT NULL DEFAULT now()
);

CREATE INDEX IF NOT EXISTS idx_job_services_job_id ON public.repair_job_services(repair_job_id);

-- ============================================================================
-- 14. invoices
-- ============================================================================
CREATE TABLE IF NOT EXISTS public.invoices (
  id UUID PRIMARY KEY DEFAULT gen_random_uuid(),
  invoice_number TEXT NOT NULL UNIQUE,
  repair_job_id UUID REFERENCES public.repair_jobs(id) ON DELETE RESTRICT,
  customer_id UUID NOT NULL REFERENCES public.customers(id) ON DELETE RESTRICT,
  vehicle_id UUID NOT NULL REFERENCES public.vehicles(id) ON DELETE RESTRICT,
  invoice_date TIMESTAMPTZ NOT NULL DEFAULT now(),
  finalized_at TIMESTAMPTZ,
  cancelled_at TIMESTAMPTZ,
  cancellation_reason TEXT,
  status TEXT NOT NULL DEFAULT 'Draft' CHECK (
    status IN ('Draft', 'Finalized', 'Partially Paid', 'Paid', 'Cancelled')
  ),
  tax_mode TEXT NOT NULL DEFAULT 'exclusive' CHECK (tax_mode IN ('exclusive', 'inclusive', 'none')),
  parts_subtotal NUMERIC(12, 2) NOT NULL DEFAULT 0 CHECK (parts_subtotal >= 0),
  labour_subtotal NUMERIC(12, 2) NOT NULL DEFAULT 0 CHECK (labour_subtotal >= 0),
  additional_charges NUMERIC(12, 2) NOT NULL DEFAULT 0 CHECK (additional_charges >= 0),
  additional_charges_note TEXT,
  subtotal NUMERIC(12, 2) NOT NULL DEFAULT 0 CHECK (subtotal >= 0),
  discount_type TEXT NOT NULL DEFAULT 'fixed' CHECK (discount_type IN ('fixed', 'percentage')),
  discount_value NUMERIC(12, 2) NOT NULL DEFAULT 0 CHECK (discount_value >= 0),
  discount_amount NUMERIC(12, 2) NOT NULL DEFAULT 0 CHECK (discount_amount >= 0),
  taxable_amount NUMERIC(12, 2) NOT NULL DEFAULT 0 CHECK (taxable_amount >= 0),
  cgst_amount NUMERIC(12, 2) NOT NULL DEFAULT 0 CHECK (cgst_amount >= 0),
  sgst_amount NUMERIC(12, 2) NOT NULL DEFAULT 0 CHECK (sgst_amount >= 0),
  igst_amount NUMERIC(12, 2) NOT NULL DEFAULT 0 CHECK (igst_amount >= 0),
  tax_amount NUMERIC(12, 2) NOT NULL DEFAULT 0 CHECK (tax_amount >= 0),
  grand_total NUMERIC(12, 2) NOT NULL DEFAULT 0 CHECK (grand_total >= 0),
  amount_paid NUMERIC(12, 2) NOT NULL DEFAULT 0 CHECK (amount_paid >= 0),
  balance_due NUMERIC(12, 2) NOT NULL DEFAULT 0 CHECK (balance_due >= 0),
  snapshot_garage JSONB NOT NULL DEFAULT '{}'::JSONB,
  snapshot_customer JSONB NOT NULL DEFAULT '{}'::JSONB,
  snapshot_vehicle JSONB NOT NULL DEFAULT '{}'::JSONB,
  pdf_storage_path TEXT,
  notes TEXT,
  terms_and_conditions TEXT,
  stock_deducted BOOLEAN NOT NULL DEFAULT false,
  created_by UUID REFERENCES public.profiles(id) ON DELETE SET NULL,
  finalized_by UUID REFERENCES public.profiles(id) ON DELETE SET NULL,
  created_at TIMESTAMPTZ NOT NULL DEFAULT now(),
  updated_at TIMESTAMPTZ NOT NULL DEFAULT now()
);

CREATE INDEX IF NOT EXISTS idx_invoices_customer ON public.invoices(customer_id);
CREATE INDEX IF NOT EXISTS idx_invoices_vehicle ON public.invoices(vehicle_id);
CREATE INDEX IF NOT EXISTS idx_invoices_repair_job ON public.invoices(repair_job_id);
CREATE INDEX IF NOT EXISTS idx_invoices_status ON public.invoices(status);
CREATE INDEX IF NOT EXISTS idx_invoices_date ON public.invoices(invoice_date DESC);

-- ============================================================================
-- 15. invoice_items
-- ============================================================================
CREATE TABLE IF NOT EXISTS public.invoice_items (
  id UUID PRIMARY KEY DEFAULT gen_random_uuid(),
  invoice_id UUID NOT NULL REFERENCES public.invoices(id) ON DELETE CASCADE,
  item_type TEXT NOT NULL CHECK (item_type IN ('part', 'labour', 'additional')),
  product_id UUID REFERENCES public.products(id) ON DELETE RESTRICT,
  labour_service_id UUID REFERENCES public.labour_services(id) ON DELETE SET NULL,
  mechanic_id UUID REFERENCES public.mechanics(id) ON DELETE SET NULL,
  item_name TEXT NOT NULL CHECK (char_length(trim(item_name)) >= 1),
  part_number TEXT,
  sku TEXT,
  quantity INTEGER NOT NULL DEFAULT 1 CHECK (quantity > 0),
  unit_price NUMERIC(12, 2) NOT NULL CHECK (unit_price >= 0),
  gst_percentage NUMERIC(5, 2) NOT NULL DEFAULT 0 CHECK (gst_percentage >= 0 AND gst_percentage <= 100),
  taxable_amount NUMERIC(12, 2) NOT NULL DEFAULT 0 CHECK (taxable_amount >= 0),
  tax_amount NUMERIC(12, 2) NOT NULL DEFAULT 0 CHECK (tax_amount >= 0),
  line_total NUMERIC(12, 2) NOT NULL CHECK (line_total >= 0),
  created_at TIMESTAMPTZ NOT NULL DEFAULT now(),
  updated_at TIMESTAMPTZ NOT NULL DEFAULT now()
);

CREATE INDEX IF NOT EXISTS idx_invoice_items_invoice ON public.invoice_items(invoice_id);
CREATE INDEX IF NOT EXISTS idx_invoice_items_product ON public.invoice_items(product_id);

-- ============================================================================
-- 16. payments
-- ============================================================================
CREATE TABLE IF NOT EXISTS public.payments (
  id UUID PRIMARY KEY DEFAULT gen_random_uuid(),
  receipt_number TEXT NOT NULL UNIQUE DEFAULT ('RCP-' || lpad(nextval('public.seq_receipt_code')::TEXT, 4, '0')),
  invoice_id UUID NOT NULL REFERENCES public.invoices(id) ON DELETE RESTRICT,
  customer_id UUID NOT NULL REFERENCES public.customers(id) ON DELETE RESTRICT,
  payment_date TIMESTAMPTZ NOT NULL DEFAULT now(),
  amount NUMERIC(12, 2) NOT NULL CHECK (amount > 0),
  payment_method TEXT NOT NULL CHECK (
    payment_method IN ('Cash', 'UPI', 'Google Pay', 'PhonePe', 'Paytm', 'Bank Transfer', 'Card', 'Other')
  ),
  payment_type TEXT NOT NULL DEFAULT 'Payment' CHECK (
    payment_type IN ('Payment', 'Advance', 'Refund', 'Reversal')
  ),
  reference_number TEXT,
  notes TEXT,
  is_reversed BOOLEAN NOT NULL DEFAULT false,
  reversed_payment_id UUID REFERENCES public.payments(id) ON DELETE SET NULL,
  received_by UUID REFERENCES public.profiles(id) ON DELETE SET NULL,
  created_at TIMESTAMPTZ NOT NULL DEFAULT now(),
  updated_at TIMESTAMPTZ NOT NULL DEFAULT now()
);

CREATE INDEX IF NOT EXISTS idx_payments_invoice ON public.payments(invoice_id);
CREATE INDEX IF NOT EXISTS idx_payments_customer ON public.payments(customer_id);
CREATE INDEX IF NOT EXISTS idx_payments_date ON public.payments(payment_date DESC);

-- ============================================================================
-- 17. garage_settings
-- ============================================================================
CREATE TABLE IF NOT EXISTS public.garage_settings (
  id UUID PRIMARY KEY DEFAULT gen_random_uuid(),
  singleton_key BOOLEAN NOT NULL UNIQUE DEFAULT true CHECK (singleton_key = true),
  garage_name TEXT NOT NULL DEFAULT 'Two-Wheeler Garage Pro',
  logo_url TEXT,
  logo_path TEXT,
  owner_name TEXT,
  contact_number TEXT,
  whatsapp_number TEXT,
  email TEXT,
  address TEXT,
  state TEXT,
  gstin TEXT,
  invoice_prefix TEXT NOT NULL DEFAULT 'INV',
  next_invoice_number INTEGER NOT NULL DEFAULT 1001 CHECK (next_invoice_number >= 1),
  job_card_prefix TEXT NOT NULL DEFAULT 'JC',
  next_job_card_number INTEGER NOT NULL DEFAULT 1001 CHECK (next_job_card_number >= 1),
  tax_enabled BOOLEAN NOT NULL DEFAULT true,
  tax_mode TEXT NOT NULL DEFAULT 'exclusive' CHECK (tax_mode IN ('exclusive', 'inclusive', 'none')),
  default_parts_gst NUMERIC(5, 2) NOT NULL DEFAULT 18 CHECK (default_parts_gst >= 0 AND default_parts_gst <= 100),
  default_labour_gst NUMERIC(5, 2) NOT NULL DEFAULT 18 CHECK (default_labour_gst >= 0 AND default_labour_gst <= 100),
  currency TEXT NOT NULL DEFAULT 'INR',
  date_format TEXT NOT NULL DEFAULT 'DD/MM/YYYY',
  invoice_footer TEXT DEFAULT 'Thank you for servicing your two-wheeler with us!',
  terms_and_conditions TEXT DEFAULT E'1. All repairs carry a 15-day workmanship warranty.\n2. Replaced old parts will be handed over upon request at delivery.\n3. Goods once sold cannot be returned unless manufacturing defective.',
  opening_hours TEXT DEFAULT 'Mon-Sat: 9:00 AM - 8:00 PM | Sun: 10:00 AM - 2:00 PM',
  created_at TIMESTAMPTZ NOT NULL DEFAULT now(),
  updated_at TIMESTAMPTZ NOT NULL DEFAULT now()
);

-- ============================================================================
-- 18. activity_logs
-- ============================================================================
CREATE TABLE IF NOT EXISTS public.activity_logs (
  id UUID PRIMARY KEY DEFAULT gen_random_uuid(),
  user_id UUID REFERENCES public.profiles(id) ON DELETE SET NULL,
  user_name TEXT NOT NULL,
  user_role TEXT,
  action TEXT NOT NULL,
  entity_type TEXT NOT NULL,
  entity_id UUID,
  entity_label TEXT,
  details JSONB NOT NULL DEFAULT '{}'::JSONB,
  created_at TIMESTAMPTZ NOT NULL DEFAULT now(),
  updated_at TIMESTAMPTZ NOT NULL DEFAULT now()
);

CREATE INDEX IF NOT EXISTS idx_activity_logs_created ON public.activity_logs(created_at DESC);
CREATE INDEX IF NOT EXISTS idx_activity_logs_user ON public.activity_logs(user_id);
CREATE INDEX IF NOT EXISTS idx_activity_logs_entity ON public.activity_logs(entity_type, entity_id);

-- ============================================================================
-- Attach updated_at triggers to all 18 tables
-- ============================================================================
DO $$
DECLARE
  tbl TEXT;
BEGIN
  FOREACH tbl IN ARRAY ARRAY[
    'profiles',
    'user_roles',
    'customers',
    'vehicles',
    'mechanics',
    'product_categories',
    'suppliers',
    'products',
    'stock_transactions',
    'labour_services',
    'repair_jobs',
    'repair_job_parts',
    'repair_job_services',
    'invoices',
    'invoice_items',
    'payments',
    'garage_settings',
    'activity_logs'
  ]
  LOOP
    EXECUTE format('DROP TRIGGER IF EXISTS trg_%I_updated_at ON public.%I;', tbl, tbl);
    EXECUTE format(
      'CREATE TRIGGER trg_%I_updated_at BEFORE UPDATE ON public.%I FOR EACH ROW EXECUTE FUNCTION public.update_updated_at_column();',
      tbl,
      tbl
    );
  END LOOP;
END;
$$;
