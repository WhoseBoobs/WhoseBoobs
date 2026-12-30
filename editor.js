const $ = id => document.getElementById(id);
const PUBLISH_KEY = "unmaskedPublish";

// To add a new setting: add a line here, add it to content.js, then use it in game.js.
const SETTING_FIELDS = [
  ["title", "Game title", "text"],
  ["topic", "Topic (shown under the title)", "text"],
  ["startDate", "Date of puzzle #1", "date"],
  ["totalSeconds", "Timer (seconds)", "number"],
  ["clearSeconds", "Seconds at full clarity at the end", "number"],
  ["forgiveTypos", "Forgive a one-letter typo", "checkbox"],
  ["accentColor", "Accent colour", "color"],
];

let settings;
let day; // the day being edited: { date, photos: [two] }
let names = []; // for suggestions while typing an actress's name

const emptyPhoto = () => ({ answer: "", alternates: [], photo: "" });
const emptyDay = date => ({ date, photos: Array.from({ length: PHOTOS_PER_DAY }, emptyPhoto) });

function showStatus(message, tone) {
  $("status").textContent = message;
  $("status").className = tone || "muted";
}

async function keep(key, value) {
  try {
    await saveDraft(key, value);
    showStatus("Draft saved.");
    return true;
  } catch {
    showStatus('This browser won\'t save drafts. Use "Save as file" before closing.', "bad");
    return false;
  }
}
const save = () => keep(day.date, day);

function element(tag, text, className) {
  const el = document.createElement(tag);
  el.textContent = text;
  if (className) el.className = className;
  return el;
}

// Builds one labelled input that writes straight back into the data.
function field(label, type, value, onChange) {
  const wrap = document.createElement("label");
  const input = document.createElement(type === "lines" ? "textarea" : "input");
  if (type === "lines") {
    input.rows = 2;
    input.value = (value || []).join("\n");
  } else {
    input.type = type;
    if (type === "checkbox") input.checked = Boolean(value);
    else input.value = value ?? "";
  }
  input.addEventListener("input", () => {
    if (type === "lines") onChange(input.value.split("\n"));
    else if (type === "checkbox") onChange(input.checked);
    else if (type === "number") onChange(input.value === "" ? null : Number(input.value));
    else onChange(input.value);
  });
  if (type === "checkbox") wrap.append(input, label);
  else wrap.append(label, input);
  return wrap;
}

// Shrinks a picture and turns it into text, so it lives inside the day's file.
async function readPhoto(file) {
  const bitmap = await createImageBitmap(file);
  const scale = Math.min(1, 800 / Math.max(bitmap.width, bitmap.height));
  const canvas = document.createElement("canvas");
  canvas.width = Math.round(bitmap.width * scale);
  canvas.height = Math.round(bitmap.height * scale);
  const ctx = canvas.getContext("2d");
  ctx.fillStyle = "#fff"; // see-through areas become white
  ctx.fillRect(0, 0, canvas.width, canvas.height);
  ctx.drawImage(bitmap, 0, 0, canvas.width, canvas.height);
  return canvas.toDataURL("image/jpeg", 0.85);
}

const limit = (n, low, high) => Math.min(high, Math.max(low, n));
const round3 = n => Math.round(n * 1000) / 1000;

