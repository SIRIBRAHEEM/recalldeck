// Spaced repetition scheduling (SM-2 algorithm, as used by Anki-style tools)
// plus a small logistic regression model, trained in the browser on the
// learner's own review history, that predicts recall probability.

export const GRADES = { AGAIN: 0, HARD: 3, GOOD: 4, EASY: 5 };

export function newCardState(now = Date.now()) {
  return {
    repetitions: 0,
    easeFactor: 2.5,
    intervalDays: 0,
    dueAt: now,
    lastReviewedAt: null,
    lapses: 0,
  };
}

// Apply one review grade (0 to 5) and return the next schedule state.
export function reviewCard(state, grade, now = Date.now()) {
  const next = { ...state };
  if (grade < 3) {
    next.repetitions = 0;
    next.intervalDays = 0;
    next.lapses += 1;
    next.dueAt = now + 10 * 60 * 1000; // relearn in 10 minutes
  } else {
    if (next.repetitions === 0) next.intervalDays = 1;
    else if (next.repetitions === 1) next.intervalDays = 6;
    else next.intervalDays = Math.round(next.intervalDays * next.easeFactor);
    next.repetitions += 1;
    next.dueAt = now + next.intervalDays * 24 * 60 * 60 * 1000;
  }
  next.easeFactor = Math.max(
    1.3,
    next.easeFactor + (0.1 - (5 - grade) * (0.08 + (5 - grade) * 0.02))
  );
  next.lastReviewedAt = now;
  return next;
}

export function isDue(state, now = Date.now()) {
  return state.dueAt <= now;
}

// --- Logistic regression recall model -------------------------------------

function sigmoid(z) {
  return 1 / (1 + Math.exp(-z));
}

// Feature vector for one review event.
export function featuresFor(state, now = Date.now()) {
  const daysSince = state.lastReviewedAt
    ? Math.max(0, (now - state.lastReviewedAt) / 86400000)
    : 0;
  return [
    1, // bias
    Math.min(daysSince, 60) / 10,
    Math.min(state.repetitions, 10) / 5,
    (state.easeFactor - 1.3) / 1.7,
    Math.min(state.lapses, 5) / 5,
  ];
}

// Train logistic regression with gradient descent. Samples: {x, y} where
// y is 1 when the learner recalled the card (grade >= 3).
export function trainRecallModel(samples, { epochs = 300, lr = 0.3 } = {}) {
  if (!samples.length) return { weights: [0.5, -0.4, 0.3, 0.2, -0.3], trained: 0, accuracy: null };
  const dim = samples[0].x.length;
  let w = new Array(dim).fill(0);
  for (let epoch = 0; epoch < epochs; epoch++) {
    const grad = new Array(dim).fill(0);
    for (const s of samples) {
      const z = s.x.reduce((acc, xi, i) => acc + xi * w[i], 0);
      const p = sigmoid(z);
      const err = p - s.y;
      for (let i = 0; i < dim; i++) grad[i] += err * s.x[i];
    }
    for (let i = 0; i < dim; i++) w[i] -= (lr * grad[i]) / samples.length;
  }
  let correct = 0;
  for (const s of samples) {
    const z = s.x.reduce((acc, xi, i) => acc + xi * w[i], 0);
    if ((sigmoid(z) >= 0.5 ? 1 : 0) === s.y) correct += 1;
  }
  return {
    weights: w,
    trained: samples.length,
    accuracy: Number((correct / samples.length).toFixed(3)),
  };
}

export function predictRecall(weights, state, now = Date.now()) {
  const x = featuresFor(state, now);
  const z = x.reduce((acc, xi, i) => acc + xi * (weights[i] || 0), 0);
  return Number(sigmoid(z).toFixed(3));
}

// Ebbinghaus-style forgetting curve points for charting: R = exp(-t / S)
// where stability S grows with repetitions and ease.
export function forgettingCurve(state, days = 30) {
  const stability = Math.max(0.5, state.intervalDays || 1) * (state.easeFactor / 2.5);
  const points = [];
  for (let d = 0; d <= days; d++) {
    points.push({ day: d, retention: Number(Math.exp(-d / stability).toFixed(3)) });
  }
  return points;
}
