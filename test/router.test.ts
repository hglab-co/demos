import { test } from 'node:test'
import assert from 'node:assert/strict'
import { route, setBase, prefixLocation, scopeCookie, type Env } from '../src/index.ts'

interface Seen { url: string; method: string; headers: Headers; body: string }
/** Servicio falso: guarda lo que recibe y devuelve la respuesta indicada. */
function service(reply: (req: Request) => Response | Promise<Response>) {
  const seen: Seen[] = []
  const f = { fetch: async (req: Request) => { seen.push({ url: req.url, method: req.method, headers: req.headers, body: await req.clone().text() }); return reply(req) } }
  return { seen, binding: f as unknown as Fetcher }
}
const ok = () => new Response('hola', { headers: { 'content-type': 'text/plain' } })
const get = (path: string, env: Env, init: RequestInit = {}) => route(new Request(`https://demos.hglab.co${path}`, init), env)

test('la portada lista las demos con sus enlaces', async () => {
  const r = await get('/', {})
  assert.equal(r.status, 200)
  const t = await r.text()
  assert.match(t, /hglab Meetings/); assert.match(t, /href="\/meetings\/"/); assert.match(t, /Para suscriptores del Laboratorio/); assert.doesNotMatch(t, /gratis|github\.com/i)
})

test('/slug redirige a /slug/ conservando la consulta', async () => {
  const r = await get('/meetings?x=1', {})
  assert.equal(r.status, 308)
  assert.equal(r.headers.get('location'), '/meetings/?x=1')
})

test('slug desconocido o raro: 404 y nunca llega a un servicio', async () => {
  const s = service(ok)
  for (const p of ['/nope/', '/nope', '/MEETINGS/', '/.well-known/x', '/meetings%2f../x/', '/a'.repeat(30) + '/', '/-x/', '/meetings.evil/']) {
    const r = await get(p, { MEETINGS: s.binding })
    assert.equal(r.status, 404, `${p} -> ${r.status}`)
  }
  assert.equal(s.seen.length, 0, 'ninguna petición debió llegar al servicio')
})

test('los segmentos con puntos se normalizan antes de enrutar (no hay forma de escapar del prefijo)', async () => {
  const s = service(ok)
  // %2e%2e equivale a ".."; el navegador/URL lo resuelve a /meetings/, una ruta legítima del mismo proyecto.
  await get('/meetings/a/../b', { MEETINGS: s.binding })
  const escaped = await get('/meetings/%2e%2e/%2e%2e/etc', { MEETINGS: s.binding })
  assert.equal(escaped.status, 404, 'sube a /etc, que no es un proyecto')
  assert.deepEqual(s.seen.map((x) => new URL(x.url).pathname), ['/b'], 'solo lo legítimo llega al servicio')
  assert.ok(s.seen.every((x) => new URL(x.url).host === 'demos.hglab.co'))
})

test('reenvía sin el prefijo, con método, consulta y cuerpo', async () => {
  const s = service(ok)
  await get('/meetings/api/tasks?a=1&b=2', { MEETINGS: s.binding }, { method: 'POST', body: '{"x":1}', headers: { 'content-type': 'application/json', origin: 'https://demos.hglab.co' } })
  assert.equal(s.seen.length, 1)
  const u = new URL(s.seen[0].url)
  assert.equal(u.pathname, '/api/tasks'); assert.equal(u.search, '?a=1&b=2'); assert.equal(u.host, 'demos.hglab.co')
  assert.equal(s.seen[0].method, 'POST'); assert.equal(s.seen[0].body, '{"x":1}')
  assert.equal(s.seen[0].headers.get('origin'), 'https://demos.hglab.co')
})

test('la raíz del proyecto llega como /', async () => {
  const s = service(ok)
  await get('/meetings/', { MEETINGS: s.binding })
  assert.equal(new URL(s.seen[0].url).pathname, '/')
})

test('un doble slash no puede cambiar el destino (//host)', async () => {
  const s = service(ok)
  await get('/meetings//evil.com/x', { MEETINGS: s.binding })
  const u = new URL(s.seen[0].url)
  assert.equal(u.host, 'demos.hglab.co'); assert.equal(u.pathname, '//evil.com/x')
})

test('el prefijo reenviado lo pone el router, no el cliente', async () => {
  const s = service(ok)
  await get('/meetings/x', { MEETINGS: s.binding }, { headers: { 'x-forwarded-prefix': '/otro' } })
  assert.equal(s.seen[0].headers.get('x-forwarded-prefix'), '/meetings')
})

test('HTML: <base href> se reescribe, o se agrega si falta', async () => {
  const withBase = service(() => new Response('<html><head><base href="/"><title>x</title></head></html>', { headers: { 'content-type': 'text/html; charset=utf-8', 'content-length': '999' } }))
  const t = await (await get('/meetings/', { MEETINGS: withBase.binding })).text()
  assert.match(t, /<base href="\/meetings\/">/); assert.ok(!t.includes('<base href="/">'))
  const without = service(() => new Response('<!doctype html><html><head lang="es"><title>x</title></head></html>', { headers: { 'content-type': 'text/html' } }))
  assert.match(await (await get('/meetings/', { MEETINGS: without.binding })).text(), /<head lang="es"><base href="\/meetings\/">/)
  assert.equal(setBase('<head></head>', 'x'), '<head><base href="/x/"></head>')
})

test('lo que no es HTML pasa intacto', async () => {
  const s = service(() => new Response('body{}', { headers: { 'content-type': 'text/css', 'cache-control': 'max-age=60' } }))
  const r = await get('/meetings/styles.css', { MEETINGS: s.binding })
  assert.equal(await r.text(), 'body{}'); assert.equal(r.headers.get('cache-control'), 'max-age=60')
})

test('los redirects internos se quedan dentro del proyecto', async () => {
  const s = service(() => new Response(null, { status: 302, headers: { location: '/api/auth/google/login' } }))
  assert.equal((await get('/meetings/x', { MEETINGS: s.binding })).headers.get('location'), '/meetings/api/auth/google/login')
  assert.equal(prefixLocation('https://accounts.google.com/x', 'meetings'), 'https://accounts.google.com/x')
  assert.equal(prefixLocation('//evil.com/x', 'meetings'), '//evil.com/x')
})

test('las cookies de un proyecto solo viajan a ese proyecto', async () => {
  assert.equal(scopeCookie('a=1; Path=/; HttpOnly', 'meetings'), 'a=1; Path=/meetings/; HttpOnly')
  assert.equal(scopeCookie('a=1; path=/api/auth; Secure', 'meetings'), 'a=1; Path=/meetings/api/auth; Secure')
  assert.equal(scopeCookie('a=1; HttpOnly', 'meetings'), 'a=1; HttpOnly; Path=/meetings/')
  const s = service(() => { const h = new Headers(); h.append('set-cookie', 'a=1; Path=/'); h.append('set-cookie', 'b=2; Path=/x'); return new Response('ok', { headers: h }) })
  const r = await get('/meetings/', { MEETINGS: s.binding })
  assert.deepEqual(r.headers.getSetCookie(), ['a=1; Path=/meetings/', 'b=2; Path=/meetings/x'])
})

test('sin servicio conectado o con servicio caído: 502 amable, no un error feo', async () => {
  assert.equal((await get('/meetings/', {})).status, 502)
  const boom = service(() => { throw new Error('caído') })
  const r = await get('/meetings/', { MEETINGS: boom.binding })
  assert.equal(r.status, 502); assert.match(await r.text(), /no respondió/)
})
