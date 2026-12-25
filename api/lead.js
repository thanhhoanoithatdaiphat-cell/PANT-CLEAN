const { handler } = require("./_lib");

// Chuyển thông tin khách tới Google Sheet (hoặc dịch vụ khác) qua LEAD_WEBHOOK_URL
module.exports = handler("POST", async (req, res, body) => {
  const clean = (v) => String(v || "").slice(0, 100).replace(/^[=+\-@\t\r]+/, "");
  const phone = String(body.phone || "").trim();
  if (!body.consent || !/^\+?[0-9 .]{9,15}$/.test(phone)) {
    return res.status(400).json({ error: "Cần số điện thoại hợp lệ và đồng ý liên hệ." });
  }
  if (!process.env.LEAD_WEBHOOK_URL) return res.status(503).json({ error: "Chưa cài đặt nơi nhận thông tin." });
  const r = await fetch(process.env.LEAD_WEBHOOK_URL, {
    method: "POST",
    body: JSON.stringify({ name: clean(body.name), phone: "'" + phone, room: clean(body.room), style: clean(body.style), budget: clean(body.budget) }),
  });
  if (!r.ok) throw new Error("Không gửi được thông tin, vui lòng thử lại.");
  res.status(200).json({ ok: true });
});
