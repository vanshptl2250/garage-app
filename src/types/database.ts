export type AppRole =
  | 'super_admin'
  | 'admin'
  | 'garage_owner'
  | 'manager'
  | 'mechanic'
  | 'billing_staff';

export type VehicleType = 'Motorcycle' | 'Scooter';
export type FuelType = 'Petrol' | 'Electric' | 'CNG' | 'Hybrid';
export type MechanicStatus = 'Active' | 'Inactive' | 'On Leave';

export type RepairJobStatus =
  | 'Received'
  | 'Inspection Pending'
  | 'Waiting for Approval'
  | 'In Progress'
  | 'Waiting for Spare Parts'
  | 'Completed'
  | 'Delivered'
  | 'Cancelled';

export type InvoiceStatus = 'Draft' | 'Finalized' | 'Partially Paid' | 'Paid' | 'Cancelled';
export type TaxMode = 'exclusive' | 'inclusive' | 'none';
export type DiscountType = 'fixed' | 'percentage';

export type PaymentMethod =
  | 'Cash'
  | 'UPI'
  | 'Google Pay'
  | 'PhonePe'
  | 'Paytm'
  | 'Bank Transfer'
  | 'Card'
  | 'Other';

export type PaymentType = 'Payment' | 'Advance' | 'Refund' | 'Reversal';

export type StockTransactionType =
  | 'purchase'
  | 'sale_deduction'
  | 'sale_reversal'
  | 'adjustment_in'
  | 'adjustment_out'
  | 'opening_stock';

export type GarageStatus = 'active' | 'inactive' | 'suspended';
export type SubscriptionPlan = 'free' | 'basic' | 'pro' | 'enterprise';
export type SubscriptionStatus = 'active' | 'expired' | 'cancelled' | 'trial';
export type GarageMemberRole = 'garage_owner' | 'manager' | 'mechanic' | 'billing_staff';

// ─────────────────────────────────────────────────────────────
// Multi-tenant entities
// ─────────────────────────────────────────────────────────────

export interface Garage {
  id: string;
  name: string;
  owner_name: string;
  email: string | null;
  phone: string | null;
  address: string | null;
  city: string | null;
  state: string | null;
  gstin: string | null;
  logo_url: string | null;
  logo_path: string | null;
  status: GarageStatus;
  created_at: string;
  updated_at: string;
}

export interface GarageMember {
  id: string;
  garage_id: string;
  user_id: string;
  role: GarageMemberRole;
  is_active: boolean;
  invited_by: string | null;
  joined_at: string | null;
  created_at: string;
}

export interface LoginLog {
  id: string;
  user_id: string | null;
  garage_id: string | null;
  logged_in_at: string;
  ip_address: string | null;
  user_agent: string | null;
}

export interface Subscription {
  id: string;
  garage_id: string;
  plan: SubscriptionPlan;
  status: SubscriptionStatus;
  starts_at: string;
  expires_at: string | null;
  created_at: string;
  updated_at: string;
}

// ─────────────────────────────────────────────────────────────
// Auth / Profile entities
// ─────────────────────────────────────────────────────────────

export interface Profile {
  id: string;
  full_name: string;
  email: string;
  phone: string | null;
  avatar_url: string | null;
  platform_role: 'super_admin' | 'admin' | null;
  is_active: boolean;
  last_login_at: string | null;
  created_at: string;
  updated_at: string;
}

export interface UserRoleRow {
  id: string;
  user_id: string;
  role: AppRole;
  assigned_by: string | null;
  created_at: string;
  updated_at: string;
}

export interface StaffAccount extends Profile {
  role: AppRole;
  garage_id?: string | null;
  garage_name?: string | null;
  auth_last_sign_in_at?: string | null;
  auth_created_at?: string;
}

// ─────────────────────────────────────────────────────────────
// Business entities (all garage-scoped)
// ─────────────────────────────────────────────────────────────

export interface Customer {
  id: string;
  garage_id: string;
  customer_code: string;
  full_name: string;
  mobile_number: string;
  whatsapp_number: string | null;
  alternate_phone: string | null;
  email?: string | null;
  address: string | null;
  city: string | null;
  notes: string | null;
  registration_date: string;
  created_by: string | null;
  created_at: string;
  updated_at: string;
}

