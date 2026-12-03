import { describe, expect, it } from 'vitest';
import {
  getAdvisory,
  getDependencyGraph,
  getPackageInfo,
  getProjectScorecard,
  getVersionDetails,
  InputError,
  normalizeAdvisoryId,
  normalizeProjectId,
  normalizeSystem,
} from '../src/core.js';
import worker, { normalizeProtocolVersion } from '../src/worker.js';
import type { FetchText } from '../src/types.js';

const mockPackage = JSON.stringify({
  packageKey: { system: 'NPM', name: 'express' },
  versions: [
    { versionKey: { system: 'NPM', name: 'express', version: '4.21.1' }, publishedAt: '2024-10-08T12:00:00Z', isDefault: false, isDeprecated: false },
    { versionKey: { system: 'NPM', name: 'express', version: '4.21.2' }, publishedAt: '2024-12-05T22:31:40Z', isDefault: true, isDeprecated: false },
    { versionKey: { system: 'NPM', name: 'express', version: '0.14.0' }, publishedAt: '2010-12-29T19:38:25Z', isDefault: false, isDeprecated: true, deprecatedReason: '0.x deprecated' },
  ],
});

const mockVersion = JSON.stringify({
  versionKey: { system: 'NPM', name: 'express', version: '4.21.2' },
  publishedAt: '2024-12-05T22:31:40Z',
  isDefault: true,
  isDeprecated: false,
  licenses: ['MIT'],
  advisoryKeys: [{ id: 'GHSA-rv95-896h-c2vc' }],
  slsaProvenances: [],
  attestations: [],
  registries: ['https://registry.npmjs.org/'],
  relatedProjects: [{ projectKey: { id: 'github.com/expressjs/express' }, relationType: 'SOURCE_REPO', relationProvenance: 'UNVERIFIED_METADATA' }],
  links: [{ label: 'HOMEPAGE', url: 'https://expressjs.com/' }],
});

const mockDeps = JSON.stringify({
  nodes: [
    { versionKey: { system: 'NPM', name: 'express', version: '4.21.2' }, bundled: false, relation: 'SELF', errors: [] },
    { versionKey: { system: 'NPM', name: 'accepts', version: '1.3.8' }, bundled: false, relation: 'DIRECT', errors: [] },
    { versionKey: { system: 'NPM', name: 'mime-types', version: '2.1.35' }, bundled: false, relation: 'INDIRECT', errors: [] },
  ],
  edges: [
    { fromNode: 0, toNode: 1, requirement: '~1.3.8' },
    { fromNode: 1, toNode: 2, requirement: '~2.1.34' },
  ],
});

const mockProject = JSON.stringify({
  projectKey: { id: 'github.com/expressjs/express' },
  openIssuesCount: 267,
  starsCount: 69765,
  forksCount: 25748,
  license: 'MIT',
  description: 'Fast web framework for node.',
  homepage: 'https://expressjs.com',
  scorecard: {
    date: '2026-08-24T00:00:00Z',
    overallScore: 7.4,
    repository: { name: 'github.com/expressjs/express', commit: 'abc123' },
    scorecard: { version: 'v5.5.1' },
    checks: [{ name: 'Maintained', score: 10, reason: '17 commits found', documentation: { shortDescription: 'Actively maintained' } }],
  },
});

const mockAdvisory = JSON.stringify({
  advisoryKey: { id: 'GHSA-rv95-896h-c2vc' },
  url: 'https://osv.dev/vulnerability/GHSA-rv95-896h-c2vc',
  title: 'Express.js Open Redirect in malformed URLs',
  aliases: ['CVE-2024-29041'],
  cvss3Score: 6.1,
  cvss3Vector: 'CVSS:3.1/AV:N/AC:L/PR:N/UI:R/S:C/C:L/I:L/A:N',
});

const stubFetch: FetchText = async (url) => {
  if (url.endsWith(':dependencies')) return mockDeps;
  if (url.includes('/versions/')) return mockVersion;
  if (url.includes('/packages/')) return mockPackage;
  if (url.includes('/projects/')) return mockProject;
  if (url.includes('/advisories/')) return mockAdvisory;
  throw new Error(`Unexpected URL: ${url}`);
};

