// Read-only MCP server at tanvir.wiki/mcp, plus search for agents at
// tanvir.wiki/.well-known/search?q=. It serves data that is already public
// on the site: no secrets, no storage, no login, and nothing a caller sends is
// ever used to build a URL.
// Deploy: cd worker && npm ci && wrangler deploy && node test.mjs https://tanvir.wiki
import { createMcpHandler, McpServer } from '@modelcontextprotocol/server';
import { search } from './search.js';

const SITE = 'https://tanvir.wiki';
const VERSION = '1.0.0';

const TOOLS = {
  'get-profile': {
    path: '/llms.txt',
    description: "Get Tanvir Ibn Mizan's profile, work experience, projects and contact links as Markdown.",
  },
  'get-projects': {
    path: '/api/projects.json',
    description: "List Tanvir Ibn Mizan's projects as JSON, with a description, the tools used and the GitHub link.",
  },
};

const CARD = JSON.stringify({
  $schema: 'https://static.modelcontextprotocol.io/schemas/v1/server-card.schema.json',
  name: 'wiki.tanvir/profile',
  version: VERSION,
  title: 'Tanvir Ibn Mizan',
  description: 'Read the profile, work experience and projects of Tanvir Ibn Mizan. No sign-in needed.',
  websiteUrl: SITE,
  remotes: [{ type: 'streamable-http', url: `${SITE}/mcp` }],
});

async function read(path) {
  const res = await fetch(SITE + path, {
    redirect: 'manual', // a redirect is not ok below, so it can't lead off the site
    cf: { cacheTtl: 300, cacheEverything: true },
  });
  if (!res.ok) throw new Error('Source unavailable');
  return res.text();
}

const mcp = createMcpHandler(
  () => {
    const server = new McpServer({ name: 'tanvir.wiki', version: VERSION });
    for (const [name, { path, description }] of Object.entries(TOOLS)) {
      server.registerTool(
        name,
        { description, annotations: { readOnlyHint: true, openWorldHint: false } },
        async () => ({ content: [{ type: 'text', text: await read(path) }] }),
      );
    }
    return server;
  },
  { maxRequestBodySize: 16 * 1024, maxSubscriptions: 0 },
);

function secure(res) {
  const out = new Response(res.body, res);
  out.headers.set('X-Content-Type-Options', 'nosniff');
  out.headers.set('Content-Security-Policy', "default-src 'none'; frame-ancestors 'none'");
  if (!out.headers.has('Cache-Control')) out.headers.set('Cache-Control', 'no-store');
  return out;
}

const deny = (status, message, headers) => new Response(message, { status, headers });

async function handle(request, env) {
  const { hostname, pathname, searchParams } = new URL(request.url);
  if (hostname !== 'tanvir.wiki') return deny(404, 'Not found');

  const { success } = await env.LIMIT.limit({ key: request.headers.get('CF-Connecting-IP') ?? 'unknown' });
  if (!success) return deny(429, 'Too many requests', { 'Retry-After': '60' });

  const isRead = request.method === 'GET' || request.method === 'HEAD';

  if (pathname === '/.well-known/search') {
    if (!isRead) return deny(405, 'Method not allowed', { Allow: 'GET, HEAD' });
    const query = searchParams.get('q')?.trim();
    if (!query || query.length > 200) return deny(400, 'Add ?q= with 1 to 200 characters');
    return new Response(search(await read('/llms.txt'), query), {
      headers: { 'Content-Type': 'text/markdown; charset=utf-8', 'Cache-Control': 'public, max-age=300' },
    });
  }

  if (pathname === '/mcp/server-card') {
    if (!isRead) return deny(405, 'Method not allowed', { Allow: 'GET, HEAD' });
    return new Response(CARD, {
      headers: {
        'Content-Type': 'application/mcp-server-card+json',
        'Access-Control-Allow-Origin': '*',
        'Cache-Control': 'public, max-age=3600',
      },
    });
  }

  if (pathname !== '/mcp') return deny(404, 'Not found');
  if (request.method !== 'POST') return deny(405, 'Method not allowed', { Allow: 'POST' });
  // Only browsers send Origin. MCP apps don't, so other websites are the only thing this blocks.
  const origin = request.headers.get('Origin');
  if (origin && origin !== SITE) return deny(403, 'Forbidden');
  return mcp.fetch(request);
}

export default {
  async fetch(request, env) {
    try {
      return secure(await handle(request, env));
    } catch {
      return secure(deny(500, 'Internal error'));
    }
  },
};
