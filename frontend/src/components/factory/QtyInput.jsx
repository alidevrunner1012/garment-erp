export default function QtyInput({ label, value, onChange, min = 0, max, step = 1, unit, disabled = false, required = false }) {
  return (
    <label className="block">
      {label && <span className="label">{label}</span>}
      <div className="flex items-center gap-2">
        <input
          className="input-field min-h-11"
          type="number"
          min={min}
          max={max}
          step={step}
          required={required}
          value={value}
          disabled={disabled}
          onChange={(event) => onChange(event.target.value === '' ? '' : Number(event.target.value))}
        />
        {unit && <span className="text-sm text-text-secondary">{unit}</span>}
      </div>
    </label>
  );
}
