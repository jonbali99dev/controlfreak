// Produces a private, reviewable plan. Does not contact Cloudflare or deploy anything.
import { randomBytes, createHash } from "node:crypto";
import { writeFile } from "node:fs/promises";
const [kind, versionText, file] = process.argv.slice(2);
const version = Number(versionText);
if (
  !["bootstrap", "recovery"].includes(kind) ||
  !/^\d+$/.test(versionText ?? "") ||
  !Number.isSafeInteger(version) ||
  !file
)
  throw Error(
    "Usage: node scripts/provision-passkey.mjs bootstrap|recovery EXPECTED_AUTH_VERSION /tmp/private-output.json",
  );
const code = randomBytes(32).toString("base64url");
const hash = createHash("sha256").update(code).digest("hex");
const condition =
  kind === "bootstrap"
    ? "NOT EXISTS(SELECT 1 FROM auth_credentials)"
    : "EXISTS(SELECT 1 FROM auth_credentials)";
const assignments =
  kind === "bootstrap"
    ? `bootstrap_hash='${hash}',bootstrap_expires=${Date.now() + 3600000},recovery_hash=NULL`
    : `recovery_hash='${hash}',bootstrap_hash=NULL,bootstrap_expires=0`;
const sql = [
  `UPDATE auth_owner SET auth_version=auth_version+1,${assignments} WHERE id=1 AND auth_version=${version} AND ${condition}`,
  "INSERT INTO mutation_guard(value) VALUES (changes())",
  "DELETE FROM mutation_guard",
  "DELETE FROM auth_sessions",
  "DELETE FROM auth_challenges",
];
await writeFile(
  file,
  JSON.stringify(
    {
      kind,
      expectedAuthVersion: version,
      code,
      body: { batch: sql.map((sql) => ({ sql })) },
    },
    null,
    2,
  ) + "\n",
  { mode: 0o600, flag: "wx" },
);
console.log(
  "Private authorization plan saved. Review and submit its body as ONE D1 batch to the intended environment’s database; do not log or commit the code.",
);
