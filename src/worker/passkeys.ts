import {
  generateRegistrationOptions,
  verifyRegistrationResponse,
  generateAuthenticationOptions,
  verifyAuthenticationResponse,
  type RegistrationResponseJSON,
  type AuthenticationResponseJSON,
  type AuthenticatorTransport,
} from "@simplewebauthn/server";
import { z } from "zod";
import { ActionError, type Actor } from "../domain/contracts";
import { readMutation } from "./request";
export interface PasskeyEnv {
  DB: D1Database;
  APP_ORIGIN?: string;
  PASSKEY_RP_ID?: string;
}
type Owner = {
  auth_version: number;
  bootstrap_hash: string | null;
  bootstrap_expires: number;
  recovery_hash: string | null;
};
type Challenge = {
  id: string;
  challenge: string;
  kind: "bootstrap" | "recovery" | "login";
  authorization_hash: string | null;
  auth_version: number;
  expires_at: number;
};
const cookieName = "__Host-controlfreak";
const responseHeaders = {
  "Cache-Control": "no-store",
  "Referrer-Policy": "no-referrer",
  "X-Content-Type-Options": "nosniff",
};
export const authJson = (body: unknown, cookie?: string) =>
  Response.json(body, {
    headers: {
      ...responseHeaders,
      ...(cookie ? { "Set-Cookie": cookie } : {}),
    },
  });
export function authSettings(request: Request, env: PasskeyEnv) {
  if (!env.APP_ORIGIN || !env.PASSKEY_RP_ID)
    throw new ActionError("AUTH_NOT_CONFIGURED");
  const u = new URL(env.APP_ORIGIN);
  if (
    u.origin !== env.APP_ORIGIN ||
    u.hostname !== env.PASSKEY_RP_ID ||
    new URL(request.url).origin !== u.origin ||
    (u.protocol !== "https:" &&
      !(u.protocol === "http:" && u.hostname === "localhost"))
  )
    throw new ActionError("AUTH_NOT_CONFIGURED");
  return { origin: u.origin, rpID: env.PASSKEY_RP_ID };
}
export async function hashSecret(value: string): Promise<string> {
  return [
    ...new Uint8Array(
      await crypto.subtle.digest("SHA-256", new TextEncoder().encode(value)),
    ),
  ]
    .map((n) => n.toString(16).padStart(2, "0"))
    .join("");
}
function encode(bytes: Uint8Array) {
  return btoa(String.fromCharCode(...bytes))
    .replaceAll("+", "-")
    .replaceAll("/", "_")
    .replaceAll("=", "");
}
function decode(value: string) {
  return Uint8Array.from(
    atob(value.replaceAll("-", "+").replaceAll("_", "/")),
    (c) => c.charCodeAt(0),
  );
}
function secret() {
  return encode(crypto.getRandomValues(new Uint8Array(32)));
}
function sessionToken(request: Request) {
  return request.headers
    .get("Cookie")
    ?.split(";")
    .map((x) => x.trim())
    .find((x) => x.startsWith(cookieName + "="))
    ?.slice(cookieName.length + 1);
}
function sessionCookie(token: string, maxAge = 7 * 86400) {
  return `${cookieName}=${token}; Path=/; Secure; HttpOnly; SameSite=Strict; Max-Age=${maxAge}`;
}
async function owner(db: D1Database): Promise<Owner> {
  const row = await db
    .prepare("SELECT * FROM auth_owner WHERE id=1")
    .first<Owner>();
  if (!row) throw new ActionError("AUTH_NOT_CONFIGURED");
  return row;
}
export async function passkeyAuthVersion(
  request: Request,
  env: PasskeyEnv,
): Promise<number> {
  authSettings(request, env);
  const token = sessionToken(request);
  if (!token || token.length > 200) throw new ActionError("UNAUTHENTICATED");
  const row = await env.DB.prepare(
    "SELECT s.auth_version FROM auth_sessions s JOIN auth_owner o ON o.id=1 AND o.auth_version=s.auth_version WHERE s.token_hash=? AND s.expires_at>?",
  )
    .bind(await hashSecret(token), Date.now())
    .first<{ auth_version: number }>();
  if (!row) throw new ActionError("UNAUTHENTICATED");
  return row.auth_version;
}

