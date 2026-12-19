import { useEffect, useRef, useState } from 'preact/hooks';
import type { Shape } from '@/src/core/types';
import { drawShape } from '@/src/annotate/geometry';
import { IconArrow, IconCheck, IconPen, IconRect, IconRedo, IconText, IconUndo, IconX } from '@/src/ui/icons';

type Tool = 'pen' | 'rect' | 'arrow' | 'text';

const TOOLS: { id: Tool; label: string; key: string; Icon: typeof IconPen }[] = [
  { id: 'pen', label: 'Draw / circle', key: 'D', Icon: IconPen },
  { id: 'rect', label: 'Box', key: 'B', Icon: IconRect },
  { id: 'arrow', label: 'Arrow', key: 'A', Icon: IconArrow },
  { id: 'text', label: 'Text note', key: 'T', Icon: IconText },
];

interface Props {
  frame: string;
  initialShapes: Shape[];
  hint: string;
  onDone(shapes: Shape[]): void;
  onCancel(): void;
}

export function Annotator({ frame, initialShapes, hint, onDone, onCancel }: Props) {
  const canvas = useRef<HTMLCanvasElement>(null);
  const [tool, setTool] = useState<Tool>('pen');
  const [shapes, setShapes] = useState<Shape[]>(initialShapes);
  const [redo, setRedo] = useState<Shape[]>([]);
  const [draft, setDraft] = useState<Shape | null>(null);
  const [textAt, setTextAt] = useState<{ x: number; y: number } | null>(null);
  const [text, setText] = useState('');
  const textInput = useRef<HTMLInputElement>(null);

  // draw
  useEffect(() => {
    const c = canvas.current;
    if (!c) return;
    const dpr = devicePixelRatio || 1;
    if (c.width !== innerWidth * dpr) {
      c.width = innerWidth * dpr;
      c.height = innerHeight * dpr;
    }
    const ctx = c.getContext('2d')!;
    ctx.clearRect(0, 0, c.width, c.height);
    for (const s of shapes) drawShape(ctx, s, dpr);
    if (draft) drawShape(ctx, draft, dpr);
  }, [shapes, draft]);

  const commit = (s: Shape) => {
    setShapes((prev) => [...prev, s]);
    setRedo([]);
  };
  const undo = () => {
    setShapes((prev) => {
      if (!prev.length) return prev;
      setRedo((r) => [...r, prev[prev.length - 1]!]);
      return prev.slice(0, -1);
    });
  };
  const doRedo = () => {
    setRedo((r) => {
      if (!r.length) return r;
      setShapes((prev) => [...prev, r[r.length - 1]!]);
      return r.slice(0, -1);
    });
  };

  // keyboard
  useEffect(() => {
    const onKey = (e: KeyboardEvent) => {
      const t = e.composedPath()[0];
      if (textAt || t instanceof HTMLInputElement || t instanceof HTMLTextAreaElement) return;
      // the page is frozen under us — don't let it scroll
      if ([' ', 'ArrowUp', 'ArrowDown', 'PageUp', 'PageDown', 'Home', 'End'].includes(e.key)) {
        e.preventDefault();
        e.stopPropagation();
        return;
      }
      const k = e.key.toLowerCase();
      if (e.key === 'Escape') {
        e.preventDefault();
        onCancel();
      } else if (e.key === 'Enter') {
        e.preventDefault();
        onDone(shapes);
      } else if ((e.metaKey || e.ctrlKey) && k === 'z') {
        e.preventDefault();
        if (e.shiftKey) doRedo();
        else undo();
      } else if (!e.metaKey && !e.ctrlKey && !e.altKey) {
        const t = TOOLS.find((t) => t.key.toLowerCase() === k);
        if (t) setTool(t.id);
      }
    };
    window.addEventListener('keydown', onKey, true);
    return () => window.removeEventListener('keydown', onKey, true);
  }, [shapes, textAt, onCancel, onDone]);

  const pos = (e: PointerEvent): [number, number] => [e.clientX, e.clientY];

  const onDown = (e: PointerEvent) => {
    if (e.button !== 0) return;
    const [x, y] = pos(e);
    if (tool === 'text') {
      // stop the browser's mousedown focus change from immediately blurring the new input
      e.preventDefault();
      if (textAt && committedFor.current !== textAt && text.trim()) {
        committedFor.current = textAt;
        commit({ kind: 'text', x: textAt.x, y: textAt.y, text: text.trim() });
      }
      setText('');
      setTextAt({ x, y });
      return;
    }
    (e.currentTarget as Element).setPointerCapture(e.pointerId);
    if (tool === 'pen') setDraft({ kind: 'pen', points: [[x, y]] });
    if (tool === 'rect') setDraft({ kind: 'rect', x, y, w: 0, h: 0 });
    if (tool === 'arrow') setDraft({ kind: 'arrow', x1: x, y1: y, x2: x, y2: y });
  };
  const onMove = (e: PointerEvent) => {
    if (!draft) return;
    const [x, y] = pos(e);
    if (draft.kind === 'pen') {
      const last = draft.points[draft.points.length - 1]!;
      if (Math.hypot(last[0] - x, last[1] - y) < 2) return;
      setDraft({ ...draft, points: [...draft.points, [x, y]] });
    } else if (draft.kind === 'rect') setDraft({ ...draft, w: x - draft.x, h: y - draft.y });
    else if (draft.kind === 'arrow') setDraft({ ...draft, x2: x, y2: y });
  };
  const onUp = () => {
    if (!draft) return;
    const tiny =
      (draft.kind === 'rect' && Math.abs(draft.w) < 6 && Math.abs(draft.h) < 6) ||
      (draft.kind === 'arrow' && Math.hypot(draft.x2 - draft.x1, draft.y2 - draft.y1) < 8);
    if (!tiny) commit(draft);
    setDraft(null);
  };

  // idempotent: Enter and the blur fired when the input unmounts must not both commit
  const committedFor = useRef<{ x: number; y: number } | null>(null);
  const commitText = () => {
    if (textAt && committedFor.current !== textAt && text.trim()) {
      committedFor.current = textAt;
      commit({ kind: 'text', x: textAt.x, y: textAt.y, text: text.trim() });
    }
    setTextAt(null);
    setText('');
  };

  return (
    <div class="si-annotator" onWheel={(e) => e.preventDefault()}>
      <div class="si-freeze" style={{ backgroundImage: `url(${frame})` }} />
      <canvas
        ref={canvas}
        class={`si-canvas tool-${tool}`}
        onPointerDown={onDown}
        onPointerMove={onMove}
        onPointerUp={onUp}
        onPointerCancel={onUp}
      />
      {textAt && (
        <input
          ref={(el) => {
            textInput.current = el;
            el?.focus();
          }}
          class="si-text-input"
          style={{ left: `${textAt.x}px`, top: `${textAt.y - 15}px` }}
          value={text}
          placeholder="Type a note…"
          onInput={(e) => setText(e.currentTarget.value)}
          onKeyDown={(e) => {
            if (e.key === 'Enter') {
              e.preventDefault();
              commitText();
            }
            if (e.key === 'Escape') {
              e.preventDefault();
              setTextAt(null);
              setText('');
            }
          }}
          onBlur={() => text.trim() && commitText()}
        />
      )}

      <div class="si-toolbar" role="toolbar">
        <span class="si-toolbar-hint">{shapes.length ? `${shapes.length} mark${shapes.length > 1 ? 's' : ''}` : hint}</span>
        <span class="si-toolbar-sep" />
        {TOOLS.map(({ id, label, key, Icon }) => (
          <button key={id} class={`si-tool ${tool === id ? 'is-active' : ''}`} onClick={() => setTool(id)} aria-label={label} aria-pressed={tool === id}>
            <Icon size={18} />
            <span class="si-tip si-tip-down">
              {label} <kbd>{key}</kbd>
            </span>
          </button>
        ))}
        <span class="si-toolbar-sep" />
        <button class="si-tool" onClick={undo} disabled={!shapes.length} aria-label="Undo">
          <IconUndo size={17} />
          <span class="si-tip si-tip-down">
            Undo <kbd>⌘Z</kbd>
          </span>
        </button>
        <button class="si-tool" onClick={doRedo} disabled={!redo.length} aria-label="Redo">
          <IconRedo size={17} />
          <span class="si-tip si-tip-down">
            Redo <kbd>⇧⌘Z</kbd>
          </span>
        </button>
        <span class="si-toolbar-sep" />
        <button class="si-btn si-btn-ghost si-btn-sm" onClick={onCancel}>
          <IconX size={15} /> Cancel
        </button>
        <button class="si-btn si-btn-primary si-btn-sm" onClick={() => onDone(shapes)}>
          <IconCheck size={15} /> {shapes.length ? 'Describe' : 'Skip marking'}
        </button>
      </div>
    </div>
  );
}
