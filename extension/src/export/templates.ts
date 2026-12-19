import type { ExportDoc, ExportedIssue } from './build';
import { formatDuration } from '../core/util';

const TYPE_LABEL = { add: 'Add', change: 'Change', remove: 'Remove', bug: 'Bug' } as const;
const PRIO_LABEL = { low: 'Low', medium: 'Medium', high: 'High', critical: 'Critical' } as const;

const env = (d: ExportDoc) => {
  const e = d.session.env;
  if (!e) return 'unknown';
  return `${e.browser.name} ${e.browser.fullVersion ?? e.browser.version} on ${e.os.name}${e.os.version ? ' ' + e.os.version : ''} (${e.deviceType}, screen ${e.screen.width}×${e.screen.height} @${e.devicePixelRatio}x)`;
};

export function readmeMarkdown(d: ExportDoc): string {
  const counts = d.issues.reduce<Record<string, number>>((m, i) => ((m[i.type] = (m[i.type] ?? 0) + 1), m), {});
  return `# ${d.session.name}

Website review feedback exported by **ScoutIssues ${d.generator.version}**: ${d.generator.url}

| | |
|---|---|
| Site | ${d.session.site} |
| Start URL | ${d.session.startUrl} |
| Reviewer | ${d.session.reviewer || 'n/a'} |
| Reviewed | ${d.session.startedAt}${d.session.endedAt ? ` → ${d.session.endedAt}` : ''} |
| Environment | ${env(d)} |
| Issues | ${d.issues.length} (${Object.entries(counts).map(([k, v]) => `${v} ${k}`).join(', ') || 'none'}) |

## What's inside

\`\`\`
README.md                 ← you are here
PROMPT.md                 ← paste this into your AI coding assistant
report.html               ← open in a browser for a visual overview
issues.md                 ← every issue, human-readable
issues.json               ← every issue, machine-readable (schema/issues.schema.json)
session.json              ← reviewer, environment, pages visited, full click/navigation trail
logs/console.json         ← console errors/warnings captured during the review
logs/network.json         ← failed network requests (no bodies) captured during the review
issues/NNN-<slug>/
  full.jpg                ← the whole visible screen when the issue was raised
  annotated.png           ← same screenshot with the reviewer's circles/arrows/notes
  crop.png                ← close-up of only the marked area
  voice.*                 ← reviewer's voice note (only when the text is an untouched transcript or audio-only)
  clip.webm               ← screen recording of a flow (if recorded)
  frames/NNNN.jpg         ← still frames from the recording, one per step
\`\`\`

## How to read an issue

- **description** is the source of truth. When \`descriptionSource\` is \`typed\`, the reviewer wrote or edited it. \`transcript\` means unedited speech-to-text, with the voice note included. \`audio\` means only a voice note exists, so listen to \`voice.*\`.
- **elements[0]** is the best guess for the element the reviewer marked. It includes a CSS selector, XPath, visible text, styles, and a sanitized HTML snippet. Rects are CSS px relative to the viewport.
- **page** has the exact URL, viewport, scroll position, and device pixel ratio, so you can reproduce the same view.
- **console / network / trail** on each issue cover what happened shortly before it was raised.

## Privacy

All data was captured locally in the reviewer's browser. Typed input values are never recorded. Text fields are blurred in screenshots and recordings when masking is enabled.
`;
}

export function promptMarkdown(d: ExportDoc): string {
  return `# Prompt for your AI coding assistant

Copy everything below the line into Claude Code, Cursor, or any coding agent opened in the project that powers **${d.session.site}**. Unzip this folder somewhere the agent can read it.

---

You are fixing website feedback captured with ScoutIssues. The feedback export is in this folder.

1. Read \`issues.json\` (schema: \`schema/issues.schema.json\`). Use \`issues.md\` if you prefer prose.
2. For each issue, in priority order (critical → low):
   - Look at \`assets.annotated\` (what the reviewer circled) and \`assets.crop\` (close-up). If \`assets.frames\` exist, view them in order with \`clip.markers\` to understand the flow.
   - Find the code that renders \`page.path\`, and locate the target using \`elements[0].selector\`, \`elements[0].text\`, \`elements[0].outerHTML\`, and the component structure. Selectors come from the built DOM, so map them back to source components.
   - Apply what \`description\` asks for. \`type\` tells you the intent: **add** something new, **change** what exists, **remove** it, or fix a **bug**. For bugs, use \`console\`, \`network\`, and \`trail\` to find the root cause.
   - If \`descriptionSource\` is \`audio\`, the instruction is only in the voice note. Say so and skip it unless you can transcribe audio.
3. Keep changes minimal and consistent with the existing design system. Don't change unrelated code.
4. When done, reply with a checklist: \`#number title: what you changed (files)\`, plus any issue you could not complete and why.

Reproduction environment: ${env(d)}.
`;
}

