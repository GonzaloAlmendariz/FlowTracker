# Guía de diseño común

Versión 1, 12 de diciembre de 2026. Es la misma guía en ArtTracker y en
FlowTracker; solo la última sección cambia según la app.

## Para qué es esta guía

ArtTracker y FlowTracker son apps jóvenes y cambian rápido. Esta guía junta los
criterios de diseño que las dos comparten, para que cada cambio se vea del mismo
nivel sin tener que repetir las mismas correcciones.

Los criterios salen de Prosecnur, que es la app con el diseño más cuidado y con
el control estético más estricto. Prosecnur no se toca ni tiene que seguir esta
guía: es una app local de escritorio con otra lógica. De ella solo se toma cómo
diseña y cómo revisa lo que diseña.

La guía no unifica el estilo. Cada app conserva su identidad: ArtTracker en
petróleo, sobria y plana; FlowTracker cálida y con vidrio, que es solo suyo. Lo
común es la forma de decidir y de revisar, no los colores.

Si esta guía choca con la identidad de una app (`identity.json` o sus tokens),
manda la identidad y la guía se corrige.

## 1. Cada valor sale de un token

- Colores, espacios, radios, sombras, tamaños de letra y duraciones salen de los
  tokens de la app. Si hace falta un valor nuevo, primero entra como token y
  después se usa.
- En el CSS de una vista no se escriben colores hex, tamaños de letra en px ni
  duraciones a mano.
- Un token que se usa tiene que existir. Un `var(--x)` sin definir no avisa: la
  regla se lee bien en el archivo y en pantalla no hace nada.

## 2. Botones

- Se usan los botones del kit de la app. Si hace falta uno distinto, se agrega
  al kit y después se usa; no se arma un botón nuevo dentro de una vista.
- Jerarquía clara: una acción principal por zona y las demás como secundarias o
  discretas. Dos botones principales juntos obligan a adivinar cuál importa.
- Una acción que borra va con contorno rojo e icono. Solo el botón final que
  confirma el borrado va relleno en rojo.
- Planos: sin degradado, sin brillo interior y sin sombras que inventen relieve.
  Al pasar el puntero cambia el tono, el botón no se levanta.
