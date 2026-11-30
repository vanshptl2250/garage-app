-- ============================================================================
-- Two-Wheeler Garage Pro: 003_functions_and_triggers.sql
-- Triggers, audit helpers, and atomic transactional RPCs
-- ============================================================================

-- 1. Prevent non-admins from escalating privileges or toggling is_active
CREATE OR REPLACE FUNCTION public.guard_profile_update()
RETURNS TRIGGER
LANGUAGE plpgsql
SECURITY DEFINER
SET search_path = public
AS $$
BEGIN
  IF auth.uid() IS NOT NULL AND NOT public.is_admin() THEN
    IF NEW.is_active IS DISTINCT FROM OLD.is_active THEN
      RAISE EXCEPTION 'Only administrators can change account activation status.';
    END IF;
    IF NEW.email IS DISTINCT FROM OLD.email THEN
      RAISE EXCEPTION 'Email address cannot be modified directly.';
    END IF;
  END IF;
  RETURN NEW;
END;
$$;

DROP TRIGGER IF EXISTS trg_guard_profile_update ON public.profiles;
CREATE TRIGGER trg_guard_profile_update
  BEFORE UPDATE ON public.profiles
  FOR EACH ROW
  EXECUTE FUNCTION public.guard_profile_update();

-- 2. Normalize vehicle registration numbers and sync odometer
CREATE OR REPLACE FUNCTION public.normalize_vehicle_fields()
RETURNS TRIGGER
LANGUAGE plpgsql
AS $$
BEGIN
  NEW.registration_number = UPPER(TRIM(NEW.registration_number));
  NEW.brand = TRIM(NEW.brand);
  NEW.model = TRIM(NEW.model);
  IF NEW.engine_number IS NOT NULL AND TRIM(NEW.engine_number) = '' THEN
    NEW.engine_number = NULL;
  END IF;
  IF NEW.chassis_number IS NOT NULL AND TRIM(NEW.chassis_number) = '' THEN
    NEW.chassis_number = NULL;
  END IF;
  RETURN NEW;
END;
$$;

DROP TRIGGER IF EXISTS trg_normalize_vehicle_fields ON public.vehicles;
CREATE TRIGGER trg_normalize_vehicle_fields
  BEFORE INSERT OR UPDATE ON public.vehicles
  FOR EACH ROW
  EXECUTE FUNCTION public.normalize_vehicle_fields();

-- 3. Normalize product codes & guard direct stock mutations outside RPCs
CREATE OR REPLACE FUNCTION public.normalize_and_guard_product()
RETURNS TRIGGER
LANGUAGE plpgsql
SECURITY DEFINER
SET search_path = public
AS $$
BEGIN
  NEW.sku = UPPER(TRIM(NEW.sku));
  IF NEW.barcode IS NOT NULL THEN
    NEW.barcode = NULLIF(TRIM(NEW.barcode), '');
  END IF;
  IF NEW.qr_code IS NOT NULL THEN
    NEW.qr_code = NULLIF(TRIM(NEW.qr_code), '');
  END IF;
  IF NEW.part_number IS NOT NULL THEN
    NEW.part_number = NULLIF(TRIM(NEW.part_number), '');
  END IF;

  IF TG_OP = 'UPDATE' AND NEW.available_stock IS DISTINCT FROM OLD.available_stock THEN
    IF COALESCE(current_setting('garage.allow_stock_mutation', true), '') <> 'true' THEN
      RAISE EXCEPTION 'Direct stock edits are disabled; use adjust_product_stock or invoice finalization.';
    END IF;
  END IF;

  RETURN NEW;
END;
$$;

DROP TRIGGER IF EXISTS trg_normalize_and_guard_product ON public.products;
CREATE TRIGGER trg_normalize_and_guard_product
  BEFORE INSERT OR UPDATE ON public.products
  FOR EACH ROW
  EXECUTE FUNCTION public.normalize_and_guard_product();

