import { messagePage, homePage } from './home.ts'
import { PROJECTS, SLUG_RE, type Project } from './projects.ts'

/** Cada proyecto es un service binding; sus nombres salen de PROJECTS[].binding. */
export type Env = Record<string, Fetcher | undefined>

const html = (body: string, status = 200) =>
  new Response(body, { status, headers: { 'content-type': 'text/html; charset=utf-8', 'x-content-type-options': 'nosniff' } })

/** Reescribe `<base href>` para que la app (con rutas relativas) funcione bajo /slug/. Si no hay <base>, lo agrega. */
export function setBase(doc: string, slug: string): string {
  const tag = `<base href="/${slug}/">`
  if (/<base\s[^>]*>/i.test(doc)) return doc.replace(/<base\s[^>]*>/i, tag)
  return doc.replace(/<head(\s[^>]*)?>/i, (m) => `${m}${tag}`)
}

/** Un redirect interno `/x` debe seguir dentro del proyecto: `/slug/x`. Las URL absolutas y `//host` no se tocan. */
export function prefixLocation(loc: string, slug: string): string {
  return loc.startsWith('/') && !loc.startsWith('//') ? `/${slug}${loc}` : loc
}

/** Las cookies de un proyecto no deben viajar a los demás: se acota su Path a /slug. */
export function scopeCookie(cookie: string, slug: string): string {
  const prefix = `/${slug}`
  const re = /;\s*path=([^;]*)/i
  const found = re.exec(cookie)
  if (!found) return `${cookie}; Path=${prefix}/`
  const p = found[1].trim() || '/'
  const scoped = p === '/' ? `${prefix}/` : `${prefix}${p.startsWith('/') ? p : `/${p}`}`
  return cookie.replace(re, `; Path=${scoped}`)
}

export function findProject(slug: string): Project | undefined {
  return SLUG_RE.test(slug) ? PROJECTS.find((p) => p.slug === slug) : undefined
}

export async function route(request: Request, env: Env): Promise<Response> {
  const url = new URL(request.url)
  if (url.pathname === '/' || url.pathname === '') return html(homePage(PROJECTS))
  if (url.pathname === '/robots.txt') return new Response('User-agent: *\nAllow: /\n', { headers: { 'content-type': 'text/plain' } })

  const m = /^\/([^/]+)(\/.*)?$/.exec(url.pathname)
  const project = m ? findProject(m[1]) : undefined
  if (!m || !project) return html(messagePage('No encontramos esa demo', 'Revisa la dirección o mira todas las demos disponibles.'), 404)

  // /slug -> /slug/ (las rutas relativas de la app necesitan la barra final)
  if (!m[2]) return new Response(null, { status: 308, headers: { location: `/${project.slug}/${url.search}` } })

  const service = env[project.binding]
  if (!service) return html(messagePage('Demo no disponible', 'Esta demo todavía no está conectada. Inténtalo más tarde.'), 502)

  // La app ve la ruta sin el prefijo. Se asigna `pathname` (no se reconstruye la URL) para que `//host` no cambie el destino.
  const target = new URL(request.url)
  target.pathname = m[2]
  const headers = new Headers(request.headers)
  headers.delete('x-forwarded-prefix') // nunca confiar en el cliente
  headers.set('x-forwarded-prefix', `/${project.slug}`)
  let res: Response
  try {
    res = await service.fetch(new Request(target, new Request(request, { headers })))
  } catch {
    return html(messagePage('Demo no disponible', 'La demo no respondió. Inténtalo en un momento.'), 502)
  }

  const out = new Headers(res.headers)
  const loc = out.get('location')
  if (loc) out.set('location', prefixLocation(loc, project.slug))
  const cookies = res.headers.getSetCookie()
  if (cookies.length) { out.delete('set-cookie'); for (const c of cookies) out.append('set-cookie', scopeCookie(c, project.slug)) }

  if ((out.get('content-type') ?? '').toLowerCase().startsWith('text/html')) {
    out.delete('content-length')
    return new Response(setBase(await res.text(), project.slug), { status: res.status, statusText: res.statusText, headers: out })
  }
  return new Response(res.body, { status: res.status, statusText: res.statusText, headers: out })
}

export default { fetch: (request: Request, env: Env) => route(request, env) }
