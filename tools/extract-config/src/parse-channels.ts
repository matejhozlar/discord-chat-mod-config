import { type Node } from "web-tree-sitter";

import { descendantsOfType } from "./tree-sitter.ts";
import { unquoteStringLiteral } from "./java-value.ts";

export interface ChannelCategoryEntry {
  enumName: string;
  configName: string;
  commentConst: string;
}

/**
 * ChannelCategory.java -> ordered override keys with their comment constants.
 * Enum constants give the config key + ordinal order; the getConfigComment
 * switch maps each constant to its comment constant.
 */
export function parseChannelCategories(root: Node): ChannelCategoryEntry[] {
  const commentByEnum = new Map<string, string>();
  for (const method of descendantsOfType(root, "method_declaration")) {
    if (method.childForFieldName("name")?.text !== "getConfigComment") continue;
    for (const match of method.text.matchAll(
      /case\s+([A-Z_]+)\s*->\s*([A-Z_]+)/g,
    )) {
      const [, enumName, commentConst] = match;
      if (enumName && commentConst) commentByEnum.set(enumName, commentConst);
    }
  }

  const entries: ChannelCategoryEntry[] = [];
  for (const constant of descendantsOfType(root, "enum_constant")) {
    const enumName = constant.childForFieldName("name")?.text;
    if (!enumName) continue;
    const args = constant.childForFieldName("arguments");
    const strArg = args?.namedChildren.find(
      (n): n is Node => n?.type === "string_literal",
    );
    const commentConst = commentByEnum.get(enumName);
    if (!strArg || !commentConst) continue;
    entries.push({
      enumName,
      configName: unquoteStringLiteral(strArg),
      commentConst,
    });
  }
  return entries;
}
