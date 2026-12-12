# Decisiones de Gonzalo — 2026-09-19

Sus respuestas a la lista de decisiones pendientes, y lo que cada una implica. Escrito
antes de tocar código porque dos de ellas cambian un ADR y una tercera cambia el
comportamiento de la app con dinero.

---

## 1 · Sincronización: «Te doy mi consentimiento»

La puerta queda abierta. Lo que **no** doy por aprobado, porque él no lo vio y ADR-0005
lo exige por separado: **plataforma, recuperación y threat model**. Su consentimiento
abre el trabajo; esos tres documentos son parte del trabajo, no un trámite que el
consentimiento salta. Se los presento para que los lea antes de que nada salga del
equipo.

Concretamente, lo primero es escribirlos, no cablear el relay:

- **Plataforma:** qué corre dónde (Cloudflare Workers + D1), qué ve el relay
  (sobres cifrados y nada más) y qué pasa si el relay desaparece.
- **Recuperación:** qué ocurre si pierde el equipo. Hoy la llave privada es no
  exportable y vive sólo en ese equipo: perderlo es perder la identidad. Hay
  `createRecoveryEnvelope` escrito y sin usar. Esto hay que resolverlo ANTES de que
  dependan de la sincronización, no después.
- **Threat model:** contra quién protege y contra quién no.

## 2 + 3 · Crédito y Cuentas en la casa — CHOCAN CON ADR-0005, y él manda

Sus palabras: Crédito en la casa es «registrar en qué tarjeta se pagó algo de la casa y
**de quién fue la tarjeta**», y la casa «no registra tarjetas, registra sólo una cuenta
bancaria compartida como fondo y además es capaz de registrar las fuentes de ambos
perfiles (sus cuentas y tarjetas)».

**El choque, dicho antes de programarlo.** ADR-0005 L46 y L49-50:

> «Una cuenta personal nunca se referencia desde un evento compartido.»
> «Un gasto común pagado personalmente registra quién adelantó el dinero y cómo se
> divide, **pero no revela su tarjeta, banco o saldo personal**.»

Lo que pide es exactamente lo que esa cláusula prohíbe. No es un malentendido suyo: esa
cláusula se escribió para un producto multiusuario genérico, donde dos personas pueden
compartir gastos sin querer enseñarse los bancos. Su casa no es ese caso — son dos
personas que ya se cuentan en qué tarjeta pagaron.

**Resolución:** la cláusula no se ignora en silencio, se **enmienda** con su nombre y su
fecha, y la enmienda dice qué se gana y qué se pierde:

- Se gana: la casa puede responder «esto lo pagó la Visa de Gonzalo», que es la
  pregunta real cuando a fin de mes hay que decidir qué tarjeta se paga con el fondo.
- Se pierde: el libro compartido deja de ser opaco sobre los medios de cada uno. Si
  algún día alguien más entra a la casa, verá esos medios. **Hay que decirlo en la
  interfaz antes de que se registre el primero, no después.**

**Lo que NO cambia:** el saldo personal sigue fuera. Registrar «fue la Visa de Gonzalo»
no es registrar cuánto tiene Gonzalo en la Visa.

**Consecuencia sobre el hallazgo abierto:** la casa deja de poder crear tarjetas propias
(él lo dice explícito), así que eso sí se bloquea. Lo que la casa gana es poder
REFERENCIAR las de sus miembros.

## 4 · Ingresos en la casa → los abonos a la cuenta mancomunada

De acuerdo con él. No se oculta: se renombra y se reenfoca a lo que de verdad entra a la
cuenta común. Toca `architecture.navigation`, así que pasa por `create-app-identity`.

## 5 · Cablear las recurrencias — implicancias, que fue lo que pidió

`materializeDueRecurringExpenses` está probado y sin conectar. Cablearlo significa que
**la app escribe movimientos de dinero sin que nadie los teclee**. Implicancias reales:

1. **Un gasto que aparece solo es un gasto que nadie revisó.** El alquiler se registra
   el día 4 aunque ese mes no se haya pagado todavía, o se haya pagado otro monto.