describe('depsdev-oss-supply-chain-mcp core', () => {
  it('normalizes supported ecosystems and rejects invalid ones', () => {
    expect(normalizeSystem('NPM')).toBe('npm');
    expect(normalizeSystem(' PyPI ')).toBe('pypi');
    expect(() => normalizeSystem('ruby')).toThrow(InputError);
  });

  it('normalizes project IDs from full GitHub URLs and rejects invalid IDs', () => {
    expect(normalizeProjectId('https://github.com/expressjs/express.git/')).toBe('github.com/expressjs/express');
    expect(() => normalizeProjectId('invalid')).toThrow(InputError);
  });

  it('normalizes advisory IDs and rejects short inputs', () => {
    expect(normalizeAdvisoryId(' GHSA-rv95-896h-c2vc ')).toBe('GHSA-rv95-896h-c2vc');
    expect(() => normalizeAdvisoryId('abc')).toThrow(InputError);
  });

  it('returns sorted package versions and default version in getPackageInfo', async () => {
    const res = await getPackageInfo(stubFetch, { system: 'npm', name: 'express', limit: 2 });
    expect(res.total_versions).toBe(3);
    expect(res.default_version).toBe('4.21.2');
    expect((res.recent_versions as unknown[]).length).toBe(2);
    expect(res.summary).toContain('express');
  });

  it('URL-encodes scoped package names properly', async () => {
    let seenUrl = '';
    const spy: FetchText = async (url) => {
      seenUrl = url;
      return mockPackage;
    };
    await getPackageInfo(spy, { system: 'npm', name: '@types/node' });
    expect(seenUrl).toContain('/packages/%40types%2Fnode');
  });

  it('returns licenses, advisories, and related projects in getVersionDetails', async () => {
    const res = await getVersionDetails(stubFetch, { system: 'npm', name: 'express', version: '4.21.2' });
    expect(res.licenses).toEqual(['MIT']);
    expect(res.advisory_ids).toEqual(['GHSA-rv95-896h-c2vc']);
    expect((res.related_projects as Array<{ project_id: string }>)[0].project_id).toBe('github.com/expressjs/express');
  });

  it('summarizes direct and indirect nodes in getDependencyGraph', async () => {
    const res = await getDependencyGraph(stubFetch, { system: 'npm', name: 'express', version: '4.21.2' });
    expect(res.direct_count).toBe(1);
    expect(res.indirect_count).toBe(1);
    expect(res.total_nodes).toBe(3);
    expect(res.total_edges).toBe(2);
    expect((res.dependencies as unknown[]).length).toBe(2);
  });

  it('returns OpenSSF Scorecard checks in getProjectScorecard', async () => {
    const res = await getProjectScorecard(stubFetch, { project_id: 'https://github.com/expressjs/express' });
    expect(res.overall_score).toBe(7.4);
    expect(res.stars).toBe(69765);
    expect((res.checks as Array<{ name: string }>)[0].name).toBe('Maintained');
  });

  it('returns CVSS score and CVE aliases in getAdvisory', async () => {
    const res = await getAdvisory(stubFetch, { advisory_id: 'GHSA-rv95-896h-c2vc' });
    expect(res.cvss3_score).toBe(6.1);
    expect(res.aliases).toEqual(['CVE-2024-29041']);
  });
});

describe('depsdev-oss-supply-chain-mcp worker', () => {
  it('negotiates future protocol version 2026-07-28 down to latest supported', () => {
    const req = new Request('https://example.com/mcp', {
      method: 'POST',
      headers: { 'mcp-protocol-version': '2026-07-28' },
    });
    const norm = normalizeProtocolVersion(req);
    expect(norm.headers.get('mcp-protocol-version')).toBe('2025-11-25');
  });

  it('serves /health, /, OPTIONS, 405 on GET /mcp, and 404 on unknown paths', async () => {
    const health = await worker.fetch(new Request('https://example.com/health'));
    expect(health.status).toBe(200);
    expect(await health.json()).toEqual({ ok: true, name: 'depsdev-oss-supply-chain-mcp', version: '1.0.0' });

    const home = await worker.fetch(new Request('https://example.com/'));
    expect(home.status).toBe(200);
    expect(await home.text()).toContain('depsdev-oss-supply-chain-mcp');

    const opt = await worker.fetch(new Request('https://example.com/mcp', { method: 'OPTIONS' }));
    expect(opt.status).toBe(204);

    const getMcp = await worker.fetch(new Request('https://example.com/mcp', { method: 'GET' }));
    expect(getMcp.status).toBe(405);

    const notFound = await worker.fetch(new Request('https://example.com/nope'));
    expect(notFound.status).toBe(404);
  });

  it('handles MCP initialize and tools/list with Grade A annotations', async () => {
    const initRes = await worker.fetch(
      new Request('https://example.com/mcp', {
        method: 'POST',
        headers: {
          'content-type': 'application/json',
          accept: 'application/json, text/event-stream',
          'mcp-protocol-version': '2026-07-28',
        },
        body: JSON.stringify({
          jsonrpc: '2.0',
          id: 1,
          method: 'initialize',
          params: {
            protocolVersion: '2026-07-28',
            capabilities: {},
            clientInfo: { name: 'vitest', version: '1.0.0' },
          },
        }),
      })
    );
    expect(initRes.status).toBe(200);
    const initJson = (await initRes.json()) as { result: { serverInfo: { name: string } } };
    expect(initJson.result.serverInfo.name).toBe('depsdev-oss-supply-chain-mcp');

    const listRes = await worker.fetch(
      new Request('https://example.com/mcp', {
        method: 'POST',
        headers: {
          'content-type': 'application/json',
          accept: 'application/json, text/event-stream',
          'mcp-protocol-version': '2026-07-28',
        },
        body: JSON.stringify({ jsonrpc: '2.0', id: 2, method: 'tools/list', params: {} }),
      })
    );
    expect(listRes.status).toBe(200);
    const listJson = (await listRes.json()) as { result: { tools: Array<{ name: string; annotations: Record<string, unknown> }> } };
    expect(listJson.result.tools.length).toBe(5);
    for (const tool of listJson.result.tools) {
      expect(tool.annotations.readOnlyHint).toBe(true);
      expect(tool.annotations.destructiveHint).toBe(false);
      expect(tool.annotations.idempotentHint).toBe(true);
      expect(tool.annotations.openWorldHint).toBe(true);
    }
  });
});
