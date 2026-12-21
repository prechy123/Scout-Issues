/**
 * A tiny PDF writer: standard Helvetica/Courier fonts (WinAnsi), JPEG images,
 * vector shapes and links. No dependencies apart from fflate for compression.
 * Coordinates are top-down (y grows downwards) in PDF points.
 */
import { zlibSync } from 'fflate';

export interface PdfImage {
  /** Baseline JPEG bytes. */
  bytes: Uint8Array;
  width: number;
  height: number;
  components?: number;
}

export type Font = 'R' | 'B' | 'I' | 'M' | 'MB';
export type RGB = [number, number, number];

const FONTS: Record<Font, string> = { R: 'Helvetica', B: 'Helvetica-Bold', I: 'Helvetica-Oblique', M: 'Courier', MB: 'Courier-Bold' };

// Glyph widths for ASCII 32..126 (per 1000 em).
// prettier-ignore
const W_REG = [278,278,355,556,556,889,667,191,333,333,389,584,278,333,278,278,556,556,556,556,556,556,556,556,556,556,278,278,584,584,584,556,1015,667,667,722,722,667,611,778,722,278,500,667,556,833,722,778,667,778,722,667,611,722,667,944,667,667,611,278,278,278,469,556,333,556,556,500,556,556,278,556,556,222,222,500,222,833,556,556,556,556,333,500,278,556,500,722,500,500,500,334,260,334,584];
// prettier-ignore
const W_BOLD = [278,333,474,556,556,889,722,238,333,333,389,584,278,333,278,278,556,556,556,556,556,556,556,556,556,556,333,333,584,584,584,611,975,722,722,722,722,667,611,778,722,278,556,722,611,833,722,778,667,778,722,667,611,722,667,944,667,667,611,333,278,333,584,556,333,556,611,556,611,556,333,611,611,278,278,556,278,889,611,611,611,611,389,556,333,611,556,778,556,556,500,389,280,389,584];

/** Unicode → WinAnsi byte for the 0x80–0x9F block. */
const WIN: Record<number, number> = {
  0x20ac: 0x80, 0x201a: 0x82, 0x0192: 0x83, 0x201e: 0x84, 0x2026: 0x85, 0x2020: 0x86, 0x2021: 0x87, 0x02c6: 0x88,
  0x2030: 0x89, 0x0160: 0x8a, 0x2039: 0x8b, 0x0152: 0x8c, 0x017d: 0x8e, 0x2018: 0x91, 0x2019: 0x92, 0x201c: 0x93,
  0x201d: 0x94, 0x2022: 0x95, 0x2013: 0x96, 0x2014: 0x97, 0x02dc: 0x98, 0x2122: 0x99, 0x0161: 0x9a, 0x203a: 0x9b,
  0x0153: 0x9c, 0x017e: 0x9e, 0x0178: 0x9f,
};
/** [regular, bold] widths for non-ASCII codes we commonly emit. */
const W_SPECIAL: Record<number, [number, number]> = {
  0x80: [556, 556], 0x82: [222, 278], 0x84: [333, 500], 0x85: [1000, 1000], 0x91: [222, 278], 0x92: [222, 278],
  0x93: [333, 500], 0x94: [333, 500], 0x95: [350, 350], 0x96: [556, 556], 0x97: [1000, 1000], 0x99: [1000, 1000],
  0xa0: [278, 278], 0xa9: [737, 737], 0xae: [737, 737], 0xb0: [400, 400], 0xb7: [278, 278], 0xd7: [584, 584],
};
const SUBST: Record<string, string> = {
  '₦': 'NGN ', '₹': 'INR ', '₱': 'PHP ', '₩': 'KRW ', '₺': 'TRY ', '₽': 'RUB ', '→': '->', '←': '<-', '↑': '^', '↓': 'v',
  '✓': 'v', '✔': 'v', '✗': 'x', '✕': 'x', '≥': '>=', '≤': '<=', '≠': '!=', '−': '-', '‐': '-', '‑': '-', '′': "'", '″': '"', '\t': '    ',
};

