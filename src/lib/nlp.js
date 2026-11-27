// Text analysis utilities: tokenizing, sentence splitting, TF-IDF scoring,
// keyword extraction and extractive summarization. Everything runs locally.

export const STOPWORDS = new Set(
  (
    "a about above after again against all am an and any are as at be because been before being below between both but by " +
    "could did do does doing down during each few for from further had has have having he her here hers herself him himself his how " +
    "i if in into is it its itself let me more most my of on once only or other our ours ourselves out over own same she should so some " +
    "such than that the their theirs them themselves then there these they this those through to too under until up very was we were what " +
    "when where which while who whom why with would you your yours yourself yourselves also one two first second may might must shall will " +
    "can cannot per via within without upon among across behind beyond plus except thus hence therefore however moreover furthermore " +
    "meanwhile otherwise instead rather quite just even still already yet ever never often sometimes always usually generally typically " +
    "e g i e etc eg ie vs mr mrs dr st"
  ).split(" ")
);

export function splitSentences(text) {
  if (!text) return [];
  const cleaned = text.replace(/\s+/g, " ").trim();
  if (!cleaned) return [];
  const parts = cleaned.match(/[^.!?]+[.!?]+["')\]]*|[^.!?]+$/g) || [];
  return parts.map((s) => s.trim()).filter((s) => s.length > 2);
}

export function tokenize(text) {
  return (text.toLowerCase().match(/[a-z][a-z0-9'-]*/g) || []).map((w) =>
    w.replace(/^'+|'+$/g, "")
  );
}

export function contentWords(text) {
  return tokenize(text).filter((w) => w.length > 2 && !STOPWORDS.has(w));
}

// Term frequency map for a list of tokens.
export function termFrequency(tokens) {
  const tf = new Map();
  for (const t of tokens) tf.set(t, (tf.get(t) || 0) + 1);
  return tf;
}

// TF-IDF over the sentences of one document. Returns a Map word -> score.
export function tfidfScores(sentences) {
  const docs = sentences.map((s) => contentWords(s));
  const n = docs.length || 1;
  const df = new Map();
  for (const doc of docs) {
    for (const w of new Set(doc)) df.set(w, (df.get(w) || 0) + 1);
  }
  const scores = new Map();
  for (const doc of docs) {
    const tf = termFrequency(doc);
    for (const [w, c] of tf) {
      const idf = Math.log(1 + n / (1 + (df.get(w) || 0)));
      scores.set(w, (scores.get(w) || 0) + c * idf);
    }
  }
  return scores;
}

// RAKE-style keyword extraction: candidate phrases are runs of content words
// separated by stopwords or punctuation. Score = sum of word degrees / frequency.
export function extractKeywords(text, limit = 24) {
  const sentences = splitSentences(text);
  const phrases = [];
  for (const s of sentences) {
    const words = tokenize(s);
    let run = [];
    const flush = () => {
      if (run.length) phrases.push(run.slice());
      run = [];
    };
    for (const w of words) {
      if (STOPWORDS.has(w) || w.length <= 2) flush();
      else run.push(w);
    }
    flush();
  }
  const freq = new Map();
  const degree = new Map();
  for (const p of phrases) {
    const uniq = new Set(p);
    for (const w of p) freq.set(w, (freq.get(w) || 0) + 1);
    for (const w of uniq) degree.set(w, (degree.get(w) || 0) + (p.length - 1));
  }
  const wordScore = new Map();
  for (const [w, f] of freq) {
    wordScore.set(w, (degree.get(w) + f) / f);
  }
  const phraseScore = new Map();
  const phraseFreq = new Map();
  for (const p of phrases) {
    const key = p.join(" ");
    if (p.length > 3) continue;
    phraseFreq.set(key, (phraseFreq.get(key) || 0) + 1);
    const score = p.reduce((acc, w) => acc + (wordScore.get(w) || 0), 0);
    phraseScore.set(key, Math.max(phraseScore.get(key) || 0, score));
  }
  // Blend in phrase frequency so central repeated terms are not buried
  // under one-off three-word phrases.
  for (const [key, score] of phraseScore) {
    phraseScore.set(key, score * (1 + Math.log(phraseFreq.get(key) || 1)));
  }
  const ranked = [...phraseScore.entries()]
    .sort((a, b) => b[1] - a[1])
    .slice(0, limit)
    .map(([phrase, score]) => ({ phrase, score: Number(score.toFixed(2)) }));

  // Make sure the strongest single terms (by TF-IDF) are represented too,
  // since downstream card generation needs one-word answers.
  const tfidf = tfidfScores(sentences);
  const topSingles = [...tfidf.entries()]
    .sort((a, b) => b[1] - a[1])
    .slice(0, Math.ceil(limit / 2))
    .map(([w]) => w)
    .filter((w) => !ranked.some((r) => r.phrase === w));
  for (const w of topSingles) {
    ranked.push({ phrase: w, score: Number((tfidf.get(w) || 0).toFixed(2)) });
  }
  return ranked.slice(0, limit + Math.ceil(limit / 2));
}

// Rank sentences by the sum of their TF-IDF word scores, normalised by length.
export function rankSentences(text) {
  const sentences = splitSentences(text);
  const scores = tfidfScores(sentences);
  return sentences
    .map((sentence, index) => {
      const words = contentWords(sentence);
      const raw = words.reduce((acc, w) => acc + (scores.get(w) || 0), 0);
      const score = words.length ? raw / Math.sqrt(words.length) : 0;
      return { sentence, index, score: Number(score.toFixed(3)) };
    })
    .sort((a, b) => b.score - a.score);
}

// Extractive summary: top ranked sentences restored to reading order.
export function summarize(text, maxSentences = 5) {
  const ranked = rankSentences(text);
  return ranked
    .slice(0, maxSentences)
    .sort((a, b) => a.index - b.index)
    .map((r) => r.sentence);
}

// Detect "term is definition" style sentences.
const DEFINITION_PATTERNS = [
  /^(.{3,60}?)\s+(?:is|are)\s+(?:a|an|the)?\s*(.{10,})$/i,
  /^(.{3,60}?)\s+refers to\s+(.{10,})$/i,
  /^(.{3,60}?)\s+means\s+(.{10,})$/i,
  /^(.{3,60}?)\s+is defined as\s+(.{10,})$/i,
  /^(.{3,60}?)\s+is known as\s+(.{10,})$/i,
];

export function findDefinitions(text) {
  const out = [];
  for (const s of splitSentences(text)) {
    const clean = s.replace(/[.!?]+$/, "").trim();
    for (const pat of DEFINITION_PATTERNS) {
      const m = clean.match(pat);
      if (m) {
        const term = m[1].trim().replace(/^(the|a|an)\s+/i, "");
        const def = m[2].trim();
        if (term.split(" ").length <= 6 && def.length >= 10) {
          out.push({ term, definition: def, source: s });
        }
        break;
      }
    }
  }
  return out;
}
