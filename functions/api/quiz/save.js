/* ============================================================
 * POST /api/quiz/save   { ver, data }
 *   带版本号乐观锁：ver 与服务端不一致 → 409 + 服务端最新数据
 * ============================================================ */
import {
  ensureTable, json, readCookie, getByToken, profileOf, parseData,
  ipHash, touch, readJson, DATA_MAX,
} from "./_lib.js";

export async function onRequestPost(context) {
  const { request, env } = context;
  const db = env.DB;
  if (!db) return json({ error: "服务未配置数据库" }, 500);

  try {
    await ensureTable(db);
    const row = await getByToken(db, readCookie(request));
    if (!row) return json({ error: "未登录，请先输入档案名" }, 401);

    const body = (await readJson(request)) || {};
    const ver = Number(body.ver);
    const data = body.data;
    if (!data || typeof data !== "object") return json({ error: "数据格式不对" }, 400);

    let text;
    try {
      text = JSON.stringify(data);
    } catch (e) {
      return json({ error: "数据无法序列化" }, 400);
    }
    const bytes = new TextEncoder().encode(text).length;
    if (bytes > DATA_MAX) return json({ error: "进度数据过大（" + Math.round(bytes / 1024) + " KB）" }, 413);

    if (ver !== Number(row.ver)) {
      return json(
        { error: "版本冲突", profile: profileOf(row), ver: Number(row.ver), data: parseData(row) },
        409
      );
    }

    const iph = await ipHash(request);
    const now = new Date().toISOString();
    const res = await db
      .prepare(
        "UPDATE quiz_profiles SET data = ?, ver = ver + 1, updated_at = ?, last_seen = ?, " +
          "ip_hash = COALESCE(NULLIF(?, ''), ip_hash) WHERE id = ? AND ver = ?"
      )
      .bind(text, now, now, iph || "", row.id, ver)
      .run();

    const changed = res && res.meta ? res.meta.changes : 1;
    if (!changed) {
      const fresh = await db.prepare("SELECT * FROM quiz_profiles WHERE id = ?").bind(row.id).first();
      return json(
        {
          error: "版本冲突",
          profile: fresh ? profileOf(fresh) : profileOf(row),
          ver: fresh ? Number(fresh.ver) : Number(row.ver) + 1,
          data: fresh ? parseData(fresh) : null,
        },
        409
      );
    }

    return json({ ok: true, ver: ver + 1, savedAt: now, bytes });
  } catch (e) {
    return json({ error: "保存失败：" + (e && e.message ? e.message : "未知错误") }, 500);
  }
}