// The box for one photo: add a picture, then drag the black circle onto the face.
function photoTools(photo) {
  const box = element("div", "");

  const picker = document.createElement("input");
  picker.type = "file";
  picker.accept = "image/*";
  picker.hidden = true;
  const drop = element("button", photo.photo ? "Drag or tap to replace the photo" : "Drag a photo here, or tap to choose", "drop");
  drop.type = "button";

  async function use(file) {
    if (!file) return showStatus("That wasn't a picture file. Save the picture to your device first, then add it.", "bad");
    try {
      photo.photo = await readPhoto(file);
    } catch {
      return showStatus("That file isn't a picture this browser can read. Try a JPG or PNG.", "bad");
    }
    delete photo.face; // the old circle won't fit a new picture
    await save();
    drawPhotos();
  }
  drop.addEventListener("click", () => picker.click());
  picker.addEventListener("change", () => picker.files[0] && use(picker.files[0]));
  box.addEventListener("dragover", event => {
    if (event.dataTransfer.types.includes("Files")) box.classList.add("over");
  });
  box.addEventListener("dragleave", () => box.classList.remove("over"));
  box.addEventListener("drop", event => {
    box.classList.remove("over");
    if (event.dataTransfer.types.includes("Files")) use(event.dataTransfer.files[0]);
  });
  box.append(drop, picker);
  if (!photo.photo) return box;

  const chip = element("button", "Black circle", "chip");
  chip.type = "button";
  chip.draggable = true;
  chip.addEventListener("dragstart", event => event.dataTransfer.setData("text/plain", "circle"));

  const stage = element("div", "", "stage");
  const image = element("img", "");
  image.src = photo.photo;
  image.alt = "Your photo";
  image.draggable = false;
  const circle = element("div", "", "circle");
  const handle = element("div", "", "handle");
  circle.append(handle);
  stage.append(image, circle);

  // The circle is positioned in percentages, so it stays put at any screen size.
  function place() {
    const face = photo.face;
    circle.hidden = !face;
    if (!face || !image.naturalWidth) return;
    const ratio = image.naturalWidth / image.naturalHeight;
    circle.style.width = `${200 * face.r}%`;
    circle.style.left = `${100 * (face.x - face.r)}%`;
    circle.style.top = `${100 * (face.y - face.r * ratio)}%`;
  }
  image.addEventListener("load", place);
  place();

  const point = event => {
    const rect = image.getBoundingClientRect();
    return { x: (event.clientX - rect.left) / rect.width, y: (event.clientY - rect.top) / rect.height, rect };
  };
  function addCircle(x, y) {
    photo.face = { x: round3(limit(x, 0, 1)), y: round3(limit(y, 0, 1)), r: photo.face?.r ?? 0.15 };
    place();
    save();
  }
  chip.addEventListener("click", () => addCircle(0.5, 0.4));
  stage.addEventListener("dragover", event => event.preventDefault());
  stage.addEventListener("drop", event => {
    if (event.dataTransfer.getData("text/plain") !== "circle") return;
    const p = point(event);
    addCircle(p.x, p.y);
  });

  let action = null;
  circle.addEventListener("pointerdown", event => {
    event.preventDefault();
    const p = point(event);
    action = { resize: event.target === handle, dx: photo.face.x - p.x, dy: photo.face.y - p.y };
    circle.setPointerCapture(event.pointerId);
  });
  circle.addEventListener("pointermove", event => {
    if (!action) return;
    const p = point(event);
    const face = photo.face;
    if (action.resize) {
      const distance = Math.hypot((p.x - face.x) * p.rect.width, (p.y - face.y) * p.rect.height);
      face.r = round3(limit(distance / p.rect.width, 0.02, 0.75));
    } else {
      face.x = round3(limit(p.x + action.dx, 0, 1));
      face.y = round3(limit(p.y + action.dy, 0, 1));
    }
    place();
  });
  const stop = () => { if (action) { action = null; save(); } };
  circle.addEventListener("pointerup", stop);
  circle.addEventListener("pointercancel", stop);

  box.append(chip, stage);
  return box;
}

function drawPhotos() {
  $("photos").replaceChildren(...day.photos.map((photo, n) => {
    const card = element("section", "", "card");
    const setName = v => { photo.answer = v; save(); };
    const nameField = field("Actress's name", "text", photo.answer, setName);
    attachSuggestions(nameField.querySelector("input"), () => names, setName);
    card.append(
      element("h2", `Photo ${n + 1}`),
      photoTools(photo),
      nameField,
      field("Also accept (one per line, e.g. last name or a nickname)", "lines", photo.alternates, v => { photo.alternates = v; save(); }),
    );
    return card;
  }));
}

// Shows the draft for a date, or else what's already published for it, or else empty boxes.
async function openDate(date) {
  if (Number.isNaN(dayNumber(date))) return;
  $("date").value = date;
  let draft;
  try { draft = await loadDraft(date); } catch {}
  const published = await loadDayFile(date);
  if ($("date").value !== date) return; // they've already picked another
  day = draft || published || emptyDay(date);
  $("dateNote").textContent = published
    ? "Photos are already published for this date. Publishing again replaces them."
    : "Nothing published for this date yet.";
  drawPhotos();
}

// A tidy copy of the day, or null if something is missing.
function checkedDay() {
  const clean = {
    date: day.date,
    photos: day.photos.map(p => ({ ...p, answer: p.answer.trim(), alternates: (p.alternates || []).map(s => s.trim()).filter(Boolean) })),
  };
  const problems = dayProblems(clean);
  if (problems.length) showStatus("Fix first: " + problems.join(" "), "bad");
  return problems.length ? null : clean;
}

function checkedSettings() {
  const problems = settingProblems(settings);
  if (problems.length) showStatus("Fix first: " + problems.join(" "), "bad");
  return problems.length ? null : settings;
}

