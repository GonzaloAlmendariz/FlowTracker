import { describe, expect, it } from "vitest";
import { seedDocument } from "../../../data/model";
import type { PersonalPairingBundle } from "../types";
import {
  createPairingLink,
  decodePairingBundle,
  defaultRelayUrl,
  encodePairingBundle,
  pairingTokenFromHash,
  projectPhoneDocument,
  resolveRelayUrl
} from "../pure";

const bundle: PersonalPairingBundle = {
  protocol: 1,
  relayUrl: "https://flowtracker.example",
  logicalProfileId: "profile-personal",
  profileName: "Personal",
  personId: "person_1234567890123456",
  phoneDeviceId: "device_1234567890123456",
  capabilities: {
    workspaceId: "workspace_123456789012",
    readToken: "r".repeat(43),
    writeToken: "w".repeat(43),
    adminToken: "a".repeat(43),
    capabilityEpoch: 1,
    currentKeyVersion: 1
  },
  rawWorkspaceKey: "k".repeat(43),
  signingPrivateJwk: { kty: "EC", crv: "P-256", d: "private", x: "x", y: "y" },
  signingPublicJwks: { device_1234567890123456: { kty: "EC", crv: "P-256", x: "x", y: "y" } },
  directory: { people: [], devices: [], workspaces: [] },
  deviceRoles: { device_1234567890123456: "phone-capture" }
};

describe("personal mobile pairing", () => {
  it("round-trips the compressed private fragment payload without putting it in a query string", async () => {
    const token = await encodePairingBundle(bundle);
    expect(token).toMatch(/^[A-Za-z0-9_-]+$/);
    expect(token.startsWith("z")).toBe(true);
    expect(pairingTokenFromHash(`#captura/pair/${token}`)).toBe(token);
    expect(await decodePairingBundle(token)).toEqual(bundle);
    expect(pairingTokenFromHash(`?pair=${token}`)).toBeNull();
  });

  it("rejects malformed or incomplete pairing material", async () => {
    await expect(decodePairingBundle("not-json")).rejects.toThrow(/no es válido/);
    const incomplete = await encodePairingBundle({ protocol: 1 } as PersonalPairingBundle);
    await expect(decodePairingBundle(incomplete)).rejects.toThrow(/incompleto/);
  });

  it("continues to read legacy uncompressed private fragments", async () => {
    const legacy = btoa(JSON.stringify(bundle))
      .replace(/\+/g, "-")
      .replace(/\//g, "_")
      .replace(/=+$/g, "");
    expect(await decodePairingBundle(legacy)).toEqual(bundle);
  });

  it("builds a phone-safe HTTPS link from the relay instead of the Electron scheme", () => {
    expect(createPairingLink("https://flowtracker.example", "private-token")).toBe(
      "https://flowtracker.example/#captura/pair/private-token"
    );
  });
});

describe("personal relay URL policy", () => {
  const web = {
    pageOrigin: "https://flowtracker.example",
    pageHref: "https://flowtracker.example/ajustes",
    desktop: false,
    configuredSyncOrigin: ""
  };
  const desktop = {
    pageOrigin: "flowtracker://app",
    pageHref: "flowtracker://app/index.html",
    desktop: true,
    configuredSyncOrigin: "https://flowtracker.example"
  };

  it("keeps the web build same-origin", () => {
    expect(defaultRelayUrl(web)).toBe(web.pageOrigin);
    expect(resolveRelayUrl("", web)).toBe(web.pageOrigin);
    expect(() => resolveRelayUrl("https://otro.example", web)).toThrow(/mismo origen/);
  });

  it("allows Electron to use only its exact compiled relay", () => {
    expect(defaultRelayUrl(desktop)).toBe(desktop.configuredSyncOrigin);
    expect(resolveRelayUrl("https://flowtracker.example/path", desktop)).toBe(desktop.configuredSyncOrigin);
    expect(() => resolveRelayUrl("https://otro.example", desktop)).toThrow(/solo puede conectarse/);
  });

  it("fails closed when an Electron build has no relay configuration", () => {
    expect(() => resolveRelayUrl("", { ...desktop, configuredSyncOrigin: "" })).toThrow(/no tiene configurado/);
  });

  it("permits explicit localhost HTTP only for development", () => {
    const localDesktop = { ...desktop, configuredSyncOrigin: "http://127.0.0.1:8787" };
    expect(resolveRelayUrl("http://127.0.0.1:8787", localDesktop)).toBe("http://127.0.0.1:8787");
    expect(() => resolveRelayUrl("http://relay.example", desktop)).toThrow(/HTTPS/);
  });
});

describe("phone authority projection", () => {
  it("accepts movement changes while preserving every desktop-owned collection", () => {
    const local = seedDocument("profile-local", 100, "2026-07-20");
    const phone = seedDocument("profile-remote", 200, "2026-07-20");
    phone.movements = [{ ...phone.movements[0], note: "Desde teléfono", updatedAt: 300 }];
    phone.accounts = [];
    phone.categories = [];
    phone.preferences = { ...phone.preferences, compact: !local.preferences.compact, updatedAt: 400 };

    const projected = projectPhoneDocument(local, phone);
    expect(projected.movements).toEqual(phone.movements);
    expect(projected.accounts).toEqual(local.accounts);
    expect(projected.categories).toEqual(local.categories);
    expect(projected.preferences).toEqual(local.preferences);
    expect(projected.profileId).toBe(local.profileId);
  });
});
