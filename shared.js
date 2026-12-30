// Used by both the game and the editor.
const DAY_MS = 86400000;
const PHOTOS_PER_DAY = 2;
const GUESSES_PER_PHOTO = 2;

// The editor's draft holds photos, which are too big for localStorage, so it lives in IndexedDB.
function draftRequest(mode, action) {
  return new Promise((resolve, reject) => {
    const open = indexedDB.open("unmaskedTwo", 1);
    open.onupgradeneeded = () => open.result.createObjectStore("draft");
    open.onerror = () => reject(open.error);
    open.onsuccess = () => {
      const transaction = open.result.transaction("draft", mode);
      const request = action(transaction.objectStore("draft"));
      transaction.oncomplete = () => { open.result.close(); resolve(request.result); };
      transaction.onabort = transaction.onerror = () => { open.result.close(); reject(transaction.error); };
    };
  });
}
// Drafts are filed under a date ("2026-12-30") or under "settings".
const loadDraft = key => draftRequest("readonly", store => store.get(key));
const saveDraft = (key, value) => draftRequest("readwrite", store => store.put(value, key));
const clearDraft = key => draftRequest("readwrite", store => store.delete(key));

// Each day lives in its own file, days/2026-12-30.js, so phones only download today's photos.
// Gives back null if that day hasn't been published.
function loadDayFile(date) {
  return new Promise(resolve => {
    window.GAME_DAY = null;
    const script = document.createElement("script");
    // On the web, the extra "?v=" stops phones reusing an old copy.
    script.src = `days/${date}.js` + (location.protocol.startsWith("http") ? `?v=${Date.now()}` : "");
    script.onload = () => { script.remove(); resolve(window.GAME_DAY?.date === date ? window.GAME_DAY : null); };
    script.onerror = () => { script.remove(); resolve(null); };
    document.head.append(script);
  });
}

// "2026-12-30" -> a day count, so dates can be subtracted. NaN if it isn't a real date.
function dayNumber(text) {
  const m = /^(\d{4})-(\d{2})-(\d{2})$/.exec(text || "");
  if (!m) return NaN;
  const time = Date.UTC(m[1], m[2] - 1, m[3]);
  return new Date(time).toISOString().startsWith(text) ? time / DAY_MS : NaN;
}

// Today on the player's own calendar, so new photos arrive at their midnight.
function todayNumber() {
  const now = new Date();
  return Date.UTC(now.getFullYear(), now.getMonth(), now.getDate()) / DAY_MS;
}

const dateText = day => new Date(day * DAY_MS).toISOString().slice(0, 10);

// The black circle. x and y are its centre and r its radius, as fractions (r is of the width).
function drawCircle(ctx, face, width, height) {
  ctx.fillStyle = "#000";
  ctx.beginPath();
  ctx.arc(face.x * width, face.y * height, face.r * width, 0, Math.PI * 2);
  ctx.fill();
}

// Plain-language problems with one day's photos.
function dayProblems(day) {
  const problems = [];
  for (let i = 0; i < PHOTOS_PER_DAY; i++) {
    const p = day?.photos?.[i];
    const name = `Photo ${i + 1}`;
    if (!p?.photo) problems.push(`${name} needs a picture.`);
    else if (!p.face || !["x", "y", "r"].every(k => Number.isFinite(p.face[k]))) problems.push(`${name} needs a black circle over the face.`);
    if (!normalize(p?.answer || "")) problems.push(`${name} needs the actress's name.`);
  }
  return problems;
}

function settingProblems(s) {
  const problems = [];
  if (Number.isNaN(dayNumber(s.startDate))) problems.push("Pick a date for day 1.");
  if (!(s.totalSeconds > 0 && s.clearSeconds >= 0 && s.clearSeconds < s.totalSeconds)) {
    problems.push("The full-clarity time must be shorter than the timer.");
  }
  return problems;
}

// "Sam O'Neil!" and "sam oneil" count as the same guess.
function normalize(text) {
  return String(text)
    .toLowerCase()
    .normalize("NFD").replace(/\p{M}/gu, "")
    .replace(/[^\p{L}\p{N}\s]/gu, "")
    .trim()
    .replace(/^(a|an|the)\s+/, "")
    .replace(/\s+/g, " ");
}