const dayFileText = clean => `window.GAME_DAY = ${JSON.stringify(clean)};\n`;
const settingsFileText = clean =>
  "// Game settings. Each day's photos live in the \"days\" folder. Use editor.html to change both.\n\n" +
  `window.GAME_CONTENT = ${JSON.stringify({ settings: clean }, null, 2)};\n`;

function download(name, text) {
  const link = document.createElement("a");
  link.href = URL.createObjectURL(new Blob([text], { type: "text/javascript" }));
  link.download = name;
  link.click();
  setTimeout(() => URL.revokeObjectURL(link.href), 1000);
}

// ---------- Publishing to GitHub ----------

const toBase64 = text => new Promise(resolve => {
  const reader = new FileReader();
  reader.onload = () => resolve(reader.result.split(",")[1]);
  reader.readAsDataURL(new Blob([text]));
});

function publishDetails() {
  const [owner, repo, token] = ["owner", "repo", "token"].map(id => $(id).value.trim());
  return owner && repo && token ? { owner, repo, token } : null;
}

// Adds or replaces one file in the repository.
async function putFile(path, text, { owner, repo, token }) {
  const url = `https://api.github.com/repos/${encodeURIComponent(owner)}/${encodeURIComponent(repo)}/contents/${path}`;
  const headers = { Authorization: `Bearer ${token}`, Accept: "application/vnd.github+json" };
  const fail = status => new Error(
    status === 401 ? "GitHub didn't accept the access token. It may have expired." :
    status === 403 ? "The token isn't allowed to write. It needs Contents: Read and write." :
    status === 404 ? "Repository not found. Check the username, repository name and token access." :
    `GitHub answered with error ${status}. Try again in a minute.`);
  // GitHub needs the old file's id in order to replace it.
  const old = await fetch(url, { headers, cache: "no-store" });
  if (!old.ok && old.status !== 404) throw fail(old.status);
  const sha = old.ok ? (await old.json()).sha : undefined;
  const response = await fetch(url, {
    method: "PUT",
    headers,
    body: JSON.stringify({ message: `Update ${path}`, content: await toBase64(text), sha }),
  });
  if (!response.ok) throw fail(response.status);
}

async function publish(path, text, button) {
  const details = publishDetails();
  if (!details) return showStatus('Fill in "Publishing setup" first. Or use the save button and upload the file yourself.', "bad");
  button.disabled = true;
  showStatus("Publishing…");
  try {
    await putFile(path, text, details);
    showStatus("Published. It usually shows on your site within a couple of minutes.", "good");
  } catch (error) {
    showStatus(error instanceof TypeError ? "Couldn't reach GitHub. Check your internet connection." : error.message, "bad");
  }
  button.disabled = false;
}

$("publishBtn").addEventListener("click", () => {
  const clean = checkedDay();
  if (clean) publish(`days/${clean.date}.js`, dayFileText(clean), $("publishBtn"));
});
$("fileBtn").addEventListener("click", () => {
  const clean = checkedDay();
  if (!clean) return;
  download(`${clean.date}.js`, dayFileText(clean));
  showStatus(`Saved ${clean.date}.js. Put it in the game's "days" folder.`, "good");
});
$("testBtn").addEventListener("click", async () => {
  const clean = checkedDay();
  if (clean && await keep(clean.date, clean)) location.href = `index.html?draft=${clean.date}`;
});
$("publishSettingsBtn").addEventListener("click", () => {
  const clean = checkedSettings();
  if (clean) publish("content.js", settingsFileText(clean), $("publishSettingsBtn"));
});
$("settingsFileBtn").addEventListener("click", () => {
  const clean = checkedSettings();
  if (clean) download("content.js", settingsFileText(clean));
});
$("date").addEventListener("change", () => openDate($("date").value));

for (const id of ["owner", "repo", "token"]) {
  $(id).addEventListener("input", () => {
    try {
      localStorage.setItem(PUBLISH_KEY, JSON.stringify({ owner: $("owner").value, repo: $("repo").value, token: $("token").value }));
    } catch {}
  });
}

// ---------- Actress name list ----------

