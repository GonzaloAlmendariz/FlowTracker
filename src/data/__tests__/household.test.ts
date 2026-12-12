// The shared-profile ledger: who put the money in, and whose spending it was.
// The identity that matters is that the net positions add to exactly zero — if they
// do not, the app is inventing or losing money between two people, which is the one
// error a household ledger may never make. The generated block at the bottom pins it
// the way invariants.test.ts pins the rest of the arithmetic.
import { describe, expect, it } from "vitest";
import { householdPlanShares, accountBalance, householdMedia, householdCommonAccountId, householdCashBoxId, householdCommonAccountId as commonId, householdContributions, householdMonth, householdPositions, houseIncomeNotice, householdSettlementCoverage, householdShares, totals } from "../selectors";
import type { Movement } from "../model";
import { account, emptyDoc, expense, income, ref, transfer } from "./helpers";

const ME = "profile-me";
const YOU = "profile-you";
const MEMBERS = [ME, YOU];
const base = { accounts: [account("a1", "PEN", 1_000_000)] };

describe("household month", () => {
  it("splits evenly when nobody declared a split, and states who is owed", () => {
    const doc = emptyDoc({ ...base, movements: [
      expense({ amountMinor: 20_000, date: "2026-07-05", accountId: "a1", paidBy: ME })
    ] });

    const month = householdMonth(doc, "2026-07", MEMBERS);

    expect(month.sharedMinor).toBe(20_000);
    expect(month.members).toEqual([
      { profileId: ME, paidMinor: 20_000, shareMinor: 10_000, netMinor: 10_000 },
      { profileId: YOU, paidMinor: 0, shareMinor: 10_000, netMinor: -10_000 }
    ]);
  });

  it("honours declared weights instead of dividing evenly", () => {
    const doc = emptyDoc({ ...base, movements: [
      expense({ amountMinor: 10_000, date: "2026-07-05", accountId: "a1", paidBy: YOU,
        split: { mode: "custom", shares: { [ME]: 70, [YOU]: 30 } } })
    ] });

    const month = householdMonth(doc, "2026-07", MEMBERS);

    expect(month.members.find((m) => m.profileId === ME)?.shareMinor).toBe(7_000);
    expect(month.members.find((m) => m.profileId === YOU)?.netMinor).toBe(7_000);
  });

  it("never loses a cent when the amount does not divide", () => {
    const doc = emptyDoc({ ...base, movements: [
      expense({ amountMinor: 10_001, date: "2026-07-05", accountId: "a1", paidBy: ME })
    ] });

    const month = householdMonth(doc, "2026-07", MEMBERS);
    const shares = month.members.map((m) => m.shareMinor);

    expect(shares).toEqual([5_001, 5_000]);
    expect(shares.reduce((a, b) => a + b, 0)).toBe(10_001);
  });

  it("reports an expense that does not say who paid instead of splitting it", () => {
    const doc = emptyDoc({ ...base, movements: [
      expense({ amountMinor: 30_000, date: "2026-07-05", accountId: "a1" })
    ] });

    const month = householdMonth(doc, "2026-07", MEMBERS);

    expect(month.unattributedMinor).toBe(30_000);
    expect(month.sharedMinor).toBe(0);
    expect(month.members.every((m) => m.netMinor === 0)).toBe(true);
  });

  // El alquiler sale de la cuenta común y nadie escribe `paidBy`: es el caso NORMAL
  // del modelo de plan y fondeo, no un dato que falte. Llamarlo «sin decir quién
  // pagó» presentaba un hueco donde no hay ninguno (visto con sus datos, 2026-09-20).
  it("separates what the joint account paid from what really has no payer", () => {
    const comun = { ...account("comun", "PEN", 1_000_000), holderProfileIds: MEMBERS };
    const mia = account("mia", "PEN", 500_000);
    const doc = emptyDoc({ accounts: [comun, mia], movements: [
      expense({ amountMinor: 150_000, date: "2026-07-05", accountId: "comun" }),
      expense({ amountMinor: 30_000, date: "2026-07-06", accountId: "mia" })
    ] });

    const month = householdMonth(doc, "2026-07", MEMBERS);

    expect(month.fromCommonMinor).toBe(150_000);
    expect(month.unattributedMinor).toBe(30_000);
    expect(month.sharedMinor).toBe(0);
  });

  it("treats a payer who is not a member as unattributed rather than guessing", () => {
    const doc = emptyDoc({ ...base, movements: [
      expense({ amountMinor: 30_000, date: "2026-07-05", accountId: "a1", paidBy: "profile-withdrawn" })
    ] });

    expect(householdMonth(doc, "2026-07", MEMBERS).unattributedMinor).toBe(30_000);
  });

  it("lets a refund give the money back to whoever received it", () => {
    const doc = emptyDoc({ ...base, movements: [
      expense({ id: "e1", amountMinor: 20_000, date: "2026-07-05", accountId: "a1", paidBy: ME }),
      expense({ amountMinor: 8_000, date: "2026-07-09", accountId: "a1", paidBy: ME, refundOf: "e1" })
    ] });

    const month = householdMonth(doc, "2026-07", MEMBERS);

    expect(month.sharedMinor).toBe(12_000);
    expect(month.members.find((m) => m.profileId === ME)?.netMinor).toBe(6_000);
  });

  it("stays inside one currency lane", () => {
    const doc = emptyDoc({
      accounts: [account("pen", "PEN", 100_000), account("usd", "USD", 100_000)],
      movements: [
        expense({ amountMinor: 20_000, date: "2026-07-05", accountId: "pen", paidBy: ME }),
        expense({ amountMinor: 50_000, date: "2026-07-06", accountId: "usd", paidBy: YOU })
      ]
    });

    expect(householdMonth(doc, "2026-07", MEMBERS).sharedMinor).toBe(20_000);
    expect(householdMonth(doc, "2026-07", MEMBERS, "USD").sharedMinor).toBe(50_000);
  });
});

