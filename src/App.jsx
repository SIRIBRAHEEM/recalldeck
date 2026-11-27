import { useEffect, useMemo, useState } from "react";
import { generateDeck, generateQuiz, textStats } from "./lib/quizgen.js";
import { summarize } from "./lib/nlp.js";
import {
  newCardState,
  reviewCard,
  isDue,
  trainRecallModel,
  predictRecall,
  featuresFor,
  forgettingCurve,
  GRADES,
} from "./lib/srs.js";
import { loadStore, saveStore, clearStore } from "./lib/store.js";
import { SAMPLE_NOTES, SAMPLE_TITLE } from "./lib/sample.js";

const VIEWS = ["create", "deck", "study", "quiz", "insights"];

function fmtDue(ts) {
  const d = new Date(ts);
  const now = Date.now();
  if (ts <= now) return "due now";
  const mins = Math.round((ts - now) / 60000);
  if (mins < 60) return `in ${mins} min`;
  const hrs = Math.round(mins / 60);
  if (hrs < 24) return `in ${hrs} h`;
  return d.toLocaleDateString(undefined, { month: "short", day: "numeric" });
}

function CurveChart({ state }) {
  const points = forgettingCurve(state || { intervalDays: 1, easeFactor: 2.5 }, 30);
  const w = 520;
  const h = 160;
  const path = points
    .map((p, i) => `${i === 0 ? "M" : "L"}${(p.day / 30) * w},${h - p.retention * (h - 12) - 4}`)
    .join(" ");
  return (
    <svg viewBox={`0 0 ${w} ${h}`} className="w-full">
      <line x1="0" y1={h - 4} x2={w} y2={h - 4} stroke="#1B1726" strokeOpacity="0.15" />
      <path d={path} fill="none" stroke="#6C4CF1" strokeWidth="3" strokeLinecap="round" />
      <text x="4" y="14" fontSize="11" fill="#1B1726" opacity="0.6">100% recall</text>
      <text x={w - 70} y={h - 10} fontSize="11" fill="#1B1726" opacity="0.6">30 days</text>
    </svg>
  );
}

