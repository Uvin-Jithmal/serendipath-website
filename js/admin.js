/* ==========================================================================
   SerendiPath — admin page
   Reads the site's HTML files from GitHub, turns their texts, links and photos
   into a form, and publishes the edited files back as one commit.
   There is no server: the visitor's own GitHub access key is what allows saving.
   ========================================================================== */
"use strict";

const REPO = "Uvin-Jithmal/serendipath-website";
const BRANCH = "main";
const PAGES = {
  "index.html": "Home", "destinations.html": "Destinations", "experiences.html": "Experiences",
  "about.html": "About Us", "tour-reports.html": "Tour Reports", "guest-stories.html": "Guest Stories",
  "contact.html": "Contact Us", "credits.html": "Photo credits", "404.html": "Page not found"
};
const SETTINGS = "settings";

/* Parts of a page that can be added, moved and deleted: [container, its items, heading, one item] */
const LISTS = [
  [".hero-slides", ":scope > img", "Slideshow photos", "photo"],
  [".report-list", ":scope > .report", "Tour reports", "tour report"],
  [".team-grid", ":scope > .person", "Naturalists", "naturalist"],
  ["div[data-group]", ":scope > .trip", "Journeys", "journey"],
  [".thumbs", ":scope > button", "Photos", "photo"],
  [".itinerary", ":scope > li", "Itinerary", "day"],
  [".carousel-track", ":scope > .expedition", "Featured expeditions", "expedition"],
  [".species-grid", ":scope > .species-card", "Species cards", "species"],
  [".masonry", ":scope > figure", "Photos", "photo"],
  [".photo-strip", ":scope > img", "Photos", "photo"],
  [".dest-options", ":scope > .pick", "Choices", "choice"],
  [".stats", ":scope > .stat", "Numbers", "number"],
  [".credits-table tbody", ":scope > tr", "Credits", "credit"],
  [".grid:not(.steps)", ":scope > *", "Cards", "card"]
];

const $ = (s, c = document) => c.querySelector(s);
const $$ = (s, c = document) => Array.from(c.querySelectorAll(s));
const make = (tag, props = {}, ...kids) => { const n = Object.assign(document.createElement(tag), props); n.append(...kids); return n; };
const words = s => s.replace(/\s+/g, " ").trim();

/* ---------- GitHub ---------- */
const KEY = "serendipath-admin-key";
let token = "";
async function api(path, body, method) {
  const res = await fetch(`https://api.github.com/repos/${REPO}/${path}`, {
    method: method || (body ? "POST" : "GET"), cache: "no-store",
    headers: { Authorization: `Bearer ${token}`, Accept: "application/vnd.github+json" },
    body: body && JSON.stringify(body)
  }).catch(() => { throw new Error("Could not reach GitHub. Check your internet connection and try again."); });
  if (res.ok) return res.json();
  if (res.status === 401) throw new Error("GitHub did not accept this access key. It may have expired or been copied incompletely.");
  if (res.status === 403 || res.status === 404) throw new Error("This access key cannot edit the website. Check that it covers this repository with Contents set to Read and write.");
  const err = new Error(`GitHub answered with an error (${res.status}). Please try again in a minute.`);
  err.status = res.status;
  throw err;
}
const headSha = async () => (await api(`git/ref/heads/${BRANCH}`)).object.sha;
const treeAt = async sha => {
  const { tree } = await api(`git/trees/${sha}?recursive=1`);
  return Object.fromEntries(tree.filter(f => f.type === "blob").map(f => [f.path, f.sha]));
};
const readBlob = async sha => {
  const { content } = await api(`git/blobs/${sha}`);
  return new TextDecoder().decode(Uint8Array.from(atob(content.replace(/\s/g, "")), c => c.charCodeAt(0)));
};
const base64 = blob => new Promise((ok, no) => {
  const r = new FileReader();
  r.onload = () => ok(r.result.split(",")[1]); r.onerror = no; r.readAsDataURL(blob);
});

/* ---------- State ---------- */
let files = {};            // path -> sha, as last read from GitHub
const docs = {};           // page -> parsed document being edited
const saved = {};          // page -> its text when loaded or last published
const uploads = new Map(); // new file path -> { blob, url }
let undoStack = [];
let current = "";

const parse = text => new DOMParser().parseFromString(text, "text/html");
const print = doc => `<!DOCTYPE html>\n${doc.documentElement.outerHTML}\n`;
const changedPages = () => Object.keys(docs).filter(p => print(docs[p]) !== saved[p]);

