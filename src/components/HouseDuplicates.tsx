/* «Posible gasto duplicado» o «Posible aporte duplicado»: los dos lo anotaron y la casa lo cuenta dos veces.
   Cuándo se pregunta está en data/gastoRepetido.ts. */
import { publishAviso } from "../account/session";
import { useState, type CSSProperties } from "react";
import { store } from "../state/useStore";
import { formatMoney } from "../data/money";
import { dayMonthLabel } from "../data/format";
import { movementCurrency } from "../data/selectors";
import type { ExpenseMovement, ProfileDocument, TransferMovement } from "../data/model";
import type { AporteRepetido, GastoRepetido } from "../data/gastoRepetido";
import { DetailSheet } from "./TaskPrimitives";
import { FieldError } from "./FormFeedback";
import { IconConfirmed, IconDelete, IconWarning } from "../visual-kit/icons";
import { MemberAvatar, type HouseMember } from "./HouseholdHome";
import { HojaPie } from "./HojaPie";

type Registro = ExpenseMovement | TransferMovement;
const personaDe = (m: Registro) => (m.kind === "transfer" ? m.from.profileId : m.paidBy);
/** La cuenta de la que salió un aporte, si está en el libro de quien mira. */
const origenDe = (m: Registro): string | undefined => {
  const cuenta = m.kind === "transfer" ? store.contributionOrigin(m.id) : undefined;
  return cuenta ? store.documentOf(personaDe(m)!)?.accounts.find((a) => a.id === cuenta)?.name : undefined;
};

/** Un recibo: quién pagó, qué, cuánto y cuándo, para comparar de un vistazo. */
function Recibo({ doc, gasto, member, elegido }: { doc: ProfileDocument; gasto: Registro; member?: HouseMember; elegido?: boolean }) {
  const aporte = gasto.kind === "transfer";
  const categoria = aporte ? undefined : doc.categories.find((c) => c.id === gasto.categoryId);
  const titulo = aporte ? origenDe(gasto) ?? "Sin cuenta de origen" : gasto.note?.trim() || categoria?.name || "Gasto";
  const quien = !personaDe(gasto) ? "Cuenta común" : member?.you ? "Tú" : member?.name ?? "La otra persona";
  return (
    <>
      <span className="house-recibo-who">
        {member ? <MemberAvatar member={member} /> : <span className="member-initials" aria-hidden="true">{personaDe(gasto) ? "?" : "🏦"}</span>}
        <span>{quien}</span>
        {elegido != null && <i className="house-recibo-check" aria-hidden="true">{elegido && <IconConfirmed />}</i>}
      </span>
      <strong>{titulo}</strong>
      <small>{dayMonthLabel(gasto.date)}{!aporte && gasto.time ? `, ${gasto.time}` : ""}</small>
    </>
  );
}

export function HouseDuplicates({ doc, pares, members }: { doc: ProfileDocument; pares: (GastoRepetido | AporteRepetido)[]; members: HouseMember[] }) {
  const [abierto, setAbierto] = useState(false);
  const [elegido, setElegido] = useState<string | null>(null);
  const [error, setError] = useState<string>();
  const cerrada = store.getSnapshot().registry.profiles.some((profile) => profile.id === doc.profileId && profile.detachedAt != null);
  // De a una pregunta: al responder, la siguiente ocupa su lugar.
  const par = cerrada ? undefined : pares[0];
  if (!par) return null;
  const { primero, segundo } = par;
  const gastos: Registro[] = [primero, segundo];
  const aporte = primero.kind === "transfer";
  const nombre = aporte ? "aporte" : "gasto";
  const memberDe = (m: Registro) => members.find((member) => member.id === personaDe(m));
  const tono = (m: Registro) => {
    const tone = memberDe(m)?.tone;
    return tone == null ? undefined : ({ "--person": `var(--house-person-${tone % 4})` } as CSSProperties);
  };
  const monto = formatMoney(primero.amountMinor, (primero.kind === "transfer" ? doc.accounts.find((a) => a.id === primero.to.id)?.currency : movementCurrency(doc, primero)) ?? "PEN");
  const queda = gastos.find((m) => m.id === elegido) ?? (aporte ? gastos.find(origenDe) : undefined) ?? primero;
  const sobra = queda === primero ? segundo : primero;
  const deQuien = (m: Registro) => {
    if (m.kind === "transfer") return "el otro";
    const quien = memberDe(m);
    return !personaDe(m) ? "el de la cuenta común" : quien?.you ? "el tuyo" : `el de ${quien?.name ?? "la otra persona"}`;
  };
  const cerrar = () => { setAbierto(false); setElegido(null); setError(undefined); };
  const fallo = (respaldo: string) => setError(store.getSnapshot().notice?.message ?? respaldo);

  return (
    <section className="house-card house-repetido" aria-label={`Posibles ${nombre}s duplicados`}>
      <header className="house-repetido-head">
        <span className="house-repetido-icon" aria-hidden="true"><IconWarning /></span>
        <div>
          <h2>Posible {nombre} duplicado</h2>
          <p>{monto} registrado dos veces</p>
        </div>
        {pares.length > 1 && <span className="house-chip">1 de {pares.length}</span>}
      </header>
      <ul className="house-repetido-par" aria-label={`Los dos ${nombre}s`}>
        {gastos.map((m) => <li key={m.id} className="house-recibo" style={tono(m)}><Recibo doc={doc} gasto={m} member={memberDe(m)} /></li>)}
      </ul>
      {!abierto && <FieldError id="house-duplicates-error">{error}</FieldError>}
      <div className="house-actions">
        <button type="button" className="button-secondary" onClick={() => { if (store.markDistinctExpenses(primero.id, segundo.id)) cerrar(); else fallo("No se pudo guardar la respuesta."); }}>Son distintos</button>
        <button type="button" className="button-primary" onClick={() => { setError(undefined); setAbierto(true); }} aria-haspopup="dialog">Es el mismo</button>
      </div>
      <DetailSheet open={abierto} title={aporte ? "Aporte a conservar" : "Gasto a conservar"} onClose={cerrar}>
        <section className="cost-detail house-repetido-sheet">
          <p className="detail-note">{aporte ? "El otro se elimina de la casa" : "El otro se elimina de la casa y de los aportes"}</p>
          <div className="house-repetido-par" role="radiogroup" aria-label={aporte ? "Aporte a conservar" : "Gasto a conservar"}>
            {gastos.map((m) => (
              <button key={m.id} type="button" role="radio" aria-checked={m === queda} className="house-recibo" style={tono(m)} onClick={() => setElegido(m.id)}>
                <Recibo doc={doc} gasto={m} member={memberDe(m)} elegido={m === queda} />
              </button>
            ))}
          </div>
          <FieldError id="house-duplicates-sheet-error">{error}</FieldError>
          <HojaPie><button type="button" className="button-danger confirm" onClick={() => { if (store.removeMovement(sobra.id)) { cerrar(); publishAviso({ message: `${nombre === "aporte" ? "Aporte" : "Gasto"} repetido eliminado.`, undo: true }); } else fallo(`No se pudo eliminar el ${nombre}.`); }}><IconDelete /> Eliminar {deQuien(sobra)}</button></HojaPie>
        </section>
      </DetailSheet>
    </section>
  );
}
