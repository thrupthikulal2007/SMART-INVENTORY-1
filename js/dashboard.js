// js/dashboard.js — StoreWise Dashboard Page
"use strict";

const client = () => window.storeWiseSupabase;

let currentUser = null;
let allProducts = [];

// Expose globals for pos.js
Object.defineProperty(window, "currentUser",  { get: () => currentUser,  set: v => { currentUser = v; }, configurable: true });
Object.defineProperty(window, "allProducts",  { get: () => allProducts,  set: v => { allProducts = v; }, configurable: true });

function money(n) { return "\u20B9" + Number(n || 0).toFixed(2); }
function esc(v)   { return String(v ?? "").replace(/&/g,"&amp;").replace(/</g,"&lt;").replace(/>/g,"&gt;"); }

function showMessage(text, type) {
  const el = document.getElementById("message");
  if (!el) return;
  el.textContent = text || "";
  el.className = "message " + (type || "");
}

function greeting() {
  const h = new Date().getHours();
  if (h < 12) return "Good morning! \uD83D\uDC4B";
  if (h < 17) return "Good afternoon! \u2600\uFE0F";
  return "Good evening! \uD83C\uDF19";
}

function istDateStr(iso) {
  try { return new Date(iso).toLocaleDateString("en-CA", { timeZone: "Asia/Kolkata" }); }
  catch { return ""; }
}

function getExpiryLevel(product) {
  if (!product.expiry_date) return "none";
  const today = new Date(); today.setHours(0,0,0,0);
  const [y,m,d] = product.expiry_date.split("-").map(Number);
  const exp = new Date(y, m-1, d);
  const days = Math.ceil((exp - today) / 86400000);
  if (days < 0)  return "expired";
  if (days <= 7)  return "critical";
  if (days <= 30) return "warning";
  return "safe";
}

// ── Load products (with offline backup fallback) ─────────────────
async function loadProducts() {
  if (!navigator.onLine && window.StoreWiseBackup) {
    const snap = window.StoreWiseBackup.loadSnapshot();
    if (snap && Array.isArray(snap.products)) {
      allProducts = snap.products.filter((p) => !p.archived_at);
      renderInventoryStats();
      showMessage("🟠 Offline mode — showing cached backup.", "");
      return;
    }
  }

  let rows = [];
  let from = 0;
  const pageSize = 1000;
  while (true) {
    const { data, error } = await client()
      .from("products")
      .select("*")
      .is("archived_at", null)
      .order("name")
      .range(from, from + pageSize - 1);

    if (error) {
      const snap = window.StoreWiseBackup?.loadSnapshot();
      if (snap && Array.isArray(snap.products) && snap.products.length) {
        allProducts = snap.products.filter((p) => !p.archived_at);
        renderInventoryStats();
        showMessage("🟠 Offline backup loaded (" + error.message + ")", "");
        return;
      }
      showMessage("Could not load products: " + error.message, "error");
      return;
    }

    const batch = data || [];
    rows = rows.concat(batch);
    if (batch.length < pageSize) break;
    from += pageSize;
  }

  allProducts = rows;
  if (window.StoreWiseBackup) {
    window.StoreWiseBackup.saveSnapshot({ products: rows });
  }
  renderInventoryStats();
}

function renderInventoryStats() {
  const total   = allProducts.length;
  const stock   = allProducts.reduce((s,p) => s + Math.round(Number(p.quantity||0)), 0);
  const low     = allProducts.filter(p => { const q=Math.round(Number(p.quantity||0)); return q>0 && q<=Math.round(Number(p.low_stock_threshold||0)); }).length;
  const out     = allProducts.filter(p => Math.round(Number(p.quantity||0))<=0).length;
  let expiring=0, expired=0;
  allProducts.forEach(p => {
    const lv = getExpiryLevel(p);
    if (lv === "expired") expired++;
    else if (lv === "critical" || lv === "warning") expiring++;
  });

  document.getElementById("productCount").textContent    = total;
  document.getElementById("stockCount").textContent      = Math.round(stock).toLocaleString("en-IN");
  document.getElementById("lowStockCount").textContent   = low;
  document.getElementById("outStockCount").textContent   = out;
  document.getElementById("expiringSoonCount").textContent = expiring;
  document.getElementById("expiredCount").textContent    = expired;
  document.getElementById("qaLowStockCount").textContent = low + " items need reorder";

  // Expiry banner
  const banner = document.getElementById("expiryAlertBanner");
  if (expired > 0 || expiring > 0) {
    banner.style.display = "flex";
    const parts = [];
    if (expired > 0) parts.push(`<strong>${expired}</strong> expired`);
    if (expiring > 0) parts.push(`<strong>${expiring}</strong> expiring soon`);
    document.getElementById("expiryAlertText").innerHTML = "\u26A0\uFE0F " + parts.join(" &amp; ") + " — take action now!";
  } else {
    banner.style.display = "none";
  }

  renderLowStockPanel();
  renderCategoryBreakdown();
}

