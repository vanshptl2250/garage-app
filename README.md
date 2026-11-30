# Two-Wheeler Garage Pro

Production-ready motorcycle and scooter workshop management, spare-parts inventory, QR/barcode scanning, GST billing, payments, customer portal, and analytics web application powered by **React, TypeScript, Tailwind CSS, and Supabase**.

## Separated Interfaces & Security Architecture

1. **Public User Website (`/`, `/about`, `/services`, `/contact`, `/register`, `/login`, `/forgot-password`)**:
   - Customer-facing website with zero admin navigation links or management controls.
   - Public registration creates accounts in Supabase Auth and assigns the default `user` role via a secure PostgreSQL trigger (`handle_new_auth_user`) that ignores client-supplied roles.
2. **Customer / User Dashboard (`/user/dashboard`, `/user/profile`, `/user/vehicles`, `/user/repairs`, `/user/invoices`, `/user/payments`, `/user/contact`)**:
   - Separate light customer portal layout showing only the authenticated user's own vehicles, repair records, invoices, and payment receipts enforced by Supabase Row Level Security.
3. **Private Admin Portal (`/admin/login`, `/admin/dashboard`, `/admin/*`)**:
   - Separate dark-sidebar administrative portal accessible only to authorized staff and admin accounts (`super_admin`, `admin`, `manager`, `mechanic`, `billing_staff`).
   - Supports all 6 roles: `super_admin`, `admin`, `manager`, `mechanic`, `billing_staff`, `user`.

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
- `VITE_SUPABASE_ANON_KEY` (anon or `sb_publishable_...` key)

> Never place your Supabase `service_role` key in `.env` or any frontend file.

### 3. Run Database Migrations
Execute the SQL files in order in the Supabase Dashboard **SQL Editor**:
1. `supabase/migrations/001_schema.sql`
2. `supabase/migrations/002_rls_and_storage.sql`
3. `supabase/migrations/003_functions_and_triggers.sql`
4. `supabase/migrations/004_seed_defaults.sql`
5. `supabase/migrations/005_grants.sql`
6. `supabase/migrations/006_public_user_separation.sql`

### 4. Deploy Edge Functions (for Admin User Management)
```bash
supabase functions deploy admin-users
```

### 5. Assign the Initial Administrator Manually (Owner Procedure)
There are no bootstrap scripts, automatic admin promotions, or default credentials. The project owner must manually assign the first `super_admin` in the Supabase Dashboard:
1. Create the administrator account in **Supabase Dashboard → Authentication → Users → Add User**.
2. In **Supabase Dashboard → SQL Editor**, promote that specific user UID/email:
   ```sql
   INSERT INTO public.user_roles (user_id, role, assigned_by)
   SELECT id, 'super_admin', id FROM auth.users WHERE email = 'owner@yourgarage.com'
   ON CONFLICT (user_id) DO UPDATE SET role = 'super_admin';
   ```
3. Sign in at `/admin/login`. Additional staff and admin users can then be managed from `/admin/users`.

### 6. Run Development Server, Tests & Build
```bash
npm run dev
npm test
npm run build
```