/** Encode text as WinAnsi (one char per byte). Unsupported characters are transliterated, dropped (emoji) or shown as "?". */
export function winAnsi(s: string): string {
  let out = '';
  for (const ch of s.normalize('NFC')) {
    const cp = ch.codePointAt(0)!;
    if ((cp >= 0x20 && cp <= 0x7e) || (cp >= 0xa0 && cp <= 0xff)) out += ch;
    else if (WIN[cp]) out += String.fromCharCode(WIN[cp]);
    else if (SUBST[ch] !== undefined) out += SUBST[ch];
    else if (cp < 0x20 || /[\p{Extended_Pictographic}\u200b-\u200f\u2060\ufe0e\ufe0f\u20e3]|[\u{1f3fb}-\u{1f3ff}]/u.test(ch)) continue;
    else {
      const base = ch.normalize('NFKD').replace(/\p{M}/gu, '');
      if (!base) continue; // a lone combining mark (e.g. a Yoruba tone mark)
      out += /^[\x20-\x7e]+$/.test(base) ? base : '?';
    }
  }
  return out;
}

function charWidth(code: number, font: Font): number {
  if (font === 'M' || font === 'MB') return 600;
  const bold = font === 'B';
  if (code >= 32 && code <= 126) return (bold ? W_BOLD : W_REG)[code - 32]!;
  const sp = W_SPECIAL[code];
  if (sp) return sp[bold ? 1 : 0];
  const base = String.fromCharCode(code).normalize('NFKD').charCodeAt(0);
  if (base >= 32 && base <= 126) return (bold ? W_BOLD : W_REG)[base - 32]!;
  return 556;
}

/** Width in points of an already-encoded (WinAnsi) string. */
export function measure(encoded: string, font: Font, size: number): number {
  let w = 0;
  for (let i = 0; i < encoded.length; i++) w += charWidth(encoded.charCodeAt(i), font);
  return (w * size) / 1000;
}

/** Word-wrap text to a width. Returns encoded lines. Honors newlines. */
export function wrap(text: string, font: Font, size: number, maxWidth: number): string[] {
  const lines: string[] = [];
  for (const para of text.replace(/\r\n?/g, '\n').split('\n')) {
    const words = winAnsi(para).split(' ');
    let line = '';
    for (let word of words) {
      const candidate = line ? `${line} ${word}` : word;
      if (measure(candidate, font, size) <= maxWidth) {
        line = candidate;
        continue;
      }
      if (line) lines.push(line);
      // hard-break words that are wider than the line (URLs, selectors)
      while (measure(word, font, size) > maxWidth) {
        let n = word.length;
        while (n > 1 && measure(word.slice(0, n), font, size) > maxWidth) n--;
        lines.push(word.slice(0, n));
        word = word.slice(n);
      }
      line = word;
    }
    lines.push(line);
  }
  return lines;
}

/** Shorten an encoded string to fit a width, with an ellipsis. */
export function fit(encoded: string, font: Font, size: number, maxWidth: number): string {
  if (measure(encoded, font, size) <= maxWidth) return encoded;
  const ell = '\x85';
  let n = encoded.length;
  while (n > 0 && measure(encoded.slice(0, n) + ell, font, size) > maxWidth) n--;
  return encoded.slice(0, n).trimEnd() + ell;
}

/** Reads size and colour components from a JPEG's SOF marker. */
export function jpegInfo(b: Uint8Array): { width: number; height: number; components: number } | undefined {
  if (b[0] !== 0xff || b[1] !== 0xd8) return undefined;
  let i = 2;
  while (i + 9 < b.length) {
    if (b[i] !== 0xff) return undefined;
    const m = b[i + 1]!;
    if (m === 0xff) {
      i++;
      continue;
    }
    if (m === 0xd8 || m === 0x01 || (m >= 0xd0 && m <= 0xd7)) {
      i += 2;
      continue;
    }
    const len = (b[i + 2]! << 8) | b[i + 3]!;
    if (m >= 0xc0 && m <= 0xcf && m !== 0xc4 && m !== 0xc8 && m !== 0xcc) {
      return { height: (b[i + 5]! << 8) | b[i + 6]!, width: (b[i + 7]! << 8) | b[i + 8]!, components: b[i + 9]! };
    }
    i += 2 + len;
  }
  return undefined;
}

const esc = (s: string) => s.replace(/[\\()]/g, (c) => '\\' + c).replace(/\r/g, '\\r').replace(/\n/g, '\\n');
const num = (n: number) => (Math.round(n * 100) / 100).toString();
const col = ([r, g, b]: RGB) => `${num(r)} ${num(g)} ${num(b)}`;
export const hex = (h: string): RGB => [1, 3, 5].map((i) => parseInt(h.slice(i, i + 2), 16) / 255) as RGB;

type Link = { x: number; y: number; w: number; h: number } & ({ uri: string } | { page: number });

interface Page {
  ops: string[];
  images: Set<number>;
  links: Link[];
}

