"use strict";
const $ = id => document.getElementById(id);
const state = {
  user: null,
  data: null,
  proposals: [],
  health: null,
  csrf: "",
  view: "overview",
  entity: "",
  selectedEffect: null,
  renderVersion: 0,
  refreshVersion: 0
};
// Unsubmitted notes belong to one identity/scope and an immutable content key.
// Evidence refresh may rebuild the DOM; it must not silently discard a review.
const reviewDrafts = new Map();
function retainDraft(input, key) {
  input.value = reviewDrafts.get(key) || "";
  input.addEventListener("input", () => reviewDrafts.set(key, input.value));
}

const titles = {
  overview: [
    "Reconciliation",
    "Q1 invoice and ledger reconciliation",
    "Compare the same issued-invoice basis across commercial, billing, and finance records."
  ],
  operations: [
    "Exceptions & delivery",
    "Financial exceptions and scoped recovery",
    "Financial variances and uncertain deliveries retain source evidence and independent approval boundaries."
  ],
  lineage: [
    "Source lineage",
    "Source lineage and receiver readback",
    "Inspect the canonical request, authoritative source event, and fresh independent receiver readback."
  ],
  audit: [
    "Decision ledger",
    "Append-only decision and execution ledger",
    "Durable source, review, and execution observations remain visible across retries and restarts."
  ]
};

function el(tag, text, cls) {
  const n = document.createElement(tag);
  if (text !== null && text !== undefined) n.textContent = String(text);
  if (cls) n.className = cls;
  return n;
}

function add(parent, ...children) {
  for (const child of children) if (child) parent.append(child);
  return parent;
}

function human(s) {
  return String(s || "").replaceAll("_", " ").replace(/^./, x => x.toUpperCase());
}

function usd(value) {
  if (value === null || value === undefined) return "—";
  let n = BigInt(value);
  const negative = n < 0n;
  if (negative) n = -n;
  const whole = new Intl.NumberFormat("en-US").format(n / 100n);
  const fraction = n % 100n;
  return `${negative ? "−" : ""}$${whole}.${fraction.toString().padStart(2, "0")}`;
}

function badge(value) {
  const good = ["verified", "ready", "executed", "explained", "completed"];
  const bad = ["blocked", "invalidated", "rejected"];
  const warn = ["open", "exhausted", "uncertain", "pending", "approved", "review_required"];
  const tone = good.includes(value) ? "good" : bad.includes(value) ? "bad" : warn.includes(value) ? "warn" : "neutral";
  return el("span", human(value), `badge ${tone}`);
}

function message(text, error = false) {
  $("status").textContent = text;
  $("status").className = error ? "error" : "";
}

async function api(path, options = {}) {
  const response = await fetch(path, {
    ...options,
    headers: { "Content-Type": "application/json", "X-CSRF-Token": state.csrf, ...options.headers }
  });
  let data;
  try {
    data = await response.json();
  } catch {
    data = { detail: "Unexpected response" };
  }
  if (!response.ok) {
    if (response.status === 401) showLogin();
    throw new Error(human(data.detail || "Request failed"));
  }
  return data;
}

function query() {
  return state.entity ? "?entity=" + encodeURIComponent(state.entity) : "";
}

function showLogin() {
  reviewDrafts.clear();
  state.refreshVersion++;
  state.renderVersion++;
  state.data = null;
  state.user = null;
  $("app-screen").hidden = true;
  $("login-screen").hidden = false;
}

function detail(title, value) {
  const d = el("details");
  add(d, el("summary", title), el("pre", typeof value === "string" ? value : JSON.stringify(value, null, 2)));
  d.querySelector("pre").tabIndex = 0;
  return d;
}

function button(text, fn, cls) {
  const b = el("button", text, cls);
  b.type = "button";
  b.addEventListener("click", fn);
  return b;
}

function panel(title, children, tag) {
  const p = el("section", null, "panel");
  const h = el("div", null, "panel-head");
  add(h, el("h2", title), tag ? badge(tag) : null);
  return add(p, h, ...children);
}

function table(headers, rows, rowClasses = []) {
  const wrap = el("div", null, "table-wrap");
  wrap.tabIndex = 0;
  wrap.setAttribute("role", "region");
  wrap.setAttribute("aria-label", headers.join(", ") + " table");
  const t = el("table");
  const head = el("thead");
  const tr = el("tr");
  for (const h of headers) {
    const label = typeof h === "object" ? h.text : h;
    const th = el("th", label, typeof h === "object" ? h.cls || "" : "");
    th.scope = "col";
    tr.append(th);
  }
  head.append(tr);
  t.append(head);
  const body = el("tbody");
  rows.forEach((cells, idx) => {
    const row = el("tr", null, rowClasses[idx] || "");
    for (const cell of cells) {
      const td = el("td");
      if (cell instanceof Node) td.append(cell);
      else if (cell && typeof cell === "object") {
        td.textContent = cell.text;
        td.className = cell.cls || "";
      } else {
        td.textContent = String(cell ?? "—");
      }
      row.append(td);
    }
    body.append(row);
  });
  t.append(body);
  wrap.append(t);
  return wrap;
}

