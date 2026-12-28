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
