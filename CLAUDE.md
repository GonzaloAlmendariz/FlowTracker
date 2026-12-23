# FlowTracker — project guide (Claude Code + Codex)

FlowTracker is a **local-first personal-finance web app** (React 19 + Vite + TypeScript,
`es-PE` / PEN). It records income and expenses, distinguishes fixed vs. flexible spending,
personalizes categories/budgets, and shows balances, debt, goals, composition and reports —
without being accounting software, a bank dashboard, or an Apple imitation. Data lives in the
browser; the Cloudflare Worker serves the app and an end-to-end-encrypted relay. Personal sync
(one person, their own devices) and **household sync** (two people sharing the house ledger,
`src/sync/household/`) both work; the personal pairing bundle still refuses shared profiles by
design, and that refusal stays (see `docs/sync/04-publicar.md`).

## Current state

- Current identity: **FlowTracker 4.2.0** (`identity.json`), approved and deterministically compiled.
  The APP version is a separate number: `package.json` (2.4.0), which also names the service-worker
  cache (`public/sw.js`, pinned by `sw-version.test.ts`) — bump it when publishing. Release-grade
  human freeze remains an explicit gate; the previous Flow Catcher v1.1.0 is historical provenance.
- The v2 revamp has shipped its brand direction, FlowTracker rename, v3 data foundation and
  canonical desktop navigation. Sync remains a gated follow-on. Governing docs:
  - `docs/program-contract-v2.md` — orchestration contract (phases, gates, lanes)
  - `docs/product-brief-v2.md` — approved-direction brief (+ "Scope amendments")
  - `docs/territories-v2.md` — creative-territory history; selected direction is encoded in `identity.json`
  - `docs/adr/0001` (superseded), `0002-profiles-and-sync`, **`0003-data-architecture-v3-unified-ledger`**
    (unified ledger), **`0004-guidance-layer-and-disclaimer`**, **`0008-loans-and-non-card-debt`**,
    **`0009-household-member-advances`** (the cash box, the opaque `profileId` handle, the
    cumulative position and its identity), **`0010-cuentas-con-correo-y-datos-en-servidor`**
    (propuesto: cuenta con correo y contraseña, documentos legibles en el servidor,
    reposición por correo), **`0012-buzon-de-atajos`** (propuesto: los atajos del iPhone
    dejan gastos en un buzón de la cuenta y la persona los anota en Inicio › Por revisar;
    guía en `docs/atajos-ios.md`), **`0013-acuerdos-por-deuda-vencida`** (atrasos que ya venían
    vencidos y acuerdos con el banco como `Loan.agreement` por etapas); `docs/execution-plan-v3.md`,
    `docs/redesign-note-accountant-validated-v2.md`.
