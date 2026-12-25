# ADR-0014 — Aviso de devolución entre contactos

- Estado: aceptado (2026-12-24)
- Extiende: ADR-0005 y ADR-0009 (la casa)

## Contexto

Cuando alguien registra que una persona con quien comparte la casa le devolvió dinero, esa persona
tenía que registrar su salida por su cuenta. Gonzalo pidió que le llegue un aviso, que lo acepte y
que indique de qué cuenta salió. Las personas con quienes se comparte se llaman «Contactos».

## Decisión

- El aviso viaja en el libro de la casa, el único que los dos leen (`refundNotices`). No hay canal,
  tabla ni permiso nuevo en el servidor.
- Lleva quién recibió, quién devolvió, el nombre del gasto, el monto, la moneda y la fecha. Nunca
  una cuenta ni una tarjeta. Quien envía puede apagar el aviso antes de guardar.
- Nada se registra solo: el gasto de quien devolvió se escribe en su libro personal cuando acepta y
  elige cuenta y subcategoría. Si ya lo tenía registrado, acepta sin crear otro.
- El reembolso y su aviso se escriben en un acto, igual que la respuesta y su gasto. Eliminar el
  reembolso retira el aviso pendiente y corregir su monto o fecha lo actualiza.
- Un rechazo no cambia el reembolso: se le muestra a quien lo envió, que decide.

## Consecuencias

- El nombre y el monto de ese gasto personal quedan a la vista de quienes comparten la casa y del
  servidor de cuentas, como el resto de ese libro.
- La lista es opcional en el esquema: los libros guardados no se reescriben y no cambia
  `SCHEMA_VERSION`. Los dos teléfonos necesitan esta versión para ver el aviso.
- Se ve dentro de la app y, desde ADR-0015, llega también como notificación a quien las activó.
- Si se corrige el monto sin señal mientras la otra persona acepta el anterior, el gasto de esa
  persona conserva el monto que aceptó.
- Corregir o eliminar un reembolso ya aceptado no toca el libro de la otra persona.
