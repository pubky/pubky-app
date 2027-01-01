/**
 * Text preprocessing, sentence splitting, and structured token preservation for
 * on-device post translation.
 *
 * Ensures code blocks, inline code, URLs, Pubky mentions (`pk:`, `pubky...`, `@handle`),
 * hashtags, and inline article media (`![alt](attachment:n)`) pass through untouched
 * while only natural-language prose is sent to the translation engine.
 */

const FENCED_CODE_BLOCK_RE = /```[\s\S]*?```/g;
const INLINE_CODE_RE = /`[^`\n]+`/g;
const ARTICLE_MEDIA_RE = /!\[[^\]]*\]\((?:attachment:\d+|pubky:\/\/[^)\s]+)\)/g;
const URL_RE = /\bhttps?:\/\/[^\s<>()[\]]+/gi;
const PUBKY_KEY_RE = /\b(?:pubky:\/\/|pk:)[a-z0-9]{20,}[^\s<>()[\]]*/gi;
const BARE_PUBKY_MENTION_RE = /\bpubky[a-z0-9]{52}\b/gi;
const MENTION_OR_HASHTAG_RE = /(^|[\s([{"'“‘])([@#][\p{L}\p{N}_-]+)/gu;

const INLINE_PROTECTED_RE =
  /(`[^`\n]+`|!\[[^\]]*\]\((?:attachment:\d+|pubky:\/\/[^)\s]+)\)|\bhttps?:\/\/[^\s<>()[\]]+|\b(?:pubky:\/\/|pk:)[a-z0-9]{20,}[^\s<>()[\]]*|\bpubky[a-z0-9]{52}\b|(?<=^|[\s([{"'“‘])[#@][\p{L}\p{N}_-]+)/gu;

const MARKDOWN_LINE_PREFIX_RE = /^(\s*(?:#{1,6}\s+|>\s+|[-*+]\s+|\d+\.\s+))(.*)$/;
const TARGET_TAG_ECHO_RE = /^\s*##[a-z]{2,3}:?\s+/i;

/**
 * Strips non-prose tokens (code, URLs, mentions, hashtags, article embeds) so
 * language detection operates solely on human-authored prose.
 */
export function cleanTextForLanguageDetection(content: string): string {
  return content
    .replace(FENCED_CODE_BLOCK_RE, ' ')
    .replace(INLINE_CODE_RE, ' ')
    .replace(ARTICLE_MEDIA_RE, ' ')
    .replace(URL_RE, ' ')
    .replace(PUBKY_KEY_RE, ' ')
    .replace(BARE_PUBKY_MENTION_RE, ' ')
    .replace(MENTION_OR_HASHTAG_RE, '$1 ')
    .replace(/\s+/g, ' ')
    .trim();
}

/**
 * Returns true if the post contains enough natural-language text to translate.
 * URL-only, emoji-only, hashtag-only, and code-only posts return false.
 */
export function hasTranslatableText(content: string): boolean {
  const cleaned = cleanTextForLanguageDetection(content);
  const letters = cleaned.match(/\p{L}/gu);
  return (letters?.length ?? 0) >= 3;
}

/**
 * Splits a single line/paragraph into sentences so `TranslatePsy` `en-xx` packs
 * receive a `##<TO> ` target tag on every sentence (Bergamot splits sentences
 * internally, so tagging only the start of a paragraph drops later sentences).
 */
export function splitIntoSentences(text: string): string[] {
  const trimmed = text.trim();
  if (!trimmed) return [];

  if (typeof Intl !== 'undefined' && typeof Intl.Segmenter === 'function') {
    const segmenter = new Intl.Segmenter('en', { granularity: 'sentence' });
    const sentences: string[] = [];
    for (const part of segmenter.segment(trimmed)) {
      const sentence = part.segment.trim();
      if (sentence) sentences.push(sentence);
    }
    if (sentences.length > 0) return sentences;
  }

  return trimmed
    .split(/(?<=[.!?。！？])\s+/)
    .map((s) => s.trim())
    .filter(Boolean);
}

/** Removes any accidental leading `##XX ` control tag echoed by a TranslatePsy model. */
export function stripEchoedTargetTag(text: string): string {
  return text.replace(TARGET_TAG_ECHO_RE, '').trim();
}

interface ProtectedLine {
  prefix: string;
  masked: string;
  tokens: string[];
  hasProse: boolean;
}

function protectInlineTokens(line: string): ProtectedLine {
  const prefixMatch = line.match(MARKDOWN_LINE_PREFIX_RE);
  const prefix = prefixMatch ? prefixMatch[1] : '';
  const body = prefixMatch ? prefixMatch[2] : line;

  const tokens: string[] = [];
  const masked = body.replace(INLINE_PROTECTED_RE, (match) => {
    const index = tokens.length;
    tokens.push(match);
    // Short alphanumeric sentinel verified to survive EuroNano, AfriNano, and CJK Bergamot NMT intact.
    return `ZXQ${index}`;
  });

  const withoutSentinels = masked.replace(/\bZXQ\d+\b/g, '').trim();
  const hasProse = /\p{L}/u.test(withoutSentinels);

  return { prefix, masked, tokens, hasProse };
}

function restoreInlineTokens(translated: string, tokens: string[]): string {
  if (tokens.length === 0) return translated;

  const restoredIndexes = new Set<number>();
  let output = translated.replace(/ZXQ\s*(\d+)/gi, (full, rawIndex: string) => {
    const idx = Number(rawIndex);
    if (Number.isInteger(idx) && idx >= 0 && idx < tokens.length) {
      restoredIndexes.add(idx);
      return tokens[idx];
    }
    return full;
  });

  // Safeguard: never silently drop a protected URL, mention, code span, or media token.
  const missing: string[] = [];
  for (let i = 0; i < tokens.length; i++) {
    if (!restoredIndexes.has(i)) {
      missing.push(tokens[i]);
    }
  }
  if (missing.length > 0) {
    output = output ? `${output} ${missing.join(' ')}` : missing.join(' ');
  }

  return output;
}

interface SegmentSlot {
  kind: 'raw' | 'line';
  rawText: string;
  protectedLine?: ProtectedLine;
  segmentIndex?: number;
}

/**
 * Translates markdown/social post text while preserving fenced code blocks,
 * blank lines, markdown line prefixes, inline code, URLs, mentions, hashtags,
 * and article attachment embeds.
 *
 * Calls `translateBatch` once with every translatable line segment so the engine
 * can batch work cleanly (and report progress across the whole post).
 */
export async function translateStructuredText(
  content: string,
  translateBatch: (segments: string[]) => Promise<string[]>,
): Promise<string> {
  if (!content.trim()) return content;

  // Split around fenced code blocks first so their newlines stay completely untouched.
  const parts = content.split(/(```[\s\S]*?```)/g);
  const slots: SegmentSlot[] = [];
  const batchInputs: string[] = [];

  for (const part of parts) {
    if (!part) continue;
    if (part.startsWith('```') && part.endsWith('```')) {
      slots.push({ kind: 'raw', rawText: part });
      continue;
    }

    const lines = part.split('\n');
    for (let i = 0; i < lines.length; i++) {
      if (i > 0) {
        slots.push({ kind: 'raw', rawText: '\n' });
      }
      const line = lines[i];
      if (!line.trim()) {
        slots.push({ kind: 'raw', rawText: line });
        continue;
      }

      const protectedLine = protectInlineTokens(line);
      if (!protectedLine.hasProse) {
        slots.push({ kind: 'raw', rawText: line });
        continue;
      }

      const segmentIndex = batchInputs.length;
      batchInputs.push(protectedLine.masked);
      slots.push({
        kind: 'line',
        rawText: line,
        protectedLine,
        segmentIndex,
      });
    }
  }

  if (batchInputs.length === 0) {
    return content;
  }

  const translatedBatch = await translateBatch(batchInputs);

  return slots
    .map((slot) => {
      if (slot.kind === 'raw' || slot.protectedLine === undefined || slot.segmentIndex === undefined) {
        return slot.rawText;
      }
      const translatedLine = translatedBatch[slot.segmentIndex] ?? slot.protectedLine.masked;
      return `${slot.protectedLine.prefix}${restoreInlineTokens(translatedLine, slot.protectedLine.tokens)}`;
    })
    .join('');
}
