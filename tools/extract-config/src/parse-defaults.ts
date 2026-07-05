import { type Node } from "web-tree-sitter";

import { descendantsOfType } from "./tree-sitter.ts";
import { evalExpr } from "./java-value.ts";
import { type JavaValue } from "./types.ts";

export interface ConstantDeclaration {
  name: string;
  typeText: string;
  valueNode: Node | null;
}

/** Ordered constant/field declarations of a class, with their initializers. */
export function classDeclarations(root: Node): ConstantDeclaration[] {
  const out: ConstantDeclaration[] = [];
  for (const field of descendantsOfType(root, "field_declaration")) {
    const typeText = field.childForFieldName("type")?.text ?? "";
    for (const declarator of descendantsOfType(field, "variable_declarator")) {
      const name = declarator.childForFieldName("name")?.text;
      if (!name) continue;
      out.push({
        name,
        typeText,
        valueNode: declarator.childForFieldName("value"),
      });
    }
  }
  return out;
}

/**
 * ConfigDefaults.java -> { CONST_NAME -> resolved value }. The initializers are
 * all literals or `List.of(...)`, so no prior symbols are needed.
 */
export function parseDefaults(root: Node): Map<string, JavaValue> {
  const symbols = new Map<string, JavaValue>();
  for (const decl of classDeclarations(root)) {
    if (!decl.valueNode) continue;
    symbols.set(decl.name, evalExpr(decl.valueNode, symbols));
  }
  return symbols;
}
