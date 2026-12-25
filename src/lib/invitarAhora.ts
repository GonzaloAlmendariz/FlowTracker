/* «Invitar a alguien» fuera de Perfiles: la hoja vive en Ajustes › Perfiles, así
 * que quien la pide deja dicho de qué casa y Perfiles la abre al montarse. Se
 * lee una vez: volver después a Perfiles no la abre de nuevo. */
let pendiente: string | null = null;

export const pedirInvitacion = (casaId: string) => { pendiente = casaId; };

/** La casa pedida, sin gastarla: un componente puede leerla al dibujarse. */
export const invitacionPedida = () => pendiente;

export const olvidarInvitacion = () => { pendiente = null; };
