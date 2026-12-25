const { generateImage, toJpegDataUrl, specsToText, handler, useQuota, checkPhoto } = require("./_lib");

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
    title: "Phương án 3",
    subtitle: "Bố trí thoáng đãng & tối giản chi phí",
    focus:
      "Prioritise openness and low cost: minimal loose furniture, wide walkways, simple affordable materials, lots of free floor space.",
  },
];

function buildPrompt(viewMode, specs, focus) {
  const info = specsToText(specs);
  if (viewMode === "floorplan") {
    return (
      "Using this empty 2D floor plan as the base, create a furnished top-down layout rendering of the same space. " +
      "Keep walls, doors and windows exactly where they are; do not change the room shape. Place furniture at realistic scale for the real dimensions given.\n" +
      `Design direction: ${focus}\n${info}\nOutput only the image.`
    );
  }
  return (
    "Design the interior of this room as a photorealistic render. If loose furniture is already there, you may replace it, but keep built-in cabinets, ancestral altars and items the client wants to keep. Keep the exact camera angle, perspective, walls, windows, doors, ceiling and floor area unchanged; only add furniture, finishes, lighting and decor. " +
    "Use realistic furniture scale for the real dimensions given.\n" +
    `Design direction: ${focus}\n${info}\nOutput only the image.`
  );
}

module.exports = handler("POST", async (req, res, body) => {
  if (!body.baseCleanImage) return res.status(400).json({ error: "Thiếu ảnh nền đã dọn sạch." });

  // Khách bỏ qua bước dọn nền thì phải lọc ảnh tại đây
  if (body.skipClean && body.viewMode !== "floorplan") {
    const reason = await checkPhoto(body.baseCleanImage);
    if (reason) return res.status(422).json({ error: reason });
  }
  useQuota(req, VARIANTS.length);

  const results = await Promise.allSettled(
    VARIANTS.map(async (v) => {
      const raw = await generateImage(buildPrompt(body.viewMode, body.specs, v.focus), body.baseCleanImage);
      return { id: v.id, title: v.title, subtitle: v.subtitle, imageBase64: await toJpegDataUrl(raw) };
    })
  );

  const variants = results.filter((r) => r.status === "fulfilled").map((r) => r.value);
  if (!variants.length) {
    const firstErr = results.find((r) => r.status === "rejected");
    throw new Error(firstErr ? firstErr.reason.message : "Không tạo được phương án nào.");
  }
  res.status(200).json({ variants });
});
