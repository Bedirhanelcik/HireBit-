/**
 * The Knowledge agent cites passages as `[file.md::chunk]`. Those ids are for
 * the evaluation and the panel; a site visitor only needs the answer.
 */
const CHUNK_TAG = /[ \t]*\[[^\[\]\n]*::\d+[^\[\]\n]*\]/g;

export function stripCitations(text: string): string {
  return text.replace(CHUNK_TAG, "").trim();
}
