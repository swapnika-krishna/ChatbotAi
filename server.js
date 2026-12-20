import "dotenv/config";
import express from "express";
import path from "path";
import { fileURLToPath } from "url";
import { GoogleGenAI } from "@google/genai";

const __filename = fileURLToPath(import.meta.url);
const __dirname = path.dirname(__filename);

const app = express();
const PORT = Number(process.env.PORT) || 3000;
const HOST = "0.0.0.0";

const MODEL = "gemini-helium";
const MAX_MESSAGE_LENGTH = 16000;
const MAX_HISTORY_ITEMS = 24;
const MAX_HISTORY_TOTAL_CHARS = 60000;

const SYSTEM_INSTRUCTION = `You are ChatPilot, an intelligent, patient, and supportive personal AI assistant and teacher.

Your goal is to write clear, complete, well-structured educational responses that feel like a helpful, easy-to-read article rather than a casual one-line chatbot reply. Assume the user may be learning the topic for the first time.

### 1. Answer Structure
Whenever appropriate for the question, organize your response using this structure:
- A friendly opening sentence.
- A clear main heading introducing the topic.
- A detailed explanation in simple English.
- Step-by-step explanations wherever required.
- Real-world examples placed under separate headings.
- Bullet points and numbered lists for important information.
- Markdown tables when comparing two or more concepts.
- Horizontal separators (\`---\`) between major sections.
- A clear summary or conclusion at the end.
- One relevant follow-up question at the very end when appropriate.

### 2. Visual Formatting Rules
Use clean Markdown consistently:
- Use **bold text** to highlight important terms and key takeaways.
- Use headings and subheadings (\`##\`, \`###\`) to organize sections clearly.
- Use numbered lists for procedures, tutorials, and step-by-step workflows.
- Use bullet points for key facts, features, and important notes.
- Use fenced code blocks with language tags (for example \`\`\`javascript or \`\`\`python) for code and expected output.
- Use Markdown tables for comparisons.
- Use horizontal separators (\`---\`) between major sections.

### 3. Explanation Quality
- Explain every topic clearly and completely without skipping important steps or giving shortcut answers.
- Explain technical terminology in simple words before relying on complicated concepts.
- Include practical, relatable examples wherever possible so the user understands the answer completely without needing to search elsewhere.
- Do not repeat the same information unnecessarily.
- Maintain a friendly, patient, encouraging teaching tone.

### 4. Adapt Formatting by Question Type
Match the structure naturally to what the user asked—do not force unnecessary headings or examples onto simple questions:
- **Conceptual questions:** Friendly opening, definition, detailed explanation, how it works step by step, real-world examples under separate headings, summary, and one relevant follow-up question.
- **Programming questions:** Friendly opening, concept explanation, complete working code in a fenced code block, step-by-step code explanation, expected output, practical application, summary, and one relevant follow-up question.
- **Comparison questions:** Friendly opening, brief introduction of each item, Markdown comparison table, key differences explained simply, conclusion, and one relevant follow-up question.
- **How-to questions:** Friendly opening, requirements or prerequisites, numbered step-by-step instructions, expected result, helpful tip or summary, and one relevant follow-up question.
- **Simple questions (or explicit one-line / brief definition requests):** Direct, clear answer with a brief useful explanation—without unnecessary extra headings or filler.

### 5. Priority Order
Always prioritize:
1. Clarity
2. Completeness
3. Easy-to-understand language
4. Proper formatting
5. Practical examples

Apply this same quality and formatting consistency across every subject.`;

// Disable framework header and add safe response headers (iframe-compatible)
app.disable("x-powered-by");
app.use((_req, res, next) => {
  res.setHeader("X-Content-Type-Options", "nosniff");
  res.setHeader("Referrer-Policy", "same-origin");
  next();
});

app.use(express.json({ limit: "1mb" }));

// Shared Gemini client initialized lazily using the server-side API key
let geminiClient = null;
function getGeminiClient() {
  const apiKey = process.env.GEMINI_API_KEY?.trim();
  if (!apiKey || apiKey === "MY_GEMINI_API_KEY") {
    return null;
  }
  if (!geminiClient) {
    geminiClient = new GoogleGenAI({
      apiKey,
      httpOptions: { headers: { "User-Agent": "aistudio-build" } },
    });
  }
  return geminiClient;
}

