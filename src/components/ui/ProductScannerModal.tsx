import React, { useCallback, useEffect, useRef, useState } from 'react';
import { BrowserMultiFormatReader, type IScannerControls } from '@zxing/browser';
import { BarcodeFormat, DecodeHintType } from '@zxing/library';
import {
  Camera,
  CameraOff,
  CheckCircle2,
  Keyboard,
  PackagePlus,
  Barcode,
  Search,
  AlertCircle,
  Plus,
} from 'lucide-react';
import { Modal } from '@/components/ui/Modal';
import { FormField, inputBaseClass } from '@/components/ui/FormField';
import { BarcodeQrLabel } from '@/components/ui/BarcodeQrLabel';
import { StockStatusBadge } from '@/components/ui/StatusBadge';
import { supabase } from '@/lib/supabase';
import {
  findProductByScannedCode,
  generateProductSku,
  generateQrCodeValue,
  normalizeScannedCode,
} from '@/lib/scanner';
import { formatCurrency, extractErrorMessage } from '@/lib/formatters';
import { logActivity } from '@/lib/audit';
import { useAuth } from '@/context/AuthContext';
import { useGarage } from '@/context/GarageContext';
import { useToast } from '@/context/ToastContext';
import type { Product, ProductCategory, Supplier } from '@/types/database';

interface ProductScannerModalProps {
  open: boolean;
  onClose: () => void;
  onProductConfirmed?: (product: Product, quantity: number, unitPrice: number) => void;
  actionLabel?: string;
  allowAddMissing?: boolean;
  requireStockCheck?: boolean;
}

