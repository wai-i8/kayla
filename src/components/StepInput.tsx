import { useEffect, useId, useRef } from 'react';
import { useLanguage } from '../i18n/LanguageProvider';

interface SharedProps {
  label: string;
  value: string;
  onChange: (value: string) => void;
  disabled?: boolean;
  required?: boolean;
}

type StepInputProps = SharedProps & (
  { type: 'time' }
  | { type: 'number'; min: number; max: number; allowTenths?: boolean; placeholder?: string; compactUnit?: string }
);

function adjustedValue(props: StepInputProps, value: string, direction: number) {
  if (props.type === 'number') {
    const next = value ? Number(value) + direction : props.min;
    return String(Math.min(props.max, Math.max(props.min, Number(next.toFixed(props.allowTenths ? 1 : 0)))));
  }

  if (!value) return '00:00';
  const [hours, minutes] = value.split(':').map(Number);
  const next = (hours * 60 + minutes + direction + 1440) % 1440;
  return `${String(Math.floor(next / 60)).padStart(2, '0')}:${String(next % 60).padStart(2, '0')}`;
}

export function StepInput(props: StepInputProps) {
  const { t } = useLanguage();
  const { label, value, onChange, disabled, required } = props;
  const compactUnit = props.type === 'number' && props.compactUnit;
  const id = useId();
  const controlRef = useRef<HTMLDivElement>(null);
  const inputRef = useRef<HTMLInputElement>(null);
  const latestValue = useRef(value);
  latestValue.current = value;

  const adjust = (direction: number) => {
    const next = adjustedValue(props, latestValue.current, direction);
    latestValue.current = next;
    onChange(next);
  };
  const adjustRef = useRef(adjust);
  adjustRef.current = adjust;

  useEffect(() => {
    const control = controlRef.current;
    if (!control) return;
    const onWheel = (event: WheelEvent) => {
      if (!event.deltaY || event.ctrlKey || inputRef.current?.matches(':disabled')) return;
      event.preventDefault();
      adjustRef.current(-Math.sign(event.deltaY));
    };
    control.addEventListener('wheel', onWheel, { passive: false });
    return () => control.removeEventListener('wheel', onWheel);
  }, []);

  const numberProps = props.type === 'number' ? {
    min: props.min,
    max: props.max,
    step: props.allowTenths ? 0.1 : 1,
    placeholder: props.placeholder,
    inputMode: props.allowTenths ? 'decimal' as const : 'numeric' as const,
  } : undefined;

  return (
    <div className="field step-field">
      <label className={compactUnit ? 'sr-only' : undefined} htmlFor={id}>{label}</label>
      <div className={compactUnit ? 'step-control step-compact' : 'step-control'} ref={controlRef}>
        <button type="button" aria-label={t('減少{0}', label)} disabled={disabled || Boolean(numberProps && value && Number(value) <= numberProps.min)} onClick={() => adjust(-1)}>−</button>
        <input
          {...numberProps}
          ref={inputRef}
          id={id}
          type={props.type}
          value={value}
          disabled={disabled}
          required={required}
          onChange={(event) => onChange(event.target.value)}
          onKeyDown={(event) => {
            if (props.type !== 'number' || (event.key !== 'ArrowUp' && event.key !== 'ArrowDown')) return;
            event.preventDefault();
            adjust(event.key === 'ArrowUp' ? 1 : -1);
          }}
        />
        {compactUnit && <label htmlFor={id} aria-hidden="true">{compactUnit}</label>}
        <button type="button" aria-label={t('增加{0}', label)} disabled={disabled || Boolean(numberProps && value && Number(value) >= numberProps.max)} onClick={() => adjust(1)}>+</button>
      </div>
    </div>
  );
}
