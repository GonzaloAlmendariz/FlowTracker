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

/* Los colores de la app, escritos a mano porque un correo no conoce sus
   variables: piedra, grafito, y el verde y el azul de cada persona en Casa. */
const COLOR = { lienzo: "#ECEBE7", papel: "#FAFAF8", tinta: "#1C1C1A", suave: "#56554F", tono: "#EDECEA", boton: "#383836", suya: "#4D5A46", linea: "#5E6E55", tuya: "#365E5E", lineaTuya: "#4C8787" };
const LETRA = "-apple-system,BlinkMacSystemFont,'Segoe UI',Roboto,Helvetica,Arial,sans-serif";

const inicial = (nombre) => (String(nombre ?? "").trim()[0] ?? "").toLocaleUpperCase("es-PE") || "?";
const origenDe = (enlace) => { try { return new URL(enlace).origin; } catch { return ""; } };

/** Quien invita, la casa y tú, en una tabla: es el dibujo de la entrada con lo
 *  que un correo sabe pintar. Con las imágenes apagadas queda la ficha oscura
 *  sola: un `alt` con texto dejaba el ícono de imagen rota encima. */
function dibujoUnion({ de, label, origen }) {
  const persona = (texto, color) => `<td width="56" height="56" align="center" valign="middle" style="width:56px;height:56px;border-radius:28px;background:${color};color:#ffffff;font-size:17px;font-weight:600;line-height:56px">${escapar(texto)}</td>`;
  const tramo = (color) => `<td width="36" style="width:36px"><div style="height:8px;line-height:8px;font-size:0;background:${color}">&nbsp;</div></td>`;
  const casa = origen
    ? `<img src="${escapar(origen)}/icons/correo-casa.png" width="56" height="56" alt="" style="display:block;width:56px;height:56px;border:0;border-radius:16px">`
    : escapar(inicial(label));
  return `<table role="presentation" align="center" cellpadding="0" cellspacing="0" style="margin:0 auto 24px"><tr>
${persona(inicial(de), COLOR.suya)}${tramo(COLOR.linea)}<td width="56" height="56" align="center" valign="middle" style="width:56px;height:56px;border-radius:16px;background:${COLOR.tinta};color:#ffffff;font-size:17px;font-weight:600">${casa}</td>${tramo(COLOR.lineaTuya)}${persona("Tú", COLOR.tuya)}
</tr></table>`;
}

/** Un correo sobrio: la marca, un título, un párrafo, a lo sumo un botón o un
 *  código, y la nota final. Tablas y estilos en línea porque es lo único que
 *  los clientes de correo respetan. `vista` es la línea que la bandeja enseña
 *  junto al asunto; sin ella enseñaba "FlowTracker" y el saludo. */
