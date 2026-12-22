import {
  DRINK_EMOJIS,
  EXAMPLE_DRINKS,
  addDrink,
  buildShareSummary,
  computeResults,
  deleteDrink,
  formatScoreSv,
  loadState,
  resetAll,
  resetVotes,
  saveState,
  submitBallot,
  updateDrink
} from "./core.js";

const appEl = document.getElementById("app");
const modalRoot = document.getElementById("modal-root");
const toastRoot = document.getElementById("toast-root");

let state = loadState(window.localStorage);

const ui = {
  view: "host", // "host" | "vote" | "handoff" | "results" | "manage"
  resultsUnlocked: false,
  newDrink: { name: "", note: "", emoji: "🍸" },
  ballot: createBlankBallot(),
  modal: null,
  toastTimer: null
};

function createBlankBallot() {
  return {
    ratings: {}, // drinkId -> 1..10 | "skip"
    favoriteId: null
  };
}

function persist() {
  try {
    state = saveState(window.localStorage, state);
    return true;
  } catch {
    showToast("Kunde inte spara lokalt (kontrollera privat läge i Safari)");
    return false;
  }
}

function escapeHtml(str) {
  return String(str)
    .replace(/&/g, "&amp;")
    .replace(/</g, "&lt;")
    .replace(/>/g, "&gt;")
    .replace(/"/g, "&quot;")
    .replace(/'/g, "&#39;");
}

function showToast(message) {
  clearTimeout(ui.toastTimer);
  toastRoot.innerHTML = `<div class="toast">${escapeHtml(message)}</div>`;
  ui.toastTimer = setTimeout(() => {
    toastRoot.innerHTML = "";
  }, 2400);
}

function openModal(modalConfig) {
  ui.modal = modalConfig;
  renderModal();
}

function closeModal() {
  ui.modal = null;
  renderModal();
}

function setView(nextView) {
  if (nextView !== "results") {
    ui.resultsUnlocked = false;
  }
  ui.view = nextView;
  render();
  window.scrollTo(0, 0);
}

function startVoting() {
  if (state.drinks.length === 0) {
    showToast("Lägg till minst en drink först");
    return;
  }
  ui.resultsUnlocked = false;
  ui.ballot = createBlankBallot();
  setView("vote");
}

function voteCountLabel(count) {
  if (count === 0) return "Inga röster än";
  return count === 1 ? "1 anonym röst inlagd" : `${count} anonyma röster inlagda`;
}

async function copyText(text) {
  if (navigator.clipboard && navigator.clipboard.writeText) {
    try {
      await navigator.clipboard.writeText(text);
      return true;
    } catch {
      // Fall through to legacy textarea copy
    }
  }
  const ta = document.createElement("textarea");
  ta.value = text;
  ta.setAttribute("readonly", "");
  ta.style.position = "fixed";
  ta.style.opacity = "0";
  document.body.appendChild(ta);
  ta.select();
  ta.setSelectionRange(0, text.length);
  let ok = false;
  try {
    ok = document.execCommand("copy");
  } catch {
    ok = false;
  }
  document.body.removeChild(ta);
  return ok;
}

/* ==================== RENDERERS ==================== */

function render() {
  let content = "";
  let showNav = true;

  if (ui.view === "host") {
    content = renderHostView();
  } else if (ui.view === "vote") {
    content = renderVoteView();
    showNav = false;
  } else if (ui.view === "handoff") {
    content = renderHandoffView();
    showNav = false;
  } else if (ui.view === "results") {
    content = renderResultsView();
  } else if (ui.view === "manage") {
    content = renderManageView();
  }

  appEl.innerHTML = `
    <main class="view-main ${showNav ? "" : "no-nav"}">
      ${content}
    </main>
    ${showNav ? renderBottomNav() : ""}
  `;
  renderModal();
}

function renderBottomNav() {
  const tabs = [
    { id: "host", ico: "🎄", label: "Drinkar" },
    { id: "results", ico: "🏆", label: "Resultat" },
    { id: "manage", ico: "⚙️", label: "Kvällen" }
  ];
  return `
    <nav class="bottom-nav" aria-label="Huvudmeny">
      <div class="bottom-nav-inner">
        ${tabs
          .map(
            (t) => `
          <button type="button" class="nav-btn ${ui.view === t.id ? "active" : ""}" data-nav="${t.id}">
            <span class="nav-ico" aria-hidden="true">${t.ico}</span>
            <span>${t.label}</span>
          </button>
        `
          )
          .join("")}
      </div>
    </nav>
  `;
}

function renderHostView() {
  const count = state.ballots.length;
  const hasDrinks = state.drinks.length > 0;
  const ctaLabel = count === 0 ? "Starta anonym röstning" : "Lägg ny anonym röst";

  const drinksHtml = hasDrinks
    ? `
      <div class="section-label">
        <span>✨ Drinklista (${state.drinks.length})</span>
        <span>Lägg till fler när som helst</span>
      </div>
      <div class="drink-list">
        ${state.drinks
          .map(
            (d) => `
          <div class="drink-item">
            <div class="drink-emoji" aria-hidden="true">${escapeHtml(d.emoji)}</div>
            <div class="drink-info">
              <div class="drink-name">${escapeHtml(d.name)}</div>
              ${d.note ? `<div class="drink-note">${escapeHtml(d.note)}</div>` : ""}
            </div>
            <div class="drink-actions">
              <button type="button" class="icon-btn" data-edit-drink="${escapeHtml(d.id)}" aria-label="Redigera ${escapeHtml(d.name)}">✏️</button>
              <button type="button" class="icon-btn danger" data-delete-drink="${escapeHtml(d.id)}" aria-label="Ta bort ${escapeHtml(d.name)}">🗑️</button>
            </div>
          </div>
        `
          )
          .join("")}
      </div>
    `
    : `
      <div class="card empty-state" style="margin-top: 16px;">
        <div class="empty-icon" aria-hidden="true">🎄</div>
        <h2 class="empty-title">Inga juldrinkar tillagda än</h2>
        <p class="empty-desc">Lägg till en egen drink ovan eller tryck på ett juligt förslag för att komma igång direkt.</p>
        <div class="suggestion-grid">
          ${EXAMPLE_DRINKS.map(
            (ex, i) => `
            <button type="button" class="suggestion-chip" data-add-example="${i}">
              <span aria-hidden="true">${ex.emoji}</span>
              <span class="chip-name">${escapeHtml(ex.name)}</span>
              <span class="plus" aria-hidden="true">+</span>
            </button>
          `
          ).join("")}
        </div>
      </div>
    `;

  return `
    <header class="top-header">
      <div>
        <div class="brand-kicker">✦ Julens kompiskväll · 100 % lokalt ✦</div>
        <h1 class="page-title">Julens drinkar</h1>
      </div>
      <div class="vote-pill ${count === 0 ? "muted" : ""}">
        <span aria-hidden="true">${count === 0 ? "🥂" : "🔒"}</span>
        <span>${escapeHtml(voteCountLabel(count))}</span>
      </div>
    </header>

    <div class="hero-cta-wrap">
      <button type="button" class="btn btn-gold btn-full" data-action="start-vote" ${hasDrinks ? "" : "disabled"}>
        <span>${ctaLabel}</span>
        <span aria-hidden="true">→</span>
      </button>
      ${
        hasDrinks
          ? `<p class="cta-hint">Skicka runt telefonen – inga poäng eller tidigare röster visas.</p>`
          : `<p class="cta-hint">Lägg till minst en drink för att börja rösta.</p>`
      }
    </div>

    <section class="card" aria-label="Lägg till drink">
      <form id="add-drink-form" class="form-stack">
        <div>
          <label class="input-label" for="drink-name-input">Lägg till egen drink</label>
          <input
            id="drink-name-input"
            class="text-input"
            type="text"
            maxlength="60"
            placeholder="t.ex. Glögg Spritz"
            value="${escapeHtml(ui.newDrink.name)}"
            autocomplete="off"
            required
          >
        </div>
        <div>
          <label class="input-label" for="drink-note-input">Kort notering (valfritt)</label>
          <input
            id="drink-note-input"
            class="text-input"
            type="text"
            maxlength="90"
            placeholder="t.ex. Vit glögg, prosecco & rosmarin"
            value="${escapeHtml(ui.newDrink.note)}"
            autocomplete="off"
          >
        </div>
        <div>
          <span class="input-label">Välj ikon</span>
          <div class="emoji-grid">
            ${DRINK_EMOJIS.map(
              (em) => `
              <button
                type="button"
                class="emoji-btn ${ui.newDrink.emoji === em ? "active" : ""}"
                data-pick-emoji="${em}"
                aria-label="Välj ${em}"
              >${em}</button>
            `
            ).join("")}
          </div>
        </div>
        <button type="submit" class="btn btn-secondary btn-full">+ Lägg till drink</button>
      </form>
    </section>

    ${drinksHtml}
  `;
}

function renderVoteView() {
  const ratedCount = state.drinks.filter((d) => typeof ui.ballot.ratings[d.id] === "number").length;
  const totalCount = state.drinks.length;

  return `
    <div class="vote-topbar">
      <div class="vote-progress">✨ Bedömt ${ratedCount} av ${totalCount}</div>
      <button type="button" class="cancel-link" data-action="cancel-vote">Avbryt</button>
    </div>

    <header style="margin-bottom: 18px;">
      <div class="brand-kicker">✦ Hemlig & anonym julröstsedel ✦</div>
      <h1 class="page-title">Anonym röstning</h1>
      <p class="page-subtitle">Ge varje drink 1–10 eller markera "Inte smakat". Du kan även välja en favorit för kvällen.</p>
    </header>

    ${state.drinks
      .map((drink) => {
        const val = ui.ballot.ratings[drink.id];
        const isRated = typeof val === "number";
        const isSkipped = val === "skip";
        const isFav = ui.ballot.favoriteId === drink.id;

        const badgeClass = isRated ? "has-score" : isSkipped ? "is-skipped" : "";
        const badgeText = isRated ? `${val} / 10` : isSkipped ? "Hoppad" : "– / 10";

        return `
          <article class="vote-card ${isRated ? "rated" : ""} ${isSkipped ? "skipped" : ""}">
            <div class="vote-card-head">
              <div class="drink-emoji" aria-hidden="true">${escapeHtml(drink.emoji)}</div>
              <div class="drink-info">
                <div class="drink-name">${escapeHtml(drink.name)}</div>
                ${drink.note ? `<div class="drink-note">${escapeHtml(drink.note)}</div>` : ""}
              </div>
              <div class="score-badge ${badgeClass}">${badgeText}</div>
            </div>

            <div class="rating-grid" role="group" aria-label="Betyg 1 till 10 för ${escapeHtml(drink.name)}">
              ${[1, 2, 3, 4, 5, 6, 7, 8, 9, 10]
                .map(
                  (num) => `
                <button
                  type="button"
                  class="rating-btn ${val === num ? "selected" : ""}"
                  data-rate-drink="${escapeHtml(drink.id)}"
                  data-score="${num}"
                  aria-pressed="${val === num ? "true" : "false"}"
                >${num}</button>
              `
                )
                .join("")}
            </div>

            <div class="vote-card-footer">
              <button
                type="button"
                class="skip-btn ${isSkipped ? "active" : ""}"
                data-skip-drink="${escapeHtml(drink.id)}"
                aria-pressed="${isSkipped ? "true" : "false"}"
              >Inte smakat</button>
              <button
                type="button"
                class="fav-btn ${isFav ? "active" : ""}"
                data-fav-drink="${escapeHtml(drink.id)}"
                aria-pressed="${isFav ? "true" : "false"}"
              >${isFav ? "★ Kvällens favorit" : "☆ Kvällens favorit"}</button>
            </div>
          </article>
        `;
      })
      .join("")}

    <div class="vote-submit-bar">
      <button type="button" class="btn btn-gold btn-full" data-action="submit-ballot" ${ratedCount === 0 ? "disabled" : ""}>
        Skicka anonym röst
      </button>
      ${
        ratedCount === 0
          ? `<p class="cta-hint">Välj betyg på minst en drink för att skicka.</p>`
          : `<p class="cta-hint">Drinkar utan betyg räknas automatiskt som "Inte smakat".</p>`
      }
    </div>
  `;
}

function renderHandoffView() {
  return `
    <section class="handoff-screen">
      <div class="handoff-badge" aria-hidden="true">🎄</div>
      <h1 class="handoff-title">Tack! Din röst är sparad anonymt.</h1>
      <p class="handoff-text">
        Dina betyg har blandats in helt anonymt. Röstsedeln är rensad – lämna vidare telefonen till nästa kompis!
      </p>
      <div class="handoff-actions">
        <button type="button" class="btn btn-gold btn-full" data-action="next-voter">
          Nästa kompis röstar
        </button>
        <button type="button" class="btn btn-ghost btn-full" data-action="back-host">
          Tillbaka till värdläge
        </button>
      </div>
    </section>
  `;
}

function renderResultsView() {
  const results = computeResults(state);

  if (!ui.resultsUnlocked) {
    return `
      <header class="top-header">
        <div>
          <div class="brand-kicker">✦ Hemligt tills alla är klara ✦</div>
          <h1 class="page-title">Resultat & Prispall</h1>
        </div>
      </header>

      <section class="card gate-card">
        <div class="gate-icon" aria-hidden="true">🎁</div>
        <h2 class="gate-title">Dags att avslöja julens vinnare?</h2>
        <p class="gate-desc">
          Är alla klara? Resultatet avslöjas på skärmen.<br>
          <strong>${escapeHtml(voteCountLabel(results.totalBallots))}</strong>.
        </p>
        <div class="gate-actions">
          <button type="button" class="btn btn-gold btn-full" data-action="unlock-results">
            Visa resultat
          </button>
          <button type="button" class="btn btn-ghost btn-full" data-nav="host">
            Tillbaka till drinkar
          </button>
        </div>
      </section>
    `;
  }

  const podiumItems = results.podium;
  let podiumHtml = "";
  if (podiumItems.length > 0) {
    let ordered = [];
    let podiumClass = "podium";
    if (podiumItems.length === 1) {
      ordered = [{ item: podiumItems[0], cls: "first", medal: "🥇" }];
      podiumClass += " one-col";
    } else if (podiumItems.length === 2) {
      ordered = [
        { item: podiumItems[0], cls: "first", medal: "🥇" },
        { item: podiumItems[1], cls: "second", medal: "🥈" }
      ];
      podiumClass += " two-cols";
    } else {
      ordered = [
        { item: podiumItems[1], cls: "second", medal: "🥈" },
        { item: podiumItems[0], cls: "first", medal: "🥇" },
        { item: podiumItems[2], cls: "third", medal: "🥉" }
      ];
    }

    podiumHtml = `
      <section class="${podiumClass}" aria-label="Prispall topp 3">
        ${ordered
          .map(
            ({ item, cls, medal }) => `
          <div class="podium-slot ${cls}">
            <div class="podium-medal" aria-hidden="true">${medal}</div>
            <div class="podium-emoji" aria-hidden="true">${escapeHtml(item.drink.emoji)}</div>
            <div class="podium-name">${escapeHtml(item.drink.name)}</div>
            <div class="podium-score">${formatScoreSv(item.average)}</div>
            <div class="podium-sub">${item.count} betyg${item.favoriteCount > 0 ? ` · ★ ${item.favoriteCount}` : ""}</div>
          </div>
        `
          )
          .join("")}
      </section>
    `;
  }

  const topFavHtml = results.topFavorite
    ? `
      <div class="fav-callout">
        <span aria-hidden="true">★</span>
        <span>
          <strong>Flest favoritröster:</strong>
          ${results.topFavorite.drinks.map((d) => `${escapeHtml(d.emoji)} ${escapeHtml(d.name)}`).join(" & ")}
          (${results.topFavorite.count} ${results.topFavorite.count === 1 ? "röst" : "röster"})
        </span>
      </div>
    `
    : "";

  const rankedHtml =
    results.ranked.length > 0
      ? `
        <div class="section-label">
          <span>✨ Fullständig topplista</span>
          <span>Snittbetyg (1–10)</span>
        </div>
        <div class="leader-list">
          ${results.ranked
            .map((item) => {
              const medal = item.rank === 1 ? "🥇" : item.rank === 2 ? "🥈" : item.rank === 3 ? "🥉" : `#${item.rank}`;
              const pct = Math.max(4, Math.min(100, (item.average / 10) * 100));
              return `
                <article class="leader-row">
                  <div class="leader-top">
                    <div class="leader-rank">${medal}</div>
                    <div class="drink-emoji" aria-hidden="true">${escapeHtml(item.drink.emoji)}</div>
                    <div class="drink-info">
                      <div class="drink-name">${escapeHtml(item.drink.name)}</div>
                      ${item.drink.note ? `<div class="drink-note">${escapeHtml(item.drink.note)}</div>` : ""}
                    </div>
                    <div class="leader-score">
                      <div class="leader-avg">${formatScoreSv(item.average)} <small>/ 10</small></div>
                    </div>
                  </div>
                  <div class="leader-bar-track" aria-hidden="true">
                    <div class="leader-bar-fill" style="width: ${pct.toFixed(1)}%"></div>
                  </div>
                  <div class="leader-meta">
                    <span>${item.count} betyg</span>
                    <span>Spann ${item.min}–${item.max}</span>
                    ${
                      item.favoriteCount > 0
                        ? `<span class="fav-tag">★ ${item.favoriteCount} ${item.favoriteCount === 1 ? "favorit" : "favoriter"}</span>`
                        : ""
                    }
                  </div>
                </article>
              `;
            })
            .join("")}
        </div>
      `
      : `
        <div class="card empty-state">
          <div class="empty-icon" aria-hidden="true">🥂</div>
          <h2 class="empty-title">Inga röster än</h2>
          <p class="empty-desc">Starta anonym röstning så dyker topplistan och prispallen upp här.</p>
        </div>
      `;

  const unratedHtml =
    results.unrated.length > 0
      ? `
        <div class="section-label">
          <span>Ej betygsatta än (${results.unrated.length})</span>
        </div>
        <div class="drink-list">
          ${results.unrated
            .map(
              (item) => `
            <div class="drink-item" style="opacity: 0.72;">
              <div class="drink-emoji" aria-hidden="true">${escapeHtml(item.drink.emoji)}</div>
              <div class="drink-info">
                <div class="drink-name">${escapeHtml(item.drink.name)}</div>
                <div class="drink-note">Inga betyg inlagda än</div>
              </div>
            </div>
          `
            )
            .join("")}
        </div>
      `
      : "";

  return `
    <header class="top-header">
      <div>
        <div class="brand-kicker">✦ Julens avslöjade resultat ✦</div>
        <h1 class="page-title">Resultat & Prispall</h1>
      </div>
      <div class="vote-pill">
        <span>🎄 ${results.totalBallots} ${results.totalBallots === 1 ? "röst" : "röster"}</span>
      </div>
    </header>

    ${podiumHtml}
    ${topFavHtml}
    ${rankedHtml}
    ${unratedHtml}

    <div class="result-actions">
      ${
        results.ranked.length > 0
          ? `<button type="button" class="btn btn-gold btn-full" data-action="copy-results">📋 Kopiera resultat</button>`
          : ""
      }
      <button type="button" class="btn btn-secondary btn-full" data-action="hide-and-vote">
        🙈 Göm resultat / Rösta fler
      </button>
    </div>
  `;
}

function renderManageView() {
  return `
    <header class="top-header">
      <div>
        <div class="brand-kicker">✦ Inställningar & återställning ✦</div>
        <h1 class="page-title">Hantera kvällen</h1>
      </div>
    </header>

    <div class="stat-grid">
      <div class="stat-box">
        <div class="stat-num">${state.drinks.length}</div>
        <div class="stat-lbl">${state.drinks.length === 1 ? "Drink" : "Drinkar"}</div>
      </div>
      <div class="stat-box">
        <div class="stat-num">${state.ballots.length}</div>
        <div class="stat-lbl">${state.ballots.length === 1 ? "Anonym röst" : "Anonyma röster"}</div>
      </div>
    </div>

    <section class="card">
      <h2 style="margin: 0 0 6px; font-size: 17px;">Rensa data</h2>
      <p style="margin: 0 0 16px; font-size: 14px; color: var(--text-muted);">
        Allt sparas enbart lokalt på din telefon.
      </p>
      <div class="form-stack">
        <button
          type="button"
          class="btn btn-secondary btn-full"
          data-action="confirm-reset-votes"
          ${state.ballots.length === 0 ? "disabled" : ""}
        >
          Nollställ röster (behåll drinklistan)
        </button>
        <button
          type="button"
          class="btn btn-danger btn-full"
          data-action="confirm-reset-all"
          ${state.drinks.length === 0 && state.ballots.length === 0 ? "disabled" : ""}
        >
          Ny kväll (rensa allt)
        </button>
      </div>
    </section>

    <section class="card">
      <h2 style="margin: 0 0 10px; font-size: 17px;">Så funkar anonymiteten</h2>
      <ul class="info-list">
        <li>Inga namn, konton eller inloggningar – allt lagras lokalt i webbläsaren på just din telefon.</li>
        <li>Varje röstsedel blandas slumpvis utan tidsstämplar, så det går inte att se vem som röstade vad.</li>
        <li><strong>Tips för iPhone:</strong> Tryck på Dela-knappen i Safari och välj <em>"Lägg till på hemskärmen"</em> för helskärmskänsla hela kvällen.</li>
      </ul>
    </section>
  `;
}

function renderModal() {
  if (!ui.modal) {
    modalRoot.innerHTML = "";
    return;
  }

  if (ui.modal.type === "confirm") {
    modalRoot.innerHTML = `
      <div class="modal-backdrop" data-modal-backdrop>
        <div class="modal-card" role="dialog" aria-modal="true" aria-labelledby="modal-title">
          <h2 id="modal-title" class="modal-title">${escapeHtml(ui.modal.title)}</h2>
          <p class="modal-body">${escapeHtml(ui.modal.body)}</p>
          <div class="modal-actions">
            <button type="button" class="btn btn-ghost" data-modal-cancel>Avbryt</button>
            <button type="button" class="btn ${ui.modal.danger ? "btn-danger" : "btn-gold"}" data-modal-confirm>
              ${escapeHtml(ui.modal.confirmLabel || "Bekräfta")}
            </button>
          </div>
        </div>
      </div>
    `;
    return;
  }

  if (ui.modal.type === "edit-drink") {
    const d = ui.modal.draft;
    modalRoot.innerHTML = `
      <div class="modal-backdrop" data-modal-backdrop>
        <div class="modal-card" role="dialog" aria-modal="true" aria-labelledby="modal-title">
          <h2 id="modal-title" class="modal-title">Redigera drink</h2>
          <form id="edit-drink-form" class="form-stack" style="margin-top: 12px;">
            <div>
              <label class="input-label" for="edit-name">Namn</label>
              <input id="edit-name" class="text-input" type="text" maxlength="60" value="${escapeHtml(d.name)}" required>
            </div>
            <div>
              <label class="input-label" for="edit-note">Notering (valfritt)</label>
              <input id="edit-note" class="text-input" type="text" maxlength="90" value="${escapeHtml(d.note)}">
            </div>
            <div>
              <span class="input-label">Ikon</span>
              <div class="emoji-grid">
                ${DRINK_EMOJIS.map(
                  (em) => `
                  <button
                    type="button"
                    class="emoji-btn ${d.emoji === em ? "active" : ""}"
                    data-edit-emoji="${em}"
                  >${em}</button>
                `
                ).join("")}
              </div>
            </div>
            <div class="modal-actions" style="margin-top: 6px;">
              <button type="button" class="btn btn-ghost" data-modal-cancel>Avbryt</button>
              <button type="submit" class="btn btn-gold">Spara</button>
            </div>
          </form>
        </div>
      </div>
    `;
  }
}

/* ==================== EVENT DELEGATION ==================== */

appEl.addEventListener("input", (e) => {
  if (e.target.id === "drink-name-input") {
    ui.newDrink.name = e.target.value;
  } else if (e.target.id === "drink-note-input") {
    ui.newDrink.note = e.target.value;
  }
});

appEl.addEventListener("submit", (e) => {
  if (e.target.id === "add-drink-form") {
    e.preventDefault();
    const name = ui.newDrink.name.trim();
    if (!name) return;
    state = addDrink(state, {
      name,
      note: ui.newDrink.note,
      emoji: ui.newDrink.emoji
    });
    persist();
    ui.newDrink = { name: "", note: "", emoji: ui.newDrink.emoji };
    render();
    showToast(`${name} tillagd!`);
  }
});

appEl.addEventListener("click", async (e) => {
  const navBtn = e.target.closest("[data-nav]");
  if (navBtn) {
    setView(navBtn.dataset.nav);
    return;
  }

  const emojiBtn = e.target.closest("[data-pick-emoji]");
  if (emojiBtn) {
    ui.newDrink.emoji = emojiBtn.dataset.pickEmoji;
    render();
    return;
  }

  const exBtn = e.target.closest("[data-add-example]");
  if (exBtn) {
    const ex = EXAMPLE_DRINKS[Number(exBtn.dataset.addExample)];
    if (ex) {
      state = addDrink(state, ex);
      persist();
      render();
      showToast(`${ex.name} tillagd!`);
    }
    return;
  }

  const editBtn = e.target.closest("[data-edit-drink]");
  if (editBtn) {
    const drink = state.drinks.find((d) => d.id === editBtn.dataset.editDrink);
    if (drink) {
      openModal({
        type: "edit-drink",
        id: drink.id,
        draft: { name: drink.name, note: drink.note, emoji: drink.emoji }
      });
    }
    return;
  }

  const delBtn = e.target.closest("[data-delete-drink]");
  if (delBtn) {
    const drink = state.drinks.find((d) => d.id === delBtn.dataset.deleteDrink);
    if (!drink) return;
    const hasVotes = state.ballots.some((b) => b.ratings[drink.id] !== undefined);
    openModal({
      type: "confirm",
      title: `Ta bort "${drink.name}"?`,
      body: hasVotes
        ? "Det finns redan anonyma röster på den här drinken. Om du tar bort den försvinner dess betyg från resultatet."
        : "Drinken tas bort från kvällens lista.",
      confirmLabel: "Ta bort",
      danger: true,
      onConfirm: () => {
        state = deleteDrink(state, drink.id);
        persist();
        render();
        showToast("Drink borttagen");
      }
    });
    return;
  }

  const rateBtn = e.target.closest("[data-rate-drink]");
  if (rateBtn) {
    const id = rateBtn.dataset.rateDrink;
    const score = Number(rateBtn.dataset.score);
    ui.ballot.ratings[id] = score;
    render();
    return;
  }

  const skipBtn = e.target.closest("[data-skip-drink]");
  if (skipBtn) {
    const id = skipBtn.dataset.skipDrink;
    if (ui.ballot.ratings[id] === "skip") {
      delete ui.ballot.ratings[id];
    } else {
      ui.ballot.ratings[id] = "skip";
      if (ui.ballot.favoriteId === id) {
        ui.ballot.favoriteId = null;
      }
    }
    render();
    return;
  }

  const favBtn = e.target.closest("[data-fav-drink]");
  if (favBtn) {
    const id = favBtn.dataset.favDrink;
    if (ui.ballot.favoriteId === id) {
      ui.ballot.favoriteId = null;
    } else {
      ui.ballot.favoriteId = id;
      if (ui.ballot.ratings[id] === "skip") {
        delete ui.ballot.ratings[id];
      }
    }
    render();
    return;
  }

  const actionBtn = e.target.closest("[data-action]");
  if (!actionBtn) return;

  const action = actionBtn.dataset.action;

  if (action === "start-vote" || action === "next-voter") {
    startVoting();
  } else if (action === "cancel-vote") {
    const hasTaps = Object.keys(ui.ballot.ratings).length > 0 || ui.ballot.favoriteId !== null;
    if (!hasTaps) {
      setView("host");
      return;
    }
    openModal({
      type: "confirm",
      title: "Avbryta röstningen?",
      body: "Dina val på den här röstsedeln sparas inte.",
      confirmLabel: "Avbryt röstning",
      danger: true,
      onConfirm: () => {
        ui.ballot = createBlankBallot();
        setView("host");
      }
    });
  } else if (action === "submit-ballot") {
    const favId = ui.ballot.favoriteId;
    if (favId && typeof ui.ballot.ratings[favId] !== "number") {
      showToast("Ge din favorit ett betyg (1–10) först");
      return;
    }
    try {
      state = submitBallot(state, ui.ballot);
      persist();
      ui.ballot = createBlankBallot();
      setView("handoff");
    } catch (err) {
      showToast(err.message || "Kunde inte spara rösten");
    }
  } else if (action === "back-host") {
    setView("host");
  } else if (action === "unlock-results") {
    ui.resultsUnlocked = true;
    render();
  } else if (action === "hide-and-vote") {
    startVoting();
  } else if (action === "copy-results") {
    const text = buildShareSummary(state);
    const ok = await copyText(text);
    showToast(ok ? "Resultat kopierat!" : "Kunde inte kopiera automatiskt");
  } else if (action === "confirm-reset-votes") {
    openModal({
      type: "confirm",
      title: "Nollställ alla röster?",
      body: "Alla anonyma röster raderas, men kvällens drinklista ligger kvar.",
      confirmLabel: "Nollställ röster",
      danger: true,
      onConfirm: () => {
        state = resetVotes(state);
        persist();
        render();
        showToast("Alla röster nollställda");
      }
    });
  } else if (action === "confirm-reset-all") {
    openModal({
      type: "confirm",
      title: "Starta en helt ny kväll?",
      body: "Både drinklistan och alla anonyma röster raderas permanent från telefonen.",
      confirmLabel: "Rensa allt",
      danger: true,
      onConfirm: () => {
        state = resetAll();
        persist();
        render();
        showToast("Allt rensat – redo för ny kväll!");
      }
    });
  }
});

modalRoot.addEventListener("input", (e) => {
  if (!ui.modal || ui.modal.type !== "edit-drink") return;
  if (e.target.id === "edit-name") ui.modal.draft.name = e.target.value;
  if (e.target.id === "edit-note") ui.modal.draft.note = e.target.value;
});

modalRoot.addEventListener("submit", (e) => {
  if (e.target.id === "edit-drink-form" && ui.modal && ui.modal.type === "edit-drink") {
    e.preventDefault();
    const name = ui.modal.draft.name.trim();
    if (!name) return;
    state = updateDrink(state, ui.modal.id, ui.modal.draft);
    persist();
    closeModal();
    render();
    showToast("Drink uppdaterad");
  }
});

modalRoot.addEventListener("click", (e) => {
  if (e.target.hasAttribute("data-modal-backdrop") || e.target.closest("[data-modal-cancel]")) {
    closeModal();
    return;
  }

  const editEmoji = e.target.closest("[data-edit-emoji]");
  if (editEmoji && ui.modal && ui.modal.type === "edit-drink") {
    ui.modal.draft.emoji = editEmoji.dataset.editEmoji;
    renderModal();
    return;
  }

  if (e.target.closest("[data-modal-confirm]") && ui.modal && ui.modal.type === "confirm") {
    const fn = ui.modal.onConfirm;
    closeModal();
    if (typeof fn === "function") fn();
  }
});

window.addEventListener("keydown", (e) => {
  if (e.key === "Escape" && ui.modal) {
    closeModal();
  }
});

render();
