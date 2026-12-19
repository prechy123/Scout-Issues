import { useEffect, useState } from 'preact/hooks';
import { bus } from './bus';

function label(el: Element) {
  let s = el.tagName.toLowerCase();
  if (el.id) s += `#${el.id}`;
  const cls = [...el.classList].filter((c) => c.length < 24).slice(0, 2);
  if (cls.length) s += '.' + cls.join('.');
  return s;
}

/** Devtools-style element picker. Hover highlights, click selects. */
export function Picker({ onPick, onCancel }: { onPick(el: Element): void; onCancel(): void }) {
  const [target, setTarget] = useState<Element | null>(null);
  const [rect, setRect] = useState<DOMRect | null>(null);

  useEffect(() => {
    const ours = (el: EventTarget | null) => el instanceof Node && Boolean(bus.host && (el === bus.host || bus.host.contains(el)));
    const pickAt = (x: number, y: number) => document.elementsFromPoint(x, y).find((e) => !ours(e) && e !== document.documentElement) ?? null;

    const onMove = (e: MouseEvent) => {
      const el = pickAt(e.clientX, e.clientY);
      if (el) {
        setTarget(el);
        setRect(el.getBoundingClientRect());
      }
    };
    const fromUs = (e: Event) => Boolean(bus.host && e.composedPath().includes(bus.host));
    const block = (e: Event) => {
      if (fromUs(e)) return;
      e.preventDefault();
      e.stopPropagation();
      e.stopImmediatePropagation();
    };
    const onClick = (e: MouseEvent) => {
      if (fromUs(e)) return;
      block(e);
      const el = pickAt(e.clientX, e.clientY);
      if (el) onPick(el);
    };
    const onKey = (e: KeyboardEvent) => {
      if (e.key === 'Escape') {
        e.preventDefault();
        onCancel();
      }
      // walk up the tree with ↑ for a broader selection
      if (e.key === 'ArrowUp' && target?.parentElement && target.parentElement !== document.body) {
        e.preventDefault();
        setTarget(target.parentElement);
        setRect(target.parentElement.getBoundingClientRect());
      }
      if (e.key === 'Enter' && target) {
        e.preventDefault();
        onPick(target);
      }
    };
    const onScroll = () => target && setRect(target.getBoundingClientRect());

    window.addEventListener('mousemove', onMove, true);
    for (const t of ['mousedown', 'mouseup', 'pointerdown', 'pointerup', 'dblclick', 'auxclick'] as const) window.addEventListener(t, block, true);
    window.addEventListener('click', onClick, true);
    window.addEventListener('keydown', onKey, true);
    window.addEventListener('scroll', onScroll, true);
    document.documentElement.style.cursor = 'crosshair';
    return () => {
      window.removeEventListener('mousemove', onMove, true);
      for (const t of ['mousedown', 'mouseup', 'pointerdown', 'pointerup', 'dblclick', 'auxclick'] as const) window.removeEventListener(t, block, true);
      window.removeEventListener('click', onClick, true);
      window.removeEventListener('keydown', onKey, true);
      window.removeEventListener('scroll', onScroll, true);
      document.documentElement.style.cursor = '';
    };
  }, [onPick, onCancel, target]);

  const tagBelow = rect ? rect.top < 34 : false;

  return (
    <div class="si-picker">
      <div class="si-topbar">
        <span>
          <b>Pick an element.</b> Click to select. <kbd>↑</kbd> selects the parent, <kbd>Esc</kbd> cancels.
        </span>
        <button class="si-btn si-btn-ghost si-btn-sm" style={{ pointerEvents: 'auto' }} onClick={onCancel}>
          Cancel
        </button>
      </div>
      {rect && target && (
        <>
          {/* Preact 11 no longer appends `px` to numbers — always pass units */}
          <div class="si-hl" style={{ left: `${rect.left}px`, top: `${rect.top}px`, width: `${rect.width}px`, height: `${rect.height}px` }} />
          <div class="si-hl-tag" style={{ left: `${Math.max(4, rect.left)}px`, top: `${tagBelow ? rect.bottom + 6 : rect.top - 28}px` }}>
            {label(target)} <span>{Math.round(rect.width)}×{Math.round(rect.height)}</span>
          </div>
        </>
      )}
    </div>
  );
}
