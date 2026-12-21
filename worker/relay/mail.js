/* Los correos de la cuenta: reposición, código de verificación e invitación.
 *
 * El Worker de Cloudflare sabe RECIBIR correo, no enviarlo a cualquier
 * destinatario, así que hace falta un servicio externo. Se habla por HTTP con
 * el formato de Resend, que es el que menos configuración pide, y la
 * dirección de la API es una variable para poder cambiar de proveedor sin
 * tocar código.
 *
 * Si no hay credenciales, NO se finge que se envió: se falla con un motivo
 * decible. Un «te mandamos un correo» que no sale es la peor forma de fallar,
 * porque el usuario espera a algo que no va a llegar.
 */

export const mailIsConfigured = (env) => Boolean(env.MAIL_API_KEY && env.MAIL_FROM);

const escapar = (texto) => String(texto).replace(/[&<>"']/g, (c) => ({ "&": "&amp;", "<": "&lt;", ">": "&gt;", '"': "&quot;", "'": "&#39;" })[c]);

/** Un correo sobrio: la marca, un título, un párrafo, a lo sumo un botón o un
 *  código, y la nota final. Tablas y estilos en línea porque es lo único que
 *  los clientes de correo respetan. */
function plantilla({ titulo, parrafos, boton, codigo, nota }) {
  const p = (texto) => `<p style="margin:0 0 14px;font-size:15px;line-height:1.55;color:#33413b">${texto}</p>`;
  return `<!doctype html><html lang="es"><body style="margin:0;padding:0;background:#f3f5f4">
<table role="presentation" width="100%" cellpadding="0" cellspacing="0" style="background:#f3f5f4;padding:32px 16px"><tr><td align="center">
<table role="presentation" width="100%" cellpadding="0" cellspacing="0" style="max-width:480px;background:#ffffff;border-radius:16px;padding:32px 28px;font-family:-apple-system,BlinkMacSystemFont,'Segoe UI',Roboto,Helvetica,Arial,sans-serif">
<tr><td style="font-size:14px;font-weight:700;letter-spacing:.02em;color:#1f6b52;padding-bottom:20px">FlowTracker</td></tr>
<tr><td><h1 style="margin:0 0 16px;font-size:21px;line-height:1.3;color:#14201b">${escapar(titulo)}</h1>
${parrafos.map((x) => p(x)).join("")}
${codigo ? `<p style="margin:8px 0 18px;font-size:32px;font-weight:700;letter-spacing:.3em;color:#14201b;font-family:'SF Mono',Menlo,Consolas,monospace">${escapar(codigo)}</p>` : ""}
${boton ? `<p style="margin:8px 0 18px"><a href="${escapar(boton.href)}" style="display:inline-block;background:#1f6b52;color:#ffffff;text-decoration:none;font-weight:600;font-size:15px;padding:13px 22px;border-radius:10px">${escapar(boton.texto)}</a></p>
<p style="margin:0 0 14px;font-size:13px;line-height:1.5;color:#5b6863">Si el botón no abre, copia este enlace en el navegador:<br><span style="word-break:break-all;color:#1f6b52">${escapar(boton.href)}</span></p>` : ""}
${nota ? `<p style="margin:18px 0 0;font-size:13px;line-height:1.5;color:#5b6863">${nota}</p>` : ""}
</td></tr></table></td></tr></table></body></html>`;
}

export async function sendEmail(env, { to, subject, text, html }) {
  if (!mailIsConfigured(env)) {
    throw Object.assign(new Error("El envío de correo no está configurado en el servidor."), { status: 503, code: "mail-not-configured" });
  }
  const endpoint = env.MAIL_API_URL || "https://api.resend.com/emails";
  const response = await fetch(endpoint, {
    method: "POST",
    headers: { Authorization: `Bearer ${env.MAIL_API_KEY}`, "Content-Type": "application/json" },
    body: JSON.stringify({ from: env.MAIL_FROM, to: [to], subject, text, ...(html ? { html } : {}) })
  });
  if (!response.ok) {
    /* El detalle del proveedor va sólo al registro del servidor: puede
       nombrar claves, dominios o cuentas internas, y el mensaje de este error
       llega a la pantalla de quien invita. */
    const detalle = await response.text().catch(() => "");
    console.error("mail-failed", response.status, detalle.slice(0, 500));
    throw Object.assign(new Error(`El servicio de correo rechazó el envío (${response.status}).`), { status: 502, code: "mail-failed" });
  }
}

export function sendResetEmail(env, { to, link }) {
  return sendEmail(env, {
    to,
    subject: "Restablecer tu contraseña de FlowTracker",
    text: [
      "Pediste restablecer tu contraseña de FlowTracker.",
      "",
      `Abre este enlace para elegir una nueva: ${link}`,
      "",
      "El enlace vence en 30 minutos y sirve una sola vez.",
      "Si no lo pediste, no hace falta que hagas nada: tu contraseña sigue igual."
    ].join("\n"),
    html: plantilla({
      titulo: "Restablecer tu contraseña",
      parrafos: ["Pediste restablecer tu contraseña de FlowTracker. Usa el botón para elegir una nueva."],
      boton: { texto: "Elegir una contraseña nueva", href: link },
      nota: "El enlace vence en 30 minutos y sirve una sola vez. Si no lo pediste, no hace falta que hagas nada: tu contraseña sigue igual."
    })
  });
}

export function sendVerificationEmail(env, { to, code }) {
  return sendEmail(env, {
    to,
    subject: `${code} es tu código de FlowTracker`,
    text: [
      "Para terminar de crear tu cuenta de FlowTracker, escribe este código:",
      "",
      code,
      "",
      "Vence en 15 minutos. Si no creaste una cuenta, ignora este correo."
    ].join("\n"),
    html: plantilla({
      titulo: "Confirma tu correo",
      parrafos: ["Para terminar de crear tu cuenta de FlowTracker, escribe este código en la aplicación:"],
      codigo: code,
      nota: "Vence en 15 minutos. Si no creaste una cuenta, ignora este correo."
    })
  });
}

export function sendInvitationEmail(env, { to, inviter, inviterEmail, label, link, inviteeName }) {
  const quien = inviter || "Una persona";
  const saludo = inviteeName ? `Hola, ${inviteeName}.` : "Hola.";
  return sendEmail(env, {
    to,
    subject: `${quien} te invitó a «${label}» en FlowTracker`,
    text: [
      saludo,
      "",
      `${quien} te invitó a llevar juntos las cuentas de «${label}» en FlowTracker: los gastos de la casa, los aportes de cada uno y lo que queda en la cuenta común.`,
      "",
      `Abre este enlace para unirte: ${link}`,
      "",
      "Si todavía no tienes cuenta, la creas con este mismo correo en el mismo paso.",
      "Si ya tienes FlowTracker en tu pantalla de inicio, también puedes abrirlo y entrar con este correo: la invitación te espera ahí.",
      ...(inviterEmail ? [`La invitación la envió la cuenta ${inviterEmail}.`] : []),
      "La invitación vence en tres días y sirve una sola vez."
    ].join("\n"),
    html: plantilla({
      titulo: `${quien} te invitó a «${label}»`,
      parrafos: [
        escapar(saludo),
        `${escapar(quien)} te invitó a llevar juntos las cuentas de <strong>${escapar(label)}</strong> en FlowTracker: los gastos de la casa, los aportes de cada uno y lo que queda en la cuenta común.`,
        "Si todavía no tienes cuenta, la creas con este mismo correo en el mismo paso. Si ya tienes FlowTracker en tu pantalla de inicio, también puedes abrirlo y entrar con este correo: la invitación te espera ahí.",
        ...(inviterEmail ? [`La invitación la envió la cuenta ${escapar(inviterEmail)}.`] : [])
      ],
      boton: { texto: `Unirme a ${label}`, href: link },
      nota: "La invitación vence en tres días y sirve una sola vez. Si no conoces a quien te invita, ignora este correo."
    })
  });
}

/** A quien ya tiene cuenta y alguien intenta crearla otra vez con su correo:
 *  el alta contesta igual que a un correo nuevo (para no delatar quién está
 *  registrado), y la verdad útil le llega aquí, con el enlace para entrar. */
export function sendAccountExistsEmail(env, { to, link }) {
  return sendEmail(env, {
    to,
    subject: "Ya tienes una cuenta de FlowTracker",
    text: [
      "Alguien intentó crear una cuenta de FlowTracker con este correo, pero ya tienes una cuenta con él.",
      "",
      "Si fuiste tú, entra con tu contraseña. Si no la recuerdas, elige una nueva con este enlace:",
      link,
      "",
      "El enlace vence en 30 minutos y sirve una sola vez. Si no fuiste tú, no hace falta que hagas nada: tu cuenta sigue igual."
    ].join("\n"),
    html: plantilla({
      titulo: "Ya tienes una cuenta",
      parrafos: ["Alguien intentó crear una cuenta de FlowTracker con este correo, pero ya tienes una cuenta con él. Si fuiste tú, entra con tu contraseña, o elige una nueva si no la recuerdas."],
      boton: { texto: "Elegir una contraseña nueva", href: link },
      nota: "El enlace vence en 30 minutos y sirve una sola vez. Si no fuiste tú, no hace falta que hagas nada: tu cuenta sigue igual."
    })
  });
}
