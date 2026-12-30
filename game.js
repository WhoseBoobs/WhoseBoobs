// Game rules live here. To change photos or settings, use editor.html.
const $ = id => document.getElementById(id);
const params = new URLSearchParams(location.search);
const isDraft = params.has("draft");
const isPhone = matchMedia("(pointer: coarse)").matches;
const SAVE_KEY = "unmaskedTwoRecord";

// The record: one entry per day played:
// { done, rounds: [ { startedAt, guesses: [], done, correct, golden }, ... ] }
let record = {};
let canSave = true;
let settings, day, number, puzzles, entry, ticker;
let images = [];
let names = [], knownNames = new Set();

attachSuggestions($("guess"), () => names);

// Loads in the background, so it never holds up the game.
async function loadNames() {
  let list = [];
  if (isDraft) {
    try { list = await loadDraft("names") || []; } catch {}
  }
  if (!list.length) list = await loadNameFile();
  if (!list.length) return;
  // Make sure today's actresses can always be suggested, mixed in among thousands of others.
  const listed = new Set(list.map(normalize));
  list = [...list, ...puzzles.map(p => p.answer).filter(a => !listed.has(normalize(a)))];
  names = prepareNames(list);
  knownNames = new Set(names.map(n => n.key));
}

function readRecord() {
  if (isDraft) return record;
  try { return JSON.parse(localStorage.getItem(SAVE_KEY)) || {}; } catch { canSave = false; return record; }
}

const newEntry = () => ({ done: false, rounds: Array.from({ length: PHOTOS_PER_DAY }, () => ({ guesses: [] })) });

// Picks up anything another tab has already played.
function sync() {
  record = readRecord();
  entry = record[day] || entry || newEntry();
}

function save() {
  entry.done = entry.rounds.every(r => r.done);
  record[day] = entry;
  if (isDraft) return;
  try { localStorage.setItem(SAVE_KEY, JSON.stringify(record)); } catch { canSave = false; }
}

// The photo on screen: the one being played, or else the last one finished.
function current() {
  let i = 0;
  entry.rounds.forEach((r, n) => { if (r.startedAt) i = n; });
  return i;
}

function element(tag, text, className) {
  const el = document.createElement(tag);
  el.textContent = text;
  if (className) el.className = className;
  return el;
}

// Golden point: right before the photo turns fully clear. Ordinary point: right after.
const goldenCount = e => e.rounds.filter(r => r.golden).length;
const correctCount = e => e.rounds.filter(r => r.correct).length;
const ICONS = ["(. )", "( .)"]; // first photo, second photo
// On screen a golden icon is coloured gold.
const icon = (i, golden) => element("span", ICONS[i], golden ? "icon gold" : "icon");
// Shared messages are plain text with no colour, so golden ones get sparkles.
const mark = (r, i) => r.golden ? `✨${ICONS[i]}✨` : r.correct ? ICONS[i] : "❌";
const pointsText = e => {
  const gold = goldenCount(e), plain = correctCount(e) - gold;
  return `${gold} golden · ${plain} regular`;
};

const small = document.createElement("canvas");
// Draws a photo onto a canvas. progress 0 is very pixelated, 1 is sharp.
function drawPhoto(canvas, i, progress, revealFace) {
  const image = images[i];
  if (!image?.naturalWidth) return;
  const scale = Math.min(1, 800 / Math.max(image.naturalWidth, image.naturalHeight));
  const width = Math.round(image.naturalWidth * scale);
  const height = Math.round(image.naturalHeight * scale);
  if (canvas.width !== width || canvas.height !== height) Object.assign(canvas, { width, height });
  const ctx = canvas.getContext("2d");
  // Start 8 blocks across and multiply up, so it sharpens at an even-feeling pace.
  small.width = Math.round(8 * (width / 8) ** progress);
  small.height = Math.max(1, Math.round(small.width * height / width));
  small.getContext("2d").drawImage(image, 0, 0, small.width, small.height);
  ctx.clearRect(0, 0, width, height);
  ctx.imageSmoothingEnabled = false;
  ctx.drawImage(small, 0, 0, width, height);
  if (!revealFace) drawCircle(ctx, puzzles[i].face, width, height);
}

const elapsed = round => (Date.now() - round.startedAt) / 1000;

function tick() {
  const i = current();
  const round = entry.rounds[i];
  const { totalSeconds, clearSeconds } = settings;
  const seconds = elapsed(round);
  if (seconds >= totalSeconds) {
    sync();
    entry.rounds[current()].done = true;
    save();
    return render();
  }
  const left = totalSeconds - seconds;
  // The gold icon shows while a golden point is still up for grabs.
  $("clock").replaceChildren(...(left > clearSeconds ? [icon(i, true), " "] : []), `${Math.ceil(left)}s`);
  $("bar").value = left / totalSeconds;
  drawPhoto($("photo"), i, Math.min(1, seconds / (totalSeconds - clearSeconds)), false);
}

