/* ============================================================
 * POST /api/quiz/login   { name }
 *   同名 = 同一档案（无密码）；已登录则忽略 name 直接返回本人。
 *   返回 { profile:{name,ver}, data } 并发 quiz_tok cookie。
 * ============================================================ */
import {
  ensureTable, json, readCookie, getByToken, getByKey, profileOf, parseData,
  normalizeName, nameKeyOf, validName, cookieHeader, ipHash, touch, readJson,
} from "./_lib.js";

export async function onRequestPost(context) {
  const { request, env } = context;
  const db = env.DB;
  if (!db) return json({ error: "服务未配置数据库" }, 500);

  try {
    await ensureTable(db);
    const iph = await ipHash(request);

    // 已登录：直接返回本人（换档案请先 POST /logout）
    const cur = await getByToken(db, readCookie(request));
    if (cur) {
      context.waitUntil ? context.waitUntil(touch(db, cur.id, iph)) : await touch(db, cur.id, iph);
      return json({ profile: profileOf(cur), data: parseData(cur) });
    }

    const body = (await readJson(request)) || {};
    const name = normalizeName(body.name);
    if (!validName(name)) {
      return json({ error: "档案名需为 1–24 个字，允许中文/字母/数字/空格/_-.", }, 400);
    }
    const key = nameKeyOf(name);

    let row = await getByKey(db, key);
    if (!row) {
      const id = "qp_" + crypto.randomUUID().replace(/-/g, "").slice(0, 20);
      const token = crypto.randomUUID();
      const now = new Date().toISOString();
      try {
        await db
          .prepare(
            "INSERT INTO quiz_profiles (id, name, name_key, token, data, ver, ip_hash, created_at, updated_at, last_seen) " +
              "VALUES (?, ?, ?, ?, NULL, 1, ?, ?, ?, ?)"
          )
          .bind(id, name, key, token, iph || "", now, now, now)
          .run();
      } catch (e) {
        // 并发下可能被别人抢先创建，回读即可
      }
      row = await getByKey(db, key);
      if (!row) return json({ error: "创建档案失败，稍后重试" }, 500);
    }

    context.waitUntil ? context.waitUntil(touch(db, row.id, iph)) : await touch(db, row.id, iph);
    return json({ profile: profileOf(row), data: parseData(row) }, 200, {
      "Set-Cookie": cookieHeader(row.token),
    });
  } catch (e) {
    return json({ error: "登录失败：" + (e && e.message ? e.message : "未知错误") }, 500);
  }
}
