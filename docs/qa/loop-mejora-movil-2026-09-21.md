# Loop de mejora móvil — estado al 2026-09-21

**REANUDADO** el 2026-09-21 por pedido suyo. Cadencia **60 s**, elegida por él.
Sólo él lo detiene.

Este archivo vive en el repositorio y no en el scratchpad porque el scratchpad
**no sobrevive a un reinicio de la app** — se perdió uno entero hoy.

## Alcance que él eligió

Medir, arreglar, pinar con check + mutante y comitear. **No publicar**: el
deploy es suyo.

## La vara

Un hallazgo sólo existe si tiene una cifra medida contra su contenedor, y una
reparación sólo está cerrada si un mutante la mata. Nada entra como «se ve mal»;
nada sale como «arreglado» sin que quitarlo ponga algo en rojo.

## Sus instrucciones, textuales

- «Las 7 correciones debe servirte de gui para seguir con un loop indefinido de
  mejora» — son el TIPO de defecto a cazar, no una lista a repetir.
- «creo que deberías hacer un mejor trabajo validando ese tipo de cuestiones».
- «es un caso tipico de no es X sino y de ai slop detectado» — registro formal,
  y jamás esa construcción.

## Tablero

| | Estado |
|---|---|
| E1 Crédito, letras cruzadas | ☑ `e609c31` — el texto de una columna entraba −9 px en la siguiente; ahora +16 |
| E2 Carrusel vertical | ☑ `e609c31` — alto 403 → 284, gesto horizontal |
| E3 Anillo azul al deslizar | ☑ `3d77b40` — `:focus:not(:focus-visible)` |
| E4 Categorías al registrar | ☑ `65b0f1c` — alta en línea, queda seleccionada |
| E5 Perfil compartido, popover | ☑ `a47a32a` — en teléfono va en línea |
| E6 Cortado a la derecha | ☑ `643f589` — la tira medía 449 en 390 |
| E7a Invitación, servidor | ☑ `f4e60c2` — permiso sobre el documento del dueño, no una copia |
| **E7b Invitación, navegador** | **◐ `865f7c3` — SIGUIENTE**, su check ROJO a propósito |
| E11 Cortado por la derecha en iOS | ☑ CERRADA — era el emulador; su iPhone no lo muestra |
| E12 Botón principal sin relleno | ☑ `020057f` — fuera de `.app-shell` no pintaba nada |
| E13 Botón deshabilitado ilegible | ☑ `9a626d6` — contraste 1.0 en tema claro |
| E14 `viewport-fit=cover` | ☑ `9a626d6` — sin él las zonas seguras valían 0 |
| E8 Panorama desalineado | ☐ no reproducido |
| E9 «Pago del próximo» sin fecha | ☐ no empezada |
| E10 Barrido móvil del resto | ☐ no empezada |

## SIGUIENTE: E7b — por qué la pantalla del invitado queda en blanco

Es lo único FUNCIONAL abierto y bloquea a una persona entera. Su check
`accounts-e2e-el-invitado-ve-el-espacio-compartido` está rojo a propósito.

Primera medición a hacer, según lo ya sospechado: **`location.hash` justo
después de aceptar la invitación**. Al aparecer un perfil `shared` en el
registro, el efecto de `src/App.tsx` (~l. 328, el que compara
`isSharedDestination`) puede estar redirigiendo a una ruta que no se dibuja.

## E11 — CERRADA: era el emulador, no el producto

El corte por la derecha que se veía en el simulador **no existe en su
iPhone**. Él, 2026-09-21: «en este emulador, cuando se abre la aplicación, se
ve como todo mucho más grande. Pero de hecho en mi iPhone es como que se
ajusta, no se ve tan grande. Es más, no se ve cortado tampoco normalmente».

Concuerda con lo medido: Chromium a 402×874 da `scrollWidth` 402 y ningún
elemento fuera. Sólo el simulador lo muestra, y además muestra todo a mayor
escala. **NO LA REABRAS** sin una captura de su teléfono real.

## E7b — dónde quedó exactamente

Funciona y está medido: el enlace se crea, se captura, se canjea, y el espacio
**entra en el registro del invitado** (`["Personal:personal", "Hogar:shared"]`).

Falla sólo que su pantalla no se dibuja: `.main-content` vacío, sin instrumento
de perfiles, y **sin error de ejecución** (`accounts-e2e-sin-errores` pasa).

El check `accounts-e2e-el-invitado-ve-el-espacio-compartido` queda **ROJO a
propósito**. No lo quites: es el criterio de aceptación de la función, y
esconderlo para que el tablero se vea verde es justo la evidencia falsa contra
la que trabaja este recorrido.

Sospechas, ninguna descartada:

1. Al aparecer un perfil `shared` en el registro, el efecto de `src/App.tsx`
   (~l. 328, el que compara `isSharedDestination`) puede estar redirigiendo el
   hash. **Medir `location.hash` justo después de aceptar.**
2. `syncNow()` tras adoptar puede dejar `phase: "error"` con «no se pudo
   aplicar lo que bajó de tu cuenta». Leer el mensaje.
3. `snapshot.document` puede haber quedado apuntando a un perfil sin documento
   cargado.

