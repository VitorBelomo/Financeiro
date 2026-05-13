import { initializeApp } from "https://www.gstatic.com/firebasejs/12.9.0/firebase-app.js";
import {
  getAuth,
  onAuthStateChanged,
  createUserWithEmailAndPassword,
  signInWithEmailAndPassword,
  signOut
} from "https://www.gstatic.com/firebasejs/12.9.0/firebase-auth.js";

import {
  getFirestore,
  doc,
  setDoc,
  getDoc,
  updateDoc,
  collection,
  addDoc,
  deleteDoc,
  onSnapshot,
  query,
  orderBy,
  getDocs
} from "https://www.gstatic.com/firebasejs/12.9.0/firebase-firestore.js";

/* =========================
   Firebase config (seu)
========================= */
const firebaseConfig = {
  apiKey: "AIzaSyDq8FYbsHvX6b5Nglnjg0UY-qYu11kH7_Q",
  authDomain: "financeiro-e0a5b.firebaseapp.com",
  projectId: "financeiro-e0a5b",
  storageBucket: "financeiro-e0a5b.firebasestorage.app",
  messagingSenderId: "496031351390",
  appId: "1:496031351390:web:c7a95b564ec3ce22922acf",
};

const app = initializeApp(firebaseConfig);
const auth = getAuth(app);
const db = getFirestore(app);

/* =========================
   UI refs
========================= */
const authSection = document.getElementById("authSection");
const appSection = document.getElementById("appSection");

const emailInput = document.getElementById("emailInput");
const passwordInput = document.getElementById("passwordInput");
const loginBtn = document.getElementById("loginBtn");
const registerBtn = document.getElementById("registerBtn");
const logoutBtn = document.getElementById("logoutBtn");
const authMsg = document.getElementById("authMsg");

const monthSelect = document.getElementById("monthSelect");
const prevMonthBtn = document.getElementById("prevMonthBtn");
const nextMonthBtn = document.getElementById("nextMonthBtn");

const typeSelect = document.getElementById("typeSelect");
const valueInput = document.getElementById("valueInput");

const descBlock = document.getElementById("descBlock");
const descInput = document.getElementById("descInput");

const investmentBlock = document.getElementById("investmentBlock");
const investmentSelect = document.getElementById("investmentSelect");

const expenseExtra = document.getElementById("expenseExtra");
const kindSelect = document.getElementById("kindSelect");
const paymentSelect = document.getElementById("paymentSelect");

const dateInput = document.getElementById("dateInput");
const noteInput = document.getElementById("noteInput");
const addBtn = document.getElementById("addBtn");
const appMsg = document.getElementById("appMsg");

const kpiCarry = document.getElementById("kpiCarry");
const kpiIncome = document.getElementById("kpiIncome");
const kpiExpense = document.getElementById("kpiExpense");
const kpiSavings = document.getElementById("kpiSavings");
const kpiBalance = document.getElementById("kpiBalance");
const kpiHint = document.getElementById("kpiHint");

const list = document.getElementById("list");
const listFilter = document.getElementById("listFilter");

/* =========================
   Helpers
========================= */
function setMsg(el, text) { el.textContent = text || ""; }
function friendlyError(e) {
  const code = e?.code || "";
  return code ? `${code} — ${e.message}` : (e?.message || "Erro desconhecido.");
}
function brl(n) {
  const v = Number.isFinite(n) ? n : 0;
  return v.toLocaleString("pt-BR", { style: "currency", currency: "BRL" });
}
function todayISO() {
  const d = new Date();
  const yyyy = d.getFullYear();
  const mm = String(d.getMonth() + 1).padStart(2, "0");
  const dd = String(d.getDate()).padStart(2, "0");
  return `${yyyy}-${mm}-${dd}`;
}
function ymFromDate(date = new Date()) {
  const yyyy = date.getFullYear();
  const mm = String(date.getMonth() + 1).padStart(2, "0");
  return `${yyyy}-${mm}`;
}
function addMonths(ym, delta) {
  const [y, m] = ym.split("-").map(Number);
  const d = new Date(y, m - 1, 1);
  d.setMonth(d.getMonth() + delta);
  return ymFromDate(d);
}
function clampText(s) { return (s || "").trim().slice(0, 80); }
function toBRDate(iso) { // YYYY-MM-DD -> dd/MM/yyyy
  const [y,m,d] = iso.split("-");
  return `${d}/${m}/${y}`;
}

