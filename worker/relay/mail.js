/* Enviar el correo de reposición.
 *
 * El Worker de Cloudflare sabe RECIBIR correo, no enviarlo a cualquier
 * destinatario, así que hace falta un servicio externo. Se habla por HTTP con
 * el formato de Resend, que es el que menos configuración pide, y la
 * dirección de la API es una variable para poder cambiar de proveedor sin
 * tocar código.
 *
 * Si no hay credenciales, NO se finge que se envió: la reposición falla con
 * un motivo decible. Un «te mandamos un correo» que no sale es la peor forma
 * de fallar, porque el usuario espera a algo que no va a llegar.
 */

export const mailIsConfigured = (env) => Boolean(env.MAIL_API_KEY && env.MAIL_FROM);

export async function sendResetEmail(env, { to, link }) {
  if (!mailIsConfigured(env)) {
    throw Object.assign(new Error("El envío de correo no está configurado en el servidor."), { status: 503, code: "mail-not-configured" });
  }
  const endpoint = env.MAIL_API_URL || "https://api.resend.com/emails";
  const response = await fetch(endpoint, {
    method: "POST",
    headers: { Authorization: `Bearer ${env.MAIL_API_KEY}`, "Content-Type": "application/json" },
    body: JSON.stringify({
      from: env.MAIL_FROM,
      to: [to],
      subject: "Restablecer tu contraseña de FlowTracker",
      text: [
        "Pediste restablecer tu contraseña de FlowTracker.",
        "",
        `Abre este enlace para elegir una nueva: ${link}`,
        "",
        "El enlace vence en 30 minutos y sirve una sola vez.",
        "Si no lo pediste, no hace falta que hagas nada: tu contraseña sigue igual."
      ].join("\n")
    })
  });
  if (!response.ok) {
    const detalle = await response.text().catch(() => "");
    throw Object.assign(new Error(`El servicio de correo rechazó el envío (${response.status}). ${detalle}`.trim()), { status: 502, code: "mail-failed" });
  }
}
