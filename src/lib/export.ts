import type { ConfigModel } from "@/lib/model-types";
import type { ConfigState } from "@/lib/config-state";
import { serializeToml } from "@/lib/toml-serialize";
import { computeShareDiff } from "@/lib/share-codec";

export function downloadFile(
  fileName: string,
  content: string,
  mimeType: string,
): void {
  const url = URL.createObjectURL(new Blob([content], { type: mimeType }));
  const anchor = document.createElement("a");
  anchor.href = url;
  anchor.download = fileName;
  anchor.click();
  URL.revokeObjectURL(url);
}

export interface ExportOptions {
  includeSecrets?: boolean;
}

export function exportTomlFiles(
  model: ConfigModel,
  state: ConfigState,
  options: ExportOptions = {},
): void {
  const files = serializeToml(model, state, {
    blankSecrets: options.includeSecrets !== true,
  });
  downloadFile(model.files.common.fileName, files.common, "application/toml");
  downloadFile(model.files.client.fileName, files.client, "application/toml");
}

/**
 * The builder's own JSON export: the same sparse diff-from-defaults payload
 * share links carry, pretty-printed for readability and re-importable.
 */
export function buildJsonExport(
  model: ConfigModel,
  state: ConfigState,
  options: ExportOptions = {},
): string {
  const payload = {
    v: model.version,
    d: computeShareDiff(model, state, {
      includeSecrets: options.includeSecrets === true,
    }),
  };
  return JSON.stringify(payload, null, 2) + "\n";
}

export function exportJsonFile(
  model: ConfigModel,
  state: ConfigState,
  options: ExportOptions = {},
): void {
  downloadFile(
    `discord-chat-mod-config-${model.version}.json`,
    buildJsonExport(model, state, options),
    "application/json",
  );
}
