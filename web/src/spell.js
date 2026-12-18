/*
 * Spell checking runs in the desktop shell, in C#, over the same Hunspell dictionaries the
 * accuracy was measured with. This module is only the page side of that conversation: it
 * sends paragraphs, and turns the answers into highlight ranges.
 *
 * In a plain browser there is no shell, so it reports that checking is unavailable rather
 * than pretending every word is correct.
 */
import { host } from './host.js';

export function available() {
  return typeof host.spellCheck === 'function';
}

/**
 * @param {Array<{key: string, text: string}>} items
 * @returns {Promise<{ok: boolean, results: Array<{key: string, spans: number[][], words: string[]}>}>}
 */
export async function checkParagraphs(items) {
  if (!available() || !items.length) {
    return { ok: false, results: [] };
  }
  const res = await host.spellCheck(items);
  if (!res || res.ok === false) {
    return { ok: false, results: [] };
  }
  return res;
}

export async function userDictionary(payload) {
  if (typeof host.userDictionary !== 'function') return { ok: false, words: [] };
  const res = await host.userDictionary(payload || {});
  return res && res.ok ? res : { ok: false, words: [], path: res && res.path };
}

export async function suggest(word) {
  if (typeof host.spellSuggest !== 'function') return [];
  const res = await host.spellSuggest(word);
  return (res && res.suggestions) || [];
}

/** The flagged words in a single piece of text, for tests and the suggestion popover. */
export async function misspelled(text) {
  const answer = await checkParagraphs([{ key: 'one', text: String(text || '') }]);
  const result = (answer.results || []).find((entry) => entry.key === 'one');
  return (result && result.words) || [];
}
