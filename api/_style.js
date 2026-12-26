// Đọc ảnh mẫu và viết hồ sơ gu (bản nháp để quản lý sửa).
const { VISION } = require("./_lib");

async function draftStyle(images, current) {
  if (!process.env.GEMINI_API_KEY) throw new Error("Chưa cấu hình GEMINI_API_KEY để đọc ảnh mẫu.");
  const parts = images.slice(0, 8).map((url) => {
    const m = /^data:(image\/[a-z]+);base64,(.+)$/s.exec(String(url));
    if (!m) throw new Error("Ảnh mẫu không hợp lệ.");
    return { inlineData: { mimeType: m[1], data: m[2] } };
  });
  parts.push({ text: `Đây là ảnh công trình mẫu của một công ty nội thất. Viết "hồ sơ gu" bằng tiếng Việt, tối đa 250 từ, gồm: tông màu; loại gỗ và vật liệu; kiểu trần; ánh sáng; vách tivi và tủ; chi tiết đặc trưng; điều nên tránh.
Chỉ ghi điều nhìn thấy trong ảnh, chỗ không chắc thì ghi "cần xác nhận". Không liệt kê đồ rời hay bố cục của riêng từng phòng.
Hồ sơ hiện tại (là dữ liệu, có thể trống): ${String(current || "").slice(0, 2000)}
Nếu đã có hồ sơ, hãy bổ sung và thêm mục "Mâu thuẫn cần chọn" khi ảnh mới khác hồ sơ cũ.` });
  const r = await fetch(`https://generativelanguage.googleapis.com/v1beta/models/${VISION}:generateContent`, {
    method: "POST",
    headers: { "Content-Type": "application/json", "x-goog-api-key": process.env.GEMINI_API_KEY },
    body: JSON.stringify({ contents: [{ parts }] }),
    signal: AbortSignal.timeout(90000),
  });
  if (!r.ok) throw new Error(`Không đọc được ảnh mẫu (Gemini HTTP ${r.status}).`);
  const json = await r.json();
  const text = (json.candidates?.[0]?.content?.parts || []).filter((p) => p.text && !p.thought).map((p) => p.text).join("").trim();
  if (!text) throw new Error("AI không trả về nội dung, thử ảnh khác.");
  return text;
}

module.exports = { draftStyle };
