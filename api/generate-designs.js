const { generateImage, toJpegDataUrl, specsToText, handler, useQuota, checkPhoto } = require("./_lib");
const { db } = require("./_tenant");
const { planDesigns } = require("./_planner");

const VARIANTS = [
  {
    id: "variant-1",
    title: "Phương án 1",
    subtitle: "Tối ưu công năng & hệ tủ tích hợp lưu trữ",
    focus:
      "Prioritise function and storage: built-in cabinets up to the ceiling, smart multi-purpose furniture, efficient circulation and a clear layout.",
  },
  {
    id: "variant-2",
    title: "Phương án 2",
    subtitle: "Điểm nhấn thẩm mỹ & ánh sáng LED",
    focus:
      "Prioritise aesthetics: a strong feature wall or focal point, layered warm LED cove and accent lighting, rich textures and decorative details.",
  },
  {
    id: "variant-3",
    title: "Phá cách",
    subtitle: "Ý tưởng mới, táo bạo",
    focus:
      "Break away from the usual solution: surprise the client with one bold idea in ceiling or wall shape, curves, an unexpected accent colour or sculptural lighting. It may depart from the company taste in shape and colour, using materials a local contractor can build. Keep walkways, doors and required items.",
  },
];

const ROOMS = { "Phòng khách": "living room", "Phòng bếp": "kitchen", "Phòng ngủ": "bedroom" };
const STYLES = { "Hiện đại": "modern", "Tối giản": "warm minimalist", Japandi: "Japandi", Indochine: "Vietnamese Indochine", "Tân cổ điển": "neoclassical" };

const ITEMS = {
  Tivi: "exactly one wall-mounted television", Sofa: "a sofa", "Bàn trà": "a coffee table", "Tủ trang trí": "a display cabinet",
  "Tủ bếp": "kitchen cabinets", "Bàn ăn": "a dining table", "Tủ lạnh": "exactly one refrigerator",
  "Giường": "exactly one bed", "Tủ quần áo": "a wardrobe", "Bàn làm việc": "a work desk",
};

// Đổi các nút đã tích thành yêu cầu rõ ràng cho model
function needText(specs) {
  const s = specs || {};
  if (!Array.isArray(s.need)) return "";
  const list = s.need.filter((n) => Object.hasOwn(ITEMS, n)).map((n) => ITEMS[n]);
  const noTv = ["Phòng khách", "Phòng ngủ"].includes(s.roomType) && !s.need.includes("Tivi");
  return (list.length ? `The room must include ${list.join(", ")}. ` : "") + (noTv ? "This room has no television." : "");
}

// Câu khoá kết cấu, luôn gắn vào đầu mọi lệnh vẽ
const KEEP =
  "Edit this room photo. Keep the exact camera angle, and keep every wall, door, window and beam exactly where and as they are; solid walls stay solid.";

// Dùng khi bước lập bố cục bị lỗi
function fallbackPrompt(specs, focus) {
  const s = specs || {};
  return (
    `Furnish it as a calm ${STYLES[s.style] || "modern"} Vietnamese ${ROOMS[s.roomType] || "room"} with one focal wall, ` +
    `well spaced furniture and clear walkways, warm wood and neutral colours, layered warm lighting. ${focus}\n${specsToText(s)}`
  );
}

function floorplanPrompt(specs, focus) {
  return (
    "Using this 2D floor plan as the base, create a furnished top-down layout rendering. Keep walls, doors and windows exactly where they are. " +
    `Place furniture at realistic scale with clear walkways. ${focus}\n${specsToText(specs)}`
  );
}

// Ý đã được khách của công ty thích / chê cho cùng loại phòng
async function learned(tenant, specs) {
  if (!tenant) return "";
  try {
    const room = encodeURIComponent(String((specs || {}).roomType || "").slice(0, 500));
    const rows = await db(`feedback?company_id=eq.${tenant.company_id}&room=eq.${room}&order=created_at.desc&limit=30&select=liked,idea`);
    const pick = (v) => rows.filter((r) => r.liked === v).slice(0, 6).map((r) => `- ${r.idea}`).join("\n");
    const good = pick(true), bad = pick(false);
    return (good ? `Ideas clients liked (lean towards this taste, invent new variations, do not copy):\n${good}\n` : "") +
      (bad ? `Ideas clients disliked (avoid):\n${bad}` : "");
  } catch (err) {
    console.error("Không đọc được phản hồi:", err.message);
    return "";
  }
}

