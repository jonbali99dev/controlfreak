import { passkeyActor } from "./passkeys";
import { createRemoteJWKSet, jwtVerify } from "jose";
import { ActionError, type Actor } from "../domain/contracts";
export interface AuthEnv {
  DB?: D1Database;
  AUTH_MODE?: string;
  APP_ORIGIN?: string;
  PASSKEY_RP_ID?: string;
  ACCESS_TEAM_DOMAIN?: string;
  ACCESS_AUD?: string;
  OWNER_EMAIL?: string;
}
export async function browserActor(
  request: Request,
  env: AuthEnv,
): Promise<Actor> {
  if (
    env.AUTH_MODE === "" ||
    (env.AUTH_MODE === undefined && (env.APP_ORIGIN || env.PASSKEY_RP_ID))
  )
    throw new ActionError("AUTH_NOT_CONFIGURED");
  if (env.AUTH_MODE === "passkey") {
    if (!env.DB) throw new ActionError("AUTH_NOT_CONFIGURED");
    return passkeyActor(request, {
      DB: env.DB,
      APP_ORIGIN: env.APP_ORIGIN,
      PASSKEY_RP_ID: env.PASSKEY_RP_ID,
    });
  }
  if (env.AUTH_MODE && env.AUTH_MODE !== "access")
    throw new ActionError("AUTH_NOT_CONFIGURED");
  if (!env.ACCESS_TEAM_DOMAIN || !env.ACCESS_AUD || !env.OWNER_EMAIL)
    throw new ActionError("AUTH_NOT_CONFIGURED");
  const issuer = env.ACCESS_TEAM_DOMAIN.replace(/\/$/, "");
  const url = new URL(issuer);
  const host = new URL(request.url).hostname;
  // Test issuers are accepted only on the loopback app, still requiring signed JWTs.
  if (
    url.protocol !== "https:" &&
    !(
      url.protocol === "http:" &&
      url.hostname === "127.0.0.1" &&
      ["127.0.0.1", "localhost"].includes(host)
    )
  )
    throw new ActionError("AUTH_NOT_CONFIGURED");
  const token =
    request.headers.get("Cf-Access-Jwt-Assertion") ||
    request.headers
      .get("Cookie")
      ?.split(";")
      .map((x) => x.trim())
      .find((x) => x.startsWith("CF_Authorization="))
      ?.slice("CF_Authorization=".length);
  if (!token) throw new ActionError("UNAUTHENTICATED");
  try {
    const { payload } = await jwtVerify(
      token,
      createRemoteJWKSet(new URL("/cdn-cgi/access/certs", issuer)),
      {
        issuer,
        audience: env.ACCESS_AUD,
        algorithms: ["RS256"],
        requiredClaims: ["exp", "email"],
      },
    );
    if (
      typeof payload.email !== "string" ||
      payload.email.toLowerCase() !== env.OWNER_EMAIL.toLowerCase()
    )
      throw new Error("owner");
    return {
      id: payload.email.toLowerCase(),
      scopes: ["workspace:read", "workspace:write"],
    };
  } catch {
    throw new ActionError("UNAUTHENTICATED");
  }
}
