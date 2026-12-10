import express from 'express';
import {
  mcpAuthRouter,
  getOAuthProtectedResourceMetadataUrl,
} from '@modelcontextprotocol/sdk/server/auth/router.js';
import { metadataHandler } from '@modelcontextprotocol/sdk/server/auth/handlers/metadata.js';
import type { OAuthServerProvider } from '@modelcontextprotocol/sdk/server/auth/provider.js';
import type { OAuthProtectedResourceMetadata } from '@modelcontextprotocol/sdk/shared/auth.js';

export interface OAuthDiscoveryOptions {
  baseUrl: string;
  provider: OAuthServerProvider;
  serviceDocumentationUrl: URL;
}

export interface OAuthDiscoveryResult {
  authRouter: express.Router;
  resourceServerUrl: URL;
  resourceMetadataUrl: string;
}

/** Resolve a URL do recurso protegido (/mcp) a partir da BASE_URL. */
export function resolveMcpResourceUrl(baseUrl: string): URL {
  const normalizedBase = baseUrl.endsWith('/') ? baseUrl : `${baseUrl}/`;
  return new URL('mcp', normalizedBase);
}

/**
 * Monta as rotas OAuth 2.1 + Protected Resource Metadata (RFC 9728) para o endpoint /mcp.
 *
 * Reason: o mcpAuthRouter com resourceServerUrl=/mcp publica apenas o path específico
 * (/.well-known/oauth-protected-resource/mcp). Mantemos também o alias na raiz
 * (/.well-known/oauth-protected-resource) para clientes que fazem fallback na raiz.
 */
export function createOAuthDiscovery(options: OAuthDiscoveryOptions): OAuthDiscoveryResult {
  const issuerUrl = new URL(options.baseUrl);
  const resourceServerUrl = resolveMcpResourceUrl(options.baseUrl);
  const resourceMetadataUrl = getOAuthProtectedResourceMetadataUrl(resourceServerUrl);

  const authRouter = express.Router();
  authRouter.use(
    mcpAuthRouter({
      provider: options.provider,
      issuerUrl,
      baseUrl: issuerUrl,
      resourceServerUrl,
      serviceDocumentationUrl: options.serviceDocumentationUrl,
    }),
  );

  const protectedResourceMetadata: OAuthProtectedResourceMetadata = {
    resource: resourceServerUrl.href,
    authorization_servers: [issuerUrl.href],
    resource_documentation: options.serviceDocumentationUrl.href,
  };
  authRouter.use('/.well-known/oauth-protected-resource', metadataHandler(protectedResourceMetadata));

  return {
    authRouter,
    resourceServerUrl,
    resourceMetadataUrl,
  };
}