function renderLowStockPanel() {
  const needsAction = allProducts
    .filter(p => Number(p.quantity) <= Number(p.low_stock_threshold))
    .sort((a,b) => Number(a.quantity) - Number(b.quantity))
    .slice(0, 8);

  const el = document.getElementById("lowStockList");
  if (!needsAction.length) {
    el.innerHTML = `<p style="color:var(--muted);font-size:14px;text-align:center;padding:16px;">All products well stocked! \uD83C\uDF89</p>`;
    return;
  }
  el.innerHTML = needsAction.map(p => {
    const qty = Math.round(Number(p.quantity || 0));
    const cls = qty <= 0 ? "out" : "low";
    const badge = qty <= 0 ? "Out of stock" : `${qty} ${esc(p.unit)} left`;
    return `<div class="low-stock-row">
      <div>
        <strong>${esc(window.StoreWiseI18n?.localizeProductName ? window.StoreWiseI18n.localizeProductName(p.name) : p.name)}</strong>
        <small style="color:var(--muted);display:block;">${esc(window.StoreWiseI18n?.localizeCategory ? window.StoreWiseI18n.localizeCategory(p.category) : p.category)}</small>
      </div>
      <span class="status ${cls}">${badge}</span>
    </div>`;
  }).join("");
}

function renderCategoryBreakdown() {
  const cats = {};
  allProducts.forEach(p => {
    if (!cats[p.category]) cats[p.category] = { count: 0, stock: 0 };
    cats[p.category].count++;
    cats[p.category].stock += Math.round(Number(p.quantity||0));
  });

  const icons = { Groceries: "\uD83C\uDF3E", Beverages: "\uD83E\uDD64", Snacks: "\uD83C\uDF7F", "Household items": "\uD83C\uDFE0" };
  const el = document.getElementById("categoryBreakdown");
  if (!Object.keys(cats).length) {
    el.innerHTML = `<p style="color:var(--muted);font-size:14px;">No products yet.</p>`;
    return;
  }
  el.innerHTML = Object.entries(cats).map(([cat, data]) =>
    `<a class="cat-card" href="inventory.html?category=${encodeURIComponent(cat)}" title="View ${esc(cat)} items">
      <span class="cat-icon">${icons[cat] || "\uD83D\uDCE6"}</span>
      <strong>${esc(window.StoreWiseI18n?.localizeCategory ? window.StoreWiseI18n.localizeCategory(cat) : cat)}</strong>
      <span>${data.count} products</span>
      <span style="color:var(--muted);font-size:12px;">${Math.round(data.stock)} units</span>
      <small class="card-hint">View items →</small>
    </a>`
  ).join("");
}