// The band needs to know WHICH account the house uses, read from the data instead of
// configured again, so the two can never drift apart. The card half of this used to
// live here too; it went with the selectors that asked which card the house charges to,
// because a house does not have one — each member's cards stay in their own book
// (ADR-0009).
describe("household account resolution", () => {
  it("finds the account whose holders cover every member", () => {
    const doc = emptyDoc({ accounts: [
      { ...account("mia", "PEN", 0), holderProfileIds: [ME] },
      { ...account("comun", "PEN", 0), holderProfileIds: [ME, YOU] }
    ] });

    expect(householdCommonAccountId(doc, MEMBERS)).toBe("comun");
  });

  it("returns nothing when no single account is held by all of them", () => {
    const doc = emptyDoc({ accounts: [
      { ...account("mia", "PEN", 0), holderProfileIds: [ME] },
      { ...account("tuya", "PEN", 0), holderProfileIds: [YOU] }
    ] });

    expect(householdCommonAccountId(doc, MEMBERS)).toBeUndefined();
  });

});

// The leftover cent is not a rounding detail: whoever keeps getting it pays more, every
// month, forever. These pin that it goes to whoever the division shortchanged most, and
// that no member accumulates it systematically.
describe("household split fairness", () => {
  it("gives the leftover cent to the larger shortfall, not to whoever is listed first", () => {
    const doc = emptyDoc({ ...base, movements: [
      expense({ amountMinor: 10, date: "2026-07-05", accountId: "a1", paidBy: ME,
        split: { mode: "custom", shares: { [ME]: 1, [YOU]: 2 } } })
    ] });

    // exact shares are 3.33 and 6.67; the cent belongs to the .67, not to position 0
    expect(householdMonth(doc, "2026-07", MEMBERS).members.map((m) => m.shareMinor)).toEqual([3, 7]);
  });

  it("does not let one member absorb the rounding month after month", () => {
    const rng = (seed: number) => () => {
      seed |= 0;
      seed = (seed + 0x6d2b79f5) | 0;
      let t = Math.imul(seed ^ (seed >>> 15), 1 | seed);
      t = (t + Math.imul(t ^ (t >>> 7), 61 | t)) ^ t;
      return ((t ^ (t >>> 14)) >>> 0) / 4294967296;
    };
    const MINE = 186_900;
    let signedTotal = 0;
    for (let seed = 1; seed <= 100; seed += 1) {
      const random = rng(seed);
      const movements = Array.from({ length: 30 }, (_, index) => expense({
        id: `e${index}`,
        amountMinor: 1 + Math.floor(random() * 20_000),
        date: "2026-07-05",
        accountId: "a1",
        paidBy: ME,
        split: { mode: "custom", shares: { [ME]: MINE, [YOU]: 50_000 } }
      }));
      const month = householdMonth(emptyDoc({ ...base, movements }), "2026-07", MEMBERS);
      const mine = month.members.find((m) => m.profileId === ME)!.shareMinor;
      const fair = (month.sharedMinor * MINE) / (MINE + 50_000);
      signedTotal += mine - fair;
    }
    // Averaged over 100 months the bias must be under a cent; positional handout drifts
    // by roughly fifteen cents a month and would fail this by two orders of magnitude.
    expect(Math.abs(signedTotal / 100)).toBeLessThan(1);
  });
});

