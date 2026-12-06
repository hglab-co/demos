// Poda — Worker de la demo. Sirve la app estática y un /api/health.
// Sin secretos ni datos: el análisis del estado de cuenta ocurre 100% en el navegador.
// Los assets se sirven antes que este código; sus cabeceras de seguridad están en public/_headers.
interface Env { ASSETS: { fetch(req: Request): Promise<Response> } }

const SECURITY_HEADERS: Record<string, string> = {
  'Content-Security-Policy': "default-src 'self'; img-src 'self' data: blob:; style-src 'self' 'unsafe-inline'; script-src 'self'; connect-src 'self'; frame-ancestors 'none'; base-uri 'self'",
  'Referrer-Policy': 'no-referrer',
  'X-Content-Type-Options': 'nosniff',
  'Permissions-Policy': 'camera=(), microphone=(), geolocation=()',
}

export default {
  async fetch(req: Request, env: Env): Promise<Response> {
    const url = new URL(req.url)
    if (url.pathname === '/api/health') {
      return Response.json({ ok: true, app: 'poda', processing: 'client-side' })
    }
    const res = await env.ASSETS.fetch(req)
    const out = new Response(res.body, res)
    for (const [k, v] of Object.entries(SECURITY_HEADERS)) out.headers.set(k, v)
    return out
  },
}
