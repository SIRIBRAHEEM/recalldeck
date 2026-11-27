// Question and flashcard generation from analysed notes.

import {
  splitSentences,
  extractKeywords,
  rankSentences,
  findDefinitions,
  contentWords,
} from "./nlp.js";

let counter = 0;
export function nextId(prefix = "card") {
  counter += 1;
  return `${prefix}-${Date.now().toString(36)}-${counter}`;
}

// Deterministic pseudo-random generator so quizzes are reproducible per seed.
export function seededRandom(seed) {
  let s = seed >>> 0;
  return function () {
    s = (s * 1664525 + 1013904223) >>> 0;
    return s / 4294967296;
  };
}

export function shuffle(arr, rand = Math.random) {
  const a = arr.slice();
  for (let i = a.length - 1; i > 0; i--) {
    const j = Math.floor(rand() * (i + 1));
    [a[i], a[j]] = [a[j], a[i]];
  }
  return a;
}

// Build a cloze card by blanking a keyword inside its sentence.
export function makeCloze(sentence, keyword) {
  const escaped = keyword.replace(/[.*+?^${}()|[\]\\]/g, "\\$&");
  const re = new RegExp(`\\b${escaped}\\b`, "i");
  if (!re.test(sentence)) return null;
  const front = sentence.replace(re, "_____");
  return { front, answer: keyword };
}

// Generate a full deck of flashcards from raw note text.
export function generateDeck(text, { maxCards = 30 } = {}) {
  const cards = [];
  const seen = new Set();

  // 1. Definition cards: "What is X?" -> definition.
  for (const d of findDefinitions(text)) {
    const key = `def:${d.term.toLowerCase()}`;
    if (seen.has(key)) continue;
    seen.add(key);
    cards.push({
      id: nextId(),
      type: "definition",
      front: `What is ${d.term}?`,
      back: d.definition.charAt(0).toUpperCase() + d.definition.slice(1),
      source: d.source,
      keyword: d.term.toLowerCase(),
    });
  }

  // 2. Cloze cards from the most important sentences.
  const keywords = extractKeywords(text, 40).map((k) => k.phrase);
  const ranked = rankSentences(text).slice(0, 40);
  for (const r of ranked) {
    if (cards.length >= maxCards) break;
    const wordsInSentence = contentWords(r.sentence);
    const kw = keywords.find(
      (k) => !k.includes(" ") && wordsInSentence.includes(k)
    );
    if (!kw) continue;
    const key = `cloze:${kw}:${r.index}`;
    if (seen.has(key)) continue;
    const cloze = makeCloze(r.sentence, kw);
    if (!cloze) continue;
    seen.add(key);
    cards.push({
      id: nextId(),
      type: "cloze",
      front: cloze.front,
      back: cloze.answer,
      source: r.sentence,
      keyword: kw,
    });
  }

  return cards.slice(0, maxCards);
}

// Generate multiple choice questions. Distractors are other keywords of
// similar length so the answer is not obvious by shape.
export function generateQuiz(text, { count = 10, seed = 42 } = {}) {
  const rand = seededRandom(seed);
  const deck = generateDeck(text, { maxCards: 60 });
  const pool = extractKeywords(text, 60)
    .map((k) => k.phrase)
    .filter((p) => !p.includes(" "));
  const questions = [];

  for (const card of shuffle(deck, rand)) {
    if (questions.length >= count) break;
    const answer = card.type === "definition" ? card.keyword : card.back;
    if (!answer) continue;
    const candidates = pool.filter(
      (p) =>
        p !== answer.toLowerCase() &&
        Math.abs(p.length - answer.length) <= 4
    );
    const distractors = shuffle(candidates, rand).slice(0, 3);
    if (distractors.length < 3) continue;
    const options = shuffle([answer, ...distractors], rand);
    questions.push({
      id: nextId("q"),
      prompt:
        card.type === "definition"
          ? `Which term matches this definition? "${card.back}"`
          : card.front,
      options,
      answerIndex: options.indexOf(answer),
      source: card.source,
    });
  }
  return questions;
}

// Simple readability and coverage stats for the insights view.
export function textStats(text) {
  const sentences = splitSentences(text);
  const words = contentWords(text);
  const unique = new Set(words);
  return {
    sentences: sentences.length,
    words: words.length,
    uniqueWords: unique.size,
    keywords: extractKeywords(text, 12).map((k) => k.phrase),
  };
}