/* =========================
   Investment mapping
========================= */
function investmentLabel(code) {
  switch (code) {
    case "CAIXINHA_115_CDI": return "Caixinha 115% CDI";
    case "CAIXINHA_100_CDI": return "Caixinha 100% CDI";
    case "CDB_100_CDI": return "CDB 100% CDI";
    case "TESOURO_SELIC": return "Tesouro Selic";
    case "FII_MANUAL": return "FII (manual)";
    case "TESOURO_IPCA_MANUAL": return "Tesouro IPCA (manual)";
    default: return code;
  }
}
function investmentConfig(code) {
  switch (code) {
    case "CAIXINHA_115_CDI": return { kind: "CDI", mult: 1.15, auto: true };
    case "CAIXINHA_100_CDI": return { kind: "CDI", mult: 1.00, auto: true };
    case "CDB_100_CDI": return { kind: "CDI", mult: 1.00, auto: true };
    case "TESOURO_SELIC": return { kind: "SELIC", mult: 1.00, auto: true };
    case "FII_MANUAL": return { kind: "MANUAL", mult: 0, auto: false };
    case "TESOURO_IPCA_MANUAL": return { kind: "MANUAL", mult: 0, auto: false };
    default: return null;
  }
}

/* =========================
   BCB SGS fetch
   - Selic diária: série 11
   - CDI diário: série 12
========================= */
async function fetchSGSSeries(code, startISO, endISO) {
  const url =
    `https://api.bcb.gov.br/dados/serie/bcdata.sgs.${code}/dados` +
    `?formato=json&dataInicial=${encodeURIComponent(toBRDate(startISO))}` +
    `&dataFinal=${encodeURIComponent(toBRDate(endISO))}`;

  const res = await fetch(url);
  if (!res.ok) throw new Error(`BCB SGS falhou: ${res.status}`);
  const json = await res.json();
  // json: [{ data: "dd/MM/yyyy", valor: "0.0432" }, ...]
  return json.map(x => Number(String(x.valor).replace(",", "."))); // % ao dia
}
async function getCDIDaily(startISO, endISO) { return await fetchSGSSeries(12, startISO, endISO); }
async function getSelicDaily(startISO, endISO) { return await fetchSGSSeries(11, startISO, endISO); }

function compound(principal, dailyRatesPercent, multiplier = 1) {
  let p = principal;
  for (const r of dailyRatesPercent) {
    p = p * (1 + (r / 100) * multiplier);
  }
  return p;
}

/* =========================
   Firestore: settings (recorrência)
========================= */
async function ensureUserSettings(uid) {
  const ref = doc(db, `users/${uid}/settings/main`);
  const snap = await getDoc(ref);
  if (!snap.exists()) {
    await setDoc(ref, { recurringFixed: [], createdAt: Date.now() });
  }
}
async function getRecurringFixed(uid) {
  const ref = doc(db, `users/${uid}/settings/main`);
  const snap = await getDoc(ref);
  return snap.data()?.recurringFixed || [];
}
async function upsertRecurringFixed(uid, item) {
  const ref = doc(db, `users/${uid}/settings/main`);
  const snap = await getDoc(ref);
  const data = snap.data() || {};
  const arr = Array.isArray(data.recurringFixed) ? data.recurringFixed : [];

  const key = `${item.desc.toLowerCase()}|${item.payment}|${item.dayOfMonth}`;
  const idx = arr.findIndex(x => `${(x.desc||"").toLowerCase()}|${x.payment}|${x.dayOfMonth}` === key);

  if (idx >= 0) arr[idx] = { ...arr[idx], ...item, updatedAt: Date.now() };
  else arr.push({ ...item, createdAt: Date.now() });

  await setDoc(ref, { ...data, recurringFixed: arr }, { merge: true });
}