export default function App() {
  const [store, setStore] = useState(loadStore);
  const [view, setView] = useState("create");
  const [title, setTitle] = useState("");
  const [notes, setNotes] = useState("");
  const [activeDeckId, setActiveDeckId] = useState(null);
  const [studyIdx, setStudyIdx] = useState(0);
  const [flipped, setFlipped] = useState(false);
  const [quiz, setQuiz] = useState(null);
  const [quizIdx, setQuizIdx] = useState(0);
  const [quizPicked, setQuizPicked] = useState(null);
  const [quizScore, setQuizScore] = useState(0);
  const [notice, setNotice] = useState("");

  useEffect(() => saveStore(store), [store]);

  const activeDeck = store.decks.find((d) => d.id === activeDeckId) || store.decks[0] || null;

  const model = useMemo(() => {
    const samples = store.reviews.map((r) => ({ x: r.features, y: r.recalled ? 1 : 0 }));
    return trainRecallModel(samples);
  }, [store.reviews]);

  const dueCards = useMemo(() => {
    if (!activeDeck) return [];
    return activeDeck.cards.filter((c) => isDue(c.state));
  }, [activeDeck]);

  const stats = useMemo(() => (notes.trim() ? textStats(notes) : null), [notes]);

  function createDeck() {
    const text = notes.trim();
    if (text.length < 200) {
      setNotice("Paste a bit more text first. RecallDeck needs at least a few paragraphs to find key ideas.");
      return;
    }
    const cards = generateDeck(text, { maxCards: 30 }).map((c) => ({
      ...c,
      state: newCardState(),
    }));
    if (!cards.length) {
      setNotice("No study cards could be built from that text. Try notes with clear definitions and key terms.");
      return;
    }
    const deck = {
      id: `deck-${Date.now().toString(36)}`,
      title: title.trim() || "Untitled deck",
      createdAt: Date.now(),
      sourceText: text,
      summary: summarize(text, 4),
      cards,
    };
    setStore((s) => ({ ...s, decks: [deck, ...s.decks] }));
    setActiveDeckId(deck.id);
    setNotice(`Deck ready: ${cards.length} cards built from your notes.`);
    setView("deck");
  }

  function gradeCard(grade) {
    const card = dueCards[studyIdx];
    if (!card || !activeDeck) return;
    const features = featuresFor(card.state);
    const nextState = reviewCard(card.state, grade);
    setStore((s) => ({
      reviews: [...s.reviews, { cardId: card.id, grade, recalled: grade >= 3, features, at: Date.now() }],
      decks: s.decks.map((d) =>
        d.id !== activeDeck.id
          ? d
          : { ...d, cards: d.cards.map((c) => (c.id === card.id ? { ...c, state: nextState } : c)) }
      ),
    }));
    setFlipped(false);
    setStudyIdx((i) => i + 1);
  }

  function startQuiz() {
    if (!activeDeck) return;
    const questions = generateQuiz(activeDeck.sourceText, { count: 8, seed: Date.now() % 100000 });
    setQuiz(questions);
    setQuizIdx(0);
    setQuizPicked(null);
    setQuizScore(0);
    setView("quiz");
  }

  function pickOption(i) {
    if (quizPicked !== null || !quiz) return;
    setQuizPicked(i);
    if (i === quiz[quizIdx].answerIndex) setQuizScore((s) => s + 1);
  }

  function nextQuestion() {
    setQuizPicked(null);
    setQuizIdx((i) => i + 1);
  }

  const studyCard = dueCards[studyIdx] || null;
  const recallPct = studyCard ? Math.round(predictRecall(model.weights, studyCard.state) * 100) : null;

  const navBtn = (v, label) => (
    <button
      key={v}
      onClick={() => setView(v)}
      className={`rounded-full px-4 py-2 text-sm font-semibold transition ${
        view === v ? "bg-ink text-paper" : "bg-white text-ink/70 hover:bg-violet-soft"
      }`}
    >
      {label}
    </button>
  );

  return (
    <div className="min-h-screen">
      <header className="border-b border-ink/10 bg-paper/90 backdrop-blur sticky top-0 z-10">
        <div className="mx-auto flex max-w-6xl flex-wrap items-center gap-3 px-4 py-3">
          <div className="flex items-center gap-2">
            <span className="flex h-9 w-9 items-center justify-center rounded-xl bg-violet font-display text-lg font-bold text-white">
              R
            </span>
            <span className="font-display text-xl font-bold tracking-tight">RecallDeck</span>
          </div>
          <nav className="ml-auto flex flex-wrap gap-2">
            {navBtn("create", "New deck")}
            {navBtn("deck", "My deck")}
            {navBtn("study", `Study${dueCards.length ? ` (${dueCards.length})` : ""}`)}
            {navBtn("quiz", "Quiz")}
            {navBtn("insights", "Insights")}
          </nav>
        </div>
      </header>

      <main className="dotgrid mx-auto max-w-6xl px-4 py-8">
        {notice && (
          <div className="rise mb-5 rounded-2xl bg-amber-soft px-4 py-3 text-sm font-medium text-ink shadow-card">
            {notice}
            <button className="ml-3 text-ink/50" onClick={() => setNotice("")}>Dismiss</button>
          </div>
        )}

        {view === "create" && (
          <section className="rise grid gap-6 lg:grid-cols-[1.5fr_1fr]">
            <div className="rounded-3xl bg-white p-6 shadow-card">
              <h1 className="font-display text-3xl font-bold leading-tight">
                Paste your notes. <span className="text-violet">Get a study deck.</span>
              </h1>
              <p className="mt-2 text-ink/70">
                RecallDeck reads your lecture notes, finds the key terms and definitions, and builds
                flashcards, a quiz, and a review schedule that adapts to how well you remember each card.
                Everything runs on this device. No account, no uploads.
              </p>
              <label className="mt-5 block text-sm font-semibold">Deck title</label>
              <input
                value={title}
                onChange={(e) => setTitle(e.target.value)}
                placeholder="e.g. Biology, chapter 4"
                className="mt-1 w-full rounded-xl border border-ink/15 bg-paper px-3 py-2 outline-none focus:border-violet"
              />
              <label className="mt-4 block text-sm font-semibold">Your notes</label>
              <textarea
                value={notes}
                onChange={(e) => setNotes(e.target.value)}
                rows={12}
                placeholder="Paste lecture notes, a textbook section, or revision material here..."
                className="mt-1 w-full rounded-xl border border-ink/15 bg-paper px-3 py-2 outline-none focus:border-violet"
              />
              <div className="mt-4 flex flex-wrap gap-3">
                <button
                  onClick={createDeck}
                  className="rounded-full bg-violet px-6 py-3 font-display font-bold text-white shadow-lift transition hover:bg-violet-deep"
                >
                  Build my deck
                </button>
                <button
                  onClick={() => {
                    setNotes(SAMPLE_NOTES);
                    setTitle(SAMPLE_TITLE);
                  }}
                  className="rounded-full bg-white px-6 py-3 font-semibold text-ink ring-1 ring-ink/15 transition hover:bg-violet-soft"
                >
                  Try sample notes
                </button>
              </div>
            </div>

            <div className="space-y-4">
              <div className="rounded-3xl bg-ink p-6 text-paper shadow-card">
                <h2 className="font-display text-lg font-bold">How the brain of the app works</h2>
                <ol className="mt-3 space-y-3 text-sm text-paper/80">
                  <li><span className="font-mono text-amber">01</span> TF-IDF and keyword ranking find the ideas that matter most in your text.</li>
                  <li><span className="font-mono text-amber">02</span> Definition patterns and cloze deletion turn those ideas into cards and quiz questions.</li>
                  <li><span className="font-mono text-amber">03</span> The SM-2 schedule spaces reviews out as your memory strengthens.</li>
                  <li><span className="font-mono text-amber">04</span> A small model trained on your own answers predicts what you are about to forget.</li>
                </ol>
              </div>
              {stats && (
                <div className="rounded-3xl bg-white p-6 shadow-card">
                  <h2 className="font-display text-lg font-bold">Text snapshot</h2>
                  <p className="mt-2 text-sm text-ink/70">
                    {stats.sentences} sentences, {stats.words} key words, {stats.uniqueWords} unique terms.
                  </p>
                  <div className="mt-3 flex flex-wrap gap-2">
                    {stats.keywords.map((k) => (
                      <span key={k} className="rounded-full bg-violet-soft px-3 py-1 text-xs font-semibold text-violet-deep">
                        {k}
                      </span>
                    ))}
                  </div>
                </div>
              )}
            </div>
          </section>
        )}

        {view === "deck" && (
          <section className="rise">
            {!activeDeck ? (
              <div className="rounded-3xl bg-white p-8 text-center shadow-card">
                <p className="font-display text-xl font-bold">No deck yet</p>
                <p className="mt-2 text-ink/70">Create one from your notes and it will appear here.</p>
                <button onClick={() => setView("create")} className="mt-4 rounded-full bg-violet px-5 py-2 font-bold text-white">
                  Create a deck
                </button>
              </div>
            ) : (
              <>
                <div className="flex flex-wrap items-end justify-between gap-3">
                  <div>
                    <h2 className="font-display text-2xl font-bold">{activeDeck.title}</h2>
                    <p className="text-sm text-ink/60">
                      {activeDeck.cards.length} cards, {dueCards.length} due for review
                    </p>
                  </div>
                  <div className="flex gap-2">
                    <button onClick={() => { setStudyIdx(0); setView("study"); }} className="rounded-full bg-violet px-5 py-2 font-bold text-white">
                      Study due cards
                    </button>
                    <button onClick={startQuiz} className="rounded-full bg-amber px-5 py-2 font-bold text-ink">
                      Take a quiz
                    </button>
                  </div>
                </div>

                <div className="mt-5 rounded-3xl bg-white p-5 shadow-card">
                  <h3 className="font-display font-bold">Key points summary</h3>
                  <ul className="mt-2 list-disc space-y-1 pl-5 text-sm text-ink/80">
                    {activeDeck.summary.map((s, i) => (
                      <li key={i}>{s}</li>
                    ))}
                  </ul>
                </div>

                <div className="mt-5 grid gap-4 sm:grid-cols-2 lg:grid-cols-3">
                  {activeDeck.cards.map((c) => (
                    <article key={c.id} className="rounded-2xl bg-white p-4 shadow-card">
                      <span
                        className={`rounded-full px-2 py-0.5 text-xs font-bold ${
                          c.type === "definition" ? "bg-mint-soft text-mint" : "bg-amber-soft text-ink"
                        }`}
                      >
                        {c.type === "definition" ? "Definition" : "Fill the gap"}
                      </span>
                      <p className="mt-2 font-medium">{c.front}</p>
                      <p className="mt-1 text-sm text-ink/60">Answer: {c.back}</p>
                      <p className="mt-2 font-mono text-xs text-ink/50">
                        next review {fmtDue(c.state.dueAt)} | ease {c.state.easeFactor.toFixed(2)}
                      </p>
                    </article>
                  ))}
                </div>

                {store.decks.length > 1 && (
                  <div className="mt-6 rounded-3xl bg-white p-5 shadow-card">
                    <h3 className="font-display font-bold">Your decks</h3>
                    <div className="mt-2 flex flex-wrap gap-2">
                      {store.decks.map((d) => (
                        <button
                          key={d.id}
                          onClick={() => setActiveDeckId(d.id)}
                          className={`rounded-full px-4 py-2 text-sm font-semibold ${
                            d.id === activeDeck.id ? "bg-ink text-paper" : "bg-paper ring-1 ring-ink/15"
                          }`}
                        >
                          {d.title} ({d.cards.length})
                        </button>
                      ))}
                    </div>
                  </div>
                )}
              </>
            )}
          </section>
        )}

        {view === "study" && (
          <section className="rise mx-auto max-w-2xl">
            {!activeDeck || dueCards.length === 0 ? (
              <div className="rounded-3xl bg-white p-8 text-center shadow-card">
                <p className="font-display text-xl font-bold">Nothing due right now</p>
                <p className="mt-2 text-ink/70">
                  {activeDeck
                    ? "Every card in this deck is scheduled for later. Take a quiz to keep sharp, or add new notes."
                    : "Create a deck first, then come back to study."}
                </p>
                {activeDeck && (
                  <button onClick={startQuiz} className="mt-4 rounded-full bg-amber px-5 py-2 font-bold text-ink">
                    Take a quiz instead
                  </button>
                )}
              </div>
            ) : studyCard ? (
              <>
                <p className="text-center text-sm font-semibold text-ink/60">
                  Card {studyIdx + 1} of {dueCards.length}
                  {recallPct !== null && <> | predicted recall <span className="text-violet">{recallPct}%</span></>}
                </p>
                <div className="card-flip mt-4 cursor-pointer" onClick={() => setFlipped((f) => !f)}>
                  <div className={`card-inner relative h-72 ${flipped ? "flipped" : ""}`}>
                    <div className="card-face absolute inset-0 flex flex-col items-center justify-center rounded-3xl bg-white p-8 text-center shadow-lift">
                      <span className="rounded-full bg-violet-soft px-3 py-1 text-xs font-bold text-violet-deep">
                        {studyCard.type === "definition" ? "Definition" : "Fill the gap"}
                      </span>
                      <p className="mt-4 font-display text-xl font-semibold leading-relaxed">{studyCard.front}</p>
                      <p className="mt-4 text-sm text-ink/50">Tap the card to reveal the answer</p>
                    </div>
                    <div className="card-face card-back absolute inset-0 flex flex-col items-center justify-center rounded-3xl bg-ink p-8 text-center text-paper shadow-lift">
                      <p className="font-mono text-xs uppercase tracking-widest text-amber">Answer</p>
                      <p className="mt-3 font-display text-2xl font-bold">{studyCard.back}</p>
                      <p className="mt-4 max-w-md text-sm text-paper/70">{studyCard.source}</p>
                    </div>
                  </div>
                </div>
                {flipped && (
                  <div className="mt-5 grid grid-cols-4 gap-2">
                    <button onClick={() => gradeCard(GRADES.AGAIN)} className="rounded-2xl bg-rose px-2 py-3 font-bold text-white">Again</button>
                    <button onClick={() => gradeCard(GRADES.HARD)} className="rounded-2xl bg-amber px-2 py-3 font-bold text-ink">Hard</button>
                    <button onClick={() => gradeCard(GRADES.GOOD)} className="rounded-2xl bg-mint px-2 py-3 font-bold text-white">Good</button>
                    <button onClick={() => gradeCard(GRADES.EASY)} className="rounded-2xl bg-violet px-2 py-3 font-bold text-white">Easy</button>
                  </div>
                )}
              </>
            ) : (
              <div className="rounded-3xl bg-white p-8 text-center shadow-card">
                <p className="font-display text-xl font-bold">Session complete</p>
                <p className="mt-2 text-ink/70">Nice work. Your schedule has been updated for every card you graded.</p>
                <button onClick={() => { setStudyIdx(0); setView("insights"); }} className="mt-4 rounded-full bg-violet px-5 py-2 font-bold text-white">
                  See your insights
                </button>
              </div>
            )}
          </section>
        )}

        {view === "quiz" && (
          <section className="rise mx-auto max-w-2xl">
            {!quiz ? (
              <div className="rounded-3xl bg-white p-8 text-center shadow-card">
                <p className="font-display text-xl font-bold">Ready for a quiz?</p>
                <p className="mt-2 text-ink/70">Questions are generated from your deck notes, with plausible wrong answers drawn from the same topic.</p>
                <button onClick={startQuiz} disabled={!activeDeck} className="mt-4 rounded-full bg-amber px-5 py-2 font-bold text-ink disabled:opacity-40">
                  {activeDeck ? "Start quiz" : "Create a deck first"}
                </button>
              </div>
            ) : quizIdx >= quiz.length ? (
              <div className="rounded-3xl bg-white p-8 text-center shadow-card">
                <p className="font-display text-3xl font-bold">
                  {quizScore} / {quiz.length}
                </p>
                <p className="mt-2 text-ink/70">
                  {quizScore === quiz.length
                    ? "Perfect score. This material is sticking."
                    : quizScore >= quiz.length / 2
                      ? "Solid. A quick study session will close the gaps."
                      : "Tough round. Study the due cards and try again."}
                </p>
                <div className="mt-4 flex justify-center gap-2">
                  <button onClick={startQuiz} className="rounded-full bg-amber px-5 py-2 font-bold text-ink">New quiz</button>
                  <button onClick={() => setView("study")} className="rounded-full bg-violet px-5 py-2 font-bold text-white">Study cards</button>
                </div>
              </div>
            ) : (
              <div className="rounded-3xl bg-white p-6 shadow-card">
                <p className="text-sm font-semibold text-ink/60">Question {quizIdx + 1} of {quiz.length}</p>
                <p className="mt-3 font-display text-lg font-semibold leading-relaxed">{quiz[quizIdx].prompt}</p>
                <div className="mt-4 space-y-2">
                  {quiz[quizIdx].options.map((opt, i) => {
                    const isAnswer = i === quiz[quizIdx].answerIndex;
                    const picked = quizPicked === i;
                    let cls = "bg-paper ring-1 ring-ink/15 hover:bg-violet-soft";
                    if (quizPicked !== null && isAnswer) cls = "bg-mint-soft ring-2 ring-mint";
                    else if (picked && !isAnswer) cls = "bg-rose-soft ring-2 ring-rose";
                    return (
                      <button key={i} onClick={() => pickOption(i)} className={`w-full rounded-2xl px-4 py-3 text-left font-medium transition ${cls}`}>
                        <span className="mr-2 font-mono text-sm text-ink/50">{String.fromCharCode(65 + i)}</span>
                        {opt}
                      </button>
                    );
                  })}
                </div>
                {quizPicked !== null && (
                  <>
                    <p className="mt-3 text-sm text-ink/70">From your notes: {quiz[quizIdx].source}</p>
                    <button onClick={nextQuestion} className="mt-3 rounded-full bg-ink px-5 py-2 font-bold text-paper">
                      {quizIdx + 1 === quiz.length ? "See result" : "Next question"}
                    </button>
                  </>
                )}
              </div>
            )}
          </section>
        )}

        {view === "insights" && (
          <section className="rise grid gap-5 lg:grid-cols-2">
            <div className="rounded-3xl bg-white p-6 shadow-card">
              <h2 className="font-display text-lg font-bold">Your memory model</h2>
              <p className="mt-2 text-sm text-ink/70">
                A logistic regression model trains in your browser on every grade you give. It learns how
                time since review, repetitions, ease and past lapses affect whether you remember a card.
              </p>
              <div className="mt-4 grid grid-cols-3 gap-3 text-center">
                <div className="rounded-2xl bg-paper p-3">
                  <p className="font-display text-2xl font-bold">{store.reviews.length}</p>
                  <p className="text-xs text-ink/60">reviews logged</p>
                </div>
                <div className="rounded-2xl bg-paper p-3">
                  <p className="font-display text-2xl font-bold">
                    {model.accuracy !== null ? `${Math.round(model.accuracy * 100)}%` : "-"}
                  </p>
                  <p className="text-xs text-ink/60">model accuracy</p>
                </div>
                <div className="rounded-2xl bg-paper p-3">
                  <p className="font-display text-2xl font-bold">{dueCards.length}</p>
                  <p className="text-xs text-ink/60">cards due now</p>
                </div>
              </div>
              {store.reviews.length < 5 && (
                <p className="mt-3 text-sm text-ink/60">
                  Grade a few cards in Study and the model will start learning your personal forgetting pattern.
                </p>
              )}
            </div>

            <div className="rounded-3xl bg-white p-6 shadow-card">
              <h2 className="font-display text-lg font-bold">Forgetting curve</h2>
              <p className="mt-2 text-sm text-ink/70">
                How retention on a typical card fades over 30 days without review. Spaced reviews flatten this curve.
              </p>
              <div className="mt-3">
                <CurveChart state={activeDeck?.cards[0]?.state} />
              </div>
            </div>

            <div className="rounded-3xl bg-white p-6 shadow-card lg:col-span-2">
              <h2 className="font-display text-lg font-bold">Cards at risk of being forgotten</h2>
              {!activeDeck ? (
                <p className="mt-2 text-sm text-ink/70">Create a deck to see per-card recall predictions.</p>
              ) : (
                <div className="mt-3 space-y-2">
                  {activeDeck.cards
                    .map((c) => ({ c, p: predictRecall(model.weights, c.state) }))
                    .sort((a, b) => a.p - b.p)
                    .slice(0, 6)
                    .map(({ c, p }) => (
                      <div key={c.id} className="flex items-center gap-3 rounded-2xl bg-paper px-4 py-3">
                        <div className="h-2 flex-1 overflow-hidden rounded-full bg-ink/10">
                          <div
                            className={`h-full rounded-full ${p < 0.5 ? "bg-rose" : p < 0.75 ? "bg-amber" : "bg-mint"}`}
                            style={{ width: `${Math.round(p * 100)}%` }}
                          />
                        </div>
                        <span className="w-12 text-right font-mono text-sm">{Math.round(p * 100)}%</span>
                        <span className="flex-1 truncate text-sm">{c.front}</span>
                      </div>
                    ))}
                </div>
              )}
              <button
                onClick={() => {
                  clearStore();
                  setStore({ decks: [], reviews: [] });
                  setActiveDeckId(null);
                  setView("create");
                }}
                className="mt-5 rounded-full bg-rose-soft px-4 py-2 text-sm font-semibold text-rose"
              >
                Clear all my data
              </button>
            </div>
          </section>
        )}

        <footer className="mt-12 border-t border-ink/10 pt-5 text-center text-sm text-ink/50">
          RecallDeck runs fully in your browser. Your notes never leave this device.
        </footer>
      </main>
    </div>
  );
}
