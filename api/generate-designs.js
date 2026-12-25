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

const ROOMS = { "Phòng khách": "living room", "Phòng bếp": "kitchen", "Phòng ngủ": "bedroom" };

const ROOM_ITEMS = {
  "living room": "sofa, coffee table, armchair and a full-wall TV unit with tall cabinets",
  kitchen: "upper and lower kitchen cabinets, stone countertop and backsplash, appliances and a dining table",
  bedroom: "upholstered bed with headboard wall, bedside tables, wardrobe and a small desk",
  room: "furniture suited to the room and full-height storage cabinets",
};

const STYLES = {
  "Hiện đại": {
    name: "modern",
    ceiling: "drop plaster ceiling with a recessed perimeter cove",
    floor: "large-format stone-look porcelain tiles or warm oak planks",
    wall: "a feature wall of stone slab and vertical wood slats, the rest in warm white paint",
    palette: "warm white, greige, walnut wood, black metal accents",
    plants: "monstera and areca palm",
  },
  "Tối giản": {
    name: "minimalist",
    ceiling: "flat plaster ceiling with a shadow gap and hidden cove light",
    floor: "seamless light oak planks",
    wall: "smooth limewash paint with flush handleless panels",
    palette: "off-white, sand, pale oak",
    plants: "one areca palm",
  },
  Japandi: {
    name: "Japandi",
    ceiling: "plaster ceiling with light wood slats and hidden cove light",
    floor: "natural light oak planks",
    wall: "textured clay plaster with slim wooden slat panels",
    palette: "beige, natural oak, linen, muted charcoal",
    plants: "bamboo palm and bonsai",
  },
  Indochine: {
    name: "Indochine",
    ceiling: "tray ceiling with dark wood mouldings and a rattan ceiling fan light",
    floor: "patterned encaustic tiles combined with dark wood",
    wall: "cream walls with decorative wood trim, rattan panels and wainscoting",
    palette: "cream, dark teak, rattan, deep green, brass",
    plants: "potted palms and banana leaves",
  },
};

function buildPrompt(viewMode, specs, focus) {
  const info = specsToText(specs);
  if (viewMode === "floorplan") {
    return (
      "Using this empty 2D floor plan as the base, create a furnished top-down layout rendering of the same space. " +
      "Keep walls, doors and windows exactly where they are; do not change the room shape. Place furniture at realistic scale for the real dimensions given.\n" +
      `Design direction: ${focus}\n${info}\nOutput only the image.`
    );
  }
  const s = specs || {};
  const room = ROOMS[s.roomType] || "room";
  const style = STYLES[s.style] || STYLES["Hiện đại"];
  return [
    `Turn this photo into a finished, professionally designed ${style.name} ${room}, photographed for an interior design magazine.`,
    "STRICT RULE: the architecture is identical to the input photo. Every door and window keeps its exact position, size and shape. Solid walls stay solid, continuous walls: no new doors, windows, arches, niches or openings, and no walls added or removed. Furniture and cabinets never block existing doors or windows. Keep the same camera angle and beams. Keep ancestral altars, built-in cabinets and items the client wants to keep.",
    "Within this unchanged architecture, redesign the surface finishes and furnish the room fully:",
    "LOCATION: a real family home in Vietnam (tube house or apartment), tropical humid climate, built by a local Vietnamese interior contractor. It must look Vietnamese, not European or American:",
    "- cabinets and wall panels in moisture-resistant engineered wood with oak or walnut laminate, reaching the ceiling",
    "- matte porcelain floor tiles 80x80 cm or wood-look flooring",
    "- a simple, low plaster ceiling with few levels, a ceiling fan and a wall-mounted air conditioner",
    "- compact furniture sized for Vietnamese homes, tropical indoor plants",
    "- no fireplace, no radiators, no wall-to-wall carpet, no oversized Western furniture",
    `1. Ceiling: ${style.ceiling}.`,
    `2. Floor: ${style.floor}.`,
    `3. Walls: ${style.wall}.`,
    `4. Lighting: warm 3000K LED cove light in the ceiling, recessed downlights, one statement pendant, wall or shelf accent lights, soft daylight from the existing windows only.`,
    `5. Built-in joinery: ${ROOM_ITEMS[room]}, with open display shelves lit by LED strips.`,
    `6. Decor: framed art, books, ceramic vases, cushions, a thin flat rug, curtains only on existing windows, and ${style.plants}.`,
    `Palette and materials: ${style.palette}.`,
    `Design direction: ${focus}`,
    specsToText(s),
    "Photorealistic, realistic furniture scale, layered depth, soft shadows. No text or watermark.",
  ].join("\n");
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
