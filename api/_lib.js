// Thư viện dùng chung cho các hàm backend (tên bắt đầu bằng "_" nên Vercel không coi là endpoint)
const sharp = require("sharp");

const MODEL = process.env.GEMINI_MODEL || "gemini-2.5-flash-image";

function parseDataUrl(value) {
  const str = String(value || "");
  const m = /^data:([^;,]+);base64,(.*)$/s.exec(str);
  if (m) return { mimeType: m[1], data: m[2] };
  return { mimeType: "image/jpeg", data: str };
}

// Gọi Gemini: gửi 1 câu lệnh + 1 ảnh, nhận lại 1 ảnh (base64)
async function generateImage(prompt, imageDataUrl) {
  const apiKey = process.env.GEMINI_API_KEY;
  if (!apiKey) {
    throw new Error("Backend chưa cấu hình GEMINI_API_KEY (thêm trong Vercel > Settings > Environment Variables).");
  }
  const img = parseDataUrl(imageDataUrl);
  const url = `https://generativelanguage.googleapis.com/v1beta/models/${MODEL}:generateContent`;
  const resp = await fetch(url, {
    method: "POST",
    headers: { "Content-Type": "application/json", "x-goog-api-key": apiKey },
    body: JSON.stringify({
      contents: [
        {
          parts: [
            { text: prompt },
            { inlineData: { mimeType: img.mimeType, data: img.data } },
          ],
        },
      ],
      generationConfig: { responseModalities: ["IMAGE", "TEXT"] },
    }),
  });

  const json = await resp.json().catch(() => ({}));
  if (!resp.ok) {
    const msg = (json && json.error && json.error.message) || `HTTP ${resp.status}`;
    throw new Error(`Gemini báo lỗi: ${msg}`);
  }
  const parts = (json.candidates && json.candidates[0] && json.candidates[0].content && json.candidates[0].content.parts) || [];
  const imgPart = parts.find((p) => (p.inlineData && p.inlineData.data) || (p.inline_data && p.inline_data.data));
  if (!imgPart) {
    const text = parts.map((p) => p.text).filter(Boolean).join(" ").slice(0, 200);
    const block = json.promptFeedback && json.promptFeedback.blockReason;
    throw new Error(block ? `Gemini từ chối yêu cầu (${block}).` : `Gemini không trả về ảnh. ${text}`.trim());
  }
  return (imgPart.inlineData || imgPart.inline_data).data;
}

// Nén về JPEG tối đa 1280px để phản hồi nhẹ (Vercel Hobby giới hạn ~4,5 MB mỗi phản hồi)
async function toJpegDataUrl(base64) {
  const out = await sharp(Buffer.from(base64, "base64"))
    .rotate()
    .resize({ width: 1280, height: 1280, fit: "inside", withoutEnlargement: true })
    .jpeg({ quality: 80 })
    .toBuffer();
  return "data:image/jpeg;base64," + out.toString("base64");
}

function specsToText(specs) {
  const s = specs || {};
  const lines = [];
  if (s.roomType) lines.push(`Loại không gian: ${s.roomType}`);
  if (s.width || s.length) lines.push(`Kích thước thực tế: rộng ${s.width || "?"} m x dài ${s.length || "?"} m`);
  if (s.ceilingHeight) lines.push(`Chiều cao trần: ${s.ceilingHeight} m`);
  if (s.style) lines.push(`Phong cách: ${s.style}`);
  if (Array.isArray(s.materials) && s.materials.length) lines.push(`Vật liệu chủ đạo: ${s.materials.join("; ")}`);
  if (s.colorPalette) lines.push(`Bảng màu: ${s.colorPalette}`);
  if (s.layoutNotes) lines.push(`Yêu cầu bố trí công năng: ${s.layoutNotes}`);
  return lines.join("\n");
}

// Bọc handler: CORS, kiểm tra phương thức, bắt lỗi
function handler(method, fn) {
  return async (req, res) => {
    res.setHeader("Access-Control-Allow-Origin", "*");
    res.setHeader("Access-Control-Allow-Methods", "GET,POST,OPTIONS");
    res.setHeader("Access-Control-Allow-Headers", "Content-Type");
    if (req.method === "OPTIONS") return res.status(204).end();
    if (req.method !== method) return res.status(405).json({ error: "Sai phương thức." });
    try {
      let body = req.body;
      if (typeof body === "string") body = JSON.parse(body || "{}");
      await fn(req, res, body || {});
    } catch (err) {
      console.error(err);
      res.status(500).json({ error: err && err.message ? err.message : "Lỗi máy chủ." });
    }
  };
}

module.exports = { MODEL, generateImage, toJpegDataUrl, specsToText, handler };
