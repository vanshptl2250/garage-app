import { useEffect, useRef, useState } from 'react';
import QRCode from 'qrcode';
import JsBarcode from 'jsbarcode';
import { Download, Printer } from 'lucide-react';
import { formatCurrency } from '@/lib/formatters';

interface BarcodeQrLabelProps {
  name: string;
  sku: string;
  partNumber?: string | null;
  qrValue: string;
  barcodeValue?: string | null;
  sellingPrice?: number;
}

export function BarcodeQrLabel({
  name,
  sku,
  partNumber,
  qrValue,
  barcodeValue,
  sellingPrice,
}: BarcodeQrLabelProps) {
  const qrCanvasRef = useRef<HTMLCanvasElement>(null);
  const barcodeSvgRef = useRef<SVGSVGElement>(null);
  const [qrDataUrl, setQrDataUrl] = useState<string>('');
  const [barcodeError, setBarcodeError] = useState<string | null>(null);

  useEffect(() => {
    const canvas = qrCanvasRef.current;
    if (!canvas || !qrValue) return;
    QRCode.toCanvas(canvas, qrValue, { width: 148, margin: 1 }, (err) => {
      if (!err) {
        setQrDataUrl(canvas.toDataURL('image/png'));
      }
    });
  }, [qrValue]);

  useEffect(() => {
    const svg = barcodeSvgRef.current;
    const code = barcodeValue || sku;
    if (!svg || !code) return;
    try {
      setBarcodeError(null);
      JsBarcode(svg, code, {
        format: 'CODE128',
        width: 1.7,
        height: 46,
        displayValue: true,
        fontSize: 12,
        margin: 4,
      });
    } catch {
      setBarcodeError('Unable to encode barcode value as Code-128.');
    }
  }, [barcodeValue, sku]);

  const handleDownloadQr = () => {
    if (!qrDataUrl) return;
    const a = document.createElement('a');
    a.href = qrDataUrl;
    a.download = `${sku}-qr.png`;
    a.click();
  };

  const handlePrintLabel = () => {
    window.print();
  };

  return (
    <div className="space-y-4">
      <div className="rounded-xl border border-slate-200 bg-slate-50 p-4 print:border-slate-900 print:bg-white">
        <div className="flex flex-col items-center gap-4 sm:flex-row sm:items-start sm:justify-between">
          <div className="min-w-0 flex-1 space-y-1 text-center sm:text-left">
            <p className="text-sm font-bold text-slate-900">{name}</p>
            <p className="text-xs text-slate-600">
              SKU: <span className="font-mono font-medium">{sku}</span>
              {partNumber ? ` • Part #: ${partNumber}` : ''}
            </p>
            {sellingPrice !== undefined && sellingPrice > 0 && (
              <p className="text-sm font-semibold text-blue-700">{formatCurrency(sellingPrice)}</p>
            )}
            <div className="pt-2 flex flex-col items-center sm:items-start">
              {barcodeError ? (
                <p className="text-xs text-red-600">{barcodeError}</p>
              ) : (
                <svg
                  ref={barcodeSvgRef}
                  role="img"
                  aria-label={`Barcode for ${name}`}
                  className="max-w-full bg-white rounded border border-slate-200 p-1"
                />
              )}
            </div>
          </div>

          <div className="flex flex-col items-center rounded-lg border border-slate-200 bg-white p-2">
            <canvas ref={qrCanvasRef} aria-label={`QR code for ${name}`} />
            <span className="mt-1 font-mono text-[10px] text-slate-500">{qrValue}</span>
          </div>
        </div>
      </div>

      <div className="no-print flex flex-wrap justify-end gap-2">
        <button
          type="button"
          onClick={handleDownloadQr}
          disabled={!qrDataUrl}
          className="inline-flex items-center gap-1.5 rounded-lg border border-slate-300 bg-white px-3 py-2 text-xs font-medium text-slate-700 hover:bg-slate-50"
        >
          <Download className="h-4 w-4" aria-hidden="true" />
          Download QR PNG
        </button>
        <button
          type="button"
          onClick={handlePrintLabel}
          className="inline-flex items-center gap-1.5 rounded-lg bg-blue-600 px-3 py-2 text-xs font-semibold text-white hover:bg-blue-700"
        >
          <Printer className="h-4 w-4" aria-hidden="true" />
          Print Sticker
        </button>
      </div>
    </div>
  );
}
