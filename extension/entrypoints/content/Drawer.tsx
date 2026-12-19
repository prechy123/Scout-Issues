import { useEffect, useState } from 'preact/hooks';
import { sendBg, type IssueSummary } from '@/src/core/messages';
import { ISSUE_TYPES, PRIORITIES } from '@/src/core/types';
import { IconExternal, IconMic, IconPlay, IconTrash, IconX } from '@/src/ui/icons';

export function Drawer({ count, onClose, notify }: { count: number; onClose(): void; notify(t: string, tone?: 'error'): void }) {
  const [items, setItems] = useState<IssueSummary[] | null>(null);
  const [confirm, setConfirm] = useState<string | null>(null);

  useEffect(() => {
    sendBg('issue:list').then(setItems, () => setItems([]));
  }, [count]);

  const remove = async (id: string) => {
    setConfirm(null);
    setItems((xs) => xs?.filter((x) => x.id !== id) ?? null);
    try {
      await sendBg('issue:delete', { id });
      notify('Issue removed');
    } catch (e) {
      notify(String(e), 'error');
    }
  };

  return (
    <div class="si-drawer" role="dialog" aria-label="Issues">
      <header class="si-drawer-head">
        <b>
          Issues <span class="si-count">{items?.length ?? count}</span>
        </b>
        <button class="si-icon-btn" onClick={onClose} aria-label="Close">
          <IconX size={18} />
        </button>
      </header>
      <div class="si-drawer-list">
        {items === null && <div class="si-empty">Loading…</div>}
        {items?.length === 0 && (
          <div class="si-empty">
            <b>No issues yet.</b>
            <br />
            Circle something on the page to raise your first one.
          </div>
        )}
        {items?.map((i) => (
          <article key={i.id} class="si-item">
            <div class="si-item-thumb">{i.thumb ? <img src={i.thumb} alt="" /> : <span>#{i.number}</span>}</div>
            <div class="si-item-main">
              <div class="si-item-meta">
                <b>#{i.number}</b>
                <span class={`si-tag t-${i.type}`}>{ISSUE_TYPES.find((t) => t.id === i.type)?.label}</span>
                <span class={`si-tag p-${i.priority}`}>{PRIORITIES.find((t) => t.id === i.priority)?.label}</span>
                {i.hasClip && <IconPlay size={12} />}
                {i.hasVoice && <IconMic size={12} />}
              </div>
              <p>{i.description || <i class="si-muted">Voice note</i>}</p>
              <a class="si-item-path" href={i.url} title={i.url}>
                {(() => {
                  let p = i.path;
                  try {
                    p = decodeURIComponent(p);
                  } catch {
                    /* keep raw */
                  }
                  return p.length > 36 ? p.slice(0, 35) + '…' : p;
                })()} {location.href !== i.url && <IconExternal size={11} />}
              </a>
            </div>
            {confirm === i.id ? (
              <div class="si-item-confirm">
                <button class="si-btn si-btn-sm si-btn-danger" onClick={() => void remove(i.id)}>
                  Delete
                </button>
                <button class="si-btn si-btn-sm si-btn-ghost" onClick={() => setConfirm(null)}>
                  Keep
                </button>
              </div>
            ) : (
              <button class="si-icon-btn" onClick={() => setConfirm(i.id)} aria-label={`Delete issue ${i.number}`}>
                <IconTrash size={16} />
              </button>
            )}
          </article>
        ))}
      </div>
      <footer class="si-drawer-foot si-muted">You can edit everything when you finish.</footer>
    </div>
  );
}
