# Programa de colaboración, sincronización y captura móvil

- Estado: F0–F1 completas; fundamentos criptográficos F2 y transporte F5 implementados y probados;
  despliegue real, persistencia v4 y producto permanecen cerrados por sus gates.
- Fecha: 2026-07-19.
- Autoridad humana: el propietario decide trust model, plataforma, gasto operativo, alcance móvil y
  publicación.
- Contrato de dominio: ADR-0005.

## Resultado

Dos personas pueden usar laptops y teléfonos distintos, conservar perfiles personales separados,
compartir de forma explícita un perfil personal y colaborar en un workspace común con cuentas,
ahorros, gastos, aportes y liquidaciones. Todos los dispositivos operan local-first y convergen sin
pérdida silenciosa; ningún transporte recibe datos financieros en texto claro.

## Principios vinculantes

1. Workspace, persona y dispositivo son identidades distintas.
2. Una clave por workspace; ninguna clave global abre todos los perfiles.
3. Eventos financieros inmutables con corrección auditable.
4. Saldos derivados, nunca sincronizados como verdad independiente.
5. Compartir requiere consentimiento explícito y contexto visible.
6. Un transporte puede ver ciphertext y metadatos mínimos, nunca importes, notas ni categorías.
7. Lo recibido desde teléfono es idempotente y validado antes de alterar el libro.
8. No se publica una pantalla de sync hasta probar conflicto, revocación, recuperación y vuelta completa.

## Fases y puertas

| Fase | Entrega | Dependencia | Gate de salida |
| --- | --- | --- | --- |
| F0 Contrato | ADR, threat model, invariantes, mapa de datos | Decisión multiusuario | G0 alcance ratificado |
| F1 Núcleo neutral | IDs, roles, HLC, envelopes, autorización, drafts, cuarentena | F0 | Pruebas deterministas |
| F2 Identidad y claves | claves por persona/dispositivo/workspace, invitación QR, rotación, recovery | F1 + G1/G3/G5 | revisión criptográfica |
| F3 Persistencia v4 | event log en IndexedDB, proyecciones y migración v3 | F1–F2 | migración reversible |
| F4 Libro común | aportes, member advances, splits, liquidaciones, auditoría | F3 | invariantes contables |
| F5 Transporte | adapter Cloudflare Worker + D1 + store-and-forward | ADR-0006 | round-trip y fallos |
| F6 Captura móvil | PWA offline limitada, pairing, outbox, recepción | F2 + F5 + G4 | teléfono→workspace probado |
| F7 Producto escritorio | perfiles/membresías, dispositivos, sync, conflictos, recovery | F3–F6 | UX y accesibilidad |
| F8 Cierre | amenaza, pérdida de red, revocación, backup, auditoría independiente | todas | autorización de publicación |

## Workstreams

### A. Dominio y contabilidad

- Definir `Person`, `Device`, `Workspace`, `Membership` y claves estables.
- Modelar cuenta mancomunada como cuenta del workspace común.
- Crear contratos para aporte, gasto común pagado personalmente, split y liquidación.
- Impedir que IDs de cuentas personales aparezcan en eventos compartidos.
- Hacer auditables enmiendas, reversiones y cambios de membresía.

### B. Réplica y conflictos

- Log append-only por workspace y cadena de secuencia por dispositivo.
- HLC para orden estable sin confiar solo en `Date.now()`.
- Dedupe por `eventId`; cuarentena ante huecos, firmas inválidas o esquema desconocido.
- Cursor y watermark por dispositivo; tombstones solo se podan con acuse de todos los dispositivos
  vigentes.
- Conflictos financieros visibles; merge automático únicamente cuando las operaciones conmutan.

### C. Seguridad y recuperación

- Par de firma por dispositivo y clave de identidad por persona.
- Clave aleatoria de contenido por workspace, envuelta para cada miembro/dispositivo autorizado.
- Rotación al revocar; eventos antiguos conservan la versión necesaria para auditoría.
- Recovery key imprimible y segundo dispositivo recomendado.
- Threat model para pérdida, robo, XSS, relay malicioso, replay, rollback y clocks futuros.

### D. Captura móvil