// The contribution leaves the private account for good: the joint account it lands in
// belongs to another profile's book, so from here the money is gone. Cash-out has to say
// so, or the month looks like it still has the biggest outflow of all sitting in it.
describe("a contribution counts as money leaving", () => {
  const withLeg = (to: { kind: "account"; id: string; profileId?: string }) => emptyDoc({
    accounts: [account("mia", "PEN", 500_000), account("otra-mia", "PEN", 0)],
    movements: [transfer({ amountMinor: 186_900, date: "2026-07-30", from: ref("account", "mia"), to })]
  });

  it("counts a leg pointing at another profile's account as cash out", () => {
    const doc = withLeg({ kind: "account", id: "acc-comun", profileId: "p-casa" });

    expect(totals(doc, "2026-07").cashOutMinor.PEN).toBe(186_900);
  });

  it("still does not count money moved between two accounts of your own", () => {
    const doc = withLeg({ kind: "account", id: "otra-mia" });

    expect(totals(doc, "2026-07").cashOutMinor.PEN ?? 0).toBe(0);
  });
});

// A contribution is what arrives from another profile. Income paid into the joint
// account is not one: somebody could simply be paid there, and calling that a
// contribution would credit them for money they never put in.
describe("household contributions", () => {
  const doc = (movements: Movement[]) => emptyDoc({ accounts: [account("comun", "PEN", 0)], movements });

  it("counts a leg arriving from a member's own profile", () => {
    const d = doc([
      { ...transfer({ amountMinor: 186_900, date: "2026-07-30", from: ref("account", "mia"), to: ref("account", "comun") }), from: { kind: "account", id: "mia", profileId: ME } } as Movement
    ]);

    expect(householdContributions(d, "2026-07", MEMBERS)).toMatchObject([{ profileId: ME, amountMinor: 186_900, accountId: "comun" }]);
  });

  it("does not count income paid into the joint account as a contribution", () => {
    const d = doc([income({ amountMinor: 50_000, date: "2026-07-30", accountId: "comun", sourceId: "s1" })]);

    expect(householdContributions(d, "2026-07", MEMBERS)).toEqual([]);
  });

  it("ignores a leg from somebody who is not a member", () => {
    const d = doc([
      { ...transfer({ amountMinor: 10_000, date: "2026-07-30", from: ref("account", "x"), to: ref("account", "comun") }), from: { kind: "account", id: "x", profileId: "p-ajeno" } } as Movement
    ]);

    expect(householdContributions(d, "2026-07", MEMBERS)).toEqual([]);
  });
});

// The cash box lists every member as a holder, exactly like the joint account does, so
// the two are one careless `.find` apart. These pin them apart.
describe("the cash box is not the joint account", () => {
  const caja = { ...account("caja", "PEN", 0), liquidity: "caja" as const, holderProfileIds: MEMBERS };
  const comun = { ...account("comun", "PEN", 0), holderProfileIds: MEMBERS };

  it("never picks the cash box as the joint account, whichever comes first", () => {
    expect(commonId(emptyDoc({ accounts: [caja, comun] }), MEMBERS)).toBe("comun");
    expect(commonId(emptyDoc({ accounts: [comun, caja] }), MEMBERS)).toBe("comun");
  });

  it("finds the cash box by its liquidity, not by its name", () => {
    expect(householdCashBoxId(emptyDoc({ accounts: [comun, caja] }))).toBe("caja");
    expect(householdCashBoxId(emptyDoc({ accounts: [comun] }))).toBeUndefined();
  });

  it("does not count money replenishing the cash box as a contribution", () => {
    const d = emptyDoc({ accounts: [caja, comun], movements: [
      { ...transfer({ amountMinor: 30_000, date: "2026-07-10", from: ref("account", "x"), to: ref("account", "caja") }), from: { kind: "account", id: ME, profileId: ME } } as Movement,
      { ...transfer({ amountMinor: 50_000, date: "2026-07-30", from: ref("account", "y"), to: ref("account", "comun") }), from: { kind: "account", id: ME, profileId: ME } } as Movement
    ] });

    expect(householdContributions(d, "2026-07", MEMBERS)).toMatchObject([{ accountId: "comun", amountMinor: 50_000 }]);
  });
});

