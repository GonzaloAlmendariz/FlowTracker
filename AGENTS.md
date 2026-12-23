# FlowTracker

Lee primero [`CLAUDE.md`](CLAUDE.md): ahí está lo que hay que saber antes de tocar algo, y vale
igual para Codex.

Codex no carga solo las reglas por área. Antes de editar, abre la que toca:

| Si vas a editar | Lee |
| --- | --- |
| Textos de la app o correos | `.claude/rules/textos.md` |
| Estilos o componentes | `.claude/rules/aspecto.md` |
| `src/data/`, `src/state/` | `.claude/rules/datos.md` |
| `src/sync/`, `src/account/`, `worker/` o la casa | `.claude/rules/casa-y-sync.md` |
| `identity.json`, `brand/`, archivos generados | `.claude/rules/identidad.md` |

Los procedimientos son skills: `.claude/skills/verify/SKILL.md` para mirar una pantalla y
`.claude/skills/publicar/SKILL.md` para publicar.
