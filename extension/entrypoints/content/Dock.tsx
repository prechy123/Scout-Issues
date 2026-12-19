import { useEffect, useRef, useState } from 'preact/hooks';
import type { TabState } from '@/src/core/messages';
import { patchSettings } from '@/src/core/settings';
import { formatDuration } from '@/src/core/util';
import { LogoMark } from '@/src/ui/Logo';
import { IconCheck, IconCircle, IconList, IconPointer, IconRecord, IconStop, IconX } from '@/src/ui/icons';

interface Props {
  state: TabState;
  drawerOpen: boolean;
  busy?: string;
  disabled: boolean;
  onMark(): void;
  onPick(): void;
  onRecord(): void;
  onStop(): void;
  onCancelRec(): void;
  onToggleDrawer(): void;
  onFinish(): void;
}

export function Dock(p: Props) {
  const [y, setY] = useState(p.state.settings.dockY ?? 0.5);
  const [collapsed, setCollapsed] = useState(false);
  const [confirmFinish, setConfirmFinish] = useState(false);
  const [now, setNow] = useState(Date.now());
  const drag = useRef<{ startY: number; startPos: number; moved: boolean } | null>(null);
  const rec = p.state.rec;

  useEffect(() => {
    if (rec.state !== 'recording') return;
    const t = setInterval(() => setNow(Date.now()), 250);
    return () => clearInterval(t);
  }, [rec.state]);

  const onGripDown = (e: PointerEvent) => {
    drag.current = { startY: e.clientY, startPos: y, moved: false };
    (e.currentTarget as HTMLElement).setPointerCapture(e.pointerId);
  };
  const onGripMove = (e: PointerEvent) => {
    const d = drag.current;
    if (!d) return;
    const dy = e.clientY - d.startY;
    if (Math.abs(dy) > 3) d.moved = true;
    setY(Math.min(0.92, Math.max(0.08, d.startPos + dy / innerHeight)));
  };
  const onGripUp = () => {
    const d = drag.current;
    drag.current = null;
    if (!d) return;
    if (d.moved) void patchSettings({ dockY: y });
    else setCollapsed((c) => !c);
  };

  return (
    <div class={`si-dock ${collapsed ? 'is-collapsed' : ''} ${rec.state === 'recording' ? 'is-recording' : ''}`} style={{ top: `${y * 100}%` }}>
      <button
        class="si-dock-grip"
        title={collapsed ? 'Expand ScoutIssues (drag to move)' : 'Collapse (drag to move)'}
        onPointerDown={onGripDown}
        onPointerMove={onGripMove}
        onPointerUp={onGripUp}
      >
        <LogoMark size={26} />
      </button>

      {!collapsed && (
        <>
          {rec.state === 'idle' && (
            <>
              <DockBtn label="Circle an issue" kbd="⌥⇧M" onClick={p.onMark} disabled={Boolean(p.busy)} primary>
                <IconCircle size={20} />
              </DockBtn>
              <DockBtn label="Pick an element" kbd="⌥⇧P" onClick={p.onPick} disabled={Boolean(p.busy)}>
                <IconPointer size={19} />
              </DockBtn>
              <DockBtn label="Record a clip" kbd="⌥⇧R" onClick={p.onRecord} disabled={Boolean(p.busy)}>
                <IconRecord size={20} />
              </DockBtn>
            </>
          )}
          {rec.state === 'arming' && (
            <div class="si-dock-rec">
              <span class="si-spin" />
              <small>{rec.mode === 'window' ? 'Pick the tab' : 'Starting'}</small>
              <DockBtn label="Cancel recording" onClick={p.onCancelRec}>
                <IconX size={18} />
              </DockBtn>
            </div>
          )}
          {rec.state === 'recording' && (
            <div class="si-dock-rec">
              <span class="si-rec-dot" />
              <small class="si-mono">{formatDuration(now - rec.startedAt)}</small>
              <DockBtn label="Stop & describe" onClick={p.onStop} primary>
                <IconStop size={18} />
              </DockBtn>
            </div>
          )}
          <span class="si-dock-sep" />
          <DockBtn label="Issues" onClick={p.onToggleDrawer} active={p.drawerOpen} disabled={p.disabled}>
            <IconList size={19} />
            {p.state.issueCount > 0 && <span class="si-badge">{p.state.issueCount}</span>}
          </DockBtn>
          <DockBtn label="Finish & export" onClick={() => setConfirmFinish(true)} disabled={p.disabled || Boolean(p.busy)}>
            <IconCheck size={20} />
          </DockBtn>
        </>
      )}

      {p.busy && (
        <div class="si-dock-busy">
          <span class="si-spin" /> {p.busy}
        </div>
      )}

      {confirmFinish && (
        <div class="si-pop" role="dialog">
          <b>Finish this review?</b>
          <p>
            {p.state.issueCount
              ? `You'll check ${p.state.issueCount} issue${p.state.issueCount === 1 ? '' : 's'}, name the zip, and export it.`
              : "You haven't raised any issues yet."}
          </p>
          <div class="si-row">
            <button class="si-btn si-btn-ghost" onClick={() => setConfirmFinish(false)}>
              Keep going
            </button>
            <button
              class="si-btn si-btn-primary"
              onClick={() => {
                setConfirmFinish(false);
                p.onFinish();
              }}
            >
              Finish
            </button>
          </div>
        </div>
      )}
    </div>
  );
}

function DockBtn(props: {
  label: string;
  kbd?: string;
  onClick(): void;
  disabled?: boolean;
  primary?: boolean;
  active?: boolean;
  children: preact.ComponentChildren;
}) {
  return (
    <button
      class={`si-dock-btn ${props.primary ? 'is-primary' : ''} ${props.active ? 'is-active' : ''}`}
      onClick={props.onClick}
      disabled={props.disabled}
      aria-label={props.label}
    >
      {props.children}
      <span class="si-tip">
        {props.label}
        {props.kbd && <kbd>{props.kbd}</kbd>}
      </span>
    </button>
  );
}