// Their real agreement: «Renzo pone 500 y yo el resto». That is a rule about the MONTH,
// not about each purchase, and applying it purchase by purchase is what made the cents
// drift. The cap is a CEILING, not a quota — he asked for it «por si alguno no puede
// más», which is protection, so a cheap month must never charge somebody their cap.
describe("household split by percentage (Gonzalo, 2026-12-12: «yo pago como el 60 %»)", () => {
  it("charges each member their declared share of the cycle", () => {
    const shares = householdShares(270_000, MEMBERS, [{ profileId: ME, sharePercent: 60 }, { profileId: YOU, sharePercent: 40 }]);

    expect(shares.get(ME)).toBe(162_000);
    expect(shares.get(YOU)).toBe(108_000);
  });

  it("gives whoever declared nothing what is left up to 100", () => {
    const shares = householdShares(270_000, MEMBERS, [{ profileId: ME, sharePercent: 60 }]);

    expect(shares.get(ME)).toBe(162_000);
    expect(shares.get(YOU)).toBe(108_000);
  });

  it("never loses a cent when the percentages do not add up to 100", () => {
    const shares = householdShares(100_001, MEMBERS, [{ profileId: ME, sharePercent: 50 }, { profileId: YOU, sharePercent: 30 }]);

    expect((shares.get(ME) ?? 0) + (shares.get(YOU) ?? 0)).toBe(100_001);
    expect(shares.get(ME)).toBe(62_501);
  });

  it("still treats a cap as a ceiling over the percentage", () => {
    const shares = householdShares(300_000, MEMBERS, [{ profileId: ME, sharePercent: 60 }, { profileId: YOU, capMinor: 100_000 }]);

    expect(shares.get(YOU)).toBe(100_000);
    expect(shares.get(ME)).toBe(200_000);
  });

  it("splits evenly when someone takes 100 % but is capped", () => {
    const shares = householdShares(300_000, MEMBERS, [{ profileId: ME, sharePercent: 100, capMinor: 200_000 }]);

    expect(shares.get(ME)).toBe(200_000);
    expect(shares.get(YOU)).toBe(100_000);
  });
});

describe("partidas con reparto propio (Gonzalo, 2026-12-12: «una cuota puede ser 50-50»)", () => {
  const plan = (lines: object[]) => ({ plannedMinor: lines.reduce((s: number, l) => s + (l as { plannedMinor: number }).plannedMinor, 0), lines } as never);
  const rule = [{ profileId: ME, sharePercent: 60 }];

  it("la cama 50-50 y el resto con el 60-40 general", () => {
    const shares = householdPlanShares(plan([
      { label: "Alquiler", plannedMinor: 200_000, included: true },
      { label: "Cama", plannedMinor: 30_000, included: true, kind: "cuota", split: { mode: "even" } }
    ]), 230_000, MEMBERS, rule);

    expect(shares.get(ME)).toBe(135_000);
    expect(shares.get(YOU)).toBe(95_000);
  });

  it("un reparto personalizado usa sus pesos y no pierde céntimos", () => {
    const shares = householdPlanShares(plan([
      { label: "Gata", plannedMinor: 10_001, included: true, split: { mode: "custom", shares: { [ME]: 70, [YOU]: 30 } } }
    ]), 10_001, MEMBERS, rule);

    expect((shares.get(ME) ?? 0) + (shares.get(YOU) ?? 0)).toBe(10_001);
    expect(shares.get(ME)).toBe(7_001);
  });

  it("una partida apagada no reparte nada", () => {
    const shares = householdPlanShares(plan([
      { label: "Alquiler", plannedMinor: 100_000, included: true },
      { label: "Cama", plannedMinor: 0, included: false, split: { mode: "even" } }
    ]), 100_000, MEMBERS, rule);

    expect(shares.get(ME)).toBe(60_000);
  });
});

