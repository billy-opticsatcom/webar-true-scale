import { describe, expect, it } from 'vitest';
import { formatDimensions, formatFootprint, scaleDimensions, sizeWarning } from '../src/core/dimensions.ts';
import { factorToPercent, isTrueSize, parsePercent, percentToFactor, ratioToFactor, SCALE_PRESETS } from '../src/core/scale.ts';
import { toMeters } from '../src/core/units.ts';

const cube = (edge: number) => ({ width: edge, height: edge, depth: edge });

describe('units', () => {
  it.each([
    ['mm', 0.1],
    ['cm', 1],
    ['m', 100],
    ['inch', 2.54],
  ] as const)('converts 100 %s to %d m', (unit, meters) => {
    expect(toMeters(100, unit)).toBeCloseTo(meters, 12);
  });
});

describe('scale', () => {
  it('turns presets into factors', () => {
    expect(SCALE_PRESETS.map(ratioToFactor)).toEqual([1, 0.5, 0.2, 0.1, 0.05, 0.02, 0.01]);
  });
  it('turns percentages into factors', () => {
    expect(percentToFactor(100)).toBe(1);
    expect(percentToFactor(12.5)).toBe(0.125);
  });
  it('recognises true size', () => {
    expect(isTrueSize(percentToFactor(100))).toBe(true);
    expect(isTrueSize(0.999)).toBe(false);
  });
  it.each([0, -5, NaN, Infinity])('rejects %d', (value) => {
    expect(() => ratioToFactor(value)).toThrow(RangeError);
    expect(() => percentToFactor(value)).toThrow(RangeError);
  });
});

describe('percent input', () => {
  it.each([['10', 10], [' 12,5 % ', 12.5], ['12,5', 12.5], ['50%', 50], ['0', null], ['-5', null], ['abc', null], ['', null], [null, null], ['1001', null]])(
    'reads %s as %s', (input, expected) => expect(parsePercent(input)).toBe(expected),
  );
  it('round-trips presets without noise', () => {
    expect(SCALE_PRESETS.map((n) => factorToPercent(ratioToFactor(n)))).toEqual(['100', '50', '20', '10', '5', '2', '1']);
  });
});

describe('dimensions', () => {
  it('rounds the floor area up', () => {
    expect(formatFootprint({ width: 1.378, height: 0.1, depth: 0.245 })).toBe('1.4 × 0.3 m');
    expect(formatFootprint(cube(1))).toBe('1.0 × 1.0 m');
    expect(formatFootprint(cube(0.1))).toBe('10 × 10 cm');
  });
  it('shows a 100 mm STL loaded as mm as 100 × 100 × 100 mm', () => {
    expect(formatDimensions(cube(toMeters(100, 'mm')))).toEqual({
      width: '100', height: '100', depth: '100', unit: 'mm',
    });
  });
  it('shows a 1 m cube in metres and its 1:10 version in mm', () => {
    expect(formatDimensions(cube(1)).unit).toBe('m');
    expect(formatDimensions(scaleDimensions(cube(1), ratioToFactor(10)))).toMatchObject({
      width: '100', unit: 'mm',
    });
  });
  it('uses the largest side to pick the unit', () => {
    expect(formatDimensions({ width: 2, height: 0.05, depth: 0.5 })).toEqual({
      width: '2.00', height: '0.05', depth: '0.50', unit: 'm',
    });
  });
  it('warns above 10 m and below 1 cm, but not at the limits', () => {
    expect(sizeWarning(cube(10.01))).toBe('too-large');
    expect(sizeWarning(cube(0.0099))).toBe('too-small');
    expect(sizeWarning(cube(10))).toBeNull();
    expect(sizeWarning(cube(toMeters(10, 'mm')))).toBeNull();
  });
});
