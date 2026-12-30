/** Rotation as [x, y, z, w], the order glTF uses. */
export type Quaternion = [number, number, number, number];
export type Axis = 'x' | 'y' | 'z';

export const UPRIGHT: Quaternion = [0, 0, 0, 1];

function multiply(a: Quaternion, b: Quaternion): Quaternion {
  const [ax, ay, az, aw] = a;
  const [bx, by, bz, bw] = b;
  return [
    aw * bx + ax * bw + ay * bz - az * by,
    aw * by - ax * bz + ay * bw + az * bx,
    aw * bz + ax * by - ay * bx + az * bw,
    aw * bw - ax * bx - ay * by - az * bz,
  ];
}

/**
 * Turns the model a further 90° around a room axis (x = right, y = up, z = towards
 * the viewer), whichever way it is already facing.
 */
export function turn90(rotation: Quaternion, axis: Axis, direction: 1 | -1 = 1): Quaternion {
  const half = Math.SQRT1_2;
  const step: Quaternion = [0, 0, 0, half];
  step['xyz'.indexOf(axis)] = half * direction;
  const turned = multiply(step, rotation);
  // Quarter turns only ever give 0, ±½, ±√½ and ±1. Snapping stops rounding errors adding up.
  return turned.map((value) => {
    const exact = [0, 0.5, Math.SQRT1_2, 1].find((v) => Math.abs(Math.abs(value) - v) < 1e-6)!;
    return exact === 0 ? 0 : Math.sign(value) * exact;
  }) as Quaternion;
}

/** STL files are drawn with z up (3D printing and CAD); glTF has y up. */
export const Z_UP: Quaternion = turn90(UPRIGHT, 'x', -1);
