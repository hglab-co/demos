// Poda — Worker. Sirve la app estática (sus cabeceras de seguridad están en public/_headers) y:
//   GET  /api/health
//   POST /api/leer-imagen  { kind: 'ticket'|'estado', image: 'data:image/jpeg;base64,...' } -> { ok, text } | { ok:false, error, fallback:true }
//
// El análisis del estado de cuenta ocurre en el navegador. Solo la lectura de FOTOS pasa por aquí: la imagen se envía a la
// API de Claude para convertirla en texto y no se guarda. Sin ANTHROPIC_API_KEY la ruta responde fallback y la app pide el texto.
// Topes para que el costo no se dispare: por IP por día y global por día (KV opcional; sin KV, tope en memoria por instancia).

interface KV {
  get(key: string): Promise<string | null>
  put(key: string, value: string, opts?: { expirationTtl?: number }): Promise<void>
}
interface Env {
  ASSETS: { fetch(req: Request): Promise<Response> }
  ANTHROPIC_API_KEY?: string
  PODA_KV?: KV
  /** Fotos por IP por día (por defecto 15). */
  LIMITE_IP_DIA?: string
  /** Fotos en total por día, para acotar el gasto (por defecto 2000 ≈ pocos dólares). */
  LIMITE_GLOBAL_DIA?: string
}

const MODEL = 'claude-haiku-5-5'
const MAX_IMAGE_BYTES = 4_500_000 // base64 incluido
const memoria = new Map<string, number>()

const PROMPTS: Record<'ticket' | 'estado', string> = {
  ticket:
    'Transcribe esta factura o ticket de compra a texto plano, una línea por producto con cantidad y precio tal como aparecen ' +
    '(ej. "2 x COCA COLA 2L 15.50 31.00"). Incluye al final las líneas SUBTOTAL, IVA/impuestos, PROPINA, DESCUENTO y TOTAL si existen, ' +
    'y en la primera línea el nombre del comercio y la fecha. No inventes nada que no se lea. Si no es un ticket, responde solo: NO_ES_TICKET.',
  estado:
    'Transcribe los movimientos de este estado de cuenta bancario o de tarjeta a CSV con encabezado "Fecha,Descripción,Monto,Moneda". ' +
    'Fecha en DD/MM/YYYY, Monto positivo para cargos y negativo para abonos/pagos, Moneda con código ISO (GTQ, USD, MXN...). ' +
    'Omite saldos, totales y encabezados de página. No inventes nada que no se lea. Si no es un estado de cuenta, responde solo: NO_ES_ESTADO.',
}

function json(data: unknown, status = 200): Response {
  return new Response(JSON.stringify(data), {
    status,
    headers: { 'content-type': 'application/json; charset=utf-8', 'cache-control': 'no-store', 'x-content-type-options': 'nosniff' },
  })
}

const fallback = (error: string, status = 200) => json({ ok: false, error, fallback: true }, status)

async function contar(env: Env, key: string): Promise<number> {
  if (env.PODA_KV) {
    const n = Number((await env.PODA_KV.get(key)) || '0') + 1
    await env.PODA_KV.put(key, String(n), { expirationTtl: 60 * 60 * 26 })
    return n
  }
  const n = (memoria.get(key) || 0) + 1
  memoria.set(key, n)
  if (memoria.size > 5000) memoria.clear()
  return n
}

async function leerImagen(req: Request, env: Env): Promise<Response> {
  if (!env.ANTHROPIC_API_KEY) return fallback('La lectura de fotos no está activada en esta demo.')
  const len = Number(req.headers.get('content-length') || '0')
  if (len > MAX_IMAGE_BYTES) return fallback('La foto es muy pesada.', 413)

  let body: { kind?: string; image?: string }
  try { body = await req.json() } catch { return fallback('Petición inválida.', 400) }
  const kind = body.kind === 'estado' ? 'estado' : body.kind === 'ticket' ? 'ticket' : null
  const m = typeof body.image === 'string' ? body.image.match(/^data:(image\/(?:jpeg|png|webp|gif));base64,([A-Za-z0-9+/=]+)$/) : null
  if (!kind || !m) return fallback('Formato de imagen no soportado.', 400)
  if (body.image!.length > MAX_IMAGE_BYTES) return fallback('La foto es muy pesada.', 413)

  const dia = new Date().toISOString().slice(0, 10)
  const ip = req.headers.get('cf-connecting-ip') || 'anon'
  const limIp = Number(env.LIMITE_IP_DIA || 15)
  const limGlobal = Number(env.LIMITE_GLOBAL_DIA || 2000)
  if ((await contar(env, `g:${dia}`)) > limGlobal) return fallback('Hoy ya se leyeron muchas fotos. Escribe o pega el texto.', 429)
  if ((await contar(env, `ip:${dia}:${ip}`)) > limIp) return fallback('Llegaste al límite de fotos de hoy. Escribe o pega el texto.', 429)

  let res: Response
  try {
    res = await fetch('https://api.anthropic.com/v1/messages', {
      method: 'POST',
      headers: { 'x-api-key': env.ANTHROPIC_API_KEY, 'anthropic-version': '2023-06-01', 'content-type': 'application/json' },
      body: JSON.stringify({
        model: MODEL,
        max_tokens: 4000,
        // Transcribir no necesita razonar: Haiku 5.5 trae el pensamiento activo por defecto y aquí solo suma costo y demora.
        // `disabled` se acepta en Haiku 5.5 con esfuerzo `high` o menor.
        thinking: { type: 'disabled' },
        output_config: { effort: 'low' },
        messages: [{
          role: 'user',
          content: [
            { type: 'image', source: { type: 'base64', media_type: m[1], data: m[2] } },
            { type: 'text', text: PROMPTS[kind] },
          ],
        }],
      }),
    })
  } catch {
    return fallback('No pude leer la foto ahora.', 502)
  }
  if (!res.ok) return fallback('No pude leer la foto ahora.', 502)
  const data = (await res.json()) as { stop_reason?: string; content?: { type: string; text?: string }[] }
  if (data.stop_reason === 'refusal') return fallback('No pude leer esa imagen.')
  const text = (data.content || []).filter((c) => c.type === 'text').map((c) => c.text || '').join('\n').trim()
  if (!text || /^NO_ES_(TICKET|ESTADO)/.test(text)) {
    return fallback(kind === 'ticket' ? 'No parece una factura o ticket.' : 'No parece un estado de cuenta.')
  }
  return json({ ok: true, text: text.slice(0, 50_000) })
}

export default {
  async fetch(req: Request, env: Env): Promise<Response> {
    const url = new URL(req.url)
    if (url.pathname === '/api/health') {
      return json({ ok: true, app: 'poda', processing: 'client-side', photos: Boolean(env.ANTHROPIC_API_KEY) })
    }
    if (url.pathname === '/api/leer-imagen') {
      if (req.method !== 'POST') return json({ ok: false, error: 'Usa POST.' }, 405)
      const origin = req.headers.get('origin')
      if (origin && new URL(origin).host !== url.host) return json({ ok: false, error: 'Origen no permitido.' }, 403)
      return leerImagen(req, env)
    }
    if (url.pathname.startsWith('/api/')) return json({ ok: false, error: 'No existe.' }, 404)
    return env.ASSETS.fetch(req)
  },
}
