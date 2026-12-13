import { describe, expect, it } from "vitest";
import { pathDateLabel } from "../PersonalCycle";

/* Dos meses atrasados del mismo fijo se veían como una fila repetida: el
   atrasado no decía de cuándo era. */
describe("la fecha de una fila del recorrido", () => {
  it("un atrasado dice también su fecha", () => {
    /* Un atrasado entra hoy; su vencimiento va en dueOn. */
    const nov = pathDateLabel({ date: "2026-12-12", dueOn: "2026-11-15", overdue: true }, "2026-12-12");
    const dic = pathDateLabel({ date: "2026-12-12", dueOn: "2026-12-10", overdue: true }, "2026-12-12");
    expect(nov[0]).toBe("Atrasado");
    expect(nov).toHaveLength(2);
    expect(nov.join(" ")).not.toBe(dic.join(" "));
  });
  it("hoy dice Hoy y otro día su fecha", () => {
    expect(pathDateLabel({ date: "2026-12-12" }, "2026-12-12")).toEqual(["Hoy"]);
    expect(pathDateLabel({ date: "2026-12-20" }, "2026-12-12")).toHaveLength(1);
  });
});
