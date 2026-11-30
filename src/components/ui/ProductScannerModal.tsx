import React, { useCallback, useEffect, useRef, useState } from 'react';
import { BrowserMultiFormatReader, type IScannerControls } from '@zxing/browser';
import { BarcodeFormat, DecodeHintType } from '@zxing/library';
import {
  Camera,
  CameraOff,
  CheckCircle2,
  Keyboard,
  PackagePlus,
  QrCode,
  Search,
  AlertCircle,
  Sparkles,
} from 'lucide-react';
import { Modal } from '@/components/ui/Modal';
import { FormField, inputBaseClass } from '@/components/ui/FormField';
import { BarcodeQrLabel } from '@/components/ui/BarcodeQrLabel';
import { StockStatusBadge } from '@/components/ui/StatusBadge';
import { supabase } from '@/lib/supabase';
import {
  findProductByScannedCode,
  generateBarcodeValue,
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
  onProductConfirmed?: (product: Product, quantity: number) => void;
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

  // Add New Product inline state when Product Not Found
  const [showAddForm, setShowAddForm] = useState(false);
  const [categories, setCategories] = useState<ProductCategory[]>([]);
  const [suppliers, setSuppliers] = useState<Supplier[]>([]);
  const [savingNew, setSavingNew] = useState(false);

  const [newName, setNewName] = useState('');
  const [newBrand, setNewBrand] = useState('');
  const [newPartNo, setNewPartNo] = useState('');
  const [newSku, setNewSku] = useState('');
  const [newBarcode, setNewBarcode] = useState('');
  const [newQr, setNewQr] = useState('');
  const [newCategoryId, setNewCategoryId] = useState('');
  const [newSupplierId, setNewSupplierId] = useState('');
  const [newPurchasePrice, setNewPurchasePrice] = useState('0');
  const [newSellingPrice, setNewSellingPrice] = useState('0');
  const [newGst, setNewGst] = useState('18');
  const [newStock, setNewStock] = useState('1');
  const [newMinStock, setNewMinStock] = useState('5');
  const [newDesc, setNewDesc] = useState('');

  const videoRef = useRef<HTMLVideoElement>(null);
  const controlsRef = useRef<IScannerControls | null>(null);
  const lastLookupRef = useRef<{ code: string; ts: number }>({ code: '', ts: 0 });
  const manualInputRef = useRef<HTMLInputElement>(null);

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
    setManualCode('');
  }, []);

  useEffect(() => {
    if (!open) {
      stopCamera();
      resetScanState();
      return;
    }

    // Load categories & suppliers once modal opens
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

      // Debounce identical camera frame reads within 1.8 seconds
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

      try {
        const product = await findProductByScannedCode(code, garageId);
        if (product) {
          setFoundProduct(product);
          setQuantity(1);
          stopCamera();
        } else {
          setNotFound(true);
          stopCamera();
          const generatedSku = generateProductSku();
          setNewSku(generatedSku);
          setNewBarcode(/^\d{8,14}$/.test(code) ? code : generateBarcodeValue());
          setNewQr(code.startsWith('TGP:') ? code : code);
          setNewPartNo(code);
        }
      } catch (err) {
        toast.error('Product lookup failed', extractErrorMessage(err));
      } finally {
        setSearching(false);
      }
    },
    [garageId, stopCamera, toast],
  );

  // USB Barcode Scanner (HID Keyboard Wedge) listener when manual input or modal is open
  useEffect(() => {
    if (!open || showAddForm) return;

    let buffer = '';
    let lastKeyTime = 0;

    const onKeyDown = (e: KeyboardEvent) => {
      if (e.isComposing) return;
      const target = e.target as HTMLElement | null;
      const isTextInput =
        target && (target.tagName === 'INPUT' || target.tagName === 'TEXTAREA' || target.tagName === 'SELECT');

      // If user is typing inside an unrelated form input (like quantity), ignore HID capture
      if (isTextInput && target !== manualInputRef.current) return;
      if (isTextInput && target === manualInputRef.current) return; // handled by form submit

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
  }, [open, showAddForm, handleCodeLookup]);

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
        BarcodeFormat.QR_CODE,
        BarcodeFormat.CODE_128,
        BarcodeFormat.CODE_39,
        BarcodeFormat.EAN_13,
        BarcodeFormat.EAN_8,
        BarcodeFormat.UPC_A,
        BarcodeFormat.UPC_E,
        BarcodeFormat.ITF,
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
          ? `Camera unavailable: ${err.message}. Use USB scanner or Manual Code Entry below.`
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
    onProductConfirmed?.(foundProduct, safeQty);
    onClose();
  };

  const handleCreateNewProduct = async (e: React.FormEvent) => {
    e.preventDefault();
    if (!newName.trim() || !newSku.trim()) {
      toast.error('Missing fields', 'Product name and SKU are required.');
      return;
    }

    setSavingNew(true);
    try {
      const payload = {
        garage_id: garageId,
        name: newName.trim(),
        category_id: newCategoryId || null,
        brand: newBrand.trim(),
        part_number: newPartNo.trim() || null,
        sku: newSku.trim().toUpperCase(),
        barcode: newBarcode.trim() || null,
        qr_code: newQr.trim() || generateQrCodeValue(newSku),
        purchase_price: Math.max(0, Number(newPurchasePrice) || 0),
        selling_price: Math.max(0, Number(newSellingPrice) || 0),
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

      if (error || !data) throw error || new Error('Failed to create product.');

      const created = data as Product;
      await logActivity({
        action: 'Product Added via Scanner',
        entityType: 'product',
        entityId: created.id,
        entityLabel: `${created.name} (${created.sku})`,
      });

      toast.success('Product saved', `${created.name} added to inventory with QR/Barcode.`);
      setFoundProduct(created);
      setNotFound(false);
      setShowAddForm(false);
      setQuantity(1);
    } catch (err) {
      toast.error('Failed to save product', extractErrorMessage(err));
    } finally {
      setSavingNew(false);
    }
  };

  return (
    <Modal
      open={open}
      onClose={onClose}
      title="QR Code & Barcode Product Scanner"
      subtitle="Scan using device camera, USB barcode scanner, or enter product code manually."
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
              Camera Scan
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
              USB / Manual Entry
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
              <QrCode className="h-4 w-4" aria-hidden="true" />
              Scan Another Code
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
                <div className="pointer-events-none absolute inset-0 flex items-center justify-center">
                  <div className="h-44 w-64 rounded-xl border-2 border-blue-400/90 shadow-[0_0_0_9999px_rgba(15,23,42,0.45)]" />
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

        {/* Always-available USB Scanner & Manual Code Entry Bar */}
        {!showAddForm && (
          <form onSubmit={handleManualSubmit} className="flex flex-col gap-2 sm:flex-row sm:items-end">
            <div className="flex-1">
              <label htmlFor="manual-barcode-input" className="block text-xs font-medium text-slate-600 mb-1">
                USB Barcode Scanner / Manual Code (QR, Barcode, SKU, or Part Number)
              </label>
              <input
                ref={manualInputRef}
                id="manual-barcode-input"
                type="text"
                value={manualCode}
                onChange={(e) => setManualCode(e.target.value)}
                placeholder="Focus here for USB scanner or enter code (e.g. TGP:SKU-..., 890...)"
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
              {searching ? 'Searching...' : 'Lookup Code'}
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
                    Brand: <span className="font-medium text-slate-800">{foundProduct.brand || '—'}</span> • Part No:{' '}
                    <span className="font-mono">{foundProduct.part_number || '—'}</span> • SKU:{' '}
                    <span className="font-mono">{foundProduct.sku}</span>
                  </p>
                  {foundProduct.description && (
                    <p className="mt-1 text-xs text-slate-600">{foundProduct.description}</p>
                  )}
                </div>
              </div>
              <div className="text-right shrink-0">
                <p className="text-lg font-bold text-slate-900">{formatCurrency(foundProduct.selling_price)}</p>
                <p className="text-xs text-slate-500">GST: {foundProduct.gst_percentage}%</p>
              </div>
            </div>

            {onProductConfirmed ? (
              <div className="flex flex-col gap-3 border-t border-emerald-200/80 pt-3 sm:flex-row sm:items-end sm:justify-between">
                <div className="w-full sm:w-40">
                  <label htmlFor="scanned-qty-input" className="block text-xs font-medium text-slate-700 mb-1">
                    Required Quantity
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
                <div className="flex items-center gap-2">
                  <p className="text-sm font-semibold text-slate-800 mr-2">
                    Line Total: {formatCurrency(foundProduct.selling_price * Math.max(1, quantity))}
                  </p>
                  <button
                    type="button"
                    onClick={handleConfirmSelected}
                    disabled={requireStockCheck && foundProduct.available_stock <= 0}
                    className="rounded-lg bg-emerald-600 px-5 py-2.5 text-sm font-semibold text-white hover:bg-emerald-700 disabled:opacity-50"
                  >
                    {actionLabel}
                  </button>
                </div>
              </div>
            ) : (
              <BarcodeQrLabel
                name={foundProduct.name}
                sku={foundProduct.sku}
                partNumber={foundProduct.part_number}
                qrValue={foundProduct.qr_code || foundProduct.sku}
                barcodeValue={foundProduct.barcode}
                sellingPrice={foundProduct.selling_price}
              />
            )}
          </div>
        )}

        {/* Product Not Found Banner */}
        {notFound && !showAddForm && (
          <div className="rounded-xl border border-amber-200 bg-amber-50 p-4 space-y-3">
            <div className="flex items-start gap-3">
              <AlertCircle className="h-5 w-5 text-amber-600 shrink-0 mt-0.5" aria-hidden="true" />
              <div className="flex-1">
                <h2 className="text-sm font-bold text-amber-900">Product Not Found</h2>
                <p className="mt-0.5 text-xs text-amber-800">
                  No spare part in inventory matched scanned code{' '}
                  <span className="font-mono font-semibold bg-amber-100 px-1.5 py-0.5 rounded">{lastScannedCode}</span>.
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
                  Add New Product &amp; Generate QR/Barcode
                </button>
              </div>
            )}
          </div>
        )}

        {/* Inline Add New Product Form when Not Found */}
        {showAddForm && (
          <form onSubmit={handleCreateNewProduct} className="rounded-xl border border-slate-200 bg-slate-50 p-4 space-y-4">
            <div className="flex items-center justify-between border-b border-slate-200 pb-2">
              <h2 className="text-sm font-bold text-slate-900">Register Missing Spare Part</h2>
              <button
                type="button"
                onClick={() => {
                  const sku = generateProductSku();
                  setNewSku(sku);
                  setNewBarcode(generateBarcodeValue());
                  setNewQr(generateQrCodeValue(sku));
                }}
                className="inline-flex items-center gap-1 text-xs font-medium text-blue-700 hover:text-blue-800"
              >
                <Sparkles className="h-3.5 w-3.5" aria-hidden="true" />
                Auto-Generate Codes
              </button>
            </div>

            <div className="grid grid-cols-1 gap-3 sm:grid-cols-2">
              <FormField label="Product Name" required>
                {(props) => (
                  <input
                    {...props}
                    type="text"
                    required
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

              <FormField label="Brand">
                {(props) => (
                  <input
                    {...props}
                    type="text"
                    value={newBrand}
                    onChange={(e) => setNewBrand(e.target.value)}
                    placeholder="e.g. Honda, Bajaj, Castrol"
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
                    className={inputBaseClass}
                  />
                )}
              </FormField>

              <FormField label="SKU" required>
                {(props) => (
                  <input
                    {...props}
                    type="text"
                    required
                    value={newSku}
                    onChange={(e) => setNewSku(e.target.value)}
                    className={`${inputBaseClass} font-mono`}
                  />
                )}
              </FormField>

              <FormField label="Barcode Value">
                {(props) => (
                  <input
                    {...props}
                    type="text"
                    value={newBarcode}
                    onChange={(e) => setNewBarcode(e.target.value)}
                    className={`${inputBaseClass} font-mono`}
                  />
                )}
              </FormField>

              <FormField label="QR Code Value">
                {(props) => (
                  <input
                    {...props}
                    type="text"
                    value={newQr}
                    onChange={(e) => setNewQr(e.target.value)}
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

              <FormField label="Purchase Price (₹)" required>
                {(props) => (
                  <input
                    {...props}
                    type="number"
                    min={0}
                    step="0.01"
                    required
                    value={newPurchasePrice}
                    onChange={(e) => setNewPurchasePrice(e.target.value)}
                    className={inputBaseClass}
                  />
                )}
              </FormField>

              <FormField label="Selling Price (₹)" required>
                {(props) => (
                  <input
                    {...props}
                    type="number"
                    min={0}
                    step="0.01"
                    required
                    value={newSellingPrice}
                    onChange={(e) => setNewSellingPrice(e.target.value)}
                    className={inputBaseClass}
                  />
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

            <FormField label="Description">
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
                {savingNew ? 'Saving...' : 'Save Product & Generate QR'}
              </button>
            </div>
          </form>
        )}
      </div>
    </Modal>
  );
}
