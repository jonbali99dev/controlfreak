import { spawnSync } from "node:child_process";
// Match cloudflare.config.ts; --local never contacts the remote database.
const database =
  process.env.CONTROLFREAK_D1_ID || "11111111-1111-4111-8111-111111111111";
const result = spawnSync(
  process.platform === "win32" ? "npm.cmd" : "npm",
  [
    "exec",
    "--",
    "cf",
    "d1",
    "migrations",
    "apply",
    database,
    "--local",
    "--dir",
    "migrations",
  ],
  { stdio: "inherit" },
);
process.exit(result.status ?? 1);
