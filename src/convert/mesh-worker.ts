/** Reads STL and OBJ files in the background, so the page stays responsive. */
import { FileError, type FileProblem } from '../core/file-check.ts';
import type { MeshData } from './glb.ts';
import { readMesh } from './read-mesh.ts';

export interface MeshRequest {
  format: 'stl' | 'obj';
  file: Blob;
}
export type MeshReply = { mesh: MeshData } | { problem: FileProblem };

const post = (reply: MeshReply, transfer: Transferable[] = []) => self.postMessage(reply, { transfer });

// The OBJ reader warns once per unknown line, which could mean a million warnings.
console.warn = () => {};

self.addEventListener('message', async ({ data }: MessageEvent<MeshRequest>) => {
  try {
    const mesh = readMesh(data.format, await data.file.arrayBuffer());
    post({ mesh }, [mesh.positions.buffer, mesh.normals.buffer]);
  } catch (error) {
    console.error(error);
    post({ problem: error instanceof FileError ? error.problem : 'broken' });
  }
});
