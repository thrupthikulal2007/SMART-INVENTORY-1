// ============================================================
//  StoreWise – Wholesale Supplier Reorder Page Controller
//  Manages:
//  - Real-time stock status vs threshold calculations
//  - Historical procurement intelligence (how much was ordered, sold, last date)
//  - Interactive wholesale purchase order generation & CSV export
// ============================================================

(function () {
  "use strict";

  const client = () => window.storeWiseSupabase;

  let currentUser = null;
  let allProducts = [];
  let stockMovements = [];
  let currentFilter = "low_stock"; // "low_stock" | "out_of_stock" | "all"
  let currentCategory = "all";
  let searchQuery = "";

  // User-adjusted order quantities and unit costs: { [productId]: number }
  const customOrderQtys = {};
  const customUnitCosts = {};
  // Selected items: Set of productIds
  const selectedProductIds = new Set();

  function fmt(n) {
    return "₹" + Number(n || 0).toFixed(2);
  }

  function escHtml(v) {
    return String(v ?? "").replace(
      /[&<>"']/g,
      (c) =>
        ({ "&": "&amp;", "<": "&lt;", ">": "&gt;", '"': "&quot;", "'": "&#39;" }[c])
    );
  }

  const LOCAL_ORDERS_KEY = "storewise_purchase_orders_v1";
  const LOCAL_RECEIVED_KEY = "storewise_received_po_ids_v1";
  const LOCAL_CANCELLED_KEY = "storewise_cancelled_po_ids_v1";
  const LOCAL_HIDDEN_KEY = "storewise_hidden_po_ids_v1";
  const SAVED_GMAILS_KEY = "storewise_saved_gmails_v1";
  const SENDER_GMAIL_KEY = "storewise_sender_gmail_v1";

  function loadSavedGmails() {
    const list = loadJsonStorage(SAVED_GMAILS_KEY, []);
    if (!Array.isArray(list)) return [];
    return list
      .filter((g) => g && g.email)
      .sort((a, b) => (b.count || 0) - (a.count || 0) || (b.lastUsed || 0) - (a.lastUsed || 0));
  }

  function rememberGmail(email, label = "") {
    const clean = String(email || "").trim().toLowerCase();
    if (!clean || !/^[^\s@]+@[^\s@]+\.[^\s@]+$/.test(clean)) return;

    const list = loadSavedGmails();
    const existing = list.find((g) => g.email.toLowerCase() === clean);
    if (existing) {
      existing.count = (existing.count || 0) + 1;
      existing.lastUsed = Date.now();
      if (label && !existing.label) existing.label = label.trim();
      else if (label) existing.label = label.trim();
    } else {
      list.unshift({
        email: clean,
        label: String(label || "").trim(),
        count: 1,
        lastUsed: Date.now()
      });
    }
    saveJsonStorage(SAVED_GMAILS_KEY, list.slice(0, 20));
    renderSavedGmails();
  }

  function removeSavedGmail(email) {
    const clean = String(email || "").trim().toLowerCase();
    const next = loadSavedGmails().filter((g) => g.email.toLowerCase() !== clean);
    saveJsonStorage(SAVED_GMAILS_KEY, next);
    renderSavedGmails();
  }

  function renderSavedGmails() {
    const list = loadSavedGmails();
    const datalist = document.getElementById("savedGmailsList");
    if (datalist) {
      datalist.innerHTML = list
        .map((g) => `<option value="${escHtml(g.email)}">${escHtml(g.label || g.email)}</option>`)
        .join("");
    }

    const chipsWrap = document.getElementById("savedGmailsChips");
    if (!chipsWrap) return;

    if (!list.length) {
      chipsWrap.innerHTML = "";
      return;
    }

    chipsWrap.innerHTML = list
      .slice(0, 8)
      .map(
        (g) => `
        <span class="saved-gmail-chip" data-email="${escHtml(g.email)}" data-label="${escHtml(g.label || "")}" title="Click to use ${escHtml(g.email)} (used ${g.count || 1}x)">
          <span class="saved-gmail-chip-text">${escHtml(g.label ? `${g.label} (${g.email})` : g.email)}</span>
          <button type="button" class="saved-gmail-chip-del" data-del-email="${escHtml(g.email)}" title="Remove saved Gmail">&times;</button>
        </span>`
      )
      .join("");
  }

  function loadJsonStorage(key, fallback) {
    try {
      const val = JSON.parse(localStorage.getItem(key) || "null");
      return val === null ? fallback : val;
    } catch {
      return fallback;
    }
  }

  function saveJsonStorage(key, val) {
    try {
      localStorage.setItem(key, JSON.stringify(val));
    } catch {
      // Ignore storage quota errors
    }
  }

  function getSelectedOrderLines() {
    return getFilteredProducts()
      .filter((p) => selectedProductIds.has(p.id))
      .map((p) => {
        const orderQty = customOrderQtys[p.id] !== undefined
          ? Math.round(Number(customOrderQtys[p.id]))
          : computeDefaultOrderQty(p);
        const cost = customUnitCosts[p.id] !== undefined
          ? Math.max(0, Number(customUnitCosts[p.id]))
          : Math.max(0, Number(p.purchase_price || 0));
        return {
          product: p,
          orderQty,
          cost,
          lineCost: orderQty * cost
        };
      })
      .filter((line) => line.orderQty > 0);
  }

  function updateSelectionCounters() {
    const filtered = getFilteredProducts();
    let visSelected = 0;
    let visBudget = 0;

    filtered.forEach((p) => {
      if (selectedProductIds.has(p.id)) {
        visSelected++;
        const q = customOrderQtys[p.id] !== undefined ? customOrderQtys[p.id] : computeDefaultOrderQty(p);
        const c = customUnitCosts[p.id] !== undefined ? customUnitCosts[p.id] : Math.max(0, Number(p.purchase_price || 0));
        visBudget += q * c;
      }
    });

    const btnCountEl = document.getElementById("selectedOrderCount");
    const visSelEl = document.getElementById("visibleSelectedCount");
    const budgetEl = document.getElementById("visibleBudgetAmount");
    const selectAllEl = document.getElementById("selectAllCheckbox");

    if (btnCountEl) btnCountEl.textContent = String(visSelected);
    if (visSelEl) visSelEl.textContent = String(visSelected);
    if (budgetEl) budgetEl.textContent = fmt(visBudget);
    if (selectAllEl) {
      selectAllEl.checked = filtered.length > 0 && visSelected === filtered.length;
    }
  }

  // ── Load Data from Supabase (with offline backup fallback) ──
  async function loadReorderData() {
    try {
      if (!navigator.onLine && window.StoreWiseBackup) {
        const snap = window.StoreWiseBackup.loadSnapshot();
        if (snap && Array.isArray(snap.products)) {
          allProducts = snap.products.filter((p) => !p.archived_at);
          window.allProducts = allProducts;
          stockMovements = snap.stock_movements || [];
          allProducts.forEach((p) => {
            if (Number(p.quantity || 0) <= Number(p.low_stock_threshold || 0)) {
              selectedProductIds.add(p.id);
            }
          });
          renderSummaryStats();
          renderReorderTable();
          await loadRecentOrders();
          return;
        }
      }

      // 1. Fetch products (paginated past 1000 rows)
      let prods = [];
      let from = 0;
      const pageSize = 1000;
      while (true) {
        const { data: batch, error: pErr } = await client()
          .from("products")
          .select("*")
          .is("archived_at", null)
          .order("name", { ascending: true })
          .range(from, from + pageSize - 1);

        if (pErr) throw pErr;
        const rows = batch || [];
        prods = prods.concat(rows);
        if (rows.length < pageSize) break;
        from += pageSize;
      }
      allProducts = prods;
      window.allProducts = allProducts;

      // 2. Fetch stock movements for order history
      try {
        const { data: moves } = await client()
          .from("stock_movements")
          .select("product_id, quantity_change, movement_type, reason, created_at")
          .order("created_at", { ascending: true });
        stockMovements = moves || [];
      } catch (e) {
        stockMovements = [];
      }

      if (window.StoreWiseBackup) {
        window.StoreWiseBackup.saveSnapshot({
          products: allProducts,
          stock_movements: stockMovements
        });
      }

      // Initialize selection: default select all low/out-of-stock items
      allProducts.forEach((p) => {
        const qty = Number(p.quantity || 0);
        const thr = Number(p.low_stock_threshold || 0);
        if (qty <= thr) {
          selectedProductIds.add(p.id);
        }
      });

      renderSummaryStats();
      renderReorderTable();
      await loadRecentOrders();
    } catch (err) {
      const snap = window.StoreWiseBackup?.loadSnapshot();
      if (snap && Array.isArray(snap.products) && snap.products.length) {
        allProducts = snap.products.filter((p) => !p.archived_at);
        window.allProducts = allProducts;
        stockMovements = snap.stock_movements || [];
        allProducts.forEach((p) => {
          if (Number(p.quantity || 0) <= Number(p.low_stock_threshold || 0)) {
            selectedProductIds.add(p.id);
          }
        });
        renderSummaryStats();
        renderReorderTable();
        await loadRecentOrders();
        return;
      }
      console.error("Failed to load reorder data:", err);
      const tbody = document.getElementById("reorderTableBody");
      if (tbody) {
        tbody.innerHTML = `<tr><td colspan="9" style="text-align:center;padding:24px;color:#dc2626;">Failed to load inventory: ${escHtml(err.message)}</td></tr>`;
      }
    }
  }

  // ── Compute Procurement History Per Product ─────────────────
  function getProductProcurementStats(productId) {
    const moves = stockMovements.filter((m) => m.product_id === productId);
    let originalOrdered = 0;
    let lastOrderDate = null;

    moves.forEach((m) => {
      const chg = Number(m.quantity_change || 0);
      const typ = m.movement_type || "";
      if (chg > 0 && (typ === "initial_stock" || typ === "purchase" || typ === "adjustment")) {
        originalOrdered += chg;
        if (!lastOrderDate || new Date(m.created_at) > new Date(lastOrderDate)) {
          lastOrderDate = m.created_at;
        }
      }
    });

    return { originalOrdered, lastOrderDate };
  }

  // ── Compute Recommended Order Quantity ──────────────────────
  function computeDefaultOrderQty(product) {
    const qty = Number(product.quantity || 0);
    const thr = Number(product.low_stock_threshold || 5);

    if (qty <= 0) {
      // Out of stock: suggest just enough to reach safe threshold (minimum 1 unit, never arbitrary 20 or 35!)
      return Math.max(1, Math.ceil(thr));
    }
    // Low stock: suggest only the exact deficit to restore stock to threshold
    return Math.max(1, Math.ceil(thr - qty));
  }

  // ── Summary KPI Cards ───────────────────────────────────────
  function renderSummaryStats() {
    let reorderCount = 0;
    let outOfStockCount = 0;
    let totalBudget = 0;
    let totalUnits = 0;

    allProducts.forEach((p) => {
      const qty = Math.round(Number(p.quantity || 0));
      const thr = Math.round(Number(p.low_stock_threshold || 0));
      const isReorder = qty <= thr;

      if (qty <= 0) outOfStockCount++;
      if (isReorder) {
        reorderCount++;
        const orderQty = customOrderQtys[p.id] !== undefined
          ? Math.round(Number(customOrderQtys[p.id]))
          : computeDefaultOrderQty(p);
        const cost = customUnitCosts[p.id] !== undefined
          ? Math.max(0, Number(customUnitCosts[p.id]))
          : Math.max(0, Number(p.purchase_price || 0));
        totalBudget += orderQty * cost;
        totalUnits += orderQty;
      }
    });

    const elCount = document.getElementById("statReorderCount");
    const elOut = document.getElementById("statOutOfStockCount");
    const elBudget = document.getElementById("statTotalBudget");
    const elUnits = document.getElementById("statTotalUnits");

    if (elCount) elCount.textContent = String(reorderCount);
    if (elOut) elOut.textContent = String(outOfStockCount);
    if (elBudget) elBudget.textContent = fmt(totalBudget);
    if (elUnits) elUnits.textContent = String(totalUnits);
  }

  // ── Filter Products ─────────────────────────────────────────
  function getFilteredProducts() {
    return allProducts.filter((p) => {
      const qty = Number(p.quantity || 0);
      const thr = Number(p.low_stock_threshold || 0);

      // Urgency filter tab
      if (currentFilter === "low_stock" && qty > thr) return false;
      if (currentFilter === "out_of_stock" && qty > 0) return false;

      // Category filter
      if (currentCategory !== "all" && p.category !== currentCategory) return false;

      // Search text
      if (searchQuery) {
        const text = [p.name, p.brand, p.sku, p.category].filter(Boolean).join(" ").toLowerCase();
        if (!text.includes(searchQuery)) return false;
      }

      return true;
    });
  }

  // ── Render Reorder Table ────────────────────────────────────
  function renderReorderTable() {
    const tbody = document.getElementById("reorderTableBody");
    const countEl = document.getElementById("visibleRowCount");
    const budgetEl = document.getElementById("visibleBudgetAmount");
    if (!tbody) return;

    const filtered = getFilteredProducts();

    let visibleBudget = 0;

    if (countEl) countEl.textContent = String(filtered.length);

    if (!filtered.length) {
      const hasFilters = Boolean(searchQuery || currentCategory !== "all" || currentFilter !== "all");
      const filterDetails = [];
      if (currentFilter !== "all") filterDetails.push(`Tab: ${currentFilter.replace("_", " ")}`);
      if (currentCategory !== "all") filterDetails.push(`Category: ${currentCategory}`);
      if (searchQuery) filterDetails.push(`Search: "${searchQuery}"`);

      tbody.innerHTML = `
        <tr>
          <td colspan="9" style="text-align:center; padding:36px; color:var(--muted);">
            No items matching the selected filters.${filterDetails.length ? `<br><small>(${escHtml(filterDetails.join(" • "))})</small>` : ""}<br>
            <small>${currentFilter === "low_stock" || currentFilter === "out_of_stock" ? "All items in this view are sufficiently stocked! 🎉" : "Try clearing your search or category filter."}</small>
            ${hasFilters ? `<div style="margin-top:12px;"><button type="button" id="resetReorderFiltersBtn" class="secondary-button" style="margin:0; font-size:13px;">🔄 Reset Filters &amp; Show All Products</button></div>` : ""}
          </td>
        </tr>`;
      updateSelectionCounters();
      return;
    }

    tbody.innerHTML = filtered
      .map((p) => {
        const qty = Math.round(Number(p.quantity || 0));
        const thr = Math.round(Number(p.low_stock_threshold || 0));
        const cost = customUnitCosts[p.id] !== undefined
          ? Math.max(0, Number(customUnitCosts[p.id]))
          : Math.max(0, Number(p.purchase_price || 0));
        const isOut = qty <= 0;
        const isLow = qty <= thr;
        const isChecked = selectedProductIds.has(p.id);

        const orderQty = customOrderQtys[p.id] !== undefined
          ? Math.round(Number(customOrderQtys[p.id]))
          : computeDefaultOrderQty(p);

        const lineCost = orderQty * cost;
        if (isChecked) visibleBudget += lineCost;

        // Procurement intelligence
        const { originalOrdered, lastOrderDate } = getProductProcurementStats(p.id);
        const originalInt = Math.round(originalOrdered);
        const sold = Math.max(0, originalInt - qty);

        const lastDateFormatted = lastOrderDate
          ? new Date(lastOrderDate).toLocaleDateString("en-IN", {
              day: "numeric",
              month: "short",
              year: "numeric"
            })
          : (p.created_at ? new Date(p.created_at).toLocaleDateString("en-IN", { day: "numeric", month: "short", year: "numeric" }) : "Recent");

        return `
          <tr data-pid="${p.id}" class="${isOut ? "reorder-row-out" : isLow ? "reorder-row-low" : ""}">
            <td style="text-align:center;">
              <input type="checkbox" class="row-select-checkbox" data-pid="${p.id}" ${isChecked ? "checked" : ""}>
            </td>
            <td>
              <strong>${escHtml(window.StoreWiseI18n?.localizeProductName ? window.StoreWiseI18n.localizeProductName(p.name) : p.name)}</strong>
              ${p.brand ? `<br><small style="color:var(--muted);">${escHtml(p.brand)}</small>` : ""}
              ${p.sku ? `<small style="color:var(--muted);"> • SKU: ${escHtml(p.sku)}</small>` : ""}
            </td>
            <td>${escHtml(window.StoreWiseI18n?.localizeCategory ? window.StoreWiseI18n.localizeCategory(p.category) : p.category)}</td>
            <td>
              <span class="status ${isOut ? "status-danger" : isLow ? "status-warning" : "status-success"}" style="font-size:12px; font-weight:700;">
                ${qty} ${escHtml(window.StoreWiseI18n?.localizeUnit ? window.StoreWiseI18n.localizeUnit(p.unit) : p.unit)}
              </span>
            </td>
            <td>${thr} ${escHtml(p.unit)}</td>
            <td style="font-size:12px; color:var(--muted); line-height:1.4;">
              <div>Ordered: <strong>${originalInt > 0 ? originalInt : qty} ${escHtml(p.unit)}</strong></div>
              <div>Sold: <strong>${sold} ${escHtml(p.unit)}</strong></div>
              <div style="font-size:11px;">Last: ${lastDateFormatted}</div>
            </td>
            <td>
              <div class="reorder-stepper">
                <button type="button" class="reorder-step-btn" data-step="-1" data-pid="${p.id}" title="Decrease qty">−</button>
                <input type="number" min="0" step="1" class="reorder-qty-input"
                       data-pid="${p.id}"
                       data-cost="${cost}"
                       value="${orderQty}">
                <button type="button" class="reorder-step-btn" data-step="1" data-pid="${p.id}" title="Increase qty">+</button>
              </div>
              <small style="color:var(--muted); font-size:12px; margin-left:4px;">${escHtml(p.unit)}</small>
            </td>
            <td>
              <input type="number" min="0" step="0.01" class="reorder-cost-input"
                     data-pid="${p.id}"
                     value="${cost.toFixed(2)}"
                     title="${cost <= 0 ? "Purchase price is ₹0 — enter wholesale cost/unit to calculate budget" : "Edit wholesale cost/unit"}"
                     style="width:82px; padding:5px 6px; text-align:right; font-weight:600; border:1px solid ${cost <= 0 ? "#f59e0b" : "var(--border)"}; border-radius:6px; background:var(--panel); color:var(--text);">
              ${cost <= 0 ? `<small style="display:block; color:#d97706; font-size:10px; margin-top:2px;">Set cost/unit</small>` : ""}
            </td>
            <td style="text-align:right;">
              <strong class="line-cost ${isChecked ? "accent-green" : ""}" id="lineCost_${p.id}" style="${isChecked ? "" : "color:var(--muted);"} font-size:15px;">
                ${fmt(lineCost)}
              </strong>
            </td>
          </tr>`;
      })
      .join("");

    updateSelectionCounters();
  }

  // ── Build Formatted Purchase Order Message ──────────────────
  function buildPurchaseOrderMessage(lines, { orderNumber = "", supplierName = "", notes = "" } = {}) {
    const shopName =
      currentUser?.user_metadata?.shop_name ||
      currentUser?.user_metadata?.full_name ||
      "My Store";
    const dateStr = new Date().toLocaleDateString("en-IN", {
      day: "numeric",
      month: "short",
      year: "numeric"
    });

    const total = lines.reduce((sum, l) => sum + l.lineCost, 0);
    const headerLines = [
      `PURCHASE ORDER${orderNumber ? " #" + orderNumber : ""}`,
      `From: ${shopName}`,
      supplierName ? `To: ${supplierName}` : null,
      `Date: ${dateStr}`,
      `--------------------------------`
    ].filter(Boolean);

    const itemLines = lines.map((l, i) => {
      const ratePart = l.cost > 0 ? ` @ Rs.${l.cost.toFixed(2)} = Rs.${l.lineCost.toFixed(2)}` : "";
      return `${i + 1}. ${l.product.name} - ${l.orderQty} ${l.product.unit}${ratePart}`;
    });

    const footerLines = [
      `--------------------------------`,
      `Total Items: ${lines.length}`,
      total > 0 ? `Estimated Total: Rs.${total.toFixed(2)}` : null,
      notes ? `Note: ${notes}` : null,
      `Please confirm availability and delivery time.`
    ].filter(Boolean);

    return [...headerLines, ...itemLines, ...footerLines].join("\n");
  }

  let activeModalLines = [];
  let editingOrderNumber = null;
  let senderEmailStatus = { configured: false, senderEmail: "", serverReachable: false };
  let lastSavedOrderDispatch = null;

  async function fetchOrderApiJson(apiPath, options = {}) {
    const cleanPath = apiPath.startsWith("/") ? apiPath : "/" + apiPath;
    const isHttp = window.location.protocol === "http:" || window.location.protocol === "https:";
    const hostname = window.location.hostname || "";
    const isLocalHost =
      window.location.protocol === "file:" ||
      hostname === "localhost" ||
      hostname === "127.0.0.1";

    // Optional cloud email backend URL configured in js/config.js (for static global hosts like GitHub Pages/Netlify)
    const configuredBase = String(window.ORDER_EMAIL_API_URL || "").trim().replace(/\/+$/, "");

    const candidates = [];
    if (configuredBase) {
      candidates.push(configuredBase + cleanPath);
    }
    if (isHttp) {
      // Always try same-origin first so global Node deployments (Render/Railway/VPS) work automatically
      candidates.push(cleanPath);
    }
    if (isLocalHost) {
      const localFallback = ["http://localhost:3000" + cleanPath, "http://127.0.0.1:3000" + cleanPath];
      localFallback.forEach((u) => {
        if (!candidates.includes(u) && window.location.origin + cleanPath !== u) {
          candidates.push(u);
        }
      });
    }

    let res = null;
    for (const url of candidates) {
      try {
        const attempt = await fetch(url, options);
        // On static global hosts, same-origin /api/orders/* returns 404/405 HTML; try next candidate if any
        if ((attempt.status === 404 || attempt.status === 405) && url !== candidates[candidates.length - 1]) {
          continue;
        }
        res = attempt;
        break;
      } catch {
        res = null;
      }
    }

    if (!res) {
      throw new Error(
        isLocalHost
          ? "Local server on port 3000 is not running yet. Start run_storewise.bat or click 'Open Mail App' below."
          : "Email backend is not reachable on this global host yet. Host server.js on Render/Railway (or set ORDER_EMAIL_API_URL in js/config.js), or click 'Open Mail App' below."
      );
    }

    const rawText = await res.text();
    let data = null;
    if (rawText) {
      try {
        data = JSON.parse(rawText);
      } catch {
        data = null;
      }
    }

    if (!data) {
      if (res.status === 404 || res.status === 405 || !rawText) {
        throw new Error(
          isLocalHost
            ? "An older server window is still open on port 3000. Close the old terminal window and start run_storewise.bat."
            : "This global host is serving static files only (no /api/orders backend). Deploy server.js with SMTP_USER & SMTP_PASS, or click 'Open Mail App' below."
        );
      }
      throw new Error(`Unexpected server response (${res.status}).`);
    }

    if (!res.ok || !data.ok) {
      throw new Error(data.error || `Server error (${res.status})`);
    }
    return data;
  }

  function buildMailtoHref(email, orderNumber, message) {
    const shopName = currentUser?.user_metadata?.shop_name || "Smart Inventory Management System";
    const subject = encodeURIComponent(`Purchase Order ${orderNumber || ""} — ${shopName}`.trim());
    const body = encodeURIComponent(message || "");
    return `mailto:${encodeURIComponent(String(email || "").trim())}?subject=${subject}&body=${body}`;
  }

  function buildGmailComposeHref(email, orderNumber, message) {
    const shopName = currentUser?.user_metadata?.shop_name || "Smart Inventory Management System";
    const to = encodeURIComponent(String(email || "").trim());
    const su = encodeURIComponent(`Purchase Order ${orderNumber || ""} — ${shopName}`.trim());
    const body = encodeURIComponent(message || "");
    return `https://mail.google.com/mail/?view=cm&fs=1&to=${to}&su=${su}&body=${body}`;
  }

  async function loadSenderEmailStatus() {
    const sumEl = document.getElementById("poSenderSetupSummary");
    const emailInp = document.getElementById("poCfgSenderEmail");
    const msgEl = document.getElementById("poCfgStatusMsg");
    const detailsEl = document.getElementById("poSenderSetupDetails");
    try {
      const data = await fetchOrderApiJson("/api/orders/email-status");
      senderEmailStatus = { ...data, serverReachable: true };
      const savedSender = localStorage.getItem(SENDER_GMAIL_KEY) || "";
      if (emailInp) {
        if (data.senderEmail) {
          emailInp.value = data.senderEmail;
          localStorage.setItem(SENDER_GMAIL_KEY, data.senderEmail);
          rememberGmail(data.senderEmail, "Store Sender");
        } else if (savedSender) {
          emailInp.value = savedSender;
        }
      }
      if (sumEl) {
        sumEl.textContent = data.configured
          ? `✅ Auto-Email Ready (${data.senderEmail}) — Click to change`
          : `⚙️ Sender Gmail Setup (Click to paste 16-letter App Password)`;
      }
      if (msgEl) msgEl.textContent = "";
    } catch {
      senderEmailStatus = { configured: false, senderEmail: "", serverReachable: false };
      const savedSender = localStorage.getItem(SENDER_GMAIL_KEY) || "";
      if (emailInp && savedSender) emailInp.value = savedSender;
      if (sumEl) {
        sumEl.textContent = "⚙️ Store Sender Gmail (Optional 1-Time Setup)";
      }
      if (msgEl) msgEl.textContent = "";
      if (detailsEl) detailsEl.open = false;
    }
  }

  async function saveSenderEmailConfig() {
    const senderEmail = document.getElementById("poCfgSenderEmail")?.value.trim() || "";
    const appPassword = document.getElementById("poCfgAppPassword")?.value.trim() || "";
    const msgEl = document.getElementById("poCfgStatusMsg");
    const btn = document.getElementById("poSaveSenderCfgBtn");
    const shopName =
      currentUser?.user_metadata?.shop_name ||
      currentUser?.user_metadata?.full_name ||
      "Smart Inventory Management System";

    if (btn) { btn.disabled = true; btn.textContent = "Saving…"; }
    try {
      const data = await fetchOrderApiJson("/api/orders/email-config", {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({ senderEmail, appPassword, senderName: shopName })
      });

      senderEmailStatus = data;
      if (data.senderEmail) {
        localStorage.setItem(SENDER_GMAIL_KEY, data.senderEmail);
        rememberGmail(data.senderEmail, "Store Sender");
      }
      const sumEl = document.getElementById("poSenderSetupSummary");
      if (sumEl) sumEl.textContent = `✅ Auto-Email Ready (${data.senderEmail}) — Click to change`;
      if (msgEl) {
        msgEl.textContent = `✅ Saved! Orders will now send automatically from ${data.senderEmail}.`;
        msgEl.style.color = "#16a34a";
      }
      const passInp = document.getElementById("poCfgAppPassword");
      if (passInp) passInp.value = "";
      const detailsEl = document.getElementById("poSenderSetupDetails");
      if (detailsEl) detailsEl.open = false;
    } catch (err) {
      if (msgEl) {
        msgEl.textContent = "⚠️ " + err.message;
        msgEl.style.color = "#dc2626";
      }
    } finally {
      if (btn) { btn.disabled = false; btn.textContent = "💾 Save Gmail Setup"; }
    }
  }

  async function sendOrderEmailDirect({ toEmail, orderNumber, body }) {
    const shopName =
      currentUser?.user_metadata?.shop_name ||
      currentUser?.user_metadata?.full_name ||
      "Smart Inventory Management System";
    const subject = `Purchase Order ${orderNumber || ""} — ${shopName}`.trim();

    return fetchOrderApiJson("/api/orders/send-email", {
      method: "POST",
      headers: { "Content-Type": "application/json" },
      body: JSON.stringify({ toEmail, subject, body })
    });
  }

  function renderModalItemsPreview() {
    const countEl = document.getElementById("poItemCount");
    const totalEl = document.getElementById("poGrandTotal");
    const previewBody = document.getElementById("poItemsPreviewBody");

    const totalBudget = activeModalLines.reduce((sum, l) => sum + l.lineCost, 0);
    if (countEl) countEl.textContent = String(activeModalLines.length);
    if (totalEl) totalEl.textContent = fmt(totalBudget);

    if (previewBody) {
      if (!activeModalLines.length) {
        previewBody.innerHTML = `<tr><td colspan="5" style="text-align:center; padding:12px; color:var(--muted);">No items left in this order.</td></tr>`;
      } else {
        previewBody.innerHTML = activeModalLines
          .map(
            (l, idx) => `
            <tr>
              <td><strong>${escHtml(l.product.name)}</strong></td>
              <td>
                <div style="display:flex; align-items:center; gap:4px;">
                  <input type="number" min="1" step="1" class="po-modal-qty" data-idx="${idx}" value="${l.orderQty}" style="width:62px; margin-top:0; padding:4px 6px; text-align:center; font-weight:700;">
                  <small style="color:var(--muted);">${escHtml(l.product.unit)}</small>
                </div>
              </td>
              <td>${fmt(l.cost)}</td>
              <td style="text-align:right;"><strong class="po-modal-line-total" data-idx="${idx}">${fmt(l.lineCost)}</strong></td>
              <td style="text-align:center;">
                <button type="button" class="pos-remove-btn po-modal-remove" data-idx="${idx}" title="Remove item from order">✕</button>
              </td>
            </tr>`
          )
          .join("");
      }
    }
    refreshPlaceOrderPreview();
  }

  function refreshPlaceOrderPreview() {
    const name = document.getElementById("poSupplierName")?.value.trim() || "";
    const notes = document.getElementById("poNotes")?.value.trim() || "";
    const msgEl = document.getElementById("poMessagePreview");
    if (msgEl) {
      msgEl.value = buildPurchaseOrderMessage(activeModalLines, {
        orderNumber: editingOrderNumber || "",
        supplierName: name,
        notes
      });
    }
  }

  async function openPlaceOrderModal() {
    const lines = getSelectedOrderLines();
    if (!lines.length) {
      alert("Please select at least one item (checkbox checked) with Order Qty greater than 0.");
      return;
    }

    editingOrderNumber = null;
    activeModalLines = lines.map((l) => ({ ...l }));
    lastSavedOrderDispatch = null;

    const titleEl = document.getElementById("placeOrderTitle");
    if (titleEl) titleEl.textContent = "📦 Send & Place Wholesale Order";

    const errEl = document.getElementById("poFormError");
    const dispatchBox = document.getElementById("poDispatchBox");
    const confirmBtn = document.getElementById("confirmPlaceOrderBtn");
    const gmailBtn = document.getElementById("poGmailComposeBtn");
    const mailtoBtn = document.getElementById("poMailtoFallbackBtn");

    if (errEl) { errEl.style.display = "none"; errEl.textContent = ""; }
    if (dispatchBox) dispatchBox.style.display = "none";
    if (gmailBtn) gmailBtn.style.display = "none";
    if (mailtoBtn) mailtoBtn.style.display = "none";
    if (confirmBtn) {
      confirmBtn.disabled = false;
      confirmBtn.textContent = "📤 Save & Send Order";
      confirmBtn.style.display = "";
    }

    renderModalItemsPreview();
    renderSavedGmails();
    const modal = document.getElementById("placeOrderModal");
    if (modal) modal.style.display = "flex";
    await loadSenderEmailStatus();
    setTimeout(() => document.getElementById("poSupplierEmail")?.focus(), 60);
  }

  async function openEditOrderModal(orderNumber) {
    const order = cachedOrdersList.find((o) => o.order_number === orderNumber);
    if (!order) return;

    editingOrderNumber = order.order_number;
    lastSavedOrderDispatch = null;
    activeModalLines = (order.items || []).map((it) => {
      const prod = allProducts.find((p) => p.id === it.product_id);
      const qty = Math.max(1, Math.round(Number(it.quantity_ordered || 1)));
      const cost = Math.max(0, Number(it.unit_cost ?? prod?.purchase_price ?? 0));
      return {
        product: prod || { id: it.product_id, name: it.name || "Item", unit: it.unit || "pcs" },
        orderQty: qty,
        cost,
        lineCost: qty * cost
      };
    });

    const titleEl = document.getElementById("placeOrderTitle");
    if (titleEl) titleEl.textContent = `✏️ Update Order ${order.order_number}`;

    const emailInp = document.getElementById("poSupplierEmail");
    const nameInp = document.getElementById("poSupplierName");
    const phoneInp = document.getElementById("poSupplierPhone");
    const notesInp = document.getElementById("poNotes");

    if (emailInp) emailInp.value = order.email || "";
    if (nameInp) nameInp.value = order.supplier_name || "";
    if (phoneInp) phoneInp.value = order.phone || "";
    if (notesInp) notesInp.value = order.note || "";

    const errEl = document.getElementById("poFormError");
    const dispatchBox = document.getElementById("poDispatchBox");
    const confirmBtn = document.getElementById("confirmPlaceOrderBtn");
    const gmailBtn = document.getElementById("poGmailComposeBtn");
    const mailtoBtn = document.getElementById("poMailtoFallbackBtn");

    if (errEl) { errEl.style.display = "none"; errEl.textContent = ""; }
    if (dispatchBox) dispatchBox.style.display = "none";
    if (gmailBtn) gmailBtn.style.display = "none";
    if (mailtoBtn) mailtoBtn.style.display = "none";
    if (confirmBtn) {
      confirmBtn.disabled = false;
      confirmBtn.textContent = "💾 Update & Send Order";
      confirmBtn.style.display = "";
    }

    renderModalItemsPreview();
    renderSavedGmails();
    const modal = document.getElementById("placeOrderModal");
    if (modal) modal.style.display = "flex";
    await loadSenderEmailStatus();
  }

  function closePlaceOrderModal() {
    editingOrderNumber = null;
    const modal = document.getElementById("placeOrderModal");
    if (modal) modal.style.display = "none";
  }

  async function submitPlaceOrder() {
    const errEl = document.getElementById("poFormError");
    const showErr = (msg) => {
      if (errEl) {
        errEl.textContent = msg;
        errEl.style.display = msg ? "block" : "none";
      }
    };

    if (!activeModalLines.length) {
      showErr("Please keep at least one item in this order.");
      return;
    }

    const phone = document.getElementById("poSupplierPhone")?.value.trim() || "";
    const supplierName = document.getElementById("poSupplierName")?.value.trim() || "";
    const supplierEmail = document.getElementById("poSupplierEmail")?.value.trim() || "";
    const notes = document.getElementById("poNotes")?.value.trim() || "";
    const btn = document.getElementById("confirmPlaceOrderBtn");

    const hasValidEmail = Boolean(supplierEmail && /^[^\s@]+@[^\s@]+\.[^\s@]+$/.test(supplierEmail));

    if (!hasValidEmail) {
      showErr("Please enter a valid Supplier Email Address so the order can be sent.");
      document.getElementById("poSupplierEmail")?.focus();
      return;
    }

    // Store frequently used Gmail automatically
    rememberGmail(supplierEmail, supplierName);

    showErr("");
    if (btn) {
      btn.disabled = true;
      btn.textContent = editingOrderNumber ? "Updating & Sending Email…" : "Saving & Sending Email…";
    }

    const now = new Date();
    const isUpdate = Boolean(editingOrderNumber);
    const ymd = now.toLocaleDateString("en-CA", { timeZone: "Asia/Kolkata" }).replace(/-/g, "");
    const suffix = String(Math.floor(1000 + Math.random() * 9000));
    const orderNumber = editingOrderNumber || `PO-${ymd}-${suffix}`;

    const messageText =
      document.getElementById("poMessagePreview")?.value.trim() ||
      buildPurchaseOrderMessage(activeModalLines, { orderNumber, supplierName, notes });
    const finalMessage = messageText.includes(orderNumber)
      ? messageText
      : `Order #: ${orderNumber}\n${messageText}`;

    const totalCost = activeModalLines.reduce((sum, l) => sum + l.lineCost, 0);
    const metaPayload = {
      phone,
      email: supplierEmail,
      note: notes,
      total: Number(totalCost.toFixed(2)),
      updated_at: now.toISOString(),
      items: activeModalLines.map((l) => ({
        product_id: l.product.id,
        name: l.product.name,
        unit: l.product.unit,
        quantity_ordered: l.orderQty,
        unit_cost: l.cost
      }))
    };

    let savedPoId = "local_" + Date.now();
    let savedToDb = false;

    try {
      if (isUpdate) {
        const existingOrder = cachedOrdersList.find((o) => o.order_number === orderNumber);
        if (existingOrder?.id && !String(existingOrder.id).startsWith("local_")) {
          savedPoId = existingOrder.id;
          const { error: updErr } = await client()
            .from("purchase_orders")
            .update({
              supplier_name: supplierName || supplierEmail || `Supplier (${phone})`,
              notes: JSON.stringify(metaPayload)
            })
            .eq("id", existingOrder.id);
          if (!updErr) savedToDb = true;
        }
      } else {
        const { data: poData, error: poErr } = await client()
          .from("purchase_orders")
          .insert({
            user_id: currentUser.id,
            order_number: orderNumber,
            supplier_name: supplierName || supplierEmail || `Supplier (${phone})`,
            status: "ordered",
            order_date: now.toLocaleDateString("en-CA", { timeZone: "Asia/Kolkata" }),
            notes: JSON.stringify(metaPayload)
          })
          .select("id")
          .single();

        if (!poErr && poData?.id) {
          savedPoId = poData.id;
          const poItems = activeModalLines.map((l) => ({
            user_id: currentUser.id,
            purchase_order_id: poData.id,
            product_id: l.product.id,
            quantity_ordered: l.orderQty,
            unit_cost: l.cost
          }));
          const { error: itemsErr } = await client().from("purchase_order_items").insert(poItems);
          if (!itemsErr) savedToDb = true;
        }
      }
    } catch {
      // Fallback saved cleanly in localStorage below
    }

    // Save or update local copy so edits, phone, email & quick actions persist immediately
    const localOrders = loadJsonStorage(LOCAL_ORDERS_KEY, []);
    const existingLocalIdx = localOrders.findIndex((o) => o.order_number === orderNumber);
    const orderRecord = {
      id: savedPoId,
      order_number: orderNumber,
      supplier_name: supplierName || supplierEmail || `Supplier (${phone})`,
      order_date:
        (existingLocalIdx !== -1 && localOrders[existingLocalIdx].order_date) ||
        now.toLocaleDateString("en-CA", { timeZone: "Asia/Kolkata" }),
      created_at:
        (existingLocalIdx !== -1 && localOrders[existingLocalIdx].created_at) ||
        now.toISOString(),
      status: "ordered",
      ...metaPayload
    };

    if (existingLocalIdx !== -1) {
      localOrders[existingLocalIdx] = orderRecord;
    } else {
      localOrders.unshift(orderRecord);
    }
    saveJsonStorage(LOCAL_ORDERS_KEY, localOrders.slice(0, 50));

    lastSavedOrderDispatch = { toEmail: supplierEmail, orderNumber, body: finalMessage };

    // Attempt direct automatic email send from server.js
    let emailAutoSent = false;
    let emailSelfSent = false;
    let emailErrMsg = "";
    try {
      const emailRes = await sendOrderEmailDirect(lastSavedOrderDispatch);
      emailAutoSent = Boolean(emailRes?.sent);
      emailSelfSent = Boolean(emailRes?.selfSent);
    } catch (e) {
      emailErrMsg = e.message;
    }

    const dispatchBox = document.getElementById("poDispatchBox");
    const dispatchMsg = document.getElementById("poDispatchMsg");
    const directEmailBtn = document.getElementById("poSendDirectEmailBtn");
    const gmailBtn = document.getElementById("poGmailComposeBtn");
    const mailtoBtn = document.getElementById("poMailtoFallbackBtn");

    if (directEmailBtn) {
      directEmailBtn.style.display = "inline-flex";
      directEmailBtn.textContent = emailAutoSent ? "✉️ Resend Email" : "✉️ Retry Direct Email";
    }
    if (gmailBtn) {
      gmailBtn.href = buildGmailComposeHref(supplierEmail, orderNumber, finalMessage);
      gmailBtn.style.display = emailAutoSent ? "none" : "inline-flex";
    }
    if (mailtoBtn) {
      mailtoBtn.href = buildMailtoHref(supplierEmail, orderNumber, finalMessage);
      mailtoBtn.style.display = emailAutoSent ? "none" : "inline-flex";
    }

    if (dispatchMsg) {
      const verb = isUpdate ? "updated" : "saved";
      if (emailAutoSent) {
        if (emailSelfSent) {
          dispatchMsg.textContent = `⚠️ Order ${orderNumber} ${verb} and sent to ${supplierEmail} — note: this is the same address as your sender Gmail, so Gmail will only show it in Sent (not Inbox). Use a different recipient email to see it arrive in Inbox.`;
        } else {
          dispatchMsg.textContent = `✅ Order ${orderNumber} ${verb} and emailed directly to ${supplierEmail} from ${senderEmailStatus.senderEmail || "your store Gmail"}! (If it doesn't appear in Inbox, check Spam / Promotions / All Mail on ${supplierEmail}.)`;
        }
      } else {
        dispatchMsg.textContent = `✅ Order ${orderNumber} ${verb}${savedToDb ? " to database" : ""}! Direct email couldn't send yet: ${emailErrMsg}`;
      }
    }

    if (dispatchBox) dispatchBox.style.display = "block";
    if (btn) {
      btn.disabled = false;
      btn.style.display = "none";
    }

    // Copy order text automatically
    try {
      await navigator.clipboard.writeText(finalMessage);
    } catch {
      // Clipboard optional
    }

    editingOrderNumber = null;
    await loadRecentOrders();
  }

  // ── Recent Purchase Orders, Update, Cancel & Mark Received ──
  let cachedOrdersList = [];

  async function loadRecentOrders() {
    const tbody = document.getElementById("recentOrdersBody");
    if (!tbody) return;

    const receivedSet = new Set(loadJsonStorage(LOCAL_RECEIVED_KEY, []));
    const cancelledSet = new Set(loadJsonStorage(LOCAL_CANCELLED_KEY, []));
    const hiddenSet = new Set(loadJsonStorage(LOCAL_HIDDEN_KEY, []));

    // Also detect orders already received via stock_movements reason tag
    stockMovements.forEach((m) => {
      const r = String(m.reason || "");
      if (r.startsWith("Received PO ")) {
        receivedSet.add(r.replace("Received PO ", "").trim());
      }
    });

    const localOrders = loadJsonStorage(LOCAL_ORDERS_KEY, []);
    const localByNum = new Map(localOrders.map((lo) => [lo.order_number, lo]));

    let mergedOrders = [];
    const seenOrderNums = new Set();

    try {
      const { data: dbOrders, error } = await client()
        .from("purchase_orders")
        .select("id, order_number, supplier_name, status, order_date, notes, created_at, purchase_order_items(product_id, quantity_ordered, unit_cost)")
        .order("created_at", { ascending: false })
        .limit(25);

      if (!error && Array.isArray(dbOrders)) {
        dbOrders.forEach((o) => {
          if (hiddenSet.has(o.order_number)) return;
          const localOverride = localByNum.get(o.order_number);

          let parsedNotes = {};
          try {
            if (o.notes && o.notes.trim().startsWith("{")) parsedNotes = JSON.parse(o.notes);
          } catch {
            parsedNotes = {};
          }

          // Prefer locally updated items/contact if the user edited the order
          const useLocalOverride = Boolean(localOverride && localOverride.updated_at);

          const items = useLocalOverride && Array.isArray(localOverride.items)
            ? localOverride.items
            : (Array.isArray(o.purchase_order_items) && o.purchase_order_items.length
                ? o.purchase_order_items.map((it) => {
                    const prod = allProducts.find((p) => p.id === it.product_id);
                    return {
                      product_id: it.product_id,
                      name: prod?.name || parsedNotes.items?.find((x) => x.product_id === it.product_id)?.name || "Item",
                      unit: prod?.unit || parsedNotes.items?.find((x) => x.product_id === it.product_id)?.unit || "pcs",
                      quantity_ordered: Math.round(Number(it.quantity_ordered || 0)),
                      unit_cost: Number(it.unit_cost || 0)
                    };
                  })
                : (parsedNotes.items || []));

          const total = items.reduce((s, it) => s + it.quantity_ordered * it.unit_cost, 0) || Number((useLocalOverride ? localOverride.total : parsedNotes.total) || 0);
          const isCancelled = o.status === "cancelled" || cancelledSet.has(o.order_number) || localOverride?.status === "cancelled";
          const isReceived = !isCancelled && (o.status === "received" || receivedSet.has(o.order_number) || receivedSet.has(o.id));

          seenOrderNums.add(o.order_number);
          mergedOrders.push({
            id: o.id,
            order_number: o.order_number,
            supplier_name: (useLocalOverride ? localOverride.supplier_name : o.supplier_name) || "Supplier",
            phone: (useLocalOverride ? localOverride.phone : parsedNotes.phone) || "",
            email: (useLocalOverride ? localOverride.email : parsedNotes.email) || "",
            note: (useLocalOverride ? localOverride.note : parsedNotes.note) || "",
            order_date: o.order_date,
            items,
            total,
            status: isCancelled ? "cancelled" : isReceived ? "received" : (o.status || "ordered")
          });
        });
      }
    } catch {
      // Fall back to local cache
    }

    localOrders.forEach((lo) => {
      if (hiddenSet.has(lo.order_number)) return;
      if (!seenOrderNums.has(lo.order_number)) {
        const isCancelled = lo.status === "cancelled" || cancelledSet.has(lo.order_number);
        const isReceived = !isCancelled && (lo.status === "received" || receivedSet.has(lo.order_number) || receivedSet.has(lo.id));
        mergedOrders.push({
          ...lo,
          status: isCancelled ? "cancelled" : isReceived ? "received" : (lo.status || "ordered")
        });
      }
    });

    cachedOrdersList = mergedOrders;

    if (!mergedOrders.length) {
      tbody.innerHTML = `<tr><td colspan="7" style="text-align:center; padding:20px; color:var(--muted);">No orders placed yet. Select items above and click <strong>Order Selected</strong>.</td></tr>`;
      return;
    }

    tbody.innerHTML = mergedOrders
      .map((o) => {
        const itemsPreview = (o.items || [])
          .slice(0, 3)
          .map((it) => `${escHtml(it.name)} × ${it.quantity_ordered}`)
          .join(", ") + ((o.items || []).length > 3 ? ` +${o.items.length - 3} more` : "");
        const isRec = o.status === "received";
        const isCanc = o.status === "cancelled";

        return `
          <tr style="${isCanc ? "opacity:0.65;" : ""}">
            <td><strong>${escHtml(o.order_number)}</strong></td>
            <td>${escHtml(o.order_date || "")}</td>
            <td>
              <strong>${escHtml(o.supplier_name || "Supplier")}</strong>
              ${o.email ? `<br><small style="color:var(--muted);">✉️ ${escHtml(o.email)}</small>` : ""}
              ${o.phone ? `<br><small style="color:var(--muted);">📞 ${escHtml(o.phone)}</small>` : ""}
            </td>
            <td style="font-size:12px;">${itemsPreview || "—"}</td>
            <td><strong>${fmt(o.total)}</strong></td>
            <td>
              <span class="status ${isCanc ? "status-danger" : isRec ? "status-success" : "status-warning"}">
                ${isCanc ? "❌ Cancelled" : isRec ? "✅ Received" : "🕒 Ordered"}
              </span>
            </td>
            <td>
              <div style="display:flex; gap:4px; flex-wrap:nowrap; white-space:nowrap; align-items:center;">
                ${!isRec && !isCanc ? `<button type="button" class="small-button po-receive-btn" data-order-num="${escHtml(o.order_number)}" style="background:#16a34a; color:#fff; padding:6px 8px; white-space:nowrap;" title="Add ordered quantities to inventory">✅ Received</button>` : ""}
                ${!isRec && !isCanc ? `<button type="button" class="small-button po-edit-btn" data-order-num="${escHtml(o.order_number)}" style="background:#d97706; color:#fff; padding:6px 8px; white-space:nowrap;" title="Edit items, quantities, or supplier details">✏️ Edit</button>` : ""}
                ${!isRec && !isCanc && o.email ? `<button type="button" class="small-button po-email-btn" data-order-num="${escHtml(o.order_number)}" style="background:#2563eb; color:#fff; padding:6px 8px; white-space:nowrap;" title="Send email automatically to ${escHtml(o.email)}">✉️ Email</button>` : ""}
                ${!isRec && !isCanc ? `<button type="button" class="small-button po-cancel-btn" data-order-num="${escHtml(o.order_number)}" style="background:#dc2626; color:#fff; padding:6px 8px; white-space:nowrap;" title="Cancel this order">❌ Cancel</button>` : ""}
                ${isCanc ? `<button type="button" class="small-button po-remove-btn" data-order-num="${escHtml(o.order_number)}" style="background:#64748b; color:#fff; padding:6px 8px; white-space:nowrap;" title="Remove cancelled order from list">🗑️ Remove</button>` : ""}
                <button type="button" class="small-button po-copy-btn" data-order-num="${escHtml(o.order_number)}" style="padding:6px 8px; white-space:nowrap;" title="Copy order details">📋 Copy</button>
              </div>
            </td>
          </tr>`;
      })
      .join("");
  }

  async function cancelPurchaseOrder(orderNumber) {
    const order = cachedOrdersList.find((o) => o.order_number === orderNumber);
    if (!order) return;

    const ok = confirm(`Cancel Purchase Order ${orderNumber} (${order.supplier_name || "Supplier"})?`);
    if (!ok) return;

    try {
      if (order.id && !String(order.id).startsWith("local_")) {
        await client()
          .from("purchase_orders")
          .update({ status: "cancelled" })
          .eq("id", order.id);
      }
    } catch {
      // Saved locally below
    }

    const cancelledList = loadJsonStorage(LOCAL_CANCELLED_KEY, []);
    if (!cancelledList.includes(orderNumber)) {
      cancelledList.push(orderNumber);
      saveJsonStorage(LOCAL_CANCELLED_KEY, cancelledList);
    }

    const localOrders = loadJsonStorage(LOCAL_ORDERS_KEY, []);
    localOrders.forEach((lo) => {
      if (lo.order_number === orderNumber) lo.status = "cancelled";
    });
    saveJsonStorage(LOCAL_ORDERS_KEY, localOrders);

    await loadRecentOrders();
  }

  async function removeOrderFromList(orderNumber) {
    const hiddenList = loadJsonStorage(LOCAL_HIDDEN_KEY, []);
    if (!hiddenList.includes(orderNumber)) {
      hiddenList.push(orderNumber);
      saveJsonStorage(LOCAL_HIDDEN_KEY, hiddenList);
    }
    await loadRecentOrders();
  }

  async function markOrderReceived(orderNumber) {
    const order = cachedOrdersList.find((o) => o.order_number === orderNumber);
    if (!order || !order.items?.length) return;

    const ok = confirm(
      `Mark Order ${orderNumber} as RECEIVED?\n\nThis will add the ordered quantities for ${order.items.length} item(s) directly into your Inventory stock.`
    );
    if (!ok) return;

    let updated = 0;
    for (const it of order.items) {
      const prod = allProducts.find((p) => p.id === it.product_id);
      if (!prod) continue;
      selectedProductIds.delete(prod.id);
      const newQty = Math.round(Number(prod.quantity || 0)) + Math.round(Number(it.quantity_ordered || 0));
      const { error } = await client().rpc("adjust_stock", {
        p_product_id: prod.id,
        p_new_quantity: newQty,
        p_reason: `Received PO ${orderNumber}`
      });
      if (!error) updated++;
    }

    const receivedList = loadJsonStorage(LOCAL_RECEIVED_KEY, []);
    if (!receivedList.includes(orderNumber)) {
      receivedList.push(orderNumber);
      saveJsonStorage(LOCAL_RECEIVED_KEY, receivedList);
    }

    const localOrders = loadJsonStorage(LOCAL_ORDERS_KEY, []);
    localOrders.forEach((lo) => {
      if (lo.order_number === orderNumber) lo.status = "received";
    });
    saveJsonStorage(LOCAL_ORDERS_KEY, localOrders);

    alert(`✅ Added received stock for ${updated} item(s) into Inventory!`);
    await loadReorderData();
  }

  // ── Download Purchase Order CSV ─────────────────────────────
  function downloadPurchaseOrderCsv() {
    const filtered = getFilteredProducts().filter((p) => selectedProductIds.has(p.id));

    if (!filtered.length) {
      alert("No items selected for reorder.");
      return;
    }

    const headers = [
      "Product Name",
      "Category",
      "Brand",
      "SKU",
      "Current Stock",
      "Unit",
      "Threshold",
      "Order Quantity",
      "Purchase Rate (INR)",
      "Estimated Total (INR)"
    ];

    const rows = [];
    filtered.forEach((p) => {
      const orderQty = customOrderQtys[p.id] !== undefined
        ? customOrderQtys[p.id]
        : computeDefaultOrderQty(p);

      if (orderQty > 0) {
        const cost = customUnitCosts[p.id] !== undefined
          ? Math.max(0, Number(customUnitCosts[p.id]))
          : Math.max(0, Number(p.purchase_price || 0));
        const total = (orderQty * cost).toFixed(2);

        rows.push([
          `"${(p.name || "").replace(/"/g, '""')}"`,
          `"${p.category || ""}"`,
          `"${(p.brand || "").replace(/"/g, '""')}"`,
          `"${p.sku || ""}"`,
          Math.round(Number(p.quantity || 0)),
          p.unit || "piece",
          Math.round(Number(p.low_stock_threshold || 0)),
          Math.round(Number(orderQty || 0)),
          cost.toFixed(2),
          total
        ]);
      }
    });

    if (!rows.length) {
      alert("All selected items have order quantity set to 0.");
      return;
    }

    const csvContent =
      "data:text/csv;charset=utf-8," +
      [headers.join(","), ...rows.map((r) => r.join(","))].join("\n");

    const encodedUri = encodeURI(csvContent);
    const link = document.createElement("a");
    link.setAttribute("href", encodedUri);
    link.setAttribute("download", `StoreWise_Purchase_Order_${new Date().toISOString().slice(0, 10)}.csv`);
    document.body.appendChild(link);
    link.click();
    document.body.removeChild(link);
  }

  // ── Init & Event Listeners ──────────────────────────────────
  document.addEventListener("DOMContentLoaded", async () => {
    // 1. Auth check
    if (!client()) {
      alert("Supabase client not initialized.");
      return;
    }

    let user = null;
    if (window.StoreWiseBackup && typeof window.StoreWiseBackup.resolveUser === "function") {
      const resolved = await window.StoreWiseBackup.resolveUser(client());
      user = resolved.user;
    } else {
      let { data, error } = await client().auth.getUser();
      if (error || !data?.user) {
        const { data: sData } = await client().auth.getSession();
        if (sData?.session?.user) {
          data = { user: sData.session.user };
          error = null;
        }
      }
      if (!error && data?.user) user = data.user;
    }
    if (!user) {
      window.location.replace("login.html");
      return;
    }

    currentUser = user;
    window.currentUser = currentUser;

    const profileName =
      currentUser.user_metadata?.shop_name ||
      currentUser.user_metadata?.full_name ||
      currentUser.email;

    const welcomeEl = document.getElementById("welcomeText");
    if (welcomeEl) {
      welcomeEl.textContent = `Wholesale procurement hub for ${profileName}. Auto-calculates wholesale order quantities based on stock thresholds and sales.`;
    }

    // Ensure search & category start clean (never stuck with browser autofill or stale dropdown state)
    const searchEl = document.getElementById("reorderSearchInput");
    const catEl = document.getElementById("reorderCategoryFilter");
    if (searchEl) searchEl.value = "";
    if (catEl) catEl.value = "all";
    searchQuery = "";
    currentCategory = "all";

    // Apply initial ?filter= query param if opened from a notification
    const urlFilter = new URLSearchParams(window.location.search).get("filter");
    if (urlFilter && ["low_stock", "out_of_stock", "all"].includes(urlFilter)) {
      currentFilter = urlFilter;
      document.querySelectorAll(".filter-tab").forEach((t) => {
        t.classList.toggle("active", (t.dataset.filter || "") === urlFilter);
      });
    }

    // 2. Load data
    await loadReorderData();

    // Clear any delayed browser autofill on search bar if the user hasn't typed into it
    setTimeout(() => {
      if (searchEl && document.activeElement !== searchEl && searchQuery === "" && searchEl.value) {
        searchEl.value = "";
      }
    }, 250);

    // 3. Search & Category Filters
    searchEl?.addEventListener("input", (e) => {
      searchQuery = e.target.value.trim().toLowerCase();
      renderReorderTable();
    });

    catEl?.addEventListener("change", (e) => {
      currentCategory = e.target.value || "all";
      renderReorderTable();
    });

    // 4. Urgency Filter Tabs
    document.querySelectorAll(".filter-tab").forEach((tab) => {
      tab.addEventListener("click", () => {
        document.querySelectorAll(".filter-tab").forEach((t) => t.classList.remove("active"));
        tab.classList.add("active");
        currentFilter = tab.dataset.filter || "low_stock";
        renderReorderTable();
      });
    });

    // 5. Select All Checkbox
    document.getElementById("selectAllCheckbox")?.addEventListener("change", (e) => {
      const isChecked = e.target.checked;
      const filtered = getFilteredProducts();
      filtered.forEach((p) => {
        if (isChecked) {
          selectedProductIds.add(p.id);
        } else {
          selectedProductIds.delete(p.id);
        }
      });
      renderReorderTable();
    });

    // 6. Table Event Delegation (checkboxes, order qty & cost/unit inputs)
    const tbody = document.getElementById("reorderTableBody");
    if (tbody) {
      tbody.addEventListener("change", async (e) => {
        const chk = e.target.closest(".row-select-checkbox");
        if (chk) {
          const pid = chk.dataset.pid;
          if (chk.checked) {
            selectedProductIds.add(pid);
          } else {
            selectedProductIds.delete(pid);
          }
          renderReorderTable();
          return;
        }

        // Persist edited wholesale Cost/Unit back to Supabase products.purchase_price
        const costInp = e.target.closest(".reorder-cost-input");
        if (costInp) {
          const pid = costInp.dataset.pid;
          const newCost = Math.max(0, Number(costInp.value || 0));
          customUnitCosts[pid] = newCost;
          costInp.style.borderColor = newCost <= 0 ? "#f59e0b" : "var(--border)";
          const prod = allProducts.find((p) => p.id === pid);
          if (prod && Number(prod.purchase_price || 0) !== newCost) {
            try {
              const { error: updErr } = await client()
                .from("products")
                .update({ purchase_price: newCost, updated_at: new Date().toISOString() })
                .eq("id", pid);
              if (!updErr) {
                prod.purchase_price = newCost;
              }
            } catch {
              // Non-fatal; in-memory cost already updated for this session
            }
          }
        }
      });

      tbody.addEventListener("input", (e) => {
        const inp = e.target.closest(".reorder-qty-input");
        const costInp = e.target.closest(".reorder-cost-input");
        if (inp || costInp) {
          const pid = (inp || costInp).dataset.pid;
          const qtyEl = tbody.querySelector(`.reorder-qty-input[data-pid="${pid}"]`);
          const costEl = tbody.querySelector(`.reorder-cost-input[data-pid="${pid}"]`);

          const newQty = Math.max(0, Math.round(Number(qtyEl?.value || 0)));
          const newCost = Math.max(0, Number(costEl?.value || 0));
          customOrderQtys[pid] = newQty;
          customUnitCosts[pid] = newCost;

          // Update row line cost
          const lineEl = document.getElementById(`lineCost_${pid}`);
          if (lineEl) lineEl.textContent = fmt(newQty * newCost);

          // Update total budget summary & selection counters
          renderSummaryStats();
          updateSelectionCounters();
        }
      });

      // Reset filters shortcut inside empty table state
      tbody.addEventListener("click", (e) => {
        if (e.target.closest("#resetReorderFiltersBtn")) {
          searchQuery = "";
          currentCategory = "all";
          currentFilter = "all";
          if (searchEl) searchEl.value = "";
          if (catEl) catEl.value = "all";
          document.querySelectorAll(".filter-tab").forEach((t) => {
            t.classList.toggle("active", (t.dataset.filter || "") === "all");
          });
          renderReorderTable();
          return;
        }
        const stepBtn = e.target.closest(".reorder-step-btn");
        if (stepBtn) {
          const pid = stepBtn.dataset.pid;
          const step = Number(stepBtn.dataset.step || 1);
          const inp = tbody.querySelector(`.reorder-qty-input[data-pid="${pid}"]`);
          if (inp) {
            const current = Math.max(0, Number(inp.value || 0));
            const next = Math.max(0, current + step);
            inp.value = next;
            inp.dispatchEvent(new Event("input", { bubbles: true }));
          }
        }
      });
    }

    // 7. Action Buttons
    document.getElementById("placeOrderBtn")?.addEventListener("click", openPlaceOrderModal);
    document.getElementById("refreshOrdersBtn")?.addEventListener("click", loadRecentOrders);
    document.getElementById("closePlaceOrderModal")?.addEventListener("click", closePlaceOrderModal);
    document.getElementById("dismissPlaceOrderBtn")?.addEventListener("click", closePlaceOrderModal);
    document.getElementById("placeOrderModal")?.addEventListener("click", (e) => {
      if (e.target.id === "placeOrderModal") closePlaceOrderModal();
    });
    document.getElementById("poSupplierName")?.addEventListener("input", refreshPlaceOrderPreview);
    document.getElementById("poNotes")?.addEventListener("input", refreshPlaceOrderPreview);
    document.getElementById("poSaveSenderCfgBtn")?.addEventListener("click", saveSenderEmailConfig);
    document.getElementById("poSaveGmailBtn")?.addEventListener("click", () => {
      const emailVal = document.getElementById("poSupplierEmail")?.value.trim() || "";
      const nameVal = document.getElementById("poSupplierName")?.value.trim() || "";
      if (!emailVal || !/^[^\s@]+@[^\s@]+\.[^\s@]+$/.test(emailVal)) {
        alert("Enter a valid Gmail/email address first.");
        return;
      }
      rememberGmail(emailVal, nameVal);
    });
    document.getElementById("savedGmailsChips")?.addEventListener("click", (e) => {
      const delBtn = e.target.closest(".saved-gmail-chip-del");
      if (delBtn) {
        e.stopPropagation();
        removeSavedGmail(delBtn.dataset.delEmail);
        return;
      }
      const chip = e.target.closest(".saved-gmail-chip");
      if (chip) {
        const emailInp = document.getElementById("poSupplierEmail");
        const nameInp = document.getElementById("poSupplierName");
        if (emailInp) emailInp.value = chip.dataset.email || "";
        if (nameInp && !nameInp.value.trim() && chip.dataset.label && chip.dataset.label !== "Store Sender") {
          nameInp.value = chip.dataset.label;
        }
        refreshPlaceOrderPreview();
      }
    });
    renderSavedGmails();
    document.getElementById("confirmPlaceOrderBtn")?.addEventListener("click", submitPlaceOrder);
    document.getElementById("poSendDirectEmailBtn")?.addEventListener("click", async (e) => {
      if (!lastSavedOrderDispatch?.toEmail) return;
      const b = e.currentTarget;
      const dispatchMsg = document.getElementById("poDispatchMsg");
      b.disabled = true;
      b.textContent = "Sending…";
      try {
        await sendOrderEmailDirect(lastSavedOrderDispatch);
        if (dispatchMsg) {
          dispatchMsg.textContent = `✅ Order ${lastSavedOrderDispatch.orderNumber} emailed directly to ${lastSavedOrderDispatch.toEmail}!`;
        }
        b.textContent = "✉️ Resend Email";
      } catch (err) {
        if (dispatchMsg) {
          dispatchMsg.textContent = `⚠️ Could not send email: ${err.message}`;
        }
        b.textContent = "✉️ Retry Send Email";
      } finally {
        b.disabled = false;
      }
    });

    const copyModalMsg = async (btnEl) => {
      const txt = document.getElementById("poMessagePreview")?.value || "";
      if (!txt) return;
      try {
        await navigator.clipboard.writeText(txt);
        const orig = btnEl.textContent;
        btnEl.textContent = "✓ Copied!";
        setTimeout(() => { btnEl.textContent = orig; }, 1800);
      } catch {
        alert("Copy failed — please select and copy the text box above.");
      }
    };
    document.getElementById("poCopyMsgBtn")?.addEventListener("click", (e) => copyModalMsg(e.currentTarget));
    document.getElementById("poCopyAfterSaveBtn")?.addEventListener("click", (e) => copyModalMsg(e.currentTarget));

    document.getElementById("poItemsPreviewBody")?.addEventListener("input", (e) => {
      const inp = e.target.closest(".po-modal-qty");
      if (!inp) return;
      const idx = Number(inp.dataset.idx);
      const line = activeModalLines[idx];
      if (!line) return;
      const q = Math.max(1, Math.round(Number(inp.value || 1)));
      line.orderQty = q;
      line.lineCost = q * line.cost;
      const lineEl = document.querySelector(`.po-modal-line-total[data-idx="${idx}"]`);
      if (lineEl) lineEl.textContent = fmt(line.lineCost);
      const totalEl = document.getElementById("poGrandTotal");
      if (totalEl) totalEl.textContent = fmt(activeModalLines.reduce((s, l) => s + l.lineCost, 0));
      refreshPlaceOrderPreview();
    });

    document.getElementById("poItemsPreviewBody")?.addEventListener("click", (e) => {
      const rem = e.target.closest(".po-modal-remove");
      if (!rem) return;
      const idx = Number(rem.dataset.idx);
      if (isNaN(idx)) return;
      activeModalLines.splice(idx, 1);
      renderModalItemsPreview();
    });

    document.getElementById("recentOrdersBody")?.addEventListener("click", async (e) => {
      const recBtn = e.target.closest(".po-receive-btn");
      if (recBtn) {
        await markOrderReceived(recBtn.dataset.orderNum);
        return;
      }
      const editBtn = e.target.closest(".po-edit-btn");
      if (editBtn) {
        await openEditOrderModal(editBtn.dataset.orderNum);
        return;
      }
      const cancelBtn = e.target.closest(".po-cancel-btn");
      if (cancelBtn) {
        await cancelPurchaseOrder(cancelBtn.dataset.orderNum);
        return;
      }
      const removeBtn = e.target.closest(".po-remove-btn");
      if (removeBtn) {
        await removeOrderFromList(removeBtn.dataset.orderNum);
        return;
      }
      const emailBtn = e.target.closest(".po-email-btn");
      if (emailBtn) {
        const order = cachedOrdersList.find((o) => o.order_number === emailBtn.dataset.orderNum);
        if (!order || !order.email) return;
        const msg = buildPurchaseOrderMessage(
          (order.items || []).map((it) => ({
            product: { name: it.name, unit: it.unit || "pcs" },
            orderQty: it.quantity_ordered,
            cost: it.unit_cost,
            lineCost: it.quantity_ordered * it.unit_cost
          })),
          { orderNumber: order.order_number, supplierName: order.supplier_name, notes: order.note }
        );
        emailBtn.disabled = true;
        emailBtn.textContent = "Sending…";
        try {
          await sendOrderEmailDirect({ toEmail: order.email, orderNumber: order.order_number, body: msg });
          emailBtn.textContent = "✓ Sent!";
          setTimeout(() => { emailBtn.textContent = "✉️ Email"; }, 2200);
        } catch (err) {
          const openGmail = confirm(
            `Direct SMTP email isn't reachable right now.\n\nClick OK to open Gmail with this reorder pre-filled for ${order.email}.`
          );
          if (openGmail) {
            window.open(buildGmailComposeHref(order.email, order.order_number, msg), "_blank", "noopener,noreferrer");
          }
          emailBtn.textContent = "✉️ Email";
        } finally {
          emailBtn.disabled = false;
        }
        return;
      }
      const copyBtn = e.target.closest(".po-copy-btn");
      if (copyBtn) {
        const order = cachedOrdersList.find((o) => o.order_number === copyBtn.dataset.orderNum);
        if (!order) return;
        const msg = buildPurchaseOrderMessage(
          (order.items || []).map((it) => ({
            product: { name: it.name, unit: it.unit || "pcs" },
            orderQty: it.quantity_ordered,
            cost: it.unit_cost,
            lineCost: it.quantity_ordered * it.unit_cost
          })),
          { orderNumber: order.order_number, supplierName: order.supplier_name, notes: order.note }
        );
        try {
          await navigator.clipboard.writeText(msg);
          const orig = copyBtn.textContent;
          copyBtn.textContent = "✓ Copied";
          setTimeout(() => { copyBtn.textContent = orig; }, 1500);
        } catch {
          alert(msg);
        }
      }
    });

    document.getElementById("refreshReorderBtn")?.addEventListener("click", loadReorderData);
    window.addEventListener("storewise:languagechange", () => {
      renderReorderTable();
    });
    document.getElementById("downloadCsvBtn")?.addEventListener("click", downloadPurchaseOrderCsv);
    document.getElementById("printReorderBtn")?.addEventListener("click", () => window.print());
    // Note: #importCsvButton and #importPdfBillBtn are wired once in bulk-import.js and bill-import.js

    // 8. Theme Toggle
    if (localStorage.getItem("storewise_theme") === "dark") {
      document.body.classList.add("dark");
    }
    document.getElementById("themeButton")?.addEventListener("click", () => {
      document.body.classList.toggle("dark");
      localStorage.setItem("storewise_theme", document.body.classList.contains("dark") ? "dark" : "light");
    });

    // 9. Sign out
    document.getElementById("logoutButton")?.addEventListener("click", async () => {
      await client().auth.signOut();
      window.location.replace("login.html");
    });
  });

  // Expose global load function for bill import refresh
  window.loadReorderData = loadReorderData;
})();
