import { type Node } from "web-tree-sitter";

import { type JavaValue } from "./types.ts";

/**
 * Interpret Java string escape sequences. Shared by regular string literals and
 * (post-reindent) text blocks. In a text block a backslash immediately before a
 * line terminator is a line continuation that removes the newline, and `\s`
 * expands to a space; both are no-ops for regular literals, which never contain
 * a raw newline.
 */
function processEscapes(input: string): string {
  let out = "";
  let i = 0;
  while (i < input.length) {
    const c = input[i];
    if (c !== "\\") {
      out += c;
      i += 1;
      continue;
    }
    const next = input[i + 1];
    switch (next) {
      case "\n":
        i += 2; // line continuation: drop the newline
        break;
      case "s":
        out += " ";
        i += 2;
        break;
      case "n":
        out += "\n";
        i += 2;
        break;
      case "t":
        out += "\t";
        i += 2;
        break;
      case "r":
        out += "\r";
        i += 2;
        break;
      case "b":
        out += "\b";
        i += 2;
        break;
      case "f":
        out += "\f";
        i += 2;
        break;
      case '"':
        out += '"';
        i += 2;
        break;
      case "'":
        out += "'";
        i += 2;
        break;
      case "\\":
        out += "\\";
        i += 2;
        break;
      case "u": {
        const hex = input.slice(i + 2, i + 6);
        out += String.fromCharCode(parseInt(hex, 16));
        i += 6;
        break;
      }
      default:
        if (next !== undefined) {
          out += next;
          i += 2;
        } else {
          out += c;
          i += 1;
        }
    }
  }
  return out;
}

function leadingWhitespaceCount(line: string): number {
  let n = 0;
  while (n < line.length && (line[n] === " " || line[n] === "\t")) n += 1;
  return n;
}

function rstrip(line: string): string {
  return line.replace(/[ \t]+$/, "");
}

/**
 * Java text-block (JLS 3.10.6) processing: normalize line terminators, strip the
 * common incidental indentation (including the closing-delimiter line) and
 * trailing whitespace, then interpret escapes.
 */
export function processTextBlock(raw: string): string {
  const normalized = raw.replace(/\r\n/g, "\n").replace(/\r/g, "\n");
  const firstNewline = normalized.indexOf("\n");
  if (firstNewline === -1) return "";
  const body = normalized.slice(firstNewline + 1, normalized.length - 3);
  const lines = body.split("\n");

  let minIndent = Infinity;
  lines.forEach((line, idx) => {
    const isLast = idx === lines.length - 1;
    const isBlank = line.trim() === "";
    if (!isBlank || isLast) {
      minIndent = Math.min(minIndent, leadingWhitespaceCount(line));
    }
  });
  if (!Number.isFinite(minIndent)) minIndent = 0;

  const reindented = lines.map((line) => rstrip(line.slice(minIndent)));
  return processEscapes(reindented.join("\n"));
}

/** Resolve a string/text-block literal node to its runtime string value. */
export function unquoteStringLiteral(node: Node): string {
  const raw = node.text;
  if (raw.startsWith('"""')) return processTextBlock(raw);
  return processEscapes(raw.slice(1, -1));
}

function asString(value: JavaValue): string {
  switch (value.kind) {
    case "string":
      return value.value;
    case "int":
      return String(value.value);
    case "boolean":
      return String(value.value);
    case "list":
      throw new Error("cannot coerce a list to string");
  }
}

function applyFormat(format: string, args: JavaValue[]): string {
  let index = 0;
  return format.replace(/%[sd]/g, () => {
    const arg = args[index];
    index += 1;
    if (arg === undefined) throw new Error("String.format: missing argument");
    return asString(arg);
  });
}

/**
 * Evaluate a Java constant initializer expression to a JavaValue. Handles the
 * shapes that appear in ConfigDefaults/ConfigComments: literals, identifiers
 * (resolved against `symbols`), `+` concatenation, `List.of(...)`, and
 * `String.format(...)`.
 */
export function evalExpr(
  node: Node,
  symbols: Map<string, JavaValue>,
): JavaValue {
  switch (node.type) {
    case "string_literal":
      return { kind: "string", value: unquoteStringLiteral(node) };
    case "decimal_integer_literal":
      return { kind: "int", value: parseInt(node.text.replace(/_/g, ""), 10) };
    case "hex_integer_literal":
      return { kind: "int", value: parseInt(node.text.replace(/_/g, ""), 16) };
    case "true":
      return { kind: "boolean", value: true };
    case "false":
      return { kind: "boolean", value: false };
    case "identifier": {
      const resolved = symbols.get(node.text);
      if (!resolved) throw new Error(`unresolved identifier: ${node.text}`);
      return resolved;
    }
    case "parenthesized_expression": {
      const inner = node.namedChildren.find((n): n is Node => n !== null);
      if (!inner) throw new Error("empty parenthesized expression");
      return evalExpr(inner, symbols);
    }
    case "unary_expression": {
      const operator = node.childForFieldName("operator")?.text;
      const operand = node.childForFieldName("operand");
      if (!operand) throw new Error("unary expression without operand");
      const value = evalExpr(operand, symbols);
      if (operator === "-" && value.kind === "int") {
        return { kind: "int", value: -value.value };
      }
      return value;
    }
    case "binary_expression": {
      const operator = node.childForFieldName("operator")?.text;
      const left = node.childForFieldName("left");
      const right = node.childForFieldName("right");
      if (!left || !right) throw new Error("malformed binary expression");
      if (operator === "+") {
        return {
          kind: "string",
          value:
            asString(evalExpr(left, symbols)) +
            asString(evalExpr(right, symbols)),
        };
      }
      throw new Error(`unsupported binary operator: ${operator}`);
    }
    case "method_invocation": {
      const name = node.childForFieldName("name")?.text;
      const argsNode = node.childForFieldName("arguments");
      const args = argsNode
        ? argsNode.namedChildren.filter((n): n is Node => n !== null)
        : [];
      if (name === "of") {
        return {
          kind: "list",
          value: args.map((a) => {
            const v = evalExpr(a, symbols);
            if (v.kind !== "string") {
              throw new Error("List.of expected string elements");
            }
            return v.value;
          }),
        };
      }
      if (name === "format") {
        const [formatArg, ...rest] = args;
        if (!formatArg)
          throw new Error("String.format without a format string");
        const format = asString(evalExpr(formatArg, symbols));
        return {
          kind: "string",
          value: applyFormat(
            format,
            rest.map((a) => evalExpr(a, symbols)),
          ),
        };
      }
      throw new Error(`unsupported method invocation: ${name}`);
    }
    default:
      throw new Error(`unsupported expression node: ${node.type}`);
  }
}
