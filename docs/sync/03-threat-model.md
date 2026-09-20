# Sincronización · Contra quién protege, y contra quién no

Tercer documento de los que ADR-0005 exige. Sirve para saber qué estás
aceptando, no para tranquilizar.

## Contra quién protege

**El relay y quien lo opere.** Cloudflare, o cualquiera con acceso a la base D1,
ve `ciphertext` y nada más. Las claves nunca salen del dispositivo: lo que viaja
va cifrado con AES-GCM bajo una clave de espacio que el relay no tiene. Ni el
operador, ni una orden judicial contra el operador, ni un volcado de la base
producen un solo monto.

**Quien intercepte el tráfico.** Mismo argumento, más TLS por encima.

**Quien robe la base de datos.** Los tokens están hasheados, así que ni siquiera
se puede escribir en el espacio con lo que hay ahí.

**Un dispositivo que se hace pasar por otro.** Cada evento va firmado con ECDSA
P-256 y se verifica al abrirlo (`verifyAndDecryptWorkspaceEvent`). Un evento sin
firma válida se rechaza. Las secuencias por dispositivo son únicas en la base
(`UNIQUE (workspace_id, device_id, device_sequence)`), así que reinyectar uno
viejo tampoco cuela.

## Contra quién NO protege

**Quien tenga tu equipo desbloqueado.** Es el caso que más importa y el menos
técnico. Los datos están en `localStorage` en claro y la clave de espacio está en
IndexedDB lista para usar. No hay contraseña de app, ni bloqueo, ni cifrado en
reposo. Cualquiera que abra tu sesión ve todo.

**Quien vea el enlace de emparejamiento.** El `PersonalPairingBundle` lleva la
clave de espacio **en claro**. Ese enlace es la llave entera: quien lo copie
mientras esté vivo entra al espacio. Se borra en cuanto el teléfono lo usa, lo
cual acota la ventana pero no la cierra.

**El análisis de metadatos.** El relay sabe cuántos eventos mandas, desde qué
dispositivo, en qué orden y a qué hora exacta. De ahí sale con qué frecuencia
usas la app, a qué horas, qué días no la tocaste y cuándo cambiaste de
dispositivo. No sale ni un monto ni una categoría, pero es información sobre ti.

**El borrado real.** Un evento mandado al relay se queda ahí. No hay borrado ni
caducidad en el esquema. «Eliminar» en la app es una lápida en el dominio, no un
`DELETE` en D1.

**Quien tenga el código de recuperación** —cuando exista—. Ese código abre el
espacio entero por diseño. Guardarlo mal es equivalente a perder el equipo, pero
al revés.

**Renzo, o cualquiera con quien compartas.** No aplica hoy porque el sync es
escritorio ↔ teléfono del mismo dueño. Cuando exista el libro compartido de
verdad, la pregunta de qué ve el otro miembro es la de ADR-0005 y su Enmienda 1,
no la de este documento.

## Lo que asumimos y podría no ser cierto

- **Que WebCrypto no filtra la clave no exportable.** Es la premisa del diseño.
  Si el motor del navegador tiene un fallo ahí, no hay plan B.
- **Que el equipo no está comprometido.** Un registrador de teclas o una
  extensión con acceso al origen se lleva todo, cifrado o no.
- **Que la copia de seguridad del sistema operativo no exporta IndexedDB en
  claro a otro sitio.** No se ha comprobado y no está bajo control de la app.

## La decisión que esto pide

Nada de lo anterior bloquea la sincronización salvo lo que ya dice el documento
02. Lo que sí pide es que la promesa se diga completa: **«nada sale del equipo
sin cifrar» es cierto; «nadie puede saber nada de ti» no lo es.** El relay
aprende tus horarios aunque no tus números.
