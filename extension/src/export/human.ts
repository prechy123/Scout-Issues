/** human.pdf: the review laid out for people, one issue per page. */
import type { ExportDoc, ExportedIssue } from './build';
import { formatDuration } from '../core/util';
import { Pdf, fit, hex, measure, winAnsi, wrap, type Font, type PdfImage, type RGB } from './pdf';

const INK = hex('#141413');
const RED = hex('#E63926');
const BLUE = hex('#0284C7'); // brand rule: only video timestamps + DOM tags
const MUTED = hex('#6B6A65');
const RULE = hex('#DDD8CC');
const CREAM = hex('#F7F5F0');
const WHITE: RGB = [1, 1, 1];

const TYPE = { add: 'Add', change: 'Change', remove: 'Remove', bug: 'Bug' } as const;
const PRIO = { low: 'Low', medium: 'Medium', high: 'High', critical: 'Critical' } as const;

const M = 48; // page margin
const FOOT = 36; // footer band height

/** Images keyed by their asset path in the zip. */
export type PdfImages = Map<string, PdfImage>;

export function envLine(d: ExportDoc): string {
  const e = d.session.env;
  if (!e) return 'Unknown browser';
  return `${e.browser.name} ${e.browser.version} on ${e.os.name}${e.os.version ? ' ' + e.os.version : ''}, screen ${e.screen.width}×${e.screen.height}`;
}

export function formatDate(iso: string | undefined): string {
  if (!iso) return '';
  const d = new Date(iso);
  if (Number.isNaN(d.getTime())) return iso;
  return d.toLocaleString('en-GB', { day: 'numeric', month: 'short', year: 'numeric', hour: '2-digit', minute: '2-digit' });
}

