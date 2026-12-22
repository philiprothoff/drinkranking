export const STORAGE_KEY = "drinkranking_v1";

export const DRINK_EMOJIS = [
  "🍸", "🍹", "🥃", "🍷", "🍺", "🥂",
  "🍾", "☕", "🍋", "🍒", "🔥", "🧉",
  "🎄", "✨", "🎅", "❄️", "🎁", "⭐"
];

export const EXAMPLE_DRINKS = [
  { name: "Glögg Spritz", note: "Vit glögg, prosecco & rosmarin", emoji: "🥂" },
  { name: "Jul-Mule", note: "Mörk rom, tranbär, lime & ginger beer", emoji: "🍹" },
  { name: "Pepparkaks-Espresso Martini", note: "Vodka, kaffelikör, espresso & pepparkaka", emoji: "☕" },
  { name: "Vinter-GT", note: "Gin, tonic, klementin & rosmarin", emoji: "🍸" },
  { name: "Rom & Julmust", note: "Mörk rom, iskall julmust & lime", emoji: "🎄" },
  { name: "Varm Äppelmust & Rom", note: "Varm äppelmust, kanelstång & mörk rom", emoji: "🔥" }
];

export function createInitialState() {
  return {
    version: 1,
    drinks: [],
    ballots: []
  };
}

export function generateId() {
  if (typeof crypto !== "undefined" && typeof crypto.randomUUID === "function") {
    return crypto.randomUUID();
  }
  return "d_" + Date.now().toString(36) + "_" + Math.random().toString(36).slice(2, 9);
}

/**
 * Fisher-Yates shuffle returning a new array so ballot order never reveals who voted when.
 */
export function shuffleArray(items, rng = Math.random) {
  const copy = items.slice();
  for (let i = copy.length - 1; i > 0; i--) {
    const j = Math.floor(rng() * (i + 1));
    const tmp = copy[i];
    copy[i] = copy[j];
    copy[j] = tmp;
  }
  return copy;
}

export function sanitizeState(raw) {
  if (!raw || typeof raw !== "object") return createInitialState();
  const drinks = Array.isArray(raw.drinks)
    ? raw.drinks
        .filter((d) => d && typeof d.id === "string" && typeof d.name === "string" && d.name.trim().length > 0)
        .map((d) => ({
          id: d.id,
          name: d.name.trim(),
          note: typeof d.note === "string" ? d.note.trim() : "",
          emoji: typeof d.emoji === "string" && d.emoji.trim() ? d.emoji.trim() : "🍸"
        }))
    : [];

  const validDrinkIds = new Set(drinks.map((d) => d.id));

  const ballots = Array.isArray(raw.ballots)
    ? raw.ballots
        .filter((b) => b && typeof b === "object" && b.ratings && typeof b.ratings === "object")
        .map((b) => {
          const cleanRatings = {};
          for (const [drinkId, score] of Object.entries(b.ratings)) {
            if (validDrinkIds.has(drinkId) && Number.isInteger(score) && score >= 1 && score <= 10) {
              cleanRatings[drinkId] = score;
            }
          }
          const favoriteId =
            typeof b.favoriteId === "string" && validDrinkIds.has(b.favoriteId) && cleanRatings[b.favoriteId] !== undefined
              ? b.favoriteId
              : null;
          return { ratings: cleanRatings, favoriteId };
        })
        .filter((b) => Object.keys(b.ratings).length > 0)
    : [];

  return { version: 1, drinks, ballots };
}

export function loadState(storage) {
  try {
    const raw = storage.getItem(STORAGE_KEY);
    if (!raw) return createInitialState();
    return sanitizeState(JSON.parse(raw));
  } catch {
    return createInitialState();
  }
}

export function saveState(storage, state, rng = Math.random) {
  const clean = sanitizeState(state);
  clean.ballots = shuffleArray(clean.ballots, rng);
  storage.setItem(STORAGE_KEY, JSON.stringify(clean));
  return clean;
}

export function addDrink(state, { name, note = "", emoji = "🍸" }) {
  const trimmedName = String(name || "").trim();
  if (!trimmedName) {
    throw new Error("Drinknamn krävs");
  }
  const drink = {
    id: generateId(),
    name: trimmedName,
    note: String(note || "").trim(),
    emoji: String(emoji || "🍸").trim() || "🍸"
  };
  return {
    ...state,
    drinks: [...state.drinks, drink]
  };
}

export function updateDrink(state, id, { name, note = "", emoji = "🍸" }) {
  const trimmedName = String(name || "").trim();
  if (!trimmedName) {
    throw new Error("Drinknamn krävs");
  }
  return {
    ...state,
    drinks: state.drinks.map((d) =>
      d.id === id
        ? {
            ...d,
            name: trimmedName,
            note: String(note || "").trim(),
            emoji: String(emoji || "🍸").trim() || "🍸"
          }
        : d
    )
  };
}

export function deleteDrink(state, id) {
  const drinks = state.drinks.filter((d) => d.id !== id);
  const ballots = state.ballots
    .map((b) => {
      const nextRatings = { ...b.ratings };
      delete nextRatings[id];
      return {
        ratings: nextRatings,
        favoriteId: b.favoriteId === id ? null : b.favoriteId
      };
    })
    .filter((b) => Object.keys(b.ratings).length > 0);

  return {
    ...state,
    drinks,
    ballots
  };
}