function issueMd(i: ExportedIssue): string {
  const el = i.elements[0];
  const lines: string[] = [];
  lines.push(`## #${i.number} · ${i.title}`);
  lines.push('');
  lines.push(`**Type:** ${TYPE_LABEL[i.type]} · **Priority:** ${PRIO_LABEL[i.priority]} · **Page:** [${i.page.path || '/'}](${i.page.url})`);
  lines.push('');
  lines.push(`> ${(i.description || (i.descriptionSource === 'audio' ? '_(voice note only — see voice file)_' : '_(no description)_')).replace(/\n/g, '\n> ')}`);
  lines.push('');
  lines.push(`_Description source: ${i.descriptionSource}_`);
  lines.push('');
  if (i.assets.annotated) lines.push(`![annotated](${i.assets.annotated})`);
  const files = Object.entries(i.assets)
    .filter(([k]) => k !== 'frames')
    .map(([k, v]) => `[${k}](${v})`);
  if (i.assets.frames?.length) files.push(`${i.assets.frames.length} frames in \`${i.folder}/frames/\``);
  lines.push('');
  lines.push(`**Files:** ${files.join(' · ')}`);
  if (el) {
    lines.push('');
    lines.push('**Target element**');
    lines.push('');
    lines.push(`- Selector: \`${el.selector}\``);
    lines.push(`- Path: \`${el.path}\``);
    if (el.text) lines.push(`- Text: "${el.text}"`);
    lines.push(`- Box: ${el.rect.width}×${el.rect.height} at (${el.rect.x}, ${el.rect.y}) in a ${i.page.viewport.width}×${i.page.viewport.height} viewport, scrolled to y=${i.page.scroll.y}`);
    lines.push('');
    lines.push('```html');
    lines.push(el.outerHTML);
    lines.push('```');
    if (i.elements.length > 1) {
      lines.push('');
      lines.push(`Also under the marked area: ${i.elements.slice(1).map((e) => `\`${e.selector}\``).join(', ')}`);
    }
  }
  if (i.clip) {
    lines.push('');
    lines.push(`**Recording** (${formatDuration(i.clip.durationMs)}${i.clip.hasMic ? ', with narration' : ''}):`);
    for (const m of i.clip.markers) lines.push(`- \`${formatDuration(m.at)}\` ${m.label}`);
  }
  const errors = i.console.filter((c) => c.level === 'error' || c.level === 'uncaught' || c.level === 'unhandledrejection');
  if (errors.length || i.network.length) {
    lines.push('');
    lines.push('**Signals before this issue**');
    for (const c of errors.slice(-8)) lines.push(`- console.${c.level}: ${c.message.split('\n')[0]}`);
    for (const n of i.network.slice(-8)) lines.push(`- ${n.method} ${n.url} → ${n.status || n.error || 'failed'}`);
  }
  if (i.trail.length) {
    lines.push('');
    lines.push('<details><summary>Steps leading here</summary>');
    lines.push('');
    for (const t of i.trail) lines.push(`- ${t.type}${t.text ? ` "${t.text}"` : ''}${t.selector ? ` \`${t.selector}\`` : ''} (${t.url})`);
    lines.push('');
    lines.push('</details>');
  }
  return lines.join('\n');
}

export function issuesMarkdown(d: ExportDoc): string {
  return `# Issues: ${d.session.name}

${d.issues.length} issue(s) on **${d.session.site}** by ${d.session.reviewer || 'a reviewer'}. Environment: ${env(d)}.

${d.issues.map(issueMd).join('\n\n---\n\n')}
`;
}

const esc = (s: string) => s.replace(/[&<>"']/g, (c) => ({ '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;', "'": '&#39;' })[c]!);

export function reportHtml(d: ExportDoc): string {
  const cards = d.issues
    .map((i) => {
      const img = i.assets.annotated ?? i.assets.full;
      const el = i.elements[0];
      return `<article class="card">
  <header><span class="num">#${i.number}</span><span class="chip t-${i.type}">${TYPE_LABEL[i.type]}</span><span class="chip p-${i.priority}">${PRIO_LABEL[i.priority]}</span><a class="page" href="${esc(i.page.url)}" target="_blank" rel="noreferrer">${esc(i.page.path || '/')}</a></header>
  <h2>${esc(i.title)}</h2>
  <p class="desc">${esc(i.description || '(voice note only)')}</p>
  ${img ? `<a href="${esc(img)}" target="_blank"><img src="${esc(img)}" alt="Issue ${i.number} screenshot" loading="lazy"></a>` : ''}
  <div class="row">
    ${i.assets.crop ? `<img class="crop" src="${esc(i.assets.crop)}" alt="close-up">` : ''}
    <div class="meta">
      ${el ? `<code class="dom">${esc(el.selector)}</code>${el.text ? `<p class="muted">“${esc(el.text.slice(0, 120))}”</p>` : ''}` : ''}
      ${i.assets.voice ? `<audio controls src="${esc(i.assets.voice)}"></audio>` : ''}
    </div>
  </div>
  ${i.assets.clip ? `<video controls src="${esc(i.assets.clip)}"></video><ol class="markers">${(i.clip?.markers ?? []).map((m) => `<li><span class="ts">${formatDuration(m.at)}</span> ${esc(m.label)}</li>`).join('')}</ol>` : ''}
</article>`;
    })
    .join('\n');
  return `<!doctype html>
<html lang="en"><head><meta charset="utf-8"><meta name="viewport" content="width=device-width,initial-scale=1">
<title>${esc(d.session.name)}: ScoutIssues report</title>
<style>
:root{--v:#E63926;--c:#141413;--cr:#F7F5F0;--b:#0284C7;color-scheme:light dark}
*{box-sizing:border-box}body{margin:0;font:15px/1.5 "Inter","Helvetica Neue",Helvetica,Arial,sans-serif;background:var(--cr);color:var(--c)}
@media (prefers-color-scheme:dark){body{background:var(--c);color:var(--cr)}.card{background:#1f1f1d!important;border-color:#333!important}}
.top{padding:40px 24px 24px;max-width:1100px;margin:auto;border-bottom:3px solid var(--c)}
@media (prefers-color-scheme:dark){.top{border-color:var(--cr)}}
.top h1{font-size:44px;letter-spacing:-.03em;margin:0 0 8px;line-height:1}.top h1 span{color:var(--v)}
.grid{max-width:1100px;margin:auto;padding:24px;display:grid;grid-template-columns:repeat(auto-fill,minmax(480px,1fr));gap:20px}
.card{background:#fff;border:1px solid #e4e0d6;border-radius:18px;padding:18px;display:flex;flex-direction:column;gap:10px}
.card header{display:flex;gap:8px;align-items:center;flex-wrap:wrap}.num{font-weight:800;font-size:18px}
.chip{font-size:12px;font-weight:700;padding:2px 10px;border-radius:99px;border:1.5px solid currentColor}
.t-bug,.p-critical,.p-high{color:var(--v)}.page{margin-left:auto;font-size:13px;color:inherit;opacity:.7}
h2{margin:0;font-size:19px;letter-spacing:-.01em}.desc{margin:0;white-space:pre-wrap}
img,video{width:100%;border-radius:12px;border:1px solid #0002;display:block}.row{display:flex;gap:12px}.crop{width:40%;object-fit:contain;background:#0001}
.meta{flex:1;display:flex;flex-direction:column;gap:6px;min-width:0}.dom{color:var(--b);font:12px ui-monospace,Menlo,monospace;word-break:break-all}
.muted{opacity:.65;margin:0;font-size:13px}audio{width:100%}.markers{margin:0;padding-left:18px;font-size:13px}.ts{color:var(--b);font-family:ui-monospace,monospace;font-weight:700}
</style></head><body>
<section class="top"><h1>${esc(d.session.name)}<span>.</span></h1>
<p>${d.issues.length} issue(s) on <b>${esc(d.session.site)}</b> by ${esc(d.session.reviewer || 'a reviewer')} · ${esc(env(d))}</p></section>
<main class="grid">${cards}</main>
</body></html>`;
}
