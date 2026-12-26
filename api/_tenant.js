// Nhiều công ty thuê: xác thực theo mã nhân viên, ghi lượt dùng. Bật khi có 2 biến SUPABASE_*.
const crypto = require("crypto");
const ON = Boolean(process.env.SUPABASE_URL && process.env.SUPABASE_SERVICE_KEY);
const hash = (v) => crypto.createHash("sha256").update(String(v)).digest("hex");
const month = () => new Date(Date.now() + 7 * 3600e3).toISOString().slice(0, 7);

async function db(path, method = "GET", body) {
  const key = process.env.SUPABASE_SERVICE_KEY;
  const r = await fetch(`${process.env.SUPABASE_URL}/rest/v1/${path}`, {
    method,
    headers: { apikey: key, Authorization: `Bearer ${key}`, "Content-Type": "application/json", Prefer: "return=representation" },
    body: body && JSON.stringify(body),
  });
  if (!r.ok) throw new Error(`Lỗi cơ sở dữ liệu (${r.status})`);
  return r.json();
}

async function findUser(header) {
  let code = "";
  try { code = decodeURIComponent(header || ""); } catch (e) {}
  if (!code) return null;
  const [u] = await db(`users?code_hash=eq.${hash(code)}&active=is.true&select=id,name,role,company_id,companies(*)`);
  if (!u || !u.companies.active) return null;
  const rows = await db(`month_usage?company_id=eq.${u.company_id}&month=eq.${month()}&select=images`);
  u.used = rows.reduce((s, x) => s + x.images, 0);
  return u;
}

const record = (u, action, images) =>
  db("usage", "POST", { company_id: u.company_id, user_id: u.id, action, images, price: u.companies.price_per_image });

module.exports = { ON, db, hash, month, findUser, record };
