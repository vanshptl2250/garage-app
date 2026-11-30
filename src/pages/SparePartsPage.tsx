import React, { useCallback, useEffect, useState } from 'react';
import {
  Plus,
  Search,
  QrCode,
  Edit2,
  Trash2,
  ArrowUpDown,
  History,
  AlertTriangle,
  Sparkles,
  Upload,
} from 'lucide-react';
import { supabase } from '@/lib/supabase';
import { useAuth } from '@/context/AuthContext';
import { useGarage } from '@/context/GarageContext';
import { useToast } from '@/context/ToastContext';
import { canDeleteOperationalRecord, canManageInventory } from '@/lib/permissions';
import { extractErrorMessage, formatCurrency, formatDateTime } from '@/lib/formatters';
import { generateBarcodeValue, generateProductSku, generateQrCodeValue } from '@/lib/scanner';
import { logActivity } from '@/lib/audit';
import { DataTable, type TableColumn } from '@/components/ui/DataTable';
import { Modal } from '@/components/ui/Modal';
import { ConfirmDialog } from '@/components/ui/ConfirmDialog';
import { FormField, inputBaseClass } from '@/components/ui/FormField';
import { StockStatusBadge } from '@/components/ui/StatusBadge';
import { BarcodeQrLabel } from '@/components/ui/BarcodeQrLabel';
import { ProductScannerModal } from '@/components/ui/ProductScannerModal';
import type { Product, ProductCategory, StockTransaction, Supplier } from '@/types/database';

