import type { ConfigModel } from "@/lib/model-types";
import type { ConfigState } from "@/lib/config-state";
import {
  TomlImportError,
  importToml,
  type ImportWarning,
} from "@/lib/toml-parse";
import { applyShareDiff, type SharePayload } from "@/lib/share-codec";

/**
 * One entry point for everything the import dialog accepts: a mod TOML file
 * (common or client, detected by content) or the builder's own JSON export
 * (the share-link payload, pretty-printed).
 */

export type ImportKind = "toml-common" | "toml-client" | "json";

export interface ImportResult {
  kind: ImportKind;
  state: ConfigState;
  warnings: ImportWarning[];
}

export class ImportError extends Error {}

function isRecord(value: unknown): value is Record<string, unknown> {
  return typeof value === "object" && value !== null && !Array.isArray(value);
}

function importBuilderJson(model: ConfigModel, parsed: unknown): ImportResult {
  if (
    !isRecord(parsed) ||
    typeof parsed["v"] !== "string" ||
    !isRecord(parsed["d"])
  ) {
    throw new ImportError(
      'Not a builder JSON export (expected { "v": <version>, "d": <diff> })',
    );
  }
  const payload = parsed as unknown as SharePayload;
  const warnings: ImportWarning[] = [];
  if (payload.v !== model.version) {
    warnings.push({
      kind: "adjusted",
      path: "v",
      message: `Export was made for version ${payload.v}; applying it to ${model.version}`,
    });
  }
  const applied = applyShareDiff(model, payload.d);
  for (const message of applied.warnings) {
    warnings.push({ kind: "unknown", path: "", message });
  }
  return { kind: "json", state: applied.state, warnings };
}

/**
 * Detect and import pasted or uploaded text. JSON replaces the whole state
 * (it is a diff from defaults); a TOML file replaces only the file it is.
 */
export function importConfigText(
  model: ConfigModel,
  text: string,
  current: ConfigState,
): ImportResult {
  const trimmed = text.trim();
  if (trimmed === "") throw new ImportError("Nothing to import");

  if (trimmed.startsWith("{")) {
    let parsed: unknown;
    try {
      parsed = JSON.parse(trimmed);
    } catch (error) {
      throw new ImportError(
        error instanceof Error ? error.message : "Could not parse JSON",
      );
    }
    return importBuilderJson(model, parsed);
  }

  try {
    const result = importToml(model, text, current);
    return {
      kind: result.file === "common" ? "toml-common" : "toml-client",
      state: result.state,
      warnings: result.warnings,
    };
  } catch (error) {
    if (error instanceof TomlImportError) throw new ImportError(error.message);
    throw error;
  }
}
