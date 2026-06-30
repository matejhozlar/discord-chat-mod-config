import { readFileSync } from "node:fs";
import { createRequire } from "node:module";

import { Language, Parser, type Node } from "web-tree-sitter";

const require = createRequire(import.meta.url);

let parserPromise: Promise<Parser> | null = null;

/**
 * Lazily initialize a tree-sitter parser bound to the Java grammar. The grammar
 * wasm ships prebuilt in tree-sitter-wasms, so no native build or JVM is needed.
 */
export async function getJavaParser(): Promise<Parser> {
  if (!parserPromise) {
    parserPromise = (async (): Promise<Parser> => {
      await Parser.init();
      const wasmPath =
        require.resolve("tree-sitter-wasms/out/tree-sitter-java.wasm");
      const language = await Language.load(readFileSync(wasmPath));
      const parser = new Parser();
      parser.setLanguage(language);
      return parser;
    })();
  }
  return parserPromise;
}

export async function parseJava(source: string): Promise<Node> {
  const parser = await getJavaParser();
  const tree = parser.parse(source);
  if (!tree) throw new Error("tree-sitter failed to parse Java source");
  return tree.rootNode;
}

/** Depth-first collect of every descendant (named or not) with the given type. */
export function descendantsOfType(root: Node, type: string): Node[] {
  const out: Node[] = [];
  const visit = (node: Node): void => {
    if (node.type === type) out.push(node);
    for (const child of node.children) {
      if (child) visit(child);
    }
  };
  visit(root);
  return out;
}

/** First descendant of the given type, or null. */
export function firstDescendantOfType(root: Node, type: string): Node | null {
  let found: Node | null = null;
  const visit = (node: Node): boolean => {
    if (node.type === type) {
      found = node;
      return true;
    }
    for (const child of node.children) {
      if (child && visit(child)) return true;
    }
    return false;
  };
  visit(root);
  return found;
}

/** Named children only, with nulls filtered. */
export function namedChildren(node: Node): Node[] {
  return node.namedChildren.filter((n): n is Node => n !== null);
}