module.exports = handler("POST", async (req, res, body) => {
  if (!body.baseCleanImage) return res.status(400).json({ error: "Thiếu ảnh nền đã dọn sạch." });

  // Khách bỏ qua bước dọn nền thì phải lọc ảnh tại đây
  const single = Number.isInteger(body.only) && Boolean(VARIANTS[body.only]);
  if (!single && body.skipClean && body.viewMode !== "floorplan") {
    const reason = await checkPhoto(body.baseCleanImage);
    if (reason) return res.status(422).json({ error: reason });
  }
  // step "plan": chỉ lập bố cục. only: chỉ vẽ 1 phương án theo bố cục đã lập.
  const planOnly = body.step === "plan";
  if (!planOnly) useQuota(req, single ? 1 : VARIANTS.length);
  else if (req.tenant && req.tenant.used + VARIANTS.length > req.tenant.companies.monthly_cap) {
    return res.status(429).json({ error: "Công ty đã dùng hết hạn mức ảnh tháng này." });
  }

  const floorplan = body.viewMode === "floorplan";
  // Gu riêng của công ty đang dùng (chỉ có ở chế độ cho thuê)
  const gu = String(req.tenant?.companies?.style_profile || "").trim();
  const guText = gu ? `Company design taste (materials, colours, ceiling, lighting only; never copy furniture or layout): ${gu}` : "";
  let plan = null;
  if (single && body.plan && body.plan.prompt) {
    plan = [];
    plan[body.only] = { prompt: String(body.plan.prompt).slice(0, 1500), summary: String(body.plan.summary || "").slice(0, 400) };
  } else if (!floorplan && !single) {
    const t0 = Date.now();
    try {
      plan = await planDesigns(body.baseCleanImage, `${specsToText(body.specs)}\n${needText(body.specs)}\n${guText}\n${await learned(req.tenant, body.specs)}`, VARIANTS.map((v) => v.focus));
    } catch (err) {
      console.error("Không lập được bố cục:", err.message);
    }
    console.log(`Thời gian lập bố cục: ${Date.now() - t0} ms`);
  }
  if (planOnly) return res.status(200).json({ plans: plan });

  const results = await Promise.allSettled(
    (single ? [VARIANTS[body.only]] : VARIANTS).map(async (v) => {
      const i = VARIANTS.indexOf(v);
      const prompt = floorplan
        ? floorplanPrompt(body.specs, v.focus)
        : `${KEEP} ${plan ? plan[i].prompt : `${fallbackPrompt(body.specs, v.focus)} ${guText.slice(0, 700)}`} ${needText(body.specs)} Photorealistic interior photograph.`;
      // Hiện quyết định bố cục để người dùng kiểm tra; báo rõ khi phải dùng mẫu dự phòng
      const subtitle = plan ? plan[i].summary || v.subtitle : floorplan ? v.subtitle : `${v.subtitle} (chưa lập được bố cục)`;
      const t1 = Date.now();
      const raw = await generateImage(prompt, body.baseCleanImage);
      console.log(`Thời gian vẽ phương án ${i + 1}: ${Date.now() - t1} ms`);
      return { id: v.id, title: v.title, idea: plan ? String(plan[i].prompt).slice(0, 500) : "", subtitle, imageBase64: await toJpegDataUrl(raw) };
    })
  );

  const variants = results.filter((r) => r.status === "fulfilled").map((r) => r.value);
  if (!variants.length) {
    const firstErr = results.find((r) => r.status === "rejected");
    throw new Error(firstErr ? firstErr.reason.message : "Không tạo được phương án nào.");
  }
  res.status(200).json({ variants });
});
