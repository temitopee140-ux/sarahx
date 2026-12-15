// Sarah X backend. Runs on Vercel. Keys never reach the browser.
// Uses Gemini (free tier) if GEMINI_API_KEY is set, otherwise OpenAI.
const OPENAI_MODEL = process.env.OPENAI_MODEL || "gpt-4o-mini";
const GEMINI_MODELS = process.env.GEMINI_MODEL
  ? [process.env.GEMINI_MODEL]
  : ["gemini-3.5-flash-lite", "gemini-3.6-flash", "gemini-2.5-flash"];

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

async function callGemini(system, mode, messages, image) {
  const contents = mode === "plant"
    ? [{ role: "user", parts: [
        { text: "Please inspect this plant photo." },
        { inline_data: { mime_type: "image/jpeg", data: String(image).split(",")[1] || "" } },
      ] }]
    : messages.slice(-12).map((m) => ({
        role: m.role === "user" ? "user" : "model",
        parts: [{ text: String(m.content).slice(0, 4000) }],
      }));
  const payload = {
    systemInstruction: { parts: [{ text: system }] },
    contents,
    ...(mode === "plant" ? { generationConfig: { responseMimeType: "application/json" } } : {}),
  };
  let lastError = "The AI service returned an error.";
  for (const model of GEMINI_MODELS) {
    const r = await fetch(`https://generativelanguage.googleapis.com/v1beta/models/${model}:generateContent`, {
      method: "POST",
      headers: { "Content-Type": "application/json", "x-goog-api-key": process.env.GEMINI_API_KEY },
      body: JSON.stringify(payload),
    });
    const data = await r.json().catch(() => ({}));
    if (r.ok) {
      const text = (data.candidates?.[0]?.content?.parts || []).map((p) => p.text || "").join("");
      if (text) return { ok: true, text };
      lastError = "The AI gave an empty answer. Try again.";
      continue;
    }
    lastError = data.error?.message || lastError;
    if (r.status !== 404 && r.status !== 400) break;
  }
  return { ok: false, error: lastError };
}

async function callOpenAI(system, mode, messages, image) {
  const msgs = [{ role: "system", content: system }];
  if (mode === "plant") {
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
  const r = await fetch("https://api.openai.c
