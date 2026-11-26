(() => {
  "use strict";
  const sb = window.supabase.createClient(CRM_CONFIG.url, CRM_CONFIG.key, {
    auth: { persistSession: true, autoRefreshToken: true, storageKey: "lightbox-vendor-crm" },
  });
  const STATUSES = [
    ["not_contacted", "Not contacted"], ["contacted", "Contacted"], ["interested", "Interested"],
    ["client", "Client"], ["not_interested", "Not interested"],
  ];
  const FIELDS = ["name", "status", "category", "matched_business", "products", "email", "phone",
    "website", "instagram", "address", "confidence", "research_notes", "notes"];
  const $ = (id) => document.getElementById(id);
  const esc = (s) => String(s ?? "").replace(/[&<>"']/g, (c) => ({ "&": "&amp;", "<": "&lt;", ">": "&gt;", '"': "&quot;", "'": "&#39;" }[c]));
  const statusLabel = (s) => (STATUSES.find((x) => x[0] === s) || [s, s])[1];
  let vendors = [], events = [], eventName = {}, current = null;

  // ---------- auth ----------
  async function boot() {
    const { data } = await sb.auth.getSession();
    data.session ? showApp() : showLogin();
  }
  function showLogin() { $("app").classList.add("hidden"); $("login").classList.remove("hidden"); }
  async function showApp() {
    $("login").classList.add("hidden"); $("app").classList.remove("hidden");
    await load();
  }
  $("loginForm").addEventListener("submit", async (e) => {
    e.preventDefault(); $("loginError").textContent = "";
    const { error } = await sb.auth.signInWithPassword({ email: $("email").value.trim(), password: $("password").value });
    if (error) { $("loginError").textContent = "Sign-in failed. Check the email and password."; return; }
    $("password").value = ""; showApp();
  });
  $("logoutBtn").onclick = async () => { await sb.auth.signOut(); vendors = []; $("list").innerHTML = ""; showLogin(); };

  // ---------- data ----------
  async function load() {
    $("count").textContent = "Loading…";
    const [ev, vs] = await Promise.all([
      sb.from("crm_events").select("*").order("name"),
      sb.from("crm_vendors").select("*, crm_vendor_events(event_id, tab, category, source_file, source_row)").order("name").limit(5000),
    ]);
    if (ev.error || vs.error) { $("count").textContent = "Could not load data: " + (ev.error || vs.error).message; return; }
    events = ev.data; vendors = vs.data;
    eventName = Object.fromEntries(events.map((e) => [e.id, e.name]));
    fillFilters(); render();
  }
  function opts(sel, values, keepFirst = true) {
    const cur = sel.value; const first = keepFirst ? sel.options[0].outerHTML : "";
    sel.innerHTML = first + values.map(([v, l]) => `<option value="${esc(v)}">${esc(l)}</option>`).join("");
    sel.value = [...sel.options].some((o) => o.value === cur) ? cur : sel.options[0]?.value ?? "";
  }
  function fillFilters() {
    opts($("fEvent"), events.map((e) => [e.id, e.name]));
    const tabs = new Set(), cats = new Set();
    vendors.forEach((v) => { (v.crm_vendor_events || []).forEach((l) => tabs.add(l.tab)); if (v.category) cats.add(v.category); });
    opts($("fTab"), [...tabs].sort().map((t) => [t, t]));
    opts($("fCat"), [...cats].sort().map((c) => [c, c]));
    opts($("fStatus"), STATUSES);
    opts(document.querySelector("[name=status]"), STATUSES, false);
    opts(document.querySelector("[name=new_event]"), events.map((e) => [e.id, e.name]));
  }
  function filtered() {
    const q = $("q").value.trim().toLowerCase(), fe = $("fEvent").value, ft = $("fTab").value,
      fc = $("fCat").value, fs = $("fStatus").value;
    return vendors.filter((v) => {
      const links = v.crm_vendor_events || [];
      if (fe && !links.some((l) => l.event_id === fe)) return false;
      if (ft && !links.some((l) => l.tab === ft && (!fe || l.event_id === fe))) return false;
      if (fc && v.category !== fc) return false;
      if (fs && v.status !== fs) return false;
      if (q) {
        const hay = [v.name, v.category, v.matched_business, v.products, v.email, v.phone, v.website, v.instagram, v.notes, v.research_notes].join(" ").toLowerCase();
        if (!hay.includes(q)) return false;
      }
      return true;
    });
  }
  function render() {
    const rows = filtered();
    $("count").textContent = `${rows.length} of ${vendors.length} vendors`;
    $("list").innerHTML = rows.map((v) => {
      const evs = [...new Set((v.crm_vendor_events || []).map((l) => eventName[l.event_id]).filter(Boolean))];
      const contact = [v.email, v.phone, v.instagram].filter(Boolean).join(" · ");
      return `<li data-id="${esc(v.id)}"><div class="row1"><span class="vname">${esc(v.name)}</span>
        <span class="status s-${esc(v.status)}">${esc(statusLabel(v.status))}</span></div>
        <div class="meta">${esc(v.category || "")}${contact ? " — " + esc(contact) : ""}</div>
        <div class="badges">${evs.map((e) => `<span class="badge">${esc(e)}</span>`).join("")}</div></li>`;
    }).join("");
  }
  ["q", "fEvent", "fTab", "fCat", "fStatus"].forEach((id) => $(id).addEventListener("input", render));
  $("list").addEventListener("click", (e) => {
    const li = e.target.closest("li[data-id]"); if (li) openVendor(vendors.find((v) => v.id === li.dataset.id));
  });

  // ---------- detail ----------
  const form = $("vForm");
  function openVendor(v) {
    current = v || null;
    $("dTitle").textContent = v ? v.name : "New vendor";
    FIELDS.forEach((f) => { form.elements[f].value = v ? v[f] ?? "" : f === "status" ? "not_contacted" : ""; });
    $("newLink").classList.toggle("hidden", !!v);
    $("delBtn").classList.toggle("hidden", !v);
    $("saveMsg").textContent = "";
    const links = v ? v.crm_vendor_events || [] : [];
    $("prov").innerHTML = links.length ? "<strong>Seen at</strong><br>" + links.map((l) =>
      `${esc(eventName[l.event_id] || "?")} — ${esc(l.tab)}${l.category ? " / " + esc(l.category) : ""}${l.source_file ? ` <span>(${esc(l.source_file)}${l.source_row ? " row " + l.source_row : ""})</span>` : ""}`).join("<br>") : "";
    const srcs = v && v.sources ? Object.entries(v.sources) : [];
    $("srcs").innerHTML = srcs.length ? "<strong>Research sources</strong><br>" + srcs.map(([k, s]) =>
      `${esc(k)}: ${String(s).split(/\s*[;,]\s*|\s+and\s+|\s+/).map((p) => /^https?:\/\//.test(p) ? `<a href="${esc(p)}" target="_blank" rel="noopener noreferrer">${esc(p)}</a>` : esc(p)).join(" ")}`).join("<br>") : "";
    $("detail").showModal();
  }
  $("closeBtn").onclick = () => $("detail").close();
  $("addBtn").onclick = () => openVendor(null);
  const normKey = (s) => s.toLowerCase().replace(/\(.*?\)/g, " ").replace(/\b(pte|ltd|limited|p\/l|llp|sg|singapore|co|the|inc)\b/g, " ").replace(/[^a-z0-9]+/g, "");

  form.addEventListener("submit", async (e) => {
    e.preventDefault();
    const body = {};
    FIELDS.forEach((f) => { const val = form.elements[f].value.trim(); body[f] = val === "" ? null : val; });
    if (!body.name) return;
    body.status = body.status || "not_contacted";
    $("saveMsg").textContent = "Saving…";
    let res;
    if (current) {
      res = await sb.from("crm_vendors").update(body).eq("id", current.id).select().single();
    } else {
      body.dedupe_key = normKey(body.name) || crypto.randomUUID();
      const dupe = vendors.find((v) => v.dedupe_key === body.dedupe_key);
      if (dupe) { $("saveMsg").textContent = `Already exists: ${dupe.name}`; return; }
      res = await sb.from("crm_vendors").insert(body).select().single();
      if (!res.error && form.elements.new_event.value) {
        const l = await sb.from("crm_vendor_events").insert({ vendor_id: res.data.id, event_id: form.elements.new_event.value, tab: form.elements.new_tab.value, category: body.category, source_file: "added by hand" });
        if (l.error) res = l;
      }
    }
    if (res.error) { $("saveMsg").textContent = "Save failed: " + res.error.message; return; }
    $("detail").close(); await load();
  });
  $("delBtn").onclick = async () => {
    if (!current || !confirm(`Delete ${current.name}? This cannot be undone.`)) return;
    const { error } = await sb.from("crm_vendors").delete().eq("id", current.id);
    if (error) { $("saveMsg").textContent = "Delete failed: " + error.message; return; }
    $("detail").close(); await load();
  };

  // ---------- CSV ----------
  function cell(v) {
    let s = String(v ?? "");
    if (/^[=+\-@\t\r]/.test(s)) s = "'" + s; // stop spreadsheets treating cells as formulas
    return /[",\n\r]/.test(s) ? `"${s.replace(/"/g, '""')}"` : s;
  }
  $("exportBtn").onclick = () => {
    const cols = ["name", "status", "category", "matched_business", "products", "email", "phone", "website", "instagram", "address", "confidence", "notes", "research_notes"];
    const lines = [[...cols, "events", "tabs"].join(",")];
    filtered().forEach((v) => {
      const links = v.crm_vendor_events || [];
      lines.push([...cols.map((c) => cell(v[c])), cell([...new Set(links.map((l) => eventName[l.event_id]))].join("; ")), cell([...new Set(links.map((l) => l.tab))].join("; "))].join(","));
    });
    const blob = new Blob(["\ufeff" + lines.join("\r\n")], { type: "text/csv;charset=utf-8" });
    const a = document.createElement("a");
    a.href = URL.createObjectURL(blob);
    a.download = `vendors-${new Date().toISOString().slice(0, 10)}.csv`;
    document.body.appendChild(a); a.click(); a.remove();
    setTimeout(() => URL.revokeObjectURL(a.href), 2000);
  };

  sb.auth.onAuthStateChange((ev) => { if (ev === "SIGNED_OUT") showLogin(); });
  boot();
})();
