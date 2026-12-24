import { renderToStaticMarkup } from "react-dom/server";
import { describe, expect, it } from "vitest";
import { CategoryConcentrationChart } from "../ChartKit";

describe("Concentración del gasto", () => {
  const html = (restAt?: number) => renderToStaticMarkup(
    <CategoryConcentrationChart shares={[60, 30, 10]} cumulative={[60, 90, 100]} labels={["Mercado", "Otros", "Taxi"]} colors={["#111111", "#222222", "#333333"]} restAt={restAt} />);

  it("la subcategoría «Otros» de una persona conserva su número y su color", () => {
    expect(html(-1)).not.toContain("is-other");
    expect(html(-1)).toContain("#222222");
  });
  it("la fila que agrupa el resto va sin número", () => {
    expect(html(2).match(/is-other/g)).toHaveLength(1);
    expect(html(2)).toContain("#222222");
    expect(html(2)).not.toContain("#333333");
  });
});
