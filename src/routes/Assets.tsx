/* Cuentas › Inversiones y bienes: lo que vale dinero sin ser una cuenta.
 *
 * Un fondo, acciones, un depa o el auto. Su valor se ANOTA con fecha cuando
 * uno lo revisa (el estado del fondo, una tasación); la app no lo adivina, no
 * lo cotiza y no aconseja comprar ni vender. Entra al patrimonio neto y nunca
 * a lo que puedes gastar. */

import { useId, useState } from "react";
import { store } from "../state/useStore";
import { todayISO } from "../data/dates";
import { dayMonthLabel } from "../data/format";
import { formatMoney, parseMoneyToMinor, simboloDeMoneda } from "../data/money";
import { assetValue } from "../data/selectors";
import type { Asset, AssetKind, ProfileDocument } from "../data/model";
import { IconAdd, IconBalance, IconDelete } from "../visual-kit/icons";
import { Cifra } from "../components/Cifra";
import { DetailSheet } from "../components/TaskPrimitives";
import { DateField, DomainPanel, FieldError, PanelHeading, Select } from "../visual-kit/components";
import { HojaPie } from "../components/HojaPie";

const KIND_LABEL: Record<AssetKind, string> = { inversion: "Inversión", inmueble: "Inmueble", vehiculo: "Vehículo", otro: "Otro bien" };
const KIND_OPTIONS = (Object.keys(KIND_LABEL) as AssetKind[]).map((value) => ({ value, label: KIND_LABEL[value] }));

function ValueForm({ currency, submitLabel, onSubmit, withIdentity, initial }: {
  currency: string;
  submitLabel: string;
  onSubmit: (input: { name: string; kind: AssetKind; currency: string; valueMinor: number; date: string }) => string | undefined;
  /** El último valor anotado: se corrige, no se escribe de cero. */
  initial?: number;
  withIdentity: boolean;
}) {
  const id = useId();
  const [name, setName] = useState("");
  const [kind, setKind] = useState<AssetKind>("inversion");
  const [cur, setCur] = useState(currency);
  const [value, setValue] = useState(initial != null ? (initial / 100).toFixed(2) : "");
  const [date, setDate] = useState(todayISO());
  const [error, setError] = useState<string>();
  const submit = (event: React.FormEvent) => {
    event.preventDefault();
    const minor = parseMoneyToMinor(value, cur);
    if (withIdentity && !name.trim()) { setError("Escribe un nombre."); return; }
    if (minor == null || minor < 0) { setError("Escribe un valor válido, mayor o igual que cero."); return; }
    const failure = onSubmit({ name, kind, currency: cur, valueMinor: minor, date });
    if (failure) setError(failure);
  };
  return (
    <form className="inline-category-form panel-form asset-sheet-form" onSubmit={submit} noValidate>
      {withIdentity && (
        <>
          <label className="field">
            <span>Nombre</span>
            <input value={name} maxLength={48} placeholder="Ej. Fondo mutuo BCP" onChange={(event) => { setName(event.target.value); setError(undefined); }} />
          </label>
          <div className="cuenta-par">
            <div className="field"><span>Tipo</span><Select value={kind} onChange={(next) => setKind(next as AssetKind)} ariaLabel="Tipo" options={KIND_OPTIONS} /></div>
            <div className="field"><span>Moneda</span><Select value={cur} onChange={setCur} ariaLabel="Moneda" options={[{ value: "PEN", label: "Soles (PEN)" }, { value: "USD", label: "Dólares (USD)" }]} /></div>
          </div>
        </>
      )}
      <div className="cuenta-par">
        <label className="field"><span>{withIdentity ? "Valor" : "Nuevo valor"}</span>
          <span className="input-affix"><b>{simboloDeMoneda(cur)}</b>
            <input inputMode="decimal" value={value} placeholder="0.00" onChange={(event) => { setValue(event.target.value); setError(undefined); }} aria-describedby={error ? `${id}-error` : undefined} />
          </span>
        </label>
        <div className="field"><span>Fecha del valor</span><DateField value={date} onChange={setDate} ariaLabel="Fecha del valor" /></div>
      </div>
      <FieldError id={`${id}-error`}>{error}</FieldError>
      <HojaPie><button type="submit" className="button-primary">{submitLabel}</button></HojaPie>
    </form>
  );
}