function measures() {
  const rows = state.data.runs.flatMap(r => r.report.period_measures);
  if (!rows.length) return null;
  const names = [
    "expected_invoice_cents",
    "billing_net_cents",
    "erp_net_cents",
    "allocated_cash_cents",
    "period_end_arr_cents"
  ];
  const values = {};
  for (const name of names) values[name] = rows.reduce((v, r) => v + BigInt(r[name]), 0n);
  return values;
}

function navigate(view) {
  state.view = view;
  const t = titles[view];
  $("page-name").textContent = t[0];
  $("heading").textContent = t[1];
  $("subtitle").textContent = t[2];
  for (const b of document.querySelectorAll("[data-view]")) {
    b.classList.toggle("selected", b.dataset.view === view);
    b.setAttribute("aria-current", b.dataset.view === view ? "page" : "false");
  }
  const params = new URLSearchParams();
  params.set("view", view);
  if (state.entity) params.set("entity", state.entity);
  history.replaceState(null, "", "?" + params);
  render().catch(e => message(e.message, true));
}

async function refresh(force = false) {
  if (!state.user) return;
  const requestVersion = ++state.refreshVersion;
  const identity = state.user.username;
  const entity = state.entity;
  const data = await Promise.all([
    api("/api/overview" + query()),
    api("/api/proposals" + query()),
    api("/api/health")
  ]);
  if (requestVersion !== state.refreshVersion || !state.user || state.user.username !== identity || state.entity !== entity) return;
  if (!force && ["INPUT", "TEXTAREA"].includes(document.activeElement.tagName)) return;
  [state.data, state.proposals, state.health] = data;
  await render();
}

async function overview() {
  const root = $("view");
  const totals = measures();
  if (!totals) {
    root.append(el("div", "No verified financial comparison exists in this scope yet.", "empty"));
    return;
  }

  const cards = el("div", null, "metric-grid");
  for (const [label, key, note, flag] of [
    ["01 / Expected invoice basis", "expected_invoice_cents", "Commercial terms + owned billing adjustments", false],
    ["02 / Billing net invoices", "billing_net_cents", "Original lines, amendments, and latest credits", false],
    ["03 / ERP invoice postings", "erp_net_cents", "A/R and deferred-revenue invoice basis", true]
  ]) {
    const isFlagged = flag && totals.erp_net_cents !== totals.billing_net_cents;
    const card = el("article", null, "metric" + (isFlagged ? " flagged" : ""));
    add(card, el("span", label, "label"), el("strong", usd(totals[key])), el("p", note, "small"));
    cards.append(card);
  }
  root.append(cards);

  const varianceTotal = totals.erp_net_cents - totals.billing_net_cents;
  const stock = el("div", null, "stock-grid");
  for (const [name, value, isVar] of [
    ["Allocated cash / Q1 flow", totals.allocated_cash_cents, false],
    ["Active ARR / period-end stock", totals.period_end_arr_cents, false],
    ["ERP less billing / same invoice basis", varianceTotal, varianceTotal !== 0n]
  ]) {
    add(stock, add(el("div", null, isVar ? "stock stock-variance" : "stock"), el("span", name), el("strong", usd(value))));
  }
  root.append(stock);

  const open = state.data.cases.filter(c => c.state === "open");
  const notice = el("div", null, "notice");
  add(
    notice,
    add(
      el("div"),
      el("strong", `${open.length} financial exceptions remain open`),
      el("p", "A passing data gate preserves and explains a difference. It does not declare the business issue resolved.")
    ),
    button("Inspect exceptions", () => navigate("operations"))
  );
  root.append(notice);

  const grid = el("div", null, "two-col");
  const invoices = state.data.runs.flatMap(r => r.report.rows);
  const rowClasses = invoices.map(r => (BigInt(r.posting_variance_cents) === 0n ? "" : "row-variance"));
  const rows = invoices.map(r => {
    const diff = BigInt(r.posting_variance_cents);
    return [
      r.entity,
      el("code", r.invoice_id.slice(0, 8) + "…"),
      { text: usd(r.billing_net_cents), cls: "money" },
      { text: usd(r.erp_net_cents), cls: "money" },
      { text: usd(r.posting_variance_cents), cls: diff === 0n ? "money" : "money money-warn" },
      { text: usd(r.allocated_cash_cents), cls: "money" },
      badge(diff === 0n ? "verified" : "review_required")
    ];
  });
  const first = panel("Invoice-level truth test", [
    table(
      [
        "Entity",
        "Invoice",
        { text: "Billing net", cls: "money" },
        { text: "ERP posted", cls: "money" },
        { text: "Variance", cls: "money" },
        { text: "Cash", cls: "money" },
        "Review"
      ],
      rows,
      rowClasses
    ),
    el("p", "Comparable issued-invoice cohort. Bookings, ARR, and cash are never treated as recognized revenue.", "section-note")
  ]);
  grid.append(first);

  const systems = [];
  for (const [n, label, meaning] of [
    ["salesforce", "Commercial authority", "Account, owner, and executed commitment"],
    ["stripe", "Billing authority", "Subscriptions, invoices, credits, and settlement"],
    ["netsuite", "Finance authority", "Invoice postings and payment applications"]
  ]) {
    const row = el("div", null, "flow-row");
    add(row, add(el("div"), el("strong", label), el("p", meaning)), badge(state.health.services[n]));
    systems.push(row);
  }
  grid.append(panel("Independent source boundaries", systems));
  root.append(grid);

  const last = state.data.runs.map(r => new Date(r.created_at).getTime()).sort((a, b) => b - a)[0];
  root.append(
    el(
      "p",
      `Latest scope comparison: ${new Date(last).toLocaleString("en-US")}. Source lane: PostgreSQL + local HTTP contracts. A fresh receipt can be inspected for each effect.`,
      "section-note"
    )
  );
}

