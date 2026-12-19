import { finder } from '@medv/finder';
import type { ElementInfo, Rect } from '../core/types';

const STYLE_KEYS = [
  'display', 'position', 'width', 'height', 'margin', 'padding', 'color', 'background-color',
  'background-image', 'font-family', 'font-size', 'font-weight', 'line-height', 'letter-spacing',
  'text-align', 'border', 'border-radius', 'box-shadow', 'opacity', 'z-index', 'gap',
  'flex-direction', 'justify-content', 'align-items', 'overflow', 'cursor',
] as const;

const VALUE_ATTRS = ['value', 'data-value'];
const MAX_HTML = 2000;

export function cssSelector(el: Element): string {
  try {
    return finder(el, {
      timeoutMs: 400,
      // skip ids/classes that look generated (css-modules hashes, emotion, etc.)
      className: (n) => !/^(css|sc|jsx|emotion|svelte)-|[a-z0-9]{6,}_[a-z0-9]{4,}|^_/i.test(n) && !/\d{3,}/.test(n),
      idName: (n) => !/\d{3,}|^:r/.test(n),
      attr: (n) => ['data-testid', 'data-test', 'data-cy', 'name', 'aria-label', 'role'].includes(n),
    });
  } catch {
    return shortPath(el);
  }
}

export function xpath(el: Element): string {
  const parts: string[] = [];
  let node: Element | null = el;
  while (node && node.nodeType === 1) {
    if (node.id && !/\d{3,}/.test(node.id)) {
      parts.unshift(`//*[@id="${node.id}"]`);
      return parts.join('/');
    }
    let i = 1;
    let sib = node.previousElementSibling;
    while (sib) {
      if (sib.tagName === node.tagName) i++;
      sib = sib.previousElementSibling;
    }
    parts.unshift(`${node.tagName.toLowerCase()}[${i}]`);
    node = node.parentElement;
  }
  return '/' + parts.join('/');
}

export function shortPath(el: Element, depth = 5): string {
  const parts: string[] = [];
  let node: Element | null = el;
  while (node && parts.length < depth && node !== document.documentElement) {
    let p = node.tagName.toLowerCase();
    if (node.id) p += `#${node.id}`;
    else {
      const cls = [...node.classList].slice(0, 2);
      if (cls.length) p += '.' + cls.join('.');
    }
    parts.unshift(p);
    node = node.parentElement;
  }
  return parts.join(' > ');
}

