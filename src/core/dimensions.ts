/** Metres, in glTF axes: x = width, y = height (up), z = depth. */
export interface Dimensions {
  width: number;
  height: number;
  depth: number;
}

export type SizeWarning = 'too-large' | 'too-small' | null;

const LARGEST_EXPECTED = 10;
const SMALLEST_EXPECTED = 0.01;
/** Absorbs floating-point noise, so an exact 10 m or 1 cm model gives no warning. */
const TOLERANCE = 1e-6;

export function largest(d: Dimensions): number {
  return Math.max(d.width, d.height, d.depth);
}

export function scaleDimensions(d: Dimensions, factor: number): Dimensions {
  return { width: d.width * factor, height: d.height * factor, depth: d.depth * factor };
}

export function sizeWarning(d: Dimensions): SizeWarning {
  const max = largest(d);
  if (max > LARGEST_EXPECTED * (1 + TOLERANCE)) return 'too-large';
  if (max < SMALLEST_EXPECTED * (1 - TOLERANCE)) return 'too-small';
  return null;
}

/** All three values share one unit, picked from the largest, so they compare at a glance. */
export function formatDimensions(d: Dimensions): {
  width: string;
  height: string;
  depth: string;
  unit: 'm' | 'mm';
} {
  const useMeters = largest(d) >= 1 - TOLERANCE;
  const format = (meters: number) =>
    useMeters ? meters.toFixed(2) : String(Number((meters * 1000).toFixed(1)));
  return {
    width: format(d.width),
    height: format(d.height),
    depth: format(d.depth),
    unit: useMeters ? 'm' : 'mm',
  };
}

/** Floor area a model covers, such as "1.4 × 0.4 m". Rounded up, so it always fits. */
export function formatFootprint(d: Dimensions): string {
  const useMeters = Math.max(d.width, d.depth) >= 1 - TOLERANCE;
  const step = useMeters ? 0.1 : 0.01;
  const up = (meters: number) => Math.ceil(meters / step - TOLERANCE) * step;
  return useMeters
    ? `${up(d.width).toFixed(1)} × ${up(d.depth).toFixed(1)} m`
    : `${Math.round(up(d.width) * 100)} × ${Math.round(up(d.depth) * 100)} cm`;
}
