import { readdirSync, readFileSync } from "node:fs";
import { describe, expect, it } from "vitest";
import { anotarHoja, avisoALaVista, hojaDeArriba, turnoDeHojas } from "../lib/hojaAbierta";

/* La acción principal de una hoja va en su pie (<HojaPie>), no al final de lo
   que se desplaza: ahí quedaba a otra altura en cada una o fuera de la vista. */
const FUERA_DE_UNA_HOJA = new Set([
  "account/AccountGate.tsx", "account/AccountSettings.tsx", // páginas de la cuenta
  "components/HouseholdSyncSettings.tsx", "components/PersonalSyncSettings.tsx", "components/SettingsPrimitives.tsx", // Ajustes
  "components/PersonalPlan.tsx", // la lista de límites de Plan, en iPad y PC
  "components/HouseComments.tsx", // escribir un comentario no cierra la hoja
  "components/MobileCapture.tsx", // la captura del laboratorio
  "components/PrimerosPasos.tsx", // la guía de quien empieza, a pantalla completa
  "components/TransactionDialog.tsx" // el registro tiene su propio pie
]);
const raiz = new URL("../", import.meta.url);

describe("las hojas", () => {
  it("llevan su botón principal en el pie", () => {
    const sueltos: string[] = [];
    for (const carpeta of ["components", "account", "routes"]) {
      for (const archivo of readdirSync(new URL(`${carpeta}/`, raiz)).filter((nombre) => nombre.endsWith(".tsx"))) {
        const nombre = `${carpeta}/${archivo}`;
        const sinPies = readFileSync(new URL(nombre, raiz), "utf8").replace(/<HojaPie[^>]*>[\s\S]*?<\/HojaPie>/g, "");
        const envia = sinPies.split("\n").some((linea) => linea.includes("<button") && linea.includes('type="submit"') && linea.includes("button-primary"));
        if (envia && !FUERA_DE_UNA_HOJA.has(nombre)) sueltos.push(nombre);
      }
    }
    expect(sueltos, "Pon el botón dentro de <HojaPie>").toEqual([]);
  });
});

describe("los avisos con una hoja abierta", () => {
  it("el de antes espera, el que nace de ella se ve y al cerrarla vuelve el que esperaba", () => {
    const antes = turnoDeHojas();
    const cerrar = anotarHoja("gasto");
    expect(avisoALaVista(antes, hojaDeArriba(), false)).toBe(false);
    expect(avisoALaVista(turnoDeHojas(), hojaDeArriba(), false)).toBe(true);
    cerrar();
    expect(avisoALaVista(antes, hojaDeArriba(), false)).toBe(true);
  });
  it("con una hoja encima de otra, el de la primera espera a que se cierre la segunda", () => {
    const cerrarUna = anotarHoja("una");
    const deUna = turnoDeHojas();
    const cerrarDos = anotarHoja("dos");
    const deDos = turnoDeHojas();
    expect(avisoALaVista(deUna, hojaDeArriba(), false)).toBe(false);
    cerrarDos();
    expect(avisoALaVista(deUna, hojaDeArriba(), false)).toBe(true);
    expect(avisoALaVista(deDos, hojaDeArriba(), false)).toBe(true);
    cerrarUna();
  });
  it("un error no espera", () => {
    const antes = turnoDeHojas();
    const cerrar = anotarHoja("gasto");
    expect(avisoALaVista(antes, hojaDeArriba(), true)).toBe(true);
    cerrar();
  });
});
