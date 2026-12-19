import { describe, expect, it } from 'vitest';
import { describeElement, sanitizeHTML, shortPath } from './element-info';

describe('element info', () => {
  it('never leaks typed values', () => {
    document.body.innerHTML = `<form class="login"><input id="pw" type="password" value="hunter2"><textarea>secret notes</textarea><button>Sign in</button></form>`;
    const form = document.querySelector('form')!;
    (document.getElementById('pw') as HTMLInputElement).value = 'typed-secret';
    const html = sanitizeHTML(form);
    expect(html).not.toContain('hunter2');
    expect(html).not.toContain('secret notes');
    expect(html).not.toContain('typed-secret');
    const info = describeElement(document.getElementById('pw')!);
    expect(info.text).toBe('');
    expect(JSON.stringify(info)).not.toContain('hunter2');
  });
  it('describes a button', () => {
    document.body.innerHTML = `<main><form class="login"><button data-testid="submit" class="btn primary">Sign in</button></form></main>`;
    const info = describeElement(document.querySelector('button')!);
    expect(info.tag).toBe('button');
    expect(info.testId).toBe('submit');
    expect(info.text).toBe('Sign in');
    expect(info.selector.length).toBeGreaterThan(0);
    expect(document.querySelector(info.selector)).toBe(document.querySelector('button'));
    expect(shortPath(document.querySelector('button')!)).toContain('form.login > button.btn.primary');
  });
});
