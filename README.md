# RecallDeck

Paste your lecture notes. Get flashcards, a quiz, and a review schedule that adapts to your memory. Everything runs in the browser, on your device. No account, no uploads, no API keys.

Live demo: https://siribraheem.github.io/recalldeck/

## What it does

1. **Reads your notes.** TF-IDF scoring and RAKE-style keyword extraction find the terms and ideas that matter most in the text.
2. **Builds a deck.** Definition patterns ("X is...", "X refers to...") become definition cards. The most important sentences become fill-the-gap (cloze) cards.
3. **Writes a quiz.** Multiple choice questions are generated from the same notes, with wrong answers drawn from other key terms in the topic so they stay plausible.
4. **Schedules reviews.** Cards are scheduled with the SM-2 spaced repetition algorithm. Grade each card Again, Hard, Good or Easy and the next review date adjusts.
5. **Learns your memory.** A logistic regression model trains in the browser on your own grades. It uses days since review, repetitions, ease factor and past lapses to predict the chance you still remember each card, and flags the cards most at risk of being forgotten.

## How the intelligence works

- **TF-IDF sentence ranking** picks the sentences that carry the most information for the key-points summary.
- **RAKE keyword extraction** (word degree over frequency, blended with phrase frequency) plus top TF-IDF single terms produce the keyword set.
- **Extractive summarization** returns the top ranked sentences in reading order.
- **Cloze generation** blanks a keyword inside its original sentence.
- **Distractor sampling** picks wrong options from keywords of similar length in the same document, shuffled with a seeded random generator so quizzes are reproducible.
- **SM-2 scheduling** with ease factor clamped at 1.3, lapse handling and a 10 minute relearn step.
- **Logistic regression** trained with gradient descent (300 epochs) on review history stored locally. Features are normalised before training.

## Tech stack

- React 19 + Vite
- Tailwind CSS 3
- Vitest for unit tests (16 tests covering text analysis, card and quiz generation, scheduling and the recall model)
- localStorage for persistence. No backend.

## Run it locally

```bash
npm install
npm run dev
```

Run the tests:

```bash
npm test
```

Production build:

```bash
npm run build
```

## Project layout

- `src/lib/nlp.js` - tokenizing, TF-IDF, keyword extraction, summarization, definition detection
- `src/lib/quizgen.js` - flashcard and quiz generation
- `src/lib/srs.js` - SM-2 scheduling and the logistic regression recall model
- `src/lib/store.js` - localStorage persistence
- `src/App.jsx` - the interface (create, deck, study, quiz, insights)
- `tests/core.test.js` - unit tests

## Team

Built solo by Ibrahim Yahaya (design, development, testing, documentation).

## Licence

MIT
