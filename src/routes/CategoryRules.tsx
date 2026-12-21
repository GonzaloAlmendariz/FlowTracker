/* Plan › Categorías · Reglas automáticas: «si la descripción dice TAMBO, es
 * Comida». La regla sólo propone —el diálogo la aplica mientras nadie elige a
 * mano, y dice que fue ella— y puede aplicarse de una vez a lo ya registrado
 * que no tenga esa categoría, como un acto que «Deshacer» devuelve. */

import { useId, useMemo, useState } from "react";
import { store } from "../state/useStore";
import { categoryRuleFor } from "../data/selectors";
import type { CategoryRule, ProfileDocument } from "../data/model";
import { IconAdd, IconDelete, IconEdit } from "../visual-kit/icons";
import { DomainPanel, FieldError, PanelHeading, Select } from "../visual-kit/components";

const live = <T extends { deletedAt?: number; archived?: boolean }>(record: T) => record.deletedAt == null && !record.archived;

/** Lo ya registrado que la regla clasificaría distinto: gastos sueltos (ni
 *  repartidos ni de la casa) cuya regla ganadora es ésta y cuya categoría no es
 *  la suya. */
const pendingFor = (doc: ProfileDocument, rule: CategoryRule): string[] => doc.movements
  .filter((m) => m.deletedAt == null && m.kind === rule.type && !m.linkId)
  .filter((m) => m.kind === "income" || (m.kind === "expense" && !(m.splits?.length) && !m.forHousehold))
  .filter((m) => (m.kind === "expense" ? m.categoryId : m.kind === "income" ? m.sourceId : "") !== rule.categoryId)
  .filter((m) => categoryRuleFor(doc, m.note ?? "", rule.type)?.id === rule.id)
  .map((m) => m.id);