/* =========================
   Months dropdown:
   - only existing months + current month
========================= */
async function listExistingMonths(uid) {
  const monthsCol = collection(db, `users/${uid}/months`);
  const qs = await getDocs(query(monthsCol, orderBy("updatedAt", "desc")));
  return Array.from(new Set(qs.docs.map(d => d.id)));
}
function buildMonthSelect(monthIds, currentYM) {
  const set = new Set(monthIds);
  set.add(currentYM);
  const list = Array.from(set).sort(); // asc

  monthSelect.innerHTML = "";
  for (const ym of list) {
    const opt = document.createElement("option");
    opt.value = ym;
    opt.textContent = ym;
    monthSelect.appendChild(opt);
  }
  monthSelect.value = currentYM;
}

/* =========================
   Carryover:
   - carryIn = previousMonth.baseClosingBalance + previousMonth.yieldValue
========================= */
async function getCarryIn(uid, ym) {
  const prev = addMonths(ym, -1);
  const ref = doc(db, `users/${uid}/months/${prev}`);
  const snap = await getDoc(ref);
  if (!snap.exists()) return 0;
  const data = snap.data() || {};
  const base = Number(data.baseClosingBalance || 0);
  const yld = Number(data.yieldValue || 0);
  return base + yld;
}

/* =========================
   Seed recurring fixed expenses
========================= */
async function seedRecurringFixedIfNeeded(uid, ym) {
  const monthRef = doc(db, `users/${uid}/months/${ym}`);
  const monthSnap = await getDoc(monthRef);
  if (!monthSnap.exists()) return;

  const monthData = monthSnap.data() || {};
  if (monthData.recurringSeeded) return;

  const recurring = await getRecurringFixed(uid);
  if (!recurring.length) {
    await updateDoc(monthRef, { recurringSeeded: true, updatedAt: Date.now() });
    return;
  }

  const entriesCol = collection(db, `users/${uid}/months/${ym}/entries`);
  const entriesSnap = await getDocs(entriesCol);

  const existingKeys = new Set(entriesSnap.docs.map(d => {
    const e = d.data();
    return `${(e.desc||"").toLowerCase()}|${e.type}|${e.payment||""}|${e.date||""}|${e.kind||""}|${e.value||""}`;
  }));

  const [y, m] = ym.split("-").map(Number);

  for (const r of recurring) {
    const day = Math.min(Math.max(Number(r.dayOfMonth || 1), 1), 28);
    const date = `${y}-${String(m).padStart(2, "0")}-${String(day).padStart(2, "0")}`;

    const entry = {
      type: "expense",
      kind: "fixed",
      payment: r.payment || "pix",
      value: Number(r.value || 0),
      desc: clampText(r.desc || "Fixo"),
      date,
      note: "recorrente",
      createdAt: Date.now(),
      seeded: true
    };

    const key = `${entry.desc.toLowerCase()}|${entry.type}|${entry.payment}|${entry.date}|${entry.kind}|${entry.value}`;
    if (!existingKeys.has(key) && entry.value > 0) {
      await addDoc(entriesCol, entry);
      existingKeys.add(key);
    }
  }

  await updateDoc(monthRef, { recurringSeeded: true, updatedAt: Date.now() });
}

/* =========================
   Yield calculation (monthly close)
========================= */
function monthStartEndISO(ym) {
  const [Y, M] = ym.split("-").map(Number);
  const startISO = `${Y}-${String(M).padStart(2,"0")}-01`;
  const endDate = new Date(Y, M, 0);
  const endISO = `${endDate.getFullYear()}-${String(endDate.getMonth()+1).padStart(2,"0")}-${String(endDate.getDate()).padStart(2,"0")}`;
  return { startISO, endISO };
}

async function applyInvestmentYieldForMonth(uid, ym) {
  const entriesCol = collection(db, `users/${uid}/months/${ym}/entries`);
  const snap = await getDocs(entriesCol);
  const entries = snap.docs.map(d => d.data());

  const savings = entries.filter(e => e.type === "savings" && e.investment);
  if (savings.length === 0) return { yieldValue: 0, autoCount: 0, manualCount: 0 };

  const { startISO, endISO } = monthStartEndISO(ym);

  let totalYield = 0;
  let cdiRates = null;
  let selicRates = null;
  let autoCount = 0;
  let manualCount = 0;

  for (const s of savings) {
    const cfg = investmentConfig(s.investment);
    if (!cfg) continue;

    const principal = Number(s.value) || 0;
    if (principal <= 0) continue;

    if (!cfg.auto) {
      manualCount++;
      continue;
    }

    if (cfg.kind === "CDI") {
      cdiRates ??= await getCDIDaily(startISO, endISO);
      const final = compound(principal, cdiRates, cfg.mult);
      totalYield += (final - principal);
      autoCount++;
    } else if (cfg.kind === "SELIC") {
      selicRates ??= await getSelicDaily(startISO, endISO);
      const final = compound(principal, selicRates, cfg.mult);
      totalYield += (final - principal);
      autoCount++;
    }
  }

  return { yieldValue: totalYield, autoCount, manualCount };
}

