import { useId, useState } from 'react';
import { AlertCircle, CheckCircle2 } from 'lucide-react';
import { formatRtoPlate, normalizeRtoPlate, validateRtoPlate } from '@/lib/rto';
import type { FuelType } from '@/types/database';

interface RtoPlateBadgeProps {
  registrationNumber: string;
  fuelType?: FuelType | string | null;
  size?: 'sm' | 'md';
}

/** Displays a vehicle registration number inside an authentic Indian IND HSRP number plate frame. */
export function RtoPlateBadge({ registrationNumber, fuelType, size = 'sm' }: RtoPlateBadgeProps) {
  const formatted = formatRtoPlate(registrationNumber) || registrationNumber;
  const isEv = fuelType === 'Electric';

  return (
    <span
      className={`inline-flex items-stretch overflow-hidden rounded border-2 font-mono font-extrabold tracking-wider shadow-2xs select-all ${
        isEv ? 'border-emerald-900 bg-emerald-700 text-white' : 'border-slate-900 bg-white text-slate-950'
      } ${size === 'sm' ? 'text-[11px] leading-none' : 'text-sm leading-none'}`}
    >
      <span
        className={`flex flex-col items-center justify-center bg-blue-700 text-white font-sans font-bold ${
          size === 'sm' ? 'px-1 py-0.5 text-[7px]' : 'px-1.5 py-1 text-[8px]'
        }`}
        aria-hidden="true"
      >
        <span className="h-1.5 w-1.5 rounded-full border border-blue-200 mb-0.5" />
        IND
      </span>
      <span className={size === 'sm' ? 'px-2 py-1' : 'px-3 py-1.5'}>{formatted}</span>
    </span>
  );
}

interface RtoNumberPlateInputProps {
  id?: string;
  name?: string;
  label?: string;
  value: string;
  onChange: (normalizedPlate: string) => void;
  fuelType?: FuelType | string;
  required?: boolean;
  submitted?: boolean;
  placeholder?: string;
  stateAutoSelect?: boolean;
}

/**
 * Single accessible text input paired with a live Indian HSRP IND plate display.
 * Validates after blur or form submission (never prematurely while typing).
 */
export function RtoNumberPlateInput({
  id,
  name = 'registration_number',
  label = 'Vehicle Registration Number Plate',
  value,
  onChange,
  fuelType = 'Petrol',
  required = true,
  submitted = false,
  placeholder = 'MH 12 AB 1234',
}: RtoNumberPlateInputProps) {
  const generatedId = useId();
  const inputId = id || generatedId;
  const hintId = `${inputId}-hint`;
  const errorId = `${inputId}-error`;

  const [blurred, setBlurred] = useState(false);
  const [interacted, setInteracted] = useState(false);

  const validation = validateRtoPlate(value);
  const isEv = fuelType === 'Electric';
  const showError = (submitted || (blurred && interacted)) && !validation.valid && Boolean(validation.error);
  const showValid = validation.valid && value.length > 0;

  return (
    <div className="space-y-2">
      <div className="flex items-center justify-between gap-2">
        <label htmlFor={inputId} className="text-sm font-medium text-slate-700">
          {label} {required && <span aria-hidden="true" className="text-red-600">*</span>}
        </label>
      </div>

      {/* Format hint placed above input per accessible form guidance */}
      <p id={hintId} className="text-xs text-slate-500">
        Format: <span className="font-mono font-medium">MH 12 AB 1234</span> or Bharat Series{' '}
        <span className="font-mono font-medium">22 BH 1234 AB</span>
      </p>

      {/* Authentic Indian HSRP Number Plate Input Box */}
      <div
        className={`flex items-stretch overflow-hidden rounded-xl border-2 transition-colors ${
          showError
            ? 'border-red-600 ring-2 ring-red-500/20'
            : showValid
              ? 'border-emerald-700'
              : isEv
                ? 'border-emerald-900'
                : 'border-slate-900'
        } ${isEv ? 'bg-emerald-700' : 'bg-white'}`}
      >
        <div
          className="flex w-11 shrink-0 flex-col items-center justify-center bg-blue-700 px-1.5 text-white select-none"
          aria-hidden="true"
        >
          <span className="h-3 w-3 rounded-full border-2 border-blue-200/90 mb-0.5" />
          <span className="text-[10px] font-extrabold tracking-wider">IND</span>
        </div>

        <input
          id={inputId}
          name={name}
          type="text"
          required={required}
          value={formatRtoPlate(value)}
          onChange={(e) => {
            setInteracted(true);
            onChange(normalizeRtoPlate(e.target.value));
          }}
          onBlur={() => {
            if (interacted || value.length > 0) setBlurred(true);
          }}
          maxLength={16}
          autoCorrect="off"
          autoCapitalize="characters"
          spellCheck={false}
          enterKeyHint="next"
          aria-invalid={showError ? 'true' : 'false'}
          aria-describedby={showError ? `${hintId} ${errorId}` : hintId}
          placeholder={placeholder}
          className={`w-full min-h-[48px] px-4 py-2.5 font-mono text-lg sm:text-xl font-extrabold tracking-[0.14em] uppercase focus:outline-none ${
            isEv
              ? 'bg-emerald-700 text-white placeholder:text-emerald-200/70'
              : 'bg-white text-slate-950 placeholder:text-slate-300'
          }`}
        />

        {showValid && (
          <div className={`flex items-center pr-3 ${isEv ? 'text-emerald-200' : 'text-emerald-600'}`} aria-hidden="true">
            <CheckCircle2 className="h-5 w-5" />
          </div>
        )}
      </div>

      {showError && (
        <div id={errorId} className="flex items-start gap-1.5 text-xs font-medium text-red-700">
          <AlertCircle className="h-4 w-4 shrink-0 mt-0.5" aria-hidden="true" />
          <span>{validation.error}</span>
        </div>
      )}
    </div>
  );
}
