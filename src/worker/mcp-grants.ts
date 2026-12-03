export const activeConnectionSql =
  "SELECT 1 FROM mcp_connections c JOIN auth_owner o ON o.id=1 AND o.auth_version=c.auth_version WHERE c.id=? AND c.revoked_at IS NULL";

export async function isActiveConnection(db: D1Database, id: string) {
  return Boolean(await db.prepare(activeConnectionSql).bind(id).first());
}
