# ADR-0005 — Workspaces multiusuario, privacidad y réplica por eventos

- Estado: **aceptado; plataforma y trust model resueltos por ADR-0006**.
- Fecha: 2026-07-19.
- Decisión humana que lo origina: cada instalación puede alojar el perfil propio, perfiles
  personales compartidos por otras personas y un perfil común para ahorros, cuentas y gastos
  mancomunados. El teléfono debe poder aportar información.
- Supersede en este alcance: la vista compartida de propietario único de
  `docs/product-brief-v2.md` y el supuesto multi-device-only de ADR-0002.
- Mantiene: local-first, importes enteros, saldos derivados, datos financieros cifrados fuera
  del dispositivo y ausencia de integración bancaria.

## Problema

`Profile` representa hoy simultáneamente identidad, contenedor de datos y propietario. Eso
alcanza para varios perfiles locales administrados por una persona, pero no para distinguir:

- quién actúa;
- desde qué dispositivo;
- a qué workspace pertenece un movimiento;
- quién puede leer, editar o administrar;
- qué información personal puede aparecer en un libro compartido;
- cómo convergen dos escritores sin pérdida silenciosa.

El merge LWW actual converge snapshots, pero no ofrece autoría, autorización, historial ni
resolución visible para dos personas que editan el mismo registro.

## Decisión de modelo

Separar cuatro conceptos:

1. **Person** — identidad humana estable con claves públicas.
2. **Device** — dispositivo autorizado que pertenece a una persona y firma eventos.
3. **Workspace** — frontera de datos y cifrado; puede ser `personal` o `shared`.
4. **Membership** — permiso explícito de una persona sobre un workspace (`owner`, `editor`,
   `viewer`).

Una instalación mantiene réplicas locales de cero o más workspaces. La lista local de workspaces
no convierte a la instalación en propietaria de ellos.

## Fronteras de privacidad

- Cada workspace tiene su propia clave de contenido y versión de clave.
- Compartir un perfil personal es una concesión explícita; nunca se deduce por relación de pareja
  ni por pertenecer juntos a otro workspace.
- Una cuenta personal nunca se referencia desde un evento compartido.
- Un aporte personal a una cuenta común produce dos piernas enlazadas por un identificador opaco:
  la pierna privada conoce la cuenta personal; la compartida conoce aportante, monto y cuenta común.
- Un gasto común pagado personalmente registra en el workspace compartido quién adelantó el dinero
  y cómo se divide, pero no revela su tarjeta, banco o saldo personal.
- Revocar acceso impide datos futuros mediante rotación de clave; no puede retirar copias históricas
  ya descargadas y la UI debe decirlo.

## Libro y conflictos

Adoptar un log append-only de eventos firmados como protocolo de réplica. El documento de dominio
continúa siendo una proyección local derivada.

Cada evento incluye como mínimo:

- `eventId`, `workspaceId`, `actorPersonId`, `deviceId`;
- reloj lógico híbrido, secuencia y vínculo al evento anterior del dispositivo;
- `keyVersion`, tipo de operación, entidad y payload cifrado;
- firma del dispositivo.

Reglas:

- crear movimientos es conmutativo e idempotente;
- un movimiento financiero aceptado no se reescribe sin rastro: se enmienda o revierte;
- LWW puede sobrevivir para preferencias no financieras;
- una edición verdaderamente concurrente de la misma entidad se conserva como conflicto visible;
- eventos duplicados se ignoran; huecos de secuencia se ponen en cuarentena;
- eventos con firma inválida, actor incorrecto, rol insuficiente, dispositivo revocado o versión de
  clave obsoleta no entran en la proyección.

No se adopta una librería CRDT todavía. Un log de operaciones determinista cubre el caso financiero
sin introducir semánticas genéricas de texto colaborativo. La decisión puede reabrirse si aparecen
documentos ricos o edición de campos altamente concurrente.

## Semántica mancomunada

1. **Gasto desde cuenta común:** un gasto en el workspace compartido; no crea duplicados personales.
2. **Aporte personal:** salida privada + entrada compartida enlazadas, sin filtrar el origen privado.
3. **Gasto común pagado por una persona:** gasto compartido con `member-advance` y split; deriva una
   posición por cobrar/pagar entre miembros.
4. **Liquidación:** transferencia común que reduce la posición interpersonal; no es un gasto nuevo.
5. **Ahorro común:** meta y cuenta de respaldo pertenecen al workspace compartido; cada aporte
   conserva autoría.

## Captura móvil

La primera superficie móvil es un compañero de captura, no la aplicación analítica completa.
Escribe drafts idempotentes dirigidos a un workspace explícito y puede operar offline. El encabezado
debe mantener visible el destino (`Personal` o `Compartido`) para evitar filtraciones por contexto.

Un draft no se convierte en movimiento hasta superar validación y política. El producto podrá decidir
después si los miembros con rol editor publican directamente o requieren aceptación desde escritorio.

## Consecuencias

- ADR-0002 deja de ser suficiente como contrato de producto; su cifrado y seams siguen siendo
  material reutilizable, no la arquitectura final.
- El esquema persistido necesita una migración v4 antes de conectar este módulo al store.
- El registro de perfiles actual debe evolucionar a un directorio local de workspaces y memberships.
- La plataforma de transporte debe soportar store-and-forward para colaboración asíncrona, o declarar
  honestamente que los cambios esperan hasta reencontrarse con un peer.
- La identidad visual y el destino `Sincronización` permanecen sin publicar hasta aprobar plataforma,
  recuperación y threat model.

## Puertas resueltas (2026-07-19)

- **G1/G2:** tercero curioso almacena ciphertext; acceso desde Internet mediante HTTPS.
- **G3:** dos copropietarios en el workspace común.
- **G4:** la captura móvil crea drafts revisables antes de afectar el libro.
- **G5:** código de recuperación aleatorio de 256 bits y segundo dispositivo.
- **G6:** Cloudflare Worker + D1 para el relay inicial; hub local queda como adapter futuro.

Crear recursos reales, migrar la persistencia v3 o publicar UI siguen siendo gates de ejecución
separados, no decisiones arquitectónicas pendientes.
