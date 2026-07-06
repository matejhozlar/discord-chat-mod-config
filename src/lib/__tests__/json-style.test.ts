import { describe, expect, it } from "vitest";

import { jsonStyleIssues, JSON_STYLE_DEFAULT_KEYS } from "@/lib/json-style";
import { leafSchema } from "@/lib/build-zod";
import { nodeByPath } from "@/lib/schema-model";
import { testModel } from "./test-model";

describe("jsonStyleIssues", () => {
  it("accepts blank values (the mod falls back to the default)", () => {
    expect(jsonStyleIssues("", JSON_STYLE_DEFAULT_KEYS)).toEqual([]);
    expect(jsonStyleIssues("   \n ", JSON_STYLE_DEFAULT_KEYS)).toEqual([]);
  });

  it("accepts JSON objects with a content or embed key", () => {
    expect(
      jsonStyleIssues('{"content": "hi"}', JSON_STYLE_DEFAULT_KEYS),
    ).toEqual([]);
    expect(
      jsonStyleIssues(
        '{\n  "embed": { "color": "#2ECC71" }\n}',
        JSON_STYLE_DEFAULT_KEYS,
      ),
    ).toEqual([]);
  });

  it("rejects malformed JSON", () => {
    expect(jsonStyleIssues("{oops", JSON_STYLE_DEFAULT_KEYS)).toEqual([
      "Must be valid JSON",
    ]);
  });

  it("rejects non-object JSON", () => {
    expect(jsonStyleIssues('"text"', JSON_STYLE_DEFAULT_KEYS)).toEqual([
      "Must be a JSON object",
    ]);
    expect(jsonStyleIssues("[1, 2]", JSON_STYLE_DEFAULT_KEYS)).toEqual([
      "Must be a JSON object",
    ]);
    expect(jsonStyleIssues("null", JSON_STYLE_DEFAULT_KEYS)).toEqual([
      "Must be a JSON object",
    ]);
  });

  it("rejects objects without a required key", () => {
    expect(jsonStyleIssues('{"other": 1}', JSON_STYLE_DEFAULT_KEYS)).toEqual([
      'Must contain a "content" or "embed" key',
    ]);
  });
});

describe("json-style zod wiring", () => {
  const model = testModel();
  const node = nodeByPath(
    model.files.common.nodes,
    "discordChatStyle.discordPlayerMessageStyle",
  );

  it("keeps the widget and the zod schema in agreement", () => {
    expect(node).toBeDefined();
    const schema = leafSchema(node!);
    for (const value of ["", '{"content":"x"}', '{"embed":{}}']) {
      expect(schema.safeParse(value).success).toBe(true);
      expect(jsonStyleIssues(value, JSON_STYLE_DEFAULT_KEYS)).toEqual([]);
    }
    for (const value of ["{bad", '{"other":1}', "[1]"]) {
      const result = schema.safeParse(value);
      expect(result.success).toBe(false);
      const messages = result.success
        ? []
        : result.error.issues.map((issue) => issue.message);
      expect(messages).toEqual(jsonStyleIssues(value, JSON_STYLE_DEFAULT_KEYS));
    }
  });

  it("validates every discordChatStyle default as-is", () => {
    const jsonNodes = model.files.common.nodes.filter(
      (candidate) => candidate.type === "json",
    );
    expect(jsonNodes).toHaveLength(21);
    for (const jsonNode of jsonNodes) {
      const schema = leafSchema(jsonNode);
      expect(schema.safeParse(jsonNode.default).success).toBe(true);
    }
  });
});