- Superficie mínima: workspace, tipo, monto, fecha/hora, nota, categoría y financiación.
- Outbox offline en IndexedDB y service worker con versionado.
- QR para invitar/emparejar; fingerprint legible para comprobar identidad.
- Estado `pendiente`, `recibido`, `aceptado`, `rechazado`; reintentos idempotentes.
- Sin dashboards, reportes ni administración financiera completa en la primera versión móvil.

### E. Plataforma y operaciones

- Medir requisitos de misma red, uso fuera de casa, disponibilidad 24/7, coste y mantenimiento.
- Comparar hub local, hub+VPN, relay E2E y solución híbrida.
- Documentar metadatos visibles, residencia, backup, exportación y plan de salida del proveedor.
- Mantener el adapter transport-agnostic; el dominio no importa SDKs del proveedor.

## Matriz de decisiones humanas

| ID | Pregunta | Opciones | Recomendación provisional |
| --- | --- | --- | --- |
| G1 | ¿Dónde espera un evento cuando el otro dispositivo está apagado? | relay E2E | **resuelto: D1 guarda envelopes cifrados** |
| G2 | ¿Debe funcionar fuera de casa? | Internet con relay | **resuelto: sí, HTTPS** |
| G3 | ¿Quién administra el perfil común? | dos copropietarios | **resuelto: ambos co-owner** |
| G4 | ¿El teléfono publica o propone? | draft revisable | **resuelto: draft primero** |
| G5 | ¿Cómo se recupera una clave? | recovery key + segundo dispositivo | **resuelto: ambos** |
| G6 | ¿Qué plataforma concreta? | Cloudflare Worker + D1 | **resuelto 2026-07-19** |

## Gate Plataforma — evaluación al 2026-07-19

### Criterios ponderados

- Confidencialidad y soberanía: 25 %.
- Store-and-forward asíncrono: 20 %.
- Fricción en iPhone/Android: 15 %.
- Operación y mantenimiento: 10 %.
- Recuperación y disponibilidad: 10 %.
- Portabilidad/salida: 10 %.
- Coste recurrente: 10 %.

La puntuación es una ayuda explícita, no una verdad universal. Cambiar prioridades cambia el
resultado; por eso se conservan también las alternativas soberana y sin backend.

| Opción | Espera con peers apagados | Fuera de casa | Teléfono | Tercero ve | Coste actual | Puntuación | Veredicto |
| --- | --- | --- | --- | --- | --- | ---: | --- |
| QR + WebRTC | No | Sí, con señalización | Ambos browsers | señalización/metadatos | $0 | 70/100 | pairing y emergencia, no relay principal |
| Directorio de eventos + Syncthing | Sí | Sí si Syncthing conecta | Android razonable; iOS sin cliente oficial | coordinación de Syncthing | $0 + equipos | 76/100 | adaptador opcional, no producto base |
| Hub local LAN | Sí mientras el hub vive | No | browser en la misma red | nadie externo | hardware/energía | 76/100 | máxima localidad, disponibilidad limitada |
| Hub local + Tailscale Serve | Sí mientras el hub vive | Sí, tailnet privado | requiere app Tailscale | Tailscale ve control-plane; tráfico WireGuard cifrado | Personal $0 | 82/100 | mejor alternativa soberana práctica |
| Cloudflare Worker + D1 | Sí | Sí, HTTPS normal | sin app adicional | IP, timing, tamaño, IDs opacos y ciphertext | free tier; paid desde $5/mes | **90/100** | **seleccionado para 2 personas / 30 syncs día** |
| Supabase con filas cifradas | Sí | Sí | sin app adicional | identidad/metadata + ciphertext | free se pausa; Pro desde $25/mes | 81/100 | funcional, pero sobredimensionado y más costoso |
| Híbrido relay E2E + hub adapter | Sí | Sí | sin fricción o vía tailnet | depende del adapter activo | variable | 88/100 | mejor destino arquitectónico, mayor coste inicial |

### Evidencia vigente

