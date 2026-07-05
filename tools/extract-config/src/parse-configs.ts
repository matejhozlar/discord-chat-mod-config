import { type Node } from "web-tree-sitter";

import { descendantsOfType } from "./tree-sitter.ts";
import { classDeclarations } from "./parse-defaults.ts";
import { evalExpr, unquoteStringLiteral } from "./java-value.ts";
import {
  type Constraints,
  type DefaultValue,
  type JavaValue,
  type NodeType,
  type SchemaNode,
} from "./types.ts";

export interface ClassDescriptor {
  className: string;
  loadMethod: string;
  pathPrefix: string;
  section: string;
}

function javaValueToDefault(value: JavaValue): DefaultValue {
  return value.value;
}

function baseTypeOf(javaType: string): NodeType {
  if (/^String$/.test(javaType)) return "string";
  if (/^(int|Integer)$/.test(javaType)) return "integer";
  if (/^(boolean|Boolean)$/.test(javaType)) return "boolean";
  if (/\b(List|Set)\s*</.test(javaType)) return "list<string>";
  return "string";
}

function fieldTypeMap(root: Node): Map<string, string> {
  const map = new Map<string, string>();
  for (const decl of classDeclarations(root)) {
    if (!map.has(decl.name)) map.set(decl.name, decl.typeText);
  }
  return map;
}

function findMethod(root: Node, name: string): Node {
  for (const method of descendantsOfType(root, "method_declaration")) {
    if (method.childForFieldName("name")?.text === name) return method;
  }
  throw new Error(`method not found: ${name}`);
}

function argList(call: Node): Node[] {
  const args = call.childForFieldName("arguments");
  return args ? args.namedChildren.filter((n): n is Node => n !== null) : [];
}

interface ConfigRead {
  key: string;
  defaultConst: string;
}

/** Ordered `getOrElse(key, DEFAULT)` / `migrateOrElse(.., key, DEFAULT)` reads. */
function configReads(method: Node): ConfigRead[] {
  const reads: ConfigRead[] = [];
  for (const call of descendantsOfType(method, "method_invocation")) {
    const name = call.childForFieldName("name")?.text;
    if (name !== "getOrElse" && name !== "migrateOrElse") continue;
    const args = argList(call);
    if (args.length < 2) continue;
    const last = args[args.length - 1];
    const secondLast = args[args.length - 2];
    if (!last || !secondLast) continue;
    if (last.type !== "identifier" || !last.text.endsWith("_DEFAULT")) continue;
    if (secondLast.type !== "string_literal") continue;
    reads.push({
      key: unquoteStringLiteral(secondLast),
      defaultConst: last.text,
    });
  }
  return reads;
}

function findSetCommentArg(method: Node, key: string): Node | null {
  for (const call of descendantsOfType(method, "method_invocation")) {
    if (call.childForFieldName("name")?.text !== "setComment") continue;
    const args = argList(call);
    const first = args[0];
    if (
      first?.type === "string_literal" &&
      unquoteStringLiteral(first) === key
    ) {
      return args[1] ?? null;
    }
  }
  return null;
}

function hasCallOnKey(method: Node, callName: string, key: string): boolean {
  for (const call of descendantsOfType(method, "method_invocation")) {
    if (call.childForFieldName("name")?.text !== callName) continue;
    const first = argList(call)[0];
    if (first?.type === "identifier" && first.text === key) return true;
  }
  return false;
}

function enumFromMatches(
  method: Node,
  key: string,
): {
  values: string[];
  ci: boolean;
} | null {
  for (const call of descendantsOfType(method, "method_invocation")) {
    if (call.childForFieldName("name")?.text !== "matches") continue;
    if (call.childForFieldName("object")?.text !== key) continue;
    const first = argList(call)[0];
    if (first?.type !== "string_literal") continue;
    const pattern = unquoteStringLiteral(first);
    const ci = /\(\?i\)/.test(pattern);
    const group = pattern.match(/\^\(([^)]*)\)\$/);
    if (!group?.[1]) continue;
    return { values: group[1].split("|"), ci };
  }
  return null;
}

function numericBounds(
  method: Node,
  key: string,
): {
  min?: number;
  max?: number;
} {
  const bounds: { min?: number; max?: number } = {};
  for (const expr of descendantsOfType(method, "binary_expression")) {
    const left = expr.childForFieldName("left");
    const operator = expr.childForFieldName("operator")?.text;
    const right = expr.childForFieldName("right");
    if (left?.type !== "identifier" || left.text !== key || !right) continue;
    const value = evalExpr(right, new Map());
    if (value.kind !== "int") continue;
    if (operator === "<" || operator === "<=") bounds.min = value.value;
    if (operator === ">" || operator === ">=") bounds.max = value.value;
  }
  return bounds;
}

/**
 * Parse one flat config class' load method into ordered schema nodes. Order
 * follows the `getOrElse`/`migrateOrElse` reads, which match the mod's emit
 * order one-for-one in every config class.
 */
export function parseConfigClass(
  root: Node,
  descriptor: ClassDescriptor,
  defaults: Map<string, JavaValue>,
  symbols: Map<string, JavaValue>,
): SchemaNode[] {
  const types = fieldTypeMap(root);
  const method = findMethod(root, descriptor.loadMethod);
  const nodes: SchemaNode[] = [];

  configReads(method).forEach((read, index) => {
    const defaultValue = defaults.get(read.defaultConst);
    if (!defaultValue) {
      throw new Error(`missing default constant: ${read.defaultConst}`);
    }

    let type = baseTypeOf(types.get(read.key) ?? "String");
    const constraints: Constraints = {};
    let enumValues: string[] | undefined;

    if (hasCallOnKey(method, "validateJsonValue", read.key)) {
      type = "json";
      constraints.jsonRequiresKey = ["content", "embed"];
    } else if (hasCallOnKey(method, "parseColor", read.key)) {
      type = "color";
    } else {
      const matched = enumFromMatches(method, read.key);
      if (matched) {
        type = "enum";
        enumValues = matched.values;
        if (matched.ci) constraints.ci = true;
      } else {
        const { min, max } = numericBounds(method, read.key);
        if (min !== undefined) constraints.min = min;
        if (max !== undefined) constraints.max = max;
      }
    }

    const commentArg = findSetCommentArg(method, read.key);
    const comment = commentArg
      ? (() => {
          const value = evalExpr(commentArg, symbols);
          if (value.kind !== "string") {
            throw new Error(`comment for ${read.key} is not a string`);
          }
          return value.value;
        })()
      : null;

    const node: SchemaNode = {
      path: descriptor.pathPrefix + read.key,
      type,
      section: descriptor.section,
      sourceOrder: index,
      default: javaValueToDefault(defaultValue),
      comment,
    };
    if (enumValues) node.enumValues = enumValues;
    if (Object.keys(constraints).length > 0) node.constraints = constraints;
    nodes.push(node);
  });

  return nodes;
}