describe("household split rule with an optional cap", () => {
  const rule = [{ profileId: YOU, capMinor: 50_000 }];

  it("charges the cap when the even share is above it: their real month, exactly", () => {
    const shares = householdShares(236_900, MEMBERS, rule);

    expect(shares.get(YOU)).toBe(50_000);
    expect(shares.get(ME)).toBe(186_900);
  });

  it("charges only the even share when the month is cheap: a ceiling, not a quota", () => {
    const shares = householdShares(80_000, MEMBERS, rule);

    expect(shares.get(YOU)).toBe(40_000);
    expect(shares.get(ME)).toBe(40_000);
  });

  it("divides evenly when nobody set a cap", () => {
    expect(householdShares(10_000, MEMBERS)).toEqual(new Map([[ME, 5_000], [YOU, 5_000]]));
  });

  it("frees one member at a time, because capping one raises what the others owe", () => {
    // Even would be 1000 each, so only C is capped at first; that lifts the rest to
    // 1250 each, which now pushes B over its own 1200 cap. One pass would miss it.
    const three = ["a", "b", "c"];
    const shares = householdShares(300_000, three, [{ profileId: "b", capMinor: 120_000 }, { profileId: "c", capMinor: 50_000 }]);

    expect(shares.get("c")).toBe(50_000);
    expect(shares.get("b")).toBe(120_000);
    expect(shares.get("a")).toBe(130_000);
  });

  it("never drops money when every cap together falls short", () => {
    const shares = householdShares(300_000, MEMBERS, [{ profileId: ME, capMinor: 10_000 }, { profileId: YOU, capMinor: 10_000 }]);

    expect((shares.get(ME) ?? 0) + (shares.get(YOU) ?? 0)).toBe(300_000);
  });

  it("applies the rule to the month, so an expense with its own split still wins", () => {
    const doc = emptyDoc({
      accounts: [account("a1", "PEN", 1_000_000)],
      preferences: { ...emptyDoc().preferences, householdSplitRule: rule },
      movements: [
        expense({ amountMinor: 200_000, date: "2026-07-05", accountId: "a1", paidBy: ME }),
        expense({ amountMinor: 36_900, date: "2026-07-06", accountId: "a1", paidBy: ME }),
        expense({ amountMinor: 10_000, date: "2026-07-07", accountId: "a1", paidBy: ME,
          split: { mode: "custom", shares: { [ME]: 10_000, [YOU]: 0 } } })
      ]
    });

    const month = householdMonth(doc, "2026-07", MEMBERS);

    // 236_900 under the rule → 50_000 for YOU; the 10_000 with its own split is all ME.
    expect(month.members.find((m) => m.profileId === YOU)?.shareMinor).toBe(50_000);
    expect(month.members.find((m) => m.profileId === ME)?.shareMinor).toBe(196_900);
    expect(month.members.reduce((sum, m) => sum + m.netMinor, 0)).toBe(0);
  });
});