-- Record opening stock ledger entry automatically when product is created with stock > 0
CREATE OR REPLACE FUNCTION public.log_opening_product_stock()
RETURNS TRIGGER
LANGUAGE plpgsql
SECURITY DEFINER
SET search_path = public
AS $$
BEGIN
  IF NEW.available_stock > 0 THEN
    INSERT INTO public.stock_transactions (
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

DROP TRIGGER IF EXISTS trg_log_opening_product_stock ON public.products;
CREATE TRIGGER trg_log_opening_product_stock
  AFTER INSERT ON public.products
  FOR EACH ROW
  EXECUTE FUNCTION public.log_opening_product_stock();

-- 4. Internal audit log writer
CREATE OR REPLACE FUNCTION public.write_activity_log(
  p_action TEXT,
  p_entity_type TEXT,
  p_entity_id UUID DEFAULT NULL,
  p_entity_label TEXT DEFAULT NULL,
  p_details JSONB DEFAULT '{}'::JSONB
)
RETURNS VOID
LANGUAGE plpgsql
SECURITY DEFINER
SET search_path = public
AS $$
DECLARE
  v_uid UUID := auth.uid();
  v_name TEXT := 'System';
  v_role TEXT := 'system';
BEGIN
  IF v_uid IS NOT NULL THEN
    SELECT COALESCE(p.full_name, p.email, 'Staff User') INTO v_name
    FROM public.profiles p WHERE p.id = v_uid;
    SELECT ur.role INTO v_role
    FROM public.user_roles ur WHERE ur.user_id = v_uid;
  END IF;

  INSERT INTO public.activity_logs (
    user_id,
    user_name,
    user_role,
    action,
    entity_type,
    entity_id,
    entity_label,
    details
  ) VALUES (
    v_uid,
    COALESCE(v_name, 'System'),
    v_role,
    p_action,
    p_entity_type,
    p_entity_id,
    p_entity_label,
    COALESCE(p_details, '{}'::JSONB)
  );
END;
$$;

-- 5. Record login timestamp & activity log
CREATE OR REPLACE FUNCTION public.record_user_login()
RETURNS VOID
LANGUAGE plpgsql
SECURITY DEFINER
SET search_path = public
AS $$
DECLARE
  v_uid UUID := auth.uid();
BEGIN
  IF v_uid IS NULL OR NOT public.is_staff() THEN
    RETURN;
  END IF;

  UPDATE public.profiles
  SET last_login_at = now()
  WHERE id = v_uid;

  PERFORM public.write_activity_log('User Login', 'auth', v_uid, 'Session authenticated', '{}'::JSONB);
END;
$$;

-- 6. Auto-assign job card number & initial timeline + sync vehicle odometer
CREATE OR REPLACE FUNCTION public.prepare_repair_job()
RETURNS TRIGGER
LANGUAGE plpgsql
SECURITY DEFINER
SET search_path = public
AS $$
DECLARE
  v_settings public.garage_settings%ROWTYPE;
  v_user_name TEXT := 'Staff';
BEGIN
  IF NEW.job_card_number IS NULL OR TRIM(NEW.job_card_number) = '' THEN
    SELECT * INTO v_settings FROM public.garage_settings LIMIT 1 FOR UPDATE;
    IF NOT FOUND THEN
      NEW.job_card_number = 'JC-' || lpad(floor(random() * 9000 + 1000)::TEXT, 4, '0');
    ELSE
      NEW.job_card_number = v_settings.job_card_prefix || '-' || lpad(v_settings.next_job_card_number::TEXT, 4, '0');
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
        'changed_at', now(),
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

DROP TRIGGER IF EXISTS trg_prepare_repair_job ON public.repair_jobs;
CREATE TRIGGER trg_prepare_repair_job
  BEFORE INSERT ON public.repair_jobs
  FOR EACH ROW
  EXECUTE FUNCTION public.prepare_repair_job();

-- Recalculate repair job estimated_total whenever parts/services/charges change
CREATE OR REPLACE FUNCTION public.compute_repair_job_estimate(p_job_id UUID)
RETURNS VOID
LANGUAGE plpgsql
SECURITY DEFINER
SET search_path = public
AS $$
DECLARE
  v_job public.repair_jobs%ROWTYPE;
  v_settings public.garage_settings%ROWTYPE;
  v_parts_sum NUMERIC(12, 2) := 0;
  v_services_sum NUMERIC(12, 2) := 0;
  v_subtotal NUMERIC(12, 2) := 0;
  v_discount NUMERIC(12, 2) := 0;
  v_factor NUMERIC := 1;
  v_tax NUMERIC(12, 2) := 0;
  v_total NUMERIC(12, 2) := 0;
BEGIN
  SELECT * INTO v_job FROM public.repair_jobs WHERE id = p_job_id;
  IF NOT FOUND THEN
    RETURN;
  END IF;

  SELECT * INTO v_settings FROM public.garage_settings LIMIT 1;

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

  IF COALESCE(v_settings.tax_enabled, true) AND COALESCE(v_settings.tax_mode, 'exclusive') = 'exclusive' THEN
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

CREATE OR REPLACE FUNCTION public.trg_recompute_job_from_children()
RETURNS TRIGGER
LANGUAGE plpgsql
SECURITY DEFINER
SET search_path = public
AS $$
BEGIN
  IF TG_OP = 'DELETE' THEN
    PERFORM public.compute_repair_job_estimate(OLD.repair_job_id);
  ELSE
    PERFORM public.compute_repair_job_estimate(NEW.repair_job_id);
  END IF;
  RETURN NULL;
END;
$$;

DROP TRIGGER IF EXISTS trg_job_parts_recompute ON public.repair_job_parts;
CREATE TRIGGER trg_job_parts_recompute
  AFTER INSERT OR UPDATE OR DELETE ON public.repair_job_parts
  FOR EACH ROW EXECUTE FUNCTION public.trg_recompute_job_from_children();

DROP TRIGGER IF EXISTS trg_job_services_recompute ON public.repair_job_services;
CREATE TRIGGER trg_job_services_recompute
  AFTER INSERT OR UPDATE OR DELETE ON public.repair_job_services
  FOR EACH ROW EXECUTE FUNCTION public.trg_recompute_job_from_children();

-- 7. Update repair job status with timeline & audit log
CREATE OR REPLACE FUNCTION public.update_repair_job_status(
  p_job_id UUID,
  p_new_status TEXT,
  p_note TEXT DEFAULT ''
)
RETURNS public.repair_jobs
LANGUAGE plpgsql
SECURITY DEFINER
SET search_path = public
AS $$
DECLARE
  v_job public.repair_jobs%ROWTYPE;
  v_user_name TEXT := 'Staff';
  v_entry JSONB;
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
    'changed_at', now(),
    'changed_by', auth.uid(),
    'changed_by_name', v_user_name,
    'note', COALESCE(NULLIF(TRIM(p_note), ''), 'Status updated to ' || p_new_status)
  );

  UPDATE public.repair_jobs
  SET
    status = p_new_status,
    completed_at = CASE WHEN p_new_status = 'Completed' AND completed_at IS NULL THEN now() ELSE completed_at END,
    delivered_at = CASE WHEN p_new_status = 'Delivered' AND delivered_at IS NULL THEN now() ELSE delivered_at END,
    status_history = COALESCE(status_history, '[]'::JSONB) || v_entry
  WHERE id = p_job_id
  RETURNING * INTO v_job;

  PERFORM public.write_activity_log(
    'Repair Job Status Updated',
    'repair_job',
    v_job.id,
    v_job.job_card_number,
    jsonb_build_object('status', p_new_status, 'note', p_note)
  );

  RETURN v_job;
