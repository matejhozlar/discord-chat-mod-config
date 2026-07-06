import { useEffect, useMemo, useState, type ReactElement } from "react";
import { Navigate, useLocation, useParams } from "react-router-dom";
import {
  Alert,
  AlertDescription,
  AlertTitle,
  Badge,
  Button,
} from "@createrington/ui";
import { XIcon } from "lucide-react";

import { LATEST_VERSION, isKnownVersion, type Version } from "@/lib/versions";
import { getConfigModel } from "@/data/registry";
import type { ConfigModel } from "@/lib/model-types";
import type { ConfigState } from "@/lib/config-state";
import { buildZodSchemas, validateLeaves } from "@/lib/build-zod";
import { useConfigStore } from "@/lib/use-config-store";
import {
  ShareDecodeError,
  applyShareDiff,
  decodeSharePayload,
  sharePayloadFromHash,
} from "@/lib/share-codec";
import { ConfigSection } from "@/components/config-section";
import { SectionNav } from "@/components/section-nav";
import { LiveTomlPreview } from "@/components/live-toml-preview";
import { ImportDialog } from "@/components/import-dialog";
import { ShareDialog } from "@/components/share-dialog";
import { CompletionReview } from "@/components/completion-review";
import { GuildsWidget } from "@/widgets/guilds-widget";

const SECTION_INTROS: Record<string, string> = {
  general: "Bot connection and top-level behavior.",
  logs: "What gets logged where, on both the Discord and the server side.",
  webhook: "Post through a webhook so players appear with their own avatars.",
  proxy: "Only needed when your server reaches Discord through an HTTP proxy.",
  minecraftStyle: "How Discord content and game events look in Minecraft chat.",
  discordStyle: "How game events look when posted to Discord.",
  client: "Options for players' game clients (discord_chat_mod-client.toml).",
};

type ShareLoad =
  | { status: "loaded"; state: ConfigState; warnings: string[] }
  | { status: "error"; message: string };

interface BuilderContentProps {
  model: ConfigModel;
  version: Version;
  shareLoad?: ShareLoad;
}

function BuilderContent({
  model,
  version,
  shareLoad,
}: BuilderContentProps): ReactElement {
  const { state, actions } = useConfigStore(
    model,
    shareLoad?.status === "loaded" ? shareLoad.state : undefined,
  );
  const schemas = useMemo(() => buildZodSchemas(model), [model]);
  const issues = useMemo(
    () => validateLeaves(schemas, state),
    [schemas, state],
  );
  const [notice, setNotice] = useState<ShareLoad | undefined>(shareLoad);

  useEffect(() => {
    if (sharePayloadFromHash(window.location.hash) !== null) {
      window.history.replaceState(
        null,
        "",
        window.location.pathname + window.location.search,
      );
    }
  }, []);

  const preview = (
    <LiveTomlPreview
      model={model}
      state={state}
      errorCount={issues.errorCount}
    />
  );

  return (
    <div className="min-h-dvh bg-background text-foreground">
      <header className="sticky top-0 z-10 border-b border-border bg-background/95 backdrop-blur">
        <div className="mx-auto flex max-w-[1600px] items-center justify-between px-6 py-4">
          <div className="flex items-center gap-3">
            <h1 className="text-lg font-semibold">
              Discord Chat Mod Config Builder
            </h1>
            <Badge variant="secondary">v{version}</Badge>
          </div>
          <div className="flex items-center gap-2">
            <ImportDialog
              model={model}
              current={state}
              onImport={actions.replace}
            />
            <ShareDialog model={model} state={state} />
            <CompletionReview model={model} state={state} issues={issues} />
          </div>
        </div>
      </header>

      <main className="mx-auto max-w-[1600px] px-6 py-8">
        {notice !== undefined && (
          <Alert
            variant={notice.status === "error" ? "destructive" : "default"}
            className="mb-6"
          >
            <AlertTitle className="flex items-center justify-between gap-2">
              {notice.status === "error"
                ? "Could not load the shared config"
                : "Config loaded from a share link"}
              <Button
                type="button"
                variant="ghost"
                size="sm"
                aria-label="Dismiss"
                onClick={(): void => setNotice(undefined)}
              >
                <XIcon aria-hidden="true" />
              </Button>
            </AlertTitle>
            <AlertDescription>
              {notice.status === "error" ? (
                notice.message
              ) : notice.warnings.length === 0 ? (
                "Everything in the link applied cleanly."
              ) : (
                <ul className="list-disc pl-4">
                  {notice.warnings.map((warning, index) => (
                    <li key={index}>{warning}</li>
                  ))}
                </ul>
              )}
            </AlertDescription>
          </Alert>
        )}

        <div className="flex items-start gap-8">
          <div className="sticky top-24 hidden w-44 shrink-0 lg:block">
            <SectionNav sections={model.sections} />
          </div>

          <div className="min-w-0 flex-1 space-y-6">
            {model.sections.map((section) =>
              section.nodes.some((node) => node.type === "array<table>") ? (
                <GuildsWidget
                  key={section.id}
                  section={section}
                  model={model}
                  guilds={state.guilds}
                  issues={issues.guilds}
                  actions={actions}
                />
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
    </div>
  );
}

export function BuilderPage(): ReactElement {
  const { version } = useParams();
  const location = useLocation();

  const encoded = sharePayloadFromHash(location.hash);
  const decoded = useMemo(() => {
    if (encoded === null) return undefined;
    try {
      return { payload: decodeSharePayload(encoded) };
    } catch (error) {
      return {
        error:
          error instanceof ShareDecodeError
            ? error.message
            : "Share link could not be read",
      };
    }
  }, [encoded]);

  if (version !== undefined && !isKnownVersion(version)) {
    return <Navigate to="/404" replace />;
  }
  const activeVersion: Version = version ?? LATEST_VERSION;

  // Share links carry their version; open them in that version's builder.
  if (
    decoded?.payload !== undefined &&
    isKnownVersion(decoded.payload.v) &&
    decoded.payload.v !== activeVersion
  ) {
    return (
      <Navigate
        to={{ pathname: `/v/${decoded.payload.v}`, hash: location.hash }}
        replace
      />
    );
  }

  const model = getConfigModel(activeVersion);

  let shareLoad: ShareLoad | undefined;
  if (decoded !== undefined) {
    if (decoded.payload === undefined) {
      shareLoad = { status: "error", message: decoded.error };
    } else {
      const warnings: string[] = [];
      if (decoded.payload.v !== model.version) {
        warnings.push(
          `The link was made for version ${decoded.payload.v}; it was applied to ${model.version} as far as possible.`,
        );
      }
      const applied = applyShareDiff(model, decoded.payload.d, warnings);
      shareLoad = { status: "loaded", state: applied.state, warnings };
    }
  }

  return (
    <BuilderContent
      key={activeVersion}
      model={model}
      version={activeVersion}
      shareLoad={shareLoad}
    />
  );
}
