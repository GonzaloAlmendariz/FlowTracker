/* Movido desde App.tsx (antes vivía dentro del mismo archivo, que llegó a
   1 460 líneas). Sin cambios de comportamiento. */
import { useState } from "react";
import { IconInflow } from "../visual-kit/icons";
import { FtMark, InlineDeleteConfirmation, KIT_IDENTITY_VERSION } from "../visual-kit/components";
import { store } from "../state/useStore";

export function LabDataTools() {
  const [pendingDemo, setPendingDemo] = useState(false);
  const [status, setStatus] = useState("");
  const cancel = () => {
    setPendingDemo(false);
    window.requestAnimationFrame(() => document.getElementById("load-demo-data")?.focus());
  };
  const confirm = () => {
    if (!store.loadDemoData()) {
      setStatus(store.getSnapshot().notice?.message ?? "No se pudo cargar la demo.");
      return;
    }
    setPendingDemo(false);
    setStatus("Demo completa cargada en el perfil activo.");
    window.requestAnimationFrame(() => document.getElementById("load-demo-data")?.focus());
  };
  return (
    <main className="lab-data-page">
    <section className="lab-data-tools" aria-label="Herramientas de datos del laboratorio">
      <div><span className="eyebrow">LABORATORIO</span><h1>Datos de prueba</h1><small>Esta herramienta no forma parte de los ajustes del producto.</small><a href="#lab">Volver al Kit Visual</a></div>
      <button id="load-demo-data" className="button-primary demo-row" onClick={() => setPendingDemo(true)} aria-expanded={pendingDemo}><IconInflow /><span><strong>Cargar demo completa</strong><small>Reemplaza este perfil con datos ficticios</small></span></button>
      {pendingDemo && <InlineDeleteConfirmation ariaLabel="Confirmar carga de la demo" title="¿Reemplazar este perfil con la demo?" detail="Se sustituirán sus datos y preferencias por un escenario ficticio." confirmLabel="Cargar demo" onCancel={cancel} onConfirm={confirm} />}
      {status && <span role="status">{status}</span>}
    </section>
    <section className="identity-card lab-identity-card" data-identity-version={KIT_IDENTITY_VERSION} aria-label="Estado interno de identidad">
      <FtMark className="identity-mark" />
      <span className="eyebrow light">IDENTIDAD {KIT_IDENTITY_VERSION} ACTIVA</span>
      <h2>FlowTracker</h2>
      <p>App Identity OS y el Kit Visual gobiernan esta interfaz local-first desde una sola fuente versionada.</p>
    </section>
    </main>
  );
}