// ── Load today's sales (with offline backup fallback) ────────────
async function loadTodaySales() {
  const today = new Date().toLocaleDateString("en-CA", { timeZone: "Asia/Kolkata" });
  let sales = null;

  if (!navigator.onLine && window.StoreWiseBackup) {
    const snap = window.StoreWiseBackup.loadSnapshot();
    if (snap && Array.isArray(snap.sales)) {
      const itemsBySale = new Map();
      (snap.sale_items || []).forEach((it) => {
        if (!itemsBySale.has(it.sale_id)) itemsBySale.set(it.sale_id, []);
        itemsBySale.get(it.sale_id).push(it);
      });
      sales = snap.sales
        .filter((s) => istDateStr(s.sale_date || s.created_at) === today)
        .map((s) => ({ ...s, sale_items: itemsBySale.get(s.id) || [] }));
    }
  } else {
    const { data, error } = await client()
      .from("sales")
      .select("*, sale_items(*)")
      .gte("sale_date", today + "T00:00:00+05:30")
      .order("sale_date", { ascending: false })
      .limit(50);

    if (!error) sales = data || [];
  }

  if (!sales) return;

  const completed = (sales || []).filter(s => !s.status || s.status === "completed");
  let revenue = 0, profit = 0;

  completed.forEach(s => {
    revenue += Number(s.total_amount || 0);
    (s.sale_items || []).forEach(it => {
      profit += Number(it.line_total||0) - Number(it.unit_cost||0)*Number(it.quantity||0);
    });
  });

  document.getElementById("todayBills").textContent   = completed.length;
  document.getElementById("todayRevenue").textContent = money(revenue);
  const tpEl = document.getElementById("todayProfit");
  tpEl.textContent = money(profit);
  tpEl.classList.remove("accent-green", "accent-danger");
  tpEl.classList.add(profit >= 0 ? "accent-green" : "accent-danger");

  // Load monthly overview
  loadMonthlyFinancials();

  // Recent bills list (last 5)
  const listEl = document.getElementById("recentSalesList");
  const recent = completed.slice(0, 5);
  if (!recent.length) {
    listEl.innerHTML = `<p style="color:var(--muted);font-size:14px;text-align:center;padding:16px;">No sales yet today.</p>`;
  } else {
    let khataMap = new Map();
    try {
      const ledger = JSON.parse(localStorage.getItem("storewise_khata_ledger") || "[]");
      if (Array.isArray(ledger)) {
        ledger.forEach((e) => { if (e && e.bill_number) khataMap.set(String(e.bill_number).trim(), e); });
      }
    } catch {}

    listEl.innerHTML = recent.map(s => {
      const t = new Date(s.sale_date || s.created_at).toLocaleTimeString("en-IN", { timeZone:"Asia/Kolkata", hour:"2-digit", minute:"2-digit" });
      const rawPm = (s.payment_method || "").toLowerCase();
      const kEntry = s.bill_number ? khataMap.get(String(s.bill_number).trim()) : null;
      let badgeCls = `pay-${rawPm}`;
      let badgeLabel = s.payment_method || "";
      if (rawPm === "credit" || kEntry) {
        const due = kEntry ? Number(kEntry.due_amount || 0) : Number(s.total_amount || 0);
        if (due > 0) {
          badgeCls = "pay-credit";
          badgeLabel = "Udhar (Pending)";
        } else {
          badgeCls = "pay-cash";
          badgeLabel = "Khata (Paid)";
        }
      }
      return `<div class="recent-sale-row">
        <div>
          <strong>${esc(s.bill_number || "—")}</strong>
          <small style="color:var(--muted);display:block;">${t}</small>
        </div>
        <div style="text-align:right;">
          <strong>${money(s.total_amount)}</strong>
          <small style="display:block;"><span class="pay-badge ${badgeCls}">${esc(badgeLabel)}</span></small>
        </div>
      </div>`;
    }).join("");
  }
}

// ── Monthly Financial Overview (Spent vs Revenue vs Profit) ──────
async function loadMonthlyFinancials() {
  const now = new Date();
  const currentMonthStr = now.toLocaleDateString("en-CA", { timeZone: "Asia/Kolkata" }).slice(0, 7);
  const monthName = now.toLocaleDateString("en-IN", { month: "long" });

  const labelEl = document.getElementById("dashMonthName");
  if (labelEl) labelEl.textContent = monthName;

  try {
    const { data: sales } = await client()
      .from("sales")
      .select("*, sale_items(*)")
      .gte("sale_date", currentMonthStr + "-01T00:00:00+05:30")
      .order("sale_date", { ascending: false });

    const completed = (sales || []).filter(s => !s.status || s.status === "completed");
    let monthRev = 0, monthProfit = 0;

    completed.forEach(s => {
      monthRev += Number(s.total_amount || 0);
      (s.sale_items || []).forEach(it => {
        monthProfit += Number(it.line_total || 0) - Number(it.unit_cost || 0) * Number(it.quantity || 0);
      });
    });

    const { data: moves } = await client()
      .from("stock_movements")
      .select("product_id, quantity_change, movement_type, created_at")
      .gte("created_at", currentMonthStr + "-01T00:00:00+05:30");

    let monthSpent = 0;
    const prodMap = new Map((allProducts || []).map(p => [p.id, p]));

    (moves || []).forEach(m => {
      if (Number(m.quantity_change) > 0 && ["purchase", "initial_stock", "adjustment"].includes(m.movement_type)) {
        const prod = prodMap.get(m.product_id);
        const cost = prod ? Number(prod.purchase_price || 0) : 0;
        monthSpent += Number(m.quantity_change) * cost;
      }
    });

    const elSpent = document.getElementById("dashMonthSpent");
    const elRev = document.getElementById("dashMonthRevenue");
    const elProfit = document.getElementById("dashMonthProfit");

    if (elSpent) elSpent.textContent = money(monthSpent);
    if (elRev) elRev.textContent = money(monthRev);
    if (elProfit) {
      elProfit.textContent = money(monthProfit);
      elProfit.classList.remove("accent-green", "accent-danger");
      elProfit.classList.add(monthProfit >= 0 ? "accent-green" : "accent-danger");
    }
  } catch (e) {
    console.warn("Could not load monthly financials:", e);
  }
}

