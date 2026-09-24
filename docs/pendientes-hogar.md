# Pendientes del hogar — al 2026-09-18

Todo lo que queda abierto del trabajo de household, honesto y sin maquillar. Lo que está
entregado no aparece aquí; para eso está el historial de `git log`.

Gates al cerrar: `npm test` **582/582** · `qa:house` · `qa:a11y` · `qa:behavior` ·
`qa:kit` · `qa:visual`, los seis en verde (2026-09-18).

---

## A · Esperan una decisión tuya (nadie puede avanzarlos sin ti)

- [x] **Puerta v4 ABIERTA** (2026-09-18). Scope lock en
      `docs/scope-lock-v4-workspaces-2026-09-18.md`; la migración será aditiva y no
      destructiva. Primera etapa: respaldo del estado completo.
- [ ] **Sincronización entre dispositivos.** Es lo que pediste el primer día y ya empezó. Necesita la **migración v4** del esquema, que ADR-0005 declara requisito
      previo, y esa es una puerta humana: la apruebas tú. La infraestructura ya existe
      (relay Cloudflare, D1, tres e2e escritos). El modelo del hogar se diseñó para
      aguantarla sin rehacerse.
- [x] **¿Ocultar Crédito en un perfil compartido?** Hecho (`9c6371b`): la casa ya no
      hereda Deudas; ver `SHARED_NAVIGATION` en `src/navigation.ts`. Hoy muestra ceros: por diseño las
      tarjetas viven en el libro de cada miembro. Ocultarla cambia
      `architecture.navigation` → pasa por `create-app-identity` y por ti.
- [x] **¿Ocultar Ingresos en un perfil compartido?** Hecho (`9c6371b`): la casa recibe
      aportes en Casa › Aportes y sus movimientos son uno solo. Una casa no cobra sueldo; lo que le
      entra son aportes, que ya tienen su sitio en Hogar. Mismo caso: toca la identidad.
- [ ] **El `manifest_hash` de `identity.json` no es reproducible.** Probé cinco recetas
      contra el hash declarado y ninguna lo reproduce. Se puede comprobar que artefactos y
      manifiesto digan lo mismo, pero no que ese valor describa el contenido. Decidir si
      se fija una receta o se acepta como sello manual.
- [ ] **Devolverte `out/`.** Lo aparté a `../FlowTracker-out-temporal` porque Vite lo
      escaneaba entero (297 MB, un Chromium dentro) y el arranque pasaba de 124 ms a 9 s.
      O te lo devuelvo, o lo excluyo en `vite.config.ts` y te lo devuelvo sin costo.
- [ ] **Tus dos cambios en `src/styles.css`** siguen sin commitear, como corresponde. Son
      del panel del teléfono, no míos.

## B · Separar la casa de la persona (tu instrucción de hoy, a medias)

- [x] La semilla: un perfil compartido ya nace sin fuentes de ingreso, sin medios de pago
      y con categorías de casa.
- [x] El patrimonio neto ya no se presenta como patrimonio en un hogar.
- [x] **Análisis con poca historia dice cosas sin sentido** — hecho (`7681cc8`).
      `spendingPace` gana `baselineMonths`/`comparable` y `monthComparison` gana
      `hasPreviousMonth`; la pantalla dice «—» y explica qué falta en vez de comparar el
      mes contra sí mismo. Verificado en el navegador con un hogar de una semana.
- [x] **Barrer el resto de la voz personal** — hecho (`8606c3e`). No por grep: recorrí las
      nueve rutas y sus pestañas en el navegador con un hogar sembrado. Quince apariciones,
      once cadenas. Incluía «Lo que debes» en la tabla de patrimonio histórico, que es el
      vocabulario que pediste evitar. La barrida ahora da cero.
- [x] **Metas compartidas** — hecho (`af11400`). Resultó ser de lectura, no de datos: la
      autoría de cada aporte ya la preservan las dos piernas del aporte, así que añadir
      autoría por reserva habría contado lo mismo dos veces. Lo que faltaba era la voz de
      la casa y decir que lo apartado sale de la cuenta común y sigue siendo de sus
      miembros.
