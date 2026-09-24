/* Cuentas › Inversiones y bienes: lo que vale plata sin ser una cuenta.
 *
 * Un fondo, acciones, un depa o el auto. Su valor se ANOTA con fecha cuando
 * uno lo revisa (el estado del fondo, una tasación); la app no lo adivina, no
 * lo cotiza y no aconseja comprar ni vender. Entra al patrimonio neto y nunca
 * a lo que puedes gastar. */

import { useId, useState } from "react";
import { store } from "../state/useStore";
import { todayISO } from "../data/dates";
import { dayMonthLabel } from "../data/format";
import { formatMoney, parseMoneyToMinor } from "../data/money";
import { assetValue } from "../data/selectors";
import type { Asset, AssetKind, ProfileDocument } from "../data/model";
import { IconAdd, IconDelete } from "../visual-kit/icons";
import { Select } from "./Select";
import { DateField } from "./DateField";
import { FieldError } from "./FormFeedback";
import { DomainPanel, PanelHeading } from "./ProductPrimitives";

const KIND_LABEL: Record<AssetKind, string> = { inversion: "Inversión", inmueble: "Inmueble", vehiculo: "Vehículo", otro: "Otro bien" };
const KIND_OPTIONS = (Object.keys(KIND_LABEL) as AssetKind[]).map((value) => ({ value, label: KIND_LABEL[value] }));

function ValueForm({ currency, submitLabel, onSubmit, onCancel, withIdentity }: {
  currency: string;
  submitLabel: string;
  onSubmit: (input: { name: string; kind: AssetKind; currency: string; valueMinor: number; date: string }) => string | undefined;
  onCancel: () => void;
  withIdentity: boolean;
}) {
  const id = useId();
  const [name, setName] = useState("");
  const [kind, setKind] = useState<AssetKind>("inversion");
  const [cur, setCur] = useState(currency);
  const [value, setValue] = useState("");
  const [date, setDate] = useState(todayISO());
  const [error, setError] = useState<string>();
  const submit = () => {
    const minor = parseMoneyToMinor(value, cur);
    if (withIdentity && !name.trim()) { setError("Ponle un nombre."); return; }
    if (minor == null || minor < 0) { setError("Escribe un valor válido, mayor o igual que cero."); return; }
    const failure = onSubmit({ name, kind, currency: cur, valueMinor: minor, date });
    if (failure) setError(failure);
  };
  return (
    <div className="asset-form">
      {withIdentity && (
        <>
          <label className="field">
            <span>Nombre</span>
            <input value={name} maxLength={48} placeholder="Ej. Fondo mutuo BCP" onChange={(event) => { setName(event.target.value); setError(undefined); }} />
          </label>
          <label className="field">
            <span>Tipo</span>
            <Select value={kind} onChange={(next) => setKind(next as AssetKind)} ariaLabel="Tipo" options={KIND_OPTIONS} />
          </label>
          <label className="field">
            <span>Moneda</span>
            <Select value={cur} onChange={setCur} ariaLabel="Moneda" options={[{ value: "PEN", label: "Soles (PEN)" }, { value: "USD", label: "Dólares (USD)" }]} />
          </label>
        </>
      )}
      <label className="field">
        <span>{withIdentity ? "Vale hoy" : "Vale"}</span>
        <span className="input-affix"><b>{cur === "USD" ? "$" : "S/"}</b>
          <input inputMode="decimal" value={value} placeholder="0.00" onChange={(event) => { setValue(event.target.value); setError(undefined); }} aria-describedby={error ? `${id}-error` : undefined} />
        </span>
      </label>
      <div className="field">
        <span>Al</span>
        <DateField value={date} onChange={setDate} ariaLabel="Fecha del valor" />
      </div>
      <div className="asset-form-actions">
        <button type="button" className="button-secondary" onClick={onCancel}>Cancelar</button>
        <button type="button" className="button-primary" onClick={submit}>{submitLabel}</button>
      </div>
      <FieldError id={`${id}-error`}>{error}</FieldError>
    </div>
  );
}

