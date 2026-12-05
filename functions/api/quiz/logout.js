/* ============================================================
 * POST /api/quiz/logout  → 清 cookie（本机数据保留，可再登录同名档案）
 * ============================================================ */
import { json, clearCookieHeader } from "./_lib.js";

export async function onRequestPost() {
  return json({ ok: true }, 200, { "Set-Cookie": clearCookieHeader() });
}
