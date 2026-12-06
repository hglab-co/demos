# hglab demos

`demos.hglab.co/NOMBRE_PROYECTO`: un router (un Worker de Cloudflare) que sirve la demo de cada proyecto de
[hglab.co](https://hglab.co) bajo su propia ruta. La portada (`demos.hglab.co`) lista los proyectos.

```
navegador ──▶ demos.hglab.co/meetings/api/x ──▶ [router] ──▶ servicio MEETINGS (hglab-meetings-demo) recibe /api/x
```

- **Cada proyecto es su propio Worker**, con su código y, si hiciera falta, sus datos. El router solo los une con
  *service bindings* (no hay tráfico por internet entre ellos).
- La app ve rutas **sin** el prefijo. El router reescribe `<base href>` a `/NOMBRE/`, acota las cookies a esa ruta y mantiene los
  redirects dentro del proyecto.
- Slugs inválidos o desconocidos dan 404 y nunca llegan a un servicio. Una demo caída da un 502 amable.

## Proyectos

| Ruta | Proyecto | Servicio |
|---|---|---|
| `/meetings/` | hglab Meetings (código privado, para suscriptores del Laboratorio) | `hglab-meetings-demo` |
| `/poda/` | Poda: detector de suscripciones desde el estado de cuenta (código en `proyectos/poda/`) | `hglab-poda-demo` |

## Agregar un proyecto

Mira [docs/agregar-proyecto.md](docs/agregar-proyecto.md). Son tres cambios: desplegar la demo del proyecto, un binding en
`wrangler.jsonc` y una entrada en `src/projects.ts`.

## Desarrollo local

```bash
npm install
# con el repositorio del proyecto al lado (../hglab-meetings), levanta los dos Workers juntos:
npx wrangler dev -c wrangler.jsonc -c ../hglab-meetings/wrangler.demo.toml --port 8802
# abre http://localhost:8802/ y http://localhost:8802/meetings/
npm test && npm run typecheck
```

## Despliegue

Orden importante: **primero** las demos de cada proyecto (los bindings deben apuntar a algo que exista) y **después** el router.

```bash
(cd ../hglab-meetings && npm run deploy:demo)   # crea el Worker hglab-meetings-demo
npm run deploy                                  # crea el Worker hglab-demos y el dominio demos.hglab.co
```

El dominio `demos.hglab.co` requiere que la zona `hglab.co` esté en la misma cuenta de Cloudflare: el despliegue crea el registro DNS solo.

## Licencia

MIT