2. **Cambia el saldo y el reparto del hogar.** Un movimiento auto-generado entra en
   `householdMonth` como cualquier otro: mueve lo que a cada uno le toca poner.
3. **Sólo ocurre si alguien abre la app.** Si nadie la abre en dos meses, los dos meses
   se materializan de golpe al abrirla.
4. **Deshacerlo es trabajo manual** si se materializó algo que no correspondía.

**Mi recomendación, que es lo que voy a implementar salvo que digas otra cosa:** que
NO poste solo. Que lo que vence aparezca como una propuesta con un botón —«registrar
este gasto»— con su monto editable. Se gana el círculo cerrado que él quería y no se
gana un libro que se escribe solo. Si prefiere el automático puro, lo cambio.

## 6 · `out/` — decido yo

Se lo devuelvo y lo excluyo en `vite.config.ts`. No hay razón para que Vite escanee
297 MB con un Chromium dentro, y así recupera su carpeta sin pagar los 9 s de arranque.

## 7 · Sus dos cambios en `src/styles.css` — hecho

Commiteados como suyos (`2ca3fff`), con su explicación tal cual.

## 8 · `manifest_hash` — decido yo

Se fija una receta y se recalcula. Un sello que nadie puede reproducir no prueba nada;
peor, aparenta que sí. Lo dejo comprobable por `identity:compile` y verificado por el
gate, o lo quito. Un hash falso es peor que ningún hash.

## 9 · El sidebar del perfil compartido (instrucción aparte, del mismo día)

«El sidebar y sus elementos para el perfil compartido deben ser diferentes a los de un
perfil personal, ya que tienen naturalezas distintas.»

Reforzado el mismo día: «los paneles de Hogar son sustancialmente diferentes pero
relacionados a los de los perfiles personales».

Es la misma idea que 2, 3 y 4 llevadas a la navegación entera, y encaja con lo que ya
se fue descubriendo por partes: una casa no cobra sueldo, no tiene tarjetas propias, no
tiene patrimonio. Toca `architecture.navigation` en `identity.json`, así que pasa por
`create-app-identity` y por él.

**«Diferentes pero relacionados» es la restricción de diseño, y conviene leerla bien.**
No son dos apps: son dos naturalezas del mismo libro. Lo que ya se ha hecho por partes
sugiere la forma que esto debería tomar, y conviene hacerla explícita antes de tocar la
navegación:

- **Mismo esqueleto, distinto contenido.** Crédito no desaparece en la casa: cambia de
  pregunta —de «cuánto debo» a «con qué se pagó y de quién es»—. Eso ya está hecho
  (`5f67202`) y es el patrón a repetir, no una excepción.
- **Cada sección conserva su sitio y su nombre cuando ambos existen**, para que pasar
  de un perfil a otro no obligue a reaprender dónde está nada.
- **Lo que una casa no tiene, no se rellena con ceros**: o se sustituye por la pregunta
  equivalente, o se va.

**Inventario de lo que falta para que la navegación sea coherente** (medido, no
supuesto): el subtítulo de cada ruta vive en `src/navigation.ts` y hoy es único para
los dos perfiles — «Deuda, utilización, cuotas y pagos» se lee igual en la casa. Los
títulos y subtítulos son, por tanto, lo primero que hay que hacer variar por perfil, y
es lo que obliga a pasar por `identity.json`.

---

## 10 · Verlo desde el perfil personal (aclaración suya, mismo día)

Textual: «si desde HOGAR registro un gasto, ese gasto debe verse en perfil personal y
saber cuál fuente fue; o sea, desde el personal debe verse como un gasto para la casa,
el tipo de gasto de la casa, y de qué cuenta o tarjeta salió».

**Medido: hoy depende de con qué se pagó, y sólo la mitad cumple.**

- **Con tarjeta** ya funciona: la pierna privada es un gasto con categoría, con
  `advanceFor` apuntando a la casa y con el `cardId` real. Se lee «comida, para la
  casa, con la Visa».
- **Con débito, Yape o efectivo NO**: la pierna privada es una TRANSFERENCIA a la caja
  de la casa. Sale la plata y sale de la cuenta correcta, pero no dice de qué tipo de
  gasto se trataba. Se lee «moví 320 a la casa», no «compré comida para la casa desde
  el BCP».

