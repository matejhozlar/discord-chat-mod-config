import { type Node } from "web-tree-sitter";

import { classDeclarations } from "./parse-defaults.ts";
import { evalExpr } from "./java-value.ts";
import { type JavaValue } from "./types.ts";

/**
 * ConfigComments.java -> { CONST_NAME -> resolved comment string }. Comment
 * initializers reference `*_DEFAULT` constants inside `String.format(...)`, so
 * the defaults map seeds the symbol table; comments are evaluated in source
 * order so any later comment can reference an earlier one.
 */
export function parseComments(
  root: Node,
  defaults: Map<string, JavaValue>,
): Map<string, string> {
  const symbols = new Map<string, JavaValue>(defaults);
  const comments = new Map<string, string>();
  for (const decl of classDeclarations(root)) {
    if (!decl.valueNode) continue;
    const value = evalExpr(decl.valueNode, symbols);
    if (value.kind !== "string") {
      throw new Error(`comment ${decl.name} did not evaluate to a string`);
    }
    symbols.set(decl.name, value);
    comments.set(decl.name, value.value);
  }
  return comments;
}
