/* La lectura de constancias de Yape y Plin con muchas formas distintas.
 *
 * Todos los textos son INVENTADOS: imitan cómo «Extraer texto de la imagen»
 * de iOS devuelve las constancias habituales (líneas partidas, símbolos
 * sueltos, letras leídas como números), pero ningún nombre, celular ni
 * número de operación es real. Cuando aparezca una constancia que se lea
 * mal, se agrega aquí su forma, con datos cambiados, antes de tocar el
 * lector: así lo que ya funcionaba no se rompe al arreglar lo nuevo.
 */

import { describe, expect, it } from "vitest";
import { leerConstancia, leerMonto, nombreParaAviso, normalizarCaptura } from "../capture.js";

const HOY = Date.UTC(2026, 11, 20, 15);
const leer = (texto) => leerConstancia(texto, HOY);

describe("constancias de Yape", () => {
  it("el monto y el nombre en la misma línea que «Yapeaste»", () => {
    expect(leer("Yapeaste S/ 12.50\na Rosa Quispe M.\n20 dic. 2026 - 10:15 a. m.\nNro. de operación: 00123456")).toEqual({
      medio: "Yape", monto: "12.50", moneda: "PEN", comercio: "Rosa Quispe M.", fecha: "2026-12-20", operacion: "00123456"
    });
  });

  it("a un comercio, con la palabra «Yapeaste a»", () => {
    expect(leer("¡Yapeaste!\nS/ 8\nYapeaste a: Bodega Don Lucho\nsáb. 19 dic. 2026 07:02 p. m.\nN° de operación 77711122")).toMatchObject({
      monto: "8", comercio: "Bodega Don Lucho", fecha: "2026-12-19", operacion: "77711122"
    });
  });

  it("Yape a alguien que tiene Plin: el medio sigue siendo Yape", () => {
    expect(leer("¡Yapeaste!\nS/ 30\nCarla Ruiz\n18 dic. 2026\nDestino\nPlin\nNro. de operación\n00999888").medio).toBe("Yape");
  });

  it("con el nombre enmascarado", () => {
    expect(leer("¡Yapeaste!\nS/ 15\nJorge Ram***\n20 dic. 2026").comercio).toBe("Jorge Ram");
  });

  it("con la fecha escrita entera y sin año en la hora", () => {
    expect(leer("Yapeaste\nS/ 9.90\nPanadería Santa Rosa\n20 de diciembre de 2026, 08:30").fecha).toBe("2026-12-20");
  });

  it("sin año: el de hoy, o el anterior si así queda en el futuro", () => {
    expect(leer("¡Yapeaste!\nS/ 5\nLuis Soto\n20 dic. 08:30").fecha).toBe("2026-12-20");
    expect(leerConstancia("¡Yapeaste!\nS/ 5\nLuis Soto\n30 dic. 08:30", Date.UTC(2027, 0, 2)).fecha).toBe("2026-12-30");
  });
});

describe("la fecha no se confunde con el monto ni con el nombre", () => {
  const conNombre = (monto, nombre) => leer(`¡Yapeaste!\nS/ ${monto}\n${nombre}\n19 dic. 2026 - 10:15 a. m.\nNro. de operación\n01234567`);

  it.each([["25", "Maria Lopez"], ["25.00", "Maria Lopez"], ["12", "Julio Ramos"], ["8", "Marcos Quispe"], ["5", "Mayo Torres"], ["3", "Agostina Vera"], ["10", "Abril Soto"], ["7", "Octavio Ruiz"]])("S/ %s a %s", (monto, nombre) => {
    expect(conNombre(monto, nombre)).toMatchObject({ monto, comercio: nombre, fecha: "2026-12-19" });
  });

  it("sin fecha en la constancia no se inventa una", () => {
    expect(leer("Yapeaste\nS/ 12\nJulio Ramos").fecha).toBeUndefined();
    expect(leer("Yapeaste S/ 12 Julio Ramos").fecha).toBeUndefined();
    expect(leer("12 Julio Ramos\nS/ 40").fecha).toBeUndefined();
  });

  it("un local con nombre de fecha no gana sobre la fecha de verdad", () => {
    expect(leer("Yapeaste\nS/ 6\nBodega 2 de Mayo\n19 dic. 2026").fecha).toBe("2026-12-19");
    expect(leer("Yapeaste\nS/ 6\nBodega 2 de Mayo\n19/12/2026").fecha).toBe("2026-12-19");
  });

  it("si la primera no es posible, vale la siguiente", () => {
    expect(leer("Yapeaste\nS/ 6\nVence 31/02/2026\n19 dic. 2026 10:15").fecha).toBe("2026-12-19");
    expect(leer("Yapeaste\nS/ 6\nDesde 1 de enero de 2019\n19 de setiembre de 2026").fecha).toBe("2026-09-19");
  });

  it("sin año, con la hora detrás", () => {
    expect(leer("Yapeaste\nS/ 6\n19 dic. a las 10:15").fecha).toBe("2026-12-19");
    expect(leer("Yapeaste\nS/ 6\n19dic - 10:15").fecha).toBe("2026-12-19");
  });
});

