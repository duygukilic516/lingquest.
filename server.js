// LingQuest v12 beginner-tuned server
// This version keeps the v5 microphone flow and adds:
// - /api/transcribe for spoken answer transcription
// - /api/chat for real AI role-play replies
// - /api/feedback for personalized feedback
// - /api/tts for optional premium listening voices
//
// Run locally:
//   npm install
//   OPENAI_API_KEY=your_key npm start
//
// For real user testing, deploy this project to HTTPS and share the URL.

import express from "express";
import path from "path";
import { fileURLToPath } from "url";

const __filename = fileURLToPath(import.meta.url);
const __dirname = path.dirname(__filename);
const app = express();
const PORT = process.env.PORT || 8787;
const OPENAI_API_KEY = process.env.OPENAI_API_KEY || "";

app.use(express.json({ limit: "20mb" }));
app.use(express.static(__dirname));

const sessions = new Map();

app.post("/api/track", (req, res) => {
  const { sessionId, eventType, patch } = req.body || {};
  if (!sessionId) return res.json({ ok: false });
  const existing = sessions.get(sessionId) || { id: sessionId };
  sessions.set(sessionId, { ...existing, ...(patch || {}), lastEvent: eventType, lastSeenAt: new Date().toISOString() });
  res.json({ ok: true });
});

app.get("/api/events", (req, res) => {
  res.json({ sessions: Array.from(sessions.values()) });
});

app.post("/api/transcribe", async (req, res) => {
  if (!OPENAI_API_KEY) return res.status(503).json({ error: "No API key configured" });

  try {
    const { audio, mimeType = "audio/webm" } = req.body || {};
    if (!audio) return res.status(400).json({ error: "Missing audio" });

    const base64 = String(audio).split(",").pop();
    const buffer = Buffer.from(base64, "base64");
    const blob = new Blob([buffer], { type: mimeType });

    const form = new FormData();
    form.append("file", blob, "speech.webm");
    form.append("model", process.env.OPENAI_TRANSCRIBE_MODEL || "whisper-1");
    form.append("language", "en");

    const apiRes = await fetch("https://api.openai.com/v1/audio/transcriptions", {
      method: "POST",
      headers: { Authorization: `Bearer ${OPENAI_API_KEY}` },
      body: form
    });

    const data = await apiRes.json();
    res.status(apiRes.status).json({ text: data.text || "" });
  } catch (err) {
    res.status(500).json({ error: "Transcription failed" });
  }
});

app.post("/api/chat", async (req, res) => {
  if (!OPENAI_API_KEY) return res.status(503).json({ error: "No API key configured" });

  const { topic, level, role, turn, messages, userText } = req.body || {};
  const prompt = `
You are the user's English role-play partner in LingQuest.

Role: ${role}
Topic: ${topic}
User level: ${level}
Current turn: ${turn}

Important behavior:
- Stay in the role-play scenario.
- Do NOT give feedback yet.
- Do NOT grade the user.
- Reply as the real conversation partner.
- Use natural American English.
- Adapt vocabulary and grammar to the user's level.
- If the user makes a small error, understand the meaning, but do not correct until feedback.
- Keep it short: 1-2 sentences.
- Continue based on the user's actual answer.
- Ask the next realistic follow-up question.
- If the user's answer is unclear, politely clarify while staying in character.

Recent messages:
${(messages || []).map(m => `${m.role}: ${m.text}`).join("\n")}

User just said:
${userText || "[spoken response could not be transcribed]"}
`;

  try {
    const apiRes = await fetch("https://api.openai.com/v1/responses", {
      method: "POST",
      headers: {
        Authorization: `Bearer ${OPENAI_API_KEY}`,
        "Content-Type": "application/json"
      },
      body: JSON.stringify({
        model: process.env.OPENAI_MODEL || "gpt-4.1-mini",
        input: prompt
      })
    });

    const data = await apiRes.json();
    const reply = data.output_text || data.output?.[0]?.content?.[0]?.text || "";
    res.status(apiRes.status).json({ reply: reply.trim() || "I see. Could you tell me a little more?" });
  } catch (err) {
    res.status(500).json({ error: "AI reply failed" });
  }
});

app.post("/api/feedback", async (req, res) => {
  if (!OPENAI_API_KEY) return res.status(503).json({ error: "No API key configured" });

  const { topic, topicId, level, summary, messages, phrases } = req.body || {};
  const userTurns = (messages || []).filter(m => m.role === "user").map(m => m.text).join("\n");

  const prompt = `
Create personalized feedback for an English learning app called LingQuest.

Topic: ${topic}
Topic ID: ${topicId}
User level: ${level}
Activity summary: ${JSON.stringify(summary)}
Useful phrases from lesson: ${(phrases || []).join(" | ")}

User spoken turns:
${userTurns}

Return ONLY valid JSON with these exact keys:
{
  "communication": "...",
  "listening": "...",
  "naturalUpgrade": "...",
  "personalNote": "...",
  "nextStep": "..."
}

Rules:
- Feedback must match the topic and level; for Beginner use A1/A2 targets, for Intermediate use B1/B2 targets, for Advanced use C1-style nuance.
- Be warm, specific, and useful.
- Mention actual user wording if available.
- Give one natural American English upgrade.
- Do not be harsh.
- Keep each field under 35 words.
`;

  try {
    const apiRes = await fetch("https://api.openai.com/v1/responses", {
      method: "POST",
      headers: {
        Authorization: `Bearer ${OPENAI_API_KEY}`,
        "Content-Type": "application/json"
      },
      body: JSON.stringify({
        model: process.env.OPENAI_MODEL || "gpt-4.1-mini",
        input: prompt
      })
    });

    const data = await apiRes.json();
    const txt = data.output_text || data.output?.[0]?.content?.[0]?.text || "";
    let feedback;
    try {
      feedback = JSON.parse(txt);
    } catch {
      feedback = {
        communication: txt.slice(0, 160) || "You completed a real spoken interaction.",
        listening: "You completed the listening and reviewed your activity results.",
        naturalUpgrade: "Use a polite complete phrase from the lesson in your next attempt.",
        personalNote: "Your speech practice was included in this feedback.",
        nextStep: "Repeat the same situation once more with a smoother phrase."
      };
    }

    res.status(apiRes.status).json({ feedback });
  } catch (err) {
    res.status(500).json({ error: "Feedback failed" });
  }
});

app.post("/api/tts", async (req, res) => {
  if (!OPENAI_API_KEY) return res.status(503).json({ error: "No API key configured" });

  const { text, voice = "nova" } = req.body || {};
  try {
    const apiRes = await fetch("https://api.openai.com/v1/audio/speech", {
      method: "POST",
      headers: {
        Authorization: `Bearer ${OPENAI_API_KEY}`,
        "Content-Type": "application/json"
      },
      body: JSON.stringify({
        model: process.env.OPENAI_TTS_MODEL || "gpt-4o-mini-tts",
        voice,
        input: text,
        response_format: "mp3"
      })
    });

    if (!apiRes.ok) return res.status(apiRes.status).json({ error: "TTS failed" });
    const buf = Buffer.from(await apiRes.arrayBuffer());
    res.setHeader("Content-Type", "audio/mpeg");
    res.send(buf);
  } catch (err) {
    res.status(500).json({ error: "TTS failed" });
  }
});

app.get("/", (req, res) => res.sendFile(path.join(__dirname, "index.html")));

app.listen(PORT, () => {
  console.log(`LingQuest demo: http://localhost:${PORT}/`);
  console.log(`Admin stats:   http://localhost:${PORT}/admin.html`);
});