function caseCard(c) {
  const card = el("article", null, c.state === "open" ? "case-card case-open" : "case-card");
  const top = el("div", null, "case-top");
  add(
    top,
    add(el("div"), el("span", `${c.tenant} / ${c.entity} · ${human(c.owner)}`, "source-tag"), el("h3", human(c.category))),
    badge(c.state)
  );
  add(card, top, el("p", c.detail.explanation || human(c.detail.reason)), el("strong", usd(c.amount_cents), "case-amount"));
  const effect = state.data.effects.find(e => (e.record_ids || []).includes(c.detail.invoice_id));
  if (effect) {
    card.append(
      button("Inspect source & receipt", () => {
        state.selectedEffect = effect.effect_id;
        navigate("lineage");
      })
    );
  }
  card.append(detail("Source-linked explanation", c.detail));
  return card;
}

async function operations() {
  const root = $("view");
  const grid = el("div", null, "two-col");
  const cases = state.data.cases.filter(c => c.state === "open");
  grid.append(
    panel("Financial exceptions", cases.length ? cases.map(caseCard) : [el("p", "No open financial exceptions in this scope.")])
  );

  const delivery = el("section", null, "panel");
  const deliveryHead = el("div", null, "panel-head");
  deliveryHead.append(el("h2", "Delivery & recovery"));
  add(
    delivery,
    deliveryHead,
    el("p", "New actions require current source authority. An old receipt establishes history without authorizing a new effect.", "small")
  );
  for (const effect of state.data.effects.filter(e => e.status !== "verified")) {
    const card = el("article", null, "case-card case-open");
    add(
      card,
      add(el("div", null, "case-top"), el("h3", `${effect.entity} / ${human(effect.destination)}`), badge(effect.status)),
      el("p", human(effect.detail)),
      el("code", effect.event_id),
      el("p", `${effect.attempts} dispatches / budget ${effect.max_attempts}. Fence ${effect.fence}.`, "small"),
      button("Inspect exact intent", () => {
        state.selectedEffect = effect.effect_id;
        navigate("lineage");
      })
    );
    if (state.user.role === "operator" && effect.status === "exhausted" && effect.max_attempts === 3) {
      const form = el("form", null, "recovery-form");
      const id = "reason-" + effect.effect_id;
      const label = el("label", "Why is another bounded attempt safe?");
      label.htmlFor = id;
      const input = el("textarea");
      input.id = id;
      input.required = true;
      input.maxLength = 500;
      input.rows = 2;
      const draftKey = "proposal:" + effect.effect_id + ":" + effect.hash;
      retainDraft(input, draftKey);
      const submit = el("button", "Propose recovery", "primary");
      submit.type = "submit";
      add(form, label, input, submit);
      form.addEventListener("submit", async event => {
        event.preventDefault();
        try {
          await api("/api/proposals", { method: "POST", body: JSON.stringify({ effect_id: effect.effect_id, reason: input.value }) });
          reviewDrafts.delete(draftKey);
          message("Exact recovery proposed. A separate approver must review it before any new dispatch.");
          await refresh(true);
        } catch (e) {
          message(e.message, true);
        }
      });
      card.append(form);
    }
    delivery.append(card);
  }
  if (state.data.effects.every(e => e.status === "verified")) {
    delivery.append(el("p", "All recorded delivery intents in this scope are independently verified.", "small"));
  }
  grid.append(delivery);
  root.append(grid);

  const jobs = panel("Financial rechecks", [
    el("p", "Verified recovery schedules a read-only dbt and source-ledger comparison. A failed data gate preserves the prior financial release.", "small")
  ]);
  for (const job of state.data.jobs || []) {
    add(jobs, add(el("div", null, "flow-row"), el("span", `${job.entity} / ${job.reason}`), badge(job.state)), el("p", human(job.detail), "small"));
  }
  if (state.user.role === "operator") {
    jobs.append(
      button("Recheck source ledgers", async () => {
        try {
          await api("/api/reconcile", { method: "POST" });
          message("Read-only financial recheck queued. No financial amounts can be edited.");
          await refresh(true);
        } catch (e) {
          message(e.message, true);
        }
      })
    );
  }
  root.append(jobs);

  const reviews = el("section", null, "panel");
  const reviewHead = el("div", null, "panel-head");
  reviewHead.append(el("h2", "Exact-content review queue"));
  add(
    reviews,
    reviewHead,
    el("p", "A retry grant permits at most three additional dispatches. It cannot override account identity, field ownership, or the original financial payload.", "small")
  );
  if (!state.proposals.length) reviews.append(el("div", "No recovery proposal in this scope.", "empty"));
  for (const proposal of state.proposals) {
    const toneClass = proposal.state === "pending" ? "prop-pending" : proposal.state === "rejected" ? "prop-rejected" : "prop-approved";
    const card = el("article", null, `proposal-card ${toneClass}`);
    card.dataset.proposal = proposal.id;
    add(
      card,
      add(el("div", null, "case-top"), el("h3", `${proposal.entity} / Scoped recovery`), badge(proposal.state)),
      el("p", `Proposed by ${proposal.proposed_by}: ${proposal.reason}`),
      el("div", `SHA-256 ${proposal.payload_hash}`, "hash"),
      detail("Exact proposed action", proposal.payload)
    );
    if (proposal.decision_reason) {
      card.append(el("p", `${human(proposal.result)} by ${proposal.decided_by}: ${proposal.decision_reason}`, "small"));
    }
    if (proposal.detail) card.append(el("p", human(proposal.detail), "small"));
    if (state.user.role === "approver" && proposal.state === "pending") {
      const label = el("label", "Review note");
      label.htmlFor = "note-" + proposal.id;
      const input = el("textarea");
      input.id = label.htmlFor;
      input.maxLength = 500;
      input.rows = 2;
      const draftKey = "review:" + proposal.id + ":" + proposal.payload_hash;
      retainDraft(input, draftKey);
      add(card, label, input);
      const actions = el("div", null, "actions");
      for (const [value, title, cls] of [
        ["approved", "Approve exact recovery", "primary"],
        ["rejected", "Reject proposal", ""]
      ]) {
        const b = button(
          title,
          async () => {
            if (!input.value.trim()) {
              message("A review note is required.", true);
              input.focus();
              return;
            }
            try {
              await api(`/api/proposals/${proposal.id}/decision`, {
                method: "POST",
                body: JSON.stringify({ result: value, reason: input.value })
              });
              reviewDrafts.delete(draftKey);
              message(`Decision recorded: ${value}. The worker independently checks authority and receiver state.`);
              await refresh(true);
            } catch (e) {
              message(e.message, true);
            }
          },
          cls
        );
        b.dataset.decision = value;
        actions.append(b);
      }
      card.append(actions);
    }
    reviews.append(card);
  }
  root.append(reviews);
}

