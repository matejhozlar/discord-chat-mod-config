/**
 * The base-schema vocabulary lives with the app (src/lib/schema-types.ts) so
 * the generator and the runtime type the same JSON contract; re-export it here
 * for the extractor modules.
 */
export type {
  BaseSchema,
  Constraints,
  DefaultValue,
  FileSchema,
  ItemSchema,
  NodeType,
  SchemaNode,
} from "../../../src/lib/schema-types.ts";

/** A resolved Java constant value. */
export type JavaValue =
  | { kind: "string"; value: string }
  | { kind: "int"; value: number }
  | { kind: "boolean"; value: boolean }
  | { kind: "list"; value: string[] };
