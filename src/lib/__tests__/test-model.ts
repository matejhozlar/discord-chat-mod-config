import type { BaseSchema } from "@/lib/schema-types";
import type { ConfigModel, Overlay, WidgetDefaults } from "@/lib/model-types";
import { buildConfigModel } from "@/lib/schema-model";
import baseJson from "../../data/schema/2.7.0.json";
import overlayJson from "../../data/overlay/2.7.0.json";
import widgetDefaultsJson from "../../../widget-defaults.json";

export const base = baseJson as unknown as BaseSchema;
export const overlay = overlayJson as unknown as Overlay;
export const widgetDefaults = widgetDefaultsJson as unknown as WidgetDefaults;

export function testModel(): ConfigModel {
  return buildConfigModel(base, widgetDefaults, overlay);
}
