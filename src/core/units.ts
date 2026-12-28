/** Internal unit everywhere in this project: metres. 1 model unit = 1 m. */
export const METERS_PER_UNIT = {
  mm: 0.001,
  cm: 0.01,
  m: 1,
  inch: 0.0254,
} as const;

export type Unit = keyof typeof METERS_PER_UNIT;

export function toMeters(value: number, unit: Unit): number {
  return value * METERS_PER_UNIT[unit];
}