// Actresses (film, TV or general) with a Wikipedia-style page in at least this many places.
// Lower it for more, lesser-known names; the list gets bigger.
const MIN_FAME = 8;
const NAME_QUERY = `PREFIX wd: <http://www.wikidata.org/entity/>
PREFIX wdt: <http://www.wikidata.org/prop/direct/>
PREFIX wikibase: <http://wikiba.se/ontology#>
PREFIX rdfs: <http://www.w3.org/2000/01/rdf-schema#>
SELECT ?p (SAMPLE(?label) AS ?name) (MAX(?links) AS ?fame) WHERE {
  VALUES ?job { wd:Q33999 wd:Q10800557 wd:Q10798782 }
  VALUES ?gender { wd:Q6581072 wd:Q1052281 }
  ?p wdt:P106 ?job; wdt:P21 ?gender; wikibase:sitelinks ?links.
  FILTER(?links >= ${MIN_FAME})
  ?p rdfs:label ?label. FILTER(LANG(?label) = "en" || LANG(?label) = "mul")
} GROUP BY ?p`;
// Wikidata is moving to a new server; the old address is the backup.
const NAME_SERVERS = ["https://query-next.wikidata.org/sparql", "https://query.wikidata.org/sparql"];

async function fetchNames() {
  for (const server of NAME_SERVERS) {
    try {
      const response = await fetch(`${server}?format=json&query=${encodeURIComponent(NAME_QUERY)}`,
        { headers: { Accept: "application/sparql-results+json" } });
      if (!response.ok) continue;
      const rows = (await response.json()).results.bindings;
      rows.sort((a, b) => b.fame.value - a.fame.value);
      const list = [...new Set(rows.map(row => row.name.value))];
      if (list.length > 1000) return list;
    } catch {}
  }
  return null;
}

$("namesBtn").addEventListener("click", async () => {
  const say = (message, tone) => { $("namesStatus").textContent = message; $("namesStatus").className = tone || "muted"; };
  $("namesBtn").disabled = true;
  say("Getting names… this can take a minute.");
  const list = await fetchNames();
  $("namesBtn").disabled = false;
  if (!list) return say("Couldn't get the names from Wikidata. Try again later.", "bad");
  names = prepareNames(list);
  try { await saveDraft("names", list); } catch {}
  const text = `window.ACTRESS_NAMES = ${JSON.stringify(list)};\n`;
  const details = publishDetails();
  if (!details) {
    download("names.js", text);
    return say(`Got ${list.length} names and saved names.js. Put it in the game folder.`, "good");
  }
  try {
    await putFile("names.js", text, details);
    say(`Got ${list.length} names and published them.`, "good");
  } catch (error) {
    say(error.message, "bad");
  }
});

// Stops a photo dropped outside a box from replacing the whole page.
for (const type of ["dragover", "drop"]) window.addEventListener(type, event => event.preventDefault());

// Photos added with the earlier version of this editor are moved to their dates.
async function bringOverOldDraft() {
  const old = await loadDraft("content");
  if (!old) return;
  const first = dayNumber(old.settings?.startDate);
  for (const [i, oldDay] of (old.days || []).entries()) {
    if (Number.isNaN(first) || !oldDay.photos.some(p => p.photo)) continue;
    const date = dateText(first + i);
    if (!await loadDraft(date)) await saveDraft(date, { date, photos: oldDay.photos });
  }
  await clearDraft("content");
}

(async () => {
  let draftSettings;
  try {
    await bringOverOldDraft();
    draftSettings = await loadDraft("settings");
  } catch {}
  settings = draftSettings || structuredClone(window.GAME_CONTENT?.settings || {});
  if (settings.title === "Unmasked") settings.title = "Unveiled"; // saved before the rename
  $("settings").replaceChildren(...SETTING_FIELDS.map(([key, label, type]) =>
    field(label, type, settings[key], v => { settings[key] = v; keep("settings", settings); })));

  try {
    const stored = JSON.parse(localStorage.getItem(PUBLISH_KEY)) || {};
    for (const id of ["owner", "repo", "token"]) $(id).value = stored[id] || "";
  } catch {}
  // On a GitHub site the address already says who and which repository.
  if (location.hostname.endsWith(".github.io")) {
    $("owner").value ||= location.hostname.split(".")[0];
    $("repo").value ||= location.pathname.split("/")[1] || location.hostname;
  }

  loadDraft("names").catch(() => null).then(async saved => {
    const list = saved || await loadNameFile();
    names = prepareNames(list);
    if (list.length) $("namesStatus").textContent = `${list.length} names ready.`;
  });

  // Start on today, or on the next date that has nothing published.
  const asked = new URLSearchParams(location.search).get("date");
  let next = todayNumber();
  while (!asked && next < todayNumber() + 30 && await loadDayFile(dateText(next))) next++;
  await openDate(asked || dateText(next));
})();