/** Strip anything resembling user-typed values from an HTML snippet. */
export function sanitizeHTML(el: Element): string {
  const clone = el.cloneNode(true) as Element;
  const all = [clone, ...clone.querySelectorAll('*')];
  for (const n of all) {
    for (const a of VALUE_ATTRS) if (n.hasAttribute(a)) n.setAttribute(a, '[redacted]');
    if (n instanceof HTMLTextAreaElement) n.textContent = '[redacted]';
    if (n.tagName === 'SCRIPT' || n.tagName === 'STYLE') n.textContent = '';
    if (n.tagName === 'svg' || n.tagName === 'SVG') n.replaceChildren(document.createTextNode('…'));
    // inline base64 is noise
    for (const a of ['src', 'srcset', 'style']) {
      const v = n.getAttribute(a);
      if (v && v.includes('data:')) n.setAttribute(a, v.replace(/data:[^"')\s]+/g, 'data:…'));
    }
  }
  let html = clone.outerHTML.replace(/\s{2,}/g, ' ');
  if (html.length > MAX_HTML) html = html.slice(0, MAX_HTML) + '…<!-- truncated -->';
  return html;
}

function visibleText(el: Element): string {
  if (el instanceof HTMLInputElement || el instanceof HTMLTextAreaElement || el instanceof HTMLSelectElement) {
    return ''; // never capture typed values
  }
  const t = (el as HTMLElement).innerText ?? el.textContent ?? '';
  return t.replace(/\s+/g, ' ').trim().slice(0, 300);
}

const r = (rc: DOMRect | Rect): Rect => ({
  x: Math.round(rc.x),
  y: Math.round(rc.y),
  width: Math.round(rc.width),
  height: Math.round(rc.height),
});

export function describeElement(el: Element): ElementInfo {
  const cs = getComputedStyle(el);
  const styles: Record<string, string> = {};
  for (const k of STYLE_KEYS) {
    const v = cs.getPropertyValue(k);
    if (v && v !== 'none' && v !== 'normal' && v !== 'auto' && v !== '0px') styles[k] = v;
  }
  const rect = el.getBoundingClientRect();
  const attr = (n: string) => el.getAttribute(n) ?? undefined;
  return {
    selector: cssSelector(el),
    xpath: xpath(el),
    tag: el.tagName.toLowerCase(),
    id: el.id || undefined,
    classes: [...el.classList],
    role: attr('role'),
    ariaLabel: attr('aria-label'),
    name: attr('name'),
    type: attr('type'),
    href: (el as HTMLAnchorElement).href || undefined,
    src: (el as HTMLImageElement).currentSrc || attr('src'),
    alt: attr('alt'),
    placeholder: attr('placeholder'),
    testId: attr('data-testid') ?? attr('data-test') ?? attr('data-cy'),
    text: visibleText(el),
    rect: r(rect),
    documentRect: r({ x: rect.x + scrollX, y: rect.y + scrollY, width: rect.width, height: rect.height }),
    styles,
    outerHTML: sanitizeHTML(el),
    path: shortPath(el),
  };
}

const SKIP = new Set(['HTML', 'BODY']);

/** Intersection-over-union of two rects. */
export function iou(a: Rect, b: Rect): number {
  const x1 = Math.max(a.x, b.x);
  const y1 = Math.max(a.y, b.y);
  const x2 = Math.min(a.x + a.width, b.x + b.width);
  const y2 = Math.min(a.y + a.height, b.y + b.height);
  const inter = Math.max(0, x2 - x1) * Math.max(0, y2 - y1);
  const union = a.width * a.height + b.width * b.height - inter;
  return union > 0 ? inter / union : 0;
}

/**
 * Find the page elements under an annotated area.
 * Samples a grid of points, then ranks every hit element (and its ancestors) by how well its
 * box matches the drawn area — so circling a button returns the button, not its container.
 */
export function elementsInRect(rect: Rect, isOurs: (el: Element) => boolean, max = 4): Element[] {
  const hits = new Map<Element, number>();
  const steps = 6;
  for (let i = 0; i <= steps; i++) {
    for (let j = 0; j <= steps; j++) {
      const x = rect.x + (rect.width * i) / steps;
      const y = rect.y + (rect.height * j) / steps;
      if (x < 0 || y < 0 || x > innerWidth || y > innerHeight) continue;
      const el = document.elementsFromPoint(x, y).find((e) => !isOurs(e));
      if (el && !SKIP.has(el.tagName)) hits.set(el, (hits.get(el) ?? 0) + 1);
    }
  }
  if (!hits.size) return [];
  const candidates = new Set<Element>();
  for (const el of hits.keys()) {
    let n: Element | null = el;
    while (n && !SKIP.has(n.tagName)) {
      candidates.add(n);
      n = n.parentElement;
    }
  }
  const scored = [...candidates]
    .map((el) => {
      const r = el.getBoundingClientRect();
      return { el, score: iou({ x: r.x, y: r.y, width: r.width, height: r.height }, rect) };
    })
    .filter((c) => c.score > 0)
    .sort((a, b) => b.score - a.score);
  const out: Element[] = [];
  const best = scored[0]?.el;
  if (best) out.push(best);
  // then the most frequently hit leaf elements that aren't the best match or inside it
  for (const [e] of [...hits.entries()].sort((a, b) => b[1] - a[1])) {
    if (out.length >= max) break;
    if (!out.some((o) => o === e || o.contains(e))) out.push(e);
  }
  return out;
}
