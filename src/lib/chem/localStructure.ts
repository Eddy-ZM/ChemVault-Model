import type { GeneratedStructure } from './generate';
import type { MoleculeProperties } from './types';

export type LocalInput = { smiles: string; name: string; dimension: 'auto' | '2d'; verifySdf?: string };
export type LocalResult = GeneratedStructure & { properties: MoleculeProperties };
export type LocalReply = { model: LocalResult } | { error: string };

// Never trust arbitrary SDF fields as the identity of the model. Only our
// single-record export format is a candidate. The worker checks the graph.
export function exportedDraft(sdf: string): LocalInput | null {
  if (sdf.length > 2 * 1024 * 1024) return null;
  const match = /^>  <CHEMVAULT_SMILES>\r?\n(\S{1,4096})\r?\n\r?\n\$\$\$\$\s*$/m.exec(sdf);
  if (!match || (sdf.match(/^\$\$\$\$[ \t]*$/gm) || []).length !== 1 ||
      (sdf.match(/<CHEMVAULT_SMILES>/g) || []).length !== 1) return null;
  const [name, header] = sdf.split(/\r?\n/, 2);
  if (name.length > 160 || !/^[23]D$/.test(header?.slice(20, 22))) return null;
  return { name, smiles: match[1], dimension: '2d', verifySdf: sdf };
}

// A conformer search can be CPU-bound. Each request owns its worker, so
// cancellation always interrupts the calculation and discards stale messages.
export function buildLocalStructure(input: LocalInput, signal: AbortSignal): Promise<LocalResult> {
  return new Promise((resolve, reject) => {
    signal.throwIfAborted();
    const worker = new Worker(new URL('./localStructure.worker.ts', import.meta.url), { type: 'module' });
    const finish = () => {
      worker.terminate();
      window.clearTimeout(timeout);
      signal.removeEventListener('abort', abort);
    };
    const fail = (error: Error) => {
      finish();
      reject(error);
    };
    const abort = () => fail(new DOMException('Build cancelled.', 'AbortError'));
    const timeout = window.setTimeout(
      () => fail(new Error('The local build timed out. Try 2D only or a smaller structure.')),
      20000
    );
    signal.addEventListener('abort', abort, { once: true });
    worker.onerror = event => {
      event.preventDefault();
      fail(new Error('The local chemistry engine could not load. Reload the page and try again.'));
    };
    worker.onmessageerror = () => fail(new Error('The local model could not be read. Please retry.'));
    worker.onmessage = ({ data }: MessageEvent<LocalReply>) => {
      if ('error' in data) return fail(new Error(data.error));
      finish();
      resolve(data.model);
    };
    worker.postMessage(input);
  });
}
