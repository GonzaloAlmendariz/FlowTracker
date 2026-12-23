---
paths:
  - "identity.json"
  - "src/generated/**"
  - "public/generated/**"
  - "brand/**"
  - ".claude/schema/**"
---

# Identidad de marca

- `identity.json` manda. Los colores, la letra y los logos de `src/generated/` y
  `public/generated/` se compilan desde ahí con `npm run identity:compile`.
- «Flow» es el flujo de gastos e ingresos y «Tracker» es hacerle seguimiento. Los dibujos parten
  de esa idea. La rama que se abre en ramas de colores está descartada: es de otra app.
- La dirección de marca la decide Gonzalo. Propón opciones, no cambies `identity.json` por tu
  cuenta.
- Después de editarlo, compila y valida:

```bash
npm run identity:compile
cd .claude/skills/create-app-identity && node ../../scripts/validate-identity.mjs "$PWD/../../../identity.json"
```

Las skills `*-app-identity` y `govern-visual-harmony` son para un cambio grande de marca y no hacen
falta para retocar una pantalla. No se cargan solas: si Gonzalo pide ese cambio, abre
`.claude/skills/orchestrate-app-identity/SKILL.md`.
