import { mkdirSync, writeFileSync } from "node:fs";
import { dirname, join, resolve } from "node:path";
import { fileURLToPath } from "node:url";

import { removeClone, shallowCloneMod } from "./clone.ts";
import {
  fixtureLocator,
  loadSchemaInputs,
  realModLocator,
} from "./load-sources.ts";
import { buildSchema } from "./emit-schema.ts";
import { emitClientToml, emitCommonToml } from "./serialize-toml.ts";
import { type BaseSchema } from "./types.ts";

const REPO_ROOT = resolve(dirname(fileURLToPath(import.meta.url)), "../../..");

interface Args {
  modRef?: string;
  modDir?: string;
  fixtures?: boolean;
  out?: string;
  writeFixtures?: boolean;
}

function parseArgs(argv: string[]): Args {
  const args: Args = {};
  for (let i = 0; i < argv.length; i += 1) {
    const flag = argv[i];
    switch (flag) {
      case "--mod-ref":
        args.modRef = argv[++i];
        break;
      case "--mod-dir":
        args.modDir = argv[++i];
        break;
      case "--out":
        args.out = argv[++i];
        break;
      case "--fixtures":
        args.fixtures = true;
        break;
      case "--write-fixtures":
        args.writeFixtures = true;
        break;
      default:
        throw new Error(`unknown argument: ${flag}`);
    }
  }
  return args;
}

export async function buildSchemaFromArgs(args: Args): Promise<{
  schema: BaseSchema;
  cleanup: () => void;
}> {
  if (args.fixtures) {
    const root = join(REPO_ROOT, "tools/extract-config/__fixtures__/2.7.0");
    const inputs = await loadSchemaInputs(fixtureLocator(root, "2.7.0"));
    return { schema: buildSchema(inputs), cleanup: () => {} };
  }

  let modDir = args.modDir;
  let cleanup = (): void => {};
  if (args.modRef) {
    const cloned = shallowCloneMod(args.modRef);
    modDir = cloned;
    cleanup = () => removeClone(cloned);
  }
  if (!modDir) {
    throw new Error("one of --mod-ref, --mod-dir, or --fixtures is required");
  }
  const inputs = await loadSchemaInputs(realModLocator(modDir));
  return { schema: buildSchema(inputs), cleanup };
}

function serializeSchema(schema: BaseSchema): string {
  return `${JSON.stringify(schema, null, 2)}\n`;
}

async function main(): Promise<void> {
  const args = parseArgs(process.argv.slice(2));
  const { schema, cleanup } = await buildSchemaFromArgs(args);
  try {
    const outPath = args.out
      ? resolve(args.out)
      : join(REPO_ROOT, "src/data/schema", `${schema.modVersion}.json`);
    mkdirSync(dirname(outPath), { recursive: true });
    writeFileSync(outPath, serializeSchema(schema), "utf8");
    process.stdout.write(`schema -> ${outPath}\n`);

    if (args.writeFixtures) {
      const fixturesDir = join(REPO_ROOT, "tools/fixtures", schema.modVersion);
      mkdirSync(fixturesDir, { recursive: true });
      writeFileSync(
        join(fixturesDir, schema.files.common.fileName),
        emitCommonToml(schema),
        "utf8",
      );
      writeFileSync(
        join(fixturesDir, schema.files.client.fileName),
        emitClientToml(schema),
        "utf8",
      );
      process.stdout.write(`golden toml -> ${fixturesDir}\n`);
    }
  } finally {
    cleanup();
  }
}

const invoked = process.argv[1];
if (invoked && resolve(invoked) === fileURLToPath(import.meta.url)) {
  main().catch((error: unknown) => {
    process.stderr.write(`${String(error)}\n`);
    process.exitCode = 1;
  });
}