export function humanPdf(d: ExportDoc, images: PdfImages): Uint8Array {
  const pdf = new Pdf();
  pdf.title = `${d.session.name}: website review`;
  const W = pdf.width - M * 2;
  const bottom = pdf.height - M - FOOT;
  let y = 0;

  const newPage = () => {
    pdf.addPage();
    y = M;
  };
  const ensure = (h: number) => {
    if (y + h > bottom) newPage();
  };
  /** Wrapped paragraph; returns height used. */
  const para = (text: string, x: number, width: number, font: Font, size: number, color: RGB, lead = size * 1.35) => {
    for (const ln of wrap(text, font, size, width)) {
      ensure(lead);
      pdf.text(x, y + size, ln, font, size, color);
      y += lead;
    }
  };
  const label = (text: string) => {
    ensure(40);
    pdf.text(M, y + 8, winAnsi(text.toUpperCase()), 'B', 8, MUTED);
    y += 16;
  };
  const chip = (x: number, text: string, style: 'solid' | 'outline' | 'muted') => {
    const enc = winAnsi(text);
    const w = measure(enc, 'B', 9) + 16;
    const color = style === 'muted' ? MUTED : RED;
    pdf.rect(x, y, w, 18, style === 'solid' ? { fill: RED, radius: 9 } : { stroke: style === 'muted' ? MUTED : RED, lineWidth: 1.2, radius: 9 });
    pdf.text(x + 8, y + 12.5, enc, 'B', 9, style === 'solid' ? WHITE : color);
    return x + w + 6;
  };
  /** Draw an image scaled to fit, keeping its aspect ratio. */
  const picture = (img: PdfImage, maxW: number, maxH: number, x = M) => {
    const k = Math.min(maxW / img.width, maxH / img.height);
    const w = img.width * k;
    const h = img.height * k;
    pdf.image(img, x, y, w, h);
    pdf.rect(x, y, w, h, { stroke: RULE, lineWidth: 0.75 });
    return { w, h };
  };

  // ---------------------------------------------------------------- cover
  newPage();
  pdf.text(M, y + 12, 'Scout', 'B', 14, INK);
  pdf.text(M + measure('Scout', 'B', 14), y + 12, 'Issues', 'B', 14, RED);
  const kicker = winAnsi('Website review');
  pdf.text(M + W - measure(kicker, 'R', 10), y + 12, kicker, 'R', 10, MUTED);
  y += 26;
  pdf.rect(M, y, W, 3, { fill: INK });
  y += 30;

  const titleLines = wrap(d.session.name || 'Website review', 'B', 30, W - 20);
  for (const [n, ln] of titleLines.entries()) {
    pdf.text(M, y + 28, ln, 'B', 30, INK);
    if (n === titleLines.length - 1) pdf.text(M + measure(ln, 'B', 30), y + 28, '.', 'B', 30, RED);
    y += 34;
  }
  y += 14;

  const counts = (Object.keys(TYPE) as (keyof typeof TYPE)[])
    .map((t) => [t, d.issues.filter((i) => i.type === t).length] as const)
    .filter(([, n]) => n)
    .map(([t, n]) => `${n} ${TYPE[t]}`)
    .join(', ');
  const meta: [string, string, string?][] = [
    ['Site', d.session.site, d.session.startUrl],
    ['Reviewed by', d.session.reviewer || 'Not given'],
    ['Date', formatDate(d.session.startedAt)],
    ['Browser', envLine(d)],
    ['Issues', `${d.issues.length}${counts ? ` (${counts})` : ''}`],
  ];
  for (const [k, v, href] of meta) {
    pdf.text(M, y + 10, winAnsi(k), 'B', 10, MUTED);
    const enc = fit(winAnsi(v), 'R', 11, W - 100);
    pdf.text(M + 100, y + 10, enc, 'R', 11, INK);
    if (href) pdf.link(M + 100, y - 2, measure(enc, 'R', 11), 16, { uri: href });
    y += 18;
  }
  y += 10;

  const how = wrap(
    'Each issue has its own page with the reviewer’s screenshot. Developers: the same issues, with technical details, are in issues.json. Give PROMPT.md to an AI coding assistant to fix them.',
    'R', 9.5, W - 24,
  );
  pdf.rect(M, y, W, how.length * 13 + 16, { fill: CREAM, radius: 6 });
  y += 9;
  for (const ln of how) {
    pdf.text(M + 12, y + 9.5, ln, 'R', 9.5, INK);
    y += 13;
  }
  y += 29;

  // summary table
  const cols = { num: M, type: M + 30, prio: M + 92, title: M + 160, page: M + W - 110 };
  const header = () => {
    ensure(40);
    for (const [k, x] of [['#', cols.num], ['Type', cols.type], ['Priority', cols.prio], ['Issue', cols.title], ['Page', cols.page]] as const) {
      pdf.text(x, y + 9, winAnsi(k.toUpperCase()), 'B', 8, MUTED);
    }
    y += 14;
    pdf.line(M, y, M + W, y, INK, 1);
  };
  header();
  const pagesPerIssue: number[] = [];
  // rows are drawn after issue pages exist so the links can point to them
  const rowsAt: { page: number; y: number; issue: ExportedIssue }[] = [];
  for (const issue of d.issues) {
    if (y + 24 > bottom) {
      newPage();
      header();
    }
    rowsAt.push({ page: pdf.pages.length - 1, y, issue });
    y += 24;
  }

  // ---------------------------------------------------------------- issues
  for (const issue of d.issues) {
    newPage();
    pagesPerIssue.push(pdf.pages.length - 1);
    drawIssue(issue);
  }

  // summary rows (now that issue pages are known)
  for (const [n, row] of rowsAt.entries()) {
    pdf.on(row.page, () => {
      const i = row.issue;
      const base = row.y + 15;
      pdf.text(cols.num, base, winAnsi(`${i.number}`), 'B', 10, RED);
      pdf.text(cols.type, base, winAnsi(TYPE[i.type]), i.type === 'bug' ? 'B' : 'R', 10, i.type === 'bug' ? RED : INK);
      const hot = i.priority === 'high' || i.priority === 'critical';
      pdf.text(cols.prio, base, winAnsi(PRIO[i.priority]), hot ? 'B' : 'R', 10, hot ? RED : INK);
      pdf.text(cols.title, base, fit(winAnsi(i.title), 'R', 10, cols.page - cols.title - 12), 'R', 10, INK);
      pdf.text(cols.page, base, fit(winAnsi(i.page.path || '/'), 'R', 9, M + W - cols.page), 'R', 9, MUTED);
      pdf.line(M, row.y + 24, M + W, row.y + 24, RULE, 0.5);
      pdf.link(M, row.y, W, 24, { page: pagesPerIssue[n]! });
    });
  }

  // ---------------------------------------------------------------- footers
  const total = pdf.pages.length;
  const footName = fit(winAnsi(d.session.name), 'R', 8, W - 120);
  for (let p = 0; p < total; p++) {
    pdf.on(p, () => {
      const fy = pdf.height - M + 6;
      pdf.line(M, fy - 14, M + W, fy - 14, RULE, 0.5);
      pdf.text(M, fy, footName, 'R', 8, MUTED);
      const right = winAnsi(`Page ${p + 1} of ${total}`);
      pdf.text(M + W - measure(right, 'R', 8), fy, right, 'R', 8, MUTED);
    });
  }
  return pdf.save();

  function drawIssue(i: ExportedIssue) {
    // header row: number + chips
    const numTxt = winAnsi(`#${i.number}`);
    pdf.text(M, y + 24, numTxt, 'B', 28, RED);
    let x = M + measure(numTxt, 'B', 28) + 12;
    const yChips = y;
    y += 7;
    x = chip(x, TYPE[i.type], i.type === 'bug' ? 'solid' : 'outline');
    chip(x, `${PRIO[i.priority]} priority`, i.priority === 'critical' ? 'solid' : i.priority === 'high' ? 'outline' : 'muted');
    y = yChips;
    const of = winAnsi(`Issue ${i.number} of ${d.issues.length}`);
    pdf.text(M + W - measure(of, 'R', 9), y + 20, of, 'R', 9, MUTED);
    y += 40;

    // short descriptions are the headline; long ones get a title + the full text
    const text = i.description.trim();
    const short = !!text && text.length <= 160 && !text.includes('\n');
    para(short ? text : i.title, M, W, 'B', 17, INK, 22);
    y += 2;
    const pageTxt = fit(winAnsi(`Page: ${i.page.url}`), 'R', 9.5, W);
    pdf.text(M, y + 9.5, pageTxt, 'R', 9.5, MUTED);
    pdf.link(M, y - 2, measure(pageTxt, 'R', 9.5), 14, { uri: i.page.url });
    y += 22;

    if (!short) {
      const voiceOnly = !text;
      const body = text || (i.assets.voice ? `The reviewer left a voice note only. Listen to ${i.assets.voice} in the zip.` : 'No description was given.');
      const font: Font = voiceOnly ? 'I' : 'R';
      const lines = wrap(body, font, 12, W - 18);
      if (lines.length * 16.5 < bottom - y) {
        pdf.rect(M, y, 3, lines.length * 16.5 + 2, { fill: RED });
        for (const ln of lines) {
          pdf.text(M + 14, y + 12, ln, font, 12, INK);
          y += 16.5;
        }
      } else para(body, M + 14, W - 18, font, 12, INK, 16.5);
      y += 4;
    }
    if (i.descriptionSource === 'transcript' && i.assets.voice) {
      para(`Transcribed from the reviewer's voice note (${i.assets.voice}).`, M, W, 'I', 9, MUTED, 12);
    }
    y += 14;

    // screenshot
    const shot = i.assets.screenshot ? images.get(i.assets.screenshot) : undefined;
    if (shot) {
      if (bottom - y < 180) newPage();
      label(i.annotation.shapes.length ? 'What the reviewer marked' : 'Screenshot');
      const { h } = picture(shot, W, Math.min(bottom - y, 330));
      y += h + 20;
    }

    // close-up (left) beside the element + error summary (right)
    const crop = i.assets.crop ? images.get(i.assets.crop) : undefined;
    const el = i.elements[0];
    const errors = i.console.filter((c) => c.level === 'error' || c.level === 'uncaught' || c.level === 'unhandledrejection');
    const hasSignals = errors.length > 0 || i.network.length > 0;
    if (crop || el || hasSignals) {
      const dpr = i.page.devicePixelRatio || 1;
      // a CSS pixel is 0.75pt: about twice the size it has in the screenshot above
      const cw = crop ? Math.min(W * 0.55, (crop.width / dpr) * 0.75) : 0;
      const ch = crop ? Math.min(150, (crop.height / crop.width) * cw) : 0;
      ensure(Math.max(ch, 80) + 20);
      const top = y;
      let leftBottom = y;
      if (crop) {
        label('Close-up');
        const { h } = picture(crop, cw, ch);
        leftBottom = y + h;
      }
      const x = crop ? M + cw + 22 : M;
      const cwRight = W - (x - M);
      y = top;
      if (el) {
        pdf.text(x, y + 8, winAnsi('MARKED ELEMENT'), 'B', 8, MUTED);
        y += 16;
        const tag = winAnsi(`<${el.tag}>`);
        pdf.text(x, y + 10, tag, 'MB', 10, BLUE);
        const tx = x + measure(tag, 'MB', 10) + 6;
        const quoted = el.text ? wrap(`“${el.text.replace(/\s+/g, ' ').trim()}”`, 'R', 10.5, x + cwRight - tx) : [];
        const shown = quoted.slice(0, 2);
        if (quoted.length > 2) shown[1] = fit(shown[1]! + '\x85', 'R', 10.5, x + cwRight - tx);
        if (!shown.length) y += 16;
        for (const ln of shown) {
          pdf.text(tx, y + 10, ln, 'R', 10.5, INK);
          y += 14;
        }
        y += 2;
        for (const ln of wrap(el.selector, 'M', 8, cwRight).slice(0, 3)) {
          pdf.text(x, y + 8, ln, 'M', 8, MUTED);
          y += 10.5;
        }
        y += 14;
      }
      if (hasSignals) {
        pdf.text(x, y + 8, winAnsi('ERRORS JUST BEFORE THIS ISSUE'), 'B', 8, MUTED);
        y += 16;
        const parts = [
          errors.length ? `${errors.length} console error${errors.length > 1 ? 's' : ''}` : '',
          i.network.length ? `${i.network.length} failed request${i.network.length > 1 ? 's' : ''}` : '',
        ].filter(Boolean);
        for (const ln of wrap(`${parts.join(' and ')}. Details are in issues.json.`, 'R', 10, cwRight)) {
          pdf.text(x, y + 10, ln, 'R', 10, INK);
          y += 14;
        }
        const n0 = i.network[0];
        const first = errors[0]?.message.split('\n')[0] ?? (n0 ? `${n0.method} ${n0.url.split(/[?#]/)[0]} -> ${n0.status || n0.error || 'failed'}` : '');
        for (const ln of wrap(first.slice(0, 240), 'M', 8, cwRight).slice(0, 4)) {
          pdf.text(x, y + 8, ln, 'M', 8, MUTED);
          y += 10.5;
        }
      }
      y = Math.max(y, leftBottom) + 22;
    }

    // recording
    if (i.clip && i.assets.clip) {
      ensure(60);
      label(`Screen recording, ${formatDuration(i.clip.durationMs)}${i.clip.hasMic ? ', with narration' : ''}`);
      para(`Play ${i.assets.clip} from the zip.`, M, W, 'R', 9.5, MUTED, 13);
      y += 4;
      for (const m of i.clip.markers.slice(0, 14)) {
        ensure(15);
        const ts = winAnsi(formatDuration(m.at));
        pdf.text(M, y + 10, ts, 'MB', 9.5, BLUE);
        pdf.text(M + 44, y + 10, fit(winAnsi(m.label), 'R', 10, W - 44), 'R', 10, INK);
        y += 15;
      }
      if (i.clip.markers.length > 14) para(`…and ${i.clip.markers.length - 14} more steps (see issues.json).`, M + 44, W - 44, 'I', 9, MUTED, 13);
      const frames = (i.assets.frames ?? []).map((p) => images.get(p)).filter((f): f is PdfImage => !!f).slice(0, 4);
      if (frames.length) {
        y += 8;
        const gap = 8;
        const fw = (W - gap * 3) / 4;
        const fh = Math.max(...frames.map((f) => (f.height / f.width) * fw));
        ensure(fh + 10);
        frames.forEach((f, n) => {
          const h = (f.height / f.width) * fw;
          pdf.image(f, M + n * (fw + gap), y, fw, h);
          pdf.rect(M + n * (fw + gap), y, fw, h, { stroke: RULE, lineWidth: 0.75 });
        });
        y += fh + 8;
      }
      y += 10;
    }
  }
}
