// Unified OpenAI-compatible /v1/chat/completions translator adapter.
// Supports cloud APIs (e.g. gpt-6-luna / gpt-4o-mini) AND local servers
// (Ollama, LM Studio, or Phase 2 llama-server) through the exact same interface.

function entries(text) {
  return String(text || "").split(/\r?\n/).map(line => line.trim())
    .filter(line => line && !line.startsWith("#") && line.includes("="))
    .map(line => [line.slice(0, line.indexOf("=")).trim(), line.slice(line.indexOf("=") + 1).trim()])
    .filter(([key, value]) => key && value)
    .sort(([a], [b]) => b.length - a.length);
}

// STT varies the spacing of church titles. Match the phrase as transcribed
// and prioritize a congregation's own terms over the built-in disambiguations.
const translationHints = [
  ["하지 않을 수 없습니다", "cannot help but"],
  ...["first", "second", "third", "fourth", "fifth"].map((word, i) => [(i + 1) + "부 예배", word + " service"]),
];

function matchTerm(source, key) {
  if (source.includes(key) && !/^\d/.test(key)) return key;
  // Only tolerate optional whitespace in short Korean terms.
  if (!/^[가-힣0-9 ]{2,32}$/.test(key) || !/[가-힣]/.test(key)) return source.includes(key) ? key : null;
  const pattern = key.replaceAll(" ", "").split("").join(" *");
  const boundary = /^\d/.test(key) ? "(?<!\\d)" : "";
  return source.match(new RegExp(boundary + pattern))?.[0] || null;
}

export function filterRelevantGlossary(source, glossary) {
  const chosen = new Map();
  for (const [key, value] of [...entries(glossary), ...translationHints]) {
    const term = matchTerm(source, key);
    if (!term || chosen.has(term)) continue;
    if ([...chosen.keys()].some(longer => longer.includes(term) && !source.replaceAll(longer, "").includes(term))) continue;
    chosen.set(term, value);
    if (chosen.size === 12) break;
  }
  return Array.from(chosen, ([key, value]) => key + "=" + value).join("\n");
}

export function normalizeKoreanChurchStt(text, corrections) {
  // Only explicit, whole Korean phrases supplied by this congregation. Never rewrite numerals.
  for (const [from, to] of entries(corrections)) {
    if (!/^[가-힣 ]+$/.test(from) || !/^[가-힣 ]+$/.test(to)) continue;
    text = text.replace(new RegExp("(?<![\\p{L}\\p{N}])" + from + "(?![\\p{L}\\p{N}])", "gu"), to);
  }
  return text;
}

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
    "Preserve exact Bible references, negation, numbers, titles, English names and acronyms. Do not guess missing words. Ignore isolated filler or noise.",
    "Preserve warmth and respectful tone. Output ONLY the English translation with no notes, quotes, labels, or explanations.",
    glossaryBlock,
  ].join(" ");
}

