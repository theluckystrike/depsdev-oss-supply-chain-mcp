// Core Google Open Source Insights (deps.dev v3) API client and response normalizers.
import type { FetchText } from './types.js';

export const REPO = 'depsdev-oss-supply-chain-mcp';
export const API_BASE = 'https://api.deps.dev/v3';
export const BUNDLE_URL = `https://mcp.zovo.one/buy/bundle?src=gh.${REPO}`;
export const CHECK_URL = 'https://www.mcpstamp.com/check/';
export const SERVICES_URL = 'https://www.mcpstamp.com/services/#audit';
export const FREE_SERVERS_URL = 'https://www.mcpstamp.com/free-servers/';

export const VALID_SYSTEMS = ['npm', 'pypi', 'go', 'cargo', 'maven', 'nuget'] as const;
export type PackageSystem = (typeof VALID_SYSTEMS)[number];

export class InputError extends Error {
  constructor(message: string) {
    super(message);
    this.name = 'InputError';
  }
}

export function normalizeSystem(system: string): PackageSystem {
  const clean = system.trim().toLowerCase();
  if ((VALID_SYSTEMS as readonly string[]).includes(clean)) return clean as PackageSystem;
  throw new InputError(`Unsupported package system "${system}". Use one of: ${VALID_SYSTEMS.join(', ')}.`);
}

export function normalizePackageName(name: string): string {
  const clean = name.trim();
  if (!clean) throw new InputError('Package name is required.');
  return clean;
}

export function normalizeVersion(version: string): string {
  const clean = version.trim();
  if (!clean) throw new InputError('Package version is required.');
  return clean;
}