END;
$$;

-- 8. Transactional stock adjustment (purchases & manual adjustments)
CREATE OR REPLACE FUNCTION public.adjust_product_stock(
  p_product_id UUID,
  p_transaction_type TEXT,
  p_quantity_change INTEGER,
  p_unit_cost NUMERIC DEFAULT NULL,
  p_supplier_id UUID DEFAULT NULL,
  p_notes TEXT DEFAULT NULL
)
RETURNS public.products
LANGUAGE plpgsql
SECURITY DEFINER
SET search_path = public
AS $$
DECLARE
  v_product public.products%ROWTYPE;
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

  v_new_stock := v_product.available_stock + p_quantity_change;
  IF v_new_stock < 0 THEN
    RAISE EXCEPTION 'Insufficient stock for %. Available: %, requested deduction: %',
      v_product.name, v_product.available_stock, abs(p_quantity_change);
  END IF;

  PERFORM set_config('garage.allow_stock_mutation', 'true', true);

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
    )
  );

  RETURN v_product;
END;
$$;

-- 9. Recompute invoice totals for Draft invoices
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

-- 10. Create Draft Invoice from a Repair Job (idempotent against non-cancelled duplicates)
CREATE OR REPLACE FUNCTION public.create_invoice_from_repair_job(p_repair_job_id UUID)
RETURNS public.invoices
LANGUAGE plpgsql
SECURITY DEFINER
SET search_path = public
AS $$
DECLARE
  v_job public.repair_jobs%ROWTYPE;
  v_existing public.invoices%ROWTYPE;
  v_settings public.garage_settings%ROWTYPE;
  v_inv_id UUID;
  v_tax_mode TEXT;
  v_part RECORD;
  v_srv RECORD;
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

  SELECT * INTO v_settings FROM public.garage_settings LIMIT 1;
  v_tax_mode := CASE
    WHEN COALESCE(v_settings.tax_enabled, true) = false THEN 'none'
    ELSE COALESCE(v_settings.tax_mode, 'exclusive')
  END;

  INSERT INTO public.invoices (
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

-- 11. Transactional Invoice Finalization + Atomic Stock Deduction + Snapshot Freeze
CREATE OR REPLACE FUNCTION public.finalize_invoice(p_invoice_id UUID)
RETURNS public.invoices
LANGUAGE plpgsql
SECURITY DEFINER
SET search_path = public
AS $$
DECLARE
  v_inv public.invoices%ROWTYPE;
  v_settings public.garage_settings%ROWTYPE;
  v_customer public.customers%ROWTYPE;
  v_vehicle public.vehicles%ROWTYPE;
  v_part_req RECORD;
  v_product public.products%ROWTYPE;
  v_final_number TEXT;
  v_new_status TEXT;
BEGIN
  IF NOT public.is_staff() THEN
    RAISE EXCEPTION 'Unauthorized.';
  END IF;

  SELECT * INTO v_inv FROM public.invoices WHERE id = p_invoice_id FOR UPDATE;
  IF NOT FOUND THEN
    RAISE EXCEPTION 'Invoice not found.';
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

  -- Recalculate totals cleanly before locking & freezing
  v_inv := public.recalculate_invoice_totals(p_invoice_id);

  IF NOT EXISTS (SELECT 1 FROM public.invoice_items WHERE invoice_id = p_invoice_id) THEN
    RAISE EXCEPTION 'Cannot finalize an empty invoice. Add at least one spare part, service, or charge.';
  END IF;

  -- Aggregate required quantities per product and lock in deterministic UUID order to prevent deadlocks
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

  -- Assign official sequential invoice number atomically
  SELECT * INTO v_settings FROM public.garage_settings LIMIT 1 FOR UPDATE;
  IF v_inv.invoice_number LIKE 'DRAFT-%' AND FOUND THEN
    v_final_number := v_settings.invoice_prefix || '-' || lpad(v_settings.next_invoice_number::TEXT, 4, '0');
    UPDATE public.garage_settings
    SET next_invoice_number = v_settings.next_invoice_number + 1
    WHERE id = v_settings.id;
  ELSE
    v_final_number := v_inv.invoice_number;
  END IF;

  -- Deduct inventory atomically and record ledger transactions
  PERFORM set_config('garage.allow_stock_mutation', 'true', true);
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

  -- Snapshot garage, customer, and vehicle at finalization so historical bills never drift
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
    stock_deducted = true,
    finalized_at = now(),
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
    jsonb_build_object('grand_total', v_inv.grand_total, 'status', v_inv.status)
  );

  RETURN v_inv;