export class Pdf {
  readonly width: number;
  readonly height: number;
  readonly pages: Page[] = [];
  private images: PdfImage[] = [];
  private imageIds = new Map<PdfImage, number>();
  title = '';

  constructor(width = 595.28, height = 841.89) {
    this.width = width;
    this.height = height;
  }

  addPage(): number {
    this.pages.push({ ops: [], images: new Set(), links: [] });
    return this.pages.length - 1;
  }

  private get page(): Page {
    if (!this.pages.length) this.addPage();
    return this.pages[this.pages.length - 1]!;
  }

  /** Switch drawing to an earlier page (for footers). */
  on(index: number, draw: () => void) {
    const tail = this.pages.splice(index + 1);
    draw();
    this.pages.push(...tail);
  }

  private Y = (y: number) => num(this.height - y);

  /** Draw an encoded line. `y` is the baseline. */
  text(x: number, y: number, encoded: string, font: Font, size: number, color: RGB) {
    if (!encoded) return;
    this.page.ops.push(`BT /${font} ${num(size)} Tf ${col(color)} rg ${num(x)} ${this.Y(y)} Td (${esc(encoded)}) Tj ET`);
  }

  rect(x: number, y: number, w: number, h: number, opts: { fill?: RGB; stroke?: RGB; lineWidth?: number; radius?: number }) {
    const r = Math.min(opts.radius ?? 0, w / 2, h / 2);
    const ops: string[] = [];
    if (opts.fill) ops.push(`${col(opts.fill)} rg`);
    if (opts.stroke) ops.push(`${col(opts.stroke)} RG ${num(opts.lineWidth ?? 1)} w`);
    if (r <= 0) ops.push(`${num(x)} ${this.Y(y + h)} ${num(w)} ${num(h)} re`);
    else {
      const k = r * 0.5523;
      const [l, t, rt, b] = [x, this.height - y, x + w, this.height - y - h];
      ops.push(
        `${num(l + r)} ${num(t)} m ${num(rt - r)} ${num(t)} l ${num(rt - r + k)} ${num(t)} ${num(rt)} ${num(t - r + k)} ${num(rt)} ${num(t - r)} c`,
        `${num(rt)} ${num(b + r)} l ${num(rt)} ${num(b + r - k)} ${num(rt - r + k)} ${num(b)} ${num(rt - r)} ${num(b)} c`,
        `${num(l + r)} ${num(b)} l ${num(l + r - k)} ${num(b)} ${num(l)} ${num(b + r - k)} ${num(l)} ${num(b + r)} c`,
        `${num(l)} ${num(t - r)} l ${num(l)} ${num(t - r + k)} ${num(l + r - k)} ${num(t)} ${num(l + r)} ${num(t)} c h`,
      );
    }
    ops.push(opts.fill && opts.stroke ? 'B' : opts.fill ? 'f' : 'S');
    this.page.ops.push(`q ${ops.join(' ')} Q`);
  }

  line(x1: number, y1: number, x2: number, y2: number, color: RGB, width = 1) {
    this.page.ops.push(`q ${col(color)} RG ${num(width)} w ${num(x1)} ${this.Y(y1)} m ${num(x2)} ${this.Y(y2)} l S Q`);
  }

  image(img: PdfImage, x: number, y: number, w: number, h: number) {
    let id = this.imageIds.get(img);
    if (id === undefined) {
      id = this.images.push(img) - 1;
      this.imageIds.set(img, id);
    }
    this.page.images.add(id);
    this.page.ops.push(`q ${num(w)} 0 0 ${num(h)} ${num(x)} ${this.Y(y + h)} cm /Im${id} Do Q`);
  }

  link(x: number, y: number, w: number, h: number, target: { uri: string } | { page: number }) {
    this.page.links.push({ x, y, w, h, ...target });
  }