export function CategoryRulesPanel({ doc, onNotify }: { doc: ProfileDocument; onNotify: (message: string, undo?: boolean) => void }) {
  const formId = useId();
  const [adding, setAdding] = useState(false);
  const [editingId, setEditingId] = useState<string | undefined>();
  const [match, setMatch] = useState("");
  const [type, setType] = useState<CategoryRule["type"]>("expense");
  const [categoryId, setCategoryId] = useState("");
  const [error, setError] = useState<string | undefined>();
  const rules = (doc.categoryRules ?? []).filter((rule) => rule.deletedAt == null);
  const expenseOptions = useMemo(() => doc.categories.filter(live).map((c) => ({ value: c.id, label: c.emoji ? `${c.emoji} ${c.name}` : c.name })), [doc.categories]);
  const incomeOptions = useMemo(() => doc.incomeSources.filter(live).map((source) => ({ value: source.id, label: source.name })), [doc.incomeSources]);
  const options = type === "expense" ? expenseOptions : incomeOptions;
  /* Una regla hacia algo archivado no se aplica, y antes no lo decía. */
  const nameOf = (rule: CategoryRule) => {
    const destino = rule.type === "expense" ? doc.categories.find((c) => c.id === rule.categoryId) : doc.incomeSources.find((source) => source.id === rule.categoryId);
    if (!destino || destino.deletedAt != null) return "ya no existe, no se aplica";
    return destino.archived ? `${destino.name}, archivada, no se aplica` : destino.name;
  };
  const cerrar = () => { setMatch(""); setCategoryId(""); setError(undefined); setAdding(false); setEditingId(undefined); };
  const editar = (rule: CategoryRule) => { setMatch(rule.match); setType(rule.type); setCategoryId(rule.categoryId); setError(undefined); setEditingId(rule.id); setAdding(true); };

  const save = () => {
    if (!match.trim()) { setError("Escribe el texto que aparece en la descripción."); return; }
    if (!categoryId) { setError(type === "expense" ? "Elige la categoría." : "Elige la fuente."); return; }
    if (!store.upsertCategoryRule({ id: editingId, match, type, categoryId })) { setError(store.getSnapshot().notice?.message ?? "No se pudo guardar la regla."); return; }
    cerrar();
    onNotify("Regla guardada: se aplica a lo que registres desde ahora.", true);
  };

  const applyToPast = (rule: CategoryRule) => {
    const ids = pendingFor(doc, rule);
    if (!ids.length) return;
    // Un solo acto en los dos casos: un «Deshacer» lo devuelve entero.
    const done = rule.type === "expense" ? store.recategorizeMovements(ids, rule.categoryId) : store.reassignIncomeSource(ids, rule.categoryId);
    onNotify(done ? `${done.changed} ${done.changed === 1 ? "movimiento pasó" : "movimientos pasaron"} a ${nameOf(rule)}.` : store.getSnapshot().notice?.message ?? "No se pudo aplicar la regla.", Boolean(done));
  };

  return (
    <div className="domain-view category-rules" role="region" aria-label="Reglas automáticas">
      <DomainPanel>
        <PanelHeading title="Reglas automáticas">
          <div className="panel-actions">
            <button type="button" className={`pill-button ${adding ? "" : "primary"}`.trim()} aria-expanded={adding} aria-controls={`${formId}-form`} onClick={() => { if (adding) cerrar(); else setAdding(true); }}>
              <IconAdd size={15} aria-hidden="true" /> Nueva regla
            </button>
          </div>
        </PanelHeading>
        <div className="panel-body">
          <p className="household-empty">Si la descripción contiene el texto, la categoría se pone sola al registrar. Sin distinguir mayúsculas ni tildes; si dos reglas coinciden, gana la más larga.</p>
          {adding && (
            <div id={`${formId}-form`} className="category-rule-form">
              <div className="scope-chips" role="radiogroup" aria-label="Para qué movimientos">
                <button type="button" role="radio" aria-checked={type === "expense"} className={`scope-chip ${type === "expense" ? "is-on" : ""}`.trim()} onClick={() => { setType("expense"); setCategoryId(""); }}>Gastos</button>
                <button type="button" role="radio" aria-checked={type === "income"} className={`scope-chip ${type === "income" ? "is-on" : ""}`.trim()} onClick={() => { setType("income"); setCategoryId(""); }}>Ingresos</button>
              </div>
              <label className={`field ${error && !match.trim() ? "is-error" : ""}`.trim()}>
                <span>Si la descripción dice</span>
                <input value={match} maxLength={40} placeholder="Ej. tambo" onChange={(event) => { setMatch(event.target.value); setError(undefined); }} aria-describedby={error ? `${formId}-error` : undefined} />
              </label>
              <label className="field">
                <span>{type === "expense" ? "Es de la categoría" : "Viene de la fuente"}</span>
                <Select value={categoryId} onChange={(value) => { setCategoryId(value); setError(undefined); }} ariaLabel={type === "expense" ? "Categoría de la regla" : "Fuente de la regla"} placeholder="Elegir…" options={options} />
              </label>
              <div className="category-rule-actions">
                <button type="button" className="button-secondary" onClick={cerrar}>Cancelar</button>
                <button type="button" className="button-primary" onClick={save}>Guardar regla</button>
              </div>
              <FieldError id={`${formId}-error`}>{error}</FieldError>
            </div>
          )}
          {rules.length ? (
            <ul className="task-row-list category-rule-list">
              {rules.map((rule) => {
                const pending = pendingFor(doc, rule).length;
                return (
                  <li key={rule.id} className="task-row-item">
                    <div className="task-row category-rule-row">
                      <span className="task-row-name">"{rule.match}"<small>{rule.type === "expense" ? "Gasto" : "Ingreso"} → {nameOf(rule)}</small></span>
                      {pending > 0 && (
                        <button type="button" className="button-secondary" onClick={() => applyToPast(rule)}>
                          Aplicar a {pending} {pending === 1 ? "registrado" : "registrados"}
                        </button>
                      )}
                      <button type="button" className="row-action" aria-label={`Editar la regla "${rule.match}"`} onClick={() => editar(rule)}><IconEdit /></button>
                      <button type="button" className="row-action danger" aria-label={`Borrar la regla «${rule.match}»`} onClick={() => { if (!store.removeCategoryRule(rule.id)) return; if (editingId === rule.id) cerrar(); onNotify(`Regla «${rule.match}» borrada.`, true); }}>
                        <IconDelete />
                      </button>
                    </div>
                  </li>
                );
              })}
            </ul>
          ) : !adding && <p className="home-task-note">Aún no hay reglas. Por ejemplo: «tambo» → Comida, «uber» → Transporte.</p>}
        </div>
      </DomainPanel>
    </div>
  );
}
