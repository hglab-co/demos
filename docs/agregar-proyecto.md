# Agregar un proyecto a demos.hglab.co

## Qué debe cumplir la demo de un proyecto

1. **Es un Worker aparte** (con *static assets* si es una web), desplegado con su propio nombre, por ejemplo `hglab-<proyecto>-demo`.
2. **Rutas relativas.** La app se sirve en `/NOMBRE/`, no en la raíz. Pon `<base href="/">` en el `<head>` del HTML y usa rutas
   relativas (`styles.css`, `js/app.js`, `fetch('api/algo')`), nunca `/styles.css` ni `fetch('/api/algo')`. El router cambia ese
   `href` a `/NOMBRE/` (o lo agrega si falta). Los enlaces de ancla (`#/ruta`) funcionan igual.
3. **Sin permisos de más.** Una demo pública no debe tener llaves, bases con datos reales ni nada que cueste dinero por uso.
   La receta que usa Meetings: la demo corre **entera en el navegador** (datos de ejemplo en `localStorage`, API simulada) y el
   Worker no tiene bindings ni secretos. Si tu demo necesita servidor, ponle topes por persona y por día y datos aislados.
4. **Cookies y redirects:** cualquier `Path` sirve (el router lo acota a `/NOMBRE/`), y los redirects pueden ser `/x` (se vuelven `/NOMBRE/x`).
5. Dice cómo conseguirlo: si es de pago, enlaza al Laboratorio (`access` en `projects.ts`); **no enlaces repositorios privados ni guías públicas de instalación**.

## Pasos

1. **Despliega la demo del proyecto** y anota el nombre del Worker (por ejemplo `hglab-minuevo-demo`).
2. **`wrangler.jsonc`**: agrega un *service binding*.
   ```jsonc
   "services": [
     { "binding": "MEETINGS", "service": "hglab-meetings-demo" },
     { "binding": "MINUEVO",  "service": "hglab-minuevo-demo" }
   ]
   ```
3. **`src/projects.ts`**: agrega la entrada (el `slug` es la parte de la URL; solo minúsculas, números y guiones).
   ```ts
   { slug: 'minuevo', title: 'Mi nuevo proyecto', description: 'Qué hace, en una o dos frases.',
     binding: 'MINUEVO', repo: 'https://github.com/hglab-co/minuevo', guide: 'https://…' },
   ```
4. **Prueba en local** con los dos Workers (`wrangler dev -c wrangler.jsonc -c ../minuevo/wrangler.demo.toml`) y abre `/minuevo/`.
5. `npm test && npm run typecheck`, y despliega (`npm run deploy`).

Eso es todo: la portada lista el proyecto sola.

## Lista de revisión rápida

- [ ] ¿Carga en `/NOMBRE/` con CSS, JS e imágenes? (si ves la página sin estilos, hay una ruta con `/` inicial)
- [ ] ¿Funcionan las llamadas `fetch`? (abre la consola del navegador y busca 404)
- [ ] ¿Recargar en una subruta funciona?
- [ ] ¿La demo no usa datos reales ni secretos?
- [ ] ¿Dice claramente que es una demo y enlaza a cómo instalarlo?
