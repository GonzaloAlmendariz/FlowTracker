# ADR-0014 · La casa en dos aparatos a la vez

Aceptado por construir · 2026-12-21. Amplía ADR-0009 y ADR-0010.

Con dos teléfonos de prueba contra el relay real
(`src/sync/__tests__/dos-aparatos/`) se reprodujeron más de diez formas de
perder, duplicar o descuadrar datos de la casa con uso normal. Lo que cambia:

- **Se funde campo por campo.** Un registro lleva `fieldUpdatedAt` (`"*"` más
  una marca por grupo de campos editado; `src/sync/camposMarcados.ts`). Él
  corrige el monto y ella la categoría: valen las dos. Un registro sin marcas,
  o cuyas marcas no llegan a su `updatedAt`, lo escribió una versión anterior y
  vale entero, como siempre. No sube `SCHEMA_VERSION`: los esquemas son
  `looseObject` y la versión anterior ignora el campo.
- **Lo que junto no cuadra se repara al fundir** (`src/sync/reparar.ts`): una
  sola caja, un acuerdo por persona, una partida por fijo y ciclo, actos con sus
  dos piernas, ningún fijo sin su categoría y ninguna devolución mayor que el
  gasto. Es determinista: los dos aparatos llegan solos al mismo libro.
- **El libro personal sigue a la casa** (`src/sync/household/alinear.ts`): lo
  que la otra persona borra o corrige de lo que tú pusiste cambia también en tu
  libro, y se avisa. El servidor no toca libros personales: lo hace tu aparato.
- **Se sube por contenido, no por hora.** Comparar sólo la hora del último
  cambio dejaba sin subir lo anotado sin señal si la otra persona escribió
  después. Un documento que no se puede aplicar ya no frena a los demás.
- **Reintentos propios** (10 s a 10 min) tras un corte, y `GET
  /accounts/revisions` cada 45 s con la app a la vista: responde unas decenas de
  bytes y sólo se baja si algo cambió.
- **Salir y volver.** El servidor manda sobre quién está en la casa. Una casa de
  la que ya no formas parte queda con `detachedAt`: se mira, no se escribe y no
  se sube. Se puede quitar del aparato, seguir con ella por cuenta propia (nace
  otra casa con otro id, el mismo en todos tus aparatos) o volver con una invitación. Si la cuenta ya guardaba
  una copia suelta de esa misma casa, aceptar la retira en vez de rechazarse
  para siempre; un libro personal con ese id, o la casa original de quien la
  creó, no se entregan nunca.

Despliegue: sin migración de base. El Worker y la app se publican juntos; una
app vieja con el Worker nuevo sigue funcionando.