- **v3 data rebuild — shipped on branch `feat/v3-data-foundation` (Phases A–F).** The UI now
  runs on a single clean data layer (`useSyncExternalStore`); the legacy `src/types.ts` +
  `src/data.ts` are deleted.
  - **Data (`src/data/`)**: unified `Movement` ledger (income/expense/**transfer**), integer
    minor-unit money, `SCHEMA_VERSION=3`, pure selectors (balances, card cycle, net worth,
    available-real, accrual-vs-cash, forecast, integrity), boundary validation, best-effort
    importer **with quarantine**. `src/sync/` LWW merge generalized over all arrays + schema
    guard. **37+ unit tests (vitest, `npm test`).**
  - **UI (`src/`)**: navigation is defined in **`src/navigation.ts`** (read it, not this list,
    when in doubt). Task-based routes since identity 3.6: **Inicio** (Resumen · Gasto · Ingreso ·
    Calendario) · **Movimientos** (Todos · Gastos · Ingresos · Por anotar) · **Plan** (Este ciclo · Próximos ·
    Fijos · Metas) · **Tarjetas** (hash `#deudas`: Tarjetas · Cuotas · Préstamos · Evolución), plus
    **Cuentas y medios**, **Análisis**, **Categorías** and **Ajustes** (Cuenta · Perfiles ·
    Anotar desde el iPhone · Moneda y ciclo · Avisos · Apariencia · Respaldo; a list of links beside the
    detail, and on the phone the list is its own screen, `settings/menu`), and **Casa** (`#casa`) only with a shared profile.
    Old type-based hashes (`#ingresos`, `#gastos`, `#credito`…) redirect via `LEGACY_REDIRECTS`.
    **Figures**: every money total a screen shows is named in `src/data/figures.ts` (`FIGURES`
    glossary + `moneyLens`, the one currency reading); `figures.test.ts` fails on hardcoded
    figure labels. **Styles**: `src/styles.css` is only an ordered `@import` index of
    `src/styles/01…10-*.css`; tests read it through `src/lib/appStyles.node.ts`.
    **Visual regression**: `npm run qa:censo -- --base` then `npm run qa:censo` (23 routes ×
    desk/phone/dark, fixed clock, diffs in `qa-censo/diff`). **Glass lab** (plan 2027, phase 2a):
    `#lab/vidrio` sets a per-device `data-material` on `<html>` (`actual` · `vidrio` · `motor`,
    `src/lib/material.ts`); every glass rule lives in `src/styles/11-vidrio.css` under
    `:root[data-material]`, so `actual` is the published app unchanged. Since 2026-12-11 the vidrio material is a FULL revamp, not an overlay: it redefines the surface, line, shadow, radius, type (system font) and rail tokens to translucent glass over a colour-field backdrop, so no old paper surface survives. `npm run qa:vidrio` audits every route × phone/desk × light/dark for opaque surfaces, uppercase labels, the old font and low contrast; `npm run qa:vidrio-capturas` screenshots them. `motor` adds the vendored
    MIT engine (`src/vendor/liquid-glass/`, lazy) through `GlassSlot`. Pure store rules live in
    `src/state/storeRules.ts`. View-models live in `src/state/display.ts` + `src/state/views.ts`; domain sections in
    `src/components/Domains.tsx` (Cuentas/Crédito/Metas), `Flows.tsx`
    (Ingresos/Gastos), `Planner.tsx` (categorías+macrogrupos); shared `TransactionList.tsx`
    with payment badges (Débito {cuenta} / Crédito {tarjeta}); viz primitives in `KpiTile.tsx`
    (KpiTile/Sparkline/HourHeatMap/ProgressRing); emoji picker (`EmojiField.tsx`); guidance
    layer `src/lib/guidance.ts` (factual, disclaimer, no investment); profiles (single-owner
    shared view). **Crédito › Resumen** shows each card's ledger — consumos (from Gastos, by
    statement) + pagos/adelantos (from Cuentas). **Crédito › Compromisos** is the forward half:
    installments are amortized one quota per statement (`cardCharges`), so
    `deuda = pago de este mes + próximo estado + cuotas futuras` reconciles exactly, plus the
    cost of revolving from each card's optional TEA / pago mínimo. **Ingresos/Gastos ›
    Recurrentes** publish the EXPECTATION layer (`RecurringRule`): rules post no movements,
    they state what repeats, and dated ones feed `knownCashForecast` — a card-paid expense rule
    is skipped there so its sol is not spent twice. Sections cross-reference by design.
  - **Crédito › Préstamos** (ADR-0008) covers non-card debt: a `Loan` is amortizing, its balance
    is DERIVED (opening anchor + accrued interest − recorded payments, never stored), it is paid by
    an ordinary transfer, and it is **subtracted from net worth** — without it a loan holder's net
    worth was silently overstated. `SCHEMA_VERSION` stays 3 (`loans` is optional, no migration).
    **Cuentas › Resumen** also surfaces `reimbursable` ("me lo deben") as *Por cobrar*, deliberately
    informational and never added to net worth.
  - **El hogar (ADR-0009)** — un perfil `shared` gana la ruta **Hogar** (identidad 3.1.0,
    novena ruta, sólo con perfil compartido). Un gasto de la casa adelantado por alguien se
    ancla en una **caja** (`liquidity: "caja"`, saldo siempre 0) y toda pierna escrita en el
    libro compartido nombra un `profileId`, **nunca** una cuenta ajena. La pierna privada es
    asimétrica a propósito: débito/Yape/Plin es transferencia (la plata salió hoy), tarjeta es
    gasto `credit` con `advanceFor` (subió la deuda, no salió nada). La posición entre miembros
    es **acumulada** y cierra contra la identidad `Σ posiciones = cuenta común + caja`. El
    reparto vive en `Preferences.householdSplitRule` con **tope opcional** (techo, no cuota).
    Los tres actos —gasto de la casa, aporte, devolución— se registran desde el perfil
    **personal**, porque es el único libro que conoce el medio del pagador.
  - **Cuentas › Medios** — `PaymentInstrument` is a CONFIGURABLE entity, not a fixed enum: the
    user declares each instrument (Yape, Plin, Llave…), its kind, and **which account it draws
    from**, so "Yape sale de mi cuenta BCP" is data rather than an assumption. A wallet is not a
    bank and not an account. `instrumentOf()` resolves by `instrumentId`, falling back to the
    legacy `paymentMedium` key, so old movements keep working with no rewrite; `backfillDocument`
    seeds instruments into documents saved before they existed.
  - **How money reads is a SETTING, not a per-visit toggle** (Ajustes › Perfiles ›
    Reglas del perfil): a manual, dated FX rate plus *Cómo ver tus montos* —
    `Todo en {base}` or a single currency (`combinedCurrencyView` / `preferredCurrency`).
    `convertDocumentTo()` restates the WHOLE document once, so the 26 analysis selectors
    keep reading a single-currency document and need no notion of conversion. Combined
    figures are always labelled an estimate with the rate's date; the CSV export always
    carries the original amounts, never the conversion.
  - **Math is pinned by invariants** (`src/data/__tests__/invariants.test.ts`): 200 generated
    scenarios assert balance arithmetic, transfer conservation, the card-debt split, net worth,
    category sums, cash-out and forecast closure.
  - **El libro de la casa cruza entre dos teléfonos** (`src/sync/household/`): mismo motor de
    sincronización, otro modo de entrar. Dos códigos de mano en mano —el primero sólo con
    mitades públicas, el segundo con la clave sellada contra el dispositivo que entra y los
    tokens del relay cifrados bajo ella—, y una traducción persona ↔ perfil local en la
    frontera, porque el libro nombraba a cada quien con identificadores que sólo existen en su
    aparato. Verificado con dos navegadores y el relay real: `npm run qa:hogar-sync`.
  - **La casa en dos aparatos a la vez** (enmienda del 2026-12-21 a ADR-0010): se funde campo
    por campo (`src/sync/camposMarcados.ts`), se repara lo que junto no cuadra
    (`src/sync/reparar.ts`) y el libro personal sigue a la casa
    (`src/sync/household/alinear.ts`). Todo escritor pasa por `commit`/`commitAct`, que ponen
    las marcas. Se prueba con dos copias de la app contra el relay en memoria, también al azar:
    `src/sync/__tests__/dos-aparatos/`.
  - **Proyección y uso diario (2026-09-24, rama `claude/app-audit-expense-projections-bfszv7`)**:
    `confirmedRecurrenceDates` es la única vara de «¿ya ocurrió esta fecha?» (avisos y
    proyección); lo confirmado no se cuenta dos veces, lo atrasado entra hoy, y los
    ingresos fijos se confirman con «Llegó» (`recurringRuleId` en el ingreso).
    **Inicio › Resumen › «Hasta tu próximo sueldo»** (`src/data/outlook.ts`): lo que puedes
    gastar antes del sueldo y lo libre del ciclo que abre (con el abono a la casa), más
    «¿Y si compro algo?» (`whatIfOutlook`). Movimientos busca en todo el historial con
    filtros, edita varios a la vez, y un solo «Deshacer» (⌘Z) cubre la app. Arreglos
    sincronizables nuevos, sin subir `SCHEMA_VERSION`: `categoryRules` (reglas
    automáticas, Plan › Categorías) y `assets` (Cuentas › Inversiones y bienes: valor
    anotado con fecha, entra al patrimonio neto y nunca a lo gastable). `tags` opcional en
    el movimiento. El voucher vive en IndexedDB del dispositivo, fuera del libro
    (`src/data/attachments.ts`), y los avisos también (`src/lib/reminders.ts` + `sw.js`).
  - **Capacidad de pago (2026-12-22)**: con sueldo declarado, una compra con tarjeta sale del
    sueldo que la paga (`src/data/paymentCapacity.ts`), y «Disponible» baja sólo por lo que ese
    sueldo no cubra. Cada sueldo abre un tramo y las tarjetas que se pagan en él comparten el
    monto; lo no usado pasa al siguiente. En Inicio, una placa con borde punteado y «Sueldo por recibir» es
    dinero que aún no llega; la suma que muestra cierra contra `capacityBreakdown`. No se reserva gasto diario (Gonzalo lo rechazó). Sin
    sueldo rige la regla anterior (`cardPaymentsAfter`). Toda pantalla pide sus salidas por
    `outlookEvents`, o se pierden los dólares y los fijos a tarjeta. Un ciclo cerrado de la casa
    no muestra «Falta aportar». El límite de una categoría es
    `Category.budgetMinor` leído SIEMPRE con `categoryLimitOn(category, monthKey)`, porque
    `budgetNext` puede cambiarlo desde el ciclo que viene. Cuenta por fecha de compra con
    cualquier medio (`src/data/limits.ts`). Inicio › Mayores gastos abre primero los 5 gastos más grandes de la
    categoría (`categoryExpenses`) y desde ahí su límite; Nuevo
    gasto muestra «Saldo después del gasto» (`src/data/afterExpense.ts`).
  - **Movimientos y registro (2026-12-23)**: Movimientos › Todos también lista las transferencias
    (`displayTransactions(doc, { transfers: true })`, `type: "transfer"`); es opcional a propósito, así
    ningún total ni otra vista las cuenta. El formulario registra gasto, ingreso o transferencia, y
    «Repetir hoy» abre un registro nuevo con lo mismo. En el teléfono, «Seleccionar» cambia la
    navegación por una barra fija con las acciones.
  - **Análisis › Resumen (2026-12-23)**: conclusiones calculadas, no sólo totales (`src/data/analytics.ts`,
    puro). Un ciclo sirve de referencia si se registró entero; sin ninguno se compara por semanas, y las
    tarjetas nunca salen vacías. La proyección suma gastado + fijos pendientes + variable al ritmo propio
    y de los ciclos cerrados, sin las compras atípicas; la de cada categoría usa la misma cuenta.
    El ahorro de Análisis no es la «Capacidad de ahorro» de Inicio: esa es otra cifra.
  - **La casa mira adelante y separa aporte de cuotas (2026-12-23)**: `houseUpcoming` (depósitos, pagos con fecha y
    devoluciones de los próximos 30 días), `src/data/houseInsight.ts` (disponible de la cuenta común y gasto por
    categoría). Lo puesto por cada quien se lee en tres partes que suman: `aporteMinor`, `cuotasPutMinor`, `gastosMinor`.
    Nunca se escribe «Falta»: antes del día se dice «Depósito previsto» (`pendingMinor`). `quotaInDeposit` (lista de cambios
    por ciclo) mete la parte de quien pagó la cuota en su depósito y la casa le devuelve la cuota entera.
    Ciclo son cuatro tarjetas que cambian al tocarlas (disponible, aportes en placas, gasto por tipo o categoría, saldo previsto
    fecha por fecha): lo nuevo entra en una de ellas o en una hoja, no como tarjeta apilada (Gonzalo).
  - **Gráficos (2026-12-23)**: `CycleChart.tsx` («Tu ciclo»: montos en un carril aparte, `laneRows`), `LimitBar.tsx`
    (gastado, proyección, límite y hoy), `BalanceRange.tsx` y la proyección de Análisis, con el mismo `useScrub.ts` y un
    renglón de lectura encima. La proyección sube en la fecha de cada fijo (`SpendProjection.path`); una categoría con una o
    dos compras no se proyecta. Plan › Próximos es una sola lista con el saldo primero;
    Deudas › Cuotas dibuja una fila por compra (`InstallmentCalendar.tsx`, con `InstallmentOutlook.schedule`); Evolución del
    gasto muestra un solo dato por vez; el calendario pinta tres tonos cuyos cortes salen de los días (`heatLevels.ts`).
    Los `--cat-*` los fija `color-categorias.test.ts`: no cambiarlos a ojo.
    Análisis › Resumen lleva la cascada «De los ingresos al ahorro» (`savingsRoute.ts`), que siempre suma; Préstamos, la «Simulación
    de pagos» (`loanPlan.ts`, la misma cuenta que `loanReading`); y Casa › Ciclo, «Aportes y gastos» (`houseFlow.ts`: el espacio entre
    las dos líneas es siempre el saldo de la cuenta común).
  - **Botones y controles (2026-12-23)**: `src/styles/37-botones.css` fija letra, alturas y
    respuesta al presionar; todo control nuevo se suma a su sección 2. «Pagos por confirmar» (`UpcomingDues`, en
    Plan › Fijos e Inicio › Por resolver) abre un pago a la vez, y el visto registra el monto que la fila muestra; un fijo
    que varía nunca se registra sin abrirlo. `ToqueIPhone` pone el interruptor de Safari sobre el nuestro para que vibre.
  - **Elementos visuales (2026-12-23)**: cada categoría tiene un solo color en toda la app
    (`categoryColor`, y `categoryShades` cuando dos comparten barra), y su dibujo de dos tonos sale del
    emoji guardado (`Glifo`, `src/visual-kit/categoryGlyphs.ts`; un emoji que no es de fábrica se muestra tal
    cual). Piezas únicas: `Medidor` (lo lleno es lo gastado), `EstadoTag`, `Vacio` y `CardFace`, con estilos en
    `src/styles/37-elementos-visuales.css`. Ninguna lista ni gráfico por categoría va sin su ícono.
  - **Still deferred:** release-grade human identity freeze, first-click/findability sessions,
    auto-posting of recurrences (deliberately NOT wired — Gonzalo, 2026-09-23: each due date
    asks for confirmation, by recording the expense or «Omitir esta fecha» (`skippedDates`), and
    an unconfirmed one keeps being flagged as late in Inicio and Plan › Fijos; `upcomingDues`
    looks back two cycles and shows one row per rule, oldest date first),
    reconciliation/month-close data contracts, and household sync for more than two people
    (the person↔profile matching asks per member, but nothing has exercised three). Emoji
    personalization is ratified and accessible. Unit, behavior, accessibility, Kit, house,
    phone, Safari, corrupt-data and desktop visual gates are current for schema v3.

## Guía de diseño

Any UI change follows `docs/guia-diseno.md` (in Spanish): the design and visual-review
criteria shared with ArtTracker. Its first automated check is
`src/__tests__/diseno.contract.test.ts`, and `.github/workflows/pruebas.yml` runs the tests
and the build on every PR. Shadows come only from the five heights in
`src/styles/37-alturas.css` (`--altura-*`, 2026-12-23); no view writes its own.

## Agentic OS — skills

App-relevant skills are vendored in **`.claude/skills/`** (self-contained; the App Identity
OS validator + schema are in `.claude/scripts/` and `.claude/schema/`). Read a skill's
`SKILL.md` before that kind of task; several run as a workflow the skill describes.

| Skill | Use it when |
| --- | --- |
| `orchestrate-app-identity` | Coordinating a multi-phase identity program (≥2 of create/compile/build/audit). Start here for end-to-end identity→product work. |
| `create-app-identity` | Create/evolve/reconstruct the canonical `identity.json` — brief, territories, freeze. |
| `compile-app-identity` | Compile an approved `identity.json` → `tokens.css`, brand SVGs, reference docs, provenance. |
| `build-branded-react-app` | Implement or restyle the React app under the frozen identity. |
| `audit-app-identity` | Independent, read-only audit of identity vs. artifacts, code, and runtime. |
| `frontend-design` | Producing distinctive, production-grade frontend/UI. |
| `emil-design-eng` | UI polish, component design, animation/interaction craft. |
| `visual-ui-inspector` | Browser-based visual QA of the rendered UI (screenshots, real DOM). |
| `govern-visual-harmony` | Compositional-geometry **authority** over both builders. Mode A **directs** — authors the Harmony Contract + token directives (`create-app-identity` encodes) + implementation brief (`build-branded-react-app` implements): grid, spacing scale, alignment, proximity, repetition, Gestalt, balance, hierarchy, tokens, Swiss style. Mode B **audits** conformance → verdict. Directs via binding contract, never edits identity.json/CSS. Complements `audit-app-identity` (brand/semantics) and `qa:house` (runtime pins). |

Excluded on purpose (other domains / other product): the Prosecnur, flonat/LaTeX, survey,
Loops-email, and AI-Q skills — do not use them here.

## Commands

```bash
npm run dev            # Vite dev server
npm run build          # tsc -b && vite build
npm run identity:compile   # regenerate identity artifacts
npm run qa:visual | qa:house | qa:a11y | qa:behavior | qa:kit | qa:empty
npm run qa:filas | qa:margenes   # filas parejas; un solo margen y sin vacíos (con el dev server)
npm run qa:phone | qa:safari | qa:corrupto | qa:hogar | qa:ciclo
npm run qa:hogar-sync   # dos navegadores + relay real: el libro de la casa cruza
npm run atajos:armar -- "https://…/api/sync/v1/capture/fta_…"   # en la Mac: arma y firma los atajos de iOS (ADR-0012)

# Validate the identity manifest against the vendored schema:
cd .claude/skills/create-app-identity && node ../../scripts/validate-identity.mjs "$PWD/../../../identity.json"
```

## House rules

- Keep the App Identity OS phase boundaries: only `create-app-identity` sets identity
  direction; only `compile-app-identity` declares artifacts reproducible; only
  `build-branded-react-app` edits app UI; only `audit-app-identity` issues the verdict.
  `govern-visual-harmony` owns the **composition-geometry contract** (grid/spacing/harmony)
  and directs both builders through it, but ratifies no token and edits no file itself —
  `create-app-identity` still encodes + human-approves geometry token values.
- Data stores **semantic keys** (`colorRole`/`iconKey`), never raw hex — a rebrand must not
  rewrite stored data.
- Factory categories live in `src/data/categorySeeds.ts` and only seed NEW profiles; an existing book is never
  rewritten — people opt in through Categorías › "Categorías sugeridas". `seededBefore20261222` is frozen on purpose.
- No new runtime dependencies without cause (the design system is dependency-free CSS/JS).
- Privacy: **two paths, two trust models, and the difference is deliberate.** Device-to-device
  sync (ADR-0005/0006) is E2E-encrypted and the relay never sees plaintext. An **account**
  (ADR-0010) stores the documents readable on the server — Gonzalo accepted that price in
  exchange for recovering a forgotten password by email, and the account screen says so
  before he types anything. Do not "restore" E2E on the account path without his decision.
