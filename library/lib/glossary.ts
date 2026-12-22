// L4: the author's glossary for a work, edited as plain lines "word = meaning".
// Pure, so the Writer's Room checks it in the browser and again on save. Nothing is ever prefilled.
export const GLOSSARY_MAX_WORDS = 500;
export const GLOSSARY_WORD_MAX = 60;
export const GLOSSARY_MEANING_MAX = 500;

export type Glossary = Record<string, string>;
export interface GlossaryCheck { ok: boolean; words: Glossary; errors: string[] }

export function parseGlossary(text: string): GlossaryCheck {
  const words: Glossary = {};
  const seen = new Map<string, number>();
  const errors: string[] = [];
  const lines = text.replace(/\r\n?/g, "\n").split("\n");
  lines.forEach((raw, i) => {
    const line = raw.trim();
    if (!line) return;
    const at = line.indexOf("=");
    if (at < 0) { errors.push(`Line ${i + 1}: write it as "word = meaning".`); return; }
    const word = line.slice(0, at).trim().replace(/\s+/g, " ");
    const meaning = line.slice(at + 1).trim().replace(/\s+/g, " ");
    if (!word || !meaning) { errors.push(`Line ${i + 1}: both the word and its meaning are needed.`); return; }
    if (word.length > GLOSSARY_WORD_MAX) { errors.push(`Line ${i + 1}: keep the word under ${GLOSSARY_WORD_MAX} characters.`); return; }
    if (meaning.length > GLOSSARY_MEANING_MAX) { errors.push(`Line ${i + 1}: keep the meaning under ${GLOSSARY_MEANING_MAX} characters.`); return; }
    const key = word.toLowerCase();
    if (seen.has(key)) { errors.push(`Line ${i + 1}: "${word}" is already on line ${seen.get(key)}.`); return; }
    seen.set(key, i + 1);
    words[word] = meaning;
  });
  if (Object.keys(words).length > GLOSSARY_MAX_WORDS) errors.push(`Up to ${GLOSSARY_MAX_WORDS} words per work.`);
  return { ok: errors.length === 0, words, errors };
}

export function glossaryText(words: Glossary): string {
  return Object.entries(words).map(([w, m]) => `${w} = ${m}`).join("\n");
}

/** A stored body back to words, ignoring anything that isn't a word → meaning string pair. */
export function glossaryFromBody(body: unknown): Glossary {
  const w = (body as { words?: unknown } | null)?.words;
  if (!w || typeof w !== "object") return {};
  return Object.fromEntries(Object.entries(w as Record<string, unknown>).filter(([k, v]) => typeof v === "string" && k.trim() && (v as string).trim())) as Glossary;
}

/** L6: beside "Send to Chainline", whether the zip brings a glossary. undefined = glossaries not switched on yet (0015). */
export function glossaryNote(words: number | undefined): string {
  if (words === undefined) return "No glossary goes with the zip yet: glossaries open once the library's glossary table is switched on.";
  if (words <= 0) return "No glossary words for this work yet, so the zip brings none.";
  return `The zip brings this work's glossary: ${words} word${words === 1 ? "" : "s"}.`;
}
