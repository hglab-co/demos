import { test } from 'node:test'
import assert from 'node:assert/strict'
import worker from '../src/worker.ts'

const assets = { fetch: async () => new Response('<html>app</html>', { headers: { 'content-type': 'text/html' } }) }
const IMG = 'data:image/jpeg;base64,' + 'A'.repeat(100)
const post = (body: unknown, headers: Record<string, string> = {}) =>
  new Request('https://demos.hglab.co/api/leer-imagen', { method: 'POST', body: JSON.stringify(body), headers: { 'content-type': 'application/json', ...headers } })

test('health y assets', async () => {
  const h = await (await worker.fetch(new Request('https://x/api/health'), { ASSETS: assets })).json()
  assert.equal(h.ok, true); assert.equal(h.photos, false)
  assert.equal(await (await worker.fetch(new Request('https://x/'), { ASSETS: assets })).text(), '<html>app</html>')
  assert.equal((await worker.fetch(new Request('https://x/api/otra'), { ASSETS: assets })).status, 404)
})

test('sin llave responde fallback sin llamar a nadie', async () => {
  const r = await (await worker.fetch(post({ kind: 'ticket', image: IMG }), { ASSETS: assets })).json()
  assert.equal(r.ok, false); assert.equal(r.fallback, true)
})

test('valida tipo, imagen y origen', async () => {
  const env = { ASSETS: assets, ANTHROPIC_API_KEY: 'x' }
  assert.equal((await worker.fetch(post({ kind: 'otro', image: IMG }), env)).status, 400)
  assert.equal((await worker.fetch(post({ kind: 'ticket', image: 'data:text/html;base64,AAAA' }), env)).status, 400)
  assert.equal((await worker.fetch(post({ kind: 'ticket', image: IMG }, { origin: 'https://evil.com' }), env)).status, 403)
  assert.equal((await worker.fetch(new Request('https://x/api/leer-imagen'), env)).status, 405)
})

test('llama a Claude, devuelve texto y aplica el tope por IP', async () => {
  const orig = globalThis.fetch
  let calls = 0
  globalThis.fetch = (async (_u: string, init: RequestInit) => {
    calls++
    const b = JSON.parse(String(init.body))
    assert.equal(b.messages[0].content[0].type, 'image')
    return new Response(JSON.stringify({ content: [{ type: 'text', text: 'SUPER\n2 x PAN 5.00 10.00\nTOTAL 10.00' }] }))
  }) as typeof fetch
  try {
    const env = { ASSETS: assets, ANTHROPIC_API_KEY: 'x', LIMITE_IP_DIA: '2' }
    const h = { 'cf-connecting-ip': '1.2.3.4' }
    const r1 = await (await worker.fetch(post({ kind: 'ticket', image: IMG }, h), env)).json()
    assert.equal(r1.ok, true); assert.match(r1.text, /TOTAL 10.00/)
    await worker.fetch(post({ kind: 'ticket', image: IMG }, h), env)
    const r3 = await worker.fetch(post({ kind: 'ticket', image: IMG }, h), env)
    assert.equal(r3.status, 429); assert.equal(calls, 2)
  } finally { globalThis.fetch = orig }
})
