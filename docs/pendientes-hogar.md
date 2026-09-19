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
- [ ] **¿Ocultar Crédito en un perfil compartido?** Hoy muestra ceros: por diseño las
      tarjetas viven en el libro de cada miembro. Ocultarla cambia
      `architecture.navigation` → pasa por `create-app-identity` y por ti.
- [ ] **¿Ocultar Ingresos en un perfil compartido?** Una casa no cobra sueldo; lo que le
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
- [ ] **Metas compartidas.** ADR-0005 caso 5 las contempla (meta y cuenta de respaldo del
      workspace, cada aporte conserva autoría) y hoy Metas en un hogar es la vista
      personal sin más.
- [x] **Gastos dice «débito + consumos a crédito»** — hecho (`f2e549f`), y con él otras
      tres afirmaciones falsas sobre tarjetas que la misma barrida encontró en Análisis.
      Anotado aparte y sin tocar: «Tarjetas y cuentas» en Inicio, donde «Tarjetas» es el
      nombre de la pestaña (fichas), no plásticos — ambigüedad anterior y no del hogar.

## C · Deuda técnica que dejé anotada

- [ ] **`materializeDueRecurringExpenses` está probado pero sin cablear** (venía de antes).
      Ahora que los avisos de vencimiento existen, cierra un círculo natural.
- [x] **Pruebas de accesibilidad propias del hogar** — hechas (`4b04462`). Trece nuevas
      (117 en total): las tres pestañas de Hogar, sus paneles con nombre, y los botones
      de «fue aporte de…» con nombres accesibles distintos entre sí.
- [ ] **`qa:behavior` se CAE (no falla: se cae) ~1 de cada 4 corridas.** Medido el
      2026-09-18/19, distinto del check intermitente ya cerrado. **Cinco caídas, cinco
      sitios distintos** —«Guardar gasto», «Retirar Regla automatizada», el monto del
      presupuesto, la pestaña «Reportes»— todas con la MISMA forma: Playwright resuelve
      el elemento y el clic nunca asienta.
      **Descartado por medición, no por intuición:** (a) que la interfaz no quepa —a
      1366×641 el diálogo de gasto entra entero, 104–616 de 641, y nada se recorta;
      (b) la carga de la máquina —1 caída en 3 corridas limpias; (c) un remontaje de la
      fila —la clave de React es `category.id` y la demo siempre da presupuesto a
      «Estilo de vida», así que la subcategoría se renderiza siempre.
      **Pista viva, medida:** 5,5 s después de cargar Inicio quedan SEIS animaciones en
      estado `running` con duración 160–280 ms y una sola iteración. Una animación de
      160 ms no debería seguir corriendo, y la comprobación de estabilidad de Playwright
      es exactamente lo que eso rompería, en cualquier sitio. Seguir por ahí.
      **Ya hecho:** el paso del presupuesto reporta en vez de morirse (`ceda3fe`).
- [x] **El aviso de ingreso ya ofrece convertirlo** — hecho (`b8eef3c` dominio, `49c0b59`
      interfaz). Un botón por abono y por miembro, porque la app no puede saber de quién
      fue y un solo «convertirlo» sobre el total decidiría por ustedes.
- [ ] **`householdCoverage` y `householdCardId` quedan deprecadas y vivas** como respaldo
      de documentos creados con una tarjeta dentro del perfil compartido. Borrarlas cuando
      ya no pueda existir tal documento.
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
- **Que Renzo registre desde su equipo.** Depende de A·1.
- **Deduplicación** cuando los dos anoten el mismo gasto. Se resuelve con idempotencia por
  `linkId` cuando haya dos dispositivos; hoy es inalcanzable.