export function normalizeProjectId(projectId: string): string {
  const clean = projectId
    .trim()
    .replace(/^https?:\/\//i, '')
    .replace(/\/+$/, '')
    .replace(/\.git$/i, '');
  if (!clean || !clean.includes('/')) {
    throw new InputError('Project ID must look like "github.com/owner/repo", "gitlab.com/owner/repo", or "bitbucket.org/owner/repo".');
  }
  return clean;
}

export function normalizeAdvisoryId(advisoryId: string): string {
  const clean = advisoryId.trim();
  if (!clean || clean.length < 4) {
    throw new InputError('Advisory ID must be an OSV or GHSA identifier such as "GHSA-rv95-896h-c2vc".');
  }
  return clean;
}

async function fetchJson<T>(fetchText: FetchText, url: string, cacheTtl = 1800): Promise<T> {
  const raw = await fetchText(url, { cacheTtl });
  try {
    return JSON.parse(raw) as T;
  } catch {
    throw new Error('Upstream deps.dev API returned invalid JSON.');
  }
}

export async function getPackageInfo(
  fetchText: FetchText,
  args: { system: string; name: string; limit?: number }
): Promise<Record<string, unknown> & { summary: string }> {
  const system = normalizeSystem(args.system);
  const name = normalizePackageName(args.name);
  const limit = Math.min(Math.max(args.limit ?? 15, 1), 100);
  const url = `${API_BASE}/systems/${encodeURIComponent(system)}/packages/${encodeURIComponent(name)}`;
  const data = await fetchJson<{
    packageKey?: { system?: string; name?: string };
    versions?: Array<{
      versionKey?: { system?: string; name?: string; version?: string };
      publishedAt?: string;
      isDefault?: boolean;
      isDeprecated?: boolean;
      deprecatedReason?: string;
    }>;
  }>(fetchText, url, 1800);

  const versions = data.versions ?? [];
  const defaultVer = versions.find((v) => v.isDefault);
  const sorted = [...versions].sort((a, b) => (b.publishedAt ?? '').localeCompare(a.publishedAt ?? ''));
  const recentVersions = sorted.slice(0, limit).map((v) => ({
    version: v.versionKey?.version ?? '',
    published_at: v.publishedAt ?? null,
    is_default: Boolean(v.isDefault),
    is_deprecated: Boolean(v.isDeprecated),
    deprecated_reason: v.deprecatedReason || null,
  }));

  const defaultVersionStr = defaultVer?.versionKey?.version ?? recentVersions[0]?.version ?? 'unknown';
  const summary = `${data.packageKey?.system ?? system.toUpperCase()} package ${data.packageKey?.name ?? name} has ${versions.length} indexed versions (default: ${defaultVersionStr}).`;

  return {
    summary,
    system: data.packageKey?.system ?? system.toUpperCase(),
    name: data.packageKey?.name ?? name,
    total_versions: versions.length,
    default_version: defaultVersionStr,
    recent_versions: recentVersions,
    source_url: url,
  };
}

export async function getVersionDetails(
  fetchText: FetchText,
  args: { system: string; name: string; version: string }
): Promise<Record<string, unknown> & { summary: string }> {
  const system = normalizeSystem(args.system);
  const name = normalizePackageName(args.name);
  const version = normalizeVersion(args.version);
  const url = `${API_BASE}/systems/${encodeURIComponent(system)}/packages/${encodeURIComponent(name)}/versions/${encodeURIComponent(version)}`;
  const data = await fetchJson<{
    versionKey?: { system?: string; name?: string; version?: string };
    publishedAt?: string;
    isDefault?: boolean;
    isDeprecated?: boolean;
    deprecatedReason?: string;
    licenses?: string[];
    advisoryKeys?: Array<{ id?: string }>;
    links?: Array<{ label?: string; url?: string }>;
    slsaProvenances?: Array<{ sourceRepository?: string; commit?: string; url?: string; verified?: boolean }>;
    attestations?: Array<{ type?: string; url?: string; verified?: boolean }>;
    registries?: string[];
    relatedProjects?: Array<{
      projectKey?: { id?: string };
      relationProvenance?: string;
      relationType?: string;
    }>;
  }>(fetchText, url, 3600);

  const advisories = (data.advisoryKeys ?? []).map((a) => a.id).filter(Boolean) as string[];
  const licenses = data.licenses ?? [];
  const projects = (data.relatedProjects ?? []).map((p) => ({
    project_id: p.projectKey?.id ?? '',
    relation_type: p.relationType ?? null,
    provenance: p.relationProvenance ?? null,
  }));

  const summary = `${data.versionKey?.name ?? name}@${data.versionKey?.version ?? version} (${data.versionKey?.system ?? system.toUpperCase()}): licenses [${licenses.join(', ') || 'none'}], ${advisories.length} advisories, ${projects.length} related projects.`;

  return {
    summary,
    system: data.versionKey?.system ?? system.toUpperCase(),
    name: data.versionKey?.name ?? name,
    version: data.versionKey?.version ?? version,
    published_at: data.publishedAt ?? null,
    is_default: Boolean(data.isDefault),
    is_deprecated: Boolean(data.isDeprecated),
    deprecated_reason: data.deprecatedReason || null,
    licenses,
    advisory_ids: advisories,
    slsa_provenances: data.slsaProvenances ?? [],
    attestations: data.attestations ?? [],
    related_projects: projects,
    links: data.links ?? [],
    registries: data.registries ?? [],
    source_url: url,
  };
}

export async function getDependencyGraph(
  fetchText: FetchText,
  args: { system: string; name: string; version: string; limit?: number }
): Promise<Record<string, unknown> & { summary: string }> {
  const system = normalizeSystem(args.system);
  const name = normalizePackageName(args.name);
  const version = normalizeVersion(args.version);
  const limit = Math.min(Math.max(args.limit ?? 50, 1), 250);
  const url = `${API_BASE}/systems/${encodeURIComponent(system)}/packages/${encodeURIComponent(name)}/versions/${encodeURIComponent(version)}:dependencies`;
  const data = await fetchJson<{
    nodes?: Array<{
      versionKey?: { system?: string; name?: string; version?: string };
      bundled?: boolean;
      relation?: string;
      errors?: string[];
    }>;
    edges?: Array<{ fromNode?: number; toNode?: number; requirement?: string }>;
    error?: string;
  }>(fetchText, url, 3600);

  const nodes = data.nodes ?? [];
  const edges = data.edges ?? [];
  const direct = nodes.filter((n) => n.relation === 'DIRECT');
  const indirect = nodes.filter((n) => n.relation === 'INDIRECT');
  const bundled = nodes.filter((n) => n.bundled);
  const errorNodes = nodes.filter((n) => (n.errors?.length ?? 0) > 0);

  const dependencies = nodes
    .filter((n) => n.relation !== 'SELF')
    .slice(0, limit)
    .map((n) => ({
      system: n.versionKey?.system ?? system.toUpperCase(),
      name: n.versionKey?.name ?? '',
      version: n.versionKey?.version ?? '',
      relation: n.relation ?? 'UNKNOWN',
      bundled: Boolean(n.bundled),
      errors: n.errors ?? [],
    }));

  const summary = `${name}@${version} resolves to ${direct.length} direct and ${indirect.length} indirect dependencies (${nodes.length} nodes, ${edges.length} edges).`;

  return {
    summary,
    system: system.toUpperCase(),
    name,
    version,
    total_nodes: nodes.length,
    total_edges: edges.length,
    direct_count: direct.length,
    indirect_count: indirect.length,
    bundled_count: bundled.length,
    error_node_count: errorNodes.length,
    graph_error: data.error || null,
    dependencies,
    source_url: url,
  };
}

export async function getProjectScorecard(
  fetchText: FetchText,
  args: { project_id: string }
): Promise<Record<string, unknown> & { summary: string }> {
  const projectId = normalizeProjectId(args.project_id);
  const url = `${API_BASE}/projects/${encodeURIComponent(projectId)}`;
  const data = await fetchJson<{
    projectKey?: { id?: string };
    openIssuesCount?: number;
    starsCount?: number;
    forksCount?: number;
    license?: string;
    description?: string;
    homepage?: string;
    scorecard?: {
      date?: string;
      overallScore?: number;
      repository?: { name?: string; commit?: string };
      scorecard?: { version?: string; commit?: string };
      checks?: Array<{
        name?: string;
        score?: number;
        reason?: string;
        documentation?: { shortDescription?: string; url?: string };
      }>;
    };
  }>(fetchText, url, 3600);

  const checks = (data.scorecard?.checks ?? []).map((c) => ({
    name: c.name ?? '',
    score: c.score ?? null,
    reason: c.reason ?? null,
    description: c.documentation?.shortDescription ?? null,
  }));

  const overall = data.scorecard?.overallScore ?? null;
  const summary = `${data.projectKey?.id ?? projectId}: OpenSSF Scorecard ${overall !== null ? `${overall}/10` : 'unavailable'}, ${data.starsCount ?? 0} stars, ${data.forksCount ?? 0} forks, license ${data.license || 'unknown'}.`;

  return {
    summary,
    project_id: data.projectKey?.id ?? projectId,
    description: data.description || null,
    homepage: data.homepage || null,
    license: data.license || null,
    stars: data.starsCount ?? null,
    forks: data.forksCount ?? null,
    open_issues: data.openIssuesCount ?? null,
    scorecard_date: data.scorecard?.date ?? null,
    overall_score: overall,
    scorecard_version: data.scorecard?.scorecard?.version ?? null,
    repository_commit: data.scorecard?.repository?.commit ?? null,
    checks,
    source_url: url,
  };
}

export async function getAdvisory(
  fetchText: FetchText,
  args: { advisory_id: string }
): Promise<Record<string, unknown> & { summary: string }> {
  const advisoryId = normalizeAdvisoryId(args.advisory_id);
  const url = `${API_BASE}/advisories/${encodeURIComponent(advisoryId)}`;
  const data = await fetchJson<{
    advisoryKey?: { id?: string };
    url?: string;
    title?: string;
    aliases?: string[];
    cvss3Score?: number;
    cvss3Vector?: string;
  }>(fetchText, url, 3600);

  const id = data.advisoryKey?.id ?? advisoryId;
  const score = data.cvss3Score ?? null;
  const aliases = data.aliases ?? [];
  const summary = `${id}: ${data.title ?? 'Security advisory'} (CVSS3 ${score !== null ? score : 'N/A'}, aliases: ${aliases.join(', ') || 'none'}).`;

  return {
    summary,
    advisory_id: id,
    title: data.title ?? null,
    aliases,
    cvss3_score: score,
    cvss3_vector: data.cvss3Vector ?? null,
    reference_url: data.url ?? null,
    source_url: url,
  };
}