async function finalizeMonthIfNeeded(uid, ym) {
  const monthRef = doc(db, `users/${uid}/months/${ym}`);
  const snap = await getDoc(monthRef);
  if (!snap.exists()) return;

  const data = snap.data() || {};
  if (data.yieldApplied) return; // aplica 1 vez por mês

  // Calcula o rendimento e grava como yieldValue
  const { yieldValue, autoCount, manualCount } = await applyInvestmentYieldForMonth(uid, ym);

  await updateDoc(monthRef, {
    yieldApplied: true,
    yieldValue: yieldValue,
    yieldMeta: { autoCount, manualCount },
    updatedAt: Date.now()
  });
}

/* =========================
   App State
========================= */
let currentUID = null;
let currentYM = ymFromDate();
let unsubscribeEntries = null;
let monthEntries = [];
let carryIn = 0;

// "mês real" do relógio do usuário
let realYM = ymFromDate(new Date());

dateInput.value = todayISO();

/* =========================
   Auth actions
========================= */
loginBtn.addEventListener("click", async () => {
  setMsg(authMsg, "");
  try {
    await signInWithEmailAndPassword(auth, emailInput.value.trim(), passwordInput.value);
  } catch (e) {
    console.error(e);
    setMsg(authMsg, friendlyError(e));
  }
});
registerBtn.addEventListener("click", async () => {
  setMsg(authMsg, "");
  try {
    await createUserWithEmailAndPassword(auth, emailInput.value.trim(), passwordInput.value);
  } catch (e) {
    console.error(e);
    setMsg(authMsg, friendlyError(e));
  }
});
logoutBtn.addEventListener("click", async () => {
  await signOut(auth);
});

/* =========================
   UI events
========================= */
function updateFormVisibility() {
  const type = typeSelect.value;

  // expense extras
  expenseExtra.classList.toggle("hidden", type !== "expense");

  // savings investment selector
  const isSavings = type === "savings";
  descBlock.classList.toggle("hidden", isSavings);
  investmentBlock.classList.toggle("hidden", !isSavings);
}

typeSelect.addEventListener("change", updateFormVisibility);
listFilter.addEventListener("change", () => renderList());

monthSelect.addEventListener("change", async () => {
  currentYM = monthSelect.value;
  await loadMonth(currentYM);
});

prevMonthBtn.addEventListener("click", async () => {
  currentYM = addMonths(currentYM, -1);
  monthSelect.value = currentYM;
  await loadMonth(currentYM);
});

nextMonthBtn.addEventListener("click", async () => {
  currentYM = addMonths(currentYM, 1);
  monthSelect.value = currentYM;
  await loadMonth(currentYM);
});

/* =========================
   Load month
========================= */
async function ensureMonthDoc(uid, ym) {
  const monthRef = doc(db, `users/${uid}/months/${ym}`);
  const snap = await getDoc(monthRef);
  if (!snap.exists()) {
    await setDoc(monthRef, {
      createdAt: Date.now(),
      updatedAt: Date.now(),
      baseClosingBalance: 0,
      yieldValue: 0,
      yieldApplied: false,
      recurringSeeded: false
    });
  }
}

