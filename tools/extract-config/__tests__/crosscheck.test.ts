import { readFileSync } from "node:fs";
import { dirname, join, resolve } from "node:path";
import { fileURLToPath } from "node:url";

import { beforeAll, describe, expect, it } from "vitest";

import {
  checkBranchDrift,
  compareGolden,
  hashConfigTree,
  normalizeConfigSource,
} from "../src/crosscheck.ts";
import { emitClientToml, emitCommonToml } from "../src/serialize-toml.ts";
import { fixtureLocator, loadSchemaInputs } from "../src/load-sources.ts";
import { buildSchema } from "../src/emit-schema.ts";
import { type BaseSchema } from "../src/types.ts";

const REPO_ROOT = resolve(dirname(fileURLToPath(import.meta.url)), "../../..");
const FIXTURE_ROOT = join(REPO_ROOT, "tools/extract-config/__fixtures__/2.7.0");
const GOLDEN_DIR = join(REPO_ROOT, "tools/fixtures/2.7.0");

describe("normalizeConfigSource", () => {
  it("ignores trailing whitespace and import-line differences", () => {
    const a = "import a.B;\nclass X {\n  int y = 1;   \n}\n";
    const b = "class X {\n  int y = 1;\n}\n\n\nimport c.D;\n";
    expect(normalizeConfigSource(a)).toBe(normalizeConfigSource(b));
  });

  it("preserves real config differences", () => {
    const a = "class X { int y = 1; }";
    const b = "class X { int y = 2; }";
    expect(normalizeConfigSource(a)).not.toBe(normalizeConfigSource(b));
  });
});

describe("cross-branch drift guard", () => {
  const tree = (body: string): Map<string, string> =>
    new Map([["Config.java", body]]);

  it("treats whitespace/import-only differences as identical", () => {
    const trees = new Map([
      ["1.21.11", tree("class C { int a = 1; }")],
      ["1.21.10", tree("import x.Y;\nclass C { int a = 1; }   ")],
    ]);
    expect(checkBranchDrift(trees).ok).toBe(true);
  });

  it("flags a real config divergence", () => {
    const trees = new Map([
      ["1.21.11", tree("class C { int a = 1; }")],
      ["1.20.1", tree("class C { int a = 999; }")],
    ]);
    expect(checkBranchDrift(trees).ok).toBe(false);
  });

  it("hashes a tree deterministically regardless of insertion order", () => {
    const t1 = new Map([
      ["a.java", "class A {}"],
      ["b.java", "class B {}"],
    ]);
    const t2 = new Map([
      ["b.java", "class B {}"],
      ["a.java", "class A {}"],
    ]);
    expect(hashConfigTree(t1)).toBe(hashConfigTree(t2));
  });
});

describe("compareGolden", () => {
  it("reports the first differing line", () => {
    const result = compareGolden("x", "a\nb\nc", "a\nB\nc");
    expect(result.ok).toBe(false);
    expect(result.message).toContain("line 2");
  });
});

describe("golden TOML emit", () => {
  let schema: BaseSchema;
  beforeAll(async () => {
    const inputs = await loadSchemaInputs(
      fixtureLocator(FIXTURE_ROOT, "2.7.0"),
    );
    schema = buildSchema(inputs);
  });

  it("re-emits the committed common golden", () => {
    const expected = readFileSync(
      join(GOLDEN_DIR, "discord_chat_mod-common.toml"),
      "utf8",
    );
    expect(compareGolden("common", emitCommonToml(schema), expected).ok).toBe(
      true,
    );
  });

  it("re-emits the committed client golden", () => {
    const expected = readFileSync(
      join(GOLDEN_DIR, "discord_chat_mod-client.toml"),
      "utf8",
    );
    expect(compareGolden("client", emitClientToml(schema), expected).ok).toBe(
      true,
    );
  });
});
