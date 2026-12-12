import { describe, expect, it } from "vitest";
import { backupNudge } from "../deviceSafety";

const DAY = 86_400_000;
const now = Date.parse("2026-12-12T12:00:00Z");

describe("backupNudge", () => {
  it("no avisa con pocos movimientos", () => {
    expect(backupNudge({ now, movements: 3 })).toBeNull();
  });
  it("avisa si nunca hubo respaldo ni sincronización", () => {
    expect(backupNudge({ now, movements: 40 })).toMatch(/todavía no guardas un respaldo/);
  });
  it("una sincronización reciente basta", () => {
    expect(backupNudge({ now, movements: 40, lastSyncedAt: now - 2 * DAY })).toBeNull();
  });
  it("un respaldo viejo avisa con sus días", () => {
    expect(backupNudge({ now, movements: 40, lastBackupAt: now - 45 * DAY })).toMatch(/hace 45 días/);
  });
  it("un respaldo reciente no avisa", () => {
    expect(backupNudge({ now, movements: 40, lastBackupAt: now - 5 * DAY })).toBeNull();
  });
  it("«Luego» lo calla una semana", () => {
    expect(backupNudge({ now, movements: 40, dismissedAt: now - 3 * DAY })).toBeNull();
    expect(backupNudge({ now, movements: 40, dismissedAt: now - 8 * DAY })).not.toBeNull();
  });
});