  save(): Uint8Array {
    const enc = new TextEncoder();
    const latin1 = (s: string) => Uint8Array.from(s, (c) => c.charCodeAt(0) & 0xff);
    const objects: Uint8Array[][] = [];
    const reserve = () => objects.push([]) ;
    const set = (id: number, ...parts: (string | Uint8Array)[]) => {
      objects[id - 1] = parts.map((p) => (typeof p === 'string' ? latin1(p) : p));
    };
    const stream = (id: number, dict: string, data: Uint8Array) => set(id, `<< ${dict} /Length ${data.length} >>\nstream\n`, data, '\nendstream');

    const catalog = reserve();
    const pagesId = reserve();
    const fontIds = Object.fromEntries(Object.keys(FONTS).map((f) => [f, reserve()])) as Record<Font, number>;
    const imageObj = this.images.map(() => reserve());
    const pageIds = this.pages.map(() => reserve());
    const infoId = reserve();

    for (const [f, id] of Object.entries(fontIds)) {
      set(id, `<< /Type /Font /Subtype /Type1 /BaseFont /${FONTS[f as Font]} /Encoding /WinAnsiEncoding >>`);
    }
    this.images.forEach((img, i) => {
      const cs = img.components === 1 ? '/DeviceGray' : img.components === 4 ? '/DeviceCMYK /Decode [1 0 1 0 1 0 1 0]' : '/DeviceRGB';
      stream(imageObj[i]!, `/Type /XObject /Subtype /Image /Width ${img.width} /Height ${img.height} /ColorSpace ${cs} /BitsPerComponent 8 /Filter /DCTDecode`, img.bytes);
    });
    const fontRes = Object.entries(fontIds).map(([f, id]) => `/${f} ${id} 0 R`).join(' ');
    this.pages.forEach((p, i) => {
      const contentId = reserve();
      stream(contentId, '/Filter /FlateDecode', zlibSync(latin1(p.ops.join('\n')), { level: 6 }));
      const annots = p.links.map((l) => {
        const id = reserve();
        const rect = `[${num(l.x)} ${num(this.height - l.y - l.h)} ${num(l.x + l.w)} ${num(this.height - l.y)}]`;
        const action = 'uri' in l ? `/A << /S /URI /URI (${esc(encodeURI(decodeURISafe(l.uri)))}) >>` : `/Dest [${pageIds[l.page]} 0 R /XYZ null null null]`;
        set(id, `<< /Type /Annot /Subtype /Link /Rect ${rect} /Border [0 0 0] ${action} >>`);
        return `${id} 0 R`;
      });
      const xobj = [...p.images].map((n) => `/Im${n} ${imageObj[n]} 0 R`).join(' ');
      set(
        pageIds[i]!,
        `<< /Type /Page /Parent ${pagesId} 0 R /MediaBox [0 0 ${num(this.width)} ${num(this.height)}] /Contents ${contentId} 0 R`,
        ` /Resources << /Font << ${fontRes} >>${xobj ? ` /XObject << ${xobj} >>` : ''} >>`,
        annots.length ? ` /Annots [${annots.join(' ')}]` : '',
        ' >>',
      );
    });
    set(pagesId, `<< /Type /Pages /Kids [${pageIds.map((id) => `${id} 0 R`).join(' ')}] /Count ${pageIds.length} >>`);
    set(catalog, `<< /Type /Catalog /Pages ${pagesId} 0 R >>`);
    const d = new Date();
    const pad = (n: number) => String(n).padStart(2, '0');
    const date = `D:${d.getUTCFullYear()}${pad(d.getUTCMonth() + 1)}${pad(d.getUTCDate())}${pad(d.getUTCHours())}${pad(d.getUTCMinutes())}${pad(d.getUTCSeconds())}Z`;
    set(infoId, `<< /Title (${esc(winAnsi(this.title))}) /Producer (ScoutIssues) /CreationDate (${date}) >>`);

    const chunks: Uint8Array[] = [enc.encode('%PDF-1.4\n'), Uint8Array.from([0x25, 0xe2, 0xe3, 0xcf, 0xd3, 0x0a])];
    let offset = chunks.reduce((n, c) => n + c.length, 0);
    const offsets: number[] = [];
    objects.forEach((parts, i) => {
      offsets.push(offset);
      const all = [latin1(`${i + 1} 0 obj\n`), ...parts, latin1('\nendobj\n')];
      for (const c of all) {
        chunks.push(c);
        offset += c.length;
      }
    });
    const xref =
      `xref\n0 ${objects.length + 1}\n0000000000 65535 f \n` +
      offsets.map((o) => `${String(o).padStart(10, '0')} 00000 n \n`).join('') +
      `trailer\n<< /Size ${objects.length + 1} /Root ${catalog} 0 R /Info ${infoId} 0 R >>\nstartxref\n${offset}\n%%EOF\n`;
    chunks.push(latin1(xref));
    const out = new Uint8Array(chunks.reduce((n, c) => n + c.length, 0));
    let p = 0;
    for (const c of chunks) {
      out.set(c, p);
      p += c.length;
    }
    return out;
  }
}

function decodeURISafe(u: string) {
  try {
    return decodeURI(u);
  } catch {
    return u;
  }
}