async function loadMonth(ym) {
  if (!currentUID) return;

  setMsg(appMsg, "");
  setMsg(kpiHint, "");
  updateFormVisibility();

  // carry in (month-1 final)
  carryIn = await getCarryIn(currentUID, ym);
  kpiCarry.textContent = brl(carryIn);

  // Stop previous subscription
  if (unsubscribeEntries) unsubscribeEntries();
  monthEntries = [];
  renderKPIs();
  renderList();

  // If month doc doesn't exist, keep empty view.
  const monthRef = doc(db, `users/${currentUID}/months/${ym}`);
  const monthSnap = await getDoc(monthRef);
  if (!monthSnap.exists()) {
    return;
  }

  // Seed recurring fixed expenses once for that month
  await seedRecurringFixedIfNeeded(currentUID, ym);

  // Listen entries
  const q = query(
    collection(db, `users/${currentUID}/months/${ym}/entries`),
    orderBy("date", "desc")
  );

  unsubscribeEntries = onSnapshot(q, async (qs) => {
    monthEntries = qs.docs.map(d => ({ id: d.id, ...d.data() }));
    const baseClosing = renderKPIs(); // base closing (without yield of current month)
    renderList();

    // update month doc with baseClosingBalance and updatedAt
    try {
      await updateDoc(monthRef, { baseClosingBalance: baseClosing, updatedAt: Date.now() });
    } catch (e) {
      console.warn(e);
    }
  });

  // show if yield already applied (for past months)
  const data = monthSnap.data() || {};
  if (data.yieldApplied && Number(data.yieldValue || 0) !== 0) {
    setMsg(kpiHint, `Rendimento aplicado no mês: ${brl(Number(data.yieldValue || 0))}`);
  }
}

/* =========================
   Add entry
========================= */
addBtn.addEventListener("click", async () => {
  setMsg(appMsg, "");

  const type = typeSelect.value;
  const value = Number(valueInput.value);
  const date = dateInput.value || todayISO();
  const note = noteInput.value.trim();

  if (!Number.isFinite(value) || value <= 0) {
    setMsg(appMsg, "Digite um valor válido.");
    return;
  }

  // Ensure month exists only when something is added (so month appears in dropdown)
  await ensureMonthDoc(currentUID, currentYM);

  const entry = {
    type,
    value,
    date,
    note,
    createdAt: Date.now(),
  };

  if (type === "savings") {
    entry.investment = investmentSelect.value;
    entry.desc = investmentLabel(entry.investment); // só pra exibir na lista
  } else {
    const desc = clampText(descInput.value);
    if (!desc) {
      setMsg(appMsg, "Digite a descrição (o que foi).");
      return;
    }
    entry.desc = desc;
  }

  if (type === "expense") {
    entry.kind = kindSelect.value;
    entry.payment = paymentSelect.value;

    // fixed recurring
    if (entry.kind === "fixed") {
      const dayOfMonth = Number(date.split("-")[2] || 1);
      await upsertRecurringFixed(currentUID, {
        desc: entry.desc,
        value: entry.value,
        payment: entry.payment,
        dayOfMonth
      });
    }
  }

  try {
    const entriesCol = collection(db, `users/${currentUID}/months/${currentYM}/entries`);
    await addDoc(entriesCol, entry);

    // clear inputs
    valueInput.value = "";
    descInput.value = "";
    noteInput.value = "";
    dateInput.value = todayISO();

    // Update dropdown (this month now exists / updatedAt)
    const months = await listExistingMonths(currentUID);
    buildMonthSelect(months, currentYM);

    // ensure realtime subscription running
    await loadMonth(currentYM);
  } catch (e) {
    console.error(e);
    setMsg(appMsg, friendlyError(e));
  }
});

/* =========================
   KPIs
   Your rule:
   saldoFinal = saldoInicial + receitas - despesas + aportes
   (aportes SOMAM)
========================= */
function renderKPIs() {
  let income = 0, expense = 0, savings = 0;

  for (const e of monthEntries) {
    if (e.type === "income") income += Number(e.value) || 0;
    if (e.type === "expense") expense += Number(e.value) || 0;
    if (e.type === "savings") savings += Number(e.value) || 0;
  }

  const baseClosing = carryIn + income - expense + savings;

  kpiIncome.textContent = brl(income);
  kpiExpense.textContent = brl(expense);
  kpiSavings.textContent = brl(savings);
  kpiBalance.textContent = brl(baseClosing);

  return baseClosing;
}