export interface Vehicle {
  id: string;
  garage_id: string;
  vehicle_code: string;
  customer_id: string;
  vehicle_type: VehicleType;
  brand: string;
  model: string;
  registration_number: string;
  engine_number: string | null;
  chassis_number: string | null;
  fuel_type: FuelType;
  manufacturing_year: number | null;
  current_odometer: number;
  notes: string | null;
  created_by: string | null;
  created_at: string;
  updated_at: string;
  customer?: Pick<Customer, 'id' | 'customer_code' | 'full_name' | 'mobile_number' | 'whatsapp_number'>;
}

export interface Mechanic {
  id: string;
  garage_id: string;
  mechanic_code: string;
  profile_id: string | null;
  full_name: string;
  mobile_number: string;
  specialization: string | null;
  address: string | null;
  joining_date: string;
  status: MechanicStatus;
  created_at: string;
  updated_at: string;
}

export interface ProductCategory {
  id: string;
  name: string;
  description: string | null;
  sort_order: number;
  created_at: string;
  updated_at: string;
}

export interface Supplier {
  id: string;
  garage_id: string;
  supplier_code: string;
  name: string;
  contact_person: string | null;
  mobile_number: string;
  email: string | null;
  gstin: string | null;
  address: string | null;
  city: string | null;
  notes: string | null;
  is_active: boolean;
  created_at: string;
  updated_at: string;
}

export interface Product {
  id: string;
  garage_id: string;
  product_code: string;
  name: string;
  category_id: string | null;
  brand: string;
  manufacturer: string | null;
  part_number: string | null;
  sku: string;
  barcode: string | null;
  qr_code: string | null;
  purchase_price: number;
  selling_price: number;
  gst_percentage: number;
  available_stock: number;
  minimum_stock: number;
  description: string | null;
  supplier_id: string | null;
  image_url: string | null;
  image_path: string | null;
  is_active: boolean;
  created_by: string | null;
  created_at: string;
  updated_at: string;
  category?: Pick<ProductCategory, 'id' | 'name'> | null;
  supplier?: Pick<Supplier, 'id' | 'name' | 'mobile_number'> | null;
}

export interface StockTransaction {
  id: string;
  garage_id: string;
  product_id: string;
  transaction_type: StockTransactionType;
  quantity_change: number;
  previous_stock: number;
  new_stock: number;
  unit_cost: number | null;
  supplier_id: string | null;
  reference_type: string | null;
  reference_id: string | null;
  notes: string | null;
  created_by: string | null;
  created_at: string;
  updated_at: string;
  product?: Pick<Product, 'id' | 'name' | 'sku' | 'part_number'>;
  supplier?: Pick<Supplier, 'id' | 'name'> | null;
}

export interface LabourService {
  id: string;
  garage_id: string;
  service_code: string;
  name: string;
  description: string | null;
  standard_charge: number;
  estimated_duration_minutes: number;
  default_mechanic_id: string | null;
  gst_percentage: number;
  is_active: boolean;
  created_at: string;
  updated_at: string;
  default_mechanic?: Pick<Mechanic, 'id' | 'full_name'> | null;
}

export interface RepairJobTimelineEvent {
  status: RepairJobStatus;
  changed_at: string;
  changed_by: string | null;
  changed_by_name: string;
  note: string;
}

export interface RepairJob {
  id: string;
  garage_id: string;
  job_card_number: string;
  customer_id: string;
  vehicle_id: string;
  assigned_mechanic_id: string | null;
  odometer_reading: number;
  complaint: string;
  inspection_notes: string | null;
  received_date: string;
  expected_delivery_date: string | null;
  completed_at: string | null;
  delivered_at: string | null;
  status: RepairJobStatus;
  additional_charges: number;
  additional_charges_note: string | null;
  discount_type: DiscountType;
  discount_value: number;
  estimated_total: number;
  final_bill_amount: number;
  status_history: RepairJobTimelineEvent[];
  created_by: string | null;
  created_at: string;
  updated_at: string;
  customer?: Customer;
  vehicle?: Vehicle;
  mechanic?: Mechanic | null;
}

export interface RepairJobPart {
  id: string;
  repair_job_id: string;
  product_id: string;
  quantity: number;
  unit_price: number;
  gst_percentage: number;
  line_total: number;
  created_at: string;
  updated_at: string;
  product?: Product;
}

export interface RepairJobService {
  id: string;
  repair_job_id: string;
  labour_service_id: string | null;
  service_name: string;
  mechanic_id: string | null;
  charge: number;
  gst_percentage: number;
  notes: string | null;
  created_at: string;
  updated_at: string;
  mechanic?: Pick<Mechanic, 'id' | 'full_name'> | null;
}

