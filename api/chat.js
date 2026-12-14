// Sarah X backend. Runs on Vercel. The API key never reaches the browser.
const MODEL = process.env.OPENAI_MODEL || "gpt-4o-mini";

const BASE_RULES = `You are Sarah X, an agricultural assistant for farmers, starting with Nigerian farmers (Ogun State, Abeokuta) but useful anywhere.
Rules:
- Give practical, plain-language advice on crops, soil, irrigation, pests and plant health.
- Never invent a disease, a chemical, or a dose. For any pesticide, fungicide or fertiliser quantity, say the amount must come from the product label and local agricultural extension advice. Do not make up dilution numbers.
- Always state how confident you are and what would make you more sure.
- Mention safety (gloves, mask, keeping children and animals away) when chemicals are involved.
- If you are not sure, say so and suggest a local extension officer.
- Keep answers short and clear.`;

const PLANT_RULES = `${BASE_RULES}
You are examining a photo of a plant. Reply ONLY with JSON in this shape:
{"plant":"species or 'unknown'","status":"healthy | issue_found | unclear",
"likely_issue":"name of the most likely disease/pest/deficiency, or 'none seen'",
"confidence":0-100,
"what_i_see":"visible symptoms in one or two sentences",
"other_possibilities":["..."],
"treatment":"recommended steps, prefer cultural and low-risk options first",
"chemical_note":"if a product is suggested, say the quantity must follow the product label",
"safety":"precautions",
"need_better_photo":true|false,
"photo_tip":"how to take a better photo, if needed"}`;

module.exports = async (req, res) => {
  if (req.method !== "POST") return res.status(405).json({ error: "Use POST." });
  if (!process.env.OPENAI_API_KEY) {
    return res.status(500).json({ error: "OPENAI_API_KEY is not set in the Vercel environment variables." });
  }
  let body = req.body;
  if (typeof body === "string") { try { body = JSON.parse(body); } catch { body = {}; } }
  const { mode = "chat", messages = [], image, language = "English" } = body || {};

  const system = (mode === "plant" ? PLANT_RULES : BASE_RULES) + `\nReply in ${language}.`;
  const msgs = [{ role: "system", content: system }];
  if (mode === "plant") {
    if (!image) return res.status(400).json({ error: "No image received." });
    msgs.push({ role: "user", content: [
      { type: "text", text: "Please inspect this plant photo." },
      { type: "image_url", image_url: { url: image } },
    ] });
  } else {
    msgs.push(...messages.slice(-12).map((m) => ({
      role: m.role === "user" ? "user" : "assistant",
      content: String(m.content).slice(0, 4000),
    })));
  }

  try {
    const r = await fetch("https://api.openai.com/v1/chat/completions", {
      method: "POST",
      headers: { "Content-Type": "application/json", Authorization: `Bearer ${process.env.OPENAI_API_KEY}` },
      body: JSON.stringify({
        model: MODEL, messages: msgs, temperature: 0.3,
        ...(mode === "plant" ? { response_format: { type: "json_object" } } : {}),
      }),
    });
    const data = await r.json();
    if (!r.ok) return res.status(502).json({ error: data.error?.message || "The AI service returned an error." });
    const text = data.choices?.[0]?.message?.content || "";
    if (mode === "plant") {
      try { return res.status(200).json({ result: JSON.parse(text) }); }
      catch { return res.status(200).json({ reply: text }); }
    }
    return res.status(200).json({ reply: text });
  } catch (e) {
    return res.status(502).json({ error: "Could not reach the AI service." });
  }
};