- [x] **Gastos dice «débito + consumos a crédito»** — hecho (`f2e549f`), y con él otras
      tres afirmaciones falsas sobre tarjetas que la misma barrida encontró en Análisis.
      Anotado aparte y sin tocar: «Tarjetas y cuentas» en Inicio, donde «Tarjetas» es el
      nombre de la pestaña (fichas), no plásticos — ambigüedad anterior y no del hogar.

## C · Deuda técnica que dejé anotada

- [x] **`materializeDueRecurringExpenses` está probado pero sin cablear** — decidido
      (Gonzalo, 2026-09-23): los gastos fijos NO se registran solos; cada fecha pide
      confirmación —registrar el gasto u «Omitir esta fecha»— y mientras no la tenga se
      avisa como atrasada, sin callarse a los 14 días (`upcomingDues`, `skipRecurrence`).
- [x] **Pruebas de accesibilidad propias del hogar** — hechas (`4b04462`). Trece nuevas
      (117 en total): las tres pestañas de Hogar, sus paneles con nombre, y los botones
      de «fue aporte de…» con nombres accesibles distintos entre sí.
- [x] **Los gates de navegador se caían a veces: era la MÁQUINA** — confirmado el
      2026-09-19 con la máquina descansada. Con carga media ~9,7 se caían ~1 de cada 3;
      con carga ~3,9 corrieron **los seis en verde**, incluido `qa:behavior` cuatro veces
      seguidas y `qa:visual`, que antes ni terminaba. La evidencia decisiva ya estaba en
      el reporte: el `saveButton` salía *visible, enabled, `pointerEvents: auto`,
      `hitsSelf: true` y dentro del viewport* —las cuatro condiciones de Playwright
      cumplidas— y el registro se colgaba en `performing click action`, que es el clic
      sin CPU, no un defecto de interfaz. Cinco hipótesis sobre la app, todas refutadas.
      Nada que arreglar en el proyecto; lo que queda es la instrumentación del `catch`.
- [x] **`householdCoverage` y `householdCardId`** — borradas (`9194b2b`). No eran
      respaldo de nada: medido, ningún código las llamaba; sólo sus propias pruebas.
- [x] **Una casa todavía puede recibir una tarjeta de crédito.** Cerrado (`82a1a6c`):
      `upsertCard` rechaza una tarjeta NUEVA en un perfil compartido y la UI no ofrece
      «Nueva tarjeta»; editar las que ya existían sigue permitido. Hallazgo del
      2026-09-19: el store no lo impide y Crédito ofrece «Nueva tarjeta» en un perfil
      compartido, pese a que ADR-0009 dice que las tarjetas viven en el libro de cada
      miembro. No lo bloqueé por mi cuenta porque es la misma decisión que ya te espera
      («¿Ocultar Crédito en un perfil compartido?»): o se oculta la sección, o se impide
      crear la tarjeta, o se acepta el caso y alguien tiene que calcular su cobertura.
- [x] **`qa:behavior` tenía un check intermitente** — hecho (`38ef16e`). El app estaba
      bien (40/40 medido en navegador); el test comprobaba el foco en el instante del
      desmontaje y la app lo restaura en el frame siguiente. Ahora espera la propiedad, y
      comprobé que sigue dando rojo si quito la restauración de foco de verdad.
- [x] **Barrida de fechas clavadas** — hecha (2026-09-18) y el resultado es que ya no
      queda ninguna en la app: `goalViews` recibe `today`, como los 31 selectores que lo
      necesitan; el mes de la galería sigue el reloj del fixture; la comprobación del
      calendario dejó de estar pinchada. Las únicas literales que quedan son la copia del
      espécimen del Kit («1 jul», etiquetas de los gráficos) y los `compatibility_date` de
      Cloudflare, que son fijos a propósito. Se cierra por medición, sin código nuevo.

## D · Lo que está fuera de alcance a propósito

- **Notificaciones del sistema.** Los avisos viven dentro de la app y la interfaz lo dice:
  si no la abres, no llega nada. Un service worker con permisos es otra etapa.
- **Que Rocco registre desde su equipo.** Depende de A·1.
- **Deduplicación** cuando los dos anoten el mismo gasto. Se resuelve con idempotencia por
  `linkId` cuando haya dos dispositivos; hoy es inalcanzable.
