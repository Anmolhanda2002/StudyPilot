'use client';

import { useMemo, useState } from 'react';
import { Field, Input, Select } from './ui';

const toInput = (d: Date) => d.toISOString().slice(0, 10);

/** Date range state for analytics endpoints (from/to as ISO dates). */
export function useRange(days = 30) {
  const [preset, setPreset] = useState(String(days));
  const [from, setFrom] = useState(toInput(new Date(Date.now() - days * 86_400_000)));
  const [to, setTo] = useState(toInput(new Date()));
  const query = useMemo(() => ({ from: new Date(`${from}T00:00:00`).toISOString(), to: new Date(`${to}T23:59:59`).toISOString() }), [from, to]);
  const applyPreset = (v: string) => {
    setPreset(v);
    if (v !== 'custom') {
      setFrom(toInput(new Date(Date.now() - Number(v) * 86_400_000)));
      setTo(toInput(new Date()));
    }
  };
  return { preset, applyPreset, from, setFrom, to, setTo, query };
}

export function RangePicker({ range }: { range: ReturnType<typeof useRange> }) {
  return (
    <div className="flex flex-wrap items-end gap-2">
      <Field label="Range">
        <Select value={range.preset} onChange={(e) => range.applyPreset(e.target.value)} className="w-36">
          <option value="7">Last 7 days</option>
          <option value="30">Last 30 days</option>
          <option value="90">Last 90 days</option>
          <option value="365">Last 12 months</option>
          <option value="custom">Custom</option>
        </Select>
      </Field>
      {range.preset === 'custom' && (
        <>
          <Field label="From">
            <Input type="date" value={range.from} max={range.to} onChange={(e) => range.setFrom(e.target.value)} />
          </Field>
          <Field label="To">
            <Input type="date" value={range.to} min={range.from} onChange={(e) => range.setTo(e.target.value)} />
          </Field>
        </>
      )}
    </div>
  );
}
