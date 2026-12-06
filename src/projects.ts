export interface Project {
  /** Va en la URL: demos.hglab.co/<slug>/. Solo minúsculas, números y guiones. */
  slug: string
  title: string
  description: string
  /** Nombre del service binding en wrangler.jsonc. */
  binding: string
  /** Dónde obtenerlo (por ejemplo la página del Laboratorio, solo para suscriptores). */
  access?: string
}

/** Proyectos con demo. Agregar uno aquí y su binding en wrangler.jsonc (docs/agregar-proyecto.md). */
export const PROJECTS: Project[] = [
  {
    slug: 'meetings',
    title: 'hglab Meetings',
    description: 'Graba tus reuniones y obtén el acta con IA y las tareas con responsable y fecha en un tablero Kanban. La demo usa datos de ejemplo y corre en tu navegador. Disponible para suscriptores del Laboratorio.',
    binding: 'MEETINGS',
    access: 'https://hglab.co/laboratorio/meetings',
  },
  {
    slug: 'poda',
    title: 'Poda',
    description: 'Pega tu estado de cuenta y ve en segundos qué suscripciones te cobran cada mes, cuánto suman al año, cuáles subieron de precio y cómo cancelarlas. Todo corre en tu navegador: no pide la clave del banco.',
    binding: 'PODA',
  },
]

export const SLUG_RE = /^[a-z0-9][a-z0-9-]{0,40}$/
