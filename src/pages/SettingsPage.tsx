import React, { useEffect, useState } from 'react';
import { Upload, Save } from 'lucide-react';
import { supabase } from '@/lib/supabase';
import { useGarage } from '@/context/GarageContext';
import { useToast } from '@/context/ToastContext';
import { extractErrorMessage } from '@/lib/formatters';
import { logActivity } from '@/lib/audit';
import { FormField, inputBaseClass } from '@/components/ui/FormField';
import { NoGarageEmptyState } from '@/components/ui/NoGarageEmptyState';
import type { TaxMode } from '@/types/database';

export function SettingsPage() {
  const { settings, garageId, loading: garageLoading, refreshSettings } = useGarage();
  const toast = useToast();

  const [saving, setSaving] = useState(false);
  const [uploadingLogo, setUploadingLogo] = useState(false);

  const [garageName, setGarageName] = useState('');
  const [logoUrl, setLogoUrl] = useState('');
  const [logoPath, setLogoPath] = useState('');
  const [ownerName, setOwnerName] = useState('');
  const [contactNumber, setContactNumber] = useState('');
  const [whatsappNumber, setWhatsappNumber] = useState('');
  const [email, setEmail] = useState('');
  const [address, setAddress] = useState('');
  const [stateName, setStateName] = useState('');
  const [gstin, setGstin] = useState('');
  const [invoicePrefix, setInvoicePrefix] = useState('INV');
  const [nextInvoiceNumber, setNextInvoiceNumber] = useState('1001');
  const [jobCardPrefix, setJobCardPrefix] = useState('JC');
  const [nextJobCardNumber, setNextJobCardNumber] = useState('1001');
  const [taxEnabled, setTaxEnabled] = useState(true);
  const [taxMode, setTaxMode] = useState<TaxMode>('exclusive');
  const [partsGst, setPartsGst] = useState('18');
  const [labourGst, setLabourGst] = useState('18');
  const [currency, setCurrency] = useState('INR');
  const [dateFormat, setDateFormat] = useState('DD/MM/YYYY');
  const [invoiceFooter, setInvoiceFooter] = useState('');
  const [terms, setTerms] = useState('');
  const [openingHours, setOpeningHours] = useState('');

  useEffect(() => {
    if (!settings) return;
    setGarageName(settings.garage_name);
    setLogoUrl(settings.logo_url ?? '');
    setLogoPath(settings.logo_path ?? '');
    setOwnerName(settings.owner_name ?? '');
    setContactNumber(settings.contact_number ?? '');
    setWhatsappNumber(settings.whatsapp_number ?? '');
    setEmail(settings.email ?? '');
    setAddress(settings.address ?? '');
    setStateName(settings.state ?? '');
    setGstin(settings.gstin ?? '');
    setInvoicePrefix(settings.invoice_prefix);
    setNextInvoiceNumber(String(settings.next_invoice_number));
    setJobCardPrefix(settings.job_card_prefix);
    setNextJobCardNumber(String(settings.next_job_card_number));
    setTaxEnabled(settings.tax_enabled);
    setTaxMode(settings.tax_mode);
    setPartsGst(String(settings.default_parts_gst));
    setLabourGst(String(settings.default_labour_gst));
    setCurrency(settings.currency);
    setDateFormat(settings.date_format);
    setInvoiceFooter(settings.invoice_footer ?? '');
    setTerms(settings.terms_and_conditions ?? '');
    setOpeningHours(settings.opening_hours ?? '');
  }, [settings]);

  const handleLogoUpload = async (e: React.ChangeEvent<HTMLInputElement>) => {
    const file = e.target.files?.[0];
    if (!file) return;
    setUploadingLogo(true);
    try {
      const ext = file.name.split('.').pop() || 'png';
      const path = `logo/garage-logo-${Date.now()}.${ext}`;
      const { error: upErr } = await supabase.storage.from('garage-assets').upload(path, file, { upsert: true });
      if (upErr) throw upErr;
      const { data: urlData } = supabase.storage.from('garage-assets').getPublicUrl(path);
      setLogoPath(path);
      setLogoUrl(urlData.publicUrl);
      toast.success('Logo uploaded', 'Save settings to apply the new garage logo.');
    } catch (err) {
      toast.error('Logo upload failed', extractErrorMessage(err));
    } finally {
      setUploadingLogo(false);
    }
  };

  const handleSubmit = async (e: React.FormEvent) => {
    e.preventDefault();
    if (!settings) return;
    setSaving(true);
    try {
      const { error } = await supabase
        .from('garage_settings')
        .update({
          garage_name: garageName.trim(),
          logo_url: logoUrl || null,
          logo_path: logoPath || null,
          owner_name: ownerName.trim() || null,
          contact_number: contactNumber.trim() || null,
          whatsapp_number: whatsappNumber.trim() || null,
          email: email.trim() || null,
          address: address.trim() || null,
          state: stateName.trim() || null,
          gstin: gstin.trim().toUpperCase() || null,
          invoice_prefix: invoicePrefix.trim().toUpperCase() || 'INV',
          next_invoice_number: Math.max(1, Math.floor(Number(nextInvoiceNumber) || 1001)),
          job_card_prefix: jobCardPrefix.trim().toUpperCase() || 'JC',
          next_job_card_number: Math.max(1, Math.floor(Number(nextJobCardNumber) || 1001)),
          tax_enabled: taxEnabled,
          tax_mode: taxMode,
          default_parts_gst: Math.min(100, Math.max(0, Number(partsGst) || 0)),
          default_labour_gst: Math.min(100, Math.max(0, Number(labourGst) || 0)),
          currency: currency.trim().toUpperCase() || 'INR',
          date_format: dateFormat,
          invoice_footer: invoiceFooter.trim() || null,
          terms_and_conditions: terms.trim() || null,
          opening_hours: openingHours.trim() || null,
        })
        .eq('id', settings.id);

      if (error) throw error;
      await logActivity({
        action: 'Garage Settings Updated',
        entityType: 'settings',
        entityId: settings.id,
        entityLabel: garageName.trim(),
      });
      await refreshSettings();
      toast.success('Settings saved', 'Garage profile, tax, and invoice preferences updated.');
    } catch (err) {
      toast.error('Failed to save settings', extractErrorMessage(err));
    } finally {
      setSaving(false);
    }
  };

  return !garageId && !garageLoading ? (
    <div className="space-y-6 max-w-4xl">
      <div>
        <h1 className="text-2xl font-bold text-slate-900">Garage Settings &amp; Preferences</h1>
        <p className="mt-1 text-sm text-slate-500">
          Configure workshop branding, GST taxation, sequential prefixes, and invoice terms.
        </p>
      </div>
      <NoGarageEmptyState featureName="Garage settings and billing preferences" />
    </div>
  ) : (
    <div className="space-y-6 max-w-4xl">
      <div>
        <h1 className="text-2xl font-bold text-slate-900">Garage &amp; Invoice Settings</h1>
        <p className="text-sm text-slate-500">
          Configure workshop branding, GSTIN, invoice numbering, tax mode, and printable terms.
        </p>
      </div>

      <form onSubmit={handleSubmit} className="space-y-6">
        <section className="rounded-xl border border-slate-200 bg-white p-5 shadow-xs space-y-4">
          <h2 className="text-base font-bold text-slate-900">Workshop Details</h2>

          <div className="flex items-center gap-4">
            {logoUrl && (
              <img src={logoUrl} alt="Garage Logo" className="h-16 w-16 rounded-xl border border-slate-200 object-cover" />
            )}
            <label className="inline-flex cursor-pointer items-center gap-2 rounded-lg border border-slate-300 bg-white px-3.5 py-2 text-xs font-medium text-slate-700 hover:bg-slate-50">
              <Upload className="h-4 w-4" aria-hidden="true" />
              <span>{uploadingLogo ? 'Uploading logo...' : 'Upload Garage Logo'}</span>
              <input type="file" accept="image/*" onChange={handleLogoUpload} className="visually-hidden" />
            </label>
          </div>

          <div className="grid grid-cols-1 gap-4 sm:grid-cols-2">
            <FormField label="Garage Name" required>
              {(props) => <input {...props} required value={garageName} onChange={(e) => setGarageName(e.target.value)} className={inputBaseClass} />}
            </FormField>
            <FormField label="Owner Name">
              {(props) => <input {...props} value={ownerName} onChange={(e) => setOwnerName(e.target.value)} className={inputBaseClass} />}
            </FormField>
            <FormField label="Contact Number">
              {(props) => <input {...props} type="tel" value={contactNumber} onChange={(e) => setContactNumber(e.target.value)} className={inputBaseClass} />}
            </FormField>
            <FormField label="WhatsApp Business Number">
              {(props) => <input {...props} type="tel" value={whatsappNumber} onChange={(e) => setWhatsappNumber(e.target.value)} className={inputBaseClass} />}
            </FormField>
            <FormField label="Email">
              {(props) => <input {...props} type="email" value={email} onChange={(e) => setEmail(e.target.value)} className={inputBaseClass} />}
            </FormField>
            <FormField label="GSTIN">
              {(props) => <input {...props} value={gstin} onChange={(e) => setGstin(e.target.value.toUpperCase())} className={`${inputBaseClass} font-mono uppercase`} />}
            </FormField>
            <FormField label="State">
              {(props) => <input {...props} value={stateName} onChange={(e) => setStateName(e.target.value)} className={inputBaseClass} />}
            </FormField>
            <FormField label="Business Opening Hours">
              {(props) => <input {...props} value={openingHours} onChange={(e) => setOpeningHours(e.target.value)} className={inputBaseClass} />}
            </FormField>
          </div>

          <FormField label="Address">
            {(props) => <textarea {...props} rows={2} value={address} onChange={(e) => setAddress(e.target.value)} className={inputBaseClass} />}
          </FormField>
        </section>

        <section className="rounded-xl border border-slate-200 bg-white p-5 shadow-xs space-y-4">
          <h2 className="text-base font-bold text-slate-900">Tax, Numbering &amp; Invoice Preferences</h2>

          <div className="grid grid-cols-1 gap-4 sm:grid-cols-2 lg:grid-cols-4">
            <FormField label="Invoice Prefix" required>
              {(props) => <input {...props} required value={invoicePrefix} onChange={(e) => setInvoicePrefix(e.target.value.toUpperCase())} className={`${inputBaseClass} font-mono uppercase`} />}
            </FormField>
            <FormField label="Next Invoice #" required>
              {(props) => <input {...props} type="number" min={1} required value={nextInvoiceNumber} onChange={(e) => setNextInvoiceNumber(e.target.value)} className={inputBaseClass} />}
            </FormField>
            <FormField label="Job Card Prefix" required>
              {(props) => <input {...props} required value={jobCardPrefix} onChange={(e) => setJobCardPrefix(e.target.value.toUpperCase())} className={`${inputBaseClass} font-mono uppercase`} />}
            </FormField>
            <FormField label="Next Job Card #" required>
              {(props) => <input {...props} type="number" min={1} required value={nextJobCardNumber} onChange={(e) => setNextJobCardNumber(e.target.value)} className={inputBaseClass} />}
            </FormField>
          </div>

          <div className="grid grid-cols-1 gap-4 sm:grid-cols-2 lg:grid-cols-4">
            <FormField label="Tax Mode">
              {(props) => (
                <select {...props} value={taxMode} onChange={(e) => setTaxMode(e.target.value as TaxMode)} className={inputBaseClass}>
                  <option value="exclusive">Exclusive (Added on subtotal)</option>
                  <option value="inclusive">Inclusive (Inside prices)</option>
                  <option value="none">No Tax</option>
                </select>
              )}
            </FormField>
            <FormField label="Default Parts GST %">
              {(props) => <input {...props} type="number" min={0} max={100} step="0.01" value={partsGst} onChange={(e) => setPartsGst(e.target.value)} className={inputBaseClass} />}
            </FormField>
            <FormField label="Default Labour GST %">
              {(props) => <input {...props} type="number" min={0} max={100} step="0.01" value={labourGst} onChange={(e) => setLabourGst(e.target.value)} className={inputBaseClass} />}
            </FormField>
            <FormField label="Date Format">
              {(props) => (
                <select {...props} value={dateFormat} onChange={(e) => setDateFormat(e.target.value)} className={inputBaseClass}>
                  <option value="DD/MM/YYYY">DD/MM/YYYY</option>
                  <option value="MM/DD/YYYY">MM/DD/YYYY</option>
                  <option value="YYYY-MM-DD">YYYY-MM-DD</option>
                </select>
              )}
            </FormField>
          </div>

          <div className="grid grid-cols-1 gap-4 sm:grid-cols-2">
            <FormField label="Currency">
              {(props) => (
                <select {...props} value={currency} onChange={(e) => setCurrency(e.target.value)} className={inputBaseClass}>
                  <option value="INR">INR (₹)</option>
                  <option value="USD">USD ($)</option>
                </select>
              )}
            </FormField>
            <div className="flex items-end pb-2">
              <label className="inline-flex items-center gap-2 text-sm text-slate-700 cursor-pointer">
                <input type="checkbox" checked={taxEnabled} onChange={(e) => setTaxEnabled(e.target.checked)} className="h-4 w-4 rounded border-slate-300" />
                <span>Enable GST / Tax Calculation</span>
              </label>
            </div>
          </div>

          <FormField label="Invoice Footer">
            {(props) => <input {...props} value={invoiceFooter} onChange={(e) => setInvoiceFooter(e.target.value)} className={inputBaseClass} />}
          </FormField>

          <FormField label="Terms & Conditions">
            {(props) => <textarea {...props} rows={3} value={terms} onChange={(e) => setTerms(e.target.value)} className={inputBaseClass} />}
          </FormField>
        </section>

        <div className="flex justify-end">
          <button
            type="submit"
            disabled={saving || uploadingLogo}
            className="inline-flex items-center gap-2 rounded-lg bg-blue-600 px-5 py-2.5 text-sm font-semibold text-white hover:bg-blue-700 disabled:opacity-50"
          >
            <Save className="h-4 w-4" aria-hidden="true" />
            {saving ? 'Saving Settings...' : 'Save Settings'}
          </button>
        </div>
      </form>
    </div>
  );
}
