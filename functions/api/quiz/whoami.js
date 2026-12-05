/* ============================================================
 * GET /api/quiz/whoami
 *   1) 有 cookie → 返回该档案 + 数据（自动登录）
 *   2) 无 cookie → 按同 IP 最近档案只返回「建议」，不自动进入
 * ============================================================ */
import {
  ensureTable, json, readCookie, getByToken, profileOf, parseData, ipHash, touch,
} from "./_lib.js";

export async function onRequestGet(context) {
  const { request, env } = context;
  const db = env.DB;
  if (!db) return json({ error: "服务未配置数据库" }, 500);

  try {
    await ensureTable(db);
    const iph = await ipHash(request);

    const token = readCookie(request);
    if (token) {
      const row = await getByToken(db, token);
      if (row) {
        context.waitUntil ? context.waitUntil(touch(db, row.id, iph)) : await touch(db, row.id, iph);
        return json({ profile: profileOf(row), data: parseData(row) });
      }
    }

    if (iph) {
      const near = await db
        .prepare("SELECT name, last_seen FROM quiz_profiles WHERE ip_hash = ? ORDER BY last_seen DESC LIMIT 1")
        .bind(iph)
        .first();
      if (near && near.name) return json({ suggest: { name: near.name } });
    }
    return json({});
  } catch (e) {
    return json({ error: "读取失败：" + (e && e.message ? e.message : "未知错误") }, 500);
  }
}
