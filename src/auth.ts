import { createRemoteJWKSet, jwtVerify } from "jose";
import type { Env } from "./types";

export interface User { email: string; admin: boolean }

let jwks: ReturnType<typeof createRemoteJWKSet> | null = null;

function cookie(req: Request, name: string): string | null {
  const c = req.headers.get("cookie") || "";
  for (const part of c.split(/;\s*/)) {
    const i = part.indexOf("=");
    if (i > 0 && part.slice(0, i) === name) return decodeURIComponent(part.slice(i + 1));
  }
  return null;
}

/**
 * Identifie le collaborateur. Trois modes :
 * - access     : Cloudflare Access devant le Worker (recommandé). Le jeton signé par Cloudflare est vérifié ici.
 * - shared-jwt : le hub pose un cookie JWT HS256 sur le domaine commun ; le radar le vérifie avec le même secret.
 * - dev        : développement local uniquement (refusé si ENVIRONMENT n'est pas "dev").
 */
export async function authenticate(req: Request, env: Env): Promise<User | null> {
  let email: string | null = null;
  try {
    if (env.AUTH_MODE === "access") {
      const token = req.headers.get("cf-access-jwt-assertion") || cookie(req, "CF_Authorization");
      if (!token) return null;
      // Noms utilisés par Cloudflare dans la fenêtre « Enable Cloudflare Access » : TEAM_DOMAIN, POLICY_AUD.
      const team = String(env.TEAM_DOMAIN || env.ACCESS_TEAM_DOMAIN || "").trim().replace(/^https?:\/\//, "").replace(/\/+$/, "");
      const aud = String(env.POLICY_AUD || env.ACCESS_AUD || "").trim();
      if (!team || !aud) return null;
      jwks ??= createRemoteJWKSet(new URL(`https://${team}/cdn-cgi/access/certs`));
      const { payload } = await jwtVerify(token, jwks, { issuer: `https://${team}`, audience: aud });
      email = typeof payload.email === "string" ? payload.email : null;
    } else if (env.AUTH_MODE === "shared-jwt") {
      const token = cookie(req, env.HUB_COOKIE_NAME || "fojow_session");
      if (!token || !env.HUB_JWT_SECRET) return null;
      const { payload } = await jwtVerify(token, new TextEncoder().encode(env.HUB_JWT_SECRET), { algorithms: ["HS256"] });
      email = typeof payload.email === "string" ? payload.email : null;
    } else if (env.AUTH_MODE === "dev" && env.ENVIRONMENT === "dev") {
      email = env.DEV_USER_EMAIL || "dev@fojow.fr";
    }
  } catch {
    return null;
  }
  if (!email) return null;
  email = email.toLowerCase();
  const admins = (env.ADMIN_EMAILS || "").toLowerCase().split(",").map(s => s.trim()).filter(Boolean);
  return { email, admin: admins.includes(email) };
}