**Por qué era una transferencia y por qué NO la voy a convertir en gasto.** La forma se
eligió a propósito: con débito la plata salió hoy, y `personalMargin` cuenta esa pierna
como `toHouseholdMinor` para poder responder «cuánto de mi sueldo se fue a la casa» —
su pregunta del 2026-09-17, la de «me quedan como 400». Si pasa a ser un gasto normal,
se mezcla con su consumo propio y esa lectura se rompe.

**Corrección a lo que escribí primero aquí:** dije que poner la categoría de la casa en
la pierna privada duplicaría su «Comida» personal. **Es falso** y conviene que quede
dicho: `byCategory` ya excluye los adelantos mediante `isOwnSpend`, y además sólo lee
gastos, no transferencias. La razón de verdad para un campo descriptivo es otra, y es
la misma que la de `paidWith.label`: **un id de categoría de la casa no se puede
resolver desde el libro personal**, porque cada perfil tiene sus propias categorías.
Mostrarlo daría un hueco o un id crudo.

**Y midiendo esto apareció un fallo real, ya arreglado (`476ef79`):** un adelanto con
TARJETA y una categoría que sólo existe en la casa —«Limpieza», «Mascota», o cualquiera
que ellos creen— se rechazaba entero, porque esa pierna se valida contra el libro
personal. Era su flujo más común.

**Lo que sí hay que hacer:** un campo DESCRIPTIVO en la pierna privada —para qué casa
es y de qué tipo de gasto se trató— que la pantalla pueda mostrar y que NINGÚN selector
de agregación lea. Se gana lo que pidió (verlo, con su tipo y su fuente) sin romper el
margen personal ni duplicar la categoría.

---

## 11 · Repensar el perfil del hogar entero (dirección suya, 2026-09-19)

Textual: «además, en el perfil de la casa las protagonistas no son las tarjetas (en
referencia al scroll de tarjetas deslizable del inicio, que funciona muy bien en el
perfil personal pero no en éste). Por eso te digo que hay que repensar por completo el
perfil de hogar para que sea un perfil complementario que se comunica con los perfiles
asociados a ella».

**Medido en el navegador, y le da la razón con números:** el carrusel de Inicio en el
perfil compartido muestra **un (1) elemento** — «1 / 1» — con flechas de anterior y
siguiente que no llevan a ninguna parte, y presenta la cuenta común **vestida de
tarjeta de plástico**: «DÉBITO · •••• •••• •••• 0001». Un componente diseñado para
hojear varios instrumentos mostrando uno solo, y con la metáfora equivocada: la casa
tiene UNA cuenta bancaria compartida como fondo (su punto 3), no una cartera de
tarjetas que hojear.

**La frase que ordena todo lo demás es «complementario que se comunica».** Un perfil
personal responde «cuánto tengo y en qué se me va». La casa no es una versión de eso
con otros datos: su materia prima es **la relación entre los perfiles asociados**.
Todo lo que se ha ido descubriendo por partes encaja con eso, y conviene leerlo junto:

- Crédito en la casa no es «mis tarjetas» sino «con qué medio de quién se pagó»
  (`5f67202`).
- Ingresos en la casa no es sueldo sino abonos a la cuenta mancomunada (su punto 4).
- El patrimonio de la casa «es de sus miembros, no de la casa».
- Los aportes, las posiciones y el reparto sólo existen porque hay dos personas.

**Consecuencia para Inicio:** el protagonista del hogar no puede ser un carrusel de
instrumentos. Los candidatos que la propia data ya sostiene son la posición de cada
miembro, lo que la casa debe y a quién, y lo que falta aportar este mes.

**A quién le toca.** Esto ya no es una reparación: es rehacer los esqueletos de
composición del perfil compartido (§V3.7) y la navegación. Va por
`govern-visual-harmony` en Modo A —que autoriza los esqueletos y la jerarquía— y por
`create-app-identity` para `architecture.navigation`, con su puerta humana. No se
improvisa desde el rol de implementador.