async function lineage() {
  const version = state.renderVersion;
  const root = $("view");
  if (!state.data.effects.length) {
    root.append(el("div", "No delivery intents exist in this authorized scope.", "empty"));
    return;
  }
  const label = el("label", "Select a source-linked business effect");
  label.htmlFor = "trace-effect";
  const select = el("select", null, "trace-select");
  select.id = "trace-effect";
  for (const e of state.data.effects) {
    const option = el("option", `${e.entity} · ${human(e.destination)} · ${e.event_id}`);
    option.value = e.effect_id;
    select.append(option);
  }
  if (!state.data.effects.some(e => e.effect_id === state.selectedEffect)) state.selectedEffect = state.data.effects[0].effect_id;
  select.value = state.selectedEffect;
  select.addEventListener("change", () => {
    state.selectedEffect = select.value;
    render().catch(e => message(e.message, true));
  });
  add(root, label, select);

  const data = await api("/api/lineage/" + state.selectedEffect);
  if (version !== state.renderVersion || !state.user) return;
  const info = panel("Independent receiver evidence", [
    add(el("div", null, "case-top"), el("code", data.intent.effect_id), badge(data.fresh_independent_receipt ? "verified" : data.intent.status)),
    el(
      "p",
      data.fresh_independent_receipt
        ? "Fresh authenticated GET confirms the original effect and every persisted receiver record. No new business action was sent."
        : "No independent receipt is present. A missing acknowledgment is not treated as proof that a retry is authorized.",
      "small"
    ),
    el("p", `Readback observed ${new Date(data.readback_observed_at).toLocaleString("en-US")}. Local contract environment.`, "small"),
    detail("Canonical request / original integer types", data.canonical_payload_json),
    detail("Authoritative source event", data.source_event),
    detail("Canonical independent receipt", data.canonical_receipt_json || "No receipt"),
    detail("Delivery attempts and recovery history", data.attempts)
  ]);
  root.append(info);
}

