/* ============================================================
 * GET /api/quiz/check?name=  → { exists }  输入框提示用（不泄露内容）
 * ============================================================ */
import { ensureTable, json, getByKey, nameKeyOf, normalizeName, validName } from "./_lib.js";

export async function onRequestGet(context) {
  const { request, env } = context;
  const db = env.DB;
  const url = new URL(request.url);
  const name = normalizeName(url.searchParams.get("name") || "");
  if (!db || !validName(name)) return json({ exists: false });
  try {
    await ensureTable(db);
    const row = await getByKey(db, nameKeyOf(name));
    return json({ exists: !!row });
  } catch (e) {
    return json({ exists: false });
  }
}
