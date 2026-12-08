const { generateImage, toJpegDataUrl, handler } = require("./_lib");

const PROMPTS = {
  perspective:
    "Edit this photo of an interior room. Remove ALL furniture, appliances, decorations, rugs, curtains, clutter, trash and people, leaving an empty room. " +
    "Realistically rebuild the floor, wall bases and any hidden surfaces. Keep the exact camera angle, perspective, room geometry, walls, ceiling, windows, doors and natural lighting unchanged. " +
    "Photorealistic result, same framing. Output only the edited image.",
  floorplan:
    "This is a 2D architectural floor plan. Remove all furniture symbols, fixtures, text labels and dimension marks. " +
    "Keep only the walls, doors and windows, drawn clearly on a clean white background, same top-down view and proportions. Output only the edited image.",
};

module.exports = handler("POST", async (req, res, body) => {
  if (!body.imageBase64) return res.status(400).json({ error: "Thiếu ảnh đầu vào." });
  const prompt = PROMPTS[body.viewMode] || PROMPTS.perspective;
  const raw = await generateImage(prompt, body.imageBase64);
  res.status(200).json({ cleanImageBase64: await toJpegDataUrl(raw) });
});
