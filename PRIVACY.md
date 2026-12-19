# Privacy Policy

_Last updated: December 19, 2026_

ScoutIssues is a browser extension that runs entirely on your device.

**We collect nothing.** ScoutIssues has no servers, no accounts, no analytics and no telemetry. It makes no network requests of its own.

## What the extension stores, locally

While a review is active in a tab, ScoutIssues stores the following in your browser's extension storage (IndexedDB). It stays there until you delete the review from the Library:
- screenshots, annotations, voice notes and screen recordings you create
- page details (URL, title, viewport), browser/OS details, and the elements you mark
- console errors/warnings and **failed** network requests (method, URL with query values removed, status). No request or response bodies, and no headers.
- a trail of clicks and page navigations. **Typed values are never recorded.**

A small script runs on every page to keep a short in-memory buffer of console errors and failed requests. That way, issues you raise can include what went wrong just before. The buffer never leaves the page unless a review is active in that tab.

## When data leaves your device

Only when **you** export a zip and send it to someone.

## Third parties

- **Speech-to-text (Chrome):** If enabled, voice notes are transcribed by the browser's built-in Web Speech API, which Google operates. You can turn this off in Settings. Firefox saves audio only.

## Permissions

| Permission | Why |
|---|---|
| Access to all websites | Show the review dock on any site you choose to review, and read the element you mark |
| `tabs`, `activeTab`, `scripting` | Know which tabs belong to a review, and take screenshots |
| `tabCapture`, `offscreen` (Chrome) | Record clips of the reviewed tab |
| `downloads` | Save the exported zip |
| `storage`, `unlimitedStorage` | Keep your reviews (screenshots and clips can be large) |

Questions: open an issue at https://github.com/prechy123/Scout-Issues/issues