export function ProductScannerModal({
  open,
  onClose,
  onProductConfirmed,
  actionLabel = 'Add Part',
  allowAddMissing = true,
  requireStockCheck = true,
}: ProductScannerModalProps) {
  const { user } = useAuth();
  const { garageId } = useGarage();
  const toast = useToast();

  const [mode, setMode] = useState<'camera' | 'manual'>('camera');
  const [manualCode, setManualCode] = useState('');
  const [searching, setSearching] = useState(false);
  const [cameraActive, setCameraActive] = useState(false);
  const [cameraError, setCameraError] = useState<string | null>(null);
  const [cameras, setCameras] = useState<MediaDeviceInfo[]>([]);
  const [selectedDeviceId, setSelectedDeviceId] = useState<string>('');

  const [lastScannedCode, setLastScannedCode] = useState<string>('');
  const [foundProduct, setFoundProduct] = useState<Product | null>(null);
  const [notFound, setNotFound] = useState(false);
  const [quantity, setQuantity] = useState<number>(1);
  const [manualPrice, setManualPrice] = useState<string>('');
  const [priceError, setPriceError] = useState<string | null>(null);

  // Quick stock top-up when scanning existing box in Inventory
  const [restockQty, setRestockQty] = useState<string>('1');
  const [restocking, setRestocking] = useState(false);

  // Add New Product inline state when Product Box Barcode Not Found (NO price fields)
  const [showAddForm, setShowAddForm] = useState(false);
  const [categories, setCategories] = useState<ProductCategory[]>([]);
  const [suppliers, setSuppliers] = useState<Supplier[]>([]);
  const [savingNew, setSavingNew] = useState(false);

  const [newName, setNewName] = useState('');
  const [newBrand, setNewBrand] = useState('');
  const [newPartNo, setNewPartNo] = useState('');
  const [newBarcode, setNewBarcode] = useState('');
  const [newCategoryId, setNewCategoryId] = useState('');
  const [newSupplierId, setNewSupplierId] = useState('');
  const [newGst, setNewGst] = useState('18');
  const [newStock, setNewStock] = useState('1');
  const [newMinStock, setNewMinStock] = useState('5');
  const [newDesc, setNewDesc] = useState('');

  const videoRef = useRef<HTMLVideoElement>(null);
  const controlsRef = useRef<IScannerControls | null>(null);
  const lastLookupRef = useRef<{ code: string; ts: number }>({ code: '', ts: 0 });
  const manualInputRef = useRef<HTMLInputElement>(null);
  const priceInputRef = useRef<HTMLInputElement>(null);

  const stopCamera = useCallback(() => {
    try {
      controlsRef.current?.stop();
    } catch {
      // Ignore stop errors
    }
    controlsRef.current = null;
    setCameraActive(false);
  }, []);

  const resetScanState = useCallback(() => {
    setLastScannedCode('');
    setFoundProduct(null);
    setNotFound(false);
    setShowAddForm(false);
    setQuantity(1);
    setManualPrice('');
    setPriceError(null);
    setRestockQty('1');
    setManualCode('');
  }, []);

  useEffect(() => {
    if (!open) {
      stopCamera();
      resetScanState();
      return;
    }

    const supQuery = garageId
      ? supabase.from('suppliers').select('*').eq('garage_id', garageId).eq('is_active', true).order('name')
      : supabase.from('suppliers').select('*').eq('is_active', true).order('name');

    Promise.all([
      supabase.from('product_categories').select('*').order('sort_order'),
      supQuery,
    ]).then(([catRes, supRes]) => {
      if (catRes.data) setCategories(catRes.data as ProductCategory[]);
      if (supRes.data) setSuppliers(supRes.data as Supplier[]);
    });
  }, [open, garageId, stopCamera, resetScanState]);

  const handleCodeLookup = useCallback(
    async (rawCode: string) => {
      const code = normalizeScannedCode(rawCode);
      if (!code) return;

      const now = Date.now();
      if (lastLookupRef.current.code === code && now - lastLookupRef.current.ts < 1800) {
        return;
      }
      lastLookupRef.current = { code, ts: now };

      setSearching(true);
      setLastScannedCode(code);
      setNotFound(false);
      setFoundProduct(null);
      setShowAddForm(false);
      setPriceError(null);

      try {
        const product = await findProductByScannedCode(code, garageId);
        if (product) {
          setFoundProduct(product);
          setQuantity(1);
          setManualPrice(product.selling_price > 0 ? String(product.selling_price) : '');
          stopCamera();
          if (onProductConfirmed) {
            setTimeout(() => priceInputRef.current?.focus(), 60);
          }
        } else {
          setNotFound(true);
          stopCamera();
          setNewBarcode(code);
          setNewPartNo(code);
          setNewName('');
          setNewBrand('');
          setNewDesc('');
          setNewStock('1');
          setNewMinStock('5');
        }
      } catch (err) {
        toast.error('Barcode lookup failed', extractErrorMessage(err));
      } finally {
        setSearching(false);
      }
    },
    [garageId, onProductConfirmed, stopCamera, toast],
  );

  // USB Barcode Scanner (HID Keyboard Wedge) listener
  useEffect(() => {
    if (!open || showAddForm || foundProduct) return;

    let buffer = '';
    let lastKeyTime = 0;

    const onKeyDown = (e: KeyboardEvent) => {
      if (e.isComposing) return;
      const target = e.target as HTMLElement | null;
      const isTextInput =
        target && (target.tagName === 'INPUT' || target.tagName === 'TEXTAREA' || target.tagName === 'SELECT');

      if (isTextInput) return;

      const now = Date.now();
      if (now - lastKeyTime > 80) {
        buffer = '';
      }
      lastKeyTime = now;

      if (e.key === 'Enter' && buffer.length >= 3) {
        e.preventDefault();
        const captured = buffer;
        buffer = '';
        setManualCode(captured);
        handleCodeLookup(captured);
        return;
      }

      if (e.key.length === 1) {
        buffer += e.key;
      }
    };

    window.addEventListener('keydown', onKeyDown);
    return () => window.removeEventListener('keydown', onKeyDown);
  }, [open, showAddForm, foundProduct, handleCodeLookup]);

  const startCamera = useCallback(async () => {
    if (!videoRef.current) return;
    setCameraError(null);
    stopCamera();

    try {
      if (!navigator.mediaDevices || !navigator.mediaDevices.getUserMedia) {
        setCameraError('Camera access is not available in this browser or requires HTTPS / localhost.');
        return;
      }

      const devices = await BrowserMultiFormatReader.listVideoInputDevices();
      setCameras(devices);

      const preferredDevice =
        selectedDeviceId ||
        devices.find((d) => /back|rear|environment/i.test(d.label))?.deviceId ||
        devices[0]?.deviceId;

      if (preferredDevice && !selectedDeviceId) {
        setSelectedDeviceId(preferredDevice);
      }

      const hints = new Map();
      hints.set(DecodeHintType.POSSIBLE_FORMATS, [
        BarcodeFormat.EAN_13,
        BarcodeFormat.EAN_8,
        BarcodeFormat.UPC_A,
        BarcodeFormat.UPC_E,
        BarcodeFormat.CODE_128,
        BarcodeFormat.CODE_39,
        BarcodeFormat.ITF,
        BarcodeFormat.QR_CODE,
      ]);

      const reader = new BrowserMultiFormatReader(hints);
      setCameraActive(true);

      const controls = await reader.decodeFromVideoDevice(
        preferredDevice,
        videoRef.current,
        (result) => {
          if (result) {
            const text = result.getText();
            if (text) {
              handleCodeLookup(text);
            }
          }
        },
      );
      controlsRef.current = controls;
    } catch (err) {
      setCameraActive(false);
      setCameraError(
        err instanceof Error
          ? `Camera unavailable: ${err.message}. Use USB barcode scanner or Manual Entry below.`
          : 'Unable to access camera. Please check camera permissions.',
      );
    }
  }, [selectedDeviceId, stopCamera, handleCodeLookup]);

  useEffect(() => {
    if (open && mode === 'camera' && !foundProduct && !notFound) {
      startCamera();
    } else {
      stopCamera();
    }
    return () => stopCamera();
  }, [open, mode, foundProduct, notFound, startCamera, stopCamera]);

  const handleManualSubmit = (e: React.FormEvent) => {
    e.preventDefault();
    if (!manualCode.trim()) return;
    handleCodeLookup(manualCode);
  };

  const handleConfirmSelected = () => {
    if (!foundProduct) return;
    const safeQty = Math.max(1, Math.floor(quantity || 1));
    if (requireStockCheck && safeQty > foundProduct.available_stock) {
      toast.warning(
        'Insufficient stock',
        `Only ${foundProduct.available_stock} unit(s) available for ${foundProduct.name}.`,
      );
      return;
    }

    if (manualPrice.trim() === '' || Number(manualPrice) < 0 || !Number.isFinite(Number(manualPrice))) {
      setPriceError('Enter a valid selling price (₹) manually.');
      priceInputRef.current?.focus();
      return;
    }

    const unitPrice = Math.max(0, Number(manualPrice));
    onProductConfirmed?.(foundProduct, safeQty, unitPrice);
    onClose();
  };

  const handleQuickRestock = async (e: React.FormEvent) => {
    e.preventDefault();
    if (!foundProduct) return;
    const qty = Math.max(1, Math.floor(Number(restockQty) || 1));
    setRestocking(true);
    try {
      const { data, error } = await supabase.rpc('adjust_product_stock', {
        p_product_id: foundProduct.id,
        p_transaction_type: 'purchase',
        p_quantity_change: qty,
        p_unit_cost: null,
        p_supplier_id: foundProduct.supplier_id,
        p_notes: `Restocked via box barcode scan (${foundProduct.barcode || foundProduct.sku})`,
      });
      if (error || !data) throw error || new Error('Failed to restock.');
      setFoundProduct({ ...foundProduct, available_stock: (data as Product).available_stock });
      toast.success('Stock updated', `Added ${qty} unit(s) to ${foundProduct.name}.`);
      setRestockQty('1');
    } catch (err) {
      toast.error('Stock update failed', extractErrorMessage(err));
    } finally {
      setRestocking(false);
    }
  };

  const handleCreateNewProduct = async (e: React.FormEvent) => {
    e.preventDefault();
    if (!newBarcode.trim()) {
      toast.error('Box barcode required', 'Scan or enter the product box barcode first.');
      return;
    }
    if (!newName.trim()) {
      toast.error('Missing product name', 'Enter the spare part name.');
      return;
    }

    setSavingNew(true);
    try {
      const autoSku = generateProductSku();
      const cleanBarcode = newBarcode.trim();
      const payload = {
        garage_id: garageId,
        name: newName.trim(),
        category_id: newCategoryId || null,
        brand: newBrand.trim(),
        part_number: newPartNo.trim() || null,
        sku: autoSku,
        barcode: cleanBarcode,
        qr_code: generateQrCodeValue(autoSku),
        // Part prices are NOT stored from product box — prices are entered manually at billing/job time
        purchase_price: 0,
        selling_price: 0,
        gst_percentage: Math.min(100, Math.max(0, Number(newGst) || 0)),
        available_stock: Math.max(0, Math.floor(Number(newStock) || 0)),
        minimum_stock: Math.max(0, Math.floor(Number(newMinStock) || 0)),
        supplier_id: newSupplierId || null,
        description: newDesc.trim() || null,
        created_by: user?.id ?? null,
      };

      const { data, error } = await supabase
        .from('products')
        .insert(payload)
        .select('*, category:product_categories(id, name), supplier:suppliers(id, name, mobile_number)')
        .single();

      if (error || !data) throw error || new Error('Failed to save product.');

      const created = data as Product;
      await logActivity({
        action: 'Product Added via Box Barcode',
        entityType: 'product',
        entityId: created.id,
        entityLabel: `${created.name} (Barcode: ${created.barcode})`,
      });

      toast.success('Part registered', `${created.name} saved without price (enter price manually when billing).`);
      setFoundProduct(created);
      setNotFound(false);
      setShowAddForm(false);
      setQuantity(1);
      setManualPrice('');
      if (onProductConfirmed) {
        setTimeout(() => priceInputRef.current?.focus(), 60);
      }
    } catch (err) {
      toast.error('Failed to save product', extractErrorMessage(err));
    } finally {
      setSavingNew(false);
    }
  };

  const parsedPrice = Number(manualPrice) || 0;

  return (
    <Modal
      open={open}
      onClose={onClose}
      title="Scan Product Box Barcode"
      subtitle="Add spare parts using the product box barcode. Price is entered manually at billing."
      maxWidthClass="max-w-3xl"
    >
      <div className="space-y-5">
        {/* Mode Switcher */}
        <div className="flex flex-wrap items-center justify-between gap-3 border-b border-slate-200 pb-3">
          <div className="inline-flex rounded-lg bg-slate-100 p-1">
            <button
              type="button"
              onClick={() => {
                resetScanState();
                setMode('camera');
              }}
              className={`inline-flex items-center gap-1.5 rounded-md px-3 py-1.5 text-sm font-medium transition ${
                mode === 'camera' ? 'bg-white text-blue-700 shadow-xs' : 'text-slate-600 hover:text-slate-900'
              }`}
            >
              <Camera className="h-4 w-4" aria-hidden="true" />
              Camera Barcode Scan
            </button>
            <button
              type="button"
              onClick={() => {
                stopCamera();
                setMode('manual');
                setTimeout(() => manualInputRef.current?.focus(), 60);
              }}
              className={`inline-flex items-center gap-1.5 rounded-md px-3 py-1.5 text-sm font-medium transition ${
                mode === 'manual' ? 'bg-white text-blue-700 shadow-xs' : 'text-slate-600 hover:text-slate-900'
              }`}
            >
              <Keyboard className="h-4 w-4" aria-hidden="true" />
              USB Scanner / Box Barcode
            </button>
          </div>

          {(foundProduct || notFound) && (
            <button
              type="button"
              onClick={() => {
                resetScanState();
                if (mode === 'camera') startCamera();
              }}
              className="inline-flex items-center gap-1.5 rounded-lg border border-slate-300 bg-white px-3 py-1.5 text-xs font-medium text-slate-700 hover:bg-slate-50"
            >
              <Barcode className="h-4 w-4" aria-hidden="true" />
              Scan Another Box
            </button>
          )}
        </div>

        {/* Camera Scanner Box */}
        {mode === 'camera' && !foundProduct && !notFound && (
          <div className="space-y-3">
            {cameras.length > 1 && (
              <div className="flex items-center gap-2">
                <label htmlFor="scanner-camera-select" className="text-xs font-medium text-slate-600">
                  Camera:
                </label>
                <select
                  id="scanner-camera-select"
                  value={selectedDeviceId}
                  onChange={(e) => setSelectedDeviceId(e.target.value)}
                  className="rounded-lg border border-slate-300 bg-white px-2.5 py-1.5 text-xs text-slate-800"
                >
                  {cameras.map((cam, idx) => (
                    <option key={cam.deviceId} value={cam.deviceId}>
                      {cam.label || `Camera ${idx + 1}`}
                    </option>
                  ))}
                </select>
              </div>
            )}

            <div className="relative overflow-hidden rounded-xl bg-slate-950 aspect-video max-h-72 w-full flex items-center justify-center">
              <video ref={videoRef} className="h-full w-full object-cover" muted playsInline />
              {cameraActive && (
                <div className="pointer-events-none absolute inset-0 flex flex-col items-center justify-center">
                  <div className="h-32 w-72 rounded-xl border-2 border-blue-400/90 shadow-[0_0_0_9999px_rgba(15,23,42,0.45)]" />
                  <span className="mt-2 rounded-full bg-slate-950/75 px-3 py-0.5 text-[11px] font-medium text-white">
                    Point camera at product box barcode
                  </span>
                </div>
              )}
              {!cameraActive && !cameraError && (
                <div className="absolute inset-0 flex flex-col items-center justify-center text-slate-300 text-sm">
                  <Camera className="h-8 w-8 mb-2 opacity-70" aria-hidden="true" />
                  Starting camera...
                </div>
              )}
              {cameraError && (
                <div className="absolute inset-0 flex flex-col items-center justify-center bg-slate-900/95 p-5 text-center text-slate-200">
                  <CameraOff className="h-8 w-8 mb-2 text-amber-400" aria-hidden="true" />
                  <p className="text-sm font-medium">{cameraError}</p>
                </div>
              )}
            </div>
          </div>
        )}

        {/* Always-available USB Scanner & Box Barcode Entry Bar */}
        {!showAddForm && !foundProduct && (
          <form onSubmit={handleManualSubmit} className="flex flex-col gap-2 sm:flex-row sm:items-end">
            <div className="flex-1">
              <label htmlFor="manual-barcode-input" className="block text-xs font-medium text-slate-600 mb-1">
                Product Box Barcode (USB Barcode Gun or Type Number from Box)
              </label>
              <input
                ref={manualInputRef}
                id="manual-barcode-input"
                type="text"
                value={manualCode}
                onChange={(e) => setManualCode(e.target.value)}
                placeholder="Scan box barcode or enter barcode (e.g. 8901234567890)"
                autoCorrect="off"
                autoCapitalize="none"
                spellCheck={false}
                className={inputBaseClass}
              />
            </div>
            <button
              type="submit"
              disabled={searching || !manualCode.trim()}
              className="inline-flex items-center justify-center gap-1.5 rounded-lg bg-blue-600 px-4 py-2.5 text-sm font-semibold text-white hover:bg-blue-700 disabled:opacity-50"
            >
              <Search className="h-4 w-4" aria-hidden="true" />
              {searching ? 'Checking Box...' : 'Lookup Box Barcode'}
            </button>
          </form>
        )}

        {/* Product Found View */}
        {foundProduct && (
          <div className="rounded-xl border border-emerald-200 bg-emerald-50/40 p-4 space-y-4">
            <div className="flex items-start justify-between gap-3">
              <div className="flex items-start gap-3">
                {foundProduct.image_url ? (
                  <img
                    src={foundProduct.image_url}
                    alt={foundProduct.name}
                    className="h-16 w-16 rounded-lg border border-slate-200 object-cover bg-white shrink-0"
                  />
                ) : (
                  <div className="flex h-16 w-16 shrink-0 items-center justify-center rounded-lg border border-emerald-200 bg-white text-emerald-600">
                    <CheckCircle2 className="h-7 w-7" aria-hidden="true" />
                  </div>
                )}
                <div>
                  <div className="flex flex-wrap items-center gap-2">
                    <h2 className="text-base font-bold text-slate-900">{foundProduct.name}</h2>
                    <StockStatusBadge
                      available={foundProduct.available_stock}
                      minimum={foundProduct.minimum_stock}
                    />
                  </div>
                  <p className="mt-0.5 text-xs text-slate-600">
                    Box Barcode: <span className="font-mono font-semibold text-slate-900">{foundProduct.barcode || '—'}</span> • Brand:{' '}
                    <span className="font-medium text-slate-800">{foundProduct.brand || '—'}</span> • Part No:{' '}
                    <span className="font-mono">{foundProduct.part_number || '—'}</span>
                  </p>
                  {foundProduct.description && (
                    <p className="mt-1 text-xs text-slate-600">{foundProduct.description}</p>
                  )}
                </div>
              </div>
              <div className="text-right shrink-0">
                <span className="inline-block rounded-full bg-blue-50 border border-blue-200 px-2.5 py-0.5 text-xs font-semibold text-blue-700">
                  {foundProduct.selling_price > 0
                    ? `Last Ref: ${formatCurrency(foundProduct.selling_price)}`
                    : 'Manual Price'}
                </span>
                <p className="mt-1 text-xs text-slate-500">GST: {foundProduct.gst_percentage}%</p>
              </div>
            </div>

            {onProductConfirmed ? (
              <div className="space-y-3 border-t border-emerald-200/80 pt-3">
                <div className="grid grid-cols-1 gap-3 sm:grid-cols-3 sm:items-end">
                  <div>
                    <label htmlFor="scanned-qty-input" className="block text-xs font-medium text-slate-700 mb-1">
                      Quantity
                    </label>
                    <input
                      id="scanned-qty-input"
                      type="number"
                      min={1}
                      max={requireStockCheck ? Math.max(1, foundProduct.available_stock) : 999}
                      value={quantity}
                      onChange={(e) => setQuantity(Math.max(1, Number(e.target.value) || 1))}
                      className={inputBaseClass}
                    />
                  </div>

                  <div>
                    <label htmlFor="scanned-price-input" className="block text-xs font-medium text-slate-700 mb-1">
                      Enter Unit Price (₹) <span className="text-red-600">*</span>
                    </label>
                    <input
                      ref={priceInputRef}
                      id="scanned-price-input"
                      type="number"
                      min={0}
                      step="0.01"
                      required
                      placeholder="Enter selling price"
                      value={manualPrice}
                      onChange={(e) => {
                        setManualPrice(e.target.value);
                        if (priceError) setPriceError(null);
                      }}
                      className={inputBaseClass}
                    />
                  </div>

                  <div className="flex flex-col sm:items-end gap-1">
                    <p className="text-xs text-slate-600">
                      Line Total:{' '}
                      <span className="text-sm font-bold text-slate-900">
                        {formatCurrency(Math.max(0, parsedPrice) * Math.max(1, quantity))}
                      </span>
                    </p>
                    <button
                      type="button"
                      onClick={handleConfirmSelected}
                      disabled={requireStockCheck && foundProduct.available_stock <= 0}
                      className="w-full sm:w-auto rounded-lg bg-emerald-600 px-5 py-2.5 text-sm font-semibold text-white hover:bg-emerald-700 disabled:opacity-50"
                    >
                      {actionLabel}
                    </button>
                  </div>
                </div>
                {priceError && (
                  <p role="alert" className="text-xs font-medium text-red-700">
                    {priceError}
                  </p>
                )}
              </div>
            ) : (
              <div className="space-y-4 border-t border-emerald-200/80 pt-3">
                <form onSubmit={handleQuickRestock} className="flex flex-wrap items-end gap-3 rounded-lg bg-white p-3 border border-slate-200">
                  <div className="w-36">
                    <label htmlFor="box-restock-qty" className="block text-xs font-medium text-slate-700 mb-1">
                      Add Box Stock (+Qty)
                    </label>
                    <input
                      id="box-restock-qty"
                      type="number"
                      min={1}
                      required
                      value={restockQty}
                      onChange={(e) => setRestockQty(e.target.value)}
                      className={inputBaseClass}
                    />
                  </div>
                  <button
                    type="submit"
                    disabled={restocking}
                    className="inline-flex items-center gap-1.5 rounded-lg bg-blue-600 px-4 py-2.5 text-xs font-semibold text-white hover:bg-blue-700 disabled:opacity-50"
                  >
                    <Plus className="h-3.5 w-3.5" aria-hidden="true" />
                    {restocking ? 'Updating Stock...' : 'Add Stock'}
                  </button>
                </form>

                <BarcodeQrLabel
                  name={foundProduct.name}
                  sku={foundProduct.sku}
                  partNumber={foundProduct.part_number}
                  qrValue={foundProduct.qr_code || foundProduct.sku}
                  barcodeValue={foundProduct.barcode}
                  sellingPrice={foundProduct.selling_price > 0 ? foundProduct.selling_price : undefined}
                />
              </div>
            )}
          </div>
        )}

        {/* Product Box Not Found -> Register via Box Barcode (NO Price fields) */}
        {notFound && !showAddForm && (
          <div className="rounded-xl border border-amber-200 bg-amber-50 p-4 space-y-3">
            <div className="flex items-start gap-3">
              <AlertCircle className="h-5 w-5 text-amber-600 shrink-0 mt-0.5" aria-hidden="true" />
              <div className="flex-1">
                <h2 className="text-sm font-bold text-amber-900">New Product Box Barcode</h2>
                <p className="mt-0.5 text-xs text-amber-800">
                  No spare part in your garage matches box barcode{' '}
                  <span className="font-mono font-semibold bg-amber-100 px-1.5 py-0.5 rounded">{lastScannedCode}</span>.
                  Add part details from the box (price will be entered manually when generating a bill).
                </p>
              </div>
            </div>
            {allowAddMissing && (
              <div className="flex flex-wrap gap-2">
                <button
                  type="button"
                  onClick={() => setShowAddForm(true)}
                  className="inline-flex items-center gap-1.5 rounded-lg bg-blue-600 px-4 py-2 text-sm font-semibold text-white hover:bg-blue-700"
                >
                  <PackagePlus className="h-4 w-4" aria-hidden="true" />
                  Add Part Details From This Box Barcode
                </button>
              </div>
            )}
          </div>
        )}

        {/* Register Missing Part from Box Barcode (Zero Price Fields) */}
        {showAddForm && (
          <form onSubmit={handleCreateNewProduct} className="rounded-xl border border-slate-200 bg-slate-50 p-4 space-y-4">
            <div className="flex flex-wrap items-center justify-between gap-2 border-b border-slate-200 pb-2">
              <div>
                <h2 className="text-sm font-bold text-slate-900">Add Part Details via Box Barcode</h2>
                <p className="text-xs text-slate-500">No fixed product price is saved — price can be entered manually on each bill.</p>
              </div>
              <span className="inline-flex items-center gap-1.5 rounded-lg bg-blue-50 border border-blue-200 px-2.5 py-1 font-mono text-xs font-bold text-blue-800">
                <Barcode className="h-3.5 w-3.5" aria-hidden="true" />
                {newBarcode}
              </span>
            </div>

            <div className="grid grid-cols-1 gap-3 sm:grid-cols-2">
              <FormField label="Scanned Box Barcode" required>
                {(props) => (
                  <input
                    {...props}
                    type="text"
                    required
                    readOnly
                    value={newBarcode}
                    className={`${inputBaseClass} font-mono bg-slate-100 text-slate-700`}
                  />
                )}
              </FormField>

              <FormField label="Part Name" required>
                {(props) => (
                  <input
                    {...props}
                    type="text"
                    required
                    autoFocus
                    value={newName}
                    onChange={(e) => setNewName(e.target.value)}
                    placeholder="e.g. Castrol Power1 10W-30 1L"
                    className={inputBaseClass}
                  />
                )}
              </FormField>

              <FormField label="Category">
                {(props) => (
                  <select
                    {...props}
                    value={newCategoryId}
                    onChange={(e) => setNewCategoryId(e.target.value)}
                    className={inputBaseClass}
                  >
                    <option value="">Select category</option>
                    {categories.map((c) => (
                      <option key={c.id} value={c.id}>
                        {c.name}
                      </option>
                    ))}
                  </select>
                )}
              </FormField>

              <FormField label="Brand / Manufacturer">
                {(props) => (
                  <input
                    {...props}
                    type="text"
                    value={newBrand}
                    onChange={(e) => setNewBrand(e.target.value)}
                    placeholder="e.g. Honda, Bajaj, Castrol, Bosch"
                    className={inputBaseClass}
                  />
                )}
              </FormField>

              <FormField label="Part Number">
                {(props) => (
                  <input
                    {...props}
                    type="text"
                    value={newPartNo}
                    onChange={(e) => setNewPartNo(e.target.value)}
                    className={`${inputBaseClass} font-mono`}
                  />
                )}
              </FormField>

              <FormField label="Supplier">
                {(props) => (
                  <select
                    {...props}
                    value={newSupplierId}
                    onChange={(e) => setNewSupplierId(e.target.value)}
                    className={inputBaseClass}
                  >
                    <option value="">Optional supplier</option>
                    {suppliers.map((s) => (
                      <option key={s.id} value={s.id}>
                        {s.name}
                      </option>
                    ))}
                  </select>
                )}
              </FormField>

              <FormField label="GST %" required>
                {(props) => (
                  <input
                    {...props}
                    type="number"
                    min={0}
                    max={100}
                    step="0.01"
                    required
                    value={newGst}
                    onChange={(e) => setNewGst(e.target.value)}
                    className={inputBaseClass}
                  />
                )}
              </FormField>

              <div className="grid grid-cols-2 gap-2">
                <FormField label="Opening Stock" required>
                  {(props) => (
                    <input
                      {...props}
                      type="number"
                      min={0}
                      required
                      value={newStock}
                      onChange={(e) => setNewStock(e.target.value)}
                      className={inputBaseClass}
                    />
                  )}
                </FormField>
                <FormField label="Min Stock Alert">
                  {(props) => (
                    <input
                      {...props}
                      type="number"
                      min={0}
                      value={newMinStock}
                      onChange={(e) => setNewMinStock(e.target.value)}
                      className={inputBaseClass}
                    />
                  )}
                </FormField>
              </div>
            </div>

            <FormField label="Description / Box Notes">
              {(props) => (
                <textarea
                  {...props}
                  rows={2}
                  value={newDesc}
                  onChange={(e) => setNewDesc(e.target.value)}
                  className={inputBaseClass}
                />
              )}
            </FormField>

            <div className="flex justify-end gap-2">
              <button
                type="button"
                onClick={() => setShowAddForm(false)}
                className="rounded-lg border border-slate-300 bg-white px-4 py-2 text-sm font-medium text-slate-700 hover:bg-slate-50"
              >
                Cancel
              </button>
              <button
                type="submit"
                disabled={savingNew}
                className="rounded-lg bg-blue-600 px-4 py-2 text-sm font-semibold text-white hover:bg-blue-700 disabled:opacity-50"
              >
                {savingNew ? 'Saving...' : 'Save Part From Barcode'}
              </button>
            </div>
          </form>
        )}
      </div>
    </Modal>
  );
}
