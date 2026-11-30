# Two-Wheeler Garage Pro

Production-ready motorcycle and scooter workshop management, spare-parts inventory, QR/barcode scanning, GST billing, payments, and analytics web application powered by **React, TypeScript, Tailwind CSS, and Supabase**.

## Architecture & Features

- **Supabase PostgreSQL (18 Normalized Tables)**: `profiles`, `user_roles`, `customers`, `vehicles`, `mechanics`, `product_categories`, `products`, `suppliers`, `stock_transactions`, `labour_services`, `repair_jobs`, `repair_job_parts`, `repair_job_services`, `invoices`, `invoice_items`, `payments`, `garage_settings`, and `activity_logs`.
- **Database-Enforced Security (RLS + Edge Functions)**:
  - Role-based access control across `super_admin`, `admin`, `manager`, `mechanic`, and `billing_staff`.
  - No `service_role` key in frontend code. Staff creation, role updates, activation/deactivation, and password resets run inside `supabase/functions/admin-users`.
  - Atomic PostgreSQL RPCs (`finalize_invoice`, `cancel_invoice`, `record_invoice_payment`, `adjust_product_stock`) lock rows `FOR UPDATE` to prevent duplicate inventory deductions and freeze historical invoice snapshots.
  - Storage buckets: public `product-images` & `garage-assets`, plus **private** `invoice-pdfs` for secure signed-URL sharing.
- **QR Code & Barcode Scanner**:
  - Live device camera scanner (`@zxing/browser`), USB HID keyboard-wedge barcode capture, and manual code lookup.
  - Inline **Add New Product** flow when a scanned code is not found, complete with Code-128 barcode & QR sticker generation.
- **Billing, PDF & WhatsApp Sharing**:
  - Automatic GST (`exclusive`, `inclusive`, `none`), fixed/percentage discounts, A4 & 80mm thermal print/PDF (`jspdf` + `jspdf-autotable`), and WhatsApp click-to-chat summary + optional 7-day private PDF link.
- **Admin Analytics & Reports**:
  - 12 real-time KPIs, 6 interactive Recharts charts (with accessible data tables), 15 filterable reports, and CSV / Excel (`.xlsx`) / PDF / Print exports.

---

## Setup Guide

### 1. Install Dependencies
```bash
npm install
```

### 2. Configure Environment Variables
Copy `.env.example` to `.env` and fill in your Supabase project details:
```bash
cp .env.example .env
```
Set:
- `VITE_SUPABASE_URL`
- `VITE_SUPABASE_ANON_KEY`

> Never place your Supabase `service_role` key in `.env` or any frontend file.

### 3. Run Database Migrations
Execute the SQL files in order in the Supabase Dashboard **SQL Editor** (or via `supabase db push`):
1. `supabase/migrations/001_schema.sql`
2. `supabase/migrations/002_rls_and_storage.sql`
3. `supabase/migrations/003_functions_and_triggers.sql`
4. `supabase/migrations/004_seed_defaults.sql`
5. `supabase/migrations/005_grants.sql`

### 4. Deploy Supabase Edge Functions & Secrets
```bash
supabase secrets set BOOTSTRAP_SECRET="choose-a-strong-random-secret-min-12-chars"
supabase functions deploy bootstrap-super-admin
supabase functions deploy admin-users
```

### 5. Create the Initial Super Admin (Secure Bootstrap)
**Option A (Recommended — Edge Function):**
Open the application, click **Initial Super Admin Setup** on the Login page, and enter your admin details together with your server-side `BOOTSTRAP_SECRET`. Once a `super_admin` exists, this bootstrap endpoint locks itself permanently.

**Option B (SQL Editor Fallback):**
1. Create your first user in **Supabase Dashboard -> Authentication -> Users**.
2. Edit `supabase/scripts/create-super-admin.sql` with that user's email and run it in the Supabase SQL Editor.

### 6. Run Development Server, Tests & Build
```bash
npm run dev
npm test
npm run build
```