// The accounting identity of a shared book, and the strongest claim in this whole
// design: what the house holds is exactly what it owes its members, or is owed by them.
//   Σ positions === joint account balance + cash box balance   (and the box is 0)
// If this ever breaks, money is being invented or lost between two people.
describe("household positions close against the money the house holds", () => {
  const caja = { ...account("caja", "PEN", 0), liquidity: "caja" as const, holderProfileIds: MEMBERS };
  const comun = { ...account("comun", "PEN", 0), holderProfileIds: MEMBERS };
  const fromMember = (id: string) => ({ kind: "account" as const, id, profileId: id });

  const rng = (seed: number) => () => {
    seed |= 0; seed = (seed + 0x6d2b79f5) | 0;
    let t = Math.imul(seed ^ (seed >>> 15), 1 | seed);
    t = (t + Math.imul(t ^ (t >>> 7), 61 | t)) ^ t;
    return ((t ^ (t >>> 14)) >>> 0) / 4294967296;
  };

  it("closes over generated runs of advances, contributions, house payments and settlements", () => {
    for (let seed = 1; seed <= 150; seed += 1) {
      const random = rng(seed);
      const movements: Movement[] = [];
      for (let i = 0; i < 1 + Math.floor(random() * 10); i += 1) {
        const who = MEMBERS[Math.floor(random() * MEMBERS.length)];
        const amountMinor = 1 + Math.floor(random() * 90_000);
        const date = `2026-07-${String(1 + Math.floor(random() * 27)).padStart(2, "0")}`;
        const roll = random();
        if (roll < 0.4) {
          // an advance: the expense against the box, plus the leg that refills it
          movements.push(expense({ id: `a${i}`, amountMinor, date, accountId: "caja", paidBy: who }));
          movements.push({ ...transfer({ id: `r${i}`, amountMinor, date, from: ref("account", "x"), to: ref("account", "caja") }), from: fromMember(who) } as Movement);
        } else if (roll < 0.65) {
          movements.push({ ...transfer({ id: `c${i}`, amountMinor, date, from: ref("account", "x"), to: ref("account", "comun") }), from: fromMember(who) } as Movement);
        } else if (roll < 0.78) {
          movements.push(expense({ id: `h${i}`, amountMinor, date, accountId: "comun" }));
        } else if (roll < 0.85) {
          // money the house receives on its own: it still belongs to the members
          movements.push(income({ id: `i${i}`, amountMinor, date, accountId: "comun", sourceId: "s1" }));
        } else {
          movements.push({ ...transfer({ id: `s${i}`, amountMinor, date, from: ref("account", "comun"), to: ref("account", "z") }), to: { kind: "account", id: who, profileId: who } } as Movement);
        }
      }
      const doc = emptyDoc({ accounts: [caja, comun], movements });

      const positions = householdPositions(doc, MEMBERS).reduce((sum, p) => sum + p.positionMinor, 0);
      const held = accountBalance(doc, "comun") + accountBalance(doc, "caja");

      expect({ seed, positions }).toEqual({ seed, positions: held });
      expect({ seed, caja: accountBalance(doc, "caja") }).toEqual({ seed, caja: 0 });
    }
  });

  it("con un corte, lo anterior no cuenta y la identidad cierra contra lo que había la víspera", () => {
    for (let seed = 1; seed <= 150; seed += 1) {
      const random = rng(seed);
      const movements: Movement[] = [];
      for (let i = 0; i < 2 + Math.floor(random() * 14); i += 1) {
        const who = MEMBERS[Math.floor(random() * MEMBERS.length)];
        const amountMinor = 1 + Math.floor(random() * 90_000);
        const date = `2026-${random() < 0.5 ? "09" : "10"}-${String(1 + Math.floor(random() * 27)).padStart(2, "0")}`;
        const roll = random();
        if (roll < 0.4) {
          movements.push(expense({ id: `a${i}`, amountMinor, date, accountId: "caja", paidBy: who }));
          movements.push({ ...transfer({ id: `r${i}`, amountMinor, date, from: ref("account", "x"), to: ref("account", "caja") }), from: fromMember(who) } as Movement);
        } else if (roll < 0.7) {
          movements.push({ ...transfer({ id: `c${i}`, amountMinor, date, from: ref("account", "x"), to: ref("account", "comun") }), from: fromMember(who) } as Movement);
        } else if (roll < 0.9) {
          movements.push(expense({ id: `h${i}`, amountMinor, date, accountId: "comun" }));
        } else {
          movements.push({ ...transfer({ id: `s${i}`, amountMinor, date, from: ref("account", "comun"), to: ref("account", "z") }), to: { kind: "account", id: who, profileId: who } } as Movement);
        }
      }
      const base = emptyDoc({ accounts: [caja, comun], movements });
      const doc = { ...base, preferences: { ...base.preferences, householdFreshStartOn: "2026-10-01" } };

      const positions = householdPositions(doc, MEMBERS).reduce((sum, p) => sum + p.positionMinor, 0);
      const held = accountBalance(doc, "comun") + accountBalance(doc, "caja");
      const eve = accountBalance(doc, "comun", "2026-09-30") + accountBalance(doc, "caja", "2026-09-30");

      expect({ seed, positions }).toEqual({ seed, positions: held - eve });
    }
  });

  it("al cortar, nadie le debe nada a nadie hasta el primer movimiento nuevo", () => {
    const base = emptyDoc({ accounts: [caja, comun], movements: [
      expense({ id: "e1", amountMinor: 50_000, date: "2026-09-05", accountId: "caja", paidBy: ME }),
      { ...transfer({ id: "r1", amountMinor: 50_000, date: "2026-09-05", from: ref("account", "x"), to: ref("account", "caja") }), from: fromMember(ME) } as Movement
    ] });
    const doc = { ...base, preferences: { ...base.preferences, householdFreshStartOn: "2026-11-30" } };

    expect(householdPositions(base, MEMBERS).map((p) => p.positionMinor)).toEqual([25_000, -25_000]);
    expect(householdPositions(doc, MEMBERS).map((p) => p.positionMinor)).toEqual([0, 0]);
  });

  it("says the house is short by the exact gap, counting cash and Yape the same as a card", () => {
    const doc = emptyDoc({ accounts: [caja, comun], movements: [
      expense({ id: "e1", amountMinor: 200_000, date: "2026-07-05", accountId: "caja", paidBy: ME }),
      { ...transfer({ id: "r1", amountMinor: 200_000, date: "2026-07-05", from: ref("account", "x"), to: ref("account", "caja") }), from: fromMember(ME) } as Movement,
      { ...transfer({ id: "c1", amountMinor: 60_000, date: "2026-07-30", from: ref("account", "y"), to: ref("account", "comun") }), from: fromMember(YOU) } as Movement
    ] });

    // ME fronted 200_000, owes 100_000 → the house owes them 100_000; it holds 60_000.
    expect(householdSettlementCoverage(doc, MEMBERS)).toMatchObject({
      owedMinor: 100_000, availableMinor: 60_000, shortfallMinor: 40_000, covered: false
    });
  });
});

