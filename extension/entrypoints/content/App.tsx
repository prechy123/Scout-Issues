import { useCallback, useEffect, useRef, useState } from 'preact/hooks';
import { sendBg, type ClipDraft } from '@/src/core/messages';
import type { ElementInfo, IssueDraft, PageInfo, Rect, Shape } from '@/src/core/types';
import { collectEnv, collectPage } from '@/src/capture/env';
import { describeElement, elementsInRect } from '@/src/capture/element-info';
import { composite, crop, thumbnail } from '@/src/capture/image';
import { canvasTextMeasure, padRect, shapesBBox, targetRect } from '@/src/annotate/geometry';
import { bus, useBusEvent, useTabState } from './bus';
import { captureScreen, toJpeg } from './capture';
import { Dock } from './Dock';
import { Picker } from './Picker';
import { Annotator } from './Annotator';
import { Composer, type ComposerResult } from './Composer';
import { Drawer } from './Drawer';

export interface MarkCtx {
  frame: string;
  page: PageInfo;
  initialShapes: Shape[];
  picked?: Element;
  clip?: ClipDraft;
}

export interface MarkResult {
  shapes: Shape[];
  bbox: Rect | null;
  elements: ElementInfo[];
  annotated?: string;
  crop?: string;
  thumb?: string;
}

type Mode =
  | { k: 'idle' }
  | { k: 'busy'; label: string; frame?: string }
  | { k: 'picking'; clip?: ClipDraft }
  | { k: 'annotating'; ctx: MarkCtx }
  | { k: 'composing'; ctx: MarkCtx; result: MarkResult };

