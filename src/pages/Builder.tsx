import { useMemo, type ReactElement } from "react";
import { Navigate, useParams } from "react-router-dom";
import {
  Badge,
  Button,
  Card,
  CardDescription,
  CardHeader,
  CardTitle,
  Tooltip,
  TooltipContent,
  TooltipTrigger,
} from "@createrington/ui";

import { LATEST_VERSION, isKnownVersion, type Version } from "@/lib/versions";
import { getConfigModel } from "@/data/registry";
import type { ConfigModel, SectionModel } from "@/lib/model-types";
import { buildZodSchemas, validateLeaves } from "@/lib/build-zod";
import { useConfigStore } from "@/lib/use-config-store";
import { ConfigSection, sectionAnchorId } from "@/components/config-section";
import { SectionNav } from "@/components/section-nav";
import { LiveTomlPreview } from "@/components/live-toml-preview";

const SECTION_INTROS: Record<string, string> = {
  general: "Bot connection and top-level behavior.",
  logs: "What gets logged where, on both the Discord and the server side.",
  webhook: "Post through a webhook so players appear with their own avatars.",
  proxy: "Only needed when your server reaches Discord through an HTTP proxy.",
  minecraftStyle: "How Discord content and game events look in Minecraft chat.",
  discordStyle: "How game events look when posted to Discord.",
  client: "Options for players' game clients (discord_chat_mod-client.toml).",
};

/** Placeholder seam: the guilds editor (dynamic array widget) lands in Phase 3. */
function GuildsSectionPlaceholder({
  section,
}: {
  section: SectionModel;
}): ReactElement {
  return (
    <Card id={sectionAnchorId(section.id)} className="scroll-mt-24">
      <CardHeader>
        <CardTitle className="flex items-center gap-2">
          {section.title}
          <Badge variant="outline">Editable in Phase 3</Badge>
        </CardTitle>
        <CardDescription>
          One entry per Discord server the mod bridges to, with per-server
          channel overrides and slash-command role permissions. The preview
          includes one default server entry for now.
        </CardDescription>
      </CardHeader>
    </Card>
  );
}

function BuilderContent({ model }: { model: ConfigModel }): ReactElement {
  const { state, actions } = useConfigStore(model);
  const schemas = useMemo(() => buildZodSchemas(model), [model]);
  const issues = useMemo(
    () => validateLeaves(schemas, state),
    [schemas, state],
  );

  const preview = (
    <LiveTomlPreview
      model={model}
      state={state}
      errorCount={issues.errorCount}
    />
  );

  return (
    <main className="mx-auto max-w-[1600px] px-6 py-8">
      <div className="flex items-start gap-8">
        <div className="sticky top-24 hidden w-44 shrink-0 lg:block">
          <SectionNav sections={model.sections} />
        </div>

        <div className="min-w-0 flex-1 space-y-6">
          {model.sections.map((section) =>
            section.nodes.some((node) => node.type === "array<table>") ? (
              <GuildsSectionPlaceholder key={section.id} section={section} />
            ) : (
              <ConfigSection
                key={section.id}
                section={section}
                state={state}
                issues={issues[section.file]}
                description={SECTION_INTROS[section.id]}
                onChange={(path, value): void =>
                  actions.setLeaf(section.file, path, value)
                }
                onReset={(): void => actions.resetSection(section.id)}
              />
            ),
          )}
        </div>

        <aside className="sticky top-24 hidden w-[440px] shrink-0 xl:block">
          {preview}
        </aside>
      </div>

      <div className="mt-8 xl:hidden">{preview}</div>
    </main>
  );
}

export function BuilderPage(): ReactElement {
  const { version } = useParams();

  if (version !== undefined && !isKnownVersion(version)) {
    return <Navigate to="/404" replace />;
  }
  const activeVersion: Version = version ?? LATEST_VERSION;
  const model = getConfigModel(activeVersion);

  return (
    <div className="min-h-dvh bg-background text-foreground">
      <header className="sticky top-0 z-10 border-b border-border bg-background/95 backdrop-blur">
        <div className="mx-auto flex max-w-[1600px] items-center justify-between px-6 py-4">
          <div className="flex items-center gap-3">
            <h1 className="text-lg font-semibold">
              Discord Chat Mod Config Builder
            </h1>
            <Badge variant="secondary">v{activeVersion}</Badge>
          </div>
          <Tooltip>
            <TooltipTrigger asChild>
              <span>
                <Button variant="outline" size="sm" disabled>
                  Import
                </Button>
              </span>
            </TooltipTrigger>
            <TooltipContent>TOML import arrives in Phase 4</TooltipContent>
          </Tooltip>
        </div>
      </header>

      <BuilderContent key={activeVersion} model={model} />
    </div>
  );
}
