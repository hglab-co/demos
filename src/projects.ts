export interface Project {
  /** Va en la URL: demos.hglab.co/<slug>/. Solo minúsculas, números y guiones. */
  slug: string
  title: string
  description: string
  /** Nombre del service binding en wrangler.jsonc. */
  binding: string
  /** Repositorio público (opcional). */
  repo?: string
  /** Guía de instalación (opcional). */
  guide?: string
}

/** Proyectos con demo. Agregar uno aquí y su binding en wrangler.jsonc (docs/agregar-proyecto.md). */
export const PROJECTS: Project[] = [
  {
    slug: 'meetings',
    title: 'hglab Meetings',
    description: 'Graba tus reuniones y obtén el acta con IA y las tareas con responsable y fecha en un tablero Kanban. La demo usa datos de ejemplo y corre en tu navegador.',
    binding: 'MEETINGS',
    repo: 'https://github.com/hglab-co/meetings',
    guide: 'https://github.com/hglab-co/meetings/blob/main/docs/guia.md',
  },
]

export const SLUG_RE = /^[a-z0-9][a-z0-9-]{0,40}$/