async function audit() {
  const version = state.renderVersion;
  const rows = await api("/api/audit" + query());
  if (version !== state.renderVersion || !state.user) return;
  $("view").append(
    panel("Append-only decision and execution observations", [
      table(
        ["Observed", "Scope", "Action", "Reference", "Detail"],
        rows.map(r => [
          new Date(r.recorded_at).toLocaleString("en-US"),
          `${r.tenant} / ${r.entity}`,
          human(r.action),
          add(el("div", null, "audit-ref"), el("code", r.reference)),
          el("code", JSON.stringify(r.detail))
        ])
      )
    ])
  );
}

async function render() {
  state.renderVersion++;
  if (!state.data || !state.user) return;
  $("view").replaceChildren();
  await ({ overview, operations, lineage, audit }[state.view])();
}

async function enter() {
  state.user = await api("/api/me");
  state.csrf = state.user.csrf;
  $("login-screen").hidden = true;
  $("app-screen").hidden = false;
  $("password").value = "";
  $("role-pill").textContent = `${state.user.username} / ${state.user.role}`;
  $("scope").replaceChildren();
  const all = el("option", "All permitted entities");
  all.value = "";
  $("scope").append(all);
  for (const entity of [...new Set(state.user.scopes.map(s => s[1]))]) {
    const option = el("option", `Northstar / ${entity}`);
    option.value = entity;
    $("scope").append(option);
  }
  const params = new URLSearchParams(location.search);
  state.entity = state.user.scopes.some(s => s[1] === params.get("entity")) ? params.get("entity") : "";
  $("scope").value = state.entity;
  state.view = titles[params.get("view")] ? params.get("view") : "overview";
  await refresh(true);
  navigate(state.view);
}

$("login-form").addEventListener("submit", async event => {
  event.preventDefault();
  $("login-error").textContent = "";
  try {
    await api("/api/login", { method: "POST", body: JSON.stringify({ username: $("username").value, password: $("password").value }) });
    await enter();
  } catch (e) {
    $("login-error").textContent = e.message;
  }
});

$("logout").addEventListener("click", async () => {
  try {
    await api("/api/logout", { method: "POST" });
  } finally {
    showLogin();
  }
});

$("scope").addEventListener("change", () => {
  reviewDrafts.clear();
  state.entity = $("scope").value;
  state.selectedEffect = null;
  refresh(true).then(() => navigate(state.view)).catch(e => message(e.message, true));
});

$("refresh").addEventListener("click", () => {
  refresh()
    .then(() => message("Stored financial comparison and current delivery state refreshed."))
    .catch(e => message(e.message, true));
});

$("download").addEventListener("click", () => {
  const a = document.createElement("a");
  a.href = "/api/export" + query();
  a.download = "revenue-integrity-report.json";
  a.click();
});

for (const b of document.querySelectorAll("[data-view]")) {
  b.addEventListener("click", () => navigate(b.dataset.view));
}

enter().catch(() => showLogin());

setInterval(() => {
  if (
    state.user &&
    !document.hidden &&
    ["overview", "operations"].includes(state.view) &&
    !["INPUT", "TEXTAREA", "SELECT"].includes(document.activeElement.tagName)
  ) {
    refresh().catch(e => message(e.message, true));
  }
}, 5000);
