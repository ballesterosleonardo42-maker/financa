import { useEffect, useState } from 'react';
import { formatDateInput, parseBrazilianDate } from '@/lib/format';

interface DateInputProps {
  value?: string;
  defaultValue?: string;
  onChange?: (isoDate: string) => void;
  className?: string;
  name?: string;
  required?: boolean;
  disabled?: boolean;
  id?: string;
  'aria-label'?: string;
}

export function DateInput({ value, defaultValue = '', onChange, className, name, required, disabled, id, ...ariaProps }: DateInputProps) {
  const [isoValue, setIsoValue] = useState(value ?? defaultValue);
  const [displayValue, setDisplayValue] = useState(() => formatDateInput(value ?? defaultValue));
  useEffect(() => {
    if (value !== undefined) {
      setIsoValue(value);
      setDisplayValue(formatDateInput(value));
    }
  }, [value]);

  return <>
    <input
      id={id}
      type="text"
      inputMode="numeric"
      autoComplete="off"
      maxLength={10}
      placeholder="DD/MM/AAAA"
      aria-label={ariaProps['aria-label']}
      required={required}
      disabled={disabled}
      value={displayValue}
      onChange={(event) => {
        const digits = event.target.value.replace(/\D/g, '').slice(0, 8);
        const next = digits.length > 4 ? `${digits.slice(0, 2)}/${digits.slice(2, 4)}/${digits.slice(4)}`
          : digits.length > 2 ? `${digits.slice(0, 2)}/${digits.slice(2)}` : digits;
        setDisplayValue(next);
        const parsed = parseBrazilianDate(next);
        event.currentTarget.setCustomValidity(parsed === null ? 'Informe uma data válida no formato DD/MM/AAAA.' : '');
        if (parsed !== null) {
          setIsoValue(parsed);
          onChange?.(parsed);
        }
      }}
      onBlur={() => {
        const parsed = parseBrazilianDate(displayValue);
        if (parsed !== null) {
          setIsoValue(parsed);
          onChange?.(parsed);
          setDisplayValue(formatDateInput(parsed));
        }
      }}
      className={className}
    />
    {name ? <input type="hidden" name={name} value={value ?? isoValue} /> : null}
  </>;
}
