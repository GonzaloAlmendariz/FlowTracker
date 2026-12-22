/* Desde «registrar en tres toques» (2026-12-12) un gasto nuevo abre el
 * formulario CORTO: monto, categoría, guardar. Las pruebas que escriben la
 * descripción, la fecha o «Pagado con» piden primero el formulario entero,
 * como lo haría la persona: tocando «Más detalles». */
export async function formularioEntero(page) {
  const dialog = page.getByRole("dialog").last();
  await dialog.waitFor();
  const abrir = dialog.getByRole("button", { name: /^Más detalles/ });
  if (await abrir.count()) await abrir.click();
  /* Y la lista completa de categorías, por grupo: desde 2026-12-22 el
   * formulario entero muestra las de siempre y «Otra» abre las demás. */
  const otra = dialog.locator(".quick-category-more");
  if (await otra.count()) await otra.click();
}
