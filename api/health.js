const { USE_CF, MODEL, VISION, handler } = require("./_lib");

module.exports = handler("GET", async (req, res) => {
  const key = process.env.GEMINI_API_KEY;
  // Hỏi Google xem tên mô hình có tồn tại với khoá này không (không tạo ảnh, không kiểm tra hạn mức)
  const found = async (name) => {
    if (!key) return false;
    const r = await fetch(`https://generativelanguage.googleapis.com/v1beta/models/${name}`, { headers: { "x-goog-api-key": key } });
    return r.ok;
  };
  const [imageModelFound, visionModelFound] = await Promise.all([USE_CF ? null : found(MODEL), found(VISION)]);
  res.status(200).json({ ok: true, provider: USE_CF ? "cloudflare" : "gemini", apiKeyConfigured: Boolean(key), model: MODEL, imageModelFound, visionModel: VISION, visionModelFound });
});