export interface InvoiceSnapshotGarage {
  garage_name?: string;
  logo_url?: string | null;
  address?: string | null;
  state?: string | null;
  contact_number?: string | null;
  whatsapp_number?: string | null;
  email?: string | null;
  gstin?: string | null;
  invoice_footer?: string | null;
  currency?: string;
}

export interface InvoiceSnapshotCustomer {
  customer_code?: string;
  full_name?: string;
  mobile_number?: string;
  whatsapp_number?: string | null;
  address?: string | null;
  city?: string | null;
}

export interface InvoiceSnapshotVehicle {
  vehicle_code?: string;
  vehicle_type?: VehicleType;
  brand?: string;
  model?: string;
  registration_number?: string;
  current_odometer?: number;
}

export interface Invoice {
  id: string;
  garage_id: string;
  invoice_number: string;
  repair_job_id: string | null;
  customer_id: string;
  vehicle_id: string;
  invoice_date: string;
  finalized_at: string | null;
  cancelled_at: string | null;
  cancellation_reason: string | null;
  status: InvoiceStatus;
  tax_mode: TaxMode;
  parts_subtotal: number;
  labour_subtotal: number;
  additional_charges: number;
  additional_charges_note: string | null;
  subtotal: number;
  discount_type: DiscountType;
  discount_value: number;
  discount_amount: number;
  taxable_amount: number;
  cgst_amount: number;
  sgst_amount: number;
  igst_amount: number;
  tax_amount: number;
  grand_total: number;
  amount_paid: number;
  balance_due: number;
  snapshot_garage: InvoiceSnapshotGarage;
  snapshot_customer: InvoiceSnapshotCustomer;
  snapshot_vehicle: InvoiceSnapshotVehicle;
  pdf_storage_path: string | null;
  notes: string | null;
  terms_and_conditions: string | null;
  stock_deducted: boolean;
  created_by: string | null;
  finalized_by: string | null;
  created_at: string;
  updated_at: string;
  customer?: Customer;
  vehicle?: Vehicle;
  repair_job?: Pick<RepairJob, 'id' | 'job_card_number' | 'odometer_reading' | 'complaint'> | null;
}

export interface InvoiceItem {
  id: string;
  invoice_id: string;
  item_type: 'part' | 'labour' | 'additional';
  product_id: string | null;
  labour_service_id: string | null;
  mechanic_id: string | null;
  item_name: string;
  part_number: string | null;
  sku: string | null;
  quantity: number;
  unit_price: number;
  gst_percentage: number;
  taxable_amount: number;
  tax_amount: number;
  line_total: number;
  created_at: string;
  updated_at: string;
}

export interface Payment {
  id: string;
  garage_id: string;
  receipt_number: string;
  invoice_id: string;
  customer_id: string;
  payment_date: string;
  amount: number;
  payment_method: PaymentMethod;
  payment_type: PaymentType;
  reference_number: string | null;
  notes: string | null;
  is_reversed: boolean;
  reversed_payment_id: string | null;
  received_by: string | null;
  created_at: string;
  updated_at: string;
  invoice?: Pick<Invoice, 'id' | 'invoice_number' | 'grand_total' | 'balance_due' | 'status'>;
  customer?: Pick<Customer, 'id' | 'full_name' | 'mobile_number'>;
}

export interface GarageSettings {
  id: string;
  garage_id: string | null;
  garage_name: string;
  logo_url: string | null;
  logo_path: string | null;
  owner_name: string | null;
  contact_number: string | null;
  whatsapp_number: string | null;
  email: string | null;
  address: string | null;
  state: string | null;
  gstin: string | null;
  invoice_prefix: string;
  next_invoice_number: number;
  job_card_prefix: string;
  next_job_card_number: number;
  tax_enabled: boolean;
  tax_mode: TaxMode;
  default_parts_gst: number;
  default_labour_gst: number;
  currency: string;
  date_format: string;
  invoice_footer: string | null;
  terms_and_conditions: string | null;
  opening_hours: string | null;
  created_at: string;
  updated_at: string;
}

export interface ActivityLog {
  id: string;
  user_id: string | null;
  garage_id: string | null;
  user_name: string;
  user_role: string | null;
  action: string;
  entity_type: string;
  entity_id: string | null;
  entity_label: string | null;
  details: Record<string, unknown>;
  created_at: string;
  updated_at: string;
}
