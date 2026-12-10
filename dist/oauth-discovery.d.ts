import express from 'express';
import type { OAuthServerProvider } from '@modelcontextprotocol/sdk/server/auth/provider.js';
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
export declare function resolveMcpResourceUrl(baseUrl: string): URL;
/**
 * Monta as rotas OAuth 2.1 + Protected Resource Metadata (RFC 9728) para o endpoint /mcp.
 *
 * Reason: o mcpAuthRouter com resourceServerUrl=/mcp publica apenas o path específico
 * (/.well-known/oauth-protected-resource/mcp). Mantemos também o alias na raiz
 * (/.well-known/oauth-protected-resource) para clientes que fazem fallback na raiz.
 */
export declare function createOAuthDiscovery(options: OAuthDiscoveryOptions): OAuthDiscoveryResult;
//# sourceMappingURL=oauth-discovery.d.ts.map