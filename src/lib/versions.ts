/**
 * Registry of mod-config schema versions the builder ships, latest-first. A new
 * version is registered here after its schema lands under src/data/schema and an
 * overlay is authored (see PLAN.md §7.3). The config is byte-identical across
 * the six Minecraft branches, so versioning is by mod release, not MC version.
 */
export const VERSIONS = ["2.7.0"] as const;

export type Version = (typeof VERSIONS)[number];

export const LATEST_VERSION: Version = VERSIONS[0];

export function isKnownVersion(value: string): value is Version {
  return (VERSIONS as readonly string[]).includes(value);
}
