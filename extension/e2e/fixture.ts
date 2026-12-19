import http from 'node:http';
import type { AddressInfo } from 'node:net';

const page = (title: string, body: string) => `<!doctype html><html><head><meta charset="utf-8"><title>${title}</title>
<style>body{font:16px system-ui;margin:0;background:#fafafa}main{max-width:520px;margin:60px auto;padding:32px;background:#fff;border-radius:16px;box-shadow:0 4px 30px #0001}
h1{margin-top:0}input{display:block;width:100%;padding:10px;margin:8px 0 16px;font-size:16px;box-sizing:border-box}
button{padding:12px 20px;font-size:16px;border-radius:8px;border:0;background:#2f6fed;color:#fff;cursor:pointer}.row{display:flex;gap:8px;margin-top:16px}</style></head>
<body>${body}</body></html>`;

const LOGIN = page(
  'Acme · Sign in',
  `<main>
  <h1 id="title">Welcome back</h1>
  <form class="login" onsubmit="event.preventDefault(); fetch('/api/login?token=abc123', {method:'POST'}).then(r => { if (!r.ok) console.error('Login failed with', r.status) })">
    <label>Email<input name="email" type="email" placeholder="you@acme.test"></label>
    <label>Password<input name="password" type="password" placeholder="••••••••"></label>
    <button id="signin" data-testid="sign-in" type="submit">Sign in</button>
  </form>
  <div class="row"><button id="boom" type="button" onclick="setTimeout(() => { undefinedFn() })">Break something</button>
  <a href="/dashboard" id="go">Dashboard →</a></div>
</main>`,
);

const DASH = page('Acme · Dashboard', `<main><h1>Dashboard</h1><p class="stats">You have <b>3</b> projects.</p><button id="new">New project</button></main>`);

export function startFixture(): Promise<{ url: string; close(): void }> {
  const server = http.createServer((req, res) => {
    if (req.url?.startsWith('/api/login')) {
      res.writeHead(500, { 'content-type': 'application/json' });
      return res.end('{"error":"boom"}');
    }
    res.writeHead(200, { 'content-type': 'text/html' });
    res.end(req.url?.startsWith('/dashboard') ? DASH : LOGIN);
  });
  return new Promise((resolve) =>
    server.listen(0, '127.0.0.1', () => {
      const { port } = server.address() as AddressInfo;
      resolve({ url: `http://127.0.0.1:${port}`, close: () => server.close() });
    }),
  );
}