function startRound() {
  sync();
  const round = entry.rounds.find(r => !r.done);
  if (round && !round.startedAt) {
    round.startedAt = Date.now();
    save(); // saved right away, so refreshing doesn't reset the clock
  }
  $("feedback").textContent = "";
  $("guess").value = "";
  render();
}

function roundMessage(i) {
  const round = entry.rounds[i];
  if (round.golden) return `Golden point! It's ${puzzles[i].answer}.`;
  if (round.correct) return `Correct, it's ${puzzles[i].answer}. 1 point.`;
  return round.guesses.length >= GUESSES_PER_PHOTO ? "❌ Both guesses used. The face stays hidden." : "❌ Time's up. The face stays hidden.";
}

// The round's message, led by its icon if it was solved.
function showRoundMessage(el, i) {
  const round = entry.rounds[i];
  el.replaceChildren(...(round.correct ? [icon(i, round.golden), " "] : []), roundMessage(i));
}

function render() {
  clearInterval(ticker);
  const i = current();
  const round = entry.rounds[i];
  const started = Boolean(entry.rounds[0].startedAt);
  const playing = started && !round.done;
  $("intro").hidden = started;
  $("round").hidden = !started || entry.done;
  $("result").hidden = !entry.done;
  $("points").textContent = started ? pointsText(entry) : "";

  const friend = friendFromLink();
  const forToday = friend && friend.day === day;
  $("notice").hidden = !(friend && (!entry.done || !forToday));
  if (friend) {
    $("notice").textContent = forToday
      ? "A friend sent you their result. Play both photos to see their guesses."
      : "That link was for a different day. Here are today's photos.";
  }

  if (entry.done) return showResult(forToday ? friend : null);
  if (!started) return;

  $("roundLabel").textContent = `Photo ${i + 1} of ${PHOTOS_PER_DAY}`;
  $("guessForm").hidden = !playing;
  $("bar").hidden = !playing;
  $("nextBtn").hidden = playing;
  if (playing) {
    const left = GUESSES_PER_PHOTO - round.guesses.length;
    $("feedback").textContent = left < GUESSES_PER_PHOTO ? `Not "${round.guesses.at(-1)}". ${left} guess left.` : `You have ${left} guesses.`;
    $("feedback").className = left < GUESSES_PER_PHOTO ? "bad" : "muted";
    tick();
    if (!entry.rounds[current()].done) {
      ticker = setInterval(tick, 100);
      // On a phone, focusing would throw the keyboard up over the photo before it's wanted.
      if (!isPhone) $("guess").focus();
    }
  } else {
    $("clock").textContent = "";
    showRoundMessage($("feedback"), i);
    $("feedback").className = round.correct ? "good" : "bad";
    drawPhoto($("photo"), i, 1, round.correct);
  }
}

function showResult(friend) {
  const gold = goldenCount(entry);
  $("verdict").replaceChildren(...(gold === PHOTOS_PER_DAY ? [icon(0, true), icon(1, true), " Perfect!"] : [pointsText(entry)]));
  $("recap").replaceChildren(...entry.rounds.map((round, i) => {
    const box = element("div", "");
    const canvas = element("canvas", "", "photo");
    drawPhoto(canvas, i, 1, round.correct);
    const message = element("p", "", round.correct ? "good" : "bad");
    showRoundMessage(message, i);
    box.append(message, canvas);
    return box;
  }));
  $("friendResult").hidden = !friend;
  if (friend) {
    // Their words are only shown for photos you solved, so nothing gets spoiled.
    $("friendResult").textContent = "Your friend: " + friend.rounds.map((r, i) => {
      const said = entry.rounds[i]?.correct && r.guess ? ` ("${r.guess}")` : "";
      return `${r.mark}${said}`;
    }).join("  ");
  }
  renderStats();
}

function renderStats() {
  if (isDraft) return;
  const days = Object.keys(record).map(Number).filter(d => record[d].done);
  if (!days.length) return;
  const sum = count => days.reduce((total, d) => total + count(record[d]), 0);
  const scored = new Set(days.filter(d => correctCount(record[d]) > 0));
  let streak = 0;
  for (let d = record[day]?.done ? day : day - 1; scored.has(d); d--) streak++;
  const gold = sum(goldenCount);
  const totals = [
    [days.length, "Days played"],
    [Math.round(100 * sum(correctCount) / (days.length * PHOTOS_PER_DAY)) + "%", "Success rate"],
    [gold, "Golden points"],
    [sum(correctCount) - gold, "Regular points"],
    [days.filter(d => goldenCount(record[d]) === PHOTOS_PER_DAY).length, "Perfect days"],
    [streak, "Streak"],
  ];
  $("totals").replaceChildren(...totals.map(([value, label]) => {
    const box = element("div", "");
    box.append(element("strong", value), element("span", label, "muted"));
    return box;
  }));
  $("stats").hidden = false;
}

