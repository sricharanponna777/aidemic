import { describe, expect, it } from 'vitest';
import { addMonths, monthGrid } from './monthGrid';

describe('monthGrid', () => {
  it('starts weeks on Monday and pads to whole weeks', () => {
    const june = monthGrid('2027-06'); // 1 June 2027 is a Tuesday
    expect(june.slice(0, 3)).toEqual([null, '2027-06-01', '2027-06-02']);
    expect(june).toHaveLength(35);
    expect(june.filter(Boolean)).toHaveLength(30);
  });

  it('handles a month starting on Sunday, a month starting on Monday and a leap year', () => {
    expect(monthGrid('2026-11').indexOf('2026-11-01')).toBe(6);
    expect(monthGrid('2027-02')).toHaveLength(28);
    expect(monthGrid('2028-02')).toContain('2028-02-29');
  });
});

it('addMonths crosses a year end', () => {
  expect(addMonths('2026-12', 1)).toBe('2027-01');
  expect(addMonths('2027-01', -1)).toBe('2026-12');
});
