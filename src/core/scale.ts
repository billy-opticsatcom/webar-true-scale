/** N in "1:N". */
export const SCALE_PRESETS = [1, 2, 5, 10, 20, 50, 100] as const;

export function ratioToFactor(n: number): number {
  assertPositive(n);
  return 1 / n;
}

export function percentToFactor(percent: number): number {
  assertPositive(percent);
  return percent / 100;
}

export function isTrueSize(factor: number): boolean {
  return Math.abs(factor - 1) < 1e-9;
}

function assertPositive(value: number): void {
  if (!Number.isFinite(value) || value <= 0) {
    throw new RangeError(`Scale must be a positive number, got ${value}`);
  }
}

const MIN_PERCENT = 0.1;
const MAX_PERCENT = 1000;

/** Reads a percentage typed by a visitor or taken from a link. Null if unusable. */
export function parsePercent(input: string | null): number | null {
  if (input === null || input.trim() === '') return null;
  const value = Number(input.replace('%', '').replace(',', '.'));
  return Number.isFinite(value) && value >= MIN_PERCENT && value <= MAX_PERCENT ? value : null;
}

/** 0.1 becomes "10", without floating-point noise. */
export function factorToPercent(factor: number): string {
  return String(Number((factor * 100).toFixed(3)));
}
