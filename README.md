# depsdev-oss-supply-chain-mcp

Live open-source package metadata, transitive dependency graphs, OpenSSF Scorecard security ratings, and vulnerability advisories from Google Open Source Insights (`api.deps.dev`) over Model Context Protocol (MCP). AppSec engineers, DevSecOps teams, and software architects can audit npm, PyPI, Go, Cargo, Maven, and NuGet packages with zero API keys and zero sign-up. It works right away.

## Hosted endpoint

Point any Streamable HTTP MCP client at the free hosted Cloudflare Worker endpoint.

```text
https://depsdev-oss-supply-chain-mcp.lipmichal.workers.dev/mcp
```

## Available tools

| Tool | Purpose |
| --- | --- |
| `get_package_info` | Look up package versions, default release, timestamps, and deprecation flags across npm, PyPI, Go, Cargo, Maven, and NuGet |
| `get_version_details` | Inspect SPDX licenses, linked advisory IDs, SLSA provenances, attestations, and source repositories for a package version |
| `get_dependency_graph` | Resolve direct and indirect transitive dependencies with node and edge counts for any package release |
| `get_project_scorecard` | Fetch OpenSSF Scorecard overall score, individual security check results, stars, forks, and license for a repository |
| `get_advisory` | Retrieve OSV and GHSA security advisory details including title, CVE aliases, CVSS v3 score, and vector string |

## Client configuration

Add the remote URL to Claude Desktop, Cursor, or VS Code MCP settings.

```json
{
  "mcpServers": {
    "depsdev-oss-supply-chain": {
      "url": "https://depsdev-oss-supply-chain-mcp.lipmichal.workers.dev/mcp"
    }
  }
}
```

## Run locally over stdio

You can also run this server locally on Node 20 or newer over stdio.

```bash
npm install
npm run build
npm start
```

## Compliance and reliability

Every upstream call to `api.deps.dev` sends a clear `User-Agent` header (`mcpstamp-depsdev/1.0 (mailto:hello@mcpstamp.com)`). Cloudflare edge caching applies strictly to HTTP 2xx answers, so transient upstream failures don't get stuck in cache. All five tools declare read-only, non-destructive, idempotent, open-world annotations, and the Worker negotiates protocol version `2026-07-28` cleanly to `2025-11-25`.

## More MCP Servers and Readiness Check

This server belongs to the public MCP directory maintained by MCPStamp and Zovo.

- [Free live-data MCP directory](https://www.mcpstamp.com/free-servers/) with hosted keyless endpoints and client setup guides.
- [Free MCP readiness checker](https://www.mcpstamp.com/check/) to score any MCP server for Claude, ChatGPT, and registry submission.
- [MCP Readiness Audit ($490)](https://www.mcpstamp.com/services/#audit) for teams shipping a production server who want a hands-on security, schema, and store review.
- [Zovo Pro MCP Bundle ($39 one-time)](https://mcp.zovo.one/buy/bundle?src=gh.depsdev-oss-supply-chain-mcp) with hosted commercial servers and priority endpoints.
