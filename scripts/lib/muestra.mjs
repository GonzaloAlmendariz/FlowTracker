/* Datos inventados con historia, para mirar la app como se ve en uso.
 *
 * La demo del laboratorio trae los gastos de un solo ciclo y sólo el libro
 * personal. Gonzalo pide que cada pantalla se vea bien «cuando hay pocos meses
 * de uso y aún mejor cuando hay varios», y en la casa también. Esto arma los
 * dos libros de la misma persona, enlazados, con los ciclos que se pidan:
 *
 *     muestra({ perfil: "casa", ciclos: 8, hoy: "2026-12-22" })
 *
 * Devuelve las entradas de `localStorage`. Los montos salen de una semilla fija,
 * así que dos corridas dan la misma captura. `scripts/__tests__/muestra.test.mjs`
 * comprueba que siguen cumpliendo las reglas del modelo. */

const YO = "ana";
const OTRO = "rocco";
const CASA = "casa";

const azar = (semilla) => () => {
  semilla = (semilla + 0x6d2b79f5) | 0;
  let t = Math.imul(semilla ^ (semilla >>> 15), 1 | semilla);
  t = (t + Math.imul(t ^ (t >>> 7), 61 | t)) ^ t;
  return ((t ^ (t >>> 14)) >>> 0) / 4294967296;
};

const dos = (n) => String(n).padStart(2, "0");
/** El día `d` del mes que está `atras` meses antes de `hoy`, sin pasarse del último día. */
const diaDe = (hoy, atras, d) => {
  const [anio, mes] = hoy.split("-").map(Number);
  const primero = new Date(Date.UTC(anio, mes - 1 - atras, 1));
  const ultimo = new Date(Date.UTC(primero.getUTCFullYear(), primero.getUTCMonth() + 1, 0)).getUTCDate();
  return `${primero.getUTCFullYear()}-${dos(primero.getUTCMonth() + 1)}-${dos(Math.min(d, ultimo))}`;
};