export function buildTranslateGemmaPrompt(koText, glossaryText = "") {
  glossaryText = filterRelevantGlossary(koText, glossaryText);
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

const CARDINAL_UNITS = {
  zero: 0, one: 1, two: 2, three: 3, four: 4, five: 5, six: 6, seven: 7, eight: 8, nine: 9,
  ten: 10, eleven: 11, twelve: 12, thirteen: 13, fourteen: 14, fifteen: 15, sixteen: 16,
  seventeen: 17, eighteen: 18, nineteen: 19,
};
const CARDINAL_TENS = {
  twenty: 20, thirty: 30, forty: 40, fifty: 50, sixty: 60, seventy: 70, eighty: 80, ninety: 90,
};

function extractNumbers(text) {
  const tokens = String(text || "").toLowerCase().match(/\d+|[a-z]+/g) || [];
  const results = [];
  for (let i = 0; i < tokens.length; i += 1) {
    const tok = tokens[i];
    if (/^\d+$/.test(tok)) {
      results.push(tok);
      continue;
    }
    let val = null;
    if (tok in CARDINAL_UNITS) val = CARDINAL_UNITS[tok];
    else if (tok in CARDINAL_TENS) {
      val = CARDINAL_TENS[tok];
      const next = tokens[i + 1];
      if (next && next in CARDINAL_UNITS && CARDINAL_UNITS[next] >= 1 && CARDINAL_UNITS[next] <= 9) {
        val += CARDINAL_UNITS[next];
        i += 1;
      }
    } else if (tok === "hundred") {
      val = 100;
    }
    if (val === null) continue;
    if (val >= 1 && val <= 9 && tokens[i + 1] === "hundred") {
      val *= 100;
      i += 1;
      if (tokens[i + 1] === "and" && (tokens[i + 2] in CARDINAL_UNITS || tokens[i + 2] in CARDINAL_TENS)) {
        i += 1;
      }
      const rem = tokens[i + 1];
      if (rem in CARDINAL_UNITS) {
        val += CARDINAL_UNITS[rem];
        i += 1;
      } else if (rem in CARDINAL_TENS) {
        val += CARDINAL_TENS[rem];
        i += 1;
        const unit = tokens[i + 1];
        if (unit && unit in CARDINAL_UNITS && CARDINAL_UNITS[unit] >= 1 && CARDINAL_UNITS[unit] <= 9) {
          val += CARDINAL_UNITS[unit];
          i += 1;
        }
      }
    }
    results.push(String(val));
  }
  return results;
}

// Guard reference-only announcements. A model may try to supply the verse itself.
export function unsafeReference(source, translation) {
  const citation = source.match(/(\d+)\s*[장편]\s*(\d+)\s*절(?:\s*(?:에서|부터|[~–-])\s*(\d+)\s*절)?/);
  if (!citation) return false;
  if (/\d+\s*편\s*\d+\s*편/.test(source)) return true;
  const tail = source.slice(citation.index + citation[0].length);
  if (!citation[3] && /^\s*(?:에서|부터)\s*\d*\s*[가-힣]{1,5}절/.test(tail)) return true;
  const numbers = extractNumbers(translation);
  const expected = citation.slice(1).filter(Boolean).join(":");
  if (!numbers.some((_, i) =>
    numbers.slice(i, i + (citation[3] ? 3 : 2)).join(":") === expected)) return true;
  if (/[“"‘]|(?:기록|이르|말씀하|읽겠|봉독하|다음과 같)/.test(source)) return false;
  return /(?:which (?:reads|says)|as it is written|it reads)\b|:\s*["“]/i.test(translation);
}

function cleanTranslation(text) {
  return String(text || "").trim().replace(/^["“]([\s\S]+)["”]$/, "$1").trim();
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
    const source = normalizeKoreanChurchStt(String(koText || "").trim(), config.corrections);
    // Mixed speech can turn a spoken digit into an embedded letter (e.g. Room 2R1).
    // Hold ambiguous identifiers for the booth instead of guessing the intended number.
    if (config.mixed && /\broom\s+\d+[a-z]\d+(?![a-z0-9])/i.test(source)) {
      return { en: "", review: true, elapsedMs: 0 };
    }
    if (config.mixed && /[a-z]{2,}/i.test(source) && !/\p{Script=Hangul}/u.test(source)) {
      return { en: source, elapsedMs: 0, model: "English" };
    }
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
          signal: config.signal ? AbortSignal.any([config.signal, controller.signal]) : controller.signal,
          body: JSON.stringify({
            prompt,
            temperature: 0,
            repeat_penalty: 1.08,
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
        const en = cleanTranslation(data?.content?.replace(/<end_of_turn>.*$/s, ""));
        if (unsafeReference(source, en)) return { en: "", review: true };
        const elapsedMs = Date.now() - startedAt;
        if (en && !config.signal?.aborted) {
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

    const messages = [{ role: "system", content: buildSystemPrompt(filterRelevantGlossary(source, config.glossary)) }];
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
        signal: config.signal ? AbortSignal.any([config.signal, controller.signal]) : controller.signal,
        body: JSON.stringify({
          model,
          messages,
          temperature: 0,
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
      const en = cleanTranslation(rawEn);
      if (unsafeReference(source, en)) return { en: "", review: true };
      const elapsedMs = Date.now() - startedAt;
      if (en && !config.signal?.aborted) {
        this.history.push({ ko: source, en });
        if (this.history.length > this.maxHistory) this.history.shift();
      }
      return { en, elapsedMs, model };
    } finally {
      clearTimeout(timeout);
    }
  }

  async probe(config = {}, text = "안녕하세요, 주일 예배에 오신 성도 여러분을 환영합니다.") {
    const result = await new OpenAiCompatTranslator().translate(text, { ...config, timeoutMs: 8000 });
    if (result.review) throw new Error("Check the room number or scripture reference before broadcasting.");
    return result;
  }
}