function AssetDetail({ asset, today, onNotify, onDone }: { asset: Asset; today: string; onNotify: (message: string, undo?: boolean) => void; onDone: () => void }) {
  const history = asset.valuations.slice().reverse();
  return (
    <section className="asset-detail">
      <div className="cuenta-saldo">
        <span>Valor actual</span>
        <strong><Cifra texto={formatMoney(assetValue(asset, today), asset.currency)} /></strong>
        <small>{KIND_LABEL[asset.kind]}{history[0] ? `, registrado el ${dayMonthLabel(history[0].date)}` : ""}</small>
      </div>
      <ValueForm currency={asset.currency} submitLabel="Guardar valor" withIdentity={false} initial={history[0]?.valueMinor}
        onSubmit={({ valueMinor, date }) => {
          if (!store.valueAsset(asset.id, valueMinor, date)) return store.getSnapshot().notice?.message ?? "No se guardó el cambio. Inténtalo otra vez.";
          onNotify(`Valor de ${asset.name} actualizado.`, true);
          onDone();
          return undefined;
        }} />
      {history.length > 1 && (
        <dl className="cost-figures" aria-label="Valores anteriores">
          {history.map((entry) => <div key={`${entry.date}-${entry.valueMinor}`}><dt>{dayMonthLabel(entry.date)}</dt><dd>{formatMoney(entry.valueMinor, asset.currency)}</dd></div>)}
        </dl>
      )}
      <div className="detail-actions">
        <button type="button" className="button-secondary is-danger" onClick={() => { if (store.removeAsset(asset.id)) { onNotify(`${asset.name} se quitó de tu patrimonio neto.`, true); onDone(); } }}><IconDelete size={15} /> Quitar</button>
      </div>
    </section>
  );
}

export function AssetsPanel({ doc, onNotify }: { doc: ProfileDocument; onNotify: (message: string, undo?: boolean) => void }) {
  const [adding, setAdding] = useState(false);
  const [openId, setOpenId] = useState<string | null>(null);
  const today = todayISO();
  const assets = (doc.assets ?? []).filter((asset) => asset.deletedAt == null && !asset.archived);
  const opened = assets.find((asset) => asset.id === openId);
  const totals = new Map<string, number>();
  for (const asset of assets) totals.set(asset.currency, (totals.get(asset.currency) ?? 0) + assetValue(asset, today));
  return (
    <div className="assets-view" role="region" aria-label="Inversiones y bienes">
      <DomainPanel>
        <PanelHeading title="Inversiones y bienes">
          <div className="panel-actions">
            <button type="button" className="pill-button" onClick={() => setAdding(true)} aria-haspopup="dialog">
              <IconAdd size={15} aria-hidden="true" /> Añadir
            </button>
          </div>
        </PanelHeading>
        <div className="panel-body">
          <p className="household-empty">
            {assets.length
              ? `Suman ${[...totals.entries()].map(([currency, minor]) => formatMoney(minor, currency)).join(" y ")} a tu patrimonio neto. No cambian tu Disponible.`
              : "Fondos, acciones, inmuebles o vehículos. Suman a tu patrimonio neto. No cambian tu Disponible."}
          </p>
          {assets.length > 0 && (
            <ul className="task-row-list asset-list">
              {assets.map((asset) => {
                const last = asset.valuations.at(-1);
                const previous = asset.valuations.at(-2);
                const change = previous && last ? last.valueMinor - previous.valueMinor : 0;
                return (
                  <li key={asset.id} className="task-row-item">
                    <button type="button" className="task-row category-row" onClick={() => setOpenId(asset.id)} aria-haspopup="dialog">
                      <span className="task-row-glyph" aria-hidden="true"><IconBalance size={16} /></span>
                      <span className="task-row-name">{asset.name}<small>{KIND_LABEL[asset.kind]}{last ? `, registrado el ${dayMonthLabel(last.date)}` : ""}</small></span>
                      <strong className="task-row-amount">{formatMoney(assetValue(asset, today), asset.currency)}</strong>
                      {change !== 0 && <span className="task-row-meta"><span>{change > 0 ? "+" : "−"}{formatMoney(Math.abs(change), asset.currency)} desde el {dayMonthLabel(previous!.date)}</span></span>}
                    </button>
                  </li>
                );
              })}
            </ul>
          )}
        </div>
      </DomainPanel>
      <DetailSheet open={adding} title="Nueva inversión o bien" onClose={() => setAdding(false)}>
        <ValueForm currency="PEN" submitLabel="Guardar" withIdentity
          onSubmit={(input) => {
            if (!store.addAsset(input)) return store.getSnapshot().notice?.message ?? "No se pudo añadir.";
            setAdding(false);
            onNotify(`${input.name.trim()} se agregó a tu patrimonio neto.`, true);
            return undefined;
          }} />
      </DetailSheet>
      <DetailSheet open={Boolean(opened)} title={opened?.name ?? ""} onClose={() => setOpenId(null)}>
        {opened && <AssetDetail key={opened.id} asset={opened} today={today} onNotify={onNotify} onDone={() => setOpenId(null)} />}
      </DetailSheet>
    </div>
  );
}