export function SparePartsPage() {
  const { user, role } = useAuth();
  const { settings, garageId } = useGarage();
  const toast = useToast();
  const canEdit = canManageInventory(role);
  const canDelete = canDeleteOperationalRecord(role);
  const currency = settings?.currency || 'INR';
  const dateFmt = settings?.date_format || 'DD/MM/YYYY';

  const [products, setProducts] = useState<Product[]>([]);
  const [categories, setCategories] = useState<ProductCategory[]>([]);
  const [suppliers, setSuppliers] = useState<Supplier[]>([]);
  const [loading, setLoading] = useState(true);
  const [search, setSearch] = useState('');
  const [categoryFilter, setCategoryFilter] = useState('');
  const [lowStockOnly, setLowStockOnly] = useState(false);

  // Add/Edit Product Modal
  const [formOpen, setFormOpen] = useState(false);
  const [editing, setEditing] = useState<Product | null>(null);
  const [saving, setSaving] = useState(false);
  const [uploadingImage, setUploadingImage] = useState(false);

  const [name, setName] = useState('');
  const [categoryId, setCategoryId] = useState('');
  const [brand, setBrand] = useState('');
  const [manufacturer, setManufacturer] = useState('');
  const [partNumber, setPartNumber] = useState('');
  const [sku, setSku] = useState('');
  const [barcode, setBarcode] = useState('');
  const [qrCode, setQrCode] = useState('');
  const [purchasePrice, setPurchasePrice] = useState('0');
  const [sellingPrice, setSellingPrice] = useState('0');
  const [gstPct, setGstPct] = useState('18');
  const [openingStock, setOpeningStock] = useState('0');
  const [minStock, setMinStock] = useState('5');
  const [supplierId, setSupplierId] = useState('');
  const [description, setDescription] = useState('');
  const [imageUrl, setImageUrl] = useState('');
  const [imagePath, setImagePath] = useState('');

  // Scanner Modal
  const [scannerOpen, setScannerOpen] = useState(false);

  // QR/Barcode Sticker Modal
  const [labelProduct, setLabelProduct] = useState<Product | null>(null);

  // Stock Adjustment / Purchase Entry Modal
  const [stockModalProduct, setStockModalProduct] = useState<Product | null>(null);
  const [txType, setTxType] = useState<'purchase' | 'adjustment_in' | 'adjustment_out'>('purchase');
  const [txQty, setTxQty] = useState('1');
  const [txCost, setTxCost] = useState('');
  const [txSupplierId, setTxSupplierId] = useState('');
  const [txNotes, setTxNotes] = useState('');
  const [adjustingStock, setAdjustingStock] = useState(false);

  // Stock Ledger History Modal
  const [historyProduct, setHistoryProduct] = useState<Product | null>(null);
  const [transactions, setTransactions] = useState<StockTransaction[]>([]);
  const [loadingHistory, setLoadingHistory] = useState(false);

  // Delete Confirmation
  const [deleteTarget, setDeleteTarget] = useState<Product | null>(null);
  const [deleting, setDeleting] = useState(false);

  const fetchInventory = useCallback(async () => {
    if (!garageId) {
      setLoading(false);
      return;
    }
    setLoading(true);
    try {
      let query = supabase
        .from('products')
        .select('*, category:product_categories(id, name), supplier:suppliers(id, name, mobile_number)')
        .eq('garage_id', garageId)
        .order('created_at', { ascending: false });

      if (categoryFilter) {
        query = query.eq('category_id', categoryFilter);
      }
      if (search.trim()) {
        const s = search.trim();
        query = query.or(
          `name.ilike.%${s}%,sku.ilike.%${s}%,part_number.ilike.%${s}%,barcode.ilike.%${s}%,brand.ilike.%${s}%`,
        );
      }

      const [prodRes, catRes, supRes] = await Promise.all([
        query,
        supabase.from('product_categories').select('*').order('sort_order'),
        supabase.from('suppliers').select('*').eq('garage_id', garageId).eq('is_active', true).order('name'),
      ]);

      if (prodRes.error) throw prodRes.error;
      let list = (prodRes.data ?? []) as Product[];
      if (lowStockOnly) {
        list = list.filter((p) => p.available_stock <= p.minimum_stock);
      }
      setProducts(list);
      setCategories((catRes.data ?? []) as ProductCategory[]);
      setSuppliers((supRes.data ?? []) as Supplier[]);
    } catch (err) {
      toast.error('Failed to load inventory', extractErrorMessage(err));
    } finally {
      setLoading(false);
    }
  }, [garageId, categoryFilter, search, lowStockOnly, toast]);

  useEffect(() => {
    fetchInventory();
  }, [fetchInventory]);

  const openCreateModal = () => {
    const newSku = generateProductSku();
    setEditing(null);
    setName('');
    setCategoryId(categories[0]?.id ?? '');
    setBrand('');
    setManufacturer('');
    setPartNumber('');
    setSku(newSku);
    setBarcode(generateBarcodeValue());
    setQrCode(generateQrCodeValue(newSku));
    setPurchasePrice('0');
    setSellingPrice('0');
    setGstPct(String(settings?.default_parts_gst ?? 18));
    setOpeningStock('0');
    setMinStock('5');
    setSupplierId('');
    setDescription('');
    setImageUrl('');
    setImagePath('');
    setFormOpen(true);
  };

  const openEditModal = (p: Product) => {
    setEditing(p);
    setName(p.name);
    setCategoryId(p.category_id ?? '');
    setBrand(p.brand);
    setManufacturer(p.manufacturer ?? '');
    setPartNumber(p.part_number ?? '');
    setSku(p.sku);
    setBarcode(p.barcode ?? '');
    setQrCode(p.qr_code ?? '');
    setPurchasePrice(String(p.purchase_price));
    setSellingPrice(String(p.selling_price));
    setGstPct(String(p.gst_percentage));
    setOpeningStock(String(p.available_stock));
    setMinStock(String(p.minimum_stock));
    setSupplierId(p.supplier_id ?? '');
    setDescription(p.description ?? '');
    setImageUrl(p.image_url ?? '');
    setImagePath(p.image_path ?? '');
    setFormOpen(true);
  };

  const handleImageUpload = async (e: React.ChangeEvent<HTMLInputElement>) => {
    const file = e.target.files?.[0];
    if (!file) return;
    setUploadingImage(true);
    try {
      const ext = file.name.split('.').pop() || 'png';
      const path = `parts/${Date.now()}-${Math.random().toString(36).slice(2, 7)}.${ext}`;
      const { error: uploadErr } = await supabase.storage.from('product-images').upload(path, file, {
        upsert: true,
      });
      if (uploadErr) throw uploadErr;
      const { data: urlData } = supabase.storage.from('product-images').getPublicUrl(path);
      setImagePath(path);
      setImageUrl(urlData.publicUrl);
      toast.success('Image uploaded', 'Product photo attached.');
    } catch (err) {
      toast.error('Image upload failed', extractErrorMessage(err));
    } finally {
      setUploadingImage(false);
    }
  };

  const handleSaveProduct = async (e: React.FormEvent) => {
    e.preventDefault();
    setSaving(true);
    try {
      const basePayload = {
        name: name.trim(),
        category_id: categoryId || null,
        brand: brand.trim(),
        manufacturer: manufacturer.trim() || null,
        part_number: partNumber.trim() || null,
        sku: sku.trim().toUpperCase(),
        barcode: barcode.trim() || null,
        qr_code: qrCode.trim() || generateQrCodeValue(sku),
        purchase_price: Math.max(0, Number(purchasePrice) || 0),
        selling_price: Math.max(0, Number(sellingPrice) || 0),
        gst_percentage: Math.min(100, Math.max(0, Number(gstPct) || 0)),
        minimum_stock: Math.max(0, Math.floor(Number(minStock) || 0)),
        supplier_id: supplierId || null,
        description: description.trim() || null,
        image_url: imageUrl || null,
        image_path: imagePath || null,
      };

      if (editing) {
        const { error } = await supabase.from('products').update(basePayload).eq('id', editing.id);
        if (error) throw error;
        await logActivity({
          action: 'Product Updated',
          entityType: 'product',
          entityId: editing.id,
          entityLabel: `${basePayload.name} (${basePayload.sku})`,
        });
        toast.success('Product updated', `${basePayload.name} saved.`);
      } else {
        const { data, error } = await supabase
          .from('products')
          .insert({
            ...basePayload,
            garage_id: garageId,
            available_stock: Math.max(0, Math.floor(Number(openingStock) || 0)),
            created_by: user?.id ?? null,
          })
          .select('*')
          .single();
        if (error || !data) throw error || new Error('Insert failed.');
        await logActivity({
          action: 'Product Created',
          entityType: 'product',
          entityId: data.id,
          entityLabel: `${basePayload.name} (${basePayload.sku})`,
        });
        toast.success('Product added', `${basePayload.name} added to inventory.`);
      }
      setFormOpen(false);
      fetchInventory();
    } catch (err) {
      toast.error('Failed to save product', extractErrorMessage(err));
    } finally {
      setSaving(false);
    }
  };

  const openStockModal = (p: Product) => {
    setStockModalProduct(p);
    setTxType('purchase');
    setTxQty('1');
    setTxCost(String(p.purchase_price));
    setTxSupplierId(p.supplier_id ?? '');
    setTxNotes('');
  };

  const handleAdjustStock = async (e: React.FormEvent) => {
    e.preventDefault();
    if (!stockModalProduct) return;
    const qty = Math.floor(Number(txQty) || 0);
    if (qty <= 0) {
      toast.error('Invalid quantity', 'Enter a quantity greater than 0.');
      return;
    }

    setAdjustingStock(true);
    try {
      const signedDelta = txType === 'adjustment_out' ? -qty : qty;
      const { error } = await supabase.rpc('adjust_product_stock', {
        p_product_id: stockModalProduct.id,
        p_transaction_type: txType,
        p_quantity_change: signedDelta,
        p_unit_cost: txCost ? Number(txCost) : null,
        p_supplier_id: txSupplierId || null,
        p_notes: txNotes.trim() || null,
      });
      if (error) throw error;
      toast.success('Stock updated', `${stockModalProduct.name} stock adjusted by ${signedDelta > 0 ? `+${signedDelta}` : signedDelta}.`);
      setStockModalProduct(null);
      fetchInventory();
    } catch (err) {
      toast.error('Stock adjustment failed', extractErrorMessage(err));
    } finally {
      setAdjustingStock(false);
    }
  };

  const openHistoryModal = async (p: Product) => {
    setHistoryProduct(p);
    setLoadingHistory(true);
    try {
      const { data, error } = await supabase
        .from('stock_transactions')
        .select('*, supplier:suppliers(name)')
        .eq('product_id', p.id)
        .order('created_at', { ascending: false })
        .limit(50);
      if (error) throw error;
      setTransactions((data ?? []) as StockTransaction[]);
    } catch (err) {
      toast.error('Failed to load stock history', extractErrorMessage(err));
    } finally {
      setLoadingHistory(false);
    }
  };

  const handleDeleteProduct = async () => {
    if (!deleteTarget) return;
    if (deleteTarget.available_stock > 0) {
      toast.error('Cannot delete product with stock', 'Adjust stock to 0 before deleting this spare part.');
      setDeleteTarget(null);
      return;
    }
    setDeleting(true);
    try {
      const { error } = await supabase.from('products').delete().eq('id', deleteTarget.id);
      if (error) throw error;
      await logActivity({
        action: 'Product Deleted',
        entityType: 'product',
        entityId: deleteTarget.id,
        entityLabel: `${deleteTarget.name} (${deleteTarget.sku})`,
      });
      toast.success('Product deleted', `${deleteTarget.name} removed.`);
      setDeleteTarget(null);
      fetchInventory();
    } catch (err) {
      toast.error('Cannot delete product', extractErrorMessage(err));
    } finally {
      setDeleting(false);
    }
  };

  const lowStockCount = products.filter((p) => p.available_stock <= p.minimum_stock).length;

  const columns: TableColumn<Product>[] = [
    {
      key: 'product',
      header: 'Spare Part',
      render: (p) => (
        <div className="flex items-center gap-3">
          {p.image_url ? (
            <img src={p.image_url} alt={p.name} className="h-10 w-10 rounded-lg border border-slate-200 object-cover shrink-0" />
          ) : (
            <div className="flex h-10 w-10 shrink-0 items-center justify-center rounded-lg bg-slate-100 text-slate-500 text-xs font-bold">
              {p.name.slice(0, 2).toUpperCase()}
            </div>
          )}
          <div className="min-w-0">
            <p className="font-semibold text-slate-900 truncate">{p.name}</p>
            <p className="text-xs text-slate-500">
              {p.brand || 'Generic'} • SKU: <span className="font-mono">{p.sku}</span>
              {p.part_number ? ` • #${p.part_number}` : ''}
            </p>
          </div>
        </div>
      ),
    },
    {
      key: 'category',
      header: 'Category',
      render: (p) => p.category?.name || 'Uncategorized',
    },
    {
      key: 'price',
      header: 'Price / GST',
      align: 'right',
      render: (p) => (
        <div>
          <p className="font-semibold text-slate-900">{formatCurrency(p.selling_price, currency)}</p>
          <p className="text-[11px] text-slate-500">
            Buy: {formatCurrency(p.purchase_price, currency)} • GST {p.gst_percentage}%
          </p>
        </div>
      ),
    },
    {
      key: 'stock',
      header: 'Stock',
      render: (p) => (
        <div>
          <StockStatusBadge available={p.available_stock} minimum={p.minimum_stock} />
          <p className="mt-0.5 text-[11px] text-slate-500">Min alert: {p.minimum_stock}</p>
        </div>
      ),
    },
    {
      key: 'actions',
      header: 'Actions',
      align: 'right',
      render: (p) => (
        <div className="inline-flex items-center gap-1">
          <button
            type="button"
            onClick={() => setLabelProduct(p)}
            title="QR & Barcode Sticker"
            aria-label={`View QR and barcode for ${p.name}`}
            className="rounded-lg border border-slate-200 p-1.5 text-slate-600 hover:bg-slate-50"
          >
            <QrCode className="h-3.5 w-3.5" aria-hidden="true" />
          </button>
          <button
            type="button"
            onClick={() => openHistoryModal(p)}
            aria-label={`View stock ledger for ${p.name}`}
            className="rounded-lg border border-slate-200 p-1.5 text-slate-600 hover:bg-slate-50"
          >
            <History className="h-3.5 w-3.5" aria-hidden="true" />
          </button>
          {canEdit && (
            <>
              <button
                type="button"
                onClick={() => openStockModal(p)}
                aria-label={`Adjust stock for ${p.name}`}
                className="rounded-lg border border-blue-200 bg-blue-50 px-2 py-1 text-xs font-medium text-blue-700 hover:bg-blue-100 inline-flex items-center gap-1"
              >
                <ArrowUpDown className="h-3 w-3" aria-hidden="true" />
                Stock
              </button>
              <button
                type="button"
                onClick={() => openEditModal(p)}
                aria-label={`Edit ${p.name}`}
                className="rounded-lg border border-slate-200 p-1.5 text-slate-600 hover:bg-slate-50"
              >
                <Edit2 className="h-3.5 w-3.5" aria-hidden="true" />
              </button>
            </>
          )}
          {canDelete && (
            <button
              type="button"
              onClick={() => setDeleteTarget(p)}
              aria-label={`Delete ${p.name}`}
              className="rounded-lg border border-red-200 p-1.5 text-red-600 hover:bg-red-50"
            >
              <Trash2 className="h-3.5 w-3.5" aria-hidden="true" />
            </button>
          )}
        </div>
      ),
    },
  ];

  return (
    <div className="space-y-5">
      <div className="flex flex-col gap-3 sm:flex-row sm:items-center sm:justify-between">
        <div>
          <h1 className="text-2xl font-bold text-slate-900">Spare Parts &amp; Inventory</h1>
          <p className="text-sm text-slate-500">
            Track parts, purchase/selling prices, GST slabs, QR/barcodes, and transactional stock movements.
          </p>
        </div>
        <div className="flex flex-wrap gap-2">
          <button
            type="button"
            onClick={() => setScannerOpen(true)}
            className="inline-flex items-center gap-1.5 rounded-lg border border-slate-300 bg-white px-3.5 py-2.5 text-sm font-medium text-slate-700 hover:bg-slate-50"
          >
            <QrCode className="h-4 w-4 text-blue-600" aria-hidden="true" />
            Scan Product
          </button>
          <button
            type="button"
            onClick={openCreateModal}
            className="inline-flex items-center gap-1.5 rounded-lg bg-blue-600 px-4 py-2.5 text-sm font-semibold text-white hover:bg-blue-700"
          >
            <Plus className="h-4 w-4" aria-hidden="true" />
            Add Spare Part
          </button>
        </div>
      </div>

      {lowStockCount > 0 && !lowStockOnly && (
        <div className="flex flex-wrap items-center justify-between gap-2 rounded-xl border border-amber-200 bg-amber-50 px-4 py-3 text-sm text-amber-900">
          <div className="flex items-center gap-2">
            <AlertTriangle className="h-4 w-4 text-amber-600 shrink-0" aria-hidden="true" />
            <span>
              <strong>{lowStockCount}</strong> spare part(s) are at or below minimum stock alert level.
            </span>
          </div>
          <button
            type="button"
            onClick={() => setLowStockOnly(true)}
            className="text-xs font-semibold text-amber-900 underline hover:text-amber-700"
          >
            Filter low-stock items
          </button>
        </div>
      )}

      {/* Search & Filters */}
      <search className="flex flex-col gap-3 sm:flex-row sm:items-center">
        <div className="relative flex-1 max-w-md">
          <Search className="pointer-events-none absolute left-3 top-1/2 h-4 w-4 -translate-y-1/2 text-slate-400" aria-hidden="true" />
          <input
            type="search"
            aria-label="Search spare parts"
            value={search}
            onChange={(e) => setSearch(e.target.value)}
            placeholder="Search by name, SKU, barcode, part number, brand..."
            className="w-full rounded-lg border border-slate-300 bg-white pl-9 pr-3 py-2 text-sm text-slate-900 focus:border-blue-600 focus:outline-none"
          />
        </div>
        <select
          aria-label="Filter by category"
          value={categoryFilter}
          onChange={(e) => setCategoryFilter(e.target.value)}
          className="rounded-lg border border-slate-300 bg-white px-3 py-2 text-sm text-slate-700"
        >
          <option value="">All Categories</option>
          {categories.map((c) => (
            <option key={c.id} value={c.id}>
              {c.name}
            </option>
          ))}
        </select>
        <label className="inline-flex items-center gap-2 text-sm text-slate-700 cursor-pointer">
          <input
            type="checkbox"
            checked={lowStockOnly}
            onChange={(e) => setLowStockOnly(e.target.checked)}
            className="h-4 w-4 rounded border-slate-300 text-blue-600"
          />
          <span>Low-stock only</span>
        </label>
      </search>

      <DataTable
        caption="Spare Parts Inventory"
        columns={columns}
        data={products}
        rowKey={(p) => p.id}
        loading={loading}
        emptyTitle="No spare parts match your filter"
        emptyDescription="Add spare parts manually or scan a product barcode/QR code."
      />

      {/* Add / Edit Product Modal */}
      <Modal
        open={formOpen}
        onClose={() => setFormOpen(false)}
        title={editing ? `Edit Spare Part (${editing.product_code})` : 'Add Spare Part'}
        maxWidthClass="max-w-3xl"
      >
        <form onSubmit={handleSaveProduct} className="space-y-4">
          <div className="flex flex-wrap items-center justify-between gap-2 rounded-lg bg-slate-50 px-3 py-2 border border-slate-200">
            <span className="text-xs text-slate-600">Need quick SKU, barcode, and QR values?</span>
            <div className="flex gap-2">
              <button
                type="button"
                onClick={() => {
                  setFormOpen(false);
                  setScannerOpen(true);
                }}
                className="inline-flex items-center gap-1 rounded-md border border-slate-300 bg-white px-2.5 py-1 text-xs font-medium text-slate-700 hover:bg-slate-50"
              >
                <QrCode className="h-3.5 w-3.5 text-blue-600" aria-hidden="true" />
                Scan Product
              </button>
              <button
                type="button"
                onClick={() => {
                  const newSku = generateProductSku();
                  setSku(newSku);
                  setBarcode(generateBarcodeValue());
                  setQrCode(generateQrCodeValue(newSku));
                }}
                className="inline-flex items-center gap-1 rounded-md bg-blue-50 px-2.5 py-1 text-xs font-semibold text-blue-700 hover:bg-blue-100"
              >
                <Sparkles className="h-3.5 w-3.5" aria-hidden="true" />
                Generate QR &amp; Barcode
              </button>
            </div>
          </div>

          <div className="grid grid-cols-1 gap-4 sm:grid-cols-2">
            <FormField label="Product Name" required>
              {(props) => (
                <input {...props} required value={name} onChange={(e) => setName(e.target.value)} className={inputBaseClass} />
              )}
            </FormField>
            <FormField label="Part Category">
              {(props) => (
                <select {...props} value={categoryId} onChange={(e) => setCategoryId(e.target.value)} className={inputBaseClass}>
                  <option value="">Select category...</option>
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
                <input {...props} value={brand} onChange={(e) => setBrand(e.target.value)} className={inputBaseClass} />
              )}
            </FormField>
            <FormField label="Manufacturer">
              {(props) => (
                <input {...props} value={manufacturer} onChange={(e) => setManufacturer(e.target.value)} className={inputBaseClass} />
              )}
            </FormField>
            <FormField label="Part Number">
              {(props) => (
                <input {...props} value={partNumber} onChange={(e) => setPartNumber(e.target.value)} className={inputBaseClass} />
              )}
            </FormField>
            <FormField label="SKU" required>
              {(props) => (
                <input {...props} required value={sku} onChange={(e) => setSku(e.target.value.toUpperCase())} className={`${inputBaseClass} font-mono`} />
              )}
            </FormField>
            <FormField label="Barcode">
              {(props) => (
                <input {...props} value={barcode} onChange={(e) => setBarcode(e.target.value)} className={`${inputBaseClass} font-mono`} />
              )}
            </FormField>
            <FormField label="QR Code">
              {(props) => (
                <input {...props} value={qrCode} onChange={(e) => setQrCode(e.target.value)} className={`${inputBaseClass} font-mono`} />
              )}
            </FormField>
            <FormField label="Purchase Price (₹)" required>
              {(props) => (
                <input {...props} type="number" min={0} step="0.01" required value={purchasePrice} onChange={(e) => setPurchasePrice(e.target.value)} className={inputBaseClass} />
              )}
            </FormField>
            <FormField label="Selling Price (₹)" required>
              {(props) => (
                <input {...props} type="number" min={0} step="0.01" required value={sellingPrice} onChange={(e) => setSellingPrice(e.target.value)} className={inputBaseClass} />
              )}
            </FormField>
            <FormField label="GST %" required>
              {(props) => (
                <input {...props} type="number" min={0} max={100} step="0.01" required value={gstPct} onChange={(e) => setGstPct(e.target.value)} className={inputBaseClass} />
              )}
            </FormField>
            <FormField label="Supplier">
              {(props) => (
                <select {...props} value={supplierId} onChange={(e) => setSupplierId(e.target.value)} className={inputBaseClass}>
                  <option value="">Optional supplier...</option>
                  {suppliers.map((s) => (
                    <option key={s.id} value={s.id}>
                      {s.name}
                    </option>
                  ))}
                </select>
              )}
            </FormField>
            {!editing && (
              <FormField label="Opening Stock" required>
                {(props) => (
                  <input {...props} type="number" min={0} required value={openingStock} onChange={(e) => setOpeningStock(e.target.value)} className={inputBaseClass} />
                )}
              </FormField>
            )}
            <FormField label="Minimum Stock Alert Quantity" required>
              {(props) => (
                <input {...props} type="number" min={0} required value={minStock} onChange={(e) => setMinStock(e.target.value)} className={inputBaseClass} />
              )}
            </FormField>
          </div>

          <FormField label="Product Image">
            {(props) => (
              <div className="flex items-center gap-3">
                {imageUrl && <img src={imageUrl} alt="Product preview" className="h-12 w-12 rounded-lg object-cover border" />}
                <label className="inline-flex cursor-pointer items-center gap-2 rounded-lg border border-slate-300 bg-white px-3 py-2 text-xs font-medium text-slate-700 hover:bg-slate-50">
                  <Upload className="h-4 w-4" aria-hidden="true" />
                  <span>{uploadingImage ? 'Uploading...' : 'Upload Image'}</span>
                  <input {...props} type="file" accept="image/*" onChange={handleImageUpload} className="visually-hidden" />
                </label>
              </div>
            )}
          </FormField>

          <FormField label="Description">
            {(props) => (
              <textarea {...props} rows={2} value={description} onChange={(e) => setDescription(e.target.value)} className={inputBaseClass} />
            )}
          </FormField>

          <div className="flex justify-end gap-2 pt-2">
            <button
              type="button"
              onClick={() => setFormOpen(false)}
              className="rounded-lg border border-slate-300 bg-white px-4 py-2 text-sm font-medium text-slate-700 hover:bg-slate-50"
            >
              Cancel
            </button>
            <button
              type="submit"
              disabled={saving || uploadingImage}
              className="rounded-lg bg-blue-600 px-4 py-2 text-sm font-semibold text-white hover:bg-blue-700 disabled:opacity-50"
            >
              {saving ? 'Saving...' : editing ? 'Update Product' : 'Save Product'}
            </button>
          </div>
        </form>
      </Modal>

      {/* QR & Barcode Sticker Modal */}
      <Modal
        open={Boolean(labelProduct)}
        onClose={() => setLabelProduct(null)}
        title="Product QR Code & Barcode"
        subtitle="Download or print labels for spare-part bins and packaging."
      >
        {labelProduct && (
          <BarcodeQrLabel
            name={labelProduct.name}
            sku={labelProduct.sku}
            partNumber={labelProduct.part_number}
            qrValue={labelProduct.qr_code || labelProduct.sku}
            barcodeValue={labelProduct.barcode}
            sellingPrice={labelProduct.selling_price}
          />
        )}
      </Modal>

      {/* Stock Adjustment / Purchase Entry Modal */}
      <Modal
        open={Boolean(stockModalProduct)}
        onClose={() => setStockModalProduct(null)}
        title={stockModalProduct ? `Adjust Stock: ${stockModalProduct.name}` : 'Stock Adjustment'}
        subtitle={stockModalProduct ? `Current Stock: ${stockModalProduct.available_stock} units` : undefined}
        maxWidthClass="max-w-lg"
      >
        <form onSubmit={handleAdjustStock} className="space-y-4">
          <FormField label="Transaction Type" required>
            {(props) => (
              <select
                {...props}
                value={txType}
                onChange={(e) => setTxType(e.target.value as 'purchase' | 'adjustment_in' | 'adjustment_out')}
                className={inputBaseClass}
              >
                <option value="purchase">Stock Purchase / Restock (+)</option>
                <option value="adjustment_in">Manual Adjustment In (+)</option>
                <option value="adjustment_out">Manual Adjustment Out (-)</option>
              </select>
            )}
          </FormField>

          <div className="grid grid-cols-2 gap-3">
            <FormField label="Quantity" required>
              {(props) => (
                <input {...props} type="number" min={1} required value={txQty} onChange={(e) => setTxQty(e.target.value)} className={inputBaseClass} />
              )}
            </FormField>
            <FormField label="Unit Cost (₹)">
              {(props) => (
                <input {...props} type="number" min={0} step="0.01" value={txCost} onChange={(e) => setTxCost(e.target.value)} className={inputBaseClass} />
              )}
            </FormField>
          </div>

          {txType === 'purchase' && (
            <FormField label="Supplier">
              {(props) => (
                <select {...props} value={txSupplierId} onChange={(e) => setTxSupplierId(e.target.value)} className={inputBaseClass}>
                  <option value="">Select supplier...</option>
                  {suppliers.map((s) => (
                    <option key={s.id} value={s.id}>
                      {s.name}
                    </option>
                  ))}
                </select>
              )}
            </FormField>
          )}

          <FormField label="Notes / Bill Reference">
            {(props) => (
              <textarea {...props} rows={2} value={txNotes} onChange={(e) => setTxNotes(e.target.value)} className={inputBaseClass} />
            )}
          </FormField>

          <div className="flex justify-end gap-2">
            <button
              type="button"
              onClick={() => setStockModalProduct(null)}
              className="rounded-lg border border-slate-300 bg-white px-4 py-2 text-sm font-medium text-slate-700 hover:bg-slate-50"
            >
              Cancel
            </button>
            <button
              type="submit"
              disabled={adjustingStock}
              className="rounded-lg bg-blue-600 px-4 py-2 text-sm font-semibold text-white hover:bg-blue-700 disabled:opacity-50"
            >
              {adjustingStock ? 'Updating...' : 'Apply Stock Transaction'}
            </button>
          </div>
        </form>
      </Modal>

      {/* Stock Ledger History Modal */}
      <Modal
        open={Boolean(historyProduct)}
        onClose={() => setHistoryProduct(null)}
        title={historyProduct ? `Stock Ledger: ${historyProduct.name}` : 'Stock History'}
        maxWidthClass="max-w-3xl"
      >
        {loadingHistory ? (
          <p className="text-sm text-slate-500">Loading stock movement history...</p>
        ) : transactions.length === 0 ? (
          <p className="text-sm text-slate-500">No stock transactions logged yet.</p>
        ) : (
          <div className="overflow-x-auto rounded-lg border border-slate-200">
            <table className="w-full text-xs">
              <thead className="bg-slate-50 text-slate-600">
                <tr>
                  <th scope="col" className="px-3 py-2 text-left">Date</th>
                  <th scope="col" className="px-3 py-2 text-left">Type</th>
                  <th scope="col" className="px-3 py-2 text-right">Change</th>
                  <th scope="col" className="px-3 py-2 text-right">Balance</th>
                  <th scope="col" className="px-3 py-2 text-left">Notes</th>
                </tr>
              </thead>
              <tbody className="divide-y divide-slate-100">
                {transactions.map((t) => (
                  <tr key={t.id}>
                    <td className="px-3 py-2 whitespace-nowrap">{formatDateTime(t.created_at, dateFmt)}</td>
                    <td className="px-3 py-2 capitalize">{t.transaction_type.replace('_', ' ')}</td>
                    <td
                      className={`px-3 py-2 text-right font-bold ${
                        t.quantity_change > 0 ? 'text-emerald-700' : 'text-red-700'
                      }`}
                    >
                      {t.quantity_change > 0 ? `+${t.quantity_change}` : t.quantity_change}
                    </td>
                    <td className="px-3 py-2 text-right font-mono">{t.new_stock}</td>
                    <td className="px-3 py-2 text-slate-600">{t.notes || t.supplier?.name || '—'}</td>
                  </tr>
                ))}
              </tbody>
            </table>
          </div>
        )}
      </Modal>

      <ProductScannerModal
        open={scannerOpen}
        onClose={() => {
          setScannerOpen(false);
          fetchInventory();
        }}
        requireStockCheck={false}
      />

      <ConfirmDialog
        open={Boolean(deleteTarget)}
        onClose={() => setDeleteTarget(null)}
        onConfirm={handleDeleteProduct}
        loading={deleting}
        title="Delete Spare Part"
        message={`Delete "${deleteTarget?.name}"? Deletion is allowed only when stock is 0 and no repair jobs or invoices reference this part.`}
        confirmLabel="Delete Part"
      />
    </div>
  );
}
