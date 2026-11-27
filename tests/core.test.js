import { describe, it, expect } from "vitest";
import {
  splitSentences,
  tokenize,
  contentWords,
  extractKeywords,
  rankSentences,
  summarize,
  findDefinitions,
} from "../src/lib/nlp.js";
import { generateDeck, generateQuiz, makeCloze, seededRandom, shuffle } from "../src/lib/quizgen.js";
import {
  newCardState,
  reviewCard,
  isDue,
  trainRecallModel,
  predictRecall,
  forgettingCurve,
  GRADES,
} from "../src/lib/srs.js";
import { SAMPLE_NOTES } from "../src/lib/sample.js";

describe("nlp", () => {
  it("splits sentences", () => {
    expect(splitSentences("One here. Two there! Three?").length).toBe(3);
  });

  it("tokenizes and drops stopwords from content words", () => {
    expect(tokenize("Hello, World!")).toEqual(["hello", "world"]);
    expect(contentWords("the quick brown fox")).toEqual(["quick", "brown", "fox"]);
  });

  it("extracts keywords from the sample notes", () => {
    const kw = extractKeywords(SAMPLE_NOTES, 10).map((k) => k.phrase);
    expect(kw.length).toBeGreaterThan(3);
    expect(kw.join(" ")).toContain("carbon dioxide");
    expect(kw.join(" ")).toContain("respiration");
  });

  it("ranks sentences and summarizes in reading order", () => {
    const ranked = rankSentences(SAMPLE_NOTES);
    expect(ranked.length).toBeGreaterThan(10);
    const summary = summarize(SAMPLE_NOTES, 3);
    expect(summary.length).toBe(3);
    const idx = summary.map((s) => SAMPLE_NOTES.indexOf(s.slice(0, 30)));
    expect(idx[0]).toBeLessThan(idx[1]);
    expect(idx[1]).toBeLessThan(idx[2]);
  });

  it("finds definitions", () => {
    const defs = findDefinitions(SAMPLE_NOTES);
    expect(defs.length).toBeGreaterThanOrEqual(4);
    expect(defs.some((d) => d.term.toLowerCase().includes("photosynthesis"))).toBe(true);
  });
});

describe("quizgen", () => {
  it("makes a cloze card", () => {
    const c = makeCloze("The mitochondria produces ATP.", "mitochondria");
    expect(c.front).toContain("_____");
    expect(c.answer).toBe("mitochondria");
    expect(makeCloze("Nothing here.", "absent")).toBeNull();
  });

  it("generates a deck with definition and cloze cards", () => {
    const deck = generateDeck(SAMPLE_NOTES);
    expect(deck.length).toBeGreaterThanOrEqual(8);
    expect(deck.some((c) => c.type === "definition")).toBe(true);
    expect(deck.some((c) => c.type === "cloze")).toBe(true);
    for (const c of deck) {
      expect(c.front.length).toBeGreaterThan(3);
      expect(c.back.length).toBeGreaterThan(0);
    }
  });

  it("generates quiz questions with one correct option", () => {
    const quiz = generateQuiz(SAMPLE_NOTES, { count: 5, seed: 7 });
    expect(quiz.length).toBeGreaterThanOrEqual(3);
    for (const q of quiz) {
      expect(q.options.length).toBe(4);
      expect(new Set(q.options).size).toBe(4);
      expect(q.answerIndex).toBeGreaterThanOrEqual(0);
      expect(q.answerIndex).toBeLessThan(4);
    }
  });

  it("is reproducible with the same seed", () => {
    const a = generateQuiz(SAMPLE_NOTES, { count: 4, seed: 99 });
    const b = generateQuiz(SAMPLE_NOTES, { count: 4, seed: 99 });
    expect(a.map((q) => q.prompt)).toEqual(b.map((q) => q.prompt));
  });

  it("shuffles without losing items", () => {
    const rand = seededRandom(1);
    const out = shuffle([1, 2, 3, 4, 5], rand);
    expect(out.slice().sort()).toEqual([1, 2, 3, 4, 5]);
  });
});

describe("srs", () => {
  it("schedules first good review for tomorrow", () => {
    const s = reviewCard(newCardState(0), GRADES.GOOD, 0);
    expect(s.intervalDays).toBe(1);
    expect(s.dueAt).toBe(86400000);
    expect(isDue(s, 0)).toBe(false);
    expect(isDue(s, 86400000)).toBe(true);
  });

  it("grows intervals with successful reviews", () => {
    let s = newCardState(0);
    s = reviewCard(s, GRADES.GOOD, 0);
    s = reviewCard(s, GRADES.GOOD, s.dueAt);
    expect(s.intervalDays).toBe(6);
    s = reviewCard(s, GRADES.GOOD, s.dueAt);
    expect(s.intervalDays).toBeGreaterThan(6);
  });

  it("resets on a lapse", () => {
    let s = newCardState(0);
    s = reviewCard(s, GRADES.GOOD, 0);
    s = reviewCard(s, GRADES.AGAIN, s.dueAt);
    expect(s.repetitions).toBe(0);
    expect(s.lapses).toBe(1);
    expect(s.dueAt - 86400000).toBe(600000);
  });

  it("keeps ease factor at or above 1.3", () => {
    let s = newCardState(0);
    for (let i = 0; i < 20; i++) s = reviewCard(s, GRADES.AGAIN, i * 1000);
    expect(s.easeFactor).toBeGreaterThanOrEqual(1.3);
  });

  it("trains the recall model and predicts in range", () => {
    const samples = [];
    for (let i = 0; i < 40; i++) {
      samples.push({ x: [1, 0.1, 1, 0.8, 0], y: 1 });
      samples.push({ x: [1, 3, 0.2, 0.2, 0.8], y: 0 });
    }
    const model = trainRecallModel(samples);
    expect(model.trained).toBe(80);
    expect(model.accuracy).toBeGreaterThan(0.9);
    const p = predictRecall(model.weights, newCardState(Date.now()));
    expect(p).toBeGreaterThanOrEqual(0);
    expect(p).toBeLessThanOrEqual(1);
  });

  it("forgetting curve decays over time", () => {
    const curve = forgettingCurve({ intervalDays: 6, easeFactor: 2.5 }, 10);
    expect(curve[0].retention).toBe(1);
    expect(curve[10].retention).toBeLessThan(curve[1].retention);
  });
});