function remember() {
  const snap = Object.fromEntries(Object.keys(docs).map(p => [p, print(docs[p])]));
  const last = undoStack[undoStack.length - 1];
  if (last && Object.keys(snap).every(p => snap[p] === last[p])) return;
  undoStack.push(snap);
  if (undoStack.length > 40) undoStack.shift();
}
function changed() {
  if (docs[current]) tidy(docs[current]);
  drawPreview();
  const n = changedPages().length;
  $("#state").textContent = n ? `Unpublished changes on ${n} page${n > 1 ? "s" : ""}` : "Everything is published";
  $("#publish").disabled = !n;
  $("#undo").disabled = !undoStack.length;
}
const act = fn => { remember(); fn(); drawForm(); changed(); };

/* Keep the parts of a page that depend on each other in step */
function tidy(doc) {
  $$(".hero-slides", doc).forEach(box => $$("img", box).forEach((img, i) => {
    img.classList.toggle("active", i === 0);
    if (!img.classList.length) img.removeAttribute("class");
  }));
  $$(".trip-media", doc).forEach(media => {
    const buttons = $$(".thumbs > button", media), main = $(".main", media), credit = $(".photo-credit", media);
    buttons.forEach((b, i) => {
      if (i === 0) b.setAttribute("aria-current", "true"); else b.removeAttribute("aria-current");
      b.setAttribute("aria-label", `Show photo ${i + 1}`);
    });
    const first = buttons[0];
    if (!first) return;
    main.setAttribute("src", first.dataset.src);
    main.setAttribute("alt", first.dataset.alt || "");
    credit.innerHTML = first.dataset.credit || "";
    credit.hidden = !first.dataset.credit;
  });
  $$(".trip", doc).forEach(trip => {
    const name = words($("h3", trip)?.textContent || "");
    $$('a[href^="contact.html?trip="]', trip).forEach(a => a.setAttribute("href", `contact.html?trip=${encodeURIComponent(name)}#enquiry`));
  });
  $$(".report details", doc).forEach(d => { d.hidden = !$(".story", d).children.length && !$("figure", d); });
}

/* The enquiry form offers the same journeys as the Destinations page */
const tripNames = doc => $$(".trip", doc).map(t => ({ name: words($("h3", t)?.textContent || ""), custom: t.id === "custom" })).filter(t => t.name);
function syncChoices() {
  const before = tripNames(parse(saved["destinations.html"])), now = tripNames(docs["destinations.html"]);
  const box = $(".dest-options", docs["contact.html"]);
  if (!box) return;
  const find = name => $$(".pick", box).find(l => $("input", l).value === name);
  const customBox = () => $("[data-custom]", box)?.closest(".pick");
  const setName = (label, name) => { $("input", label).setAttribute("value", name); $("span", label).textContent = name; };
  const gone = before.filter(t => !t.custom && !now.some(n => n.name === t.name));
  const added = now.filter(t => !t.custom && !before.some(b => b.name === t.name));
  added.forEach(t => {
    if (find(t.name)) return;
    const old = gone.shift(), label = old && find(old.name);
    if (label) return setName(label, t.name);
    const model = $(".pick", box);
    if (!model) return;
    const copy = model.cloneNode(true);
    $("input", copy).removeAttribute("data-custom");
    setName(copy, t.name);
    box.insertBefore(copy, customBox() || null);
  });
  gone.forEach(t => find(t.name)?.remove());
  const custom = now.find(t => t.custom), customWas = before.find(t => t.custom);
  if (custom && customBox() && custom.name !== customWas?.name) setName(customBox(), custom.name);
}

