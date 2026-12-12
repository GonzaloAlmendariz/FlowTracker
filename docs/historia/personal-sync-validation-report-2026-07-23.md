# Informe de validación — captura móvil y sincronización personal

- Fecha de cierre: 2026-07-23.
- Alcance: PWA móvil, relay cifrado Cloudflare Worker + D1 y shell de escritorio Electron.
- Origen: <https://flowtracker-private.flowtracker-gonzalo.workers.dev>.
- Datos usados: perfil limpio y movimientos explícitamente ficticios.
- Resultado: **aprobado**.

## Arquitectura validada

El teléfono y el escritorio conservan su documento financiero local. El Worker transporta eventos
firmados y cifrados; D1 almacena hashes de capabilities, cursores y ciphertext opaco. El escritorio
no necesita estar encendido cuando el teléfono registra el gasto: al abrirse o volver al primer
plano, ejecuta pull y proyecta el evento localmente.

La interfaz web/PWA usa su mismo origen HTTPS. Electron carga el frontend empacado desde
`flowtracker://app` y solo puede conectar al origen HTTPS exacto incorporado durante el build.
El Worker usa una sesión D1 `first-primary` por request de sync, de modo que un teléfono recién
emparejado parte del snapshot cifrado más reciente y no de una réplica que todavía esté atrasada.

## Evidencia por fase

| Fase | Resultado | Evidencia principal |
| --- | --- | --- |
| 0. Alcance y línea base | Aprobada | identidad 2.3.1 válida; cambios ajenos preservados |
| 1. Worker, D1 y PWA | Aprobada | migración remota aplicada; health y fallback SPA `200` |
| 2. Relay remoto | Aprobada | ciphertext opaco; CORS exacto; export y restore comprobados |
| 3. Electron | Aprobada | `Origin: flowtracker://app`; CSP exacta; sync al reabrir |
| 3b. Onboarding | Aprobada | flujo guiado, QR local y estados inspeccionados en desktop y móvil |
| 4. Recuperación | Aprobada | revocación admin, datos locales retenidos, D1 vacío |
| 5. Cierre | Aprobada | suite, QA, auditorías, paquete firmado y smoke verdes |

## Recorrido remoto observado

1. Se desplegó el Worker con Static Assets y el binding D1.
2. Electron leyó la credencial de alta desde macOS Keychain; el renderer no recibió el secreto.
3. Electron creó un workspace y produjo un QR local con un enlace HTTPS privado y comprimido.
4. Electron se cerró por completo.
5. Un Chromium de 390 × 844, actuando como teléfono, registró el gasto ficticio
   `Prueba remota ficticia E2E` por S/ 29.40 y lo sincronizó.
6. Al reabrir Electron, el gasto apareció automáticamente en **Gastos > Movimientos**.
7. La consulta directa a D1 y el export SQL no contenían la nota en texto claro.
8. El export remoto se restauró en un D1 local limpio: un workspace y tres eventos.
9. La laptop revocó el teléfono y eliminó el workspace mediante la capability admin.
10. El teléfono perdió acceso remoto pero conservó su documento local.
11. D1 terminó con cero workspaces, cero eventos y cero acks.
12. La credencial operativa permaneció únicamente en Cloudflare y macOS Keychain.

El gate espera explícitamente la propagación del secreto antes de abrir Electron. Usa un request con
contrato vacío: `invalid-workspace` confirma que la autenticación ya está activa sin crear una fila.
Así se elimina la carrera eventual observada inmediatamente después de un cambio de secretos.

## Gates ejecutados

```bash
node .claude/scripts/validate-identity.mjs identity.json
npm test
npm run build:site
npm run qa:house
npm run qa:behavior
npm run qa:a11y
npm run qa:deep
npm run qa:kit
npm run qa:cloudflare-local
npm run qa:electron-sync
node scripts/personal-sync-e2e.mjs
npm run qa:cloudflare-remote -- \
  https://flowtracker-private.flowtracker-gonzalo.workers.dev
npm audit
npm audit --omit=dev
git diff --check
```

Resultados finales:

- 25 archivos / 221 pruebas unitarias aprobadas.
- QA local Cloudflare: migración repetible, D1 real, auth, CORS, idempotencia y ciphertext aprobados.
- QA Electron: teléfono real simulado, cierre/reapertura y revocación aprobados.
- QA remota: health, PWA, Electron, D1, backup/restore y limpieza aprobados.
- Consistencia D1: cada request de sync empieza en el primario; el teléfono recibió el primer
  snapshot cifrado sin espera manual ni recarga.
- Onboarding visual: `Prepara → Escanea → Listo`, QR, enlace alternativo, estado activo, error
  offline y confirmación de desconexión revisados en capturas reales de Electron.
- Accesibilidad, comportamiento, auditoría funcional profunda y kit visual aprobados.
- El gate de accesibilidad dejó de depender de una espera fija para la transición del donut y pasó
  tres ejecuciones consecutivas midiendo el estado visual terminado.
- Auditorías npm: cero vulnerabilidades, incluido desarrollo.
- Configuración D1: ninguna migración pendiente.
- Revisión final D1: `workspaces=0`, `events=0`, `acks=0`.
- Secretos del Worker: una credencial operativa de alta, con copia local solo en macOS Keychain.

## Paquete de escritorio

Se compiló un paquete macOS arm64 con:

```bash
FLOWTRACKER_SYNC_ORIGIN="https://flowtracker-private.flowtracker-gonzalo.workers.dev" \
FLOWTRACKER_OUT_DIR="/ruta/temporal" \
npm run desktop:package
```

La `.app` pasó `codesign --verify --deep --strict`, el smoke del binario empacado confirmó montaje
del renderer, bridge aislado y protocolo `flowtracker:`, y la firma volvió a verificarse después de
la ejecución.

La copia final se instaló en `~/Applications/FlowTracker.app`, conserva el origen HTTPS productivo
exacto y volvió a pasar firma estricta y runtime smoke desde esa ubicación. El lanzador
`FlowTracker-dev.command` también usa ese origen por defecto para desarrollo.

La firma actual es ad-hoc para validación local. Una distribución a terceros todavía necesita
Developer ID, notarización y un canal de actualizaciones aprobado; esto no afecta la capacidad del
propietario de ejecutar y validar el paquete local.

## Operación y límites conocidos

- Sync no sustituye un respaldo financiero descifrado.
- Si se pierden todos los dispositivos y la clave de contenido, D1 no puede recuperar el libro.
- La credencial de aprovisionamiento permanece fuera del renderer, del bundle y del repositorio.
- Para reemplazar el teléfono, usar **Desconectar teléfono** desde la laptop y crear un
  workspace nuevo.
- La cuenta Cloudflare conserva una credencial OAuth en Keychain con permisos mínimos para
  administrar este Worker y D1.
