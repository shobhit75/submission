/**
 * Twiggy intentionally uses its own hashed bearer-token authentication
 * (helpers/twiggyCommerce.tsx), not the Floot starter's cookie-session agent.
 *
 * This fail-closed compatibility shim keeps unused starter endpoints from
 * breaking the app build. It never fabricates a user or grants access.
 */
export type ServerUserSession = {
  user: { id: string; role?: string; name?: string; displayName?: string };
};

export async function getServerUserSession(_request: Request): Promise<ServerUserSession> {
  throw new Error("Cookie-session endpoints are disabled in Twiggy. Authenticate with a Twiggy bearer token.");
}
