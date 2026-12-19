import { storage } from 'wxt/utils/storage';
import type { RecState } from './messages';
import type { VideoMarker } from './types';

export interface RuntimeState {
  activeSessionId: string | null;
  tabs: number[];
  rec: RecState;
  /** Data gathered while a clip is recording. */
  recSessionId?: string;
  markers: VideoMarker[];
  frameBlobIds: string[];
  recorderWindowId?: number;
}

export const DEFAULT_RUNTIME: RuntimeState = {
  activeSessionId: null,
  tabs: [],
  rec: { state: 'idle' },
  markers: [],
  frameBlobIds: [],
};

export const runtimeItem = storage.defineItem<RuntimeState>('local:runtime', { fallback: DEFAULT_RUNTIME });

let cache: RuntimeState | null = null;
let chain: Promise<unknown> = Promise.resolve();

export async function getRuntime(): Promise<RuntimeState> {
  cache ??= { ...DEFAULT_RUNTIME, ...(await runtimeItem.getValue()) };
  return cache;
}

/** Serialized read-modify-write of runtime state. */
export function updateRuntime(fn: (s: RuntimeState) => RuntimeState | void): Promise<RuntimeState> {
  const next = chain.then(async () => {
    const cur = await getRuntime();
    const draft: RuntimeState = structuredClone(cur);
    const out = fn(draft) ?? draft;
    cache = out;
    await runtimeItem.setValue(out);
    return out;
  });
  chain = next.catch(() => undefined);
  return next;
}
