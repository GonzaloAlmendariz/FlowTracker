# Scope lock — captura móvil y sincronización del perfil personal

- Fecha: 2026-07-20.
- Estado: autorizado por el propietario con «Hagámoslo».
- Identidad: FlowTracker 2.3.1, `approved` y validada antes de iniciar.

## Resultado buscado

Permitir que un teléfono abra FlowTracker en el navegador, registre cambios del libro personal
sin instalar una aplicación y los sincronice cifrados con la laptop cuando vuelva la conexión.
La superficie móvil no administra el producto: solo agrega, edita y elimina ingresos, gastos y
transferencias del perfil personal.

## Archivos autorizados

- `src/sync/personal/**` — configuración, pairing, cola, cifrado y proyección del perfil personal.
- `src/collaboration/cloudflareTransport.ts` — corrección del receiver de `fetch` reproducida al conectar el runtime real.
- `src/state/store.ts` y su prueba — proyección remota limitada a movimientos con las mismas reglas de la captura local.
- `src/components/MobileCapture.tsx` — superficie móvil acotada.
- `src/components/PersonalSyncSettings.tsx` — activación y estado desde escritorio.
- `src/App.tsx`, `src/main.tsx`, `src/styles.css` — integración mínima de ruta y estados.
- `public/sw.js`, `public/manifest.webmanifest`, `index.html` — arranque PWA/offline.
- pruebas focales bajo `src/sync/personal/__tests__` y QA móvil.

## Exclusiones

- `identity.json`, tokens compilados y artefactos de identidad.
- Cambios al esquema financiero v3 o a sus invariantes contables.
- Workspaces compartidos, miembros, roles o movimientos entre personas.
- Crear/editar cuentas, tarjetas, categorías, presupuestos, metas, perfiles o seguridad desde móvil.
- Despliegue, creación de recursos Cloudflare, secretos externos, publicación o gasto operativo.

## Riesgos principales

1. Perder una edición o resucitar un borrado concurrente: se conserva LWW por registro y tombstones.
2. Filtrar datos financieros al relay: solo se publican envelopes AES-GCM firmados.
3. Permitir administración desde el teléfono: los eventos del dispositivo móvil proyectan únicamente
   `movements`; las demás colecciones conservan la autoridad de escritorio.
4. Confundir el perfil de destino: pairing y payload fijan un solo perfil personal lógico.
5. Prometer background sync no garantizado: la cola reintenta al recuperar red, al abrir la captura,
   en intervalos visibles y mediante acción manual.

## Línea base

- Identidad: válida, versión 2.3.1.
- `npm test`: 23 archivos / 205 pruebas aprobadas.
- `npm run build`: aprobado.
- El árbol contiene cambios extensos del usuario y no se limpia ni reorganiza.

## Regla de parada

Cerrar cuando el CRUD personal funcione offline, la cola cifrada converja con laptop en pruebas, la
superficie móvil no exponga administración y build/test/QA móvil pasen. Detener antes de cualquier
despliegue o credencial externa.