// A friend's result travels in the link, scrambled so it isn't readable at a glance.
const pack = data => btoa(encodeURIComponent(JSON.stringify(data)));
function friendFromLink() {
  try {
    const data = JSON.parse(decodeURIComponent(atob(new URLSearchParams(location.hash.slice(1)).get("f"))));
    return Number.isInteger(data.day) && Array.isArray(data.rounds) ? data : null;
  } catch { return null; }
}

function shareMessage() {
  const lines = [
    `${settings.title} ${number > 0 ? `#${number}` : dateText(day)}`,
    `${entry.rounds.map(mark).join("")}  ${pointsText(entry)}`,
  ];
  // A link only helps friends if the game is on the web.
  if (location.protocol.startsWith("http")) {
    const rounds = entry.rounds.map(r => ({ mark: mark(r), guess: r.guesses.at(-1) || "" }));
    lines.push(`${location.origin}${location.pathname}#f=${pack({ day, rounds })}`);
  }
  return lines.join("\n");
}

$("startBtn").addEventListener("click", startRound);
$("nextBtn").addEventListener("click", startRound);

$("guessForm").addEventListener("submit", event => {
  event.preventDefault();
  const guess = $("guess").value.trim().slice(0, 80);
  sync();
  const i = current();
  const round = entry.rounds[i];
  if (round.done) return render();
  if (!normalize(guess)) return;
  const seconds = elapsed(round);
  if (seconds >= settings.totalSeconds) return tick();
  round.guesses.push(guess);
  round.correct = isCorrect(guess, puzzles[i], settings.forgiveTypos, knownNames);
  round.golden = round.correct && seconds < settings.totalSeconds - settings.clearSeconds;
  round.done = round.correct || round.guesses.length >= GUESSES_PER_PHOTO;
  save();
  $("guess").value = "";
  render();
});

$("shareBtn").addEventListener("click", async () => {
  const text = shareMessage();
  // Phones get their own share sheet (Messages, WhatsApp and so on).
  if (isPhone && navigator.share) {
    try {
      return await navigator.share({ text });
    } catch (error) {
      if (error.name === "AbortError") return; // they closed the sheet
    }
  }
  try {
    await navigator.clipboard.writeText(text);
    $("shareStatus").textContent = "Copied. Paste it to your friends.";
  } catch {
    $("shareStatus").textContent = "Copy the text below.";
    $("shareText").value = text;
    $("shareText").hidden = false;
    $("shareText").select();
  }
});
window.addEventListener("hashchange", () => location.reload());

function showMessage(text) {
  $("notice").textContent = text;
  $("notice").hidden = false;
}

function loadImage(source) {
  return new Promise((resolve, reject) => {
    const image = new Image();
    image.onload = () => resolve(image);
    image.onerror = reject;
    image.src = source;
  });
}

async function start() {
  settings = window.GAME_CONTENT?.settings;
  if (isDraft) {
    try { settings = await loadDraft("settings") || settings; } catch {}
  }
  $("draftNote").hidden = !isDraft;
  if (!settings) {
    $("title").textContent = "The game can't start yet";
    return showMessage("content.js did not load. Open editor.html and publish the settings again.");
  }
  document.title = settings.title;
  $("title").textContent = settings.title;
  $("topic").textContent = settings.topic;
  document.documentElement.style.setProperty("--accent", settings.accentColor);

  // Only playtests may open another date.
  const date = isDraft ? params.get("draft") : dateText(todayNumber());
  let today = null;
  if (isDraft) {
    try { today = await loadDraft(date); } catch {}
  } else {
    today = await loadDayFile(date);
  }
  if (!today) return showMessage("No photos for today yet. Check back soon!");
  const problems = [...settingProblems(settings), ...dayProblems(today)];
  if (problems.length) {
    $("problems").hidden = false;
    return $("problems").replaceChildren(...problems.map(text => element("li", text)));
  }
  puzzles = today.photos;
  try {
    images = await Promise.all(puzzles.map(p => loadImage(p.photo)));
  } catch {
    return showMessage("Today's photos couldn't be loaded.");
  }

  loadNames();
  day = dayNumber(date);
  number = day - dayNumber(settings.startDate) + 1;
  sync();
  $("dayLabel").textContent = number > 0 ? `#${number} · ${date}` : date;
  const { totalSeconds, clearSeconds } = settings;
  $("rules").textContent = `${PHOTOS_PER_DAY} photos, ${GUESSES_PER_PHOTO} guesses each, ${totalSeconds} seconds per photo. ` +
    `Get it while it's still pixelated for a golden point. In the last ${clearSeconds} seconds it's sharp and worth a regular point.`;
  $("game").hidden = false;
  render();
  if (!entry.done) renderStats();
  if (!canSave) showMessage("This browser is blocking storage, so your record won't be kept.");
}

start();
