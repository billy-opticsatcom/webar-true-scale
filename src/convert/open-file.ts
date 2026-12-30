import { checkFile, FileError, type FileFormat } from '../core/file-check.ts';
import { meshToGlb, readGlb, type GlbSource, type MeshData } from './glb.ts';
import type { MeshReply, MeshRequest } from './mesh-worker.ts';

export interface OpenedFile {
  name: string;
  size: number;
  format: FileFormat;
  source: GlbSource;
}

/** Reads a file on this device. Nothing is sent anywhere. Throws FileError. */
export async function openFile(file: File): Promise<OpenedFile> {
  const format = checkFile(file);
  const source = format === 'glb' ? await readGlb(file) : meshToGlb(await readInWorker({ format, file }));
  return { name: file.name, size: file.size, format, source };
}

function readInWorker(request: MeshRequest): Promise<MeshData> {
  const worker = new Worker(new URL('./mesh-worker.ts', import.meta.url), { type: 'module' });
  return new Promise<MeshData>((resolve, reject) => {
    worker.addEventListener('message', ({ data }: MessageEvent<MeshReply>) => {
      if ('mesh' in data) resolve(data.mesh);
      else reject(new FileError(data.problem));
    });
    // The worker reports file problems itself, so this is usually the phone running out of memory.
    worker.addEventListener('error', () => reject(new FileError('too-heavy')));
    worker.postMessage(request);
  }).finally(() => worker.terminate());
}