// Same technique as invariants.test.ts: a reproducible PRNG builds hundreds of
// random-but-deterministic households, and the identity is asserted on all of them.
const rng = (seed: number) => () => {
  seed |= 0;
  seed = (seed + 0x6d2b79f5) | 0;
  let t = Math.imul(seed ^ (seed >>> 15), 1 | seed);
  t = (t + Math.imul(t ^ (t >>> 7), 61 | t)) ^ t;
  return ((t ^ (t >>> 14)) >>> 0) / 4294967296;
};

describe("household invariants over generated scenarios", () => {
  it("net positions always add to exactly zero, and shares always add to what was shared", () => {
    for (let seed = 1; seed <= 200; seed += 1) {
      const random = rng(seed);
      const people = Array.from({ length: 2 + Math.floor(random() * 3) }, (_, i) => `p${i}`);
      const movements = Array.from({ length: 1 + Math.floor(random() * 8) }, (_, i) => {
        const payer = people[Math.floor(random() * people.length)];
        const custom = random() < 0.5;
        return expense({
          id: `e${i}`,
          amountMinor: 1 + Math.floor(random() * 500_000),
          date: `2026-07-${String(1 + Math.floor(random() * 27)).padStart(2, "0")}`,
          accountId: "a1",
          paidBy: random() < 0.85 ? payer : undefined,
          split: custom
            ? { mode: "custom" as const, shares: Object.fromEntries(people.map((id) => [id, Math.floor(random() * 5)])) }
            : { mode: "even" as const }
        });
      });

      const month = householdMonth(emptyDoc({ ...base, movements }), "2026-07", people);
      const net = month.members.reduce((sum, m) => sum + m.netMinor, 0);
      const shared = month.members.reduce((sum, m) => sum + m.shareMinor, 0);

      expect({ seed, net }).toEqual({ seed, net: 0 });
      expect({ seed, shared }).toEqual({ seed, shared: month.sharedMinor });
    }
  });
});

// The one silent failure left. A contribution recorded as ordinary income into the
// joint account lowers what everybody has to put in — possibly to zero — and the screen
// then says, calmly and wrongly, that nobody owes anything.
describe("income landing in the house", () => {
  const comun = { ...account("comun", "PEN", 0), holderProfileIds: MEMBERS };

  it("names it, with its amount, so somebody can decide", () => {
    const doc = emptyDoc({ accounts: [comun], movements: [
      income({ id: "i1", amountMinor: 186_900, date: "2026-07-30", accountId: "comun", sourceId: "s1" })
    ] });

    expect(houseIncomeNotice(doc, "2026-07")).toMatchObject({ amountMinor: 186_900, count: 1, movementIds: ["i1"] });
  });

  it("says nothing when the month has none", () => {
    expect(houseIncomeNotice(emptyDoc({ accounts: [comun] }), "2026-07")).toMatchObject({ amountMinor: 0, count: 0 });
  });

  it("shows why it matters: the same sol written as income drops everybody's share to zero", () => {
    const spent = [expense({ amountMinor: 100_000, date: "2026-07-05", accountId: "comun" })];
    const asIncome = emptyDoc({ accounts: [comun], movements: [
      ...spent, income({ amountMinor: 100_000, date: "2026-07-30", accountId: "comun", sourceId: "s1" })
    ] });
    const asContribution = emptyDoc({ accounts: [comun], movements: [
      ...spent,
      { ...transfer({ amountMinor: 100_000, date: "2026-07-30", from: ref("account", "x"), to: ref("account", "comun") }),
        from: { kind: "account", id: ME, profileId: ME } } as Movement
    ] });

    // Written as income the house "cost" nothing, so nobody owes anything.
    expect(householdPositions(asIncome, MEMBERS).every((p) => p.shareMinor === 0)).toBe(true);
    // Written as the contribution it was, each still owes their half.
    expect(householdPositions(asContribution, MEMBERS).map((p) => p.shareMinor)).toEqual([50_000, 50_000]);
    expect(houseIncomeNotice(asIncome, "2026-07").amountMinor).toBe(100_000);
  });
});