export async function passkeyActor(
  request: Request,
  env: PasskeyEnv,
): Promise<Actor> {
  await passkeyAuthVersion(request, env);
  return { id: "owner", scopes: ["workspace:read", "workspace:write"] };
}
async function rateLimit(request: Request, db: D1Database) {
  const minute = Math.floor(Date.now() / 60000);
  const client = await hashSecret(
    request.headers.get("CF-Connecting-IP") ?? "unknown",
  );
  const key = client + ":" + minute;
  const row = await db
    .prepare(
      "INSERT INTO auth_rate(bucket,minute,attempts) VALUES (?,?,1) ON CONFLICT(bucket) DO UPDATE SET attempts=attempts+1 RETURNING attempts",
    )
    .bind(key, minute)
    .first<{ attempts: number }>();
  await db
    .prepare("DELETE FROM auth_rate WHERE minute<?")
    .bind(minute - 10)
    .run();
  if (!row || row.attempts > 10) throw new ActionError("AUTH_RATE_LIMIT");
}
async function newChallenge(
  db: D1Database,
  challenge: string,
  kind: Challenge["kind"],
  state: Owner,
  authorizationHash: string | null,
) {
  const id = crypto.randomUUID();
  await db
    .prepare("DELETE FROM auth_challenges WHERE expires_at<=?")
    .bind(Date.now())
    .run();
  await db
    .prepare(
      "INSERT INTO auth_challenges(id,challenge,kind,authorization_hash,auth_version,expires_at) VALUES (?,?,?,?,?,?)",
    )
    .bind(
      id,
      challenge,
      kind,
      authorizationHash,
      state.auth_version,
      Date.now() + 300000,
    )
    .run();
  return id;
}
async function challenge(
  db: D1Database,
  id: string,
  kind: "register" | "login",
) {
  const row = await db
    .prepare("SELECT * FROM auth_challenges WHERE id=?")
    .bind(id)
    .first<Challenge>();
  if (
    !row ||
    row.expires_at <= Date.now() ||
    (kind === "login" ? row.kind !== "login" : row.kind === "login")
  )
    throw new ActionError("CHALLENGE_EXPIRED");
  return row;
}
function guarded(db: D1Database, statement: D1PreparedStatement) {
  return [
    statement,
    db.prepare("INSERT INTO mutation_guard(value) VALUES(changes())"),
    db.prepare("DELETE FROM mutation_guard"),
  ];
}
async function commit(db: D1Database, statements: D1PreparedStatement[]) {
  try {
    await db.batch(statements);
  } catch {
    throw new ActionError("AUTH_CONFLICT");
  }
}
function consume(db: D1Database, c: Challenge) {
  return guarded(
    db,
    db
      .prepare(
        "DELETE FROM auth_challenges WHERE id=? AND expires_at>? AND auth_version=?",
      )
      .bind(c.id, Date.now(), c.auth_version),
  );
}
function verifyClientData(
  response: RegistrationResponseJSON | AuthenticationResponseJSON,
) {
  const data = JSON.parse(
    new TextDecoder().decode(decode(response.response.clientDataJSON)),
  ) as { crossOrigin?: boolean; topOrigin?: string };
  if (data.crossOrigin || data.topOrigin)
    throw Error("cross-origin credential");
}
const registration = z
  .object({
    mode: z.enum(["bootstrap", "recovery"]),
    code: z.string().min(1).max(200),
  })
  .strict();
const verification = z
  .object({ challengeId: z.string().uuid(), response: z.unknown() })
  .strict();
