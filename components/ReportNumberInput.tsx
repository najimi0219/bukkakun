"use client";

import { useState } from "react";

export function ReportNumberInput({ label, value, automatic, onChange, max = 1_000_000, compact }: {
  label: string;
  value: number | null | undefined;
  automatic?: number | null;
  onChange: (value: number | null) => void;
  max?: number;
  compact?: boolean;
}) {
  const [cleared, setCleared] = useState(false);
  return (
    <input
      aria-label={label}
      type="number"
      inputMode="numeric"
      min="0"
      max={max}
      step="1"
      className={`input tabular-nums ${compact ? "min-w-20 py-1.5 text-right" : "mt-1"}`}
      placeholder="未取得"
      value={value ?? (cleared ? "" : automatic ?? "")}
      onBlur={() => setCleared(false)}
      onChange={(event) => {
        const next = event.target.value === "" ? null : event.target.valueAsNumber;
        if (next !== null && (!Number.isInteger(next) || next < 0 || next > max)) return;
        setCleared(next === null);
        onChange(next);
      }}
    />
  );
}
