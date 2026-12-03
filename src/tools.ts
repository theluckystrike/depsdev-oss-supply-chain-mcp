// Tool registry shared by the stdio and Cloudflare Worker entries.
import { McpServer } from '@modelcontextprotocol/sdk/server/mcp.js';
import { z } from 'zod';
import {
  getAdvisory,
  getDependencyGraph,
  getPackageInfo,
  getProjectScorecard,
  getVersionDetails,
  InputError,
  REPO,
} from './core.js';
import type { FetchText } from './types.js';

export const VERSION = '1.0.0';

export const META = {
  alias: 'depsdev-oss-supply-chain',
  metaDescription:
    'Live Google Open Source Insights (deps.dev) MCP server for package versions, transitive dependency graphs, OpenSSF Scorecard security ratings, and vulnerability advisories.',
  intro:
    'Live open-source package intelligence, dependency trees, OpenSSF Scorecard security checks, and vulnerability advisories read directly from Google Open Source Insights (api.deps.dev).',
};

export const TOOL_INFO = [
  {
    name: 'get_package_info',
    blurb: 'Look up any npm, PyPI, Go, Cargo, Maven, or NuGet package to inspect its default version, release history, and deprecation flags.',
  },
  {
    name: 'get_version_details',
    blurb: 'Inspect a specific package version for licenses, known advisory IDs, SLSA provenances, attestations, and linked source repositories.',
  },
  {
    name: 'get_dependency_graph',
    blurb: 'Resolve the full direct and transitive dependency graph for any package version across supported ecosystems.',
  },
  {
    name: 'get_project_scorecard',
    blurb: 'Fetch OpenSSF Scorecard security scores, check-by-check reasons, stars, forks, and license metadata for a GitHub, GitLab, or Bitbucket repository.',
  },
  {
    name: 'get_advisory',
    blurb: 'Retrieve vulnerability advisory details by OSV or GHSA identifier including title, CVE aliases, CVSS v3 score, and vector string.',
  },
];

const RO = { readOnlyHint: true, destructiveHint: false, idempotentHint: true, openWorldHint: true } as const;

const SYSTEM_ENUM = z.enum(['npm', 'pypi', 'go', 'cargo', 'maven', 'nuget']);

function ok(data: Record<string, unknown> & { summary: string }) {
  return {
    content: [{ type: 'text' as const, text: `${data.summary}\n\n${JSON.stringify(data, null, 2)}` }],
    structuredContent: data,
  };
}

function fail(e: unknown) {
  const msg = e instanceof Error ? e.message : String(e);
  return {
    isError: true,
    content: [{ type: 'text' as const, text: `${e instanceof InputError ? 'Error' : 'Upstream deps.dev API error'}: ${msg}` }],
  };
}

const wrap = <A>(fn: (a: A) => Promise<Record<string, unknown> & { summary: string }>) => async (a: A) => {
  try {
    return ok(await fn(a));
  } catch (e) {
    return fail(e);
  }
};

export function createServer(fetchText: FetchText): McpServer {
  const server = new McpServer({ name: REPO, version: VERSION });

  server.registerTool(
    'get_package_info',
    {
      title: 'Get package versions and metadata',
      description:
        'Look up an open-source package on Google Open Source Insights (deps.dev) across npm, PyPI, Go, Cargo, Maven, or NuGet. Returns total indexed versions, default version, recent releases, and deprecation notices.',
      inputSchema: {
        system: SYSTEM_ENUM.describe('Package ecosystem ("npm", "pypi", "go", "cargo", "maven", or "nuget").'),
        name: z.string().min(1).describe('Package name (e.g. "express", "requests", "golang.org/x/net", "serde").'),
        limit: z.number().int().min(1).max(100).optional().describe('Recent versions to return (1 to 100). Default 15.'),
      },
      annotations: { title: 'Get package versions and metadata', ...RO },
    },
    wrap((a: any) => getPackageInfo(fetchText, a))
  );

  server.registerTool(
    'get_version_details',
    {
      title: 'Get package version security details',
      description:
        'Retrieve full metadata for a specific package version including SPDX licenses, linked security advisory IDs, SLSA provenances, attestations, and associated source repositories.',
      inputSchema: {
        system: SYSTEM_ENUM.describe('Package ecosystem ("npm", "pypi", "go", "cargo", "maven", or "nuget").'),
        name: z.string().min(1).describe('Package name (e.g. "express", "lodash", "requests").'),
        version: z.string().min(1).describe('Exact version string (e.g. "4.21.2", "2.32.3").'),
      },
      annotations: { title: 'Get package version security details', ...RO },
    },
    wrap((a: any) => getVersionDetails(fetchText, a))
  );

  server.registerTool(
    'get_dependency_graph',
    {
      title: 'Resolve package dependency graph',
      description:
        'Resolve the transitive dependency graph for a specific package version. Returns counts of direct, indirect, bundled, and errored dependencies alongside a structured node list.',
      inputSchema: {
        system: SYSTEM_ENUM.describe('Package ecosystem ("npm", "pypi", "go", "cargo", "maven", or "nuget").'),
        name: z.string().min(1).describe('Package name (e.g. "express", "axios", "tokio").'),
        version: z.string().min(1).describe('Exact version string (e.g. "4.21.2").'),
        limit: z.number().int().min(1).max(250).optional().describe('Maximum dependency nodes to list (1 to 250). Default 50.'),
      },
      annotations: { title: 'Resolve package dependency graph', ...RO },
    },
    wrap((a: any) => getDependencyGraph(fetchText, a))
  );

  server.registerTool(
    'get_project_scorecard',
    {
      title: 'Get OpenSSF Scorecard for repository',
      description:
        'Fetch OpenSSF Scorecard security checks, overall score (0 to 10), repository stars, forks, open issues, and license for a source code repository such as "github.com/expressjs/express".',
      inputSchema: {
        project_id: z
          .string()
          .min(5)
          .describe('Repository identifier or URL (e.g. "github.com/expressjs/express" or "https://github.com/psf/requests").'),
      },
      annotations: { title: 'Get OpenSSF Scorecard for repository', ...RO },
    },
    wrap((a: any) => getProjectScorecard(fetchText, a))
  );

  server.registerTool(
    'get_advisory',
    {
      title: 'Get security advisory details',
      description:
        'Look up a security advisory by OSV or GHSA identifier (e.g. "GHSA-rv95-896h-c2vc"). Returns title, CVE aliases, CVSS v3 score, CVSS vector, and OSV reference URL.',
      inputSchema: {
        advisory_id: z.string().min(4).describe('OSV or GHSA advisory ID (e.g. "GHSA-rv95-896h-c2vc").'),
      },
      annotations: { title: 'Get security advisory details', ...RO },
    },
    wrap((a: any) => getAdvisory(fetchText, a))
  );

  return server;
}
