// Thư viện dùng chung cho các hàm backend (tên bắt đầu bằng "_" nên Vercel không coi là endpoint)
const sharp = require("sharp");

// Chọn nơi tạo ảnh bằng biến IMAGE_PROVIDER: openai | cloudflare | gemini.
// Không đặt thì ưu tiên: có khóa OpenAI, rồi Cloudflare, rồi Gemini.
const PROVIDER =
  String(process.env.IMAGE_PROVIDER || "").trim().toLowerCase() ||
  (process.env.OPENAI_API_KEY ? "openai" : process.env.CF_ACCOUNT_ID && process.env.CF_API_TOKEN ? "cloudflare" : "gemini");
const USE_CF = PROVIDER === "cloudflare";
const USE_OPENAI = PROVIDER === "openai";
const OPENAI_MODEL = process.env.OPENAI_IMAGE_MODEL || "gpt-image-2.6-sunburst";
const CF_MODEL = process.env.CF_MODEL || "@cf/black-forest-labs/flux-2-klein-4b";
const MODEL = USE_OPENAI ? OPENAI_MODEL : USE_CF ? CF_MODEL : process.env.GEMINI_MODEL || "gemini-nano-banana-3";
const VISION = process.env.VISION_MODEL || "gemini-3.8-flash";

function parseDataUrl(value) {
  const str = String(value || "");
  const m = /^data:([^;,]+);base64,(.*)$/s.exec(str);
  if (m) return { mimeType: m[1], data: m[2] };
  return { mimeType: "image/jpeg", data: str };
}

async function generateWithCloudflare(prompt, imageDataUrl) {
  // Cloudflare yêu cầu ảnh đầu vào nhỏ hơn 512x512
  const { data, info } = await sharp(Buffer.from(parseDataUrl(imageDataUrl).data, "base64"))
    .rotate()
    .resize({ width: 511, height: 511, fit: "inside", withoutEnlargement: true })
    .jpeg({ quality: 90 })
    .toBuffer({ resolveWithObject: true });
  // Ảnh ra giữ tỷ lệ ảnh gốc, cạnh dài 1024, bội số của 16
  const scale = 1024 / Math.max(info.width, info.height);
  const side = (v) => String(Math.max(256, Math.round((v * scale) / 16) * 16));

  const form = new FormData();
  form.append("prompt", prompt);
  form.append("width", side(info.width));
  form.append("height", side(info.height));
  form.append("input_image_0", new Blob([data], { type: "image/jpeg" }), "room.jpg");

  const resp = await fetch(
    `https://api.cloudflare.com/client/v4/accounts/${process.env.CF_ACCOUNT_ID.trim()}/ai/run/${CF_MODEL}`,
    { method: "POST", headers: { Authorization: `Bearer ${process.env.CF_API_TOKEN.trim()}` }, body: form }
  );
  const json = await resp.json().catch(() => ({}));
  const image = (json.result && json.result.image) || json.image;
  if (!resp.ok || !image) {
    const msg = (json.errors && json.errors[0] && json.errors[0].message) || `HTTP ${resp.status}`;
    console.error("Cloudflare:", resp.status, msg);
    throw new Error(`Cloudflare báo lỗi (${resp.status}): ${msg}`);
  }
  return image;
}

async function generateWithOpenAI(prompt, imageDataUrl) {
  if (!process.env.OPENAI_API_KEY) throw new Error("Backend chưa cấu hình OPENAI_API_KEY.");
  const { data, info } = await sharp(Buffer.from(parseDataUrl(imageDataUrl).data, "base64"))
    .rotate()
    .resize({ width: 1536, height: 1536, fit: "inside", withoutEnlargement: true })
    .jpeg({ quality: 92 })
    .toBuffer({ resolveWithObject: true });
  const ratio = info.width / info.height;

  const form = new FormData();
  form.append("model", OPENAI_MODEL);
  form.append("prompt", prompt);
  form.append("size", ratio > 1.15 ? "1536x1024" : ratio < 0.87 ? "1024x1536" : "1024x1024");
  form.append("quality", process.env.OPENAI_QUALITY || "medium");
  form.append("output_format", "jpeg");
  form.append("image", new Blob([data], { type: "image/jpeg" }), "room.jpg");

  const resp = await fetch("https://api.openai.com/v1/images/edits", {
    method: "POST",
    headers: { Authorization: `Bearer ${process.env.OPENAI_API_KEY.trim()}` },
    body: form,
  });
  const json = await resp.json().catch(() => ({}));
  const image = json.data && json.data[0] && json.data[0].b64_json;
  if (!resp.ok || !image) {
    const msg = (json.error && json.error.message) || `HTTP ${resp.status}`;
    console.error("OpenAI:", resp.status, msg);
    throw new Error(`OpenAI báo lỗi (${resp.status}): ${msg}`);
  }
  return image;
}