// ADR-0005 Enmienda 1 (2026-09-19). La casa puede nombrar el MEDIO con el que se pagó
// algo suyo y de quién era — nunca su saldo. Es la pregunta de fin de mes: qué tarjeta
// hay que pagar con el fondo común, y a quién le vuelve esa plata.
describe("con qué se pagó lo de la casa", () => {
  // `expense()` builds a fixed shape and drops anything it does not know, so the new
  // field is attached afterwards rather than passed in.
  const paid = (amountMinor: number, owner: string, label: string, kind: "card" | "wallet" | "account" | "cash" = "card", over = {}) => ({
    ...expense({ amountMinor, date: "2026-07-05", accountId: "caja", paidBy: owner, ...over }),
    paidWith: { ownerProfileId: owner, label, kind }
  } as Movement);
  const casa = (movements: Movement[]) => emptyDoc({ accounts: [account("caja", "PEN", 0)], movements });

  it("agrupa por medio y dice de quién es", () => {
    const doc = casa([
      paid(150_000, ME, "Visa"),
      paid(32_000, ME, "Visa"),
      paid(28_000, YOU, "Yape", "wallet")
    ]);

    const media = householdMedia(doc, "2026-07", MEMBERS);

    expect(media.map((m) => [m.label, m.ownerProfileId, m.amountMinor, m.count]))
      .toEqual([["Visa", ME, 182_000, 2], ["Yape", YOU, 28_000, 1]]);
  });

  it("no confunde dos medios con el mismo nombre de personas distintas", () => {
    const doc = casa([paid(50_000, ME, "Visa"), paid(70_000, YOU, "Visa")]);

    const media = householdMedia(doc, "2026-07", MEMBERS);

    // Las dos se llaman Visa y son tarjetas distintas: pagarlas es pagar a dos personas.
    expect(media).toHaveLength(2);
    expect(media.map((m) => m.ownerProfileId).sort()).toEqual([ME, YOU].sort());
  });

  it("deja fuera el gasto que no nombra medio, en vez de inventarle uno", () => {
    const doc = casa([
      paid(50_000, ME, "Visa"),
      expense({ amountMinor: 90_000, date: "2026-07-06", accountId: "caja", paidBy: YOU })
    ]);

    // Nombrar el medio es OPCIONAL por el ADR: su ausencia es una decisión de alguien,
    // no un hueco que rellenar con «desconocido».
    expect(householdMedia(doc, "2026-07", MEMBERS).map((m) => m.label)).toEqual(["Visa"]);
  });

  it("resta una devolución del medio con el que se pagó", () => {
    const doc = casa([
      paid(150_000, ME, "Visa"),
      paid(20_000, ME, "Visa", "card", { refundOf: "algo", date: "2026-07-20" })
    ]);

    expect(householdMedia(doc, "2026-07", MEMBERS)[0]!.amountMinor).toBe(130_000);
  });

  it("ignora un medio de alguien que no es de la casa", () => {
    const doc = casa([paid(50_000, ME, "Visa"), paid(80_000, "un-tercero", "Amex")]);

    expect(householdMedia(doc, "2026-07", MEMBERS).map((m) => m.label)).toEqual(["Visa"]);
  });

  it("no mira otros meses", () => {
    const doc = casa([paid(50_000, ME, "Visa"), paid(90_000, ME, "Visa", "card", { date: "2026-08-03" })]);

    expect(householdMedia(doc, "2026-07", MEMBERS)[0]!.amountMinor).toBe(50_000);
  });
});

/* Gonzalo abrió «Cuenta mancomunada» cuando era el único integrante; Renzo
 * entró después con la invitación. La única cuenta de la casa sigue siendo la
 * común: si no, el primer aporte de Renzo no tenía a dónde ir. */
describe("householdCommonAccountId — quien entra después", () => {
  it("la única cuenta de la casa es la común aunque el recién llegado no figure como titular", () => {
    const doc = emptyDoc({ accounts: [{ ...account("comun", "PEN", 0), holderProfileIds: [ME] }] });
    expect(householdCommonAccountId(doc, MEMBERS)).toBe("comun");
  });
});
