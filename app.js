const KEY = "bookloop_listings";
const SEED = [
  {title:"NCERT Mathematics", cls:"Class 10", subject:"Maths", cond:"Like new", price:90, edition:"2025", place:"Government Sr. Sec. School", contact:""},
  {title:"Concepts of Physics Vol 1", cls:"Class 11", subject:"Physics", cond:"Good", price:250, edition:"2024", place:"Campus gate library", contact:""},
  {title:"Engineering Mathematics", cls:"B.Tech", subject:"Maths", cond:"Used", price:150, edition:"2023", place:"College canteen", contact:""}
];

function load() {
  try {
    const d = JSON.parse(localStorage.getItem(KEY));
    return Array.isArray(d) ? d : SEED;
  } catch (e) { return SEED; }
}
function save(list) {
  try { localStorage.setItem(KEY, JSON.stringify(list)); } catch (e) {}
}
function esc(s) {
  return String(s).replace(/[&<>"']/g, c => ({"&":"&amp;","<":"&lt;",">":"&gt;",'"':"&quot;","'":"&#39;"}[c]));
}

function card(b) {
  const wa = b.contact
    ? `<a class="btn" href="https://wa.me/91${esc(b.contact)}?text=${encodeURIComponent("Hi, is '" + b.title + "' still available on BookLoop?")}" target="_blank" rel="noopener">Chat on WhatsApp</a>`
    : `<span class="muted">Seller contact not added</span>`;
  return `<article class="card">
    <h3>${esc(b.title)}</h3>
    <div><span class="tag">${esc(b.cls)}</span><span class="tag">${esc(b.subject)}</span><span class="tag ${b.cond === "Used" ? "" : "good"}">${esc(b.cond)}</span></div>
    <div class="price">₹${esc(b.price)}</div>
    <div class="muted">Edition ${esc(b.edition || "-")} · Meetup: ${esc(b.place || "-")}</div>
    ${wa}
  </article>`;
}

function renderBooks() {
  const box = document.getElementById("list");
  if (!box) return;
  const q = document.getElementById("q").value.toLowerCase();
  const c = document.getElementById("cls").value;
  const s = document.getElementById("subj").value;
  const items = load().filter(b =>
    (!c || b.cls === c) && (!s || b.subject === s) && (!q || b.title.toLowerCase().includes(q))
  );
  box.innerHTML = items.length
    ? items.map(card).join("")
    : `<div class="empty">No books found. Try another class or <a href="sell.html">list your own book</a>.</div>`;
}

function setupFilters() {
  const all = load();
  const fill = (id, key) => {
    const el = document.getElementById(id);
    [...new Set(all.map(b => b[key]))].sort().forEach(v => el.add(new Option(v, v)));
  };
  fill("cls", "cls");
  fill("subj", "subject");
  ["q", "cls", "subj"].forEach(id => document.getElementById(id).addEventListener("input", renderBooks));
  renderBooks();
}

function setupSell() {
  const f = document.getElementById("sellForm");
  if (!f) return;
  f.addEventListener("submit", e => {
    e.preventDefault();
    const d = Object.fromEntries(new FormData(f));
    d.price = Number(d.price);
    const list = load();
    list.unshift(d);
    save(list);
    f.reset();
    document.getElementById("done").hidden = false;
  });
}

document.addEventListener("DOMContentLoaded", () => {
  if (document.getElementById("list")) setupFilters();
  setupSell();
});