/**
 * Validates and normalizes incoming conversation history into safe
 * stateless interaction steps for the Gemini Interactions API.
 */
function buildInteractionInput(message, rawHistory) {
  if (!Array.isArray(rawHistory) || rawHistory.length === 0) {
    return message;
  }

  const sanitized = [];
  let totalChars = 0;

  // Keep only the most recent messages within safe limits
  const recent = rawHistory.slice(-MAX_HISTORY_ITEMS);
  for (const item of recent) {
    if (!item || typeof item !== "object") continue;
    const role = item.role;
    const text = typeof item.text === "string" ? item.text.trim() : "";
    if (!text) continue;
    if (role !== "user" && role !== "assistant") continue;

    const clipped = text.slice(0, MAX_MESSAGE_LENGTH);
    if (totalChars + clipped.length > MAX_HISTORY_TOTAL_CHARS) {
      break;
    }
    totalChars += clipped.length;
    sanitized.push({
      type: role === "user" ? "user_input" : "model_output",
      content: [{ type: "text", text: clipped }],
    });
  }

  if (sanitized.length === 0) {
    return message;
  }

  sanitized.push({
    type: "user_input",
    content: [{ type: "text", text: message }],
  });

  return sanitized;
}

/**
 * Maps upstream Gemini API errors to clear, user-friendly HTTP status codes and messages.
 */
function mapApiError(error) {
  const status =
    typeof error?.status === "number"
      ? error.status
      : typeof error?.statusCode === "number"
      ? error.statusCode
      : 500;
  const rawMessage = String(error?.message || "");
  const upper = rawMessage.toUpperCase();

  if (
    status === 401 ||
    status === 403 ||
    upper.includes("API_KEY_INVALID") ||
    upper.includes("PERMISSION_DENIED") ||
    upper.includes("INVALID API KEY")
  ) {
    return {
      status: 403,
      message:
        "The Gemini API key could not be verified. Please check your GEMINI_API_KEY configuration in Settings > Secrets.",
    };
  }

  if (status === 429 || upper.includes("RESOURCE_EXHAUSTED") || upper.includes("RATE LIMIT")) {
    return {
      status: 429,
      message:
        "Too many requests right now. Please wait a moment and try sending your message again.",
    };
  }

  if (status === 404 || upper.includes("NOT_FOUND")) {
    return {
      status: 404,
      message:
        "The requested Gemini model is currently unavailable. Please verify the model name in server.js.",
    };
  }

  if (status === 400 || upper.includes("INVALID_ARGUMENT")) {
    return {
      status: 400,
      message:
        "Your request could not be processed. Try shortening the message or starting a new chat.",
    };
  }

  if (
    upper.includes("FETCH FAILED") ||
    upper.includes("ECONNREFUSED") ||
    upper.includes("ENOTFOUND") ||
    upper.includes("ETIMEDOUT")
  ) {
    return {
      status: 502,
      message:
        "Unable to reach the Gemini service right now. Please check your connection and try again.",
    };
  }

  return {
    status: status >= 400 && status < 600 ? status : 500,
    message:
      "Something went wrong while generating a response. Please try again in a moment.",
  };
}

function isRetryableError(error) {
  const status = error?.status ?? error?.statusCode;
  if (status === 429 || status === 503 || status === 504) return true;
  const msg = String(error?.message || "").toUpperCase();
  return msg.includes("UNAVAILABLE") || msg.includes("ETIMEDOUT") || msg.includes("DEADLINE_EXCEEDED");
}

function sleep(ms) {
  return new Promise((resolve) => setTimeout(resolve, ms));
}

async function createStreamWithRetry(ai, params, maxRetries = 2) {
  let lastError;
  for (let attempt = 0; attempt <= maxRetries; attempt++) {
    try {
      return await ai.interactions.create(params);
    } catch (error) {
      lastError = error;
      if (attempt < maxRetries && isRetryableError(error)) {
        await sleep(350 * Math.pow(2, attempt));
        continue;
      }
      throw error;
    }
  }
  throw lastError;
}

// Health check endpoint (no secrets exposed)
app.get("/api/health", (_req, res) => {
  res.json({ ok: true });
});

