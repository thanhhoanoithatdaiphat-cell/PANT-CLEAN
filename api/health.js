const { MODEL, handler } = require("./_lib");

module.exports = handler("GET", async (req, res) => {
  res.status(200).json({ ok: true, apiKeyConfigured: Boolean(process.env.GEMINI_API_KEY), model: MODEL });
});
