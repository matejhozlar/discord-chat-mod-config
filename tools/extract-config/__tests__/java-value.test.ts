import { describe, expect, it } from "vitest";

import { parseJava } from "../src/tree-sitter.ts";
import { classDeclarations } from "../src/parse-defaults.ts";
import { evalExpr, processTextBlock } from "../src/java-value.ts";
import { type JavaValue } from "../src/types.ts";

async function evalConst(
  declaration: string,
  symbols: Map<string, JavaValue> = new Map(),
): Promise<JavaValue> {
  const root = await parseJava(`public class T { ${declaration} }`);
  const decl = classDeclarations(root)[0];
  if (!decl?.valueNode) throw new Error("no initializer parsed");
  return evalExpr(decl.valueNode, symbols);
}

describe("java-value evaluator", () => {
  it("parses literals", async () => {
    expect(await evalConst('static final String A = "hi";')).toEqual({
      kind: "string",
      value: "hi",
    });
    expect(await evalConst("static final int A = 1234;")).toEqual({
      kind: "int",
      value: 1234,
    });
    expect(await evalConst("static final boolean A = true;")).toEqual({
      kind: "boolean",
      value: true,
    });
  });

  it("interprets string escapes", async () => {
    expect(
      await evalConst('static final String A = "a\\nb\\t\\"c\\"";'),
    ).toEqual({ kind: "string", value: 'a\nb\t"c"' });
  });

  it("decodes unicode escapes and surrogate pairs", async () => {
    expect(
      await evalConst('static final String A = "\\uD83D\\uDE03";'),
    ).toEqual({ kind: "string", value: "😃" });
  });

  it("handles String.format with %s and %d", async () => {
    const symbols = new Map<string, JavaValue>([
      ["N", { kind: "int", value: 5 }],
      ["S", { kind: "string", value: "x" }],
    ]);
    expect(
      await evalConst(
        'static final String A = String.format(" v=%s range %d", S, N);',
        symbols,
      ),
    ).toEqual({ kind: "string", value: " v=x range 5" });
  });

  it("concatenates with +", async () => {
    expect(await evalConst('static final String A = "a" + "b" + "c";')).toEqual(
      { kind: "string", value: "abc" },
    );
  });

  it("resolves List.of(...)", async () => {
    expect(
      await evalConst(
        "static final java.util.List<String> A = java.util.List.of();",
      ),
    ).toEqual({
      kind: "list",
      value: [],
    });
    expect(
      await evalConst(
        'static final java.util.List<String> A = java.util.List.of("x", "y");',
      ),
    ).toEqual({ kind: "list", value: ["x", "y"] });
  });

  it("processes a JSON text block with a trailing newline", async () => {
    const value = await evalConst(
      [
        "static final String A =",
        '    """',
        "    {",
        '        "content": "hi"',
        "    }",
        '    """;',
      ].join("\n"),
    );
    expect(value).toEqual({
      kind: "string",
      value: '{\n    "content": "hi"\n}\n',
    });
  });

  it("applies text-block line continuations and blank-line spacing", () => {
    const raw = ['"""', " first\\", "", " second\\", '"""'].join("\n");
    // ` first\` continues over the separator, the blank line yields one newline,
    // ` second\` continues over the final newline before the delimiter.
    expect(processTextBlock(raw)).toBe(" first\n second");
  });
});
