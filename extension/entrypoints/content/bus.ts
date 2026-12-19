import { useEffect, useState } from 'preact/hooks';
import type { TabEvents, TabState } from '@/src/core/messages';

type Events = Pick<TabEvents, 'rec:done' | 'rec:error' | 'command:mark'>;
type Listener<K extends keyof Events> = (payload: Events[K]) => void;

/** Tiny shared store between the content-script entry and the Preact app. */
export const bus = {
  state: null as TabState | null,
  host: null as HTMLElement | null,
  /** Our root element inside the shadow root. */
  container: null as HTMLElement | null,
  stateListeners: new Set<(s: TabState) => void>(),
  listeners: {} as { [K in keyof Events]?: Set<Listener<K>> },
  setState(s: TabState) {
    this.state = s;
    this.stateListeners.forEach((l) => l(s));
  },
  on<K extends keyof Events>(type: K, l: Listener<K>) {
    const map = this.listeners as Record<string, Set<Listener<K>> | undefined>;
    const set = (map[type] ??= new Set<Listener<K>>());
    set.add(l);
    return () => set.delete(l);
  },
  emit<K extends keyof Events>(type: K, payload: Events[K]) {
    (this.listeners[type] as Set<Listener<K>> | undefined)?.forEach((l) => l(payload));
  },
  /** Hide our UI (for screenshots). */
  setHidden(hidden: boolean) {
    // WXT resets the host with `:host { all: initial !important }`, which beats any inline style
    // on the host — so hide the container *inside* the shadow root instead.
    if (this.container) this.container.style.display = hidden ? 'none' : '';
  },
};

export function useTabState() {
  const [s, set] = useState(bus.state);
  useEffect(() => {
    const l = (n: TabState) => set(n);
    bus.stateListeners.add(l);
    return () => void bus.stateListeners.delete(l);
  }, []);
  return s;
}

export function useBusEvent<K extends keyof Events>(type: K, l: Listener<K>) {
  useEffect(() => bus.on(type, l), [type, l]);
}