// ── Stat cards → navigate to inventory with filter ──────────────
function setupStatCardNav() {
  document.querySelectorAll(".stat-card.clickable[data-href]").forEach(card => {
    card.addEventListener("click", () => {
      window.location.href = card.dataset.href;
    });
    card.style.cursor = "pointer";
  });
}

// ── DOMContentLoaded ─────────────────────────────────────────────
document.addEventListener("DOMContentLoaded", async () => {
  if (!client()) {
    showMessage(window.storeWiseSupabaseError || "Configure Supabase.", "error");
    return;
  }

  let user = null;
  if (window.StoreWiseBackup && typeof window.StoreWiseBackup.resolveUser === "function") {
    const resolved = await window.StoreWiseBackup.resolveUser(client());
    user = resolved.user;
  } else {
    let { data } = await client().auth.getUser();
    if (!data?.user) {
      const { data: sData } = await client().auth.getSession();
      if (sData?.session?.user) data = { user: sData.session.user };
    }
    user = data?.user || null;
  }
  if (!user) {
    // Preserve any Supabase auth query/hash (e.g., confirmation errors or tokens) when forwarding to login
    const suffix = (window.location.search || "") + (window.location.hash || "");
    window.location.replace("login.html" + suffix);
    return;
  }

  // Clean up any #access_token=... hash left by an email confirmation redirect
  if (window.location.hash && window.location.hash.includes("access_token")) {
    try {
      window.history.replaceState(null, "", window.location.pathname + (window.location.search || ""));
    } catch {}
  }

  currentUser = user;
  const name = currentUser.user_metadata?.shop_name ||
               currentUser.user_metadata?.full_name ||
               currentUser.email;

  document.getElementById("welcomeHeading").textContent = greeting();
  document.getElementById("welcomeText").textContent    = "Welcome back, " + name + "!";

  // Theme
  if (localStorage.getItem("storewise_theme") === "dark") {
    document.body.classList.add("dark");
  }
  document.getElementById("themeButton").addEventListener("click", () => {
    document.body.classList.toggle("dark");
    const dark = document.body.classList.contains("dark");
    localStorage.setItem("storewise_theme", dark ? "dark" : "light");
  });

  // Logout
  document.getElementById("logoutButton").addEventListener("click", async () => {
    await client().auth.signOut();
    window.location.replace("login.html");
  });

  // Refresh
  document.getElementById("refreshBtn").addEventListener("click", async () => {
    await loadProducts();
    await loadTodaySales();
    showMessage("Dashboard refreshed.", "success");
  });

  // Quick action — New Sale
  document.getElementById("qaNewSale").addEventListener("click", () => {
    const btn = document.getElementById("quickSaleButton");
    if (btn) btn.click();
  });

  setupStatCardNav();

  window.addEventListener("storewise:languagechange", () => {
    renderInventoryStats();
  });
  window.addEventListener("storewise:khatachange", () => {
    loadTodaySales();
  });

  // Load products first so loadMonthlyFinancials() has product costs ready
  showMessage("Loading dashboard\u2026");
  await loadProducts();
  await loadTodaySales();
  showMessage("");

  // Realtime: refresh when products or sales change
  client()
    .channel("dashboard-products")
    .on("postgres_changes", { event: "*", schema: "public", table: "products" }, async () => {
      await loadProducts();
      await loadMonthlyFinancials();
    })
    .on("postgres_changes", { event: "*", schema: "public", table: "sales" }, () => loadTodaySales())
    .subscribe();
});