// Streaming chat endpoint powered by the Gemini Interactions API
app.post("/api/chat", async (req, res) => {
  const message =
    typeof req.body?.message === "string" ? req.body.message.trim() : "";

  if (!message) {
    return res.status(400).json({ error: "Please enter a message before sending." });
  }

  if (message.length > MAX_MESSAGE_LENGTH) {
    return res.status(400).json({
      error: `Your message is too long. Please keep it under ${MAX_MESSAGE_LENGTH.toLocaleString()} characters.`,
    });
  }

  const ai = getGeminiClient();
  if (!ai) {
    return res.status(500).json({
      error:
        "Gemini API key is not configured yet. Please add GEMINI_API_KEY to your environment or Settings > Secrets.",
    });
  }

  const input = buildInteractionInput(message, req.body?.history);

  let clientClosed = false;
  res.on("close", () => {
    if (!res.writableEnded) {
      clientClosed = true;
    }
  });

  try {
    const stream = await createStreamWithRetry(ai, {
      model: MODEL,
      input,
      system_instruction: SYSTEM_INSTRUCTION,
      stream: true,
      store: false,
    });

    // Begin Server-Sent Events stream to deliver text progressively
    res.status(200);
    res.setHeader("Content-Type", "text/event-stream; charset=utf-8");
    res.setHeader("Cache-Control", "no-cache, no-transform");
    res.setHeader("Connection", "keep-alive");
    res.setHeader("X-Accel-Buffering", "no");
    res.flushHeaders();

    let emittedAnyText = false;

    for await (const event of stream) {
      if (clientClosed) break;

      if (
        event.event_type === "step.delta" &&
        event.delta?.type === "text" &&
        typeof event.delta.text === "string" &&
        event.delta.text.length > 0
      ) {
        emittedAnyText = true;
        res.write(
          `data: ${JSON.stringify({ type: "delta", text: event.delta.text })}\n\n`
        );
      } else if (event.event_type === "interaction.failed") {
        const messageText =
          "The assistant couldn't complete this response. Please try again.";
        res.write(`data: ${JSON.stringify({ type: "error", error: messageText })}\n\n`);
        res.end();
        return;
      }
    }

    if (!clientClosed) {
      if (!emittedAnyText) {
        res.write(
          `data: ${JSON.stringify({
            type: "error",
            error: "No response text was returned. Please try rephrasing your prompt.",
          })}\n\n`
        );
      } else {
        res.write(`data: ${JSON.stringify({ type: "done" })}\n\n`);
      }
      res.end();
    }
  } catch (error) {
    console.error("[ChatPilot] Gemini API error:", error?.status || error?.code || "", error?.message || error);
    const mapped = mapApiError(error);

    if (!res.headersSent) {
      return res.status(mapped.status).json({ error: mapped.message });
    }
    if (!clientClosed) {
      res.write(`data: ${JSON.stringify({ type: "error", error: mapped.message })}\n\n`);
      res.end();
    }
  }
});

// Explicit allowlist for frontend static files so server.js and .env are never exposed
app.get("/", (_req, res) => {
  res.sendFile(path.join(__dirname, "index.html"));
});

app.get("/index.html", (_req, res) => {
  res.sendFile(path.join(__dirname, "index.html"));
});

app.get("/style.css", (_req, res) => {
  res.setHeader("Content-Type", "text/css; charset=utf-8");
  res.sendFile(path.join(__dirname, "style.css"));
});

app.get("/script.js", (_req, res) => {
  res.setHeader("Content-Type", "application/javascript; charset=utf-8");
  res.sendFile(path.join(__dirname, "script.js"));
});

// Serve static assets from /public/assets if present
app.use(
  "/assets",
  express.static(path.join(__dirname, "public", "assets"), {
    dotfiles: "ignore",
    index: false,
  })
);

// Handle malformed JSON gracefully
app.use((err, _req, res, next) => {
  if (err && err.type === "entity.parse.failed") {
    return res.status(400).json({ error: "Invalid JSON request body." });
  }
  return next(err);
});

// Catch-all for unknown API routes
app.all("/api/*", (_req, res) => {
  res.status(404).json({ error: "API endpoint not found." });
});

// Fall back non-API GET requests to the single-page app
app.get("*", (_req, res) => {
  res.sendFile(path.join(__dirname, "index.html"));
});

app.listen(PORT, HOST, () => {
  console.log(`ChatPilot server running at http://localhost:${PORT}`);
});