/**
 * Adds an anonymous ballot (only valid 1-10 ratings, skipped drinks omitted, no timestamps or IDs)
 * and shuffles the ballots array so voter order is never preserved.
 */
export function submitBallot(state, { ratings = {}, favoriteId = null }, rng = Math.random) {
  const validDrinkIds = new Set(state.drinks.map((d) => d.id));
  const cleanRatings = {};

  for (const [drinkId, value] of Object.entries(ratings)) {
    if (!validDrinkIds.has(drinkId)) continue;
    if (value === null || value === undefined || value === "skip") continue;
    const num = Number(value);
    if (Number.isInteger(num) && num >= 1 && num <= 10) {
      cleanRatings[drinkId] = num;
    }
  }

  if (Object.keys(cleanRatings).length === 0) {
    throw new Error("Betygsätt minst en drink innan du skickar.");
  }

  const cleanFavorite =
    typeof favoriteId === "string" && cleanRatings[favoriteId] !== undefined
      ? favoriteId
      : null;

  const newBallot = {
    ratings: cleanRatings,
    favoriteId: cleanFavorite
  };

  return {
    ...state,
    ballots: shuffleArray([...state.ballots, newBallot], rng)
  };
}

export function resetVotes(state) {
  return {
    ...state,
    ballots: []
  };
}

export function resetAll() {
  return createInitialState();
}

export function formatScoreSv(value) {
  return value.toFixed(1).replace(".", ",");
}

/**
 * Compute ranked results for all drinks.
 * Sort order for rated drinks:
 *   1. Higher average score
 *   2. More "Kvällens favorit" votes
 *   3. Higher number of ratings
 *   4. Swedish alphabetical name
 * Unrated drinks appear in `unrated` separately.
 */
export function computeResults(state) {
  const statsMap = new Map();
  for (const drink of state.drinks) {
    statsMap.set(drink.id, {
      drink,
      scores: [],
      favoriteCount: 0
    });
  }

  for (const ballot of state.ballots) {
    for (const [drinkId, score] of Object.entries(ballot.ratings)) {
      const entry = statsMap.get(drinkId);
      if (entry && Number.isInteger(score) && score >= 1 && score <= 10) {
        entry.scores.push(score);
      }
    }
    if (ballot.favoriteId && statsMap.has(ballot.favoriteId)) {
      statsMap.get(ballot.favoriteId).favoriteCount += 1;
    }
  }

  const rated = [];
  const unrated = [];

  for (const entry of statsMap.values()) {
    const count = entry.scores.length;
    if (count === 0) {
      unrated.push({
        drink: entry.drink,
        average: null,
        count: 0,
        min: null,
        max: null,
        favoriteCount: 0
      });
    } else {
      const sum = entry.scores.reduce((acc, s) => acc + s, 0);
      const average = sum / count;
      const min = Math.min(...entry.scores);
      const max = Math.max(...entry.scores);
      rated.push({
        drink: entry.drink,
        average,
        count,
        min,
        max,
        favoriteCount: entry.favoriteCount
      });
    }
  }

  rated.sort((a, b) => {
    const avgDiff = b.average - a.average;
    if (Math.abs(avgDiff) > 1e-9) return avgDiff;
    if (b.favoriteCount !== a.favoriteCount) return b.favoriteCount - a.favoriteCount;
    if (b.count !== a.count) return b.count - a.count;
    return a.drink.name.localeCompare(b.drink.name, "sv");
  });

  const ranked = rated.map((item, idx) => ({
    ...item,
    rank: idx + 1
  }));

  let topFavorite = null;
  const maxFav = ranked.reduce((m, item) => Math.max(m, item.favoriteCount), 0);
  if (maxFav > 0) {
    const winners = ranked.filter((item) => item.favoriteCount === maxFav);
    topFavorite = { count: maxFav, drinks: winners.map((w) => w.drink) };
  }

  return {
    totalBallots: state.ballots.length,
    ranked,
    unrated,
    podium: ranked.slice(0, 3),
    topFavorite
  };
}

export function buildShareSummary(state) {
  const { totalBallots, ranked, topFavorite } = computeResults(state);
  const medals = ["🥇", "🥈", "🥉"];
  const lines = [
    "🎄 Julens Drinkranking",
    `${totalBallots} ${totalBallots === 1 ? "anonym röst" : "anonyma röster"}`,
    ""
  ];

  if (ranked.length === 0) {
    lines.push("Inga betygsatta drinkar än.");
    return lines.join("\n");
  }

  for (const item of ranked) {
    const prefix = item.rank <= 3 ? medals[item.rank - 1] : `${item.rank}.`;
    const favPart = item.favoriteCount > 0 ? ` · ★ ${item.favoriteCount}` : "";
    lines.push(
      `${prefix} ${item.drink.emoji} ${item.drink.name} — ${formatScoreSv(item.average)}/10 (${item.count} betyg, ${item.min}–${item.max}${favPart})`
    );
  }

  if (topFavorite) {
    const names = topFavorite.drinks.map((d) => `${d.emoji} ${d.name}`).join(" & ");
    lines.push("");
    lines.push(
      `★ Flest favoritröster: ${names} (${topFavorite.count} ${topFavorite.count === 1 ? "röst" : "röster"})`
    );
  }

  return lines.join("\n");
}