END;
$$;

-- 12. Transactional Invoice Cancellation + Stock Restoration
CREATE OR REPLACE FUNCTION public.cancel_invoice(p_invoice_id UUID, p_reason TEXT DEFAULT 'Cancelled by staff')
RETURNS public.invoices
LANGUAGE plpgsql
SECURITY DEFINER
SET search_path = public
AS $$
DECLARE
  v_inv public.invoices%ROWTYPE;
  v_part_req RECORD;
  v_product public.products%ROWTYPE;
BEGIN
  IF NOT public.can_manage_billing() THEN
    RAISE EXCEPTION 'Only billing staff, managers, or administrators can cancel invoices.';
  END IF;

  SELECT * INTO v_inv FROM public.invoices WHERE id = p_invoice_id FOR UPDATE;
  IF NOT FOUND THEN
    RAISE EXCEPTION 'Invoice not found.';
  END IF;

  IF v_inv.status = 'Cancelled' THEN
    RAISE EXCEPTION 'Invoice is already cancelled.';
  END IF;

  IF v_inv.stock_deducted THEN
    PERFORM set_config('garage.allow_stock_mutation', 'true', true);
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
    stock_deducted = false,
    cancelled_at = now(),
    cancellation_reason = COALESCE(NULLIF(TRIM(p_reason), ''), 'Cancelled')
  WHERE id = p_invoice_id
  RETURNING * INTO v_inv;

  PERFORM public.write_activity_log(
    'Invoice Cancelled',
    'invoice',
    v_inv.id,
    v_inv.invoice_number,
    jsonb_build_object('reason', v_inv.cancellation_reason)
  );

  RETURN v_inv;
END;
$$;

-- 13. Transactional Payment / Advance / Refund / Reversal Recording
CREATE OR REPLACE FUNCTION public.record_invoice_payment(
  p_invoice_id UUID,
  p_amount NUMERIC,
  p_payment_method TEXT,
  p_payment_type TEXT DEFAULT 'Payment',
  p_reference_number TEXT DEFAULT NULL,
  p_notes TEXT DEFAULT NULL
)
RETURNS public.payments
LANGUAGE plpgsql
SECURITY DEFINER
SET search_path = public
AS $$
DECLARE
  v_inv public.invoices%ROWTYPE;
  v_payment public.payments%ROWTYPE;
  v_new_paid NUMERIC(12, 2);
  v_new_balance NUMERIC(12, 2);
  v_new_status TEXT;
  v_amount NUMERIC(12, 2) := ROUND(p_amount, 2);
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
    invoice_id,
    customer_id,
    amount,
    payment_method,
    payment_type,
    reference_number,
    notes,
    received_by
  ) VALUES (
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
    )
  );

  RETURN v_payment;
END;
$$;
