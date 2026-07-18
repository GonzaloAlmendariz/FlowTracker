import { describe, expect, it } from "vitest";
import { MemoryAdapter, Repository } from "../repository";
import { bootstrap } from "../migrate";
import { V1_KEYS } from "../model";

const NOW = 1_700_000_000_000;

describe("best-effort import with quarantine", () => {
  it("maps good rows to movements and quarantines bad ones (never drops silently)", () => {
    const adapter = new MemoryAdapter();
    adapter.write(
      V1_KEYS.transactions,
      JSON.stringify([
        { id: "t1", description: "Mercado", amount: 45.5, type: "expense", behavior: "flexible", categoryId: "food", date: "2026-07-10" },
        { id: "t2", description: "Sueldo", amount: 3000, type: "income", categoryId: "income", date: "2026-07-01" },
        { id: "bad1", description: "Monto roto", amount: -5, type: "expense", categoryId: "food", date: "2026-07-05" },
        { id: "bad2", amount: 10, type: "mystery", date: "2026-07-05" }
      ])
    );
    const boot = bootstrap(new Repository(adapter), NOW, "2026-07-18");

    expect(boot.migratedFromV1).toBe(true);
    expect(boot.document.movements).toHaveLength(2);
    expect(boot.quarantine).toHaveLength(2);

    const expenseMov = boot.document.movements.find((m) => m.kind === "expense");
    expect(expenseMov?.amountMinor).toBe(4550); // 45.5 → céntimos
  });

  it("seeds a fresh profile when no prior data exists", () => {
    const boot = bootstrap(new Repository(new MemoryAdapter()), NOW, "2026-07-18");
    expect(boot.migratedFromV1).toBe(false);
    expect(boot.quarantine).toHaveLength(0);
    expect(boot.document.accounts.length).toBeGreaterThan(0);
  });
});