function AssetRow({ asset, today, onNotify }: { asset: Asset; today: string; onNotify: (message: string, undo?: boolean) => void }) {
  const [updating, setUpdating] = useState(false);
  const current = assetValue(asset, today);
  const last = asset.valuations.at(-1);
  const previous = asset.valuations.at(-2);
  const change = previous ? (last?.valueMinor ?? 0) - previous.valueMinor : null;
  return (
    <li className="task-row-item asset-item">
      <div className="task-row asset-row">
        <span className="task-row-name">{asset.name}
          <small>{KIND_LABEL[asset.kind]}{last ? ` · anotado el ${dayMonthLabel(last.date)}` : ""}{change != null && change !== 0 ? ` · ${change > 0 ? "+" : "−"}${formatMoney(Math.abs(change), asset.currency)} desde el ${dayMonthLabel(previous!.date)}` : ""}</small>
        </span>
        <strong className="task-row-amount">{formatMoney(current, asset.currency)}</strong>
        <button type="button" className="text-button" aria-expanded={updating} onClick={() => setUpdating(!updating)}>Actualizar valor</button>
        <button type="button" className="row-action danger" aria-label={`Quitar ${asset.name}`} onClick={() => { if (store.removeAsset(asset.id)) onNotify(`${asset.name} ya no cuenta en tu patrimonio.`, true); }}><IconDelete /></button>
      </div>
      {updating && (
        <ValueForm currency={asset.currency} submitLabel="Guardar valor" withIdentity={false} onCancel={() => setUpdating(false)}
          onSubmit={({ valueMinor, date }) => {
            if (!store.valueAsset(asset.id, valueMinor, date)) return store.getSnapshot().notice?.message ?? "No se pudo guardar.";
            setUpdating(false);
            onNotify(`Valor de ${asset.name} anotado.`, true);
            return undefined;
          }} />
      )}
    </li>
  );
}

export function AssetsPanel({ doc, onNotify }: { doc: ProfileDocument; onNotify: (message: string, undo?: boolean) => void }) {
  const [adding, setAdding] = useState(false);
  const today = todayISO();
  const assets = (doc.assets ?? []).filter((asset) => asset.deletedAt == null && !asset.archived);
  const totals = new Map<string, number>();
  for (const asset of assets) totals.set(asset.currency, (totals.get(asset.currency) ?? 0) + assetValue(asset, today));
  return (
    <div className="domain-view assets-view" role="region" aria-label="Inversiones y bienes">
      <DomainPanel>
        <PanelHeading title="Inversiones y bienes">
          <div className="panel-actions">
            <button type="button" className={`pill-button ${adding ? "" : "primary"}`.trim()} aria-expanded={adding} onClick={() => setAdding(!adding)}>
              <IconAdd size={15} aria-hidden="true" /> Añadir
            </button>
          </div>
        </PanelHeading>
        <div className="panel-body">
          <p className="household-empty">
            {assets.length
              ? `Suman ${[...totals.entries()].map(([currency, minor]) => formatMoney(minor, currency)).join(" y ")} a tu patrimonio neto. No cuentan en lo que puedes gastar.`
              : "Un fondo, acciones, un depa o el auto: anota cuánto vale de vez en cuando y entra a tu patrimonio neto. No cuenta en lo que puedes gastar."}
          </p>
          {adding && (
            <ValueForm currency="PEN" submitLabel="Guardar" withIdentity onCancel={() => setAdding(false)}
              onSubmit={(input) => {
                if (!store.addAsset(input)) return store.getSnapshot().notice?.message ?? "No se pudo añadir.";
                setAdding(false);
                onNotify(`${input.name.trim()} entra a tu patrimonio neto.`, true);
                return undefined;
              }} />
          )}
          {assets.length > 0 && (
            <ul className="task-row-list asset-list">
              {assets.map((asset) => <AssetRow key={asset.id} asset={asset} today={today} onNotify={onNotify} />)}
            </ul>
          )}
        </div>
      </DomainPanel>
    </div>
  );
}
