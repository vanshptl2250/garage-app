import { useEffect, useMemo, useState } from 'react';
import { Barcode, CheckCircle2, FileText, Plus, Trash2, Wrench } from 'lucide-react';
import { supabase } from '@/lib/supabase';
import { useToast } from '@/context/ToastContext';
import { calculateInvoiceTotals } from '@/lib/billing';
import { extractErrorMessage, formatCurrency } from '@/lib/formatters';
import { normalizeRtoPlate, validateRtoPlate } from '@/lib/rto';
import { logActivity } from '@/lib/audit';
import { Modal } from '@/components/ui/Modal';
import { FormField, inputBaseClass } from '@/components/ui/FormField';
import { RtoNumberPlateInput, RtoPlateBadge } from '@/components/ui/RtoNumberPlateInput';
import type {
  Customer,
  DiscountType,
  FuelType,
  GarageSettings,
  LabourService,
  Product,
  TaxMode,
  Vehicle,
  VehicleType,
} from '@/types/database';

export interface QuickBillLine {
  key: string;
  itemType: 'part' | 'labour' | 'additional';
  productId: string | null;
  labourServiceId: string | null;
  mechanicId: string | null;
  itemName: string;
  partNumber: string | null;
  sku: string | null;
  quantity: number;
  unitPrice: number;
  gstPercentage: number;
  availableStock?: number;
}

interface RtoQuickBillModalProps {
  open: boolean;
  onClose: () => void;
  initialPlate?: string;
  vehicles: Vehicle[];
  customers: Customer[];
  products: Product[];
  labourServices: LabourService[];
  settings: GarageSettings | null;
  garageId: string | null;
  userId: string | null;
  onOpenScanner: () => void;
  scannedPartToAdd: { product: Product; quantity: number; unitPrice: number; nonce: number } | null;
  onBillCreated: (invoiceId: string) => void;
}

