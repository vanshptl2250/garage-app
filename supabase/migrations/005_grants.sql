-- ============================================================================
-- Two-Wheeler Garage Pro: 005_grants.sql
-- Explicit least-privilege schema, table, sequence, and RPC grants
-- (Required when migrations are applied via direct PostgreSQL connection)
-- ============================================================================

-- Schema usage
GRANT USAGE ON SCHEMA public TO authenticated, service_role;

-- Service role gets full backend privileges (Edge Functions only)
GRANT ALL PRIVILEGES ON ALL TABLES IN SCHEMA public TO service_role;
GRANT ALL PRIVILEGES ON ALL SEQUENCES IN SCHEMA public TO service_role;
GRANT ALL PRIVILEGES ON ALL FUNCTIONS IN SCHEMA public TO service_role;

-- Ensure anonymous (unauthenticated) role has zero access to garage tables
REVOKE ALL ON ALL TABLES IN SCHEMA public FROM anon;
REVOKE ALL ON ALL SEQUENCES IN SCHEMA public FROM anon;

-- Authenticated role: least-privilege table grants (enforced alongside RLS)
REVOKE ALL ON ALL TABLES IN SCHEMA public FROM authenticated;

GRANT SELECT, UPDATE ON public.profiles TO authenticated;
GRANT SELECT ON public.user_roles TO authenticated;

GRANT SELECT, INSERT, UPDATE, DELETE ON public.customers TO authenticated;
GRANT SELECT, INSERT, UPDATE, DELETE ON public.vehicles TO authenticated;
GRANT SELECT, INSERT, UPDATE, DELETE ON public.mechanics TO authenticated;
GRANT SELECT, INSERT, UPDATE, DELETE ON public.product_categories TO authenticated;
GRANT SELECT, INSERT, UPDATE, DELETE ON public.suppliers TO authenticated;
GRANT SELECT, INSERT, UPDATE, DELETE ON public.products TO authenticated;
GRANT SELECT, INSERT, UPDATE, DELETE ON public.labour_services TO authenticated;
GRANT SELECT, INSERT, UPDATE, DELETE ON public.repair_jobs TO authenticated;
GRANT SELECT, INSERT, UPDATE, DELETE ON public.repair_job_parts TO authenticated;
GRANT SELECT, INSERT, UPDATE, DELETE ON public.repair_job_services TO authenticated;
GRANT SELECT, INSERT, UPDATE, DELETE ON public.invoices TO authenticated;
GRANT SELECT, INSERT, UPDATE, DELETE ON public.invoice_items TO authenticated;

GRANT SELECT ON public.stock_transactions TO authenticated;
GRANT SELECT ON public.payments TO authenticated;
GRANT SELECT, UPDATE ON public.garage_settings TO authenticated;
GRANT SELECT, INSERT ON public.activity_logs TO authenticated;

-- Sequences for auto-generated codes (CUS-, VEH-, MEC-, SUP-, PRD-, SRV-, RCP-)
GRANT USAGE, SELECT ON ALL SEQUENCES IN SCHEMA public TO authenticated;

-- RPC and RLS helper functions
GRANT EXECUTE ON FUNCTION public.current_user_is_active() TO authenticated;
GRANT EXECUTE ON FUNCTION public.current_user_role() TO authenticated;
GRANT EXECUTE ON FUNCTION public.is_admin() TO authenticated;
GRANT EXECUTE ON FUNCTION public.is_super_admin() TO authenticated;
GRANT EXECUTE ON FUNCTION public.is_staff() TO authenticated;
GRANT EXECUTE ON FUNCTION public.can_manage_billing() TO authenticated;
GRANT EXECUTE ON FUNCTION public.can_manage_inventory() TO authenticated;
GRANT EXECUTE ON FUNCTION public.can_access_repair_job(UUID) TO authenticated;

GRANT EXECUTE ON FUNCTION public.write_activity_log(TEXT, TEXT, UUID, TEXT, JSONB) TO authenticated;
GRANT EXECUTE ON FUNCTION public.record_user_login() TO authenticated;
GRANT EXECUTE ON FUNCTION public.update_repair_job_status(UUID, TEXT, TEXT) TO authenticated;
GRANT EXECUTE ON FUNCTION public.adjust_product_stock(UUID, TEXT, INTEGER, NUMERIC, UUID, TEXT) TO authenticated;
GRANT EXECUTE ON FUNCTION public.recalculate_invoice_totals(UUID) TO authenticated;
GRANT EXECUTE ON FUNCTION public.create_invoice_from_repair_job(UUID) TO authenticated;
GRANT EXECUTE ON FUNCTION public.finalize_invoice(UUID) TO authenticated;
GRANT EXECUTE ON FUNCTION public.cancel_invoice(UUID, TEXT) TO authenticated;
GRANT EXECUTE ON FUNCTION public.record_invoice_payment(UUID, NUMERIC, TEXT, TEXT, TEXT, TEXT) TO authenticated;