export function muestra({ perfil = "personal", ciclos = 8, hoy = "2026-12-22", metas = 1, devoluciones = false, ingreso, junta = "" } = {}) {
  const sello = (iso) => Date.parse(`${iso}T12:00:00Z`);
  const ahora = sello(hoy);
  const al = (atras, d) => diaDe(hoy, atras, d);
  /* El ciclo de la casa abre el 26: el vigente empezó este mes o el anterior.
     La historia arranca con el primero de la casa, unos días antes que el primer
     mes personal, para que el sueldo que paga ese mes también esté anotado. */
  const vigente = Number(hoy.slice(8)) >= 26 ? 0 : 1;
  const inicio = al(vigente + ciclos - 1, 26);
  const rnd = azar(20261222);
  const entre = (min, max) => Math.round((min + rnd() * (max - min)) * 10) * 10;
  const uno = (lista) => lista[Math.floor(rnd() * lista.length)];
  const fila = (id, resto) => ({ id, updatedAt: sello(inicio), ...resto });

  let n = 0;
  const movimiento = (fecha, resto) => ({ id: `m${(n += 1)}`, date: fecha, createdAt: sello(fecha), updatedAt: sello(fecha), ...resto });
  const mios = [];
  const deCasa = [];
  /** Sólo lo que ya pasó: un gasto con fecha futura no es historia. */
  const anotar = (libro, fecha, resto) => { if (fecha <= hoy) libro.push(movimiento(fecha, resto)); };

  const debito = (accountId, instrumentId) => ({ paymentMethod: "debit", accountId, instrumentId });
  const credito = (cardId) => ({ paymentMethod: "credit", cardId, cardCurrency: "PEN" });
  const gasto = (fecha, amountMinor, categoryId, note, pago, extra = {}) =>
    anotar(mios, fecha, { kind: "expense", amountMinor, categoryId, note, behavior: "flexible", ...pago, ...extra });

  /* Lo comprado con la Visa por estado, para que cada pago cubra el suyo. */
  const estados = new Map();
  const conVisa = (atras, d, amountMinor, categoryId, note, cuotas = 1, extra = {}) => {
    const cierre = d <= 15 ? atras : atras - 1;
    for (let k = 0; k < cuotas; k += 1) estados.set(cierre - k, (estados.get(cierre - k) ?? 0) + Math.round(amountMinor / cuotas));
    gasto(al(atras, d), amountMinor, categoryId, note, credito("visa"), { ...(cuotas > 1 ? { installments: { count: cuotas, startMonth: al(cierre, 1).slice(0, 7) } } : {}), ...extra });
  };

  for (let atras = ciclos; atras >= 0; atras -= 1) {
    if (al(atras, 28) < inicio) continue;
    anotar(mios, al(atras, 28), { kind: "income", amountMinor: 460000, accountId: "sueldo", sourceId: "s-sueldo", incomeKind: "sueldo", recurringRuleId: "r-sueldo", note: "Sueldo" });
    anotar(mios, al(atras, 29), { kind: "transfer", amountMinor: 30000, note: "Ahorro del mes", from: { kind: "account", id: "sueldo" }, to: { kind: "account", id: "ahorro" } });
  }
  for (let atras = ciclos - 1; atras >= 0; atras -= 1) {
    if (atras % 3 === 1) anotar(mios, al(atras, 16), { kind: "income", amountMinor: entre(900, 2400), accountId: "sueldo", sourceId: "s-otros", incomeKind: "otro", note: "Consultoría" });

    gasto(al(atras, 9), 9990, "celular", "Celular", debito("sueldo", "i-debito"), { behavior: "fixed", recurringRuleId: "r-celular" });
    conVisa(atras, 12, 14900, "salud", "Gimnasio", 1, { behavior: "fixed", recurringRuleId: "r-gimnasio" });
    conVisa(atras, 18, 4790, "salidas", "Streaming", 1, { behavior: "fixed", recurringRuleId: "r-streaming" });
    for (const d of [2, 6, 10, 13, 17, 20, 24, 27]) gasto(al(atras, d), entre(14, 58), "comer", uno(["Almuerzo", "Café", "Menú", "Cena"]), debito("sueldo", "i-yape"), { time: uno(["08:10", "13:05", "13:40", "20:15"]) });
    for (const d of [4, 8, 15, 19, 26]) gasto(al(atras, d), entre(9, 36), "transporte", uno(["Taxi", "Tren", "Bus"]), debito("sueldo", "i-yape"), { time: uno(["07:50", "18:30", "22:10"]) });
    conVisa(atras, 7, entre(70, 240), "salidas", uno(["Cine", "Concierto", "Cena con amigos"]));
    conVisa(atras, 21, entre(60, 210), "ropa", uno(["Zapatillas", "Farmacia", "Ropa"]));
    if (atras % 2 === 0) gasto(al(atras, 11), entre(90, 260), "salud", "Consulta médica", debito("sueldo", "i-debito"));
    if (atras === 2 || ciclos === 1) conVisa(atras, 14, 126000, "trabajo", "Monitor", 6);

    anotar(mios, al(atras, 10), { kind: "transfer", amountMinor: 48000, note: "Cuota del préstamo", from: { kind: "account", id: "sueldo" }, to: { kind: "loan", id: "auto" } });
  }
  for (const [cierre, total] of estados) {
    if (cierre < 1 || cierre > ciclos) continue;
    anotar(mios, al(cierre - 1, 5), { kind: "transfer", amountMinor: total, note: "Pago de Visa", from: { kind: "account", id: "sueldo" }, to: { kind: "card", id: "visa" } });
  }

  /* Reembolsos: la parte de otra persona, uno entero y uno a la cuenta de una compra con tarjeta. */
  const reembolso = (libro, fecha, amountMinor, note, pago) => {
    const de = libro.at(-1);
    anotar(libro, fecha, { kind: "expense", amountMinor, categoryId: de.categoryId, note, behavior: "flexible", ...pago, refundOf: de.id });
  };
  gasto(al(0, 9), 3400, "transporte", "Taxi al aeropuerto", debito("sueldo", "i-yape"), { reimbursable: true, owedBy: "Rocco", owedMinor: 1700 });
  reembolso(mios, al(0, 10), 1700, "Devolución de Rocco", { ...debito("sueldo", "i-yape"), ...(devoluciones ? { refundBy: "Rocco", refundNoticeId: "dv-2" } : {}) });
  gasto(al(0, 18), 9600, "salidas", "Entradas al teatro", debito("sueldo", "i-debito"));
  reembolso(mios, al(0, 20), 9600, "Función cancelada", debito("sueldo"));

  /* La casa. Su ciclo abre el 26, así que casi nunca coincide con el mes. */
  const cicloDe = (fecha) => (Number(fecha.slice(8)) >= 26 ? diaDe(fecha, -1, 1) : fecha).slice(0, 7);
  const comun = { paymentMethod: "debit", accountId: "comun" };
  const deLaComun = (fecha, amountMinor, categoryId, note, extra = {}) => anotar(deCasa, fecha, { kind: "expense", amountMinor, categoryId, note, behavior: "flexible", ...comun, ...extra });
  const aporte = (fecha, quien, amountMinor) => {
    const linkId = `ap-${quien}-${fecha}`;
    anotar(deCasa, fecha, { kind: "transfer", amountMinor, linkId, houseCycle: cicloDe(fecha), from: { kind: "account", id: quien, profileId: quien }, to: { kind: "account", id: "comun" } });
    if (quien === YO) anotar(mios, fecha, { kind: "transfer", amountMinor, linkId, from: { kind: "account", id: "sueldo" }, to: { kind: "account", id: "comun", profileId: CASA } });
  };
  /** Alguien paga con lo suyo algo de la casa: tres piernas, y la caja queda en cero. */
  const adelanto = (fecha, quien, amountMinor, categoryId, categoria, note) => {
    const linkId = `ad-${quien}-${fecha}`;
    anotar(deCasa, fecha, { kind: "expense", amountMinor, categoryId, note, behavior: "flexible", paymentMethod: "debit", accountId: "caja", paidBy: quien, linkId });
    anotar(deCasa, fecha, { kind: "transfer", amountMinor, linkId, from: { kind: "account", id: quien, profileId: quien }, to: { kind: "account", id: "caja" } });
    if (quien === YO) anotar(mios, fecha, { kind: "transfer", amountMinor, note, linkId, from: { kind: "account", id: "sueldo" }, to: { kind: "account", id: "caja", profileId: CASA }, forHousehold: { profileId: CASA, categoryLabel: categoria } });
  };
  const planes = [];
  for (let atras = vigente + ciclos - 1; atras >= vigente; atras -= 1) {
    const abre = al(atras, 26);
    const partidas = [["r-alquiler", "Alquiler", "c-alquiler", 165000], ["r-luz", "Luz", "c-servicios", 14000], ["r-agua", "Agua", "c-servicios", 6500], ["r-internet", "Internet", "c-servicios", 9990], [undefined, "Mercado", "c-mercado", 90000], [undefined, "Limpieza", "c-limpieza", 18000]];
    for (const [ruleId, label, categoryId, plannedMinor] of partidas) planes.push(fila(`p-${cicloDe(abre)}-${label}`, { cycle: cicloDe(abre), ...(ruleId ? { ruleId } : {}), label, categoryId, plannedMinor, included: true }));
    aporte(al(atras, 27), YO, 180000);
    aporte(al(atras, 30), OTRO, 120000);
    deLaComun(al(atras - 1, 3), 165000, "c-alquiler", "Alquiler", { behavior: "fixed", recurringRuleId: "r-alquiler" });
    deLaComun(al(atras - 1, 9), 9990, "c-servicios", "Internet", { behavior: "fixed", recurringRuleId: "r-internet" });
    deLaComun(al(atras - 1, 16), entre(110, 160), "c-servicios", "Luz", { behavior: "fixed", recurringRuleId: "r-luz" });
    deLaComun(al(atras - 1, 24), 6500, "c-servicios", "Agua", { behavior: "fixed", recurringRuleId: "r-agua" });
    for (const d of [2, 8, 15, 21]) deLaComun(al(atras - 1, d), entre(140, 260), "c-mercado", uno(["Mercado", "Supermercado", "Verduras"]));
    adelanto(al(atras - 1, 6), YO, entre(40, 130), "c-limpieza", "Limpieza", "Detergente");
    adelanto(al(atras - 1, 12), OTRO, entre(60, 190), "c-mercado", "Mercado", "Mercado");
    if (atras % 2 === 1) adelanto(al(atras - 1, 19), YO, entre(80, 160), "c-mascota", "Mascota", "Comida del gato");
  }

  deLaComun(al(0, 17), 8900, "c-limpieza", "Aspiradora de mano");
  reembolso(deCasa, al(0, 19), 8900, "Devolución de Aspiradora de mano", comun);

  const cuenta = (id, name, kind, liquidity, saldo, extra = {}) => fila(id, { name, kind, liquidity, currency: "PEN", openingBalanceMinor: saldo, openingAsOf: inicio, colorRole: "income", iconKey: "bank", ...extra });
  const grupo = (id, name, colorRole, emoji, sortOrder, budgetMinor) => fila(id, { name, colorRole, emoji, sortOrder, ...(budgetMinor ? { budgetMinor } : {}) });
  const categoria = (id, name, groupId, colorRole, iconKey, emoji, sortOrder, budgetMinor) => fila(id, { name, groupId, colorRole, iconKey, emoji, sortOrder, ...(budgetMinor ? { budgetMinor } : {}) });
  const fijo = (id, label, dueDay, amountMinor, extra) => fila(id, { label, type: "expense", amountMinor, cadence: "monthly", dueDay, behavior: "fixed", startDate: inicio, ...extra });
  const libro = (id, startDayOfMonth, resto) => ({
    profileId: id, movements: [], accounts: [], creditCards: [], loans: [], paymentInstruments: [], savingsGoals: [], savingsAllocations: [],
    incomeSources: [], categories: [], categoryGroups: [], recurringRules: [], juntas: [], householdPlan: [], householdAgreements: [], categoryRules: [], assets: [], movementComments: [], refundNotices: [],
    preferences: { motion: true, compact: false, startDayOfMonth, updatedAt: ahora }, meta: { updatedAt: ahora, schemaVersion: 3 }, ...resto
  });

  /* Con `metas: 4`: una sin aportes hace meses, una al día, una completa y una sin fecha. */
  const fondos = [
    fila("viaje", { name: "Viaje a Cusco", currency: "PEN", targetAmountMinor: 650000, targetMode: "fixed", targetDate: diaDe(hoy, -7, 15), funding: "earmark", backingAccountId: "ahorro", colorRole: "leisure", iconKey: "goal", emoji: "🏔️" }),
    fila("emergencia", { name: "Emergencias", currency: "PEN", targetAmountMinor: 200000, targetMode: "fixed", targetDate: diaDe(hoy, -10, 30), funding: "earmark", backingAccountId: "sueldo", colorRole: "transport", iconKey: "goal", emoji: "🛟" }),
    fila("laptop", { name: "Laptop para el trabajo", currency: "PEN", targetAmountMinor: 60000, targetMode: "fixed", targetDate: diaDe(hoy, -1, 15), funding: "earmark", backingAccountId: "ahorro", colorRole: "education", iconKey: "goal", emoji: "💻" }),
    fila("curso", { name: "Curso de inglés", currency: "PEN", targetAmountMinor: 90000, targetMode: "fixed", funding: "earmark", backingAccountId: "ahorro", colorRole: "food", iconKey: "goal", emoji: "🎓" })
  ];
  const aportes = [
    fila("viaje-1", { goalId: "viaje", amountMinor: 180000, date: inicio }),
    ...Array.from({ length: Math.min(ciclos, 6) }, (_, atras) => fila(`emergencia-${atras}`, { goalId: "emergencia", amountMinor: 16000, date: al(atras, 5) })),
    fila("laptop-1", { goalId: "laptop", amountMinor: 60000, date: al(0, 2) }),
    fila("curso-1", { goalId: "curso", amountMinor: 15000, date: al(0, 10) })
  ];

  /* Una junta de ocho cuotas con el turno en la quinta y la cuarta sin pagar. `junta` dice en
     qué momento está: "turno", "tarde" (ya pasó la fecha), "recibida" o "completa". */
  const quincenas = Array.from({ length: 20 }, (_, i) => al(6 - Math.floor(i / 2), i % 2 ? 30 : 15));
  const pasadas = quincenas.filter((fecha) => fecha < hoy).length;
  const primera = { turno: pasadas - 4, tarde: pasadas - 5, recibida: pasadas - 5, completa: pasadas - 8 }[junta];
  const fechas = primera == null ? [] : quincenas.slice(primera, primera + 8);
  const juntas = fechas.length === 0 ? [] : [fila("junta", {
    name: "Junta del trabajo", currency: "PEN", quotaMinor: 15000, dates: fechas, turnOn: fechas[4], openingAsOf: inicio,
    ...(inicio > fechas[0] ? { openingPaid: fechas.slice(0, 3).filter((fecha) => fecha < inicio).map((date) => ({ date, amountMinor: 15000 })) } : {}),
    colorRole: "savings", iconKey: "goal", emoji: "🤝"
  })];
  const cuotaDeJunta = (i) => fechas[i] >= inicio && anotar(mios, fechas[i], { kind: "transfer", amountMinor: 15000, note: `Cuota ${i + 1} de Junta del trabajo`, from: { kind: "account", id: "sueldo" }, to: { kind: "junta", id: "junta" }, juntaDue: fechas[i] });
  if (fechas.length) for (const i of [0, 1, 2]) cuotaDeJunta(i);
  if (junta === "recibida" || junta === "completa") {
    const llega = junta === "recibida" ? hoy : fechas[5];
    anotar(mios, llega, { kind: "transfer", amountMinor: 90000, note: "Pozo de Junta del trabajo", from: { kind: "junta", id: "junta" }, to: { kind: "account", id: "sueldo" }, juntaDeducts: [fechas[3], fechas[4]].map((date) => ({ date, amountMinor: 15000 })) });
  }
  if (junta === "completa") for (const i of [5, 6, 7]) cuotaDeJunta(i);

  const personal = libro(YO, 1, {
    juntas,
    movements: mios,
    accounts: [
      cuenta("sueldo", "Cuenta sueldo", "bank", "sueldo", 380000, { bankName: "BCP", emoji: "🏦" }),
      cuenta("ahorro", "Ahorros", "bank", "ahorro", 340000, { bankName: "Interbank", colorRole: "savings", emoji: "🌿" }),
      cuenta("billetes", "Efectivo", "cash", "efectivo", 18000, { colorRole: "other", iconKey: "cash", emoji: "💵" })
    ],
    creditCards: [fila("visa", { name: "Visa", issuerName: "BCP", currency: "PEN", creditLimitMinor: 1200000, closingDay: 15, dueDay: 5, openingDebtMinor: 0, openingAsOf: inicio, annualRatePercent: 45, minimumPaymentPercent: 5, colorRole: "debt", iconKey: "card", emoji: "💳" })],
    loans: [fila("auto", { name: "Préstamo vehicular", lenderName: "BCP", currency: "PEN", openingBalanceMinor: 1200000, openingAsOf: inicio, annualRatePercent: 14.5, installmentMinor: 48000, dueDay: 10, termMonths: 36, colorRole: "transport", iconKey: "transport", emoji: "🚗" })],
    paymentInstruments: [
      fila("i-debito", { name: "Tarjeta de débito", kind: "card", accountId: "sueldo", issuerName: "BCP", colorRole: "transport", iconKey: "card", emoji: "💳" }),
      fila("i-yape", { name: "Yape", kind: "wallet", accountId: "sueldo", issuerName: "BCP", colorRole: "health", iconKey: "wallet", emoji: "📲" })
    ],
    savingsGoals: fondos.slice(0, metas),
    savingsAllocations: aportes.filter((aporte) => fondos.slice(0, metas).some((fondo) => fondo.id === aporte.goalId)),
    incomeSources: [fila("s-sueldo", { name: "Sueldo", colorRole: "income", iconKey: "income", emoji: "💼" }), fila("s-otros", { name: "Consultoría", colorRole: "education", iconKey: "income", emoji: "🧾" })],
    categoryGroups: [grupo("g-diario", "Día a día", "food", "🍽️", 0, 120000), grupo("g-cuidado", "Cuidado personal", "health", "❤️", 1, 60000), grupo("g-disfrutar", "Disfrutar", "leisure", "🎉", 2, 50000), grupo("g-trabajo", "Trabajo", "education", "💼", 3)],
    categories: [
      categoria("comer", "Comer fuera", "g-diario", "food", "food", "🍽️", 0, 32000),
      categoria("transporte", "Transporte", "g-diario", "transport", "transport", "🚌", 1, 15000),
      categoria("celular", "Celular", "g-diario", "services", "services", "📱", 2),
      categoria("salud", "Salud", "g-cuidado", "health", "health", "❤️", 3, 35000),
      categoria("ropa", "Ropa y cuidado", "g-cuidado", "other", "other", "👕", 4, 20000),
      categoria("salidas", "Salidas", "g-disfrutar", "leisure", "leisure", "🎉", 5, 30000),
      categoria("trabajo", "Herramientas de trabajo", "g-trabajo", "education", "education", "🖥️", 6)
    ],
    recurringRules: [
      fila("r-sueldo", { label: "Sueldo", type: "income", amountMinor: 460000, cadence: "monthly", dueDay: 28, sourceId: "s-sueldo", accountId: "sueldo", startDate: inicio }),
      fijo("r-celular", "Celular", 9, 9990, { categoryId: "celular", paymentMethod: "debit", accountId: "sueldo" }),
      fijo("r-gimnasio", "Gimnasio", 12, 14900, { categoryId: "salud", paymentMethod: "credit", cardId: "visa" }),
      fijo("r-streaming", "Streaming", 18, 4790, { categoryId: "salidas", paymentMethod: "credit", cardId: "visa" })
    ]
  });

  const casa = libro(CASA, 26, {
    movements: deCasa,
    accounts: [
      cuenta("comun", "Cuenta común", "bank", "sueldo", 0, { colorRole: "savings", holderProfileIds: [YO, OTRO] }),
      cuenta("caja", "Caja de la casa", "cash", "caja", 0, { colorRole: "other", iconKey: "cash", holderProfileIds: [YO, OTRO] })
    ],
    categoryGroups: [grupo("h-vivienda", "Vivienda y servicios", "housing", "🏠", 0), grupo("h-despensa", "Mercado", "food", "🛒", 1), grupo("h-hogar", "Hogar", "services", "🧹", 2)],
    categories: [
      categoria("c-alquiler", "Alquiler", "h-vivienda", "housing", "housing", "🏠", 0),
      categoria("c-servicios", "Servicios", "h-vivienda", "services", "services", "💡", 1),
      categoria("c-mercado", "Mercado", "h-despensa", "food", "food", "🛒", 2),
      categoria("c-limpieza", "Limpieza", "h-hogar", "services", "services", "🧹", 3),
      categoria("c-mascota", "Mascota", "h-hogar", "other", "other", "🐾", 4)
    ],
    recurringRules: [["r-alquiler", "Alquiler", 3, 165000, "c-alquiler"], ["r-internet", "Internet", 9, 9990, "c-servicios"], ["r-luz", "Luz", 16, 14000, "c-servicios"], ["r-agua", "Agua", 24, 6500, "c-servicios"]]
      .map(([id, label, dueDay, monto, categoryId]) => fijo(id, label, dueDay, monto, { categoryId, paymentMethod: "debit", accountId: "comun" })),
    householdAgreements: [fila("ac-1", { profileId: YO, sharePercent: 60, contributionDay: 27 }), fila("ac-2", { profileId: OTRO, sharePercent: 40, contributionDay: 30, ...(ingreso ? { joinedOn: ingreso } : {}) })],
    householdPlan: planes,
    // Una devolución de cada lado: la que espera respuesta y la que se rechazó.
    refundNotices: devoluciones ? [
      fila("dv-1", { fromProfileId: OTRO, toProfileId: YO, label: "Entradas de cine", amountMinor: 3200, currency: "PEN", date: hoy, createdAt: ahora }),
      fila("dv-2", { fromProfileId: YO, toProfileId: OTRO, label: "Taxi al aeropuerto", amountMinor: 1700, currency: "PEN", date: hoy, createdAt: ahora - 1000, answer: "rechazado", answeredAt: ahora })
    ] : []
  });

  const persona = (id, name, kind, extra = {}) => ({ id, name, kind, currency: "PEN", locale: "es-PE", createdAt: sello(inicio), updatedAt: ahora, ...extra });
  const registro = {
    schemaVersion: 3, activeProfileId: perfil === "casa" ? CASA : YO,
    profiles: [persona(YO, "Ana", "personal"), persona(OTRO, "Rocco", "personal", { remote: true }), persona(CASA, "La casa", "shared", { linkedProfileIds: [YO, OTRO] })]
  };
  return {
    "flowtracker.v3.registry": registro,
    "flowtracker.lastBackupAt": ahora,
    [`flowtracker.v3.profile.${YO}`]: personal,
    [`flowtracker.v3.profile.${OTRO}`]: libro(OTRO, 1, {}),
    [`flowtracker.v3.profile.${CASA}`]: casa
  };
}

/** Deja la muestra puesta antes de que la app abra. */
export const sembrarMuestra = (context, opciones) => context.addInitScript((entradas) => {
  for (const [clave, valor] of Object.entries(entradas)) localStorage.setItem(clave, JSON.stringify(valor));
}, muestra(opciones));
