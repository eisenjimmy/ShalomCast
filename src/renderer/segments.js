// Parses raw church announcement text into paragraph-aware sentence segments
// and word tokens with exact character offsets and normalized timing weights.

const ABBREVIATIONS = /(?:Mr|Mrs|Ms|Dr|Prof|Sr|Jr|Rev|St|Ave|Blvd|Inc|Ltd|Co|Corp|vs|etc|e\.g|i\.e|Ph\.D|a\.m|p\.m)\.$/i;
const PAUSE_TAG_RE = /\[(?:pause|쉼)\s*(\d+(?:\.\d+)?)\s*(?:s|sec|초)?\]/gi;
const EXPR_TAG_RE = /^<\/?(?:breath|sigh|laugh)>$/i;

function isKoreanChar(ch) {
  const code = ch.charCodeAt(0);
  return (code >= 0xac00 && code <= 0xd7a3)
    || (code >= 0x1100 && code <= 0x11ff)
    || (code >= 0x3130 && code <= 0x318f);
}

function containsKorean(text) {
  return /[가-힣ᄀ-ᇿ㄰-㆏]/.test(text || "");
}

function countEnglishSyllables(word) {
  const clean = word.toLowerCase().replace(/[^a-z]/g, "");
  if (!clean) return 0;
  if (clean.length <= 3) return 1;
  const trimmed = clean.replace(/(?:[^laeiouy]es|ed|[^laeiouy]e)$/, "").replace(/^y/, "");
  const matches = trimmed.match(/[aeiouy]{1,2}/g);
  return Math.max(1, matches ? matches.length : 1);
}

function estimateTokenWeight(text) {
  let weight = 0;
  let hasSpeakable = false;

  // Split out ASCII alpha runs, numbers, and CJK/Korean chars
  const parts = String(text || "").match(/[A-Za-z]+|\d+|./g) || [];
  for (const part of parts) {
    if (/^[A-Za-z]+$/.test(part)) {
      weight += countEnglishSyllables(part) * 1.15;
      hasSpeakable = true;
    } else if (/^\d+$/.test(part)) {
      // Numbers take noticeably longer to pronounce than raw digit count implies
      weight += Math.max(1.4, part.length * 0.95);
      hasSpeakable = true;
    } else if (isKoreanChar(part)) {
      weight += 1.0;
      hasSpeakable = true;
    } else if (/[.,!?;:。！？]/.test(part)) {
      weight += /[.!?。！？]/.test(part) ? 1.25 : 0.6;
    } else if (/[※☎]/.test(part)) {
      weight += 1.4;
      hasSpeakable = true;
    }
  }

  return {
    weight: hasSpeakable ? Math.max(0.5, weight) : 0,
    speakable: hasSpeakable,
  };
}

function normalizeTokenFractions(tokens) {
  let totalWeight = 0;
  for (const tok of tokens) {
    if (tok.speakable) totalWeight += tok.weight;
  }
  if (totalWeight <= 0) {
    for (const tok of tokens) {
      tok.startFrac = 0;
      tok.endFrac = 0;
    }
    return;
  }
  let cursor = 0;
  for (const tok of tokens) {
    if (tok.speakable) {
      tok.startFrac = cursor / totalWeight;
      cursor += tok.weight;
      tok.endFrac = cursor / totalWeight;
    } else {
      tok.startFrac = cursor / totalWeight;
      tok.endFrac = cursor / totalWeight;
    }
  }
}

function tokenizeSlice(rawText, sliceStart, sliceEnd) {
  const slice = rawText.slice(sliceStart, sliceEnd);
  const tokens = [];
  const regex = /(\S+)(\s*)/g;
  let match;
  while ((match = regex.exec(slice)) !== null) {
    const wordText = match[1];
    const trailingSpace = match[2] || "";
    const charStart = sliceStart + match.index;
    const charEnd = charStart + wordText.length;
    const { weight, speakable } = estimateTokenWeight(wordText);
    const isTag = EXPR_TAG_RE.test(wordText);
    tokens.push({
      text: wordText,
      trailingSpace,
      charStart,
      charEnd,
      weight: isTag ? 0.7 : weight,
      speakable: isTag ? true : speakable,
      isTag,
      isPause: false,
      startFrac: 0,
      endFrac: 0,
    });
  }
  normalizeTokenFractions(tokens);
  return tokens;
}

