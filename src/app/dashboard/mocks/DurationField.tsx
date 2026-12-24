'use client';

import { useState } from 'react';
import { fieldStyles } from '@/components/ui/field';
import { validMinutes } from '@/lib/mocks/model';

/** A paper's time, typed in hours and minutes. Key it by paper. */
export function DurationField({ minutes, onChange }: { minutes: number; onChange: (minutes: number) => void }) {
  const [hours, setHours] = useState(String(Math.floor(minutes / 60)));
  const [rest, setRest] = useState(String(minutes % 60));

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
        aria-invalid={!validMinutes(minutes)}
        maxLength={3}
        value={value}
        className={fieldStyles('px-2 text-center')}
        onChange={(e) => set(e.target.value.replace(/\D/g, ''))}
      />
      {unit}
    </label>
  );

  return (
    <div role="group" aria-label="Duration">
      Duration
      <div className="mt-1 flex gap-2">
        {box('Hours', 'hr', hours, (v) => type(v, rest))}
        {box('Minutes', 'min', rest, (v) => type(hours, v))}
      </div>
    </div>
  );
}