/* ---------- Photos and files ---------- */
const siteUrl = path => new URL(path.replace(/^\//, ""), new URL(".", location.href)).href;
const rawUrl = path => `https://raw.githubusercontent.com/${REPO}/${BRANCH}/${path.replace(/^\//, "")}`;
const shown = path => uploads.get(path.replace(/^\//, ""))?.url || siteUrl(path);
/* A photo published a moment ago may not be on the public site yet, so fall back to the repository */
function withFallback(img, path) {
  img.addEventListener("error", () => { if (path) img.src = rawUrl(path); }, { once: true });
  return img;
}
const chooseFile = accept => new Promise(ok => {
  const input = $("#file");
  input.value = ""; input.accept = accept;
  input.onchange = () => ok(input.files[0]);
  input.oncancel = () => ok(null);
  input.click();
});
const newPath = (folder, name, ext) => {
  const slug = name.replace(/\.[^.]*$/, "").toLowerCase().replace(/[^a-z0-9]+/g, "-").replace(/^-|-$/g, "").slice(0, 50) || "file";
  return `${folder}/${slug}-${Date.now().toString(36)}.${ext}`;
};
const addUpload = (path, blob) => { uploads.set(path, { blob, url: URL.createObjectURL(blob) }); return path; };

async function uploadPhoto({ max = 1800, png = false } = {}) {
  const file = await chooseFile("image/*");
  if (!file) return null;
  let bmp;
  try { bmp = await createImageBitmap(file); }
  catch { throw new Error("This photo could not be opened. Please save it as a JPG or PNG and try again."); }
  const scale = Math.min(1, max / Math.max(bmp.width, bmp.height));
  const canvas = make("canvas", { width: Math.round(bmp.width * scale), height: Math.round(bmp.height * scale) });
  const ctx = canvas.getContext("2d");
  if (!png) { ctx.fillStyle = "#fff"; ctx.fillRect(0, 0, canvas.width, canvas.height); }
  ctx.drawImage(bmp, 0, 0, canvas.width, canvas.height);
  const blob = await new Promise(ok => canvas.toBlob(ok, png ? "image/png" : "image/jpeg", 0.85));
  return addUpload(newPath("images/uploads", file.name, png ? "png" : "jpg"), blob);
}
async function uploadPdf() {
  const file = await chooseFile("application/pdf");
  if (!file) return null;
  if (file.type !== "application/pdf") throw new Error("Please choose a PDF file.");
  if (file.size > 20e6) throw new Error("This PDF is larger than 20 MB. Please make it smaller first.");
  return addUpload(newPath("files", file.name, "pdf"), file);
}
function pickPhoto() {
  const dialog = $("#picker"), grid = $("#picker-grid");
  const paths = [...uploads.keys(), ...Object.keys(files)].filter((p, i, all) =>
    /^images\/(?!brand\/).+\.(jpe?g|png|webp)$/i.test(p) && all.indexOf(p) === i);
  return new Promise(ok => {
    let choice = null;
    grid.replaceChildren(...paths.map(p => {
      const b = make("button", { type: "button", title: p }, withFallback(make("img", { src: shown(p), alt: p.split("/").pop(), loading: "lazy" }), p));
      b.onclick = () => { choice = p; dialog.close(); };
      return b;
    }));
    dialog.onclose = () => ok(choice);
    dialog.showModal();
  });
}

/* ---------- Turning a page into a form ---------- */
let controls = new Map(); // node in the page -> its control in the form
let ids = 0;

function textField(label, get, set, node, { hint, multi = true } = {}) {
  const id = `f${++ids}`;
  const input = multi ? make("textarea", { id, rows: 1 }) : make("input", { id, type: "text" });
  input.value = get();
  input.addEventListener("focus", remember);
  input.addEventListener("input", () => { set(input.value); changed(); });
  if (node) controls.set(node, input);
  const box = make("div", { className: "f" }, make("label", { htmlFor: id, textContent: label }), input);
  if (hint) box.append(make("small", { textContent: hint }));
  return box;
}

const LABELS = [[".eyebrow", "Small heading"], ["h1", "Main heading"], ["h2", "Heading"], ["h3", "Title"], ["h4", "Title"], [".lead", "Intro text"],
  [".badge, .days, .tag, .endemic", "Label on the photo"], [".habitat", "Small heading"], [".founder-roles", "Role"], [".latin", "Second name"], [".cat", "Group"],
  [".btn", "Button text"], [".link-arrow, .link-arrow *", "Link text"], ["a", "Link text"], ["summary", "Label"], ["label, label *, legend, legend *", "Form label"], [".itinerary strong", "Day and title"], ["figcaption", "Caption"]];
const labelFor = el => el.dataset.field || LABELS.find(([s]) => el.matches(s))?.[1] || "Text";

const getLines = el => Array.from(el.childNodes, n => n.nodeName === "BR" ? "\n" : n.textContent.replace(/\s+/g, " ")).join("").replace(/ *\n */g, "\n").trim();
const setLines = (el, text) => {
  const doc = el.ownerDocument;
  el.replaceChildren(...text.split("\n").flatMap((line, i) => [...(i ? [doc.createElement("br")] : []), ...(line ? [doc.createTextNode(line)] : [])]));
};

const safeLink = url => {
  const u = url.trim();
  if (/^(https?:|mailto:|tel:|#|\/)/i.test(u) || !/^[^/?#]*:/.test(u)) return u;
  return null;
};
function linkField(a) {
  if (a.dataset.wa !== undefined) return textField("WhatsApp message it starts with", () => a.dataset.wa, v => { a.dataset.wa = v; });
  const href = a.getAttribute("href") || "";
  if (/^(mailto:|tel:|https:\/\/wa\.me)/.test(href)) return make("small", { textContent: "Change this under Contact details, menu & footer." });
  if (/^contact\.html\?trip=/.test(href)) return "";
  const box = textField("Link goes to", () => a.getAttribute("href") || "", v => { const u = safeLink(v); if (u !== null) a.setAttribute("href", u); }, null,
    { multi: false, hint: "A page such as contact.html, or a full address starting with https://" });
  box.classList.add("link-label");
  return box;
}

function imageField(img, { label = "Photo", max, png, apply } = {}) {
  const thumb = img.closest(".thumbs > button");
  const get = () => img.getAttribute("src") || "";
  const set = path => act(() => {
    if (apply) return apply(path);
    img.setAttribute("src", (get().startsWith("/") ? "/" : "") + path);
    if (thumb) { thumb.dataset.src = path; thumb.dataset.credit = ""; }
  });
  const run = async job => { try { const p = await job(); if (p) set(p); } catch (e) { say(e.message, true); } };
  const pic = withFallback(make("img", { alt: "" }), get());
  if (get()) pic.src = shown(get());
  const upload = make("button", { type: "button", textContent: "Upload photo", onclick: () => run(() => uploadPhoto({ max, png })) });
  const pick = make("button", { type: "button", textContent: "Choose from site", onclick: () => run(pickPhoto) });
  const side = make("div", { className: "f" }, make("div", { className: "tools" }, upload, ...(png ? [] : [pick])));
  if (/species\/|destinations\//.test(get())) side.append(make("small", { textContent: "If you replace this photo, also update its credit on this page and under Photo credits." }));
  if (!png) side.append(textField("Description of the photo", () => (thumb ? thumb.dataset.alt : img.getAttribute("alt")) || "",
    v => { if (thumb) thumb.dataset.alt = v; else img.setAttribute("alt", v); }, null, { multi: false }));
  controls.set(img, upload);
  return make("div", { className: "f" }, make("span", { className: "cap", textContent: label }), make("div", { className: "photo" }, pic, side));
}

function fileField(a) {
  const has = a.getAttribute("href");
  const upload = make("button", { type: "button", textContent: has ? "Replace PDF" : "Upload PDF", onclick: async () => {
    try { const p = await uploadPdf(); if (p) act(() => { a.setAttribute("href", p); a.hidden = false; }); } catch (e) { say(e.message, true); }
  } });
  const remove = make("button", { type: "button", className: "danger", textContent: "Remove", onclick: () => act(() => { a.setAttribute("href", ""); a.hidden = true; }) });
  return make("div", { className: "f" }, make("span", { className: "cap", textContent: `${a.dataset.file} (optional)` }),
    make("div", { className: "tools" }, upload, ...(has ? [remove] : [])), ...(has ? [textField("Button text", () => getLines(a), v => setLines(a, v), a)] : []));
}

function storyField(el) {
  return textField(el.dataset.story, () => $$("p", el).map(getLines).join("\n\n"), v => {
    el.replaceChildren(...v.split(/\n\s*\n/).map(t => t.trim()).filter(Boolean).map(t => { const p = el.ownerDocument.createElement("p"); setLines(p, t); return p; }));
  }, el, { hint: "Leave an empty line between paragraphs." });
}

const SKIP = "svg, script, style, template, option, select, .cover, .carousel-nav, .photo-credit, .sr-only, .form-status, [aria-hidden='true']";
const TEXT_TAGS = "h1, h2, h3, h4, p, li, strong, small, span, figcaption, .eyebrow";

/* Walks the page and returns the controls for everything a person can edit under this node */
function scan(node, topLevel = false) {
  if (node.nodeType === Node.TEXT_NODE) {
    if (!/[\p{L}\p{N}]/u.test(node.data)) return [];
    const el = node.parentElement, [, lead, , tail] = node.data.match(/^(\s*)([\s\S]*?)(\s*)$/);
    return [textField(labelFor(el), () => words(node.data), v => { node.data = lead + v + tail; }, node)];
  }
  if (node.nodeType !== Node.ELEMENT_NODE || node.matches(SKIP)) return [];
  const el = node;
  if (el.matches("img")) return el.matches(".trip-media .main") ? [] : [imageField(el, { label: el.matches(".ours") ? "Second photo (your own)" : "Photo" })];
  if (el.matches("input, textarea")) return el.matches("[type='checkbox']") ? [] : [textField("Example text in the box", () => el.getAttribute("placeholder") || "", v => el.setAttribute("placeholder", v), null, { multi: false })];
  if (el.dataset.story) return [storyField(el)];
  if (el.dataset.file) return [fileField(el)];
  if (el.matches(".pick")) {
    const span = $("span", el), box = $("input", el);
    return [textField("Choice", () => words(span.textContent), v => { span.textContent = v; box.setAttribute("value", v); }, span, { multi: false })];
  }
  const list = !topLevel && LISTS.find(([s]) => el.matches(s));
  if (list) return listControl(el, list);

  const out = [];
  const plain = Array.from(el.children).every(c => c.matches("br"));
  if (plain && (words(el.textContent) || el.matches(TEXT_TAGS))) {
    if (!words(el.textContent) || /[\p{L}\p{N}]/u.test(el.textContent)) {
      const field = textField(labelFor(el), () => getLines(el), v => setLines(el, v), el);
      if (el.matches("p:not([class])")) field.append(make("div", { className: "tools" }, make("button", { type: "button", textContent: "Add a paragraph below", onclick: () => act(() => {
        const p = el.ownerDocument.createElement("p"); p.textContent = "New paragraph"; el.after(p);
      }) })));
      out.push(field);
    }
  } else el.childNodes.forEach(n => out.push(...scan(n)));
  if (el.matches("a") && out.length) out.push(linkField(el));
  return out.filter(Boolean);
}

const openItems = new WeakSet();
function listControl(box, [, itemSel, title, one]) {
  const items = $$(itemSel, box);
  const out = [];
  Array.from(box.children).filter(c => !items.includes(c)).forEach(c => out.push(...scan(c)));
  const wrap = make("div", { className: "list" }, make("h3", { textContent: title }));
  const itemSelf = it => it.matches("img, .pick") ? scan(it) : scan(it, true);
  items.forEach((it, i) => {
    const name = words($("h3, h4, strong", it)?.textContent || (it.matches(".pick") ? it.textContent : "") || it.dataset.alt || it.getAttribute("alt") || $("img", it)?.alt || "");
    const move = (label, off) => make("button", { type: "button", textContent: label, disabled: !items[i + off], onclick: () => act(() => off < 0 ? items[i - 1].before(it) : items[i + 1].after(it)) });
    const tools = make("div", { className: "tools" }, move("Move up", -1), move("Move down", 1),
      make("button", { type: "button", className: "danger", textContent: "Delete", onclick: () => act(() => it.remove()) }));
    if (it.matches(".thumbs > button") && items.length === 1) tools.lastChild.disabled = true;
    const d = make("details", { className: "item", open: openItems.has(it) }, make("summary", { textContent: name || `New ${one}` }), make("div", { className: "inner" }, ...itemSelf(it), tools));
    d.addEventListener("toggle", () => d.open ? openItems.add(it) : openItems.delete(it));
    wrap.append(d);
  });
  const template = $(":scope > template", box), model = template?.content.firstElementChild || items[items.length - 1];
  if (model || box.matches(".masonry")) wrap.append(make("div", { className: "tools" }, make("button", { type: "button", textContent: `Add ${/^[aeiou]/.test(one) ? "an" : "a"} ${one}`, onclick: () => {
    const add = src => act(() => {
      const it = newItem(box, model, one, !!template, src);
      openItems.add(it);
      const anchor = items[0];
      // Newest tour report goes first; everything else is added at the end
      if (box.matches(".report-list") && anchor) anchor.before(it);
      else if (items.length) items[items.length - 1].after(it); else box.append(it);
    });
    if (one !== "photo") return add();
    uploadPhoto().then(p => p && add(p)).catch(e => say(e.message, true));
  } })));
  return [...out, wrap];
}


function newItem(box, model, one, fromTemplate, src) {
  const doc = box.ownerDocument;
  const it = model ? doc.importNode(model, true) : doc.createElement("figure");
  if (!model) it.append(doc.createElement("img"));
  const id = `${one.replace(/\W+/g, "-")}-${Date.now().toString(36)}`;
  if (it.id || one === "tour report") it.id = id;
  if (one === "photo") {
    const img = it.matches("img") ? it : $("img", it);
    img.setAttribute("src", src); img.setAttribute("alt", ""); img.setAttribute("loading", "lazy"); img.removeAttribute("fetchpriority");
    if (it.matches("button")) Object.assign(it.dataset, { src, alt: "", credit: "" });
  } else if (!fromTemplate) {
    const heading = $("h3, h4, strong, span", it);
    if (heading) heading.textContent = `New ${one}`;
    if (it.matches(".pick")) { $("input", it).setAttribute("value", `New ${one}`); $("input", it).removeAttribute("data-custom"); }
    if (one === "journey") {
      const title = "New journey";
      $$("[data-wa]", it).forEach(a => { a.dataset.wa = `Hello SerendiPath! I'm interested in the ${title} journey. Could you share more details?`; });
      $$(".thumbs > button ~ button", it).forEach(b => b.remove());
    }
  }
  return it;
}

function block(title, kids, open = false, key) {
  const d = make("details", { className: "block", open }, make("summary", { textContent: title }), make("div", { className: "inner" }, ...kids));
  if (key) { d.open = openItems.has(key); d.addEventListener("toggle", () => d.open ? openItems.add(key) : openItems.delete(key)); }
  return d;
}

function pageForm(doc) {
  const out = $$("main > section", doc).map((s, i) => {
    const title = words($("h1, h2, .eyebrow", s)?.textContent || "Section");
    const hide = make("input", { type: "checkbox", checked: s.hidden, onchange: () => { remember(); s.hidden = hide.checked; changed(); } });
    return block(title, [...scan(s, true), ...(i ? [make("label", { className: "hide" }, hide, "Hide this section on the website")] : [])], false, s);
  });
  const meta = (names, v) => names.forEach(n => $(`meta[${n}]`, doc)?.setAttribute("content", v));
  out.push(block("Google and sharing", [
    textField("Page title", () => doc.title, v => { $("title", doc).textContent = v; meta(['property="og:title"'], v); }, null, { multi: false, hint: "Shown in the browser tab and in Google results." }),
    textField("Page description", () => $('meta[name="description"]', doc)?.content || "", v => meta(['name="description"', 'property="og:description"'], v), null, { hint: "One or two sentences for Google results and shared links." })
  ], false, doc));
  return out;
}

/* Contact details, menu and footer are repeated on every page, so each edit is applied to all of them */
function settingsForm() {
  const all = Object.values(docs), home = docs["index.html"];
  const each = (sel, fn) => all.forEach(d => $$(sel, d).forEach(fn));
  const foot = sel => $(`.site-footer ${sel}`, home);
  const shared = (label, sel, opt) => textField(label, () => getLines($(sel, home)), v => each(sel, el => setLines(el, v)), $(sel, home), opt);

  const email = () => foot('a[href^="mailto:"]')?.getAttribute("href").slice(7) || "";
  const setLink = (start, get, clean, text) => v => {
    const old = start + get(), next = start + clean(v);
    if (next === start) return;
    each("a", a => {
      if (a.getAttribute("href") !== old) return;
      a.setAttribute("href", next);
      if (text && words(a.textContent)) a.textContent = words(v);
    });
  };
  const digits = v => v.replace(/\D/g, "");
  const wa = () => foot('a[href^="https://wa.me/"]')?.getAttribute("href").slice(14) || "";
  const tel = () => foot('a[href^="tel:"]')?.getAttribute("href").slice(4) || "";
  const social = (name, label) => textField(label, () => foot(`a[data-social="${name}"]`).hidden ? "" : foot(`a[data-social="${name}"]`).getAttribute("href"), v => {
    let url = v.trim();
    if (url && !/^https?:\/\//i.test(url)) url = `https://${url}`;
    each(`a[data-social="${name}"]`, a => { a.setAttribute("href", url || "#"); a.hidden = !url; });
  }, null, { multi: false, hint: "Paste the page's address. The icon appears in the footer once this is filled in." });

  return [
    block("Contact details", [
      textField("Email", email, setLink("mailto:", email, v => v.trim(), true), null, { multi: false }),
      textField("Phone", () => words(foot('a[href^="tel:"]').textContent), setLink("tel:", tel, v => (v.trim()[0] === "+" ? "+" : "") + digits(v), true), null, { multi: false, hint: "With country code, for example +94 71 665 2294." }),
      textField("WhatsApp number", () => `+${wa()}`, setLink("https://wa.me/", wa, digits), null, { multi: false, hint: "With country code. Used by every WhatsApp button and both forms." }),
      shared("Address", ".site-footer address")
    ], true),
    block("Facebook and Instagram", [social("facebook", "Facebook page"), social("instagram", "Instagram account")], true),
    block("Menu names", $$(".nav-list a", home).map(a => {
      const page = a.getAttribute("href");
      return textField(PAGES[page] || page, () => words(a.textContent), v => ["", "/"].forEach(p => each(`.nav-list a[href="${p}${page}"], .site-footer ul a[href="${p}${page}"]`, x => { x.textContent = v; })), a, { multi: false });
    })),
    block("Logo, slogan and footer", [
      imageField($(".brand-badge img", home), { label: "Logo", max: 640, png: true, apply: path => all.forEach(d => $$(".brand-badge img", d).forEach(img => {
        img.setAttribute("src", (img.getAttribute("src").startsWith("/") ? "/" : "") + path); img.removeAttribute("width"); img.removeAttribute("height");
      })) }),
      shared("Slogan under the name", ".brand-name small"),
      shared("Menu button", ".nav-cta .btn"),
      shared("Footer name", ".site-footer .footer-brand h3"),
      shared("Footer slogan", ".site-footer .tagline"),
      shared("Footer text", ".site-footer .tagline + p")
    ])
  ];
}

function drawForm() {
  const form = $("#form"), top = form.scrollTop;
  controls = new Map();
  form.replaceChildren(...(current === SETTINGS ? settingsForm() : pageForm(docs[current])));
  form.scrollTop = top;
}

/* ---------- Preview: the page itself, without its scripts ---------- */
const frame = $("#preview");
const twins = new WeakMap(); // node in the preview -> node in the page
const previewDoc = () => docs[current === SETTINGS ? "index.html" : current];
function copyPart(sel) {
  const source = $(sel, previewDoc()), copy = frame.contentDocument.importNode(source, true);
  const pair = (a, b) => { twins.set(b, a); a.childNodes.forEach((n, i) => pair(n, b.childNodes[i])); };
  pair(source, copy);
  $$("img", copy).forEach(img => {
    const path = img.getAttribute("src") || "";
    if (!path) return;
    img.setAttribute("src", shown(path)); img.removeAttribute("loading"); withFallback(img, path);
  });
  $$("details", copy).forEach(d => { d.open = true; });
  return copy;
}
function drawPreview() {
  const d = frame.contentDocument;
  if (!d?.body?.dataset.ready) return;
  [".site-header", "main", ".site-footer"].forEach(sel => $(sel, d)?.replaceWith(copyPart(sel)));
}
function openPreview() {
  frame.onload = () => {
    const d = frame.contentDocument;
    if (!$("main", d)) return;
    d.body.dataset.ready = "1";
    d.addEventListener("click", e => {
      e.preventDefault();
      let n = e.target;
      if (n.matches(".cover")) n = $("h3", n.closest(".species-card"));
      const tries = [n, ...n.childNodes, ...n.querySelectorAll("*")];
      for (let p = n.parentElement; p; p = p.parentElement) tries.push(p);
      for (const t of tries) { const c = controls.get(twins.get(t)); if (c) return reveal(c); }
    });
    drawPreview(); fit();
  };
  frame.srcdoc = `<!DOCTYPE html><html class="no-js"><head><base href="${siteUrl("")}"><link rel="stylesheet" href="css/style.css?v=2">
    <style>*,*::before,*::after{animation:none!important;transition:none!important}.site-header{position:absolute}.hero{min-height:720px}.page-hero{min-height:480px!important}a,button,main *{cursor:pointer}</style></head>
    <body><header class="site-header"></header><main></main><footer class="site-footer"></footer></body></html>`;
}
function reveal(control) {
  document.body.classList.remove("show-preview");
  for (let p = control.parentElement; p; p = p.parentElement) if (p.matches("details")) p.open = true;
  control.scrollIntoView({ block: "center" }); control.focus({ preventScroll: true });
  const box = control.closest(".f"); box.classList.add("flash"); setTimeout(() => box.classList.remove("flash"), 1500);
}
function fit() {
  const { clientWidth: w, clientHeight: h } = frame.parentElement;
  if (!w) return;
  const width = w < 700 ? 400 : 1280, k = w / width;
  Object.assign(frame.style, { width: `${width}px`, height: `${h / k}px`, transform: `scale(${k})` });
}
addEventListener("resize", fit);

function openPage(page) {
  current = page;
  $("#page").value = page;
  drawForm(); $("#form").scrollTop = 0;
  openPreview(); changed();
}

/* ---------- Publishing ---------- */
function say(text, bad = false) {
  const n = $("#notice");
  n.textContent = text; n.hidden = !text; n.classList.toggle("bad", bad);
}

async function publish() {
  syncChoices();
  const pages = changedPages();
  if (!pages.length) return;
  const text = Object.fromEntries(pages.map(p => [p, print(docs[p])]));
  const all = Object.keys(docs).map(p => print(docs[p])).join("\n");
  const media = [...uploads.keys()].filter(p => !files[p] && all.includes(p));

  const parent = await headSha();
  const live = await treeAt(parent);
  const clash = pages.filter(p => live[p] !== files[p]);
  if (clash.length) throw new Error(`Not published: ${clash.map(p => PAGES[p]).join(", ")} was changed somewhere else since you signed in. Copy any long texts you wrote, reload this page and make your changes again.`);

  const tree = [];
  for (const path of [...pages, ...media]) {
    const content = await base64(pages.includes(path) ? new Blob([text[path]]) : uploads.get(path).blob);
    const { sha } = await api("git/blobs", { content, encoding: "base64" });
    tree.push({ path, mode: "100644", type: "blob", sha });
  }
  const base = await api(`git/commits/${parent}`);
  const next = await api("git/trees", { base_tree: base.tree.sha, tree });
  const commit = await api("git/commits", { message: `Update ${pages.map(p => PAGES[p]).join(", ")} from the admin page`, tree: next.sha, parents: [parent] });
  try { await api(`git/refs/heads/${BRANCH}`, { sha: commit.sha, force: false }, "PATCH"); }
  catch (e) { throw e.status === 422 ? new Error("The website was changed somewhere else at the same moment. Press Publish again.") : e; }

  files = { ...live, ...Object.fromEntries(tree.map(t => [t.path, t.sha])) };
  pages.forEach(p => { saved[p] = text[p]; });
}

$("#publish").onclick = async e => {
  const work = $(".work");
  e.target.disabled = true; work.inert = true; $("#undo").disabled = true; $("#page").disabled = true;
  $("#state").textContent = "Publishing…"; say("");
  try { await publish(); say("Published. Your changes appear on the website in a minute or two."); }
  catch (err) { say(err.message, true); }
  work.inert = false; $("#page").disabled = false;
  drawForm(); changed();
};
$("#undo").onclick = () => {
  const now = Object.fromEntries(Object.keys(docs).map(p => [p, print(docs[p])]));
  let snap = undoStack.pop();
  while (snap && Object.keys(now).every(p => now[p] === snap[p])) snap = undoStack.pop();
  if (!snap) return changed();
  Object.keys(snap).forEach(p => { if (snap[p] !== now[p]) docs[p] = parse(snap[p]); });
  drawForm(); changed();
};
$("#page").onchange = e => openPage(e.target.value);
$("#toggle-preview").onclick = () => { document.body.classList.toggle("show-preview"); fit(); };
$("#picker-close").onclick = () => $("#picker").close();
let leaving = false;
addEventListener("beforeunload", e => { if (!leaving && changedPages().length) e.preventDefault(); });
$("#sign-out").onclick = () => {
  if (changedPages().length && !$("#sign-out").dataset.sure) {
    $("#sign-out").dataset.sure = "1"; $("#sign-out").textContent = "Sign out without publishing";
    return say("You have changes that are not published yet. Publish them first, or press the button again to throw them away.", true);
  }
  leaving = true;
  sessionStorage.removeItem(KEY); localStorage.removeItem(KEY); location.reload();
};

/* ---------- Signing in ---------- */
async function signIn(key) {
  token = key;
  // Storing an unused scrap of text is the only way to learn whether the key may write
  await api("git/blobs", { content: "access check", encoding: "utf-8" });
  files = await treeAt(await headSha());
  await Promise.all(Object.keys(PAGES).filter(p => files[p]).map(async p => {
    docs[p] = parse(await readBlob(files[p]));
    tidy(docs[p]);
    saved[p] = print(docs[p]);
  }));
  $("#page").replaceChildren(...Object.keys(PAGES).filter(p => docs[p]).map(p => make("option", { value: p, textContent: PAGES[p] })),
    make("option", { value: SETTINGS, textContent: "Contact details, menu & footer" }));
  $("#login").hidden = true; $("#app").hidden = false;
  openPage("index.html");
}
$("#login-form").onsubmit = async e => {
  e.preventDefault();
  const button = $("button", e.target), key = $("#token").value.trim();
  button.disabled = true; button.textContent = "Signing in…"; $("#login-error").textContent = "";
  try {
    await signIn(key);
    ($("#remember").checked ? localStorage : sessionStorage).setItem(KEY, key);
    $("#token").value = "";
  } catch (err) { $("#login-error").textContent = err.message; }
  button.disabled = false; button.textContent = "Sign in";
};
$("#repo-name").textContent = REPO.split("/")[1];
$("#key-link").href = `https://github.com/settings/personal-access-tokens/new?name=SerendiPath+website+admin&target_name=${REPO.split("/")[0]}&expires_in=90&contents=write`;
const stored = sessionStorage.getItem(KEY) || localStorage.getItem(KEY);
if (stored) { $("#token").value = stored; $("#remember").checked = !!localStorage.getItem(KEY); $("#login-form").requestSubmit(); }
