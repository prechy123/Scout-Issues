# Store listing copy: ScoutIssues

Everything here is ready to paste into the Chrome Web Store and Firefox Add-ons (AMO) forms.

## Files to upload

| What | File |
|---|---|
| Chrome package | `scoutissues-0.1.1-chrome.zip` (GitHub Release v0.1.1, or `extension/.output/`) |
| Firefox package | `scoutissues-0.1.1-firefox.zip` |
| Firefox source code | `scoutissues-0.1.1-sources.zip` |
| Store icon (128×128) | `store/icon-128.png` |
| Screenshots (1280×800) | `store/screenshots/1-…png` to `6-…png` (Chrome allows max 5: skip #4) |
| Small promo tile (440×280) | `store/promo-small-440x280.png` |
| Marquee promo tile (1400×560) | `store/promo-marquee-1400x560.png` |

## Links

- Homepage: https://prechy123.github.io/Scout-Issues/
- Support: https://github.com/prechy123/Scout-Issues/issues
- Privacy policy: https://github.com/prechy123/Scout-Issues/blob/main/PRIVACY.md
- Source code: https://github.com/prechy123/Scout-Issues

---

## Name
ScoutIssues

## Summary (Chrome ≤ 132 chars / Firefox ≤ 250 chars)
Circle issues on any website, explain them by voice or text, record broken flows, and export one AI-ready zip for your developer.

## Description

ScoutIssues turns website feedback into something your developer, or their AI, can act on immediately. No more screenshots and voice notes scattered across WhatsApp.

HOW IT WORKS
1. Open any website and click the ScoutIssues icon → Start reviewing. A dock appears on the right edge.
2. Circle, box, arrow or label anything on a frozen screenshot, or click-to-pick an exact element.
3. Explain each issue by typing or just talking. Voice turns into text as you speak.
4. Record a clip when a flow breaks (login, checkout…). Every click and page change is timestamped.
5. Press Finish: review the list, delete what you don't need, name the zip. It's downloaded and kept in your Library.

WHAT'S IN THE ZIP
• README.md and a ready-to-paste PROMPT.md for Claude Code, Cursor or any coding agent
• issues.json (versioned schema) and issues.md: every issue, machine- and human-readable
• report.html: a visual overview you can open in any browser
• Per issue: the full screen, an annotated copy, a close-up crop, the voice note and the clip with still frames
• The exact element (CSS selector, XPath, text, styles, sanitized HTML), URL, viewport, browser, OS
• Console errors, failed network requests and the clicks that led to each issue

PRIVATE BY DEFAULT
• No account, no server, no analytics. Everything stays on your device until you send the zip.
• Text fields are blurred in screenshots and recordings. Typed values are never recorded.
• Network logs keep only failed requests, with query values removed.
• Free and open source (MIT): https://github.com/prechy123/Scout-Issues

Shortcuts: Alt+Shift+M circle an issue · Alt+Shift+P pick an element · Alt+Shift+R record a clip

## Category
- Chrome: **Developer Tools**
- Firefox: **Web Development** (second: **Other**)

## Tags (Firefox)
feedback, bug report, screenshot, annotation, design review, QA, AI

---

## Chrome: Privacy practices tab

**Single purpose**
ScoutIssues lets a user review a website: mark issues on the page, describe them by text or voice, optionally record a clip of the tab, and export everything as a zip file.

**Permission justifications**

| Permission | Justification |
|---|---|
| Host permission `<all_urls>` | The user can review any website they choose. The content script shows the review dock on pages in an active review, reads the element the user marks (selector, text, styles), and records clicks/navigation as reproduction steps. Nothing is sent anywhere. |
| `activeTab` | Grants access to the tab the user starts a review on from the toolbar button, and enables recording that tab. |
| `tabs` | Tracks which tabs belong to the active review (including pages opened from it), and reads the tab URL for each issue. |
| `scripting` | Injects the review dock into tabs that were already open before the extension was installed or a review was started. |
| `storage` | Saves user settings (reviewer name, privacy toggles) and the state of the current review. |
| `unlimitedStorage` | Reviews contain screenshots, voice notes and screen recordings stored locally in IndexedDB until the user exports or deletes them, which can exceed the default quota. |
| `downloads` | Saves the exported review zip file to the user's Downloads folder, and opens it in the file manager on request. |
| `tabCapture` | Records a video clip of the reviewed tab when the user presses "Record a clip", to show a broken flow. |
| `offscreen` | Hosts the MediaRecorder that encodes the tab recording (required in Manifest V3 because service workers can't use media APIs). |

**Remote code:** No, I am not using remote code. All code is bundled in the package.

**Data usage:** don't tick any data category. ScoutIssues does not collect or transmit user data: everything is processed and stored locally, and only leaves the device when the user exports and shares a zip themselves. Tick all three certifications:
- I do not sell or transfer user data to third parties, outside of the approved use cases
- I do not use or transfer user data for purposes that are unrelated to my item's single purpose
- I do not use or transfer user data to determine creditworthiness or for lending purposes

**Privacy policy URL:** https://github.com/prechy123/Scout-Issues/blob/main/PRIVACY.md

---

## Firefox: Notes to reviewer

ScoutIssues is an open-source website review tool. The package is built with WXT (Vite) from the attached source code.

Build instructions are in SOURCE_CODE_REVIEW.md at the root of the source zip:
  pnpm install --frozen-lockfile
  pnpm --filter extension build:firefox
Output: extension/.output/firefox-mv3/ (identical to the submitted package).

How to test:
1. Open any website (e.g. https://example.com), click the toolbar button, enter a name, click "Start reviewing".
2. Use the dock on the right: "Circle an issue" freezes the page for drawing; "Pick an element" selects a DOM element; "Record a clip" opens a small window asking which tab/window to share.
3. Save an issue, then "Finish & export". A review page opens; "Export zip" downloads the result.

Notes:
- The MAIN-world content script (page-probe) only keeps an in-memory buffer of console errors and failed requests. Nothing is sent unless a review is active in that tab, and then only to the extension's own local storage.
- No remote code, no analytics, no network requests made by the extension.
- data_collection_permissions: none.

## Firefox: Privacy policy (paste as text)
ScoutIssues collects no data. It has no servers, accounts, analytics or telemetry, and makes no network requests of its own. Screenshots, annotations, voice notes, recordings, page details, console errors, failed requests (URL with query values removed, no bodies or headers) and a click trail (never typed values) are stored only in your browser's local extension storage while you review a site, until you delete them. Data leaves your device only when you export a zip and send it to someone yourself. Firefox does not offer built-in speech-to-text, so voice notes are saved as audio only. Full policy: https://github.com/prechy123/Scout-Issues/blob/main/PRIVACY.md
