<p align="center">
  <img src="extension/assets/icon.svg" width="88" alt="ScoutIssues logo" />
</p>

<h1 align="center">ScoutIssues</h1>
<p align="center"><b>Circle it. Say it. Ship it.</b><br/>
Website review feedback your developer, or their AI, can act on immediately.</p>

<p align="center">
  <a href="https://prechy123.github.io/Scout-Issues/">Website</a> ·
  <a href="https://github.com/prechy123/Scout-Issues/releases/latest">Download</a> ·
  <a href="#the-zip">The zip format</a> ·
  <a href="CONTRIBUTING.md">Contributing</a>
</p>

---

ScoutIssues is a free, open-source browser extension for **Chrome and Firefox**. A reviewer opens any website, clicks the extension, and a dock appears on the right edge of the page. From there they can:

- **Circle, box, arrow or label** anything on a frozen screenshot, or **click-to-pick** an exact element.
- **Explain** each issue by typing or **talking**. Voice turns into text as they speak.
- **Record a clip** of a broken flow (login, checkout…). Every click and page change is timestamped.
- Tag each issue: **Add / Change / Remove / Bug** and **Low → Critical**.

When they press **Finish**, they review the list, delete what they don't need, and name the zip. It's downloaded **and** kept in the extension's **Library** for sharing later.

There's no account and no server. Everything stays on the reviewer's machine until they send the zip.

## The zip

```
acme-login-review.zip
├── README.md              what this is, how to read it
├── PROMPT.md              paste into Claude Code / Cursor / any coding agent
├── report.html            visual overview: open in a browser
├── issues.md              every issue, human-readable
├── issues.json            every issue, machine-readable (schema/issues.schema.json)
├── session.json           reviewer, environment, pages visited, full click trail
├── logs/console.json      console errors & warnings during the review
├── logs/network.json      failed requests (method, URL, status; no bodies, no query values)
└── issues/001-change-make-sign-in-full-width/
    ├── full.jpg           the whole visible screen
    ├── annotated.png      the same, with the reviewer's marks
    ├── crop.png           close-up of the marked area
    ├── voice.webm         voice note (only when it's the source of truth)
    ├── clip.webm          screen recording (if recorded)
    └── frames/0001.jpg…   one still per step, so AIs that can't watch video still see the flow
```

Each issue records:
- **Element:** CSS selector, XPath, tag, text, ARIA, `data-testid`, computed styles, sanitized HTML, and box
- **Page:** URL, title, viewport, scroll, DPR, and zoom
- **Environment:** browser + version, OS, device type, screen, language, timezone, and color scheme
- **Signals:** console errors, failed requests, and the steps leading up to the issue

### The voice rule

Voice notes are saved as audio **and** transcribed (in Chrome). If the reviewer **edits the transcript**, the audio is dropped and their text becomes the only source of truth (`descriptionSource: "typed"`). Untouched transcripts ship with the audio (`"transcript"`). Firefox has no built-in speech-to-text, so it saves audio only (`"audio"`).

### Using it with AI

```bash
unzip acme-login-review.zip
claude "Fix everything in ./acme-login-review, follow PROMPT.md"
```

## Install

| | |
|---|---|
| **Chrome / Edge / Brave / Arc** | Download `scoutissues-*-chrome.zip` from [Releases](https://github.com/prechy123/Scout-Issues/releases/latest), unzip it, open `chrome://extensions`, enable **Developer mode**, then **Load unpacked**. |
| **Firefox 140+** | Download `scoutissues-*-firefox.zip`, open `about:debugging#/runtime/this-firefox`, then **Load Temporary Add-on…** and pick the zip. |

Store listings are coming.

## Privacy

- No backend, analytics, or remote code. Fonts are bundled.
- Text inputs are **blurred** in screenshots and recordings (on by default). Typed values are **never** recorded in the click trail or the HTML snippets.
- Network logs keep only **failed** requests, and query-string values are stripped.
- Chrome's speech-to-text is the browser's built-in service, which sends audio to Google. You can turn it off in Settings.

See [PRIVACY.md](PRIVACY.md).

## Browser notes

| | Chrome | Firefox |
|---|---|---|
| Circle / pick / notes | ✅ | ✅ |
| Voice → text | ✅ (Web Speech API) | Audio only |
| Tab recording | ✅ Silent tab capture when Chrome allows it (start with <kbd>Alt+Shift+R</kbd>). Otherwise a small window asks you to pick the tab. | ✅ A small window asks you to pick the tab or window |

Voice notes in the issue form use the website's microphone permission, so the browser asks once per site. Clip narration uses the extension's own permission, which you grant once in Settings.

## Development

Requires Node 20+ and pnpm 10.

```bash
pnpm install
pnpm dev              # Chrome with hot reload (WXT)
pnpm dev:firefox      # Firefox
pnpm test             # unit tests (Vitest)
pnpm build            # production builds for both browsers → extension/.output/
pnpm --filter extension test:e2e          # end-to-end (Playwright + Chromium, needs `pnpm build`)
pnpm site:dev         # landing page (Astro)
```

```
extension/            WXT + Preact + TypeScript
  entrypoints/        background, content (dock/annotator/composer), page-probe (MAIN world),
                      popup, options, review, library, offscreen (Chrome), recorder (Firefox)
  src/core            data model, IndexedDB store, messaging
  src/capture         element info, environment, masking, image compositing
  src/annotate        drawing geometry
  src/voice           voice recorder + the transcript rule
  src/export          zip builder, README/PROMPT/report templates, JSON schema
site/                 Astro landing page (GitHub Pages + Vercel)
packages/brand/       shared design tokens
```

## License

[MIT](LICENSE)
