import type { Project } from './projects.ts'

const esc = (s: string) => s.replace(/&/g, '&amp;').replace(/</g, '&lt;').replace(/>/g, '&gt;').replace(/"/g, '&quot;')

const PAGE = (title: string, body: string) => `<!doctype html>
<html lang="es"><head><meta charset="utf-8"><meta name="viewport" content="width=device-width, initial-scale=1">
<title>${esc(title)}</title>
<link rel="preconnect" href="https://fonts.googleapis.com">
<link rel="stylesheet" href="https://fonts.googleapis.com/css2?family=Inter:wght@400;500;600;700;800&display=swap">
<style>
  :root{--bg:#fff;--ink:#0a0a0a;--muted:#6b6b6b;--line:#e8e8e8;--card:#f6f6f6;--accent:#ffe600;--radius:18px}
  @media (prefers-color-scheme:dark){:root{--bg:#0a0a0a;--ink:#fafafa;--muted:#a3a3a3;--line:#2a2a2a;--card:#141414}}
  *{box-sizing:border-box} body{margin:0;background:var(--bg);color:var(--ink);font:16px/1.5 Inter,system-ui,sans-serif}
  main{max-width:880px;margin:0 auto;padding:56px 24px 80px}
  h1{font-size:clamp(2rem,6vw,3rem);line-height:1.05;margin:0 0 12px;font-weight:800;letter-spacing:-.02em}
  .lead{color:var(--muted);font-size:1.1rem;max-width:600px;margin:0 0 40px}
  .grid{display:grid;gap:20px;grid-template-columns:repeat(auto-fill,minmax(300px,1fr))}
  .card{background:var(--card);border:1px solid var(--line);border-radius:var(--radius);padding:24px;display:flex;flex-direction:column;gap:12px}
  .card h2{margin:0;font-size:1.25rem}.card p{margin:0;color:var(--muted);flex:1}
  .row{display:flex;gap:10px;flex-wrap:wrap;align-items:center}
  a.btn{display:inline-block;padding:10px 16px;border-radius:10px;border:2px solid var(--ink);background:var(--accent);color:#0a0a0a;font-weight:700;text-decoration:none}
  a.link{color:var(--ink);font-weight:600}
  footer{margin-top:48px;color:var(--muted);font-size:.9rem}
  .tag{display:inline-block;font-size:.75rem;font-weight:700;background:var(--accent);color:#0a0a0a;border-radius:999px;padding:2px 10px;width:fit-content}
</style></head><body><main>${body}</main></body></html>`

export function homePage(projects: Project[]): string {
  const cards = projects.map((p) => `
    <article class="card"><span class="tag">Demo</span><h2>${esc(p.title)}</h2><p>${esc(p.description)}</p>
      <div class="row"><a class="btn" href="/${esc(p.slug)}/">Probar la demo →</a>
      ${p.guide ? `<a class="link" href="${esc(p.guide)}">Instalar gratis</a>` : ''}
      ${p.repo ? `<a class="link" href="${esc(p.repo)}">Código</a>` : ''}</div></article>`).join('')
  return PAGE('Demos · hglab', `
    <h1>Demos de hglab</h1>
    <p class="lead">Proyectos gratuitos que puedes probar aquí mismo y luego instalar en tu propia cuenta. Las demos usan datos de ejemplo: no hace falta registrarse.</p>
    <section class="grid">${cards || '<p>Pronto habrá demos aquí.</p>'}</section>
    <footer>Hecho por <a class="link" href="https://hglab.co">hglab.co</a></footer>`)
}

export function messagePage(title: string, text: string): string {
  return PAGE(title, `<h1>${esc(title)}</h1><p class="lead">${esc(text)}</p><p><a class="btn" href="/">← Todas las demos</a></p>`)
}
