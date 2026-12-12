/* Desde «registrar en tres toques» (2026-12-12) un gasto nuevo abre el
 * formulario CORTO: monto, categoría, guardar. Las pruebas que escriben la
 * descripción, la fecha o «Pagado con» piden primero el formulario entero,
 * como lo haría la persona: tocando el renglón de fecha y cuenta. */
export async function formularioEntero(page) {
  const dialog = page.getByRole("dialog").last();
  await dialog.waitFor();
  const abrir = dialog.getByRole("button", { name: /Cambiar fecha, cuenta o más detalles/ });
  if (await abrir.count()) await abrir.click();
}
