import type { ExportDoc } from './build';
import { envLine, formatDate } from './human';

export function promptMarkdown(d: ExportDoc): string {
  const s = d.session;
  return `# ${s.name}

${d.issues.length} issue(s) on **${s.site}**, reviewed by ${s.reviewer || 'a reviewer'} on ${formatDate(s.startedAt)} (${envLine(d)}). Exported with ScoutIssues ${d.generator.version}.

- **People:** open \`human.pdf\`. It has every issue with its screenshot.
- **AI:** unzip this folder where your coding assistant can read it (Claude Code, Cursor, …) in the project behind ${s.site}, and give it everything below the line.

\`\`\`
human.pdf              every issue, laid out for people
PROMPT.md              this file
issues.json            every issue with all technical details
issues/NNN-<slug>/
  screenshot.*         the screen with the reviewer's circles, arrows and notes
  crop.png             close-up of the marked area
  voice.*              voice note (only when the description came from speech)
  clip.webm, frames/   screen recording of a flow, plus one still per step
\`\`\`

---

You are fixing website feedback captured with ScoutIssues. It is in this folder.

1. Read \`issues.json\`. Each entry in \`issues\` has:
   - \`type\`: **add** something new, **change** what is there, **remove** it, or fix a **bug**. Also \`priority\`.
   - \`description\`: what the reviewer wants. This is the source of truth.
     - \`descriptionSource: "typed"\`: the reviewer wrote or edited it.
     - \`"transcript"\`: unedited speech-to-text, so allow for small transcription errors.
     - \`"audio"\`: only \`assets.voice\` has the request. Say so, and skip the issue unless you can transcribe audio.
   - \`page\`: the exact URL, viewport, scroll position and device pixel ratio.
   - \`elements[0]\`: the best guess for the marked element: CSS \`selector\`, \`xpath\`, visible \`text\`, \`styles\` and a sanitized \`outerHTML\`. Rects are CSS px relative to the viewport.
   - \`assets\`: file paths inside this folder.
   - \`console\`, \`network\` and \`trail\`: errors, failed requests and the clicks that came just before the issue.
   - \`clip.markers\`: timestamped steps in the recording.
2. Work through the issues by priority, critical first. For each one:
   - Look at \`assets.screenshot\` to see what was marked, and \`assets.crop\` for a close-up. If there are \`assets.frames\`, view them in order alongside \`clip.markers\` to follow the flow.
   - Find the code that renders \`page.path\`. Locate the target using \`elements[0]\`. Selectors come from the built DOM, so map them back to the source components.
   - Do what \`description\` asks. For bugs, use \`console\`, \`network\` and \`trail\` to find the root cause.
3. Keep changes minimal and consistent with the existing design system. Don't touch unrelated code.
4. When you are done, reply with a checklist: \`#number title: what you changed (files)\`. List any issue you could not complete, and why.
`;
}