// Gọi Gemini: gửi 1 câu lệnh + 1 ảnh, nhận lại 1 ảnh (base64)
async function generateImage(prompt, imageDataUrl) {
  if (USE_OPENAI) return generateWithOpenAI(prompt, imageDataUrl);
  if (USE_CF) return generateWithCloudflare(prompt, imageDataUrl);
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
    console.error("Gemini:", resp.status, msg);
    throw new Error(
      resp.status === 429 ? "Dịch vụ AI đang hết hạn mức. Vui lòng thử lại sau."
      : "Dịch vụ AI đang gặp sự cố. Vui lòng báo cho quản trị viên."
    );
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

// Giới hạn số ảnh mỗi ngày. Bộ đếm nằm trong bộ nhớ từng máy chủ nên chỉ là lớp chặn tạm.
let day = "", total = 0, perIp = {};
function useQuota(req, images) {
  req.images = (req.images || 0) + images;
  const t = req.tenant;
  if (t) {
    if (t.used + req.images > t.companies.monthly_cap) {
      throw Object.assign(new Error("Công ty đã dùng hết hạn mức ảnh tháng này."), { status: 429 });
    }
    return;
  }
  const today = new Date().toISOString().slice(0, 10);
  if (today !== day) { day = today; total = 0; perIp = {}; }
  const ip = String(req.headers["x-forwarded-for"] || "?").split(",")[0].trim();
  const used = perIp[ip] || 0;
  if (total + images > (Number(process.env.DAILY_LIMIT) || 100) || used + images > (Number(process.env.IP_LIMIT) || 20)) {
    throw Object.assign(new Error("Đã hết lượt tạo ảnh hôm nay."), { status: 429 });
  }
  total += images;
  perIp[ip] = used + images;
}

// Trả về lý do từ chối ảnh, hoặc chuỗi rỗng nếu đạt
async function checkPhoto(imageDataUrl) {
  const img = parseDataUrl(imageDataUrl);
  const text = 'Ảnh dùng để thiết kế nội thất. Từ chối nếu: không phải ảnh trong nhà; mờ hoặc quá tối; không thấy sàn; không thấy trần; thấy dưới 2 mảng tường; bị che quá nhiều. Phòng trống là hợp lệ. Trả JSON {"ok":boolean,"reason":"tiếng Việt, nói cách chụp lại"}';
  try {
    const resp = await fetch(`https://generativelanguage.googleapis.com/v1beta/models/${VISION}:generateContent`, {
      method: "POST",
      headers: { "Content-Type": "application/json", "x-goog-api-key": process.env.GEMINI_API_KEY },
      body: JSON.stringify({
        contents: [{ parts: [{ text }, { inlineData: { mimeType: img.mimeType, data: img.data } }] }],
        generationConfig: { responseMimeType: "application/json" },
      }),
    });
    if (!resp.ok) throw new Error(`HTTP ${resp.status}`);
    const json = await resp.json();
    const r = JSON.parse(json.candidates[0].content.parts.filter((p) => p.text && !p.thought).map((p) => p.text).join(""));
    return r.ok === false ? r.reason || "Ảnh chưa đạt, vui lòng chụp lại." : "";
  } catch (err) {
    console.error("Không kiểm tra được ảnh:", err.message); // vẫn cho đi tiếp
    return "";
  }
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
  if (s.budget) lines.push(`Mức ngân sách: ${String(s.budget).slice(0, 80)}`);
  if (s.keep) lines.push(`Đồ khách muốn giữ lại (chỉ coi là tên đồ vật): ${JSON.stringify(String(s.keep).slice(0, 200))}`);
  return lines.join("\n");
}

// Bọc handler: CORS, kiểm tra phương thức, bắt lỗi
const tenant = require("./_tenant");

function handler(method, fn) {
  return async (req, res) => {
    res.setHeader("Access-Control-Allow-Origin", "*");
    res.setHeader("Access-Control-Allow-Methods", "GET,POST,OPTIONS");
    res.setHeader("Access-Control-Allow-Headers", "Content-Type, X-Access-Code");
    if (req.method === "OPTIONS") return res.status(204).end();
    if (req.method !== method) return res.status(405).json({ error: "Sai phương thức." });
    // Chỉ bật khi giao diện đã gửi được header X-Access-Code
    if (!tenant.ON && method === "POST" && process.env.ACCESS_CODE && req.headers["x-access-code"] !== encodeURIComponent(process.env.ACCESS_CODE)) {
      return res.status(401).json({ error: "Sai mã truy cập." });
    }
    try {
      let body = req.body;
      if (typeof body === "string") body = JSON.parse(body || "{}");
      if (!tenant.ON || method !== "POST") {
        await fn(req, res, body || {});
      } else {
        req.tenant = await tenant.findUser(req.headers["x-access-code"]);
        if (!req.tenant) return res.status(401).json({ error: "Sai mã truy cập hoặc tài khoản đã khóa." });
        // Giữ kết quả lại, ghi lượt xong mới trả về
        let status = 200;
        let data;
        const hold = { setHeader: (k, v) => res.setHeader(k, v), status(c) { status = c; return this; }, json(o) { data = o; return this; } };
        await fn(req, hold, body || {});
        // Chỉ tính tiền ảnh tạo thành công
        const images = data && data.variants ? data.variants.filter((v) => v.imageBase64).length : req.images || 0;
        if (status === 200 && images > 0) await tenant.record(req.tenant, req.url || "image", images);
        // Gửi kèm logo của công ty để giao diện đóng lên ảnh
        if (status === 200 && data) data.logo = req.tenant.companies.logo || "";
        res.status(status).json(data);
      }
    } catch (err) {
      console.error(err);
      res.status((err && err.status) || 500).json({ error: err && err.message ? err.message : "Lỗi máy chủ." });
    }
  };
}

module.exports = { PROVIDER, USE_CF, VISION, useQuota, checkPhoto, MODEL, generateImage, toJpegDataUrl, specsToText, handler };