function plantilla({ titulo, parrafos, boton, codigo, nota, dibujo, vista }) {
  const p = (texto) => `<p style="margin:0 0 14px;text-align:center;font-size:15px;line-height:1.5;color:${COLOR.suave}">${texto}</p>`;
  return `<!doctype html><html lang="es"><head><meta charset="utf-8"><meta name="viewport" content="width=device-width,initial-scale=1"><meta name="color-scheme" content="light"><meta name="supported-color-schemes" content="light"></head><body style="margin:0;padding:0;background:${COLOR.lienzo}">
${vista ? `<div style="display:none;max-height:0;overflow:hidden;opacity:0">${escapar(vista)}</div>` : ""}
<table role="presentation" width="100%" cellpadding="0" cellspacing="0" style="background:${COLOR.lienzo};padding:32px 16px"><tr><td align="center">
<table role="presentation" width="100%" cellpadding="0" cellspacing="0" style="max-width:480px;font-family:${LETRA}">
<tr><td align="center" style="padding:0 0 20px;font-size:17px;font-weight:600;letter-spacing:-.02em;color:${COLOR.tinta}">FlowTracker</td></tr>
<tr><td style="background:${COLOR.papel};border-radius:24px;padding:36px 28px 32px">
${dibujo ?? ""}<h1 style="margin:0 0 12px;text-align:center;font-size:24px;font-weight:600;line-height:1.2;letter-spacing:-.02em;color:${COLOR.tinta}">${escapar(titulo)}</h1>
${parrafos.map((x) => p(x)).join("")}
${codigo ? `<p style="margin:22px 0 0;padding:18px 0 18px .3em;border-radius:16px;background:${COLOR.tono};text-align:center;font-size:32px;font-weight:600;letter-spacing:.3em;line-height:1.2;color:${COLOR.tinta}">${escapar(codigo)}</p>` : ""}
${boton ? `<table role="presentation" width="100%" cellpadding="0" cellspacing="0" style="margin:22px 0 0"><tr><td align="center" style="border-radius:26px;background:${COLOR.boton}"><a href="${escapar(boton.href)}" style="display:block;padding:16px 22px;border-radius:26px;color:#ffffff;text-decoration:none;font-weight:600;font-size:16px;line-height:20px">${escapar(boton.texto)}</a></td></tr></table>` : ""}
</td></tr>
<tr><td style="padding:20px 12px 0;text-align:center;font-size:12px;line-height:1.5;color:${COLOR.suave}">
${nota ? `<p style="margin:0 0 12px">${nota}</p>` : ""}
${boton ? `<p style="margin:0">Si el botón no abre, copia este enlace en el navegador:<br><a href="${escapar(boton.href)}" style="word-break:break-all;color:${COLOR.suave}">${escapar(boton.href)}</a></p>` : ""}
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
      `Enlace para elegir una contraseña nueva: ${link}`,
      "",
      "Vence en 30 minutos.",
      "Si no lo pediste, ignora este correo. Tu contraseña no cambia."
    ].join("\n"),
    html: plantilla({
      titulo: "Restablecer tu contraseña",
      parrafos: ["Vence en 30 minutos."],
      boton: { texto: "Elegir una contraseña nueva", href: link },
      nota: "Si no lo pediste, ignora este correo. Tu contraseña no cambia."
    })
  });
}

export function sendVerificationEmail(env, { to, code }) {
  return sendEmail(env, {
    to,
    subject: `${code} es tu código de FlowTracker`,
    text: [
      "Código para crear tu cuenta de FlowTracker:",
      "",
      code,
      "",
      "Vence en 15 minutos. Si no creaste una cuenta, ignora este correo."
    ].join("\n"),
    html: plantilla({
      titulo: "Confirma tu correo",
      parrafos: ["Código para crear tu cuenta. Vence en 15 minutos."],
      codigo: code,
      nota: "Si no creaste una cuenta, ignora este correo."
    })
  });
}

export function sendInvitationEmail(env, { to, inviter, inviterEmail, label, link, inviteeName }) {
  const quien = inviter || "Una persona";
  const saludo = inviteeName ? `Hola, ${inviteeName}.` : "Hola.";
  return sendEmail(env, {
    to,
    subject: `${quien} te invitó a ${label} en FlowTracker`,
    text: [
      saludo,
      "",
      `${quien} te invitó a ${label} en FlowTracker, para los gastos compartidos de la casa.`,
      "",
      `Abre este enlace para unirte: ${link}`,
      "",
      "Entra o crea tu cuenta con este correo.",
      "Si ya instalaste FlowTracker, abre la app y entra con este correo.",
      ...(inviterEmail ? [`Enviada por ${inviterEmail}.`] : []),
      "La invitación vence en tres días y sirve una sola vez."
    ].join("\n"),
    html: plantilla({
      vista: "Gastos compartidos de la casa. Vence en tres días.",
      dibujo: dibujoUnion({ de: quien, label, origen: origenDe(link) }),
      titulo: `${quien} te invitó a ${label}`,
      parrafos: [
        "Gastos compartidos de la casa. Entra o crea tu cuenta con este correo."
      ],
      boton: { texto: `Unirme a ${label}`, href: link },
      nota: [
        inviterEmail ? `Enviada por ${escapar(inviterEmail)}.` : "",
        "Vence en tres días.",
        "Si ya instalaste FlowTracker, abre la app y entra con este correo.",
        "Si no conoces a quien te invita, ignora este mensaje."
      ].filter(Boolean).join(" ")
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
      "Este correo ya tiene una cuenta de FlowTracker. Entra con tu contraseña.",
      "",
      `Si no la recuerdas, elige una nueva: ${link}`,
      "",
      "El enlace vence en 30 minutos.",
      "Si no intentaste crear una cuenta, ignora este correo. Tu cuenta no cambia."
    ].join("\n"),
    html: plantilla({
      titulo: "Ya tienes una cuenta",
      parrafos: ["Entra con tu contraseña o elige una nueva. El enlace vence en 30 minutos."],
      boton: { texto: "Elegir una contraseña nueva", href: link },
      nota: "Si no intentaste crear una cuenta, ignora este correo. Tu cuenta no cambia."
    })
  });
}