function parse<T>(schema: z.ZodType<T>, value: unknown): T {
  const result = schema.safeParse(value);
  if (!result.success) throw new ActionError("INVALID_BATCH");
  return result.data;
}
export async function handlePasskeyAuth(
  request: Request,
  env: PasskeyEnv,
): Promise<Response | undefined> {
  const path = new URL(request.url).pathname;
  if (!path.startsWith("/api/v1/auth/")) return;
  const settings = authSettings(request, env);
  if (path === "/api/v1/auth/status" && request.method === "GET")
    return authJson({
      mode: "passkey",
      enrolled: !!(await env.DB.prepare(
        "SELECT id FROM auth_credentials LIMIT 1",
      ).first()),
    });
  if (request.method !== "POST") return authJson({ code: "NOT_FOUND" });
  const input = await readMutation(request);
  if (path === "/api/v1/auth/logout") {
    parse(z.object({}).strict(), input);
    const token = sessionToken(request);
    if (token)
      await env.DB.prepare("DELETE FROM auth_sessions WHERE token_hash=?")
        .bind(await hashSecret(token))
        .run();
    return authJson({ ok: true }, sessionCookie("", 0));
  }
  await rateLimit(request, env.DB);
  const state = await owner(env.DB);
  if (path === "/api/v1/auth/register/options") {
    const { mode, code } = parse(registration, input);
    const authorization = await hashSecret(code);
    if (
      mode === "bootstrap"
        ? state.bootstrap_hash !== authorization ||
          state.bootstrap_expires <= Date.now()
        : state.recovery_hash !== authorization
    )
      throw new ActionError("UNAUTHENTICATED");
    if (
      mode === "bootstrap" &&
      (await env.DB.prepare("SELECT id FROM auth_credentials LIMIT 1").first())
    )
      throw new ActionError("UNAUTHENTICATED");
    const options = await generateRegistrationOptions({
      rpName: "Controlfreak",
      rpID: settings.rpID,
      userName: "owner",
      userID: crypto.getRandomValues(new Uint8Array(32)),
      attestationType: "none",
      supportedAlgorithmIDs: [-7],
      authenticatorSelection: {
        residentKey: "required",
        userVerification: "required",
      },
    });
    return authJson({
      challengeId: await newChallenge(
        env.DB,
        options.challenge,
        mode,
        state,
        authorization,
      ),
      options,
    });
  }
  if (path === "/api/v1/auth/register/verify") {
    const data = parse(verification, input);
    const c = await challenge(env.DB, data.challengeId, "register");
    let result;
    try {
      const response = data.response as RegistrationResponseJSON;
      verifyClientData(response);
      result = await verifyRegistrationResponse({
        response,
        expectedChallenge: c.challenge,
        expectedOrigin: settings.origin,
        expectedRPID: settings.rpID,
        requireUserVerification: true,
        supportedAlgorithmIDs: [-7],
      });
    } catch {
      throw new ActionError("UNAUTHENTICATED");
    }
    if (!result.verified) throw new ActionError("UNAUTHENTICATED");
    const { credential, credentialDeviceType, credentialBackedUp } =
      result.registrationInfo;
    const recoveryCode = secret();
    const token = secret();
    const newVersion = c.auth_version + 1;
    const authorization =
      c.kind === "bootstrap"
        ? "bootstrap_hash=? AND bootstrap_expires>? AND NOT EXISTS(SELECT 1 FROM auth_credentials)"
        : "recovery_hash=?";
    const update = env.DB.prepare(
      `UPDATE auth_owner SET auth_version=auth_version+1,bootstrap_hash=NULL,bootstrap_expires=0,recovery_hash=? WHERE id=1 AND auth_version=? AND ${authorization}`,
    );
    const values: (string | number | null)[] = [
      await hashSecret(recoveryCode),
      c.auth_version,
      c.authorization_hash,
    ];
    if (c.kind === "bootstrap") values.push(Date.now());
    await commit(env.DB, [
      ...consume(env.DB, c),
      ...guarded(env.DB, update.bind(...values)),
      env.DB.prepare("DELETE FROM auth_credentials"),
      env.DB.prepare("DELETE FROM auth_sessions"),
      env.DB.prepare(
        "INSERT INTO auth_credentials(id,public_key,counter,transports,device_type,backed_up,created_at) VALUES (?,?,?,?,?,?,?)",
      ).bind(
        credential.id,
        encode(credential.publicKey),
        credential.counter,
        JSON.stringify(credential.transports ?? []),
        credentialDeviceType,
        credentialBackedUp ? 1 : 0,
        Date.now(),
      ),
      env.DB.prepare(
        "INSERT INTO auth_sessions(token_hash,auth_version,expires_at) VALUES (?,?,?)",
      ).bind(await hashSecret(token), newVersion, Date.now() + 7 * 86400000),
    ]);
    return authJson({ ok: true, recoveryCode }, sessionCookie(token));
  }
  if (path === "/api/v1/auth/login/options") {
    parse(z.object({}).strict(), input);
    const rows = await env.DB.prepare(
      "SELECT id,transports FROM auth_credentials",
    ).all<{ id: string; transports: string }>();
    if (!rows.results.length) throw new ActionError("AUTH_SETUP_REQUIRED");
    const options = await generateAuthenticationOptions({
      rpID: settings.rpID,
      userVerification: "required",
      allowCredentials: rows.results.map((x) => ({
        id: x.id,
        transports: JSON.parse(x.transports) as AuthenticatorTransport[],
      })),
    });
    return authJson({
      challengeId: await newChallenge(
        env.DB,
        options.challenge,
        "login",
        state,
        null,
      ),
      options,
    });
  }
  if (path === "/api/v1/auth/login/verify") {
    const data = parse(verification, input);
    const c = await challenge(env.DB, data.challengeId, "login");
    const response = data.response as AuthenticationResponseJSON;
    const record = await env.DB.prepare(
      "SELECT * FROM auth_credentials WHERE id=?",
    )
      .bind(typeof response?.id === "string" ? response.id : "")
      .first<{
        id: string;
        public_key: string;
        counter: number;
        transports: string;
      }>();
    if (!record || state.auth_version !== c.auth_version)
      throw new ActionError("UNAUTHENTICATED");
    let result;
    try {
      verifyClientData(response);
      result = await verifyAuthenticationResponse({
        response,
        expectedChallenge: c.challenge,
        expectedOrigin: settings.origin,
        expectedRPID: settings.rpID,
        requireUserVerification: true,
        credential: {
          id: record.id,
          publicKey: decode(record.public_key),
          counter: record.counter,
          transports: JSON.parse(record.transports),
        },
      });
    } catch {
      throw new ActionError("UNAUTHENTICATED");
    }
    if (!result.verified) throw new ActionError("UNAUTHENTICATED");
    const token = secret();
    await commit(env.DB, [
      ...consume(env.DB, c),
      ...guarded(
        env.DB,
        env.DB.prepare(
          "UPDATE auth_credentials SET counter=?,backed_up=? WHERE id=? AND counter=? AND EXISTS(SELECT 1 FROM auth_owner WHERE id=1 AND auth_version=?)",
        ).bind(
          result.authenticationInfo.newCounter,
          result.authenticationInfo.credentialBackedUp ? 1 : 0,
          record.id,
          record.counter,
          c.auth_version,
        ),
      ),
      env.DB.prepare(
        "INSERT INTO auth_sessions(token_hash,auth_version,expires_at) VALUES (?,?,?)",
      ).bind(await hashSecret(token), c.auth_version, Date.now() + 7 * 86400000),
    ]);
    return authJson({ ok: true }, sessionCookie(token));
  }
  return authJson({ code: "NOT_FOUND" });
}