- Tailscale Personal permite seis usuarios y dispositivos personales ilimitados sin coste; Serve
  entrega HTTPS privado dentro del tailnet y respeta ACLs. El control plane conoce identidades,
  claves públicas y topología, mientras el data plane usa WireGuard cifrado:
  [pricing](https://tailscale.com/pricing?plan=business),
  [Serve](https://tailscale.com/docs/features/tailscale-serve),
  [control/data planes](https://tailscale.com/docs/concepts/control-data-planes).
- Cloudflare Workers Free incluye 100 000 requests/día. D1 Free incluye 5 millones de filas
  leídas/día, 100 000 filas escritas/día y 5 GB totales; Workers Paid parte de USD 5/mes:
  [D1 pricing](https://developers.cloudflare.com/d1/platform/pricing/),
  [Workers pricing](https://developers.cloudflare.com/workers/platform/pricing/).
- Supabase Free ofrece 500 MB y 2 millones de mensajes Realtime, pero pausa proyectos tras una
  semana sin actividad; Pro parte de USD 25/mes:
  [pricing](https://supabase.com/pricing),
  [Realtime pricing](https://supabase.com/docs/guides/realtime/pricing).
- Syncthing no planea un cliente iOS oficial por las restricciones de background de la plataforma:
  [FAQ oficial](https://docs.syncthing.net/pdf/FAQ.pdf).
- `node:sqlite` sigue en estado release candidate, por lo que un hub productivo no debe depender
  todavía de él sin aceptar ese riesgo o incorporar una alternativa madura:
  [Node SQLite](https://nodejs.org/api/sqlite.html).

### Decisión técnica

**Plataforma aprobada:** Cloudflare Worker + D1, usando `push(envelopes)`, `pull(cursor)`, ack y
rotación. El relay almacena ciphertext, firmas, hashes, secuencias, epochs y metadatos mínimos; no
recibe la clave del workspace. La captura móvil usa HTTPS normal y funciona sin instalar una VPN.
Con dos personas y hasta 30 sesiones diarias, D1 evita la coordinación y complejidad innecesarias de
Durable Objects y WebSockets. Véase ADR-0006.

**Alternativa soberana:** hub local de envelopes + Tailscale Serve. Mantiene el contenido y la cola
en un equipo propio; requiere que ese equipo permanezca encendido, que ambas personas instalen
Tailscale y que acepten que su control plane gestione identidad/topología.

**Destino de diseño:** conservar ambos detrás del mismo `SyncTransport`. Comenzar por uno, no por
dos, y añadir el segundo después de pasar el round-trip, recovery drill y auditoría del primero.

### Decisiones de producto adoptadas para F2–F6

1. Comodidad desde cualquier lugar mediante relay E2E; el hub propio queda como adapter futuro.
2. PWA compatible con iPhone y Android, sin aplicación nativa en la primera versión.
3. Ningún equipo doméstico debe permanecer encendido.
4. Se acepta que Cloudflare almacene ciphertext y metadatos mínimos definidos en ADR-0006.
5. Objetivo inicial: Free; no escalar a plan pago sin medir y aprobar el gasto.

## Criterios de aceptación de extremo a extremo

1. A y B crean gastos offline en el mismo workspace; al sincronizar aparecen ambos una sola vez.
2. Un aporte de A muestra su origen solo en el perfil de A y su destino en el común.
3. B no puede inferir el banco, cuenta ni saldo personal de A desde el ciphertext o la proyección común.
4. Un viewer no publica movimientos; un editor no cambia miembros; un dispositivo revocado no escribe.
5. Una edición concurrente del mismo movimiento no desaparece: se resuelve o se conserva como conflicto.
6. Perder red durante push no duplica ni trunca eventos.
7. Un teléfono offline reintenta y obtiene exactamente un resultado.
8. Rotar una clave no rompe la lectura histórica ni permite nuevos eventos con la versión revocada.
9. Existe exportación completa, backup cifrado y recuperación ensayada.
10. El relay/hub puede eliminarse y sustituirse sin migrar el dominio financiero.

## Stop rule actual

El relay, el contrato de transporte y la criptografía neutral pueden cerrarse sin credenciales. El
despliegue real se detiene antes de crear recursos o secretos en una cuenta de Cloudflare. La
persistencia financiera v4, la migración v3 y las pantallas requieren un scope lock separado para
no mezclar infraestructura con cambios de dominio o interfaz.
