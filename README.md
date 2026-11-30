# Two-Wheeler Garage Pro (Multi-Tenant Garage Management SaaS)

Multi-tenant motorcycle and scooter workshop management, spare-parts inventory, QR/barcode scanning, GST billing, payments, staff management, and platform administration built with **React, TypeScript, Tailwind CSS, Vite, and Supabase**.

## Architecture

1. **Garage Application (`/login`, `/register`, `/app/*`)**:
   - Garage owners register their garage at `/register` and manage customers, two-wheelers, repair jobs, spare parts inventory, QR/barcode scanning, labour services, mechanics, staff, invoices, payments, reports, and garage settings under `/app/*`.
   - Supported garage roles: `garage_owner`, `manager`, `mechanic`, `billing_staff`.
   - Customer records exist strictly inside each garage account (no customer-facing login or dashboard).
2. **Platform Admin Panel (`/admin/login`, `/admin/*`)**:
   - Private SaaS owner portal accessible strictly to manually provisioned platform administrators (`super_admin`, `admin`).
   - Provides system-wide analytics, garage activation/suspension, platform user directory, subscriptions, and activity logs.

---

## Deployment & Setup Guide

### 1. Install Dependencies
```bash
npm install
```

### 2. Configure Environment Variables
Copy `.env.example` to `.env` (or configure Environment Variables in Vercel / Netlify / Cloudflare Pages):
- `VITE_SUPABASE_URL`
- `VITE_SUPABASE_ANON_KEY` (public anon or `sb_publishable_...` key)

> Never expose your Supabase `service_role` key or PostgreSQL password in `.env` or frontend builds.

### 3. Run Database Migrations
Execute all SQL files in order (`001` through `008`) in Supabase SQL Editor or via migration runner:
1. `supabase/migrations/001_schema.sql`
2. `supabase/migrations/002_rls_and_storage.sql`
3. `supabase/migrations/003_functions_and_triggers.sql`
4. `supabase/migrations/004_seed_defaults.sql`
5. `supabase/migrations/005_grants.sql`
6. `supabase/migrations/006_public_user_separation.sql`
7. `supabase/migrations/007_saas_multitenant.sql`
8. `supabase/migrations/008_saas_multitenant_hardening.sql`

### 4. Deploy Edge Functions
```bash
supabase functions deploy admin-users
```

### 5. Assign Initial Platform Super Admin (Owner Procedure)
Platform administrators are never auto-created or registered from the frontend:
1. Create the account in **Supabase Dashboard → Authentication → Users → Add User**.
2. In **Supabase Dashboard → SQL Editor**:
   ```sql
   INSERT INTO public.user_roles (user_id, role, assigned_by)
   SELECT id, 'super_admin', id FROM auth.users WHERE email = 'owner@yourgarage.com'
   ON CONFLICT (user_id) DO UPDATE SET role = 'super_admin';
   ```
3. Sign in at `/admin/login`.

### 6. Build & Test
```bash
npm run typecheck
npm test
npm run build
```

SPA routing rewrites are pre-configured for **Vercel** (`vercel.json`) and **Netlify / Cloudflare Pages** (`public/_redirects`).
