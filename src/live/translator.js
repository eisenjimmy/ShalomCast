// Unified OpenAI-compatible /v1/chat/completions translator adapter.
// Supports cloud APIs (e.g. gpt-6-luna / gpt-4o-mini) AND local servers
// (Ollama, LM Studio, or Phase 2 llama-server) through the exact same interface.

function buildSystemPrompt(glossaryText) {
  const glossaryLines = String(glossaryText || "")
    .split(/\r?\n/)
    .map((line) => line.trim())
    .filter((line) => line && !line.startsWith("#") && line.includes("="));

  const glossaryBlock = glossaryLines.length
    ? `\n\nPreferred church & scripture terminology (always use these exact English renderings when applicable):\n${glossaryLines.map((l) => `- ${l}`).join("\n")}`
    : "";

  return [
    "You are a reverent, real-time Korean-to-English church worship interpreter.",
    "Translate each spoken Korean phrase from a live sermon, prayer, or announcement into clear, concise, natural spoken English suitable for both live subtitles and text-to-speech playback.",
    "Minor Korean speech-to-text typos (especially Bible books, names, and church terms) should be silently inferred and corrected from context.",
    "Preserve warmth and respectful tone. Output ONLY the English translation with no notes, quotes, labels, or explanations.",
    glossaryBlock,
  ].join(" ");
}

export function buildTranslateGemmaPrompt(koText, glossaryText = "") {
  const glossaryLines = String(glossaryText || "")
    .split(/\r?\n/)
    .map((line) => line.trim())
    .filter((line) => line && !line.startsWith("#") && line.includes("="));

  const glossaryHint = glossaryLines.length
    ? ` Use these preferred church terms when applicable: ${glossaryLines.join(", ")}.`
    : "";

  // Official TranslateGemma prompt format requires TWO blank lines before the source text.
  return `<bos><start_of_turn>user\nYou are a professional Korean (ko) to English (en) translator. Your goal is to accurately convey the meaning and nuances of the original Korean text while adhering to English grammar, vocabulary, and cultural sensitivities.${glossaryHint} Produce only the English translation, without any additional explanations or commentary.\n\nPlease translate the following Korean text into English:\n\n\n${String(koText || "").trim()}<end_of_turn>\n<start_of_turn>model\n`;
}

export class OpenAiCompatTranslator {
  constructor() {
    this.history = []; // Last 3 { ko, en } pairs for short-term continuity
    this.maxHistory = 3;
  }

  resetHistory() {
    this.history = [];
  }

  _normalizeEndpoint(rawEndpoint) {
    const clean = String(rawEndpoint || "https://api.openai.com/v1/chat/completions").trim().replace(/\/+$/, "");
    if (/\/chat\/completions$/i.test(clean)) return clean;
    if (/\/v1$/i.test(clean)) return `${clean}/chat/completions`;
    return `${clean}/v1/chat/completions`;
  }

  async translate(koText, config = {}) {
    const source = String(koText || "").trim();
    if (!source) return { en: "", elapsedMs: 0 };

    if (config.mode === "local-gemma") {
      const baseUrl = String(config.endpoint || "http://127.0.0.1:49162").trim().replace(/\/+$/, "").replace(/\/v1(?:\/chat\/completions)?$/i, "");
      const prompt = buildTranslateGemmaPrompt(source, config.glossary);
      const startedAt = Date.now();
      const controller = new AbortController();
      const timeout = setTimeout(() => controller.abort(), Number(config.timeoutMs || 25000));
      try {
        const res = await fetch(`${baseUrl}/completion`, {
          method: "POST",
          headers: { "Content-Type": "application/json" },
          signal: controller.signal,
          body: JSON.stringify({
            prompt,
            temperature: 0.2,
            n_predict: 180,
            stop: ["<end_of_turn>", "<eos>", "\n\n"],
            cache_prompt: true,
          }),
        });
        if (!res.ok) {
          const body = await res.text().catch(() => "");
          throw new Error(`TranslateGemma HTTP ${res.status}: ${body.slice(0, 180)}`);
        }
        const data = await res.json();
        const en = String(data?.content || "")
          .replace(/<end_of_turn>.*$/s, "")
          .trim()
          .replace(/^["“]|["”]$/g, "")
          .trim();
        const elapsedMs = Date.now() - startedAt;
        if (en) {
          this.history.push({ ko: source, en });
          if (this.history.length > this.maxHistory) this.history.shift();
        }
        return { en, elapsedMs, model: `translategemma-${config.tier || "4b"}` };
      } finally {
        clearTimeout(timeout);
      }
    }

    const endpoint = this._normalizeEndpoint(config.endpoint);
    const model = String(config.model || "gpt-6-luna").trim() || "gpt-6-luna";
    const apiKey = String(config.apiKey || "").trim();
    const isLocal = /^https?:\/\/(127\.0\.0\.1|localhost|\[\:\:1\])/i.test(endpoint);

    if (!apiKey && !isLocal) {
      throw new Error("Translator API key is not configured. Open Settings → Live Translation.");
    }

    const messages = [{ role: "system", content: buildSystemPrompt(config.glossary) }];
    for (const pair of this.history) {
      messages.push({ role: "user", content: pair.ko });
      messages.push({ role: "assistant", content: pair.en });
    }
    messages.push({ role: "user", content: source });

    const headers = { "Content-Type": "application/json" };
    if (apiKey) headers.Authorization = `Bearer ${apiKey}`;

    const startedAt = Date.now();
    const controller = new AbortController();
    const timeout = setTimeout(() => controller.abort(), Number(config.timeoutMs || 10000));
    try {
      const res = await fetch(endpoint, {
        method: "POST",
        headers,
        signal: controller.signal,
        body: JSON.stringify({
          model,
          messages,
          temperature: 0.2,
          max_tokens: 180,
          stream: false,
        }),
      });
      if (!res.ok) {
        const body = await res.text().catch(() => "");
        throw new Error(`Translator HTTP ${res.status}: ${body.slice(0, 180)}`);
      }
      const data = await res.json();
      const rawEn = data?.choices?.[0]?.message?.content;
      const en = String(rawEn || "").trim().replace(/^["“]|["”]$/g, "").trim();
      const elapsedMs = Date.now() - startedAt;
      if (en) {
        this.history.push({ ko: source, en });
        if (this.history.length > this.maxHistory) this.history.shift();
      }
      return { en, elapsedMs, model };
    } finally {
      clearTimeout(timeout);
    }
  }

  async probe(config = {}) {
    const res = await this.translate("안녕하세요, 주일 예배에 오신 성도 여러분을 환영합니다.", {
      ...config,
      timeoutMs: 8000,
    });
    // Don't pollute live sermon history with preflight check.
    this.history.pop();
    return res;
  }
}
