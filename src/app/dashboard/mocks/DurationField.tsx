'use client';

import { useState } from 'react';
import { fieldStyles } from '@/components/ui/field';
import { durations, shortTime, validMinutes } from '@/lib/mocks/model';

/** A paper's time: a listed one, or any other typed in hours and minutes. Key it by paper. */
export function DurationField({ minutes, onChange }: { minutes: number; onChange: (minutes: number) => void }) {
  const [typing, setTyping] = useState(!durations.includes(minutes));
  const [hours, setHours] = useState(String(Math.floor(minutes / 60)));
  const [rest, setRest] = useState(String(minutes % 60));
  const invalid = !validMinutes(minutes);

  function type(nextHours: string, nextRest: string) {
    setHours(nextHours);
    setRest(nextRest);
    onChange(Number(nextHours) * 60 + Number(nextRest));
  }
  const box = (label: string, unit: string, value: string, set: (digits: string) => void) => (
    <label className="flex min-w-0 flex-1 items-center gap-1 font-normal text-content-muted">
      <input
        inputMode="numeric"
        aria-label={label}
        aria-invalid={invalid}
        maxLength={3}
        value={value}
        className={fieldStyles('px-2 text-center')}
        onChange={(e) => set(e.target.value.replace(/\D/g, ''))}
      />
      {unit}
    </label>
  );

  return (
    <div>
      <label>
        Duration
        <select
          value={typing ? 'other' : minutes}
          className={fieldStyles('mt-1')}
          onChange={(e) => {
            if (e.target.value === 'other') {
              // Start from the time already chosen.
              setHours(String(Math.floor(minutes / 60)));
              setRest(String(minutes % 60));
              setTyping(true);
            } else {
              setTyping(false);
              onChange(Number(e.target.value));
            }
          }}
        >
          {durations.map((n) => (
            <option key={n} value={n}>
              {shortTime(n)}
            </option>
          ))}
          <option value="other">Type a time…</option>
        </select>
      </label>
      {typing && (
        <div className="mt-2 flex gap-2">
          {box('Hours', 'hr', hours, (v) => type(v, rest))}
          {box('Minutes', 'min', rest, (v) => type(hours, v))}
        </div>
      )}
    </div>
  );
}