function splitLineIntoRanges(rawText, lineStart, lineEnd) {
  const lineText = rawText.slice(lineStart, lineEnd);
  const trimmedOffset = lineText.search(/\S/);
  if (trimmedOffset === -1) return [];

  const trimmedEnd = lineText.trimEnd().length;
  const startAbs = lineStart + trimmedOffset;
  const endAbs = lineStart + trimmedEnd;
  const content = rawText.slice(startAbs, endAbs);
  const maxLen = containsKorean(content) ? 110 : 240;

  // Step 1: split on sentence-ending punctuation followed by whitespace.
  const sentences = [];
  let cursor = 0;
  const endRegex = /([.!?。！？]+['")\]]*)(\s+)/g;
  let m;
  while ((m = endRegex.exec(content)) !== null) {
    const candidateEnd = m.index + m[1].length;
    const snippet = content.slice(cursor, candidateEnd);
    const lastWord = snippet.trim().split(/\s+/).pop() || "";
    // Avoid splitting on common abbreviations or single capital initials ("J. Smith")
    if (ABBREVIATIONS.test(lastWord) || /^[A-Z]\.$/.test(lastWord)) {
      continue;
    }
    sentences.push([startAbs + cursor, startAbs + candidateEnd]);
    cursor = m.index + m[0].length;
  }
  if (cursor < content.length) {
    sentences.push([startAbs + cursor, endAbs]);
  }

  // Step 2: further split overly long sentences at commas/colons/spaces.
  const finalRanges = [];
  for (const [sStart, sEnd] of sentences) {
    let cur = sStart;
    while (sEnd - cur > maxLen) {
      const windowText = rawText.slice(cur, cur + maxLen);
      let splitAt = -1;
      // Prefer breaking after comma/semicolon/colon + space in the latter half.
      const punctBreak = [...windowText.matchAll(/[,;:、]\s+/g)];
      for (const pb of punctBreak) {
        if (pb.index >= maxLen * 0.35) {
          splitAt = pb.index + pb[0].length;
        }
      }
      if (splitAt === -1) {
        const lastSpace = windowText.lastIndexOf(" ");
        if (lastSpace > maxLen * 0.25) {
          splitAt = lastSpace + 1;
        } else {
          splitAt = maxLen;
        }
      }
      const chunkEnd = rawText.slice(cur, cur + splitAt).trimEnd().length + cur;
      if (chunkEnd > cur) {
        finalRanges.push([cur, chunkEnd]);
      }
      cur += splitAt;
      while (cur < sEnd && /\s/.test(rawText[cur])) cur += 1;
    }
    if (cur < sEnd) {
      finalRanges.push([cur, sEnd]);
    }
  }

  return finalRanges;
}

function splitLineIntoSegments(rawText, lineStart, lineEnd) {
  const lineText = rawText.slice(lineStart, lineEnd);
  const items = [];
  const pauseRe = new RegExp(PAUSE_TAG_RE.source, "gi");
  let lastEnd = 0;
  let match;

  while ((match = pauseRe.exec(lineText)) !== null) {
    if (match.index > lastEnd) {
      for (const range of splitLineIntoRanges(rawText, lineStart + lastEnd, lineStart + match.index)) {
        items.push({ isPause: false, start: range[0], end: range[1] });
      }
    }
    const sec = Math.max(0.1, Math.min(15, Number(match[1]) || 1));
    items.push({
      isPause: true,
      pauseMs: Math.round(sec * 1000),
      start: lineStart + match.index,
      end: lineStart + match.index + match[0].length,
    });
    lastEnd = match.index + match[0].length;
  }

  if (lastEnd < lineText.length) {
    for (const range of splitLineIntoRanges(rawText, lineStart + lastEnd, lineEnd)) {
      items.push({ isPause: false, start: range[0], end: range[1] });
    }
  }
  return items;
}

export function parseScriptToSegments(rawText) {
  const text = String(rawText || "");
  if (!text.trim()) return { paragraphs: [], segments: [] };

  const paragraphs = [];
  const segments = [];
  let lineStart = 0;
  let paragraphIndex = 0;

  while (lineStart <= text.length) {
    const nlIndex = text.indexOf("\n", lineStart);
    const lineEnd = nlIndex === -1 ? text.length : nlIndex;
    const rawLine = text.slice(lineStart, lineEnd).replace(/\r$/, "");
    const effectiveLineEnd = lineStart + rawLine.length;

    if (rawLine.trim()) {
      const entries = splitLineIntoSegments(text, lineStart, effectiveLineEnd);
      const paraSegIndices = [];
      for (let i = 0; i < entries.length; i += 1) {
        const entry = entries[i];
        const segText = text.slice(entry.start, entry.end).trim();
        if (!segText) continue;
        const segIndex = segments.length;
        if (entry.isPause) {
          segments.push({
            index: segIndex,
            paragraphIndex,
            text: segText,
            charStart: entry.start,
            charEnd: entry.end,
            isParagraphStart: i === 0,
            isParagraphEnd: i === entries.length - 1,
            isPause: true,
            pauseMs: entry.pauseMs,
            lang: "ko",
            tokens: [{
              text: segText,
              trailingSpace: "",
              charStart: entry.start,
              charEnd: entry.end,
              weight: 0,
              speakable: false,
              isTag: false,
              isPause: true,
              startFrac: 0,
              endFrac: 1,
            }],
          });
        } else {
          const tokens = tokenizeSlice(text, entry.start, entry.end);
          segments.push({
            index: segIndex,
            paragraphIndex,
            text: segText,
            charStart: entry.start,
            charEnd: entry.end,
            isParagraphStart: i === 0,
            isParagraphEnd: i === entries.length - 1,
            isPause: false,
            pauseMs: 0,
            lang: containsKorean(segText) ? "ko" : "en",
            tokens,
          });
        }
        paraSegIndices.push(segIndex);
      }
      if (paraSegIndices.length) {
        paragraphs.push({ index: paragraphIndex, segmentIndices: paraSegIndices });
        paragraphIndex += 1;
      }
    }

    if (nlIndex === -1) break;
    lineStart = nlIndex + 1;
  }

  return { paragraphs, segments };
}

export function sliceSegmentTokens(segment, startTokenIdx = 0, endTokenIdx = null) {
  if (!segment || !segment.tokens.length) {
    return { text: "", tokens: [], startTokenIdx: 0, endTokenIdx: -1 };
  }
  const safeStart = Math.max(0, Math.min(segment.tokens.length - 1, startTokenIdx));
  const safeEnd = endTokenIdx === null || endTokenIdx === undefined
    ? segment.tokens.length - 1
    : Math.max(safeStart, Math.min(segment.tokens.length - 1, endTokenIdx));

  const sliced = segment.tokens.slice(safeStart, safeEnd + 1).map((t) => ({ ...t }));
  normalizeTokenFractions(sliced);
  const text = sliced.map((t, i) => t.text + (i < sliced.length - 1 ? t.trailingSpace || " " : "")).join("").trim();
  return {
    text,
    tokens: sliced,
    startTokenIdx: safeStart,
    endTokenIdx: safeEnd,
  };
}

export function findPositionForCharOffset(segments, offset) {
  if (!segments.length) return { segmentIndex: 0, tokenIndex: 0 };
  const clamped = Math.max(0, offset || 0);
  for (const seg of segments) {
    if (clamped <= seg.charEnd) {
      for (let i = 0; i < seg.tokens.length; i += 1) {
        if (clamped <= seg.tokens[i].charEnd) {
          return { segmentIndex: seg.index, tokenIndex: i };
        }
      }
      return { segmentIndex: seg.index, tokenIndex: 0 };
    }
  }
  return { segmentIndex: 0, tokenIndex: 0 };
}

export function estimateSegmentDurationSec(seg, speed = 1.0) {
  if (!seg) return 0;
  if (seg.isPause) return Math.max(0.1, Number(seg.pauseMs || 1000) / 1000);
  const safeSpeed = Math.max(0.5, Number(speed) || 1.0);
  if (seg.lang === "ko") {
    const syllables = (seg.text.match(/[가-힣]/g) || []).length;
    const asciiWords = (seg.text.match(/[A-Za-z]+/g) || []).length;
    const digits = (seg.text.match(/\d+/g) || []).join("").length;
    const est = syllables * 0.165 + asciiWords * 0.34 + digits * 0.18 + 0.35;
    return Math.max(0.6, est / safeSpeed);
  }
  const words = (seg.text.match(/\S+/g) || []).length;
  return Math.max(0.6, (words * 0.38 + 0.25) / safeSpeed);
}

export function estimateScriptDurationSec(rawText, speed = 1.0, pauseGapMs = 500, sentenceGapMs = 180) {
  const { segments } = parseScriptToSegments(rawText);
  if (!segments.length) return 0;
  let total = 0;
  for (let i = 0; i < segments.length; i += 1) {
    const seg = segments[i];
    total += estimateSegmentDurationSec(seg, speed);
    if (i < segments.length - 1) {
      const next = segments[i + 1];
      if (seg.isPause || next.isPause) continue;
      total += seg.isParagraphEnd ? pauseGapMs / 1000 : sentenceGapMs / 1000;
    }
  }
  return total;
}

export function formatDurationClock(totalSeconds) {
  const sec = Math.max(0, Math.round(Number(totalSeconds) || 0));
  const m = Math.floor(sec / 60);
  const s = sec % 60;
  return `${m}:${String(s).padStart(2, "0")}`;
}
