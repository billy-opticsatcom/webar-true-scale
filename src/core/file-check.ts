export type FileFormat = 'glb' | 'stl' | 'obj';

/** Reasons a visitor's file cannot be opened. Each has its own message. */
export type FileProblem =
  | 'unsupported'
  | 'gltf'
  | 'cad'
  | 'too-large'
  | 'empty'
  | 'broken'
  | 'external-files'
  | 'too-heavy';

export class FileError extends Error {
  readonly problem: FileProblem;
  constructor(problem: FileProblem, options?: ErrorOptions) {
    super(problem, options);
    this.problem = problem;
  }
}

const MB = 1_000_000;
const MAX_BYTES = 100 * MB;
const LARGE_BYTES = 20 * MB;
/** A 20 MB STL file has about this many triangles, but an OBJ or GLB can pack more in. */
const LARGE_TRIANGLES = 400_000;

const CAD = /\.(ipt|iam|step|stp|iges|igs|sldprt|sldasm|dwg|dxf|f3d|blend|fbx|3mf|sat)$/i;

/** Decides from the name and size alone, before reading anything. */
export function checkFile({ name, size }: { name: string; size: number }): FileFormat {
  const format = /\.(glb|stl|obj)$/i.exec(name)?.[1]?.toLowerCase() as FileFormat | undefined;
  if (!format) {
    if (/\.gltf$/i.test(name)) throw new FileError('gltf');
    throw new FileError(CAD.test(name) ? 'cad' : 'unsupported');
  }
  if (size === 0) throw new FileError('empty');
  if (size > MAX_BYTES) throw new FileError('too-large');
  return format;
}

export const isHeavy = (bytes: number, triangles: number): boolean =>
  bytes > LARGE_BYTES || triangles > LARGE_TRIANGLES;

export const formatBytes = (bytes: number): string =>
  bytes >= MB ? `${(bytes / MB).toFixed(1)} MB` : `${Math.max(1, Math.round(bytes / 1000))} KB`;
