/* El día en que esta persona se une a una casa ya en marcha.
 *
 * Se anota al aceptar la invitación y se escribe en el libro de la casa cuando
 * éste termina de bajar. Entre medio puede cortarse la señal o cerrarse la app:
 * por eso espera en el aparato y no en memoria. */
const CLAVE = "flowtracker.v3.house-joins";

export interface IngresoPendiente { houseId: string; memberId: string; on: string; at: number }

export function ingresosPendientes(): IngresoPendiente[] {
  try {
    const lista: unknown = JSON.parse(localStorage.getItem(CLAVE) ?? "[]");
    return Array.isArray(lista) ? lista as IngresoPendiente[] : [];
  } catch { return []; }
}

const guardar = (lista: IngresoPendiente[]) => {
  try {
    if (lista.length) localStorage.setItem(CLAVE, JSON.stringify(lista));
    else localStorage.removeItem(CLAVE);
  } catch { /* sin espacio: participa desde el inicio, como antes */ }
};

export const anotarIngreso = (ingreso: IngresoPendiente): void =>
  guardar([...ingresosPendientes().filter((otro) => otro.houseId !== ingreso.houseId), ingreso]);

export const olvidarIngreso = (houseId: string): void =>
  guardar(ingresosPendientes().filter((otro) => otro.houseId !== houseId));
