import { describe, expect, it } from "vitest";
import { ATAJOS, PREGUNTA_ENLACE, comprobante, cuantoLlevo, movimientoDeYape, gastoRapido, pagoConApplePay, plist, textoConVariables, validarDireccion } from "../atajos/atajos.mjs";

const DIRECCION = `https://flowtracker.example/api/sync/v1/capture/fta_${"a".repeat(43)}`;
const ids = (atajo) => atajo.WFWorkflowActions.map((a) => a.WFWorkflowActionIdentifier.replace("is.workflow.actions.", ""));

describe("los atajos armados por código", () => {
  it("acepta sólo la dirección personal del buzón", () => {
    expect(validarDireccion(`${DIRECCION}?x=1`)).toBe(DIRECCION);
    expect(() => validarDireccion("https://flowtracker.example/api/sync/v1/capture")).toThrow(/enlace personal/);
    expect(validarDireccion(`http://localhost:5173/api/sync/v1/capture/fta_${"a".repeat(43)}`)).toContain("localhost");
    expect(() => validarDireccion(`http://flowtracker.example/api/sync/v1/capture/fta_${"a".repeat(43)}`)).toThrow(/https/);
  });

  it("Registrar movimiento de Yape: corre al salir de Yape y dice que se pagó con Yape", () => {
    const atajo = movimientoDeYape(DIRECCION);
    expect(atajo.WFWorkflowTriggers).toEqual([expect.objectContaining({
      WFTriggerIdentifier: "WFAppInFocusTrigger",
      WFTriggerSerializedParameters: { WFAppState: "closed", WFSelectedApps: { BundleIdentifier: "com.bcp.innovacxion.yapeapp" } }
    })]);
    const xml = plist(atajo);
    expect(xml).toContain("<string>Yape</string>");
    expect(xml).not.toContain("ExtensionInput");
  });

  it("Registrar movimiento de Yape: pregunta qué fue y nunca manda un ingreso como gasto", () => {
    const acciones = movimientoDeYape(DIRECCION).WFWorkflowActions;
    const partes = acciones.filter((a) => a.WFWorkflowActionIdentifier.endsWith("choosefrommenu")).map((a) => a.WFWorkflowActionParameters);
    expect(partes[0].WFMenuItems).toEqual(["Gasto", "Ingreso", "Entre mis cuentas", "Ninguno"]);
    expect(partes.map((p) => p.WFControlFlowMode)).toEqual([0, 1, 1, 1, 1, 2]);
    expect(new Set(partes.map((p) => p.GroupingIdentifier)).size).toBe(1);
    const envios = acciones.map((a) => a.WFWorkflowActionParameters).filter((p) => p.WFHTTPMethod === "POST").map((p) => p.WFURL.Value.string.slice(1));
    expect(envios).toEqual(["", "/ingreso", "/traslado"]);
  });

  it("Gasto rápido: lista, elegir, monto, enviar y avisar", () => {
    const atajo = gastoRapido(DIRECCION);
    expect(ids(atajo)).toEqual(["gettext", "downloadurl", "getvalueforkey", "choosefromlist", "ask", "downloadurl", "getvalueforkey", "notification"]);
    expect(atajo.WFWorkflowActions[0].WFWorkflowActionParameters.WFTextActionText).toBe(DIRECCION);
    const envio = atajo.WFWorkflowActions[5].WFWorkflowActionParameters;
    expect(envio).toMatchObject({ WFHTTPMethod: "POST", WFHTTPBodyType: "JSON" });
    const campos = envio.WFJSONValues.Value.WFDictionaryFieldValueItems.map((i) => i.WFKey.Value.string);
    expect(campos).toEqual(["monto", "categoria", "medio"]);
    expect(atajo.WFWorkflowTypes).toContain("NCWidget");
  });

  it("Pago con Apple Pay: corre al pagar y manda monto, comercio y tarjeta", () => {
    const atajo = pagoConApplePay(DIRECCION);
    expect(ids(atajo)).toEqual(["gettext", "downloadurl", "getvalueforkey", "notification"]);
    const campos = atajo.WFWorkflowActions[1].WFWorkflowActionParameters.WFJSONValues.Value.WFDictionaryFieldValueItems;
    // Dato por dato: la entrada entera sería sólo el nombre del pago.
    expect(Object.fromEntries(campos.map((c) => [c.WFKey.Value.string, c.WFValue.Value.attachmentsByRange["{0, 1}"].Aggrandizements[0].PropertyName])))
      .toEqual({ monto: "Amount", comercio: "Merchant", tarjeta: "Card or Pass" });
    // La automatización va dentro sólo en este.
    expect(atajo.WFWorkflowTriggers).toEqual([expect.objectContaining({ WFTriggerIdentifier: "WFWalletTransactionTrigger" })]);
    expect(gastoRapido(DIRECCION).WFWorkflowTriggers).toBeUndefined();
  });

  it("Comprobante: lee el texto de la imagen compartida y lo manda", () => {
    const atajo = comprobante(DIRECCION);
    expect(ids(atajo)).toEqual(["gettext", "extracttextfromimage", "downloadurl", "getvalueforkey", "notification"]);
    expect(atajo.WFWorkflowTypes).toEqual(["ActionExtension"]);
    expect(atajo.WFWorkflowInputContentItemClasses).toEqual(["WFImageContentItem"]);
  });

  it("¿Cuánto llevo?: sólo pregunta el total y lo muestra, sin mandar nada", () => {
    const atajo = cuantoLlevo(DIRECCION);
    expect(ids(atajo)).toEqual(["gettext", "downloadurl", "getvalueforkey", "notification"]);
    const consulta = atajo.WFWorkflowActions[1].WFWorkflowActionParameters;
    expect(consulta.WFHTTPMethod).toBe("GET");
    expect(consulta.WFURL.Value.string.endsWith("/total")).toBe(true);
    expect(consulta.WFJSONValues).toBeUndefined();
    expect(atajo.WFWorkflowTypes).toContain("NCWidget");
  });

  it("la versión para compartir no lleva ningún enlace y lo pregunta al agregarse", () => {
    for (const { armar } of ATAJOS) {
      const atajo = armar();
      expect(atajo.WFWorkflowActions[0].WFWorkflowActionParameters.WFTextActionText).toBe("");
      expect(atajo.WFWorkflowImportQuestions).toEqual([{ ActionIndex: 0, Category: "Parameter", DefaultValue: "", ParameterKey: "WFTextActionText", Text: PREGUNTA_ENLACE }]);
      expect(JSON.stringify(atajo)).not.toContain("fta_");
    }
    // La personal no pregunta nada.
    expect(gastoRapido(DIRECCION).WFWorkflowImportQuestions).toEqual([]);
  });

  it("cada variable apunta a una acción anterior del mismo atajo", () => {
    for (const { armar } of ATAJOS) {
      const atajo = armar(DIRECCION);
      const vistos = new Set();
      const revisar = (valor) => {
        if (!valor || typeof valor !== "object") return;
        if (valor.Type === "ActionOutput") expect(vistos.has(valor.OutputUUID)).toBe(true);
        Object.values(valor).forEach(revisar);
      };
      for (const a of atajo.WFWorkflowActions) {
        revisar(a.WFWorkflowActionParameters);
        if (a.WFWorkflowActionParameters.UUID) vistos.add(a.WFWorkflowActionParameters.UUID);
      }
    }
  });

  it("las variables caen donde está su marcador", () => {
    const t = textoConVariables({ Type: "ExtensionInput" }, "/categories");
    expect(t.Value.string).toBe("\uFFFC/categories");
    expect(Object.keys(t.Value.attachmentsByRange)).toEqual(["{0, 1}"]);
  });

  it("el plist escapa el texto y no deja nada sin cerrar", () => {
    const xml = plist({ a: "x & <y>", b: [1, true], c: {} });
    expect(xml).toContain("<string>x &amp; &lt;y&gt;</string>");
    expect(xml.match(/<dict>/g)?.length).toBe(xml.match(/<\/dict>/g)?.length);
  });
});
