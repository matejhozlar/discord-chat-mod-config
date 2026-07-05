import type { BaseSchema } from "@/lib/schema-types";
import type { ConfigModel, Overlay, WidgetDefaults } from "@/lib/model-types";
import { buildConfigModel } from "@/lib/schema-model";
import widgetDefaultsJson from "../../widget-defaults.json";

/**
 * Typed access to the bundled data plane: auto-generated base schemas,
 * hand-authored overlays, and the shared widget defaults. New versions land
 * here automatically once their JSON files exist (PLAN.md section 7.3).
 */

const schemasByFile = import.meta.glob<BaseSchema>("./schema/*.json", {
  eager: true,
  import: "default",
});

const overlaysByFile = import.meta.glob<Overlay>("./overlay/*.json", {
  eager: true,
  import: "default",
});

function versionFromFile(file: string): string {
  const match = /([^/]+)\.json$/.exec(file);
  if (!match?.[1]) throw new Error(`unexpected data file name: ${file}`);
  return match[1];
}

function byVersion<T>(modules: Record<string, T>): Map<string, T> {
  return new Map(
    Object.entries(modules).map(([file, data]) => [
      versionFromFile(file),
      data,
    ]),
  );
}

const schemas = byVersion(schemasByFile);
const overlays = byVersion(overlaysByFile);

export const widgetDefaults = widgetDefaultsJson as unknown as WidgetDefaults;

export function getBaseSchema(version: string): BaseSchema {
  const schema = schemas.get(version);
  if (!schema) throw new Error(`no base schema bundled for version ${version}`);
  return schema;
}

export function getOverlay(version: string): Overlay {
  return overlays.get(version) ?? {};
}

const models = new Map<string, ConfigModel>();

export function getConfigModel(version: string): ConfigModel {
  const cached = models.get(version);
  if (cached) return cached;
  const model = buildConfigModel(
    getBaseSchema(version),
    widgetDefaults,
    getOverlay(version),
  );
  models.set(version, model);
  return model;
}
