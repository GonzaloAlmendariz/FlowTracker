// INICIO card carousel (PDF headline). A vertical stack of the user's real cards
// (credit) and accounts (debit) that swipes up/down; the active card's detail shows
// to the side, and a financial-health summary sits below. Governed `money-card`
// surface + Motion (respects reduced-motion). Data via cardViews / accountViews.

import { useEffect, useId, useState, type CSSProperties, type KeyboardEvent } from "react";
import { motion } from "motion/react";
import { AnimatedNumber, EASE_OUT, MOTION_DURATION, useMotionReduced } from "./Motion";
import { FtMark } from "./Brand";
import { IconContinue } from "../visual-kit/icons";
import { cardViews, accountViews } from "../state/views";
import { currency, displayCategories, displayTransactions } from "../state/display";
import type { ColorRole, ProfileDocument } from "../data/model";
import { KIT_CAROUSEL_MOTION } from "../visual-kit/foundations";
import { CARRUSEL_EN_COLUMNA, useCoincide } from "../lib/viewport";

const CAROUSEL_MOTION = KIT_CAROUSEL_MOTION;

/* El carrusel se hojea de arriba abajo en escritorio y de IZQUIERDA A
   DERECHA en el teléfono. No es estética: en vertical las flechas van encima
   y debajo de la tarjeta y entre eso y los márgenes del visor se comían
   media pantalla de alto. «Teléfono» aquí quiere decir «el carrusel va en
   una sola columna» (≤900 px), no el corte de 520: entre ambos quedaba una
   franja con el carrusel solo a todo el ancho y las flechas todavía arriba
   y abajo. El eje del arrastre, el desplazamiento de las
   vecinas y la rotación de las flechas cambian JUNTOS; dejar el arrastre
   vertical con flechas horizontales sería peor que no cambiar nada. */

const LIGHT_CARD_ROLES = new Set<ColorRole>(["housing", "food", "services", "other"]);
export const cardTone = (role: ColorRole) => LIGHT_CARD_ROLES.has(role)
  ? { on: "var(--on-dark)", shade: "var(--on-light)" }
  : { on: "var(--on-light)", shade: "var(--on-dark)" };

interface Metric { label: string; value: string }
interface Item {
  key: string;
  kind: string;
  title: string;
  sub: string;
  hue: string;
  on: string;
  shade: string;
  metrics: Metric[];
}

function buildItems(doc: ProfileDocument): Item[] {
  const cards: Item[] = cardViews(doc).map((c) => {
    const tone = cardTone(c.colorRole);
    return {
      key: `card:${c.id}`, kind: "CRÉDITO", title: c.name, sub: c.issuerName ?? "Tarjeta de crédito",
      hue: c.color, ...tone,
      metrics: [
        { label: "Deuda del mes", value: c.currentLabel },
        { label: "Deuda total", value: c.debtLabel },
        { label: "Disponible", value: c.availableLabel },
        { label: "Día de pago", value: String(c.dueDay) }
      ]
    };
  });
  const accounts: Item[] = accountViews(doc).map((a) => {
    const tone = cardTone(a.colorRole);
    return {
      /* «DÉBITO» estaba escrito a mano para toda cuenta: su Efectivo salía
         rotulado como una tarjeta de débito. El tipo real ya lo dice
         `kindLabel` —Efectivo, Banco, Billetera— y una cuenta de efectivo
         no es un débito. */
      key: `account:${a.id}`, kind: a.kindLabel.toLocaleUpperCase("es-PE"), title: a.name,
      /* El subtítulo se calla cuando repetiría el nombre o el tipo: su
         cuenta de efectivo se llama «Efectivo» y salía «EFECTIVO ·
         Efectivo · Efectivo», tres veces la misma palabra en una tarjeta
         que tiene cuatro líneas. */
      sub: [a.bankName, a.liquidityLabel].find((texto) => texto && texto !== a.name && texto !== a.kindLabel) ?? "",
      hue: a.color, ...tone,
      metrics: [
        { label: "Saldo", value: a.balanceLabel },
        { label: "Disponible", value: a.availableLabel }
      ]
    };
  });
  return [...cards, ...accounts];
}

/** La primera posición del visor cuando filtra: «todas las cuentas y
 *  tarjetas», con sus propias cifras. */
export interface CarouselAllItem { title: string; sub: string; metrics: Metric[] }