export function RtoQuickBillModal({
  open,
  onClose,
  initialPlate = '',
  vehicles,
  customers,
  products,
  labourServices,
  settings,
  garageId,
  userId,
  onOpenScanner,
  scannedPartToAdd,
  onBillCreated,
}: RtoQuickBillModalProps) {
  const toast = useToast();
  const currency = settings?.currency || 'INR';

  const [plate, setPlate] = useState('');
  const [submitted, setSubmitted] = useState(false);
  const [saving, setSaving] = useState(false);

  // Walk-in new vehicle & customer fields (used when plate isn't already registered)
  const [walkinCustName, setWalkinCustName] = useState('');
  const [walkinCustMobile, setWalkinCustMobile] = useState('');
  const [walkinVehType, setWalkinVehType] = useState<VehicleType>('Motorcycle');
  const [walkinFuel, setWalkinFuel] = useState<FuelType>('Petrol');
  const [walkinBrand, setWalkinBrand] = useState('');
  const [walkinModel, setWalkinModel] = useState('');

  // Bill line items
  const [lines, setLines] = useState<QuickBillLine[]>([]);
  const [pickPartId, setPickPartId] = useState('');
  const [pickPartQty, setPickPartQty] = useState(1);
  const [pickPartPrice, setPickPartPrice] = useState('');

  const [pickServiceId, setPickServiceId] = useState('');
  const [pickServiceCharge, setPickServiceCharge] = useState('');
  const [customLabel, setCustomLabel] = useState('');
  const [customAmount, setCustomAmount] = useState('');

  const [discountType, setDiscountType] = useState<DiscountType>('fixed');
  const [discountValue, setDiscountValue] = useState('0');
  const [taxMode, setTaxMode] = useState<TaxMode>(
    settings?.tax_enabled === false ? 'none' : settings?.tax_mode ?? 'exclusive',
  );

  // Reset form when opening
  useEffect(() => {
    if (!open) return;
    setPlate(normalizeRtoPlate(initialPlate));
    setSubmitted(false);
    setWalkinCustName('');
    setWalkinCustMobile('');
    setWalkinVehType('Motorcycle');
    setWalkinFuel('Petrol');
    setWalkinBrand('');
    setWalkinModel('');
    setLines([]);
    setPickPartId('');
    setPickPartQty(1);
    setPickPartPrice('');
    setPickServiceId('');
    setPickServiceCharge('');
    setCustomLabel('');
    setCustomAmount('');
    setDiscountType('fixed');
    setDiscountValue('0');
    setTaxMode(settings?.tax_enabled === false ? 'none' : settings?.tax_mode ?? 'exclusive');
  }, [open, initialPlate, settings]);

  // Receive scanned box part + manual price from ProductScannerModal
  useEffect(() => {
    if (!open || !scannedPartToAdd) return;
    const { product, quantity, unitPrice } = scannedPartToAdd;
    setLines((prev) => [
      ...prev,
      {
        key: `part-${product.id}-${Date.now()}-${Math.random().toString(36).slice(2, 6)}`,
        itemType: 'part',
        productId: product.id,
        labourServiceId: null,
        mechanicId: null,
        itemName: product.name,
        partNumber: product.part_number,
        sku: product.sku,
        quantity: Math.max(1, quantity),
        unitPrice: Math.max(0, unitPrice),
        gstPercentage: Number(product.gst_percentage),
        availableStock: product.available_stock,
      },
    ]);
    toast.success('Added scanned part to bill', `${product.name} × ${quantity} @ ${formatCurrency(unitPrice, currency)}`);
  }, [open, scannedPartToAdd, currency, toast]);

  const normalizedPlate = normalizeRtoPlate(plate);
  const plateCheck = validateRtoPlate(normalizedPlate);

  const matchedVehicle = useMemo(
    () => vehicles.find((v) => normalizeRtoPlate(v.registration_number) === normalizedPlate) ?? null,
    [vehicles, normalizedPlate],
  );

  const matchedCustomerByVehicle = useMemo(() => {
    if (!matchedVehicle) return null;
    return matchedVehicle.customer ?? customers.find((c) => c.id === matchedVehicle.customer_id) ?? null;
  }, [matchedVehicle, customers]);

  const matchedExistingCustomerByMobile = useMemo(() => {
    const clean = walkinCustMobile.trim();
    if (clean.length < 7) return null;
    return customers.find((c) => c.mobile_number.trim() === clean) ?? null;
  }, [walkinCustMobile, customers]);

  const handleAddPickedPart = () => {
    const prod = products.find((p) => p.id === pickPartId);
    if (!prod) return;
    if (pickPartPrice.trim() === '' || Number(pickPartPrice) < 0) {
      toast.error('Price required', 'Enter selling price (₹) manually before adding.');
      return;
    }
    const price = Math.max(0, Number(pickPartPrice) || 0);
    setLines((prev) => [
      ...prev,
      {
        key: `part-${prod.id}-${Date.now()}`,
        itemType: 'part',
        productId: prod.id,
        labourServiceId: null,
        mechanicId: null,
        itemName: prod.name,
        partNumber: prod.part_number,
        sku: prod.sku,
        quantity: Math.max(1, pickPartQty),
        unitPrice: price,
        gstPercentage: Number(prod.gst_percentage),
        availableStock: prod.available_stock,
      },
    ]);
    setPickPartId('');
    setPickPartQty(1);
    setPickPartPrice('');
  };

  const handleAddService = () => {
    const srv = labourServices.find((s) => s.id === pickServiceId);
    if (!srv) return;
    const charge = pickServiceCharge.trim() !== '' ? Math.max(0, Number(pickServiceCharge) || 0) : Number(srv.standard_charge);
    setLines((prev) => [
      ...prev,
      {
        key: `srv-${srv.id}-${Date.now()}`,
        itemType: 'labour',
        productId: null,
        labourServiceId: srv.id,
        mechanicId: srv.default_mechanic_id,
        itemName: srv.name,
        partNumber: null,
        sku: null,
        quantity: 1,
        unitPrice: charge,
        gstPercentage: Number(srv.gst_percentage),
      },
    ]);
    setPickServiceId('');
    setPickServiceCharge('');
  };

  const handleAddCustomCharge = () => {
    if (!customLabel.trim()) return;
    const amt = Math.max(0, Number(customAmount) || 0);
    setLines((prev) => [
      ...prev,
      {
        key: `custom-${Date.now()}`,
        itemType: 'labour',
        productId: null,
        labourServiceId: null,
        mechanicId: null,
        itemName: customLabel.trim(),
        partNumber: null,
        sku: null,
        quantity: 1,
        unitPrice: amt,
        gstPercentage: Number(settings?.default_labour_gst ?? 18),
      },
    ]);
    setCustomLabel('');
    setCustomAmount('');
  };

  const totals = useMemo(
    () =>
      calculateInvoiceTotals(
        lines.map((l) => ({
          itemType: l.itemType,
          quantity: l.quantity,
          unitPrice: l.unitPrice,
          gstPercentage: l.gstPercentage,
        })),
        discountType,
        Number(discountValue) || 0,
        taxMode,
      ),
    [lines, discountType, discountValue, taxMode],
  );

  const handleGenerateBill = async (finalize: boolean) => {
    setSubmitted(true);
    if (!garageId) {
      toast.error('No active garage selected');
      return;
    }
    if (!plateCheck.valid) {
      toast.error('Invalid Number Plate', plateCheck.error || 'Check registration number plate format.');
      return;
    }
    if (!matchedVehicle) {
      if (walkinCustName.trim().length < 2 || walkinCustMobile.trim().length < 7) {
        toast.error('Owner details required', 'Enter customer name and mobile number for this vehicle.');
        return;
      }
      if (!walkinBrand.trim() || !walkinModel.trim()) {
        toast.error('Vehicle brand & model required', 'Enter two-wheeler brand and model.');
        return;
      }
    }
    if (lines.length === 0) {
      toast.error('Add at least one item', 'Scan a box barcode or add a labour service to generate a bill.');
      return;
    }

    setSaving(true);
    try {
      let targetCustomerId = matchedVehicle?.customer_id ?? matchedExistingCustomerByMobile?.id ?? '';
      let targetVehicleId = matchedVehicle?.id ?? '';

      // 1. Create walk-in customer if needed
      if (!targetCustomerId) {
        const { data: custData, error: custErr } = await supabase
          .from('customers')
          .insert({
            garage_id: garageId,
            full_name: walkinCustName.trim(),
            mobile_number: walkinCustMobile.trim(),
            whatsapp_number: walkinCustMobile.trim(),
            created_by: userId,
          })
          .select('id')
          .single();
        if (custErr || !custData) throw custErr || new Error('Failed to create customer record.');
        targetCustomerId = custData.id;
      }

      // 2. Create vehicle if needed
      if (!targetVehicleId) {
        const { data: vehData, error: vehErr } = await supabase
          .from('vehicles')
          .insert({
            garage_id: garageId,
            customer_id: targetCustomerId,
            vehicle_type: walkinVehType,
            brand: walkinBrand.trim(),
            model: walkinModel.trim(),
            registration_number: plateCheck.normalized,
            fuel_type: walkinFuel,
            current_odometer: 0,
            created_by: userId,
          })
          .select('id')
          .single();
        if (vehErr || !vehData) throw vehErr || new Error('Failed to register vehicle.');
        targetVehicleId = vehData.id;
      }

      // 3. Create Draft Invoice
      const draftNo = `DRAFT-${Math.random().toString(36).substring(2, 10).toUpperCase()}`;
      const { data: invData, error: invErr } = await supabase
        .from('invoices')
        .insert({
          garage_id: garageId,
          invoice_number: draftNo,
          customer_id: targetCustomerId,
          vehicle_id: targetVehicleId,
          status: 'Draft',
          tax_mode: taxMode,
          discount_type: discountType,
          discount_value: Math.max(0, Number(discountValue) || 0),
          terms_and_conditions: settings?.terms_and_conditions ?? null,
          created_by: userId,
        })
        .select('id')
        .single();
      if (invErr || !invData) throw invErr || new Error('Failed to create invoice.');

      // 4. Insert Invoice Items
      const { error: itemsErr } = await supabase.from('invoice_items').insert(
        lines.map((l) => ({
          invoice_id: invData.id,
          item_type: l.itemType,
          product_id: l.productId,
          labour_service_id: l.labourServiceId,
          mechanic_id: l.mechanicId,
          item_name: l.itemName,
          part_number: l.partNumber,
          sku: l.sku,
          quantity: l.quantity,
          unit_price: l.unitPrice,
          gst_percentage: l.gstPercentage,
          line_total: l.quantity * l.unitPrice,
        })),
      );
      if (itemsErr) throw itemsErr;

      // 5. Recalculate server totals
      const { error: recalcErr } = await supabase.rpc('recalculate_invoice_totals', {
        p_invoice_id: invData.id,
      });
      if (recalcErr) throw recalcErr;

      // 6. Finalize immediately if chosen
      if (finalize) {
        const { error: finErr } = await supabase.rpc('finalize_invoice', {
          p_invoice_id: invData.id,
        });
        if (finErr) {
          toast.warning(
            'Saved as Draft (could not finalize)',
            `${extractErrorMessage(finErr)} — Opening draft bill so you can review stock or adjust.`,
          );
          onClose();
          onBillCreated(invData.id);
          return;
        }
      }

      await logActivity({
        action: finalize ? 'Bill Generated' : 'Draft Bill Created',
        entityType: 'invoice',
        entityId: invData.id,
        entityLabel: plateCheck.formatted,
        details: { grand_total: totals.grandTotal, items_count: lines.length },
      });

      toast.success(finalize ? 'Bill generated & finalized' : 'Draft bill saved', `Vehicle: ${plateCheck.formatted}`);
      onClose();
      onBillCreated(invData.id);
    } catch (err) {
      toast.error('Failed to generate bill', extractErrorMessage(err));
    } finally {
      setSaving(false);
    }
  };

  return (
    <Modal
      open={open}
      onClose={onClose}
      title="Generate Bill"
      subtitle="Enter the vehicle registration number plate, scan product box barcodes with manual prices, and generate bill."
      maxWidthClass="max-w-4xl"
    >
      <div className="space-y-6">
        {/* 1. Vehicle Registration Number Plate Input */}
        <section className="rounded-xl border border-slate-200 bg-slate-50 p-4 space-y-4">
          {vehicles.length > 0 && (
            <div className="flex flex-wrap items-center justify-between gap-2 pb-1 border-b border-slate-200/80">
              <label htmlFor="rto-existing-veh-pick" className="text-xs font-medium text-slate-600">
                Optional: Pre-fill from a saved vehicle
              </label>
              <select
                id="rto-existing-veh-pick"
                value={matchedVehicle?.id ?? ''}
                onChange={(e) => {
                  const chosen = vehicles.find((v) => v.id === e.target.value);
                  if (chosen) setPlate(normalizeRtoPlate(chosen.registration_number));
                }}
                className="rounded-lg border border-slate-300 bg-white px-2.5 py-1.5 text-xs text-slate-800 max-w-xs"
              >
                <option value="">Enter plate below or select vehicle...</option>
                {vehicles.map((v) => (
                  <option key={v.id} value={v.id}>
                    {v.registration_number} — {v.brand} {v.model} ({v.customer?.full_name || 'Rider'})
                  </option>
                ))}
              </select>
            </div>
          )}

          <RtoNumberPlateInput
            id="rto-quick-bill-plate"
            value={plate}
            onChange={setPlate}
            fuelType={matchedVehicle?.fuel_type || walkinFuel}
            submitted={submitted}
          />

          {matchedVehicle ? (
            <div className="flex flex-wrap items-center justify-between gap-3 rounded-lg border border-emerald-200 bg-emerald-50 px-3.5 py-2.5 text-xs">
              <div className="flex items-center gap-2.5">
                <CheckCircle2 className="h-4 w-4 text-emerald-600 shrink-0" aria-hidden="true" />
                <div>
                  <p className="font-bold text-emerald-950">
                    Registered Two-Wheeler Found: {matchedVehicle.brand} {matchedVehicle.model} ({matchedVehicle.vehicle_type} • {matchedVehicle.fuel_type})
                  </p>
                  <p className="text-emerald-800">
                    Owner: {matchedCustomerByVehicle?.full_name || 'Customer'} ({matchedCustomerByVehicle?.mobile_number || '—'})
                  </p>
                </div>
              </div>
              <RtoPlateBadge registrationNumber={matchedVehicle.registration_number} fuelType={matchedVehicle.fuel_type} />
            </div>
          ) : (
            normalizedPlate.length >= 4 && (
              <div className="rounded-lg border border-blue-200 bg-white p-3.5 space-y-3">
                <p className="text-xs font-semibold text-blue-900">
                  New Walk-In Vehicle ({plateCheck.formatted}) — Quick Rider &amp; Bike Details
                </p>
                <div className="grid grid-cols-1 gap-3 sm:grid-cols-3">
                  <FormField label="Customer Name" required>
                    {(props) => (
                      <input
                        {...props}
                        required
                        value={walkinCustName}
                        onChange={(e) => setWalkinCustName(e.target.value)}
                        placeholder="Rider full name"
                        className={inputBaseClass}
                      />
                    )}
                  </FormField>
                  <FormField label="Mobile Number" required>
                    {(props) => (
                      <input
                        {...props}
                        required
                        type="tel"
                        value={walkinCustMobile}
                        onChange={(e) => setWalkinCustMobile(e.target.value)}
                        placeholder="9876543210"
                        className={inputBaseClass}
                      />
                    )}
                  </FormField>
                  <FormField label="Fuel / Plate Type">
                    {(props) => (
                      <select
                        {...props}
                        value={walkinFuel}
                        onChange={(e) => setWalkinFuel(e.target.value as FuelType)}
                        className={inputBaseClass}
                      >
                        <option value="Petrol">Petrol (White Plate)</option>
                        <option value="Electric">Electric EV (Green Plate)</option>
                        <option value="CNG">CNG</option>
                        <option value="Hybrid">Hybrid</option>
                      </select>
                    )}
                  </FormField>
                  <FormField label="Vehicle Type">
                    {(props) => (
                      <select
                        {...props}
                        value={walkinVehType}
                        onChange={(e) => setWalkinVehType(e.target.value as VehicleType)}
                        className={inputBaseClass}
                      >
                        <option value="Motorcycle">Motorcycle</option>
                        <option value="Scooter">Scooter</option>
                      </select>
                    )}
                  </FormField>
                  <FormField label="Brand" required>
                    {(props) => (
                      <input
                        {...props}
                        required
                        value={walkinBrand}
                        onChange={(e) => setWalkinBrand(e.target.value)}
                        placeholder="Honda, Hero, TVS, Bajaj..."
                        className={inputBaseClass}
                      />
                    )}
                  </FormField>
                  <FormField label="Model" required>
                    {(props) => (
                      <input
                        {...props}
                        required
                        value={walkinModel}
                        onChange={(e) => setWalkinModel(e.target.value)}
                        placeholder="Activa 6G, Splendor+..."
                        className={inputBaseClass}
                      />
                    )}
                  </FormField>
                </div>
                {matchedExistingCustomerByMobile && (
                  <p className="text-xs font-medium text-emerald-700">
                    Matching existing customer: {matchedExistingCustomerByMobile.full_name} — vehicle will link automatically.
                  </p>
                )}
              </div>
            )
          )}
        </section>

        {/* 2. Add Parts via Box Barcode & Manual Price + Labour */}
        <section className="rounded-xl border border-slate-200 bg-white p-4 space-y-4">
          <div className="flex flex-wrap items-center justify-between gap-2">
            <div>
              <h2 className="text-sm font-bold text-slate-900">Parts &amp; Labour Items</h2>
              <p className="text-xs text-slate-500">Scan product box barcodes and enter part prices manually.</p>
            </div>
            <button
              type="button"
              onClick={onOpenScanner}
              className="inline-flex items-center gap-1.5 rounded-lg bg-blue-600 px-3.5 py-2 text-xs font-semibold text-white hover:bg-blue-700"
            >
              <Barcode className="h-4 w-4" aria-hidden="true" />
              Scan Product Box Barcode
            </button>
          </div>

          <div className="grid grid-cols-1 gap-3 md:grid-cols-2">
            {/* Existing Part Picker + Manual Price */}
            <div className="flex flex-wrap gap-2 items-end rounded-lg bg-slate-50 p-3 border border-slate-200">
              <div className="flex-1 min-w-[150px]">
                <label htmlFor="rto-pick-part" className="block text-[11px] font-medium text-slate-600 mb-1">
                  Spare Part (From Box Inventory)
                </label>
                <select
                  id="rto-pick-part"
                  value={pickPartId}
                  onChange={(e) => {
                    const id = e.target.value;
                    setPickPartId(id);
                    const p = products.find((x) => x.id === id);
                    setPickPartPrice(p && p.selling_price > 0 ? String(p.selling_price) : '');
                  }}
                  className={inputBaseClass}
                >
                  <option value="">Select spare part...</option>
                  {products.map((p) => (
                    <option key={p.id} value={p.id}>
                      {p.name} ({p.barcode || p.sku}) [Stock: {p.available_stock}]
                    </option>
                  ))}
                </select>
              </div>
              <div className="w-24">
                <label htmlFor="rto-pick-price" className="block text-[11px] font-medium text-slate-600 mb-1">
                  Price (₹)
                </label>
                <input
                  id="rto-pick-price"
                  type="number"
                  min={0}
                  step="0.01"
                  placeholder="Manual"
                  value={pickPartPrice}
                  onChange={(e) => setPickPartPrice(e.target.value)}
                  className={inputBaseClass}
                />
              </div>
              <div className="w-18">
                <label htmlFor="rto-pick-qty" className="block text-[11px] font-medium text-slate-600 mb-1">
                  Qty
                </label>
                <input
                  id="rto-pick-qty"
                  type="number"
                  min={1}
                  value={pickPartQty}
                  onChange={(e) => setPickPartQty(Math.max(1, Number(e.target.value) || 1))}
                  className={inputBaseClass}
                />
              </div>
              <button
                type="button"
                disabled={!pickPartId}
                onClick={handleAddPickedPart}
                className="rounded-lg bg-slate-800 px-3 py-2.5 text-xs font-semibold text-white hover:bg-slate-900 disabled:opacity-50"
              >
                Add
              </button>
            </div>

            {/* Labour Service Picker */}
            <div className="flex flex-wrap gap-2 items-end rounded-lg bg-slate-50 p-3 border border-slate-200">
              <div className="flex-1 min-w-[150px]">
                <label htmlFor="rto-pick-srv" className="block text-[11px] font-medium text-slate-600 mb-1">
                  Labour / Servicing Charge
                </label>
                <select
                  id="rto-pick-srv"
                  value={pickServiceId}
                  onChange={(e) => {
                    const id = e.target.value;
                    setPickServiceId(id);
                    const s = labourServices.find((x) => x.id === id);
                    setPickServiceCharge(s ? String(s.standard_charge) : '');
                  }}
                  className={inputBaseClass}
                >
                  <option value="">Select labour service...</option>
                  {labourServices.map((s) => (
                    <option key={s.id} value={s.id}>
                      {s.name} ({formatCurrency(s.standard_charge, currency)})
                    </option>
                  ))}
                </select>
              </div>
              <div className="w-24">
                <label htmlFor="rto-srv-charge" className="block text-[11px] font-medium text-slate-600 mb-1">
                  Charge (₹)
                </label>
                <input
                  id="rto-srv-charge"
                  type="number"
                  min={0}
                  step="0.01"
                  value={pickServiceCharge}
                  onChange={(e) => setPickServiceCharge(e.target.value)}
                  className={inputBaseClass}
                />
              </div>
              <button
                type="button"
                disabled={!pickServiceId}
                onClick={handleAddService}
                className="rounded-lg bg-slate-800 px-3 py-2.5 text-xs font-semibold text-white hover:bg-slate-900 disabled:opacity-50"
              >
                Add
              </button>
            </div>
          </div>

          {/* Custom Labour / Quick Charge */}
          <div className="flex flex-wrap gap-2 items-end">
            <div className="flex-1 min-w-[180px]">
              <label htmlFor="rto-custom-name" className="block text-[11px] font-medium text-slate-600 mb-1">
                Custom Work / Repair Description
              </label>
              <input
                id="rto-custom-name"
                value={customLabel}
                onChange={(e) => setCustomLabel(e.target.value)}
                placeholder="e.g. Quick tune-up, Oil change labour"
                className={inputBaseClass}
              />
            </div>
            <div className="w-28">
              <label htmlFor="rto-custom-amt" className="block text-[11px] font-medium text-slate-600 mb-1">
                Charge (₹)
              </label>
              <input
                id="rto-custom-amt"
                type="number"
                min={0}
                step="0.01"
                value={customAmount}
                onChange={(e) => setCustomAmount(e.target.value)}
                placeholder="0.00"
                className={inputBaseClass}
              />
            </div>
            <button
              type="button"
              disabled={!customLabel.trim()}
              onClick={handleAddCustomCharge}
              className="inline-flex items-center gap-1 rounded-lg border border-slate-300 bg-white px-3 py-2.5 text-xs font-medium text-slate-700 hover:bg-slate-50 disabled:opacity-50"
            >
              <Plus className="h-3.5 w-3.5" aria-hidden="true" />
              Add Charge
            </button>
          </div>

          {/* Editable Bill Lines Table */}
          {lines.length > 0 && (
            <div className="overflow-x-auto rounded-lg border border-slate-200">
              <table className="w-full text-xs">
                <caption className="sr-only">Bill line items</caption>
                <thead className="bg-slate-50 text-slate-600">
                  <tr>
                    <th scope="col" className="px-3 py-2 text-left">Item</th>
                    <th scope="col" className="px-3 py-2 text-left">Type</th>
                    <th scope="col" className="px-3 py-2 text-right">Qty</th>
                    <th scope="col" className="px-3 py-2 text-right">Unit Price (₹)</th>
                    <th scope="col" className="px-3 py-2 text-right">Total</th>
                    <th scope="col" className="px-3 py-2 text-right">Remove</th>
                  </tr>
                </thead>
                <tbody className="divide-y divide-slate-100">
                  {lines.map((line) => (
                    <tr key={line.key}>
                      <td className="px-3 py-2 font-medium text-slate-900">
                        {line.itemName}
                        {line.partNumber && <span className="block text-[10px] font-mono text-slate-500">#{line.partNumber}</span>}
                      </td>
                      <td className="px-3 py-2 capitalize text-slate-600">
                        {line.itemType === 'labour' ? (
                          <span className="inline-flex items-center gap-1 text-blue-700">
                            <Wrench className="h-3 w-3" aria-hidden="true" /> Labour
                          </span>
                        ) : (
                          'Part'
                        )}
                      </td>
                      <td className="px-3 py-2 text-right">
                        <input
                          type="number"
                          min={1}
                          aria-label={`Quantity for ${line.itemName}`}
                          value={line.quantity}
                          onChange={(e) => {
                            const q = Math.max(1, Number(e.target.value) || 1);
                            setLines((prev) => prev.map((l) => (l.key === line.key ? { ...l, quantity: q } : l)));
                          }}
                          className="w-16 rounded border border-slate-300 px-2 py-1 text-right"
                        />
                      </td>
                      <td className="px-3 py-2 text-right">
                        <input
                          type="number"
                          min={0}
                          step="0.01"
                          aria-label={`Price for ${line.itemName}`}
                          value={line.unitPrice}
                          onChange={(e) => {
                            const p = Math.max(0, Number(e.target.value) || 0);
                            setLines((prev) => prev.map((l) => (l.key === line.key ? { ...l, unitPrice: p } : l)));
                          }}
                          className="w-24 rounded border border-slate-300 px-2 py-1 text-right"
                        />
                      </td>
                      <td className="px-3 py-2 text-right font-semibold text-slate-900">
                        {formatCurrency(line.quantity * line.unitPrice, currency)}
                      </td>
                      <td className="px-3 py-2 text-right">
                        <button
                          type="button"
                          onClick={() => setLines((prev) => prev.filter((l) => l.key !== line.key))}
                          aria-label={`Remove ${line.itemName}`}
                          className="text-red-600 hover:text-red-800 p-1"
                        >
                          <Trash2 className="h-4 w-4" aria-hidden="true" />
                        </button>
                      </td>
                    </tr>
                  ))}
                </tbody>
              </table>
            </div>
          )}
        </section>

        {/* 3. Discount, Tax & Total */}
        <section className="flex flex-col gap-4 rounded-xl border border-slate-200 bg-slate-50 p-4 sm:flex-row sm:items-center sm:justify-between">
          <div className="flex flex-wrap items-end gap-2">
            <div>
              <label htmlFor="rto-disc-type" className="block text-[11px] font-medium text-slate-600 mb-1">
                Discount
              </label>
              <div className="flex gap-1.5">
                <select
                  id="rto-disc-type"
                  value={discountType}
                  onChange={(e) => setDiscountType(e.target.value as DiscountType)}
                  className={`${inputBaseClass} w-24`}
                >
                  <option value="fixed">₹ Off</option>
                  <option value="percentage">% Off</option>
                </select>
                <input
                  type="number"
                  min={0}
                  step="0.01"
                  aria-label="Discount value"
                  value={discountValue}
                  onChange={(e) => setDiscountValue(e.target.value)}
                  className={`${inputBaseClass} w-24`}
                />
              </div>
            </div>
            <div>
              <label htmlFor="rto-tax-mode" className="block text-[11px] font-medium text-slate-600 mb-1">
                GST Mode
              </label>
              <select
                id="rto-tax-mode"
                value={taxMode}
                onChange={(e) => setTaxMode(e.target.value as TaxMode)}
                className={`${inputBaseClass} w-36`}
              >
                <option value="exclusive">GST Exclusive</option>
                <option value="inclusive">GST Inclusive</option>
                <option value="none">No GST</option>
              </select>
            </div>
          </div>

          <div className="text-right space-y-1 text-xs">
            <p className="text-slate-600">
              Subtotal: <span className="font-semibold text-slate-900">{formatCurrency(totals.subtotal, currency)}</span>
              {totals.discountAmount > 0 && ` • Disc: -${formatCurrency(totals.discountAmount, currency)}`}
              {totals.taxAmount > 0 && ` • GST: ${formatCurrency(totals.taxAmount, currency)}`}
            </p>
            <p className="text-lg font-extrabold text-slate-900">
              Bill Total: {formatCurrency(totals.grandTotal, currency)}
            </p>
          </div>
        </section>

        {/* Actions */}
        <div className="flex flex-wrap justify-end gap-2">
          <button
            type="button"
            onClick={onClose}
            className="rounded-lg border border-slate-300 bg-white px-4 py-2.5 text-sm font-medium text-slate-700 hover:bg-slate-50"
          >
            Cancel
          </button>
          <button
            type="button"
            disabled={saving}
            onClick={() => handleGenerateBill(false)}
            className="rounded-lg border border-blue-200 bg-blue-50 px-4 py-2.5 text-sm font-semibold text-blue-700 hover:bg-blue-100 disabled:opacity-50"
          >
            {saving ? 'Saving...' : 'Save as Draft Bill'}
          </button>
          <button
            type="button"
            disabled={saving}
            onClick={() => handleGenerateBill(true)}
            className="inline-flex items-center gap-1.5 rounded-lg bg-emerald-600 px-5 py-2.5 text-sm font-semibold text-white hover:bg-emerald-700 disabled:opacity-50"
          >
            <FileText className="h-4 w-4" aria-hidden="true" />
            {saving ? 'Generating...' : 'Generate & Finalize Bill'}
          </button>
        </div>
      </div>
    </Modal>
  );
}
