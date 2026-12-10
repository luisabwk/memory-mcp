import { describe, it, expect, afterEach } from 'vitest';
import express from 'express';
import type { Server } from 'node:http';
import type { AddressInfo } from 'node:net';
import { requireBearerAuth } from '@modelcontextprotocol/sdk/server/auth/middleware/bearerAuth.js';
import { InvalidTokenError } from '@modelcontextprotocol/sdk/server/auth/errors.js';
import type { OAuthServerProvider } from '@modelcontextprotocol/sdk/server/auth/provider.js';
import { resolveMcpResourceUrl, createOAuthDiscovery } from './oauth-discovery.js';

function makeStubProvider(validToken?: string): OAuthServerProvider {
  return {
    clientsStore: {
      getClient: async () => undefined,
      registerClient: async (client) => ({
        ...client,
        client_id: 'stub-client',
        client_id_issued_at: Math.floor(Date.now() / 1000),
      }),
    },
    authorize: async () => {},
    challengeForAuthorizationCode: async () => '',
    exchangeAuthorizationCode: async () => {
      throw new Error('not implemented');
    },
    exchangeRefreshToken: async () => {
      throw new Error('not implemented');
    },
    verifyAccessToken: async (token: string) => {
      if (validToken && token === validToken) {
        return {
          token,
          clientId: 'stub-client',
          scopes: [],
          expiresAt: Math.floor(Date.now() / 1000) + 3600,
          extra: { email: 'luisa.barwinski@gmail.com' },
        };
      }
      throw new InvalidTokenError('Invalid access token');
    },
  };
}

describe('resolveMcpResourceUrl', () => {
  it('anexa /mcp quando baseUrl não tem barra final', () => {
    expect(resolveMcpResourceUrl('https://memory.bloko.dev').href).toBe('https://memory.bloko.dev/mcp');
  });

  it('anexa /mcp sem barra dupla quando baseUrl tem barra final', () => {
    expect(resolveMcpResourceUrl('https://memory.bloko.dev/').href).toBe('https://memory.bloko.dev/mcp');
  });

  it('preserva prefixo de caminho quando baseUrl possui subpath', () => {
    expect(resolveMcpResourceUrl('https://memory.bloko.dev/v1').href).toBe('https://memory.bloko.dev/v1/mcp');
  });

  it('lança erro quando baseUrl é inválida', () => {
    expect(() => resolveMcpResourceUrl('not-a-valid-url')).toThrow();
  });
});

describe('createOAuthDiscovery (RFC 9728 + WWW-Authenticate)', () => {
  let server: Server | undefined;

  afterEach(async () => {
    if (!server) return;
    await new Promise<void>((resolve, reject) => {
      server!.close((err) => (err ? reject(err) : resolve()));
    });
    server = undefined;
  });

  async function startTestApp(baseUrl: string, validToken?: string): Promise<string> {
    const app = express();
    const provider = makeStubProvider(validToken);
    const discovery = createOAuthDiscovery({
      baseUrl,
      provider,
      serviceDocumentationUrl: new URL('https://github.com/luisabwk/memory-mcp'),
    });

    app.use(discovery.authRouter);
    app.all(
      '/mcp',
      requireBearerAuth({
        verifier: provider,
        resourceMetadataUrl: discovery.resourceMetadataUrl,
      }),
      (_req, res) => {
        res.status(200).json({ ok: true });
      },
    );

    server = await new Promise<Server>((resolve) => {
      const s = app.listen(0, '127.0.0.1', () => resolve(s));
    });
    const addr = server.address() as AddressInfo;
    return `http://127.0.0.1:${addr.port}`;
  }

  it('expõe /.well-known/oauth-protected-resource/mcp com resource apontando para /mcp', async () => {
    const localUrl = await startTestApp('https://memory.bloko.dev');
    const res = await fetch(`${localUrl}/.well-known/oauth-protected-resource/mcp`);

    expect(res.status).toBe(200);
    expect(res.headers.get('access-control-allow-origin')).toBe('*');
    const body = await res.json();
    expect(body).toEqual({
      resource: 'https://memory.bloko.dev/mcp',
      authorization_servers: ['https://memory.bloko.dev/'],
      resource_documentation: 'https://github.com/luisabwk/memory-mcp',
    });
  });

  it('mantém fallback em /.well-known/oauth-protected-resource na raiz com o mesmo metadata', async () => {
    const localUrl = await startTestApp('https://memory.bloko.dev');
    const res = await fetch(`${localUrl}/.well-known/oauth-protected-resource`);

    expect(res.status).toBe(200);
    expect(res.headers.get('access-control-allow-origin')).toBe('*');
    const body = await res.json();
    expect(body).toEqual({
      resource: 'https://memory.bloko.dev/mcp',
      authorization_servers: ['https://memory.bloko.dev/'],
      resource_documentation: 'https://github.com/luisabwk/memory-mcp',
    });
  });

  it('mantém /.well-known/oauth-authorization-server respondendo com metadados OAuth 2.1', async () => {
    const localUrl = await startTestApp('https://memory.bloko.dev');
    const res = await fetch(`${localUrl}/.well-known/oauth-authorization-server`);

    expect(res.status).toBe(200);
    const body = (await res.json()) as Record<string, unknown>;
    expect(body.issuer).toBe('https://memory.bloko.dev/');
    expect(body.authorization_endpoint).toBe('https://memory.bloko.dev/authorize');
    expect(body.token_endpoint).toBe('https://memory.bloko.dev/token');
    expect(body.registration_endpoint).toBe('https://memory.bloko.dev/register');
  });

  it('inclui resource_metadata no WWW-Authenticate do 401 quando /mcp é chamado sem token', async () => {
    const localUrl = await startTestApp('https://memory.bloko.dev');
    const res = await fetch(`${localUrl}/mcp`, { method: 'POST' });

    expect(res.status).toBe(401);
    const wwwAuth = res.headers.get('www-authenticate');
    expect(wwwAuth).toContain('Bearer ');
    expect(wwwAuth).toContain('resource_metadata="https://memory.bloko.dev/.well-known/oauth-protected-resource/mcp"');
  });

  it('inclui resource_metadata no WWW-Authenticate do 401 quando /mcp recebe token inválido', async () => {
    const localUrl = await startTestApp('https://memory.bloko.dev', 'valid-token');
    const res = await fetch(`${localUrl}/mcp`, {
      method: 'POST',
      headers: { Authorization: 'Bearer wrong-token' },
    });

    expect(res.status).toBe(401);
    const wwwAuth = res.headers.get('www-authenticate');
    expect(wwwAuth).toContain('resource_metadata="https://memory.bloko.dev/.well-known/oauth-protected-resource/mcp"');
  });

  it('permite acesso a /mcp quando Bearer token é válido', async () => {
    const localUrl = await startTestApp('https://memory.bloko.dev', 'valid-token');
    const res = await fetch(`${localUrl}/mcp`, {
      method: 'POST',
      headers: { Authorization: 'Bearer valid-token' },
    });

    expect(res.status).toBe(200);
    expect(await res.json()).toEqual({ ok: true });
  });

  it('retorna 404 para subpath desconhecido sob /.well-known/oauth-protected-resource', async () => {
    const localUrl = await startTestApp('https://memory.bloko.dev');
    const res = await fetch(`${localUrl}/.well-known/oauth-protected-resource/other`);

    expect(res.status).toBe(404);
  });
});
