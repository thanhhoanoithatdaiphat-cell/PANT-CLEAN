// Lưu phản hồi thích / không thích để các lần sau gợi ý sát khách hơn.
const { handler } = require("./_lib");
const { db } = require("./_tenant");

module.exports = handler("POST", async (req, res, body) => {
  const clean = (v) => String(v || "").slice(0, 500);
  if (!req.tenant) return res.status(400).json({ error: "Chức năng học phản hồi cần bật Supabase." });
  if (!clean(body.idea)) return res.status(400).json({ error: "Thiếu nội dung phương án." });
  await db("feedback", "POST", {
    company_id: req.tenant.company_id, user_id: req.tenant.id, liked: Boolean(body.liked),
    idea: clean(body.idea), room: clean(body.room), style: clean(body.style),
  });
  return res.status(200).json({ ok: true });
});
