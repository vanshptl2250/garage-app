import { useEffect, useState } from 'react';
import { QrCode, Wrench } from 'lucide-react';
import { supabase } from '@/lib/supabase';
import { useGarage } from '@/context/GarageContext';
import { useToast } from '@/context/ToastContext';
import { extractErrorMessage, formatCurrency } from '@/lib/formatters';
import { ProductScannerModal } from '@/components/ui/ProductScannerModal';
import { BarcodeQrLabel } from '@/components/ui/BarcodeQrLabel';
import { StockStatusBadge } from '@/components/ui/StatusBadge';
import { NoGarageEmptyState } from '@/components/ui/NoGarageEmptyState';
import type { Product, RepairJob } from '@/types/database';

export function ScannerPage() {
  const { settings, garageId } = useGarage();
  const toast = useToast();
  const currency = settings?.currency || 'INR';

  const [scannerOpen, setScannerOpen] = useState(false);
  const [selectedProduct, setSelectedProduct] = useState<Product | null>(null);
  const [selectedQty, setSelectedQty] = useState(1);
  const [selectedPrice, setSelectedPrice] = useState('');
  const [activeJobs, setActiveJobs] = useState<RepairJob[]>([]);
  const [targetJobId, setTargetJobId] = useState('');
  const [addingToJob, setAddingToJob] = useState(false);

  useEffect(() => {
    if (!garageId) return;
    supabase
      .from('repair_jobs')
      .select('id, job_card_number, status, customer:customers(full_name), vehicle:vehicles(registration_number)')
      .eq('garage_id', garageId)
      .not('status', 'in', '("Completed","Delivered","Cancelled")')
      .order('received_date', { ascending: false })
      .then(({ data }) => {
        if (data) {
          setActiveJobs(data as unknown as RepairJob[]);
          if (data.length > 0) setTargetJobId(data[0].id);
        }
      });
  }, [garageId]);

  const handleAddScannedToJob = async () => {
    if (!selectedProduct || !targetJobId) return;
    if (selectedPrice.trim() === '' || Number(selectedPrice) < 0) {
      toast.error('Price required', 'Enter a valid selling price (₹) manually before adding.');
      return;
    }
    const unitPrice = Math.max(0, Number(selectedPrice) || 0);
    setAddingToJob(true);
    try {
      const lineTotal = unitPrice * selectedQty;
      const { error } = await supabase.from('repair_job_parts').insert({
        repair_job_id: targetJobId,
        product_id: selectedProduct.id,
        quantity: selectedQty,
        unit_price: unitPrice,
        gst_percentage: selectedProduct.gst_percentage,
        line_total: lineTotal,
      });
      if (error) throw error;
      toast.success('Part added to job', `${selectedProduct.name} × ${selectedQty} @ ${formatCurrency(unitPrice, currency)}`);
    } catch (err) {
      toast.error('Failed to add part', extractErrorMessage(err));
    } finally {
      setAddingToJob(false);
    }
  };

  if (!garageId) {
    return (
      <div className="space-y-6">
        <div>
          <h1 className="text-2xl font-bold text-slate-900">QR Code &amp; Barcode Product Scanner</h1>
          <p className="text-sm text-slate-500">
            Scan spare parts via camera, USB barcode scanner, or manual code to look up pricing, stock, or add directly to a repair job.
          </p>
        </div>
        <NoGarageEmptyState featureName="Product box barcode scanning and job part assignment" />
      </div>
    );
  }

  return (
    <div className="space-y-6">
      <div className="flex flex-col gap-3 sm:flex-row sm:items-center sm:justify-between">
        <div>
          <h1 className="text-2xl font-bold text-slate-900">QR Code &amp; Barcode Product Scanner</h1>
          <p className="text-sm text-slate-500">
            Scan spare parts via camera, USB barcode scanner, or manual code to look up pricing, stock, or add directly to a repair job.
          </p>
        </div>
        <button
          type="button"
          onClick={() => setScannerOpen(true)}
          className="inline-flex items-center gap-2 rounded-lg bg-blue-600 px-5 py-2.5 text-sm font-semibold text-white hover:bg-blue-700"
        >
          <QrCode className="h-4 w-4" aria-hidden="true" />
          Open Scanner
        </button>
      </div>

      {!selectedProduct ? (
        <div className="rounded-2xl border border-dashed border-slate-300 bg-white p-10 text-center space-y-4">
          <div className="mx-auto flex h-16 w-16 items-center justify-center rounded-2xl bg-blue-50 text-blue-600">
            <QrCode className="h-9 w-9" aria-hidden="true" />
          </div>
          <div className="max-w-md mx-auto space-y-1.5">
            <h2 className="text-lg font-bold text-slate-900">Ready to Scan Spare Parts</h2>
            <p className="text-sm text-slate-600">
              Click <strong>Open Scanner</strong> to start your device camera, use a USB barcode scanner, or enter an SKU/barcode manually. Missing parts can be registered on the spot with auto-generated QR &amp; barcodes.
            </p>
          </div>
          <button
            type="button"
            onClick={() => setScannerOpen(true)}
            className="inline-flex items-center gap-2 rounded-lg bg-blue-600 px-5 py-2.5 text-sm font-semibold text-white hover:bg-blue-700"
          >
            <QrCode className="h-4 w-4" aria-hidden="true" />
            Start Scanning
          </button>
        </div>
      ) : (
        <div className="space-y-6">
          <div className="rounded-xl border border-slate-200 bg-white p-6 shadow-xs space-y-4">
            <div className="flex flex-wrap items-start justify-between gap-4">
              <div>
                <div className="flex items-center gap-2">
                  <h2 className="text-lg font-bold text-slate-900">{selectedProduct.name}</h2>
                  <StockStatusBadge
                    available={selectedProduct.available_stock}
                    minimum={selectedProduct.minimum_stock}
                  />
                </div>
                <p className="mt-1 text-sm text-slate-600">
                  Brand: {selectedProduct.brand || '—'} • Part No: {selectedProduct.part_number || '—'} • SKU:{' '}
                  <span className="font-mono">{selectedProduct.sku}</span>
                </p>
              </div>
              <div className="text-right">
                <p className="text-2xl font-bold text-blue-700">
                  {formatCurrency(Number(selectedPrice) || 0, currency)}
                </p>
                <p className="text-xs text-slate-500">GST: {selectedProduct.gst_percentage}% • Qty Selected: {selectedQty}</p>
              </div>
            </div>

            {activeJobs.length > 0 && (
              <div className="flex flex-col gap-3 rounded-xl border border-blue-200 bg-blue-50/50 p-4 sm:flex-row sm:items-end">
                <div className="flex-1">
                  <label htmlFor="scanner-job-select" className="block text-xs font-semibold text-slate-700 mb-1">
                    Add directly to Active Repair Job
                  </label>
                  <select
                    id="scanner-job-select"
                    value={targetJobId}
                    onChange={(e) => setTargetJobId(e.target.value)}
                    className="w-full rounded-lg border border-slate-300 bg-white px-3 py-2 text-sm text-slate-900"
                  >
                    {activeJobs.map((j) => (
                      <option key={j.id} value={j.id}>
                        {j.job_card_number} — {j.customer?.full_name} ({j.vehicle?.registration_number})
                      </option>
                    ))}
                  </select>
                </div>
                <div className="w-32">
                  <label htmlFor="scanner-job-price" className="block text-xs font-semibold text-slate-700 mb-1">
                    Unit Price (₹)
                  </label>
                  <input
                    id="scanner-job-price"
                    type="number"
                    min={0}
                    step="0.01"
                    value={selectedPrice}
                    onChange={(e) => setSelectedPrice(e.target.value)}
                    className="w-full rounded-lg border border-slate-300 bg-white px-3 py-2 text-sm text-slate-900"
                  />
                </div>
                <button
                  type="button"
                  disabled={addingToJob}
                  onClick={handleAddScannedToJob}
                  className="inline-flex items-center justify-center gap-1.5 rounded-lg bg-emerald-600 px-4 py-2.5 text-sm font-semibold text-white hover:bg-emerald-700 disabled:opacity-50"
                >
                  <Wrench className="h-4 w-4" aria-hidden="true" />
                  {addingToJob ? 'Adding...' : `Add ×${selectedQty} to Job`}
                </button>
              </div>
            )}

            <BarcodeQrLabel
              name={selectedProduct.name}
              sku={selectedProduct.sku}
              partNumber={selectedProduct.part_number}
              qrValue={selectedProduct.qr_code || selectedProduct.sku}
              barcodeValue={selectedProduct.barcode}
              sellingPrice={Number(selectedPrice) > 0 ? Number(selectedPrice) : undefined}
            />
          </div>
        </div>
      )}

      <ProductScannerModal
        open={scannerOpen}
        onClose={() => setScannerOpen(false)}
        actionLabel="Select Scanned Part"
        onProductConfirmed={(product, qty, unitPrice) => {
          setSelectedProduct(product);
          setSelectedQty(qty);
          setSelectedPrice(String(unitPrice));
        }}
      />
    </div>
  );
}
