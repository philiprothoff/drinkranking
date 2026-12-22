import assert from "node:assert/strict";
import {
  STORAGE_KEY,
  addDrink,
  buildShareSummary,
  computeResults,
  createInitialState,
  deleteDrink,
  formatScoreSv,
  loadState,
  resetAll,
  resetVotes,
  saveState,
  submitBallot,
  updateDrink
} from "./core.js";

function createMockStorage() {
  const map = new Map();
  return {
    getItem(k) { return map.has(k) ? map.get(k) : null; },
    setItem(k, v) { map.set(k, String(v)); },
    removeItem(k) { map.delete(k); }
  };
}

// 1. Add, edit, persist drinks
let state = createInitialState();
state = addDrink(state, { name: "Tequila Sunrise", note: "Apelsin & grenadin", emoji: "🍹" });
state = addDrink(state, { name: "Gin & Tonic", note: "Med lime", emoji: "🍸" });
state = addDrink(state, { name: "Whiskey Sour", note: "Bourbon & citron", emoji: "🥃" });
assert.equal(state.drinks.length, 3);

const [d1, d2, d3] = state.drinks;
state = updateDrink(state, d2.id, { name: "GT Deluxe", note: "Gurka & svartpeppar", emoji: "🍸" });
assert.equal(state.drinks[1].name, "GT Deluxe");

// 2. Submit ballots including "Inte smakat" (skip) and favorites
// Ballot 1: d1=8, d2=8 (fav), d3=skip
state = submitBallot(state, {
  ratings: { [d1.id]: 8, [d2.id]: 8, [d3.id]: "skip" },
  favoriteId: d2.id
});

// Ballot 2: d1=8, d2=8 (fav), d3=6
state = submitBallot(state, {
  ratings: { [d1.id]: 8, [d2.id]: 8, [d3.id]: 6 },
  favoriteId: d2.id
});

// Ballot 3: d1=8 (fav), d2=null (untouched), d3=10
state = submitBallot(state, {
  ratings: { [d1.id]: 8, [d3.id]: 10 },
  favoriteId: d1.id
});

// Add a 4th drink MID-EVENING without losing earlier votes!
state = addDrink(state, { name: "Espresso Martini", note: "Sen överraskning", emoji: "☕" });
const d4 = state.drinks[3];
assert.equal(state.ballots.length, 3);

// Ballot 4 rates the new drink d4=9, skips d1, rates d2=8, d3=8
state = submitBallot(state, {
  ratings: { [d1.id]: "skip", [d2.id]: 8, [d3.id]: 8, [d4.id]: 9 },
  favoriteId: d4.id
});

// Verify results & tie-breaking:
// d4: avg 9.0 (1 rating, 1 fav) -> Rank 1
// d2: avg 8.0 (3 ratings: 8,8,8, 2 favs) -> Rank 2 (beats d1 & d3 on favorites!)
// d1: avg 8.0 (3 ratings: 8,8,8, 1 fav) -> Rank 3 (beats d3 on favorites!)
// d3: avg 8.0 (3 ratings: 6,10,8, 0 favs) -> Rank 4
const res = computeResults(state);
assert.equal(res.totalBallots, 4);
assert.equal(res.ranked.length, 4);
assert.equal(res.ranked[0].drink.id, d4.id);
assert.equal(res.ranked[0].average, 9);
assert.equal(res.ranked[1].drink.id, d2.id);
assert.equal(res.ranked[1].favoriteCount, 2);
assert.equal(res.ranked[2].drink.id, d1.id);
assert.equal(res.ranked[2].favoriteCount, 1);
assert.equal(res.ranked[3].drink.id, d3.id);
assert.equal(res.ranked[3].min, 6);
assert.equal(res.ranked[3].max, 10);
assert.equal(res.topFavorite.count, 2);
assert.equal(res.topFavorite.drinks[0].id, d2.id);

// 3. Reject empty ballot (all skipped)
assert.throws(() => {
  submitBallot(state, { ratings: { [d1.id]: "skip" }, favoriteId: null });
}, /Betygsätt minst en drink/);

// 4. LocalStorage save/load & anonymous ballot structure (no timestamps/names/ids on ballots)
const storage = createMockStorage();
saveState(storage, state);
const rawSaved = JSON.parse(storage.getItem(STORAGE_KEY));
for (const ballot of rawSaved.ballots) {
  assert.deepEqual(Object.keys(ballot).sort(), ["favoriteId", "ratings"]);
}
const reloaded = loadState(storage);
assert.equal(reloaded.drinks.length, 4);
assert.equal(reloaded.ballots.length, 4);

// 5. Swedish formatting & share summary
assert.equal(formatScoreSv(8.4), "8,4");
const summary = buildShareSummary(reloaded);
assert.ok(summary.includes("🥇 ☕ Espresso Martini — 9,0/10"));
assert.match(summary, /Flest favoritröster: 🍸 GT Deluxe/);

// 6. Delete drink cleans ratings without breaking other ballots
const afterDelete = deleteDrink(reloaded, d4.id);
assert.equal(afterDelete.drinks.length, 3);
assert.equal(afterDelete.ballots.length, 4); // Ballot 4 still rated d2 & d3

// 7. Reset votes keeps drinks; reset all clears everything
const votesCleared = resetVotes(afterDelete);
assert.equal(votesCleared.drinks.length, 3);
assert.equal(votesCleared.ballots.length, 0);

const allCleared = resetAll();
assert.equal(allCleared.drinks.length, 0);
assert.equal(allCleared.ballots.length, 0);

console.log("ALL TESTS PASSED (" + res.ranked.length + " ranked drinks, " + res.totalBallots + " anonymous ballots verified)");

// 8. Tie-breaker 2: equal avg & equal favorites -> higher rating count wins
let tState = createInitialState();
tState = addDrink(tState, { name: "Drink A", emoji: "🍸" });
tState = addDrink(tState, { name: "Drink B", emoji: "🍹" });
const [da, db] = tState.drinks;
tState = submitBallot(tState, { ratings: { [da.id]: 8, [db.id]: 8 }, favoriteId: null });
tState = submitBallot(tState, { ratings: { [da.id]: "skip", [db.id]: 8 }, favoriteId: null });
const tRes = computeResults(tState);
assert.equal(tRes.ranked[0].drink.id, db.id, "Higher vote count should win tie");
assert.equal(tRes.ranked[0].count, 2);
assert.equal(tRes.ranked[1].drink.id, da.id);
assert.equal(tRes.ranked[1].count, 1);
console.log("TIE-BREAKER 2 PASSED");
