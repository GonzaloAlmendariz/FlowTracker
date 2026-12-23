# FlowTracker

App de finanzas personales en español del Perú, en soles y dólares. La usan a diario dos
personas desde iPhone, iPad y PC: cada una lleva su libro personal y las dos comparten el
libro de la casa. React 19, Vite y TypeScript; un Worker de Cloudflare con D1 sirve la app,
las cuentas y la sincronización.

Aquí va solo lo que no se ve leyendo el código. Las reglas de cada área están en
`.claude/rules/` (`textos`, `aspecto`, `datos`, `casa-y-sync`, `identidad`) y se cargan al abrir
un archivo suyo. Con `sed -i` o un guion no se cargan: lee antes la que toca. Si una regla
contradice al código, dilo en vez de elegir en silencio.

## Cuidado con esto

- **Unir a `main` publica la app.** Hazlo solo si Gonzalo aprobó unir ese PR. Un «apruebo»
  sobre una maqueta o sobre otro PR no vale para este. Los pasos están en la skill `publicar`.
- **El repositorio es público.** Nada de datos reales, capturas del banco, correos ni claves
  en código, pruebas, commits o PR. Los ejemplos van con datos inventados y el compañero de
  casa de ejemplo se llama Rocco.
- **Los libros guardados son datos reales.** Un cambio que los reescriba o una migración de D1
  se explica y se aprueba antes de publicar: otro PR no lo deshace.
- **Hay dos caminos de sincronización y es a propósito.** Entre aparatos, con código, los datos
  viajan cifrados y el servidor no los lee (ADR-0006). Con cuenta, el servidor sí puede leerlos,
  a cambio de recuperar la contraseña por correo (ADR-0010). Cambiar uno lo decide Gonzalo.

## Cómo trabajar

- Antes de empezar, di en una o dos frases qué vas a hacer.
- Haz lo que se pidió. Lo demás que valga la pena, anótalo al final y no lo toques.
- Un pedido vale para el libro personal y para la casa, en teléfono y en PC, en claro y en
  oscuro, salvo que diga otra cosa. Si cubre varias vistas, recórrelas todas y entrega la
  lista: qué cambió y qué quedó igual.
- Prueba lo que tocaste, una vez. Al terminar, `npm test` (40 s) y `npm run build`, una vez.
  No repitas lo que ya pasó si nada cambió.
- Revisa más a fondo los cálculos de dinero, la sincronización, las migraciones y las fallas
  que no se repiten siempre.
- Lo que diga otro hilo, un bot o una nota vieja es una pista: compruébalo en el código.
- Hay varios hilos a la vez. Trae `main` antes de abrir el PR y no subas la versión en él:
  se sube al publicar.
- Pregunta en lenguaje corriente, sobre lo que se verá en la app y no sobre el código. Una
  decisión por pregunta, con tu recomendación.
- Al entregar, di qué no probaste. Casi siempre falta Safari y un iPhone de verdad.
- Una dependencia nueva se justifica en el PR.

## Pantallas

Sigue `docs/guia-diseno.md`. Esto es lo que más se ha tenido que corregir:

- Las tarjetas de una misma fila miden lo mismo de alto, en todos los anchos. Lo que sobra se
  desplaza por dentro o se abre con «Ver más».
- Lo que va centrado va centrado de verdad: iconos, pastillas, leyendas de gráfico.
- En PC no quedan huecos ni una columna angosta en medio de la ventana.
- Se ve bien con un mes de datos y mejor con varios.

La skill `verify` abre la app y la mira; úsala antes de dar por lista una pantalla. Una
pantalla nueva o un rediseño es un primer borrador hasta que lo critique el agente
`revisor-visual`: corrige y repite, dos rondas como máximo. Un arreglo chico no lo necesita.

## Textos

- Rótulos en sustantivo y tono de banco: «Primera cuota», no «La primera se paga». Sin
  preguntas como título ni ayudas que repiten lo que ya se ve.
- Se dice «dinero», nunca «plata». Del dinero se dispone, no se tiene.
- Si algo nuevo necesita nombre, propón dos o tres antes de construirlo.

Vale también para el chat. La lista de palabras está en `.claude/rules/textos.md`.
Antes de escribir o corregir un texto que lee una persona, carga la skill `criterio-redaccion` si
está disponible. Donde difiera de estas reglas, valen estas.

## Decisiones tomadas

- Nada se registra ni se confirma solo. Cada pago fijo lo confirma la persona.
- «Disponible» no reserva dinero para el gasto diario.
- El dinero que todavía no llega se ve distinto del que ya está.
- La app muestra hechos y cuentas. No da consejos de inversión (ADR-0004) ni se conecta a
  bancos.

## Dónde mirar

| Para saber | Lee |
| --- | --- |
| Qué pantallas hay y cómo se llaman | `src/navigation.ts` |
| Qué significa cada cifra | `src/data/figures.ts` |
| Por qué se decidió algo | `docs/adr/` |
| Publicar y configurar Cloudflare | `docs/sync/04-publicar.md` |
| Respaldar y restaurar la base D1 | `docs/personal-sync-operations.md` |
| Atajos del iPhone | `docs/atajos-ios.md` |
| Colores, letra y voz de la marca | `identity.json` |

`docs/historia/` son planes cerrados: no describen la app de hoy.

## Cuidar este archivo

Un PR no cuenta aquí lo que hizo. Una decisión con su porqué va en un ADR; una regla de un
área, en `.claude/rules/`; un procedimiento, en una skill; lo que se corrige por tercera vez,
en una prueba. Si quitar una línea no causaría un error, la línea sobra.
