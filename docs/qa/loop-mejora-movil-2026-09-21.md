# Loop de mejora móvil — estado al 2026-09-21

**EN PAUSA.** Gonzalo: «Voy a reiniciar, pausemos». No se relanza el reloj hasta
que él lo pida; cuando lo pida, la cadencia que eligió es **60 s**.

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
| **E7b Invitación, navegador** | **◐ `865f7c3` — SIGUIENTE** |
| E8 Panorama desalineado | ☐ no reproducido |
| E9 «Pago del próximo» sin fecha | ☐ no empezada |
| E10 Barrido móvil del resto | ☐ no empezada |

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

## Cifras que no conviene volver a medir

- Cadena de paddings a 390 en Crédito: 16 + 24 + 16 + 16 = **72 por lado**.
- Tira de subpestañas en Análisis a 390: **449 → 390**; su contenido mide 939.
- Suites: **813 unitarias** en 64 archivos, **39 del relay**.

## Pendiente que sólo puede hacer él

```bash
cd /Users/gonzaloalmendariz/Documents/FlowTracker && npm run cloudflare:migrate:remote
```

La migración `0003_shared_profiles.sql` está aplicada en local y **falta en
remoto**. Sin ella la invitación no sirve en producción.

```bash
cd /Users/gonzaloalmendariz/Documents/FlowTracker && npm run cloudflare:deploy
```

Hay **10 commits sin publicar**.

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