- Un botón se ve como botón. Ninguna acción es texto subrayado ni texto suelto
  con forma de enlace: usa el botón secundario del kit (Gonzalo, 2026-12-22: "no
  usamos botones tipo enlace").
- Sin casillas: una opción de sí o no va con el interruptor de la app (`SwitchRow`
  o `Toggle`), con el nombre a la izquierda (Gonzalo, 2026-12-22).
- Separados: entre botones va el espacio de la escala, nunca pegados ni
  montados uno sobre otro.
- El texto dice qué pasa, con verbo y objeto: "Registrar entrada", "Agregar
  gasto". Un botón que lleva a otra parte nombra el destino: "Ver cronograma".
- Un botón de solo icono no lleva caja en reposo, tiene nombre accesible y un
  globo de ayuda.

## 3. Tarjetas y filas que se aprietan

- Si un bloque lleva a alguna parte, el bloque entero es el botón, no solo el
  texto de adentro. La gente aprieta el bloque.
- Un control no va dentro de otro: nada de botón dentro de botón ni enlace
  dentro de una fila que ya es botón. Si la tarjeta tiene un menú, el menú va
  al lado, por encima de la tarjeta.
- Lo que no se puede apretar no lo parece: sin cambio de sombra o borde al
  pasar el puntero y sin cursor de mano.
- Todo lo que se aprieta con el mouse también se alcanza con el teclado.

## 4. Color

- El color señala, no decora. Un estado se dice con tono de fondo, icono y
  palabra.
- Ningún bloque lleva una franja de color a un lado (regla del 12 de diciembre
  de 2026).
- Ninguna caja lleva un brillo claro arriba (regla del 12 de diciembre de 2026).
- El vidrio va solo donde vale la pena: en lo que flota sobre el contenido,
  como la barra de navegación, los menús, las hojas y los avisos. Hoy solo
  FlowTracker lo usa. Un botón nunca es de vidrio.
- Los colores de éxito, alerta y peligro no se cambian por el color de la marca
  o de la sección.
- El texto cumple contraste AA en modo claro y oscuro.

## 5. Letra

- Los tamaños se escriben por rol, con la escala de la app, no en px sueltos.
  Nada por debajo de 10 px.
- Fuente del sistema, salvo donde la identidad diga otra. Cifras tabulares en
  montos, fechas y conteos. La monoespaciada es solo para código.
- En la interfaz se cita con comillas dobles rectas: "así".

## 6. Espacio y orden

- Retícula de 4 y la escala de espacios de la app.
- Los elementos del mismo tipo tienen el mismo tamaño; lo que es par se ve par.
- Las tarjetas de una misma fila empiezan y terminan a la misma altura. Si una
  tiene más contenido, se desplaza por dentro o abre el detalle; no estira ni
  deja huecos.
- Nada se corta, se sale ni se monta, en escritorio y en teléfono. Que el texto
  quepa no basta: tampoco puede pisar al vecino.
- Radios por nivel. Las cajas del mismo nivel llevan el mismo radio, sacado de
  la escala de la app. Una caja dentro de otra lleva un radio menor: el de
  afuera menos el espacio que las separa, para que las dos curvas corran
  paralelas. Las píldoras van redondas del todo; ningún radio queda a medio
  camino entre una caja y una píldora.
- Al final de una vista no queda espacio muerto. En el teléfono, el contenido
  pasa por debajo de la barra de abajo y lo último deja solo el aire justo para
  que la barra no lo tape.
- Cada vista resuelve su vacío dentro de su marco: dice qué falta y qué hacer.
- Una pantalla nueva copia la forma de la mejor pantalla de su app antes de
  mostrarse. El mínimo que funciona casi nunca basta.
- FlowTracker, márgenes "Ordenado" (Gonzalo, 2026-12-23): 16 px dentro de cada tarjeta en el
  teléfono y 20 desde 761 (`--margen-tarjeta`), 16 entre tarjetas, 8 dentro de un dato, 12 entre
  datos y 24 entre temas. Una tarjeta con más de 60 px vacíos al pie pide otra distribución, no
  relleno. Lo revisa `npm run qa:margenes`; las reglas están en `src/styles/37-margenes.css`.

## 7. Movimiento y foco

- Se anima solo `transform` y `opacity`. Animar ancho, alto o posición se siente
  pesado y mueve el resto de la página.
- Lo que entra animado sale animado.
- Se respeta el movimiento reducido del sistema.
- Un solo anillo de foco, el del kit. Nada de un halo encima de otro.

## 8. Texto en pantalla

- Las cosas se nombran como son, en sustantivo: "Entregables", "Próximos
  pagos". Nada de frases de folleto.
- La interfaz no explica lo que ya muestra. Una línea de ayuda va solo cuando
  un control tiene una consecuencia que no se ve.
- Un rótulo de campo es el nombre del dato, como en el estado del banco:
  "Primera cuota", no "La primera se paga"; "Monto devuelto", no "Cuánto te
  devolvieron". Nada de frases que suenen a texto de IA.
- Sin punto medio ni raya como separador en títulos y rótulos.

## 9. Cómo se revisa

Esto es lo que hace que Prosecnur mantenga su nivel, y es lo más importante de
copiar:

1. **Lo que se repite se vuelve prueba.** La tercera vez que se corrige lo mismo
   a mano, la corrección viene con una revisión automática que lo impide.
2. **Las revisiones corren solas en cada PR.** Una revisión que solo se corre a
   mano se olvida y deja de pasar sin que nadie lo note.
3. **Línea base que solo baja.** Una revisión nueva cuenta lo que ya existe por
   archivo y lo deja pasar, pero la cuenta solo puede bajar. Un archivo nuevo
   empieza en cero.
4. **Verde por cumplir, no por no encontrar.** Una revisión nueva viene con el
   caso que la pone en rojo, para saber que de verdad mira algo.
5. **Verificar es mirar.** Un cambio visual se da por bueno después de ver la
   captura en escritorio y en teléfono, en claro y en oscuro, no solo con las
   pruebas en verde.

## En FlowTracker

**Dónde vive la identidad.** `identity.json` (identidad 4.2), compilada a
`src/generated/tokens.css`. El vidrio, que es el material por defecto, vive en
`src/styles/11-vidrio.css` y solo existe en esta app. Las reglas de geometría
están en `docs/harmony-contract-v3.md`.

**Botones del kit.** `.button-primary`, `.button-secondary`, `.button-danger`,
`.icon-button` y `.pill-button`. En vidrio son planos como en cualquier otro
material: el principal es una cápsula grafito, sin degradado, brillo ni sombra,
y al pasar el puntero solo aclara su tono. Los secundarios van en tono piedra
(`--glass-control`), sin borde: blancos sobre una tarjeta blanca se leían como
texto suelto, y `botones-secundarios.contract.test.ts` impide que vuelvan. Una
caja dentro de una tarjeta va plana, sin sombra propia. El título de la página
usa `--text-display` y el de cada panel `--text-section`. El vidrio queda para lo que flota:
el riel de escritorio, la barra del teléfono, el botón "+", los menús, las
hojas, los diálogos y los avisos (Gonzalo, 12 de diciembre de 2026: "El vidrio
solo donde valga la pena"). La parte de abajo del teléfono lleva vidrio
completo, con su brillo: la barra, el destino activo y el "+", que son los
únicos botones que lo conservan porque flotan sobre la lista. Los paneles también llevan vidrio aunque no floten: es una
excepción que Gonzalo decidió mantener el 12 de diciembre de 2026. El material
"motor" del laboratorio sigue usando su motor de vidrio en los botones; es
opcional y no se tocó.

**Tamaños, forma y respuesta** (opción que eligió Gonzalo el 23 de diciembre de
2026; `37-botones.css`). La letra de un botón es `--text-note`: 13 px en
escritorio y 15 en el teléfono, igual para el principal y los secundarios. En
escritorio hay dos alturas, 40 px y 32 px para los controles compactos; en el
teléfono todo mide 44, y 52 con letra de 17 sólo la acción que cierra una hoja o
una tarjeta. La cápsula es una acción; la ficha de esquinas de
`--radius-control`, un dato que se elige (las categorías). Una tarjeta lleva un
solo botón principal. Crear algo que se hace una vez al año va en un botón
redondo "+" junto al título, con su nombre en `aria-label`.

**Hojas** (`40-hojas.css`, EST-05). Toda hoja es un `DetailSheet` con el mismo
orden: título a la izquierda y "Cerrar" a la derecha, contenido, aviso y pie. Mide
su contenido hasta el 90 % de la pantalla; pasado eso se desplaza el contenido y el
pie se queda. La acción principal va en `<HojaPie>`, a la derecha y con la
secundaria a su izquierda; retirar o borrar algo va en el contenido. Una hoja que
solo informa no lleva pie. En el teléfono sube desde abajo y se cierra arrastrándola;
en iPad y PC es una ventana centrada. Con el teclado abierto se apoya en él. Un
aviso anterior a la hoja espera a que se cierre; el que nace de ella y los errores
van dentro, encima del pie. «Atrás» hace lo mismo
que la ✕: cierra la hoja de arriba, o pregunta si hay algo escrito, y la pantalla no
cambia. `DetailSheet` ya lo trae; una capa propia llama a `useAtras`.

Todo lo que se toca contesta al presionarlo, porque la app quita el destello de
Safari: la cápsula se hunde a 0.97 y cambia de tono, la fila sólo cambia de tono.
Un control nuevo ya cambia de tono por la regla general de `37-botones.css`; si es
una cápsula, se suma además a la lista de la sección 2. Una lista de
acciones repetidas abre una fila a la vez y resume las demás en una línea, como
"Pagos por confirmar" (`UpcomingDues`).

**Revisiones que corren sin abrir la app.**

| Comando | Qué revisa | En cada PR |
| --- | --- | --- |
| `npm test` | Todas las pruebas, incluida `src/__tests__/diseno.contract.test.ts` | Sí, desde esta guía (`.github/workflows/pruebas.yml`) |
| `npm run build` | Chequeo de tipos y build | Sí, desde esta guía |
| `npm run qa:pantallas` | Con la app abierta: `qa:filas`, `qa:margenes`, `qa:centrado`, `qa:contrast`, `qa:sin-franjas`, `qa:ciclo` y el motor de Safari | Sí, desde el 2026-12-23 |

`diseno.contract.test.ts` es la primera revisión de esta guía (sección 1):
cuenta por hoja de `src/styles/` los tamaños de letra en px y los colores hex
escritos fuera de una variable. Hoy son 114 y 60. La cuenta de cada hoja solo
puede bajar y una hoja nueva empieza en cero. Cuando un cambio la baja, la
línea base se actualiza en el mismo commit:

```
ACTUALIZAR_LINEA_BASE=1 npx vitest run diseno
```

`tokens-y-controles.contract.test.ts` cubre dos puntos más: que todo
`var(--x)` sin respaldo exista (sección 1; quedan cinco por arreglar, en su
propia lista) y que Inicio, Movimientos y Análisis no lleven casillas del
navegador ni botones con aspecto de enlace.

**Revisiones con la app abierta** (`npm run dev`): `qa:kit`, `qa:house`,
`qa:vidrio`, `qa:sin-franjas`, `qa:contrast`, `qa:a11y`, `qa:centrado`, `qa:filas` (las tarjetas de una
misma fila miden lo mismo, de 820 a 2560 px), `qa:margenes` (un solo margen y sin vacíos, de 390 a 1920 px),
`qa:phone` y `qa:censo`, que compara capturas de 23 rutas en escritorio,
teléfono y modo oscuro contra una base.

**Lo que falta, según la sección 9.**

- Bajar la cuenta de letra en px, sobre todo en `10-rediseno-2026-09-26.css`
  (40) y `13-plan-2027.css` (36).
- No hay una revisión para el punto 3 (controles dentro de otros y bloques que
  parecen botones sin serlo).

**Alturas** (Gonzalo escogió «Relieve suave» el 2026-12-23). La sombra dice a qué
distancia está algo del fondo, y sólo hay cinco distancias, definidas en
`src/styles/37-alturas.css` para claro y oscuro. Se escoge por lo que la pieza es:

| Token | Para qué |
| --- | --- |
| `--altura-hundido` | rieles de selectores y buscadores: donde algo se escribe o se desliza |
| `--altura-apoyado` | tarjetas y paneles sobre el fondo |
| `--altura-levantado` | la opción elegida dentro de un riel, la perilla de un interruptor |
| `--altura-flotante` | lo que queda quieto mientras el contenido pasa: riel, barra, mes |
| `--altura-encima` | menús, hojas, buscador y avisos (`--altura-hoja` si sube desde abajo) |

- Ninguna vista escribe su propia sombra: usa un token. Un filo interior, un anillo
  (`0 0 0 1px`) o una raya de 1 px no cuentan como sombra. Lo cuida
  `diseno.contract.test.ts`.
- En oscuro la sombra casi no se ve: la altura la da el tono. El fondo es lo más
  oscuro, la tarjeta sube un paso, la hoja otro y lo que va dentro de la hoja uno más.
- Los botones y las cajas dentro de una tarjeta siguen planos.
- El fondo de la página es de un solo tono, y las hojas y los menús son opacos.
- Con «más contraste» activado en el aparato, cada altura se vuelve una línea.

## Preguntas abiertas

Ninguna. La de los botones con vidrio se decidió el 12 de diciembre de 2026:
se aplanan, y el vidrio queda para lo que flota (ver "Botones del kit").