Reproducir: `node scripts/accounts-e2e.mjs` (relay en proceso, no toca
producción).

## E8 — lo que ya se midió y salió limpio

Con su documento REAL en `#analisis/panorama` a 390 px: `desalineadas: []`,
`fuera: []`, `desplazaX: 0`. Si vuelve a salir limpio, el hallazgo es que su
captura no es esa ruta: recorrer `#inicio/tarjetas`, `#inicio/calendario` y
`#analisis/indicadores` antes de declarar nada.

## E9 — la cifra que lo define

Visa Clásica (cierra 21, paga 15): una deuda del 20-set se paga el 15-oct y una
del 22-set el 15-nov, y las dos salen en «pago del próximo».
`nextStatementAccruing` es un RESIDUO, no «lo que cobra el siguiente cierre».

## El simulador de iOS: cómo usarlo (destapa lo que Chromium no)

Está adjunto (iPhone 17, **402×874 puntos**, origen arriba a la izquierda) y la
app ya está **añadida a la pantalla de inicio**: su icono está en (340, 227) y
se abre en modo app, sin barras de Safari. `open_url` abre Safari, no la app.

- Servir la app CON su API: `npx wrangler@4.113.0 dev --config wrangler.jsonc
  --port 4200 --local` en segundo plano. El simulador entra por
  `http://localhost:4200`.
- **Los gates NO corren contra `wrangler dev`**: fallan por la API real, que no
  es lo que miden. Para los gates, `npx vite preview --port 4201 --strictPort`.
- No hay consola ni `inspect` disponible en el simulador: lo que se mide, se
  mide en Chromium o se pinta en la página. Y pintarlo **no siempre llega**:
  el service worker sirve el armazón cacheado y el diagnóstico inyectado en
  `dist/index.html` no apareció nunca.
- **El simulador NO renderiza a la escala de su teléfono.** Todo se ve más
  grande y se corta por la derecha; en su iPhone no pasa. Sirve como PISTA,
  nunca como veredicto: lo que salga de ahí se confirma midiendo. Las dos
  cosas que sí eran defectos —los botones invisibles— se confirmaron con
  cifras en Chromium (contraste 1.0, fondo transparente), no por su aspecto.
- El icono guardado conserva el HTML viejo hasta que el service worker se
  actualiza. Si un cambio no aparece, borrar el icono y volver a añadirlo.

## Cifras que no conviene volver a medir

- Cadena de paddings a 390 en Crédito: 16 + 24 + 16 + 16 = **72 por lado**.
- Tira de subpestañas en Análisis a 390: **449 → 390**; su contenido mide 939.
- Suites: **813 unitarias** en 64 archivos, **39 del relay**.
- Botón deshabilitado, contraste compuesto: **1.0 en claro** y 15.86 en oscuro
  antes; **5.48 y 7.36** después.
- Botón habilitado fuera de `.app-shell` antes del arreglo: `background-color:
  rgba(0,0,0,0)`, `background-image: none`, `--btn-hue: ""`.

## Pendiente que sólo puede hacer él

```bash
cd /Users/gonzaloalmendariz/Documents/FlowTracker && npm run cloudflare:migrate:remote
```

La migración `0003_shared_profiles.sql` está aplicada en local y **falta en
remoto**. Sin ella la invitación no sirve en producción.

```bash
cd /Users/gonzaloalmendariz/Documents/FlowTracker && npm run cloudflare:deploy
```

Hay **14 commits sin publicar**.

Y sigue pendiente su puerta humana para pasar ADR-0010 —con su Enmienda 1— de
«propuesto» a «aceptado».

## Trampas que ya costaron un tick

- Un `@media` no añade especificidad: si la regla base está más abajo en el
  archivo, gana ella. Cuatro veces en `src/styles.css`.
- Un mutante que no compila no es un mutante: el build falla y se sigue
  sirviendo el bundle viejo, «pasando».
- `vitest` no comprueba tipos.
- Medir la señal equivocada: para la tira cortada medí si la página se
  desplazaba —no lo hacía ni antes ni después— y casi descarto un arreglo real.
- Borrar `localStorage` no borra IndexedDB.
- `innerText` devuelve el texto ya transformado por CSS (mayúsculas).
- `innerWidth` se infla cuando algo desborda; usar `documentElement.clientWidth`.
- Los correos del e2e se reutilizan entre checks: una colisión deja un paso
  entero sin ejecutarse y el fallo aparece tres pasos después.
- La terminal de Gonzalo abre en `~`: todo comando lleva el `cd` completo.
- **Probar en un solo tema esconde defectos enteros**: el botón deshabilitado
  tenía contraste 1.0 en claro y 15.86 en oscuro, y las pruebas sembraban
  oscuro. El simulador arranca en claro y lo destapó en el primer vistazo.
- **Arreglar la primera regla que aparece en el grep no basta**: el botón tenía
  DOS reglas y ganaba la segunda. Enumerar las reglas que de verdad le aplican
  al elemento, no buscar por nombre en el archivo.
- Un atajo `background` con un `var()` vacío dentro se invalida ENTERO y deja
  el elemento sin relleno. Separar `background-color` de `background-image`.