export function App() {
  const state = useTabState();
  const [mode, setMode] = useState<Mode>({ k: 'idle' });
  const [drawer, setDrawer] = useState(false);
  const [toast, setToast] = useState<{ text: string; tone?: 'error' } | null>(null);
  const toastTimer = useRef<ReturnType<typeof setTimeout>>(undefined);

  const notify = useCallback((text: string, tone?: 'error') => {
    setToast({ text, tone });
    clearTimeout(toastTimer.current);
    toastTimer.current = setTimeout(() => setToast(null), tone === 'error' ? 5000 : 2600);
  }, []);

  // ------------------------------------------------------------ mark
  const startMark = useCallback(
    async (opts: { picked?: Element; clip?: ClipDraft } = {}) => {
      setDrawer(false);
      setToast(null);
      setMode({ k: 'busy', label: 'Capturing…' });
      try {
        const page = collectPage();
        const frame = await captureScreen();
        const initialShapes: Shape[] = [];
        if (opts.picked) {
          const r = opts.picked.getBoundingClientRect();
          initialShapes.push({ kind: 'rect', x: r.x - 4, y: r.y - 4, w: r.width + 8, h: r.height + 8 });
        }
        setMode({ k: 'annotating', ctx: { frame, page, initialShapes, picked: opts.picked, clip: opts.clip } });
      } catch (e) {
        notify(`Could not capture the screen: ${e instanceof Error ? e.message : e}`, 'error');
        setMode({ k: 'idle' });
      }
    },
    [notify],
  );

  const finishAnnotation = useCallback(async (ctx: MarkCtx, shapes: Shape[]) => {
    // keep the frozen frame on screen while we compose images (no flash of the live page)
    setMode({ k: 'busy', label: 'Preparing…', frame: ctx.frame });
    const measure = canvasTextMeasure();
    const bbox = shapesBBox(shapes, measure);
    const vw = ctx.page.viewport.width;
    const isOurs = (el: Element) => el === bus.host || Boolean(bus.host?.contains(el));
    let targets: Element[] = [];
    if (ctx.picked) targets = [ctx.picked];
    // find elements from what was circled/boxed/pointed at — notes and arrow tails don't widen the target
    const target = targetRect(shapes, measure);
    if (target) for (const el of elementsInRect(target, isOurs)) if (!targets.includes(el) && targets.length < 4) targets.push(el);
    const elements = targets.map(describeElement);
    let annotated: string | undefined;
    let cropped: string | undefined;
    if (shapes.length) {
      annotated = await composite(ctx.frame, shapes, vw);
      if (bbox) cropped = await crop(annotated, padRect(bbox, 28, ctx.page.viewport), vw);
    }
    const thumb = await thumbnail(cropped ?? annotated ?? ctx.frame);
    setMode({ k: 'composing', ctx, result: { shapes, bbox, elements, annotated, crop: cropped, thumb } });
  }, []);

  // ------------------------------------------------------------ clips
  useBusEvent(
    'rec:done',
    useCallback(
      async (draft: ClipDraft) => {
        // capture the end state ourselves so the dock is hidden; fall back to the background's frame
        const frame = (await captureScreen().catch(() => '')) || draft.lastFrame || '';
        const thumb = draft.thumbs.filter(Boolean).at(-1) ?? (frame ? await thumbnail(frame) : undefined);
        setDrawer(false);
        setMode({
          k: 'composing',
          ctx: { frame, page: collectPage(), initialShapes: [], clip: draft },
          result: { shapes: [], bbox: null, elements: [], thumb },
        });
      },
      [],
    ),
  );
  useBusEvent(
    'rec:error',
    useCallback((p: { error: string }) => notify(p.error, 'error'), [notify]),
  );
  useBusEvent(
    'command:mark',
    useCallback(() => {
      if (mode.k === 'idle') void startMark();
    }, [mode.k, startMark]),
  );

  // ------------------------------------------------------------ save
  const save = useCallback(
    async (ctx: MarkCtx, result: MarkResult, c: ComposerResult) => {
      setMode({ k: 'busy', label: 'Saving issue…', frame: result.annotated ?? ctx.frame });
      try {
        const draft: IssueDraft = {
          type: c.type,
          priority: c.priority,
          description: c.description,
          descriptionSource: c.source,
          transcript: c.transcript,
          page: ctx.page,
          env: await collectEnv(),
          elements: result.elements,
          annotation: { shapes: result.shapes, bbox: result.bbox },
          images: {
            full: ctx.frame ? await toJpeg(ctx.frame) : undefined,
            annotated: result.annotated,
            crop: result.crop,
          },
          thumb: result.thumb,
          audio: c.audio,
          clip: ctx.clip?.clip,
        };
        const saved = await sendBg('issue:save', draft);
        notify(`Issue #${saved.number} saved`);
        setMode({ k: 'idle' });
      } catch (e) {
        notify(`Could not save: ${e instanceof Error ? e.message : e}`, 'error');
        setMode({ k: 'composing', ctx, result });
      }
    },
    [notify],
  );

  // ------------------------------------------------------------ keys
  useEffect(() => {
    const onKey = (e: KeyboardEvent) => {
      if (!e.altKey || !e.shiftKey || mode.k !== 'idle') return;
      if (state?.rec.state !== 'idle') return;
      if (e.code === 'KeyP') {
        e.preventDefault();
        setMode({ k: 'picking' });
      }
    };
    window.addEventListener('keydown', onKey, true);
    return () => window.removeEventListener('keydown', onKey, true);
  }, [mode.k, state?.rec.state]);

  if (!state?.active) return null;

  const recording = state.rec.state !== 'idle';

  return (
    <div class="si-root">
      {mode.k === 'busy' && mode.frame && <div class="si-freeze" style={{ backgroundImage: `url(${mode.frame})` }} />}
      {(mode.k === 'idle' || mode.k === 'busy') && (
        <Dock
          state={state}
          drawerOpen={drawer}
          busy={mode.k === 'busy' ? mode.label : undefined}
          onMark={() => void startMark()}
          onPick={() => setMode({ k: 'picking' })}
          onRecord={async () => {
            try {
              await sendBg('rec:start');
            } catch (e) {
              notify(e instanceof Error ? e.message : String(e), 'error');
            }
          }}
          onStop={() => void sendBg('rec:stop')}
          onCancelRec={() => void sendBg('rec:cancel')}
          onToggleDrawer={() => setDrawer((d) => !d)}
          onFinish={async () => {
            try {
              await sendBg('session:finish');
            } catch (e) {
              notify(String(e), 'error');
            }
          }}
          disabled={recording}
        />
      )}
      {drawer && mode.k === 'idle' && <Drawer count={state.issueCount} onClose={() => setDrawer(false)} notify={notify} />}
      {mode.k === 'picking' && (
        <Picker
          onPick={(el) => void startMark({ picked: el, clip: mode.clip })}
          onCancel={() => setMode({ k: 'idle' })}
        />
      )}
      {mode.k === 'annotating' && (
        <Annotator
          frame={mode.ctx.frame}
          initialShapes={mode.ctx.initialShapes}
          hint={mode.ctx.picked ? 'Element selected. Add circles or notes, or continue' : 'Circle what needs attention'}
          onDone={(shapes) => void finishAnnotation(mode.ctx, shapes)}
          onCancel={() => setMode({ k: 'idle' })}
        />
      )}
      {mode.k === 'composing' && (
        <>
          {mode.ctx.frame && <div class="si-freeze" style={{ backgroundImage: `url(${mode.result.annotated ?? mode.ctx.frame})` }} />}
          <Composer
            number={state.issueCount + 1}
            result={mode.result}
            clip={mode.ctx.clip}
            speech={state.settings.speechToText}
            onBack={
              mode.result.shapes.length || mode.ctx.picked
                ? () => setMode({ k: 'annotating', ctx: { ...mode.ctx, initialShapes: mode.result.shapes } })
                : undefined
            }
            onMarkScreen={mode.ctx.clip ? () => void startMark({ clip: mode.ctx.clip }) : undefined}
            onCancel={() => setMode({ k: 'idle' })}
            onSave={(c) => void save(mode.ctx, mode.result, c)}
            notify={notify}
          />
        </>
      )}
      {toast && (
        <div class={`si-toast ${toast.tone === 'error' ? 'is-error' : ''}`} role="status">
          {toast.text}
        </div>
      )}
    </div>
  );
}
