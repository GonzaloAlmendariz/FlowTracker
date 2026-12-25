/* Quien sale de la casa deja de ver y de registrar, pero sus registros y su parte
   siguen contando. Sin este aviso, quien la administra no se enteraba. */
import { useEffect, useSyncExternalStore } from "react";
import { account } from "../account/controller";
import { peopleWithoutAccess } from "../account/session";
import { useStore } from "../state/useStore";
import { keepDepartures, markDepartureSeen, useDeparturesSeen } from "../lib/departuresSeen";

export function HouseDepartures({ houseId }: { /** Solo los de esta casa; sin él, los de todas. */ houseId?: string }) {
  const { registry } = useStore();
  const houses = useSyncExternalStore(account.subscribe, account.getSnapshot, account.getSnapshot).houses;
  const seen = useDeparturesSeen();
  const out = peopleWithoutAccess(registry, houses).map((entry) => ({ ...entry, key: `${entry.house.id}:${entry.person.id}` }));
  const keys = out.map((entry) => entry.key).join("|");
  useEffect(() => { if (houses) keepDepartures(keys.split("|")); }, [houses, keys]);
  return (
    <>
      {out.filter((entry) => !seen.includes(entry.key) && (!houseId || entry.house.id === houseId)).map(({ key, house, person }) => (
        <section key={key} className="por-anotar-aviso" aria-label="Integrante sin acceso">
          <p><strong>{person.name.trim() || "Integrante"} ya no tiene acceso a {house.name}</strong><span>Sus registros se conservan y su parte del depósito se sigue calculando.</span></p>
          <button type="button" className="button-secondary" onClick={() => markDepartureSeen(key)}>Entendido</button>
        </section>
      ))}
    </>
  );
}
