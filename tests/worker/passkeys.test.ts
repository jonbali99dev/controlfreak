import { afterAll, beforeAll, beforeEach, expect, it } from "vitest";
import { Miniflare } from "miniflare";
import { readFile } from "node:fs/promises";
import {
  hashSecret,
  passkeyActor,
  handlePasskeyAuth,
  type PasskeyEnv,
} from "../../src/worker/passkeys";
let mf: Miniflare;
let db: D1Database;
let env: PasskeyEnv;
const origin = "https://preview.example.test";
function request(
  path: string,
  body: unknown,
  extra: Record<string, string> = {},
) {
  return new Request(origin + path, {
    method: "POST",
    headers: {
      Origin: origin,
      "Content-Type": "application/json",
      "CF-Connecting-IP": "192.0.2.1",
      ...extra,
    },
    body: JSON.stringify(body),
  });
}
beforeAll(async () => {
  mf = new Miniflare({
    modules: true,
    script: 'export default {fetch(){return new Response("ok")}}',
    d1Databases: ["DB"],
  });
  db = (await mf.getD1Database("DB")) as unknown as D1Database;
  for (const name of [
    "0001_lists.sql",
    "0002_imports.sql",
    "0003_passkeys.sql",
    "0005_notes.sql",
  ])
    await db.exec(
      (await readFile("migrations/" + name, "utf8"))
        .split("\n")
        .filter((x) => !x.startsWith("--"))
        .join(" "),
    );
  env = { DB: db, APP_ORIGIN: origin, PASSKEY_RP_ID: "preview.example.test" };
});
afterAll(async () => {
  await mf?.dispose();
});
beforeEach(async () => {
  await db.exec(
    "DELETE FROM auth_sessions;DELETE FROM auth_credentials;DELETE FROM auth_challenges;DELETE FROM auth_rate;UPDATE auth_owner SET auth_version=0,bootstrap_hash=NULL,bootstrap_expires=0,recovery_hash=NULL;",
  );
  await db
    .prepare(
      "UPDATE auth_owner SET bootstrap_hash=?,bootstrap_expires=? WHERE id=1",
    )
    .bind(await hashSecret("synthetic-setup-code"), Date.now() + 3600000)
    .run();
});
it("blocks private access without a valid owner session", async () => {
  await expect(
    passkeyActor(new Request(origin + "/todo"), env),
  ).rejects.toThrow("UNAUTHENTICATED");
  await expect(
    passkeyActor(
      new Request(origin + "/todo", {
        headers: { Cookie: "__Host-controlfreak=forged" },
      }),
      env,
    ),
  ).rejects.toThrow("UNAUTHENTICATED");
});
it("accepts an unexpired hashed owner session and rejects revocation", async () => {
  const token = "synthetic-session-code";
  await db
    .prepare(
      "INSERT INTO auth_sessions(token_hash,auth_version,expires_at) VALUES (?,?,?)",
    )
    .bind(await hashSecret(token), 0, Date.now() + 60000)
    .run();
  const r = new Request(origin + "/api/v1/workspace", {
    headers: { Cookie: "__Host-controlfreak=" + token },
  });
  expect((await passkeyActor(r, env)).id).toBe("owner");
  await db.exec("UPDATE auth_owner SET auth_version=1;");
  await expect(passkeyActor(r, env)).rejects.toThrow("UNAUTHENTICATED");
});
it("rejects expired sessions and alternate hostnames", async () => {
  await db
    .prepare(
      "INSERT INTO auth_sessions(token_hash,auth_version,expires_at) VALUES (?,?,?)",
    )
    .bind(await hashSecret("expired"), 0, Date.now() - 1)
    .run();
  await expect(
    passkeyActor(
      new Request(origin + "/todo", {
        headers: { Cookie: "__Host-controlfreak=expired" },
      }),
      env,
    ),
  ).rejects.toThrow("UNAUTHENTICATED");
  await expect(
    passkeyActor(new Request("https://alternate.test/todo"), env),
  ).rejects.toThrow("AUTH_NOT_CONFIGURED");
});
it("requires the one-time setup code and exact Origin", async () => {
  await expect(
    handlePasskeyAuth(
      request("/api/v1/auth/register/options", {
        mode: "bootstrap",
        code: "wrong",
      }),
      env,
    ),
  ).rejects.toThrow("UNAUTHENTICATED");
  await expect(
    handlePasskeyAuth(
      request(
        "/api/v1/auth/register/options",
        { mode: "bootstrap", code: "synthetic-setup-code" },
        { Origin: "https://evil.test" },
      ),
      env,
    ),
  ).rejects.toThrow("ORIGIN_REJECTED");
  const response = await handlePasskeyAuth(
    request("/api/v1/auth/register/options", {
      mode: "bootstrap",
      code: "synthetic-setup-code",
    }),
    env,
  );
  const result = (await response!.json()) as {
    challengeId: string;
    options: {
      challenge: string;
      authenticatorSelection: { userVerification: string };
    };
  };
  expect(result.options.authenticatorSelection.userVerification).toBe(
    "required",
  );
  expect(result.options.challenge).toBeTruthy();
  expect(
    (
      await db
        .prepare("SELECT * FROM auth_challenges WHERE id=?")
        .bind(result.challengeId)
        .all()
    ).results,
  ).toHaveLength(1);
});
it("rejects expired challenges before checking a registration response", async () => {
  const response = await handlePasskeyAuth(
    request("/api/v1/auth/register/options", {
      mode: "bootstrap",
      code: "synthetic-setup-code",
    }),
    env,
  );
  const { challengeId } = (await response!.json()) as { challengeId: string };
  await db.exec("UPDATE auth_challenges SET expires_at=0;");
  await expect(
    handlePasskeyAuth(
      request("/api/v1/auth/register/verify", { challengeId, response: {} }),
      env,
    ),
  ).rejects.toThrow("CHALLENGE_EXPIRED");
});
it("bounds authentication attempts without granting an app session", async () => {
  for (let n = 0; n < 10; n++)
    await expect(
      handlePasskeyAuth(
        request("/api/v1/auth/register/options", {
          mode: "bootstrap",
          code: "wrong",
        }),
        env,
      ),
    ).rejects.toThrow("UNAUTHENTICATED");
  await expect(
    handlePasskeyAuth(
      request("/api/v1/auth/register/options", {
        mode: "bootstrap",
        code: "wrong",
      }),
      env,
    ),
  ).rejects.toThrow("AUTH_RATE_LIMIT");
  expect(
    (await db.prepare("SELECT * FROM auth_sessions").all()).results,
  ).toHaveLength(0);
});
it("uses distinct resident-key user handles for every registration candidate", async () => {
  const a = (await (await handlePasskeyAuth(
    request("/api/v1/auth/register/options", {
      mode: "bootstrap",
      code: "synthetic-setup-code",
    }),
    env,
  ))!.json()) as { options: { user: { id: string } } };
  const b = (await (await handlePasskeyAuth(
    request("/api/v1/auth/register/options", {
      mode: "bootstrap",
      code: "synthetic-setup-code",
    }),
    env,
  ))!.json()) as { options: { user: { id: string } } };
  expect(a.options.user.id).not.toBe(b.options.user.id);
});
it("operator recovery authorization is version guarded and preserves existing passkeys", async () => {
  const { execFile } = await import("node:child_process");
  const { promisify } = await import("node:util");
  const { mkdtemp, readFile, rm } = await import("node:fs/promises");
  const { tmpdir } = await import("node:os");
  const { join } = await import("node:path");
  const dir = await mkdtemp(join(tmpdir(), "controlfreak-provision-"));
  const file = join(dir, "recovery.json");
  try {
    await db
      .prepare(
        "INSERT INTO auth_credentials(id,public_key,counter,device_type,backed_up,created_at) VALUES ('fixture','public',0,'singleDevice',0,0)",
      )
      .run();
    await db
      .prepare(
        "INSERT INTO auth_sessions(token_hash,auth_version,expires_at) VALUES ('old',0,?)",
      )
      .bind(Date.now() + 60000)
      .run();
    await promisify(execFile)(process.execPath, [
      "scripts/provision-passkey.mjs",
      "recovery",
      "0",
      file,
    ]);
    const plan = JSON.parse(await readFile(file, "utf8")) as {
      code: string;
      body: { batch: { sql: string }[] };
    };
    expect(plan.code.length).toBe(43);
    const statements = plan.body.batch.map((x) => db.prepare(x.sql));
    await db.batch(statements);
    const state = await db
      .prepare("SELECT * FROM auth_owner WHERE id=1")
      .first<{ auth_version: number; recovery_hash: string }>();
    expect(state?.auth_version).toBe(1);
    expect(state?.recovery_hash).toBe(await hashSecret(plan.code));
    expect(
      (await db.prepare("SELECT * FROM auth_credentials").all()).results,
    ).toHaveLength(1);
    expect(
      (await db.prepare("SELECT * FROM auth_sessions").all()).results,
    ).toHaveLength(0);
    await expect(db.batch(statements)).rejects.toThrow();
    expect(
      (
        await db
          .prepare("SELECT auth_version FROM auth_owner WHERE id=1")
          .first<{ auth_version: number }>()
      )?.auth_version,
    ).toBe(1);
  } finally {
    await rm(dir, { recursive: true, force: true });
  }
});
