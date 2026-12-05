/* ============================================================
 * c-quiz 档案制（无密码）
 * 表：quiz_profiles
 *   id / name / name_key(unqiue) / token / data(JSON) / ver / ip_hash / created_at / updated_at / last_seen
 * 规则：同名 = 同一档案；cookie 自动登录；同 IP 只做建议，不自动进入。
 * ============================================================ */

export const COOKIE = "quiz_tok";
export const NAME_MAX = 24;
export const DATA_MAX = 512 * 1024;   // 单个档案最大 512 KB

let ensured = false;

export async function ensureTable(db) {
  if (ensured) return;
  await db.exec(
    "CREATE TABLE IF NOT EXISTS quiz_profiles (" +
      "id TEXT PRIMARY KEY," +
      "name TEXT NOT NULL," +
      "name_key TEXT NOT NULL," +
      "token TEXT NOT NULL," +
      "data TEXT," +
      "ver INTEGER NOT NULL DEFAULT 1," +
      "ip_hash TEXT," +
      "created_at TEXT," +
      "updated_at TEXT," +
      "last_seen TEXT" +
    ");" +
    "CREATE UNIQUE INDEX IF NOT EXISTS uq_quiz_name ON quiz_profiles(name_key);" +
    "CREATE INDEX IF NOT EXISTS idx_quiz_token ON quiz_profiles(token);" +
    "CREATE INDEX IF NOT EXISTS idx_quiz_ip ON quiz_profiles(ip_hash, last_seen);"
  );
  ensured = true;
}

export function json(data, status = 200, extraHeaders) {
  const h = Object.assign(
    { "Content-Type": "application/json; charset=utf-8", "Cache-Control": "no-store" },
    extraHeaders || {}
  );
  return new Response(JSON.stringify(data), { status, headers: h });
}

export function cookieHeader(token, maxAge = 31536000) {
  return COOKIE + "=" + token + "; Path=/; Max-Age=" + maxAge + "; HttpOnly; SameSite=Lax; Secure";
}

export function clearCookieHeader() {
  return cookieHeader("", 0);
}

export function readCookie(request) {
  const raw = request.headers.get("Cookie") || "";
  const m = raw.match(new RegExp("(?:^|;\\s*)" + COOKIE + "=([^;]+)"));
  return m ? decodeURIComponent(m[1]) : "";
}

export async function readJson(request) {
  try {
    const ct = request.headers.get("Content-Type") || "";
    if (ct.indexOf("application/json") < 0) return null;
    const j = await request.json();
    return j && typeof j === "object" ? j : null;
  } catch (e) {
    return null;
  }
}

export function clientIp(request) {
  return (
    request.headers.get("CF-Connecting-IP") ||
    request.headers.get("X-Real-IP") ||
    (request.headers.get("X-Forwarded-For") || "").split(",")[0].trim() ||
    ""
  );
}

export async function sha256hex(str) {
  const buf = await crypto.subtle.digest("SHA-256", new TextEncoder().encode(str));
  return Array.from(new Uint8Array(buf)).map((b) => b.toString(16).padStart(2, "0")).join("");
}

export async function ipHash(request) {
  const ip = clientIp(request);
  if (!ip) return "";
  return (await sha256hex(ip + "|cquiz-v1")).slice(0, 32);
}

export function normalizeName(name) {
  return String(name == null ? "" : name)
    .replace(/[\u0000-\u001f\u007f]/g, "")
    .trim()
    .replace(/\s+/g, " ");
}

export function nameKeyOf(name) {
  return normalizeName(name).toLowerCase();
}

export function validName(name) {
  const n = normalizeName(name);
  if (n.length < 1 || n.length > NAME_MAX) return false;
  // 允许中文、字母、数字、空格、下划线、横线、点
  return /^[\u4e00-\u9fa5A-Za-z0-9 _.\-]+$/.test(n);
}

export async function getByToken(db, token) {
  if (!token) return null;
  return await db.prepare("SELECT * FROM quiz_profiles WHERE token = ?").bind(token).first();
}

export async function getByKey(db, key) {
  return await db.prepare("SELECT * FROM quiz_profiles WHERE name_key = ?").bind(key).first();
}

export function profileOf(row) {
  return { name: row.name, ver: Number(row.ver) || 1 };
}

export function parseData(row) {
  if (!row || !row.data) return null;
  try {
    const j = JSON.parse(row.data);
    return j && typeof j === "object" ? j : null;
  } catch (e) {
    return null;
  }
}

export async function touch(db, id, iph) {
  const now = new Date().toISOString();
  try {
    await db
      .prepare("UPDATE quiz_profiles SET last_seen = ?, ip_hash = COALESCE(NULLIF(?, ''), ip_hash) WHERE id = ?")
      .bind(now, iph || "", id)
      .run();
  } catch (e) {
    /* 尽力而为 */
  }
}