/* =========================
   List render
========================= */
function renderList() {
  const filter = listFilter.value;
  const rows = (filter === "all") ? monthEntries : monthEntries.filter(e => e.type === filter);

  list.innerHTML = "";

  if (rows.length === 0) {
    const p = document.createElement("p");
    p.className = "msg";
    p.textContent = "Sem lançamentos neste mês.";
    list.appendChild(p);
    return;
  }

  for (const e of rows) {
    const div = document.createElement("div");
    div.className = "item";

    const badge = document.createElement("span");
    badge.className = "badge";
    badge.textContent =
      e.type === "income" ? "Receita" :
      e.type === "expense" ? (e.kind === "fixed" ? "Despesa fixa" : "Despesa variável") :
      "Aporte";

    const meta = document.createElement("div");
    meta.className = "meta";

    const title = document.createElement("div");
    title.className = "title";
    title.textContent = `${e.desc} — ${brl(Number(e.value) || 0)}`;

    const sub = document.createElement("div");
    sub.className = "sub";
    const pay = e.type === "expense" ? ` • ${e.payment}` : "";
    const note = e.note ? ` • ${e.note}` : "";
    const inv = e.type === "savings" && e.investment ? ` • ${investmentLabel(e.investment)}` : "";
    sub.textContent = `${e.date}${pay}${inv}${note}`;

    meta.appendChild(title);
    meta.appendChild(sub);

    const del = document.createElement("button");
    del.className = "btn danger";
    del.textContent = "Excluir";
    del.addEventListener("click", async () => {
      try {
        await deleteDoc(doc(db, `users/${currentUID}/months/${currentYM}/entries/${e.id}`));
      } catch (err) {
        console.error(err);
        setMsg(appMsg, friendlyError(err));
      }
    });

    div.appendChild(badge);
    div.appendChild(meta);
    div.appendChild(del);
    list.appendChild(div);
  }
}

/* =========================
   Month change watcher (always "today")
   - checks every 60 seconds
   - if month changed:
      * shows message
      * finalizes previous real month (apply yield)
      * if user was viewing the real month, auto-switch to new month
      * refresh dropdown to include new month
========================= */
async function handleMonthRolloverIfNeeded() {
  if (!currentUID) return;

  const nowYM = ymFromDate(new Date());
  if (nowYM === realYM) return;

  const prevRealYM = realYM;
  realYM = nowYM;

  // finalize previous real month (apply yield once)
  try {
    setMsg(appMsg, "O mês acabou — aplicando rendimentos e mudando para o próximo mês...");
    await finalizeMonthIfNeeded(currentUID, prevRealYM);
  } catch (e) {
    console.warn("Falha ao aplicar rendimento:", e);
  }

  // refresh dropdown
  const months = await listExistingMonths(currentUID);
  buildMonthSelect(months, currentYM);

  // only auto-switch if user was viewing the "current real month"
  if (currentYM === prevRealYM) {
    currentYM = nowYM;
    monthSelect.value = currentYM;
    await loadMonth(currentYM);
  }

  setTimeout(() => setMsg(appMsg, ""), 4500);
}

setInterval(() => {
  handleMonthRolloverIfNeeded().catch(console.warn);
}, 60_000);

/* =========================
   Auth state
========================= */
onAuthStateChanged(auth, async (user) => {
  console.log("Auth state:", user ? user.email : null);

  if (!user) {
    currentUID = null;
    authSection.classList.remove("hidden");
    appSection.classList.add("hidden");
    logoutBtn.classList.add("hidden");

    if (unsubscribeEntries) unsubscribeEntries();
    unsubscribeEntries = null;

    monthEntries = [];
    carryIn = 0;
    setMsg(appMsg, "");
    setMsg(kpiHint, "");
    kpiCarry.textContent = brl(0);
    renderKPIs();
    renderList();
    monthSelect.innerHTML = "";
    return;
  }

  currentUID = user.uid;
  authSection.classList.add("hidden");
  appSection.classList.remove("hidden");
  logoutBtn.classList.remove("hidden");

  await ensureUserSettings(currentUID);

  // start on real month (today)
  realYM = ymFromDate(new Date());
  currentYM = realYM;

  // dropdown: only existing months + current
  const months = await listExistingMonths(currentUID);
  buildMonthSelect(months, currentYM);

  // load current month
  await loadMonth(currentYM);

  // initial UI setup
  updateFormVisibility();

  // if month rollover happened while app open during login
  await handleMonthRolloverIfNeeded();
});
