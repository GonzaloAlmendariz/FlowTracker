import { readFileSync } from "node:fs";
import { describe, expect, it } from "vitest";
import { parseJsonc, problemasDeLaConfig } from "../check-wrangler-config.mjs";

const plantilla = readFileSync(new URL("../../worker/wrangler.example.jsonc", import.meta.url), "utf8");
const lista = plantilla.replace("REPLACE_WITH_D1_DATABASE_ID", "0f1e2d3c-aaaa-bbbb-cccc-1234567890ab");

describe("la config que el deploy publica", () => {
  it("la plantilla con un database_id real está lista", () => {
    expect(problemasDeLaConfig(lista)).toEqual([]);
  });

  it("sin cron, la limpieza diaria no corre: se detiene antes de publicar", () => {
    const sinCron = JSON.stringify({ ...parseJsonc(lista), triggers: undefined });
    expect(problemasDeLaConfig(sinCron).join()).toMatch(/crons/);
  });

  it("sin la base D1, o con el id de la plantilla, o sin carpeta de migraciones, también", () => {
    const base = parseJsonc(lista);
    expect(problemasDeLaConfig(JSON.stringify({ ...base, d1_databases: [] })).join()).toMatch(/SYNC_DB/);
    expect(problemasDeLaConfig(plantilla).join()).toMatch(/plantilla/);
    const sinMigraciones = { ...base, d1_databases: [{ ...base.d1_databases[0], migrations_dir: undefined }] };
    expect(problemasDeLaConfig(JSON.stringify(sinMigraciones)).join()).toMatch(/migrations_dir/);
  });

  it("lee JSONC: comentarios y comas finales, sin tocar lo que va dentro de una cadena", () => {
    const texto = `{
      // el nombre
      "name": "a//b", /* un comentario */ "url": "https://x.pe/*",
      "list": [1, 2,],
    }`;
    expect(parseJsonc(texto)).toEqual({ name: "a//b", url: "https://x.pe/*", list: [1, 2] });
  });

  it("un texto ilegible se dice, no revienta", () => {
    expect(problemasDeLaConfig("{ roto").join()).toMatch(/no se puede leer/);
  });
});
