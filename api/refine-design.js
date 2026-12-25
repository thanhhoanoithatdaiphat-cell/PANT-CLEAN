const { generateImage, toJpegDataUrl, specsToText, handler, useQuota } = require("./_lib");

module.exports = handler("POST", async (req, res, body) => {
  if (!body.referenceImage || !body.instruction) {
    return res.status(400).json({ error: "Thiếu ảnh hoặc nội dung chỉnh sửa." });
  }
  useQuota(req, 1);
  const prompt =
    "Edit this interior design image. Apply ONLY this change: " + String(body.instruction).slice(0, 500) + ". " +
    "Keep everything else identical: same room, camera angle, perspective, layout, other furniture and lighting. Photorealistic. Output only the edited image.\n" +
    specsToText(body.specs);
  const raw = await generateImage(prompt, body.referenceImage);
  res.status(200).json({ refinedImageBase64: await toJpegDataUrl(raw) });
});