export function CardCarousel({ doc, onAdd, shared = false, allItem, onActiveChange, bare = false, only }: {
  doc: ProfileDocument;
  onAdd: (t: "income" | "expense") => void;
  shared?: boolean;
  /** Con esto el visor FILTRA (Inicio): va primero y es el «sin filtro». */
  allItem?: CarouselAllItem;
  /** Avisa qué quedó al frente: "all", "card:<id>" o "account:<id>". */
  onActiveChange?: (key: string) => void;
  /** Sin el panel lateral de métricas: en Inicio lo de abajo ES ese panel. */
  bare?: boolean;
  /** Sólo cuentas: con la lente Ingreso una tarjeta de crédito no tiene nada
   *  que decir —la plata entra a una cuenta, nunca a una tarjeta—. */
  only?: "accounts";
}) {
  const reduced = useMotionReduced();
  const horizontal = useCoincide(CARRUSEL_EN_COLUMNA);
  const built = buildItems(doc).filter((item) => only !== "accounts" || item.key.startsWith("account:"));
  const items: Item[] = allItem && built.length
    ? [{ key: "all", kind: "RESUMEN", title: allItem.title, sub: allItem.sub, hue: "var(--color-data-inicio)", on: "var(--on-dark)", shade: "var(--on-light)", metrics: allItem.metrics }, ...built]
    : built;
  const [active, setActive] = useState(0);
  /* Antes del retorno temprano: un hook no vive detrás de un return. */
  const frontKey = items[Math.min(active, Math.max(0, items.length - 1))]?.key;
  useEffect(() => { if (frontKey) onActiveChange?.(frontKey); }, [frontKey, onActiveChange]);
  const titleId = useId();

  useEffect(() => {
    if (items.length && active >= items.length) setActive(0);
  }, [active, items.length]);

  if (!items.length) {
    return (
      <section className="card-carousel is-empty signature-surface">
        <div className="carousel-empty">
          <FtMark className="carousel-empty-mark" />
          <div>
            <span className="eyebrow light">TUS TARJETAS</span>
            <h2>Aún no hay tarjetas ni cuentas</h2>
            <p>Registra una cuenta o tarjeta para ver aquí su saldo, deuda y próximos pagos.</p>
          </div>
          <button className="button-primary is-inicio" onClick={() => onAdd("expense")}>Registrar movimiento</button>
        </div>
      </section>
    );
  }

  const selectedIndex = Math.min(active, items.length - 1);
  const move = (dir: 1 | -1) => setActive((current) => (Math.min(current, items.length - 1) + dir + items.length) % items.length);
  const onCarouselKeyDown = (event: KeyboardEvent<HTMLDivElement>) => {
    if (event.key === "ArrowUp") {
      event.preventDefault();
      move(-1);
    } else if (event.key === "ArrowDown") {
      event.preventDefault();
      move(1);
    } else if (event.key === "Home") {
      event.preventDefault();
      setActive(0);
    } else if (event.key === "End") {
      event.preventDefault();
      setActive(items.length - 1);
    }
  };
  // Top spend category, net of refunds and limited to the PEN presentation.
  const cats = displayCategories(doc);
  const expenses = displayTransactions(doc).filter((t) => t.type === "expense" && t.currency === "PEN");
  const spendByCat = new Map<string, number>();
  expenses.forEach((t) => spendByCat.set(t.categoryId, (spendByCat.get(t.categoryId) ?? 0) + (t.refund ? -t.amount : t.amount)));
  const positiveSpendByCat = [...spendByCat.entries()].filter(([, amount]) => amount > 0);
  const totalSpend = positiveSpendByCat.reduce((sum, [, amount]) => sum + amount, 0);
  const topEntry = positiveSpendByCat.sort((a, b) => b[1] - a[1])[0];
  const topCat = topEntry ? { name: cats.find((c) => c.id === topEntry[0])?.name ?? "Otros", amount: topEntry[1] } : null;
  const acct = accountViews(doc);
  const savingsMinor = acct.filter((a) => a.currency === "PEN" && /ahorro|meta/i.test(a.liquidityLabel ?? "")).reduce((s, a) => s + a.balanceMinor, 0);
  const activeItem = items[selectedIndex];
  const previousItem = items[(selectedIndex - 1 + items.length) % items.length];
  const nextItem = items[(selectedIndex + 1) % items.length];
  const statusLabel = `${selectedIndex + 1} de ${items.length}: ${activeItem.kind.toLocaleLowerCase("es-PE")} ${activeItem.title}`;

  return (
    <section className={`card-carousel ${horizontal ? "is-horizontal" : ""} ${bare ? "is-bare" : ""}`.trim()} aria-roledescription="carrusel" aria-labelledby={titleId}>
      <h2 className="sr-only" id={titleId}>Tarjetas y cuentas</h2>
      <div className="carousel-stack" role="group" aria-label="Controles del carrusel" onKeyDown={onCarouselKeyDown}>
        <button className="carousel-arrow up" aria-label={`Tarjeta anterior: ${previousItem.title}`} disabled={items.length === 1} onClick={() => move(-1)}>
          <IconContinue size={18} style={{ transform: horizontal ? "rotate(180deg)" : "rotate(-90deg)" }} aria-hidden="true" />
        </button>
        <motion.div
          className="carousel-viewport"
          drag={reduced || items.length === 1 ? false : (horizontal ? "x" : "y")}
          dragConstraints={{ top: 0, bottom: 0, left: 0, right: 0 }}
          dragElastic={CAROUSEL_MOTION.dragElastic}
          onDragEnd={(_e, info) => {
            const avance = horizontal ? info.offset.x : info.offset.y;
            if (avance < -CAROUSEL_MOTION.dragThreshold) move(1);
            else if (avance > CAROUSEL_MOTION.dragThreshold) move(-1);
          }}
        >
          {items.map((it, i) => {
            const N = items.length;
            // circular offset so the stack loops (the first card peeks below the last)
            let offset = i - active;
            if (offset > N / 2) offset -= N;
            else if (offset < -N / 2) offset += N;
            const abs = Math.abs(offset);
            const hidden = abs > 1; // only the immediate neighbours peek
            return (
              <motion.article
                key={it.key}
                className="money-card carousel-card"
                style={{ ["--card-hue" as keyof CSSProperties]: it.hue, ["--card-on" as keyof CSSProperties]: it.on, ["--card-shade" as keyof CSSProperties]: it.shade, zIndex: 10 - abs } as CSSProperties}
                initial={false}
                animate={(() => {
                  const desplazar = (px: number) => (horizontal ? { x: px, y: 0 } : { x: 0, y: px });
                  /* Las ocultas esperan DETRÁS de la vecina, no más lejos. Con
                     opacidad 0 no se ven, pero siguen ocupando sitio: a tres
                     puestos quedaban 78 px a la derecha y en el teléfono
                     ensanchaban la página 9 px — lo bastante para que el dedo
                     arrastrara la app de lado. */
                  const puesto = Math.max(-1, Math.min(1, offset));
                  return reduced
                    ? { ...desplazar(puesto * CAROUSEL_MOTION.reducedPeekOffset), opacity: offset === 0 ? 1 : 0, scale: 1 }
                    : { ...desplazar(puesto * CAROUSEL_MOTION.peekOffset), scale: 1 - Math.min(abs, 1) * CAROUSEL_MOTION.scaleStep, opacity: hidden ? 0 : 1 - abs * CAROUSEL_MOTION.opacityStep };
                })()}
                transition={{ duration: MOTION_DURATION.panel, ease: EASE_OUT }}
                aria-hidden={offset !== 0}
                aria-label={`${i + 1} de ${items.length}: ${it.kind.toLocaleLowerCase("es-PE")} ${it.title}`}
                aria-roledescription="diapositiva"
                role="group"
                onClick={() => offset !== 0 && setActive(i)}
              >
                <header className="money-card-head">
                  <span className="money-card-kind">{it.kind}</span>
                  <FtMark className="money-card-mark" />
                </header>
                {it.sub ? <div className="money-card-brand">{it.sub}</div> : null}
                {/* Aquí iba un NÚMERO DE TARJETA INVENTADO: se sacaba de
                    trocear el identificador interno —`acc-cash` daba «0000»,
                    `acc-muaolt73-71xv` daba «7371»— y se pintaba con el
                    formato enmascarado que la gente lee como los cuatro
                    últimos dígitos de su tarjeta real. El modelo no guarda
                    ningún número de tarjeta.

                    Peor: el nombre del instrumento NO se mostraba en la cara,
                    así que sus dos tarjetas Scotiabank sólo se distinguían
                    por esos dígitos inventados. Ahora la cara dice el nombre,
                    que es lo que de verdad las identifica. */}
                <div className="money-card-name">{it.title}</div>
                <footer className="money-card-foot">
                  <div><span>{it.metrics[0].label}</span><strong>{it.metrics[0].value}</strong></div>
                  <div><span>{it.metrics[it.metrics.length - 1].label}</span><strong>{it.metrics[it.metrics.length - 1].value}</strong></div>
                </footer>
              </motion.article>
            );
          })}
          {items.length > 1 && (
            <div className="carousel-pips" aria-hidden="true">
              {items.map((it, i) => (
                <span key={it.key} className={`carousel-pip ${i === selectedIndex ? "on" : ""}`} />
              ))}
            </div>
          )}
        </motion.div>
        <button className="carousel-arrow down" aria-label={`Tarjeta siguiente: ${nextItem.title}`} disabled={items.length === 1} onClick={() => move(1)}>
          <IconContinue size={18} style={{ transform: horizontal ? "none" : "rotate(90deg)" }} aria-hidden="true" />
        </button>
        <span className="carousel-count" role="status" aria-live="polite" aria-atomic="true">
          <span aria-hidden="true">{selectedIndex + 1} / {items.length}</span>
          <span className="sr-only">{statusLabel}</span>
        </span>
      </div>

      {/* El índice del mazo (Inicio en escritorio, con vidrio): junto a la
          tarjeta, todo lo que hay en el mazo con su cifra, y un clic la trae al
          frente. Gonzalo, 2026-12-11: «me encanta su animación, pero se ve muy
          vacío al lado». Fuera del vidrio y en el teléfono no se muestra. */}
      {bare && items.length > 1 && (
        <ul className="carousel-index" aria-label="Todo lo del mazo">
          {items.map((it, i) => (
            <li key={it.key}>
              <button type="button" aria-current={i === selectedIndex ? "true" : undefined} onClick={() => setActive(i)}
                style={{ ["--card-hue" as keyof CSSProperties]: it.hue } as CSSProperties}>
                <span className="carousel-index-dot" aria-hidden="true" />
                <span className="carousel-index-name"><strong>{it.title}</strong><small>{it.metrics[0].label}</small></span>
                <span className="carousel-index-value">{it.metrics[0].value}</span>
              </button>
            </li>
          ))}
        </ul>
      )}

      {!bare && <div className="carousel-side">
        <div className="carousel-detail" style={{ ["--tile-hue" as keyof CSSProperties]: activeItem.hue } as CSSProperties}>
          <motion.div
            key={activeItem.key}
            className="carousel-detail-content"
            initial={reduced ? false : { opacity: 0, x: CAROUSEL_MOTION.detailOffset }}
            animate={{ opacity: 1, x: 0 }}
            transition={{ duration: MOTION_DURATION.panel, ease: EASE_OUT }}
          >
            <span className="eyebrow">{activeItem.kind} · {activeItem.title}</span>
            <div className="carousel-metrics">
              {activeItem.metrics.map((m) => (
                <div className="carousel-metric" key={m.label}><span>{m.label}</span><strong>{m.value}</strong></div>
              ))}
            </div>
          </motion.div>
        </div>

        <div className="carousel-health">
          <article className="health-tile" style={{ ["--tile-hue" as keyof CSSProperties]: "var(--color-data-outflow)" } as CSSProperties}>
            <span className="health-tile-label">SUBCATEGORÍA CON MÁS GASTO</span>
            <strong className="health-tile-value">{topCat?.name ?? "—"}</strong>
            <small className="health-tile-detail">{topCat ? `${currency.format(topCat.amount)} · ${totalSpend ? Math.round((topCat.amount / totalSpend) * 100) : 0}% del gasto` : "Sin gasto aún"}</small>
          </article>
          <article className="health-tile" style={{ ["--tile-hue" as keyof CSSProperties]: "var(--color-data-food)" } as CSSProperties}>
            <span className="health-tile-label">AHORRADO (CUENTAS DE AHORRO)</span>
            <strong className="health-tile-value">S/ <AnimatedNumber value={savingsMinor / 100} format={(n) => new Intl.NumberFormat("es-PE").format(Math.round(n))} /></strong>
            <small className="health-tile-detail">{shared ? "Suma de las cuentas de ahorro de la casa en soles" : "Suma de tus cuentas de ahorro en soles"}</small>
          </article>
        </div>
      </div>}
    </section>
  );
}
