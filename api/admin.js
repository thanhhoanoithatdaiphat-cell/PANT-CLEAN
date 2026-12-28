// Quản trị. ADMIN_KEY: chủ nền tảng. Mã của nhân viên có role "admin": chỉ xem và quản lý công ty mình.
const crypto = require("crypto");
const { ON, db, hash, month, findUser } = require("./_tenant");
const { draftStyle } = require("./_style");

module.exports = async (req, res) => {
  const out = (s, o) => res.status(s).json(o);
  try {
    if (!ON) return out(503, { error: "Chưa cấu hình SUPABASE_URL và SUPABASE_SERVICE_KEY." });
    const b = typeof req.body === "string" ? JSON.parse(req.body || "{}") : req.body || {};
    const key = req.headers["x-access-code"] || "";
    const owner = Boolean(process.env.ADMIN_KEY) && hash(key) === hash(encodeURIComponent(process.env.ADMIN_KEY));
    const me = owner ? null : await findUser(key);
    if (!owner && (!me || me.role !== "admin")) return out(401, { error: "Không có quyền quản trị." });
    const mine = owner ? "" : `&company_id=eq.${me.company_id}`;

    if (b.action === "addCompany" && owner) {
      await db("companies", "POST", { name: b.name, monthly_fee: Number(b.fee), price_per_image: Number(b.price), monthly_cap: Number(b.cap) });
    } else if (b.action === "editCompany" && owner) {
      const v = [b.fee, b.price, b.cap].map(Number);
      if (!v.every((x) => Number.isInteger(x) && x >= 0)) return out(400, { error: "Phí, đơn giá, trần phải là số nguyên không âm." });
      await db(`companies?id=eq.${encodeURIComponent(b.id)}`, "PATCH", { monthly_fee: v[0], price_per_image: v[1], monthly_cap: v[2] });
    } else if (b.action === "draftStyle") {
      if (!Array.isArray(b.images) || !b.images.length) return out(400, { error: "Chọn ít nhất 1 ảnh mẫu." });
      return out(200, { draft: await draftStyle(b.images, b.profile) });
    } else if (b.action === "saveStyle") {
      const id = owner ? b.company : me.company_id;
      await db(`companies?id=eq.${encodeURIComponent(id)}`, "PATCH", { style_profile: String(b.profile || "").slice(0, 2000) });
    } else if (b.action === "saveLogo") {
      const logo = String(b.logo || "");
      if (logo && (!/^data:image\/png;base64,[A-Za-z0-9+/=]+$/.test(logo) || logo.length > 300000)) return out(400, { error: "Logo không hợp lệ hoặc quá lớn." });
      const id = owner ? b.company : me.company_id;
      await db(`companies?id=eq.${encodeURIComponent(id)}`, "PATCH", { logo });
    } else if (b.action === "addUser") {
      const code = crypto.randomBytes(9).toString("base64url");
      await db("users", "POST", { company_id: owner ? b.company : me.company_id, name: b.name, role: b.role === "admin" ? "admin" : "staff", code_hash: hash(code) });
      return out(200, { code });
    } else if (b.action === "toggleUser") {
      await db(`users?id=eq.${encodeURIComponent(b.id)}${mine}`, "PATCH", { active: Boolean(b.active) });
    } else if (b.action === "toggleCompany" && owner) {
      await db(`companies?id=eq.${encodeURIComponent(b.id)}`, "PATCH", { active: Boolean(b.active) });
    }

    const m = /^\d{4}-\d{2}$/.test(b.month) ? b.month : month();
    const [companies, users, usage] = await Promise.all([
      db(`companies?order=name${owner ? "" : `&id=eq.${me.company_id}`}`),
      db(`users?select=id,name,role,active,company_id&order=name${mine}`),
      db(`month_usage?month=eq.${m}${mine}`),
    ]);
    // Thông tin khách chỉ quản lý của chính công ty đó được xem
    const leads = owner ? [] : await db(`leads?order=created_at.desc&limit=200${mine}`);
    const report = companies.map((c) => {
      const staff = users.filter((u) => u.company_id === c.id).map((u) => ({ ...u, images: (usage.find((x) => x.user_id === u.id) || {}).images || 0 }));
      const rows = usage.filter((x) => x.company_id === c.id);
      const images = rows.reduce((s, x) => s + x.images, 0);
      return { ...c, staff, images, total: c.monthly_fee + rows.reduce((s, x) => s + x.amount, 0) };
    });
    return out(200, { owner, month: m, companies: report, leads });
  } catch (e) {
    console.error("admin:", e.message);
    return out(500, { error: e.message });
  }
};
