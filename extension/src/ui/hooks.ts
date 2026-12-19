import { useCallback, useEffect, useRef, useState } from 'preact/hooks';
import { getBlob } from '../core/db';

export function useToast() {
  const [toast, setToast] = useState<string | null>(null);
  const t = useRef<ReturnType<typeof setTimeout>>(undefined);
  const show = useCallback((msg: string, ms = 2800) => {
    setToast(msg);
    clearTimeout(t.current);
    t.current = setTimeout(() => setToast(null), ms);
  }, []);
  return [toast, show] as const;
}

/** Object URL for a stored blob id (revoked on unmount). */
export function useBlobUrl(id?: string) {
  const [url, setUrl] = useState<string>();
  useEffect(() => {
    let u: string | undefined;
    let cancelled = false;
    if (id) {
      void getBlob(id).then((b) => {
        if (!b || cancelled) return;
        u = URL.createObjectURL(b);
        setUrl(u);
      });
    } else setUrl(undefined);
    return () => {
      cancelled = true;
      if (u) URL.revokeObjectURL(u);
    };
  }, [id]);
  return url;
}
