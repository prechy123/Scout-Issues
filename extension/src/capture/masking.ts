const STYLE_ID = 'scoutissues-mask-style';
const CLASS = 'scoutissues-masking';

const CSS = `
html.${CLASS} input[type="password"],
html.${CLASS} input:not([type]),
html.${CLASS} input[type="text"],
html.${CLASS} input[type="email"],
html.${CLASS} input[type="tel"],
html.${CLASS} input[type="number"],
html.${CLASS} input[type="search"],
html.${CLASS} input[type="url"],
html.${CLASS} input[type="date"],
html.${CLASS} textarea,
html.${CLASS} select,
html.${CLASS} [contenteditable=""],
html.${CLASS} [contenteditable="true"] {
  filter: blur(5px) !important;
  transition: none !important;
}`;

let refs = 0;

/** Blur all user-typed fields (on screenshots and recordings). Reference counted. */
export function enableMask() {
  refs++;
  if (!document.getElementById(STYLE_ID)) {
    const s = document.createElement('style');
    s.id = STYLE_ID;
    s.textContent = CSS;
    (document.head ?? document.documentElement).appendChild(s);
  }
  document.documentElement.classList.add(CLASS);
}

export function disableMask() {
  refs = Math.max(0, refs - 1);
  if (refs === 0) document.documentElement.classList.remove(CLASS);
}

export const nextFrame = () => new Promise<void>((r) => requestAnimationFrame(() => requestAnimationFrame(() => r())));
