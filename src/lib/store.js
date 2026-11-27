// Local persistence for decks, card states and review history.

const KEY = "recalldeck:v1";

export function loadStore() {
  try {
    const raw = localStorage.getItem(KEY);
    if (!raw) return { decks: [], reviews: [] };
    const parsed = JSON.parse(raw);
    return {
      decks: Array.isArray(parsed.decks) ? parsed.decks : [],
      reviews: Array.isArray(parsed.reviews) ? parsed.reviews : [],
    };
  } catch {
    return { decks: [], reviews: [] };
  }
}

export function saveStore(store) {
  try {
    localStorage.setItem(KEY, JSON.stringify(store));
  } catch {
    // storage full or unavailable; the app keeps working in memory
  }
}

export function clearStore() {
  try {
    localStorage.removeItem(KEY);
  } catch {
    // ignore
  }
}