describe("constancias de Plin desde la app del banco", () => {
  it("con «Monto enviado» y el saldo arriba", () => {
    const texto = "Saldo disponible S/ 1,234.56\nOperación exitosa\nMonto enviado\nS/ 45.00\nPlineaste a\nAna Torres\n19/12/2026 13:05\nNúmero de operación\n556677";
    expect(leer(texto)).toEqual({ medio: "Plin", monto: "45.00", moneda: "PEN", comercio: "Ana Torres", fecha: "2026-12-19", operacion: "556677" });
  });

  it("con la comisión y el total en líneas aparte", () => {
    const texto = "Constancia de operación\nPlin\nComisión: S/ 0.00\nTotal: S/ 120.00\nDestinatario: Pedro Castillo Díaz\nFecha: 17/12/26\nCódigo de transacción: TX-449911";
    expect(leer(texto)).toMatchObject({ medio: "Plin", monto: "120.00", comercio: "Pedro Castillo Díaz", fecha: "2026-12-17", operacion: "TX-449911" });
  });

  it("Plin a alguien que tiene Yape: el medio sigue siendo Plin", () => {
    expect(leer("Plin\nEnviaste S/ 22\nPara: Mario Vega\nDestino: Yape\n20/12/2026").medio).toBe("Plin");
  });

  it("con miles y el símbolo pegado", () => {
    expect(leer("Plin\nImporte S/1,250.00\nBeneficiario\nInversiones Andinas SAC\n2026-12-15")).toMatchObject({ monto: "1,250.00", comercio: "Inversiones Andinas SAC", fecha: "2026-12-15" });
  });

  it("en dólares", () => {
    expect(leer("Plin\nMonto: US$ 40.00\nPara: Luis Ortega\n20/12/2026")).toMatchObject({ monto: "40.00", moneda: "USD" });
  });
});

describe("errores típicos del reconocimiento de texto", () => {
  it("la «S» leída como «5»", () => {
    expect(leer("¡Yapeaste!\n5/ 25.00\nCarlos Mena\n20/12/2026")).toMatchObject({ monto: "25.00", moneda: "PEN", comercio: "Carlos Mena", fecha: "2026-12-20" });
  });

  it("una fecha con barras no se toma por un monto", () => {
    expect(leer("¡Yapeaste!\nS/ 14\nCarlos Mena\n5/12/2026").monto).toBe("14");
  });

  it("ceros leídos como la letra O", () => {
    expect(leer("Yapeaste\nS/ 25.OO\nCarlos Mena").monto).toBe("25.00");
  });

  it("el número partido por un espacio", () => {
    expect(leer("Plin\nMonto\nS/ 1 250.00\nPara Ana").monto).toBe("1250.00");
  });

  it("«S/.» a la antigua", () => {
    expect(leer("Yapeaste\nS/.35.50\nRosa").monto).toBe("35.50");
  });

  it("un celular o un código no se toman por nombre", () => {
    const c = leer("S/ 40.00\n987 654 321\nCódigo de seguridad\n417");
    expect(c.monto).toBe("40.00");
    expect(c.comercio).toBeUndefined();
  });
});

describe("lo que no se debe inventar", () => {
  it("una fecha imposible o lejana se deja vacía", () => {
    expect(leer("Yapeaste\nS/ 10\nAna\n31/02/2026").fecha).toBeUndefined();
    expect(leer("Yapeaste\nS/ 10\nAna\n20/12/2024").fecha).toBeUndefined();
    expect(leer("Yapeaste\nS/ 10\nAna\n25/12/2026").fecha).toBeUndefined();
  });

  it("sólo saldo y comisión: no hay monto", () => {
    expect(leer("Saldo disponible S/ 500.00\nComisión S/ 0.00").monto).toBeUndefined();
    expect(() => normalizarCaptura({ texto: "Saldo disponible S/ 500.00\nComisión S/ 0.00" }, HOY)).toThrow(/monto/);
  });

  it("un texto sin nada de pago no trae nada", () => {
    expect(leer("Hola, ¿cómo estás?\nNos vemos mañana")).toEqual({});
  });
});

describe("el monto que manda el atajo", () => {
  it.each([
    ["S/ 12.50", "12.50", "PEN"],
    ["PEN 12.50", "12.50", "PEN"],
    ["12,50 S/", "12,50", "PEN"],
    ["US$ 3.99", "3.99", "USD"],
    ["1.250,90", "1.250,90", null],
    ["  7 ", "7", null]
  ])("«%s»", (entrada, monto, moneda) => {
    expect(leerMonto(entrada)).toEqual({ monto, moneda });
  });

  it("una devolución no es un gasto", () => {
    expect(() => leerMonto("-S/ 12.50")).toThrow(/devoluci/);
    expect(() => leerMonto("−12.50")).toThrow(/devoluci/);
    expect(() => leerMonto(-5)).toThrow(/devoluci/);
  });
});

describe("el nombre en el aviso del iPhone", () => {
  it.each([
    ["TAMBO+ 0345 LARCO LIMA PE", "Tambo+ Larco"],
    ["LUZ DEL SUR", "Luz del Sur"],
    ["UBER *TRIP", "Uber Trip"],
    ["Rosa Quispe", "Rosa Quispe"],
    ["Tambo Larco", "Tambo Larco"],
    ["1234", "1234"]
  ])("«%s» se dice «%s»", (crudo, limpio) => {
    expect(nombreParaAviso(crudo)).toBe(limpio);
  });
});
