import type { GeneratedStructure } from './generate';
import type { MoleculeProperties } from './types';
import type { LocalInput } from './localDraft';

export { exportedDraft, type LocalInput } from './localDraft';
export type LocalResult = GeneratedStructure & { properties: MoleculeProperties };
export type LocalReply = { model: LocalResult } | { error: string };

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
