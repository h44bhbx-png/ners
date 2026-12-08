import { createClient } from "@supabase/supabase-js";
import { createHmac, timingSafeEqual } from "crypto";

const db = createClient(process.env.SUPABASE_URL, process.env.SUPABASE_SERVICE_KEY, {
  auth: { persistSession: false },
});
const prod = process.env.NODE_ENV === "production";

const sig = (p) =>
  createHmac("sha256", process.env.SESSION_SECRET).update(p).digest("base64url");

export function makeCookie(s) {
  const p = Buffer.from(JSON.stringify({ ...s, exp: Date.now() + 12 * 3600e3 })).toString("base64url");
  return `er_session=${p}.${sig(p)}; HttpOnly; Path=/; SameSite=Lax; Max-Age=43200${prod ? "; Secure" : ""}`;
}

export function readSession(req) {
  const m = /(?:^|; )er_session=([^;]+)/.exec(req.headers.cookie || "");
  if (!m) return null;
  const [p, s] = m[1].split(".");
  if (!p || !s) return null;
  const a = Buffer.from(s), b = Buffer.from(sig(p));
  if (a.length !== b.length || !timingSafeEqual(a, b)) return null;
  try {
    const v = JSON.parse(Buffer.from(p, "base64url").toString());
    return v.exp > Date.now() ? v : null;
  } catch {
    return null;
  }
}

const norm = (x) => {
  const d = String(x ?? "").replace(/\D/g, "");
  return d.startsWith("0") ? "964" + d.slice(1) : d;
};

export default async function handler(req, res) {
  const action = req.query.action;
  const b = req.body || {};

  if (action === "admin-login" && req.method === "POST") {
    const wa = norm(b.whatsapp);
    const { data, error } = await db.rpc("verify_admin", { p_wa: wa, p_pw: String(b.password ?? "") });
    if (error || !data?.length) return res.status(401).json({ error: "الرقم أو كلمة السر غير صحيحة" });
    res.setHeader("Set-Cookie", makeCookie({ uid: data[0].id, role: "admin", name: data[0].full_name }));
    return res.status(200).json({ ok: true, name: data[0].full_name });
  }

  if (action === "admin-password" && req.method === "POST") {
    const s = readSession(req);
    if (!s || s.role !== "admin") return res.status(403).json({ error: "للمسؤول فقط" });
    if (typeof b.newPassword !== "string" || b.newPassword.length < 4)
      return res.status(400).json({ error: "كلمة السر قصيرة (4 أحرف على الأقل)" });
    const { error } = await db.rpc("set_admin_password", { p_id: s.uid, p_pw: b.newPassword });
    return error ? res.status(500).json({ error: "تعذر التغيير" }) : res.status(200).json({ ok: true });
  }

  if (action === "session" && req.method === "GET") {
    const s = readSession(req);
    return s ? res.status(200).json(s) : res.status(401).json({ error: "غير مسجّل" });
  }

  if (action === "logout") {
    res.setHeader("Set-Cookie", "er_session=; HttpOnly; Path=/; Max-Age=0");
    return res.status(200).json({ ok: true });
  }

  return res.status(404).json({ error: "غير موجود" });
}