// How many slips (wrong, missing, extra or swapped letters) turn "typed" into "name".
// With asPrefix, "typed" only has to match the start of "name", for suggestions while typing.
function slips(typed, name, asPrefix) {
  let before = [], last = Array.from({ length: name.length + 1 }, (_, j) => j);
  for (let i = 1; i <= typed.length; i++) {
    const row = [i];
    for (let j = 1; j <= name.length; j++) {
      row[j] = Math.min(last[j] + 1, row[j - 1] + 1, last[j - 1] + (typed[i - 1] === name[j - 1] ? 0 : 1));
      if (i > 1 && j > 1 && typed[i - 1] === name[j - 2] && typed[i - 2] === name[j - 1]) {
        row[j] = Math.min(row[j], before[j - 2] + 1);
      }
    }
    before = last;
    last = row;
  }
  return asPrefix ? Math.min(...last) : last[name.length];
}

// Longer names can have more slips. Very short ones must be exact.
const allowedSlips = length => length >= 10 ? 2 : length >= 5 ? 1 : 0;

// knownNames (a Set of tidied names) stops a different real actress being accepted as a "typo".
function isCorrect(guess, puzzle, forgiveTypos, knownNames) {
  const g = normalize(guess);
  const answers = [puzzle.answer, ...(puzzle.alternates || [])].map(normalize).filter(Boolean);
  if (answers.includes(g)) return true;
  if (!forgiveTypos || knownNames?.has(g)) return false;
  return answers.some(answer => slips(g, answer) <= allowedSlips(answer.length));
}

// The closest names to what's been typed, best first. "names" is ordered most famous first.
function suggestNames(typed, names, count = 4) {
  const words = normalize(typed).split(" ").filter(Boolean);
  if (words.join("").length < 3) return [];
  // Suggestions are more generous than marking, since the player still has to choose.
  const roomFor = word => word.length >= 7 ? 2 : word.length >= 3 ? 1 : 0;
  const found = [];
  for (const name of names) {
    // Quick skip, to stay fast on phones: a word must start like part of the name
    // (its first two letters are checked in case they were typed the wrong way round).
    if (!words.every(w => name.initials.includes(w[0]) || (w[1] && name.initials.includes(w[1])))) continue;
    let score = 0, solid = false, weak = 0;
    for (const word of words) {
      let best = Infinity;
      for (let i = 0; i < name.tails.length && best > 0; i++) {
        // Compare with the name from this word onwards, ignoring spaces.
        best = Math.min(best, slips(word, name.tails[i].slice(0, word.length + 2), true));
      }
      if (best <= roomFor(word)) {
        score += best;
        if (word.length >= 5) solid = true;
      } else {
        weak++; // e.g. "pew" for "Pugh": fine if the rest of the name is clearly right
        score += 3;
      }
    }
    if (!weak || (weak === 1 && solid)) found.push({ name: name.text, score });
  }
  return found.sort((a, b) => a.score - b.score).slice(0, count).map(f => f.name);
}

// Reads names.js if it's there. Gives back an empty list if not.
function loadNameFile() {
  return new Promise(resolve => {
    const script = document.createElement("script");
    // On the web, fetch a fresh copy once a day.
    script.src = "names.js" + (location.protocol.startsWith("http") ? `?v=${todayNumber()}` : "");
    script.onload = () => resolve(window.ACTRESS_NAMES || []);
    script.onerror = () => resolve([]);
    document.head.append(script);
  });
}

// Works out once what every keystroke would otherwise repeat.
const prepareNames = list => list.map(text => {
  const key = normalize(text);
  const parts = key.split(" ");
  return { text, key, initials: parts.map(p => p[0]).join(""), tails: parts.map((_, i) => parts.slice(i).join("")) };
});

// Shows tappable suggestions under (or over) a text box. getNames() gives prepared names.
function attachSuggestions(input, getNames, onPick) {
  const wrap = document.createElement("div");
  wrap.className = "suggest";
  input.replaceWith(wrap);
  const list = document.createElement("div");
  list.className = "suggestions";
  list.hidden = true;
  wrap.append(input, list);
  const hide = () => { list.hidden = true; };
  input.addEventListener("input", () => {
    const matches = suggestNames(input.value, getNames());
    list.replaceChildren(...matches.map(name => {
      const option = document.createElement("button");
      option.type = "button";
      option.textContent = name;
      option.addEventListener("pointerdown", event => event.preventDefault()); // keeps the phone keyboard up
      option.addEventListener("click", () => {
        input.value = name;
        hide();
        onPick?.(name);
      });
      return option;
    }));
    list.hidden = !matches.length;
  });
  input.addEventListener("blur", () => setTimeout(hide, 150));
  input.addEventListener("keydown", event => { if (event.key === "Escape") hide(); });
  input.form?.addEventListener("submit", hide);
}
