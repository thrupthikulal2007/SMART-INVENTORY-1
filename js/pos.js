// ============================================================
//  StoreWise – POS / Checkout & Khata Module
//  Handles:
//  - "New Sale" modal: product search, cart, discount, payment
//  - Cashier Turbo Keyboard Shortcuts (F2, Esc, Ctrl+Enter, F4, Arrow keys)
//  - storewise_checkout() Supabase RPC integration
//  - Bill receipt rendering
//  - Customer Khata / Udhar Ledger (Credit Book)
// ============================================================

(function () {
  "use strict";

  // ── Cart & Multi-Customer Queue state ───────────────────────
  const MAX_CUSTOMER_TABS = 6;
  let nextCustomerNum = 1;
  let customerTabs = [];
  let activeTabIndex = 0;
  let cart = [];
  let lastCompletedReceipt = null;
  let activeSearchIndex = -1;

  function makeCustomerTab(label) {
    const num = nextCustomerNum++;
    return {
      id: "cust_" + Date.now() + "_" + num,
      label: label || `Customer ${num}`,
      cart: [],
      discount: "0",
      taxRate: "0",
      paymentMethod: "cash",
      customerContact: ""
    };
  }

  function ensureCustomerTabs() {
    if (!customerTabs.length) {
      nextCustomerNum = 1;
      customerTabs = [makeCustomerTab("Customer 1")];
      activeTabIndex = 0;
      cart = customerTabs[0].cart;
    }
  }

  function saveActiveTabToMemory() {
    ensureCustomerTabs();
    const tab = customerTabs[activeTabIndex];
    if (!tab) return;
    tab.cart = cart;
    tab.discount = document.getElementById("posDiscount")?.value ?? "0";
    tab.taxRate = document.getElementById("posTaxRate")?.value ?? "0";
    tab.paymentMethod = document.getElementById("posPaymentMethod")?.value ?? "cash";
    tab.customerContact = document.getElementById("posCustomerContact")?.value ?? "";
  }

  function loadTabIntoUI(idx) {
    ensureCustomerTabs();
    activeTabIndex = Math.max(0, Math.min(idx, customerTabs.length - 1));
    const tab = customerTabs[activeTabIndex];
    cart = tab.cart;

    const discEl = document.getElementById("posDiscount");
    const taxEl = document.getElementById("posTaxRate");
    const payEl = document.getElementById("posPaymentMethod");
    const custEl = document.getElementById("posCustomerContact");

    if (discEl) discEl.value = tab.discount ?? "0";
    if (taxEl) taxEl.value = tab.taxRate ?? "0";
    if (payEl) payEl.value = tab.paymentMethod ?? "cash";
    if (custEl) custEl.value = tab.customerContact ?? "";

    posMsg("", false);
    renderCustomerTabsBar();
    renderCart();
  }

  function updateQueueBadge() {
    const quickBtn = document.getElementById("quickSaleButton");
    if (!quickBtn) return;
    const heldCount = customerTabs.filter((t) => t.cart && t.cart.length > 0).length;
    let badge = quickBtn.querySelector(".pos-queue-badge");
    if (heldCount > 0) {
      if (!badge) {
        badge = document.createElement("span");
        badge.className = "pos-queue-badge";
        quickBtn.appendChild(badge);
      }
      badge.textContent = `${heldCount} active`;
    } else if (badge) {
      badge.remove();
    }
  }

  function renderCustomerTabsBar() {
    const bar = document.getElementById("posCustomerTabsBar");
    if (!bar) return;
    ensureCustomerTabs();

    const tabsHtml = customerTabs
      .map((tab, idx) => {
        const isActive = idx === activeTabIndex;
        const count = tab.cart.reduce((s, i) => s + Number(i.quantity || 0), 0);
        return `
          <div class="pos-cust-tab ${isActive ? "active" : ""}" data-tab-idx="${idx}" title="Switch to ${escHtml(tab.label)}">
            <span>👤 ${escHtml(tab.label)}${count > 0 ? ` (${count})` : ""}</span>
            ${customerTabs.length > 1 ? `<span class="pos-cust-tab-close" data-close-idx="${idx}" title="Close tab">✕</span>` : ""}
          </div>`;
      })
      .join("");

    const canAdd = customerTabs.length < MAX_CUSTOMER_TABS;
    bar.innerHTML =
      tabsHtml +
      (canAdd
        ? `<button type="button" id="posAddCustomerBtn" class="pos-add-cust-btn" title="Hold current bill and start next customer (up to ${MAX_CUSTOMER_TABS} customers)">➕ Hold &amp; Next Customer</button>`
        : `<small style="color:var(--muted); font-size:11px; white-space:nowrap;">Max ${MAX_CUSTOMER_TABS} customers active</small>`);

    updateQueueBadge();
  }

  function injectPosQueueAndTaxControls() {
    const posCard = document.querySelector("#saleModal .pos-card");
    const modalHeader = posCard?.querySelector(".modal-header");
    if (posCard && modalHeader && !document.getElementById("posCustomerTabsBar")) {
      const bar = document.createElement("div");
      bar.id = "posCustomerTabsBar";
      bar.className = "pos-customer-tabs-bar";
      modalHeader.insertAdjacentElement("afterend", bar);

      bar.addEventListener("click", (e) => {
        const addBtn = e.target.closest("#posAddCustomerBtn");
        if (addBtn) {
          if (customerTabs.length >= MAX_CUSTOMER_TABS) return;
          saveActiveTabToMemory();
          const newTab = makeCustomerTab();
          customerTabs.push(newTab);
          loadTabIntoUI(customerTabs.length - 1);
          document.getElementById("posSearchInput")?.focus();
          return;
        }

        const closeEl = e.target.closest("[data-close-idx]");
        if (closeEl) {
          e.stopPropagation();
          const idx = Number(closeEl.dataset.closeIdx);
          if (customerTabs.length <= 1) return;
          saveActiveTabToMemory();
          customerTabs.splice(idx, 1);
          if (activeTabIndex >= customerTabs.length) {
            activeTabIndex = customerTabs.length - 1;
          } else if (idx < activeTabIndex) {
            activeTabIndex--;
          }
          loadTabIntoUI(activeTabIndex);
          return;
        }

        const tabEl = e.target.closest("[data-tab-idx]");
        if (tabEl) {
          const idx = Number(tabEl.dataset.tabIdx);
          if (idx !== activeTabIndex) {
            saveActiveTabToMemory();
            loadTabIntoUI(idx);
            document.getElementById("posSearchInput")?.focus();
          }
        }
      });
    }

    const totalsBox = document.querySelector("#saleModal .pos-totals");
    const grandRow = totalsBox?.querySelector(".pos-total-row.grand");
    if (totalsBox && grandRow && !document.getElementById("posTaxRate")) {
      const taxRow = document.createElement("div");
      taxRow.className = "pos-total-row";
      taxRow.innerHTML = `
        <label for="posTaxRate">GST / Tax (%)</label>
        <div style="display:flex; align-items:center; gap:8px;">
          <select id="posTaxRate" style="width:76px; margin-top:0; padding:4px 6px;">
            <option value="0">0%</option>
            <option value="5">5%</option>
            <option value="12">12%</option>
            <option value="18">18%</option>
          </select>
          <strong id="posTaxAmount" style="min-width:68px; text-align:right;">₹0.00</strong>
        </div>
      `;
      totalsBox.insertBefore(taxRow, grandRow);
    }
  }

  // ── Helpers ─────────────────────────────────────────────────
  function fmt(n) {
    return "\u20B9" + Number(n || 0).toFixed(2);
  }

  function escHtml(v) {
    return String(v ?? "").replace(
      /[&<>"']/g,
      (c) =>
        ({ "&": "&amp;", "<": "&lt;", ">": "&gt;", '"': "&quot;", "'": "&#39;" }[c])
    );
  }

  function posMsg(text, isError) {
    const el = document.getElementById("posMessage");
    if (!el) return;
    el.textContent = text;
    el.style.display = text ? "block" : "none";
    el.style.color = isError ? "#dc2626" : "#16a34a";
  }

  // ── Khata (Customer Credit Ledger) Storage Helpers ──────────
  function getKhataLedger() {
    try {
      return JSON.parse(localStorage.getItem("storewise_khata_ledger") || "[]");
    } catch (e) {
      return [];
    }
  }

  function saveKhataLedger(ledger) {
    localStorage.setItem("storewise_khata_ledger", JSON.stringify(ledger));
    window.dispatchEvent(new CustomEvent("storewise:khatachange"));
    renderKhataReminderBanner();
  }

  // In-website pending Khata reminder banner (same style as Expiry Alert Banner)
  // Shows pending customer names, phone numbers, and amounts due right inside the site.
  function renderKhataReminderBanner() {
    const ledger = getKhataLedger();
    const customerMap = new Map();
    let totalDue = 0;

    ledger.forEach((entry) => {
      const due = Number(entry.due_amount || 0);
      if (due <= 0) return;
      const key = String(entry.customer_phone || entry.customer_name || entry.id || "").toLowerCase();
      if (!customerMap.has(key)) {
        customerMap.set(key, {
          name: entry.customer_name || "Customer",
          phone: entry.customer_phone || "",
          due: 0,
          oldestDate: entry.date
        });
      }
      const c = customerMap.get(key);
      c.due += due;
      if (entry.date && new Date(entry.date).getTime() < new Date(c.oldestDate).getTime()) {
        c.oldestDate = entry.date;
      }
      totalDue += due;
    });

    const pending = Array.from(customerMap.values()).sort((a, b) => b.due - a.due);
    let banner = document.getElementById("khataReminderBanner");

    if (!pending.length) {
      if (banner) banner.style.display = "none";
      return;
    }

    if (!banner) {
      banner = document.createElement("div");
      banner.id = "khataReminderBanner";
      banner.className = "alert-banner khata-reminder-banner";
      banner.setAttribute("role", "alert");

      const expiryBanner = document.getElementById("expiryAlertBanner");
      const container = document.querySelector("main.container");
      if (expiryBanner && expiryBanner.parentNode) {
        expiryBanner.parentNode.insertBefore(banner, expiryBanner.nextSibling);
      } else if (container) {
        const welcome = container.querySelector(".welcome, .welcome-section");
        if (welcome && welcome.nextSibling) {
          container.insertBefore(banner, welcome.nextSibling);
        } else {
          container.prepend(banner);
        }
      } else {
        return;
      }
    }

    const nowMs = Date.now();
    const listHtml = pending
      .slice(0, 6)
      .map((c) => {
        const days = c.oldestDate ? Math.max(0, Math.floor((nowMs - new Date(c.oldestDate).getTime()) / 86400000)) : 0;
        const phoneTxt = c.phone ? ` (${escHtml(c.phone)})` : "";
        const ageTxt = days >= 3 ? ` — ${days}d unpaid!` : (days > 0 ? ` (${days}d)` : "");
        return `<strong>${escHtml(c.name)}</strong>${phoneTxt}: <strong style="color:#b91c1c;">₹${c.due.toFixed(2)}</strong>${ageTxt}`;
      })
      .join(" &nbsp;•&nbsp; ");
    const extraTxt = pending.length > 6 ? ` &nbsp;+${pending.length - 6} more` : "";

    banner.innerHTML = `
      <div class="alert-content" style="display:flex;align-items:center;gap:10px;flex-wrap:wrap;">
        <span class="alert-icon">📒</span>
        <div>
          <strong>Pending Khata Payments (₹${totalDue.toFixed(2)}):</strong>
          ${listHtml}${extraTxt}
        </div>
      </div>
      <button type="button" id="khataBannerOpenBtn" class="alert-btn" style="white-space:nowrap;">Open Khata</button>
    `;
    banner.style.display = "flex";
    banner.querySelector("#khataBannerOpenBtn")?.addEventListener("click", openKhataModal);
  }

  function parseCustomerContact(str) {
    const raw = String(str || "").trim();
    // Extract all digits typed by the user
    const allDigits = raw.replace(/\D/g, "");
    let normalizedDigits = allDigits;

    // Strip optional Indian country/trunk prefix only when it forms a full 10-digit number
    if (normalizedDigits.length === 12 && normalizedDigits.startsWith("91")) {
      normalizedDigits = normalizedDigits.slice(2);
    } else if (normalizedDigits.length === 11 && normalizedDigits.startsWith("0")) {
      normalizedDigits = normalizedDigits.slice(1);
    }

    let phone = "";
    let hasPhoneError = false;
    let phoneErrorMsg = "";

    if (allDigits.length > 0) {
      if (normalizedDigits.length !== 10) {
        hasPhoneError = true;
        phoneErrorMsg = `⚠️ Phone number must be exactly 10 digits (you entered ${allDigits.length} digit${allDigits.length === 1 ? "" : "s"}).`;
      } else {
        phone = normalizedDigits;
      }
    }

    let name = raw
      .replace(/\+?[\d\s\-]{1,}/g, " ")
      .replace(/[-–,]/g, " ")
      .replace(/\s+/g, " ")
      .trim();
    if (!name && phone) name = `Customer (${phone})`;
    if (!name) name = "Customer";

    return { name, phone, raw, digitCount: allDigits.length, hasPhoneError, phoneErrorMsg };
  }

  // ── Open / Close Sale Modal ─────────────────────────────────
  async function openSaleModal() {
    injectPosQueueAndTaxControls();
    ensureCustomerTabs();
    activeSearchIndex = -1;
    loadTabIntoUI(activeTabIndex);

    const searchInp = document.getElementById("posSearchInput");
    if (searchInp) {
      searchInp.value = "";
      setTimeout(() => searchInp.focus(), 80);
    }
    const results = document.getElementById("posSearchResults");
    if (results) results.style.display = "none";

    const modal = document.getElementById("saleModal");
    if (modal) modal.style.display = "flex";

    // Ensure products are loaded and fresh
    if (!window.allProducts || window.allProducts.length === 0) {
      try {
        if (window.storeWiseSupabase) {
          const { data } = await window.storeWiseSupabase
            .from("products")
            .select("*")
            .is("archived_at", null)
            .order("name");
          if (data) window.allProducts = data;
        }
      } catch (e) {
        console.warn("Could not prefetch products in POS:", e);
      }
    }
  }

  function closeSaleModal() {
    saveActiveTabToMemory();
    updateQueueBadge();
    const modal = document.getElementById("saleModal");
    if (modal) modal.style.display = "none";
    const results = document.getElementById("posSearchResults");
    if (results) results.style.display = "none";
    activeSearchIndex = -1;
  }

  // ── Product search dropdown & Arrow Key Navigation ──────────
  function setupSearch() {
    const input = document.getElementById("posSearchInput");
    const results = document.getElementById("posSearchResults");
    if (!input || !results) return;

    const doSearch = () => {
      const query = input.value.trim().toLowerCase().replace(/[.,\/#!$%\^&\*;:{}=\-_`~()?]/g, "");
      activeSearchIndex = -1;
      if (!query) {
        results.style.display = "none";
        results.innerHTML = "";
        return;
      }

      const prods = window.allProducts || [];
      const queryWords = query.split(/\s+/).filter(Boolean);

      const matches = prods.filter((p) => {
        const haystack = [p.name, p.brand, p.sku, p.category]
          .filter(Boolean)
          .join(" ")
          .toLowerCase();

        if (haystack.includes(query)) return true;
        return queryWords.some((w) => w.length > 2 && haystack.includes(w));
      }).slice(0, 10);

      if (!matches.length) {
        results.innerHTML = `<li class='pos-noresult'>No products found matching "${escHtml(query)}".</li>`;
        results.style.display = "block";
        return;
      }

      results.innerHTML = matches
        .map((p, idx) => {
          const qty = Math.round(Number(p.quantity || 0));
          const isOut = qty <= 0;
          return `
            <li data-id="${p.id}" data-index="${idx}" class="pos-result-item ${isOut ? "pos-item-out" : ""}" style="${isOut ? "opacity:0.65;" : ""}">
              <span class="pos-item-name">
                ${escHtml(p.name)}${p.brand ? " <em>(" + escHtml(p.brand) + ")</em>" : ""}
                ${isOut ? " <span style='color:#dc2626;font-size:12px;font-weight:700;'>(Out of Stock)</span>" : ""}
              </span>
              <span class="pos-item-meta">${fmt(p.selling_price)} &bull; Stock: ${qty} ${escHtml(p.unit)}</span>
            </li>`;
        })
        .join("");
      results.style.display = "block";
    };

    input.addEventListener("input", doSearch);

    // Keyboard navigation in search dropdown (ArrowDown, ArrowUp, Enter)
    input.addEventListener("keydown", (e) => {
      const items = results.querySelectorAll("li.pos-result-item");
      if (!items.length || results.style.display === "none") {
        if (e.key === "Enter") {
          e.preventDefault();
          doSearch();
        }
        return;
      }

      if (e.key === "ArrowDown") {
        e.preventDefault();
        activeSearchIndex = (activeSearchIndex + 1) % items.length;
        updateSearchHighlight(items);
      } else if (e.key === "ArrowUp") {
        e.preventDefault();
        activeSearchIndex = (activeSearchIndex - 1 + items.length) % items.length;
        updateSearchHighlight(items);
      } else if (e.key === "Enter") {
        e.preventDefault();
        const selectedLi = activeSearchIndex >= 0 ? items[activeSearchIndex] : items[0];
        if (selectedLi) {
          selectProductById(selectedLi.dataset.id);
        }
      } else if (e.key === "Escape") {
        results.style.display = "none";
      }
    });

    function updateSearchHighlight(items) {
      items.forEach((item, i) => {
        if (i === activeSearchIndex) {
          item.style.backgroundColor = "var(--primary-light, #e0e7ff)";
          item.style.outline = "2px solid var(--blue, #2563eb)";
          item.scrollIntoView({ block: "nearest" });
        } else {
          item.style.backgroundColor = "";
          item.style.outline = "";
        }
      });
    }

    function selectProductById(pid) {
      const prods = window.allProducts || [];
      const product = prods.find((p) => p.id === pid);
      if (product) {
        if (Number(product.quantity || 0) <= 0) {
          posMsg(`⚠️ "${product.name}" has 0 available stock in inventory. Please add stock before selling.`, true);
          return;
        }
        addToCart(product);
        posMsg(`Added "${product.name}" (${fmt(product.selling_price)}) to cart.`, false);
      }
      input.value = "";
      results.style.display = "none";
      activeSearchIndex = -1;
      input.focus();
    }

    results.addEventListener("click", (e) => {
      const li = e.target.closest("li[data-id]");
      if (!li) return;
      selectProductById(li.dataset.id);
    });

    document.addEventListener("click", (e) => {
      if (!e.target.closest(".pos-search-row")) {
        results.style.display = "none";
      }
    });
  }

  // ── Cart operations ─────────────────────────────────────────
  function addToCart(product) {
    const stockInt = Math.round(Number(product.quantity || 0));
    const existing = cart.find((c) => c.product_id === product.id);
    if (existing) {
      if (existing.quantity < stockInt) {
        existing.quantity += 1;
      } else {
        posMsg(`Max available stock (${stockInt} ${product.unit}) reached for "${product.name}".`, true);
        return;
      }
    } else {
      cart.push({
        product_id: product.id,
        name: product.name,
        unit: product.unit || "piece",
        selling_price: Number(product.selling_price),
        quantity: 1,
        stock: stockInt
      });
    }
    posMsg("", false);
    renderCart();
  }

  function removeFromCart(productId, skipConfirm = false) {
    const item = cart.find((c) => c.product_id === productId);
    if (!item) return false;
    if (!skipConfirm) {
      const ok = confirm(`Remove "${item.name}" (${item.quantity} ${item.unit}) from this bill?`);
      if (!ok) return false;
    }
    cart = cart.filter((c) => c.product_id !== productId);
    posMsg(`Removed "${item.name}" from bill.`, false);
    renderCart();
    return true;
  }

  function updateCartQty(productId, newQty) {
    const item = cart.find((c) => c.product_id === productId);
    if (!item) return;
    const cleanQty = Math.round(Number(newQty));
    if (cleanQty <= 0) {
      const removed = removeFromCart(productId);
      if (!removed) renderCart();
      return;
    }
    if (cleanQty > item.stock) {
      posMsg(`Only ${item.stock} ${item.unit} in stock for "${item.name}".`, true);
      return;
    }
    item.quantity = cleanQty;
    posMsg("", false);
    renderCart();
  }

  function subtotal() {
    return cart.reduce((sum, c) => sum + c.selling_price * c.quantity, 0);
  }

  function grandTotal() {
    const sub = subtotal();
    const disc = Math.min(sub, Math.max(0, Number(document.getElementById("posDiscount")?.value || 0)));
    const taxRate = Math.max(0, Number(document.getElementById("posTaxRate")?.value || 0));
    const taxAmt = Number((((sub - disc) * taxRate) / 100).toFixed(2));
    return Math.max(0, sub - disc + taxAmt);
  }

  // ── Render cart table ───────────────────────────────────────
  function renderCart() {
    const tbody = document.getElementById("posCartBody");
    if (!tbody) return;

    if (!cart.length) {
      tbody.innerHTML =
        '<tr id="posEmptyRow"><td colspan="5" style="text-align:center;color:var(--muted);padding:20px;">Add products using the search box above.</td></tr>';
    } else {
      tbody.innerHTML = cart
        .map(
          (item) => `
        <tr data-pid="${item.product_id}">
          <td>
            <strong>${escHtml(item.name)}</strong><br>
            <small style="color:var(--muted)">Stock: ${item.stock} ${escHtml(item.unit)}</small>
          </td>
          <td>${fmt(item.selling_price)}</td>
          <td>
            <input type="number" class="pos-qty-input" min="1" step="1"
                   value="${Math.round(Number(item.quantity || 1))}"
                   data-pid="${item.product_id}"
                   style="width:72px;">
          </td>
          <td><strong>${fmt(item.selling_price * item.quantity)}</strong></td>
          <td>
            <button type="button" class="pos-remove-btn" data-pid="${item.product_id}" title="Delete item from bill" aria-label="Delete ${escHtml(item.name)}">&#x1F5D1;&#xFE0F;</button>
          </td>
        </tr>`
        )
        .join("");
    }

    const sub = subtotal();
    const disc = Math.min(sub, Math.max(0, Number(document.getElementById("posDiscount")?.value || 0)));
    const taxRate = Math.max(0, Number(document.getElementById("posTaxRate")?.value || 0));
    const taxAmt = Number((((sub - disc) * taxRate) / 100).toFixed(2));
    const gt = Math.max(0, sub - disc + taxAmt);

    const subEl = document.getElementById("posSubtotal");
    const taxEl = document.getElementById("posTaxAmount");
    const gtEl = document.getElementById("posGrandTotal");
    if (subEl) subEl.textContent = fmt(sub);
    if (taxEl) taxEl.textContent = fmt(taxAmt);
    if (gtEl) gtEl.textContent = fmt(gt);

    if (customerTabs[activeTabIndex]) {
      customerTabs[activeTabIndex].cart = cart;
      renderCustomerTabsBar();
    }
  }

  function setupCartEvents() {
    const tbody = document.getElementById("posCartBody");
    if (!tbody) return;

    tbody.addEventListener("click", (e) => {
      const btn = e.target.closest(".pos-remove-btn");
      if (btn) removeFromCart(btn.dataset.pid);
    });

    tbody.addEventListener("change", (e) => {
      const input = e.target.closest(".pos-qty-input");
      if (input) {
        updateCartQty(input.dataset.pid, Number(input.value));
      }
    });
  }

  // ── Checkout & Khata Udhar Processing ───────────────────────
  async function handleCheckout() {
    if (!cart.length) {
      posMsg("Add at least one product to the sale.", true);
      return;
    }

    const disc = Math.max(0, Number(document.getElementById("posDiscount")?.value || 0));
    const taxRate = Math.max(0, Number(document.getElementById("posTaxRate")?.value || 0));
    const paymentMethod = document.getElementById("posPaymentMethod")?.value || "cash";
    const customerContact = document.getElementById("posCustomerContact")?.value || "";
    const sub = subtotal();

    if (disc > sub) {
      posMsg("Discount cannot exceed the subtotal.", true);
      return;
    }

    // Phone & customer contact validation
    const parsedContact = parseCustomerContact(customerContact);
    const custInp = document.getElementById("posCustomerContact");

    if (parsedContact.hasPhoneError) {
      posMsg(parsedContact.phoneErrorMsg, true);
      if (custInp) {
        custInp.focus();
        custInp.style.outline = "2px solid #dc2626";
      }
      return;
    }

    if (paymentMethod === "credit") {
      const hasRealName = Boolean(
        parsedContact.raw
          .replace(/\+?[\d\s\-]{1,}/g, " ")
          .replace(/[-–,]/g, " ")
          .trim()
      );
      if (!hasRealName || !parsedContact.phone) {
        posMsg("⚠️ Both Customer Name and a 10-digit Mobile Number are required for Khata (Udhar) sale (e.g. Ramesh - 9876543210).", true);
        if (custInp) {
          custInp.focus();
          custInp.style.outline = "2px solid #dc2626";
        }
        return;
      }
    }

    if (custInp) custInp.style.outline = "";

    const btn = document.getElementById("confirmSaleBtn");
    if (btn) {
      btn.disabled = true;
      btn.textContent = "Processing…";
    }
    posMsg("", false);

    try {
      const items = cart.map((c) => ({
        product_id: c.product_id,
        quantity: c.quantity
      }));

      // In Supabase RPC storewise_checkout, accepted methods are ('cash', 'UPI', 'card').
      // For Khata/Credit, we pass 'cash' to the database so stock is properly deducted and sale recorded,
      // while we track the credit in the local Khata ledger.
      const dbPaymentMethod = paymentMethod === "credit" ? "cash" : paymentMethod;

      let data = null;
      const runOfflineCheckout = () => {
        if (!window.StoreWiseBackup?.queueOfflineSale) {
          throw new Error("No internet connection and offline sales queue is unavailable.");
        }
        const taxAmt = Math.round(((sub - disc) * taxRate) / 100 * 100) / 100;
        const totAmt = Math.max(0, sub - disc + taxAmt);
        const queued = window.StoreWiseBackup.queueOfflineSale({
          items,
          cartItems: cart,
          paymentMethod,
          dbPaymentMethod,
          discount: disc,
          taxRate,
          subtotal: sub,
          tax: taxAmt,
          total: totAmt,
          customerContact
        });
        // Update in-memory product counts immediately
        cart.forEach((c) => {
          const p = (window.allProducts || []).find((x) => x.id === c.product_id);
          if (p) p.quantity = Math.max(0, Number(p.quantity || 0) - Number(c.quantity || 0));
        });
        return queued;
      };

      if (!navigator.onLine) {
        data = runOfflineCheckout();
      } else {
        const { data: rpcData, error } = await window.storeWiseSupabase.rpc(
          "storewise_checkout",
          {
            p_items: items,
            p_payment_method: dbPaymentMethod,
            p_discount_amount: disc,
            p_tax_rate: taxRate
          }
        );

        if (error) {
          if (!navigator.onLine || /fetch|network/i.test(error.message || "")) {
            data = runOfflineCheckout();
          } else {
            throw error;
          }
        } else {
          data = rpcData;
        }
      }

      // Record to Khata ledger if payment method is Credit
      if (paymentMethod === "credit") {
        const parsed = parseCustomerContact(customerContact);
        const ledger = getKhataLedger();
        const khataEntry = {
          id: "khata_" + Date.now() + "_" + Math.floor(Math.random() * 1000),
          customer_name: parsed.name,
          customer_phone: parsed.phone,
          bill_number: data.bill_number || ("INV-" + Date.now().toString().slice(-6)),
          total_amount: Number(data.total || grandTotal()),
          paid_amount: 0,
          due_amount: Number(data.total || grandTotal()),
          date: new Date().toISOString(),
          items: cart.map((i) => `${i.name} (x${i.quantity})`).join(", ")
        };
        ledger.unshift(khataEntry);
        saveKhataLedger(ledger);
      }

      // Snapshot receipt and clear ONLY the paid customer's tab (keep other held customers safe!)
      const cartSnapshot = cart.slice();
      customerTabs.splice(activeTabIndex, 1);
      if (!customerTabs.length) {
        nextCustomerNum = 1;
        customerTabs = [makeCustomerTab("Customer 1")];
        activeTabIndex = 0;
      } else if (activeTabIndex >= customerTabs.length) {
        activeTabIndex = customerTabs.length - 1;
      }
      cart = customerTabs[activeTabIndex].cart;
      updateQueueBadge();

      const modal = document.getElementById("saleModal");
      if (modal) modal.style.display = "none";
      showBillReceipt(data, cartSnapshot, paymentMethod, customerContact);

      // Refresh background inventory and sales summaries
      if (typeof loadProducts === "function") {
        await loadProducts(true);
      }
      if (typeof loadTodaySales === "function") {
        await loadTodaySales();
      }
      if (typeof loadSales === "function") {
        await loadSales();
      }
      if (typeof refreshTodayWidget === "function") {
        refreshTodayWidget();
      }
    } catch (err) {
      posMsg(err.message || "Checkout failed. Please try again.", true);
    } finally {
      if (btn) {
        btn.disabled = false;
        btn.textContent = "Confirm & Pay";
      }
    }
  }

  // ── Bill receipt & Print ─────────────────────────────────────
  function showBillReceipt(result, cartSnapshot, paymentMethod, customerContact) {
    const shopName =
      (window.currentUser?.user_metadata?.shop_name) ||
      (window.currentUser?.user_metadata?.full_name) ||
      "StoreWise Store";

    const now = new Date().toLocaleString("en-IN", {
      dateStyle: "medium",
      timeStyle: "short"
    });

    const parsedCustomer = parseCustomerContact(customerContact);

    lastCompletedReceipt = {
      shopName,
      billNumber: result.bill_number || ("INV-" + Date.now().toString().slice(-6)),
      date: now,
      items: cartSnapshot,
      subtotal: result.subtotal || cartSnapshot.reduce((s, i) => s + i.selling_price * i.quantity, 0),
      discount: result.discount || 0,
      tax: result.tax || 0,
      total: result.total || 0,
      paymentMethod: paymentMethod,
      customerName: parsedCustomer.name,
      customerPhone: parsedCustomer.phone
    };

    const itemRows = cartSnapshot
      .map(
        (item) => `
      <tr>
        <td>${escHtml(item.name)}</td>
        <td style="text-align:right;">${Number(item.quantity)} ${escHtml(item.unit)}</td>
        <td style="text-align:right;">${fmt(item.selling_price)}</td>
        <td style="text-align:right;">${fmt(item.selling_price * item.quantity)}</td>
      </tr>`
      )
      .join("");

    const displayPayment = paymentMethod === "credit"
      ? `📒 KHATA / UDHAR (${escHtml(parsedCustomer.name)})`
      : paymentMethod.toUpperCase();

    const html = `
      <div class="bill-header">
        <h3>${escHtml(shopName)}</h3>
        <p>${now}</p>
        <p><strong>Bill #:</strong> ${escHtml(lastCompletedReceipt.billNumber)}</p>
        <p><strong>Payment:</strong> ${displayPayment}</p>
        ${parsedCustomer.phone ? `<p><strong>Customer:</strong> ${escHtml(parsedCustomer.name)} (${escHtml(parsedCustomer.phone)})</p>` : ""}
      </div>
      <table class="bill-items">
        <thead>
          <tr><th>Product</th><th style="text-align:right;">Qty</th><th style="text-align:right;">Rate</th><th style="text-align:right;">Amount</th></tr>
        </thead>
        <tbody>${itemRows}</tbody>
      </table>
      <div class="bill-totals">
        <div class="bill-row"><span>Subtotal</span><span>${fmt(lastCompletedReceipt.subtotal)}</span></div>
        ${Number(lastCompletedReceipt.discount) > 0 ? `<div class="bill-row"><span>Discount</span><span>- ${fmt(lastCompletedReceipt.discount)}</span></div>` : ""}
        ${Number(lastCompletedReceipt.tax) > 0 ? `<div class="bill-row"><span>Tax (GST)</span><span>+ ${fmt(lastCompletedReceipt.tax)}</span></div>` : ""}
        <div class="bill-row grand"><span><strong>Grand Total</strong></span><span><strong>${fmt(lastCompletedReceipt.total)}</strong></span></div>
      </div>
      <p class="bill-thanks">Thank you for shopping with us!</p>
    `;

    const contentEl = document.getElementById("billContent");
    if (contentEl) contentEl.innerHTML = html;

    const modal = document.getElementById("billModal");
    if (modal) modal.style.display = "flex";
  }

  // ── Khata (Customer Credit Ledger) Modal UI ──────────────────
  function openKhataModal() {
    const modal = document.getElementById("khataModal");
    if (!modal) return;
    modal.style.display = "flex";
    renderKhataTable();
    const searchInp = document.getElementById("khataSearchInput");
    if (searchInp) {
      searchInp.value = "";
      searchInp.focus();
    }
  }

  function closeKhataModal() {
    const modal = document.getElementById("khataModal");
    if (modal) modal.style.display = "none";
  }

  function renderKhataTable(searchFilter = "") {
    const tbody = document.getElementById("khataTableBody");
    const totalDueEl = document.getElementById("khataTotalDue");
    const countEl = document.getElementById("khataCustomerCount");
    if (!tbody) return;

    const ledger = getKhataLedger();
    const query = String(searchFilter || "").toLowerCase().trim();

    // Group ledger entries by customer (name + phone)
    const customerMap = new Map();
    let grandTotalDue = 0;

    ledger.forEach((entry) => {
      const key = (entry.customer_phone ? entry.customer_phone : entry.customer_name).toLowerCase();
      if (!customerMap.has(key)) {
        customerMap.set(key, {
          name: entry.customer_name,
          phone: entry.customer_phone || "",
          total_credit: 0,
          total_paid: 0,
          due_amount: 0,
          last_date: entry.date,
          entries: []
        });
      }
      const c = customerMap.get(key);
      c.total_credit += Number(entry.total_amount || 0);
      c.total_paid += Number(entry.paid_amount || 0);
      c.due_amount += Number(entry.due_amount || 0);
      c.entries.push(entry);
      if (new Date(entry.date) > new Date(c.last_date)) {
        c.last_date = entry.date;
      }
      grandTotalDue += Number(entry.due_amount || 0);
    });

    let customers = Array.from(customerMap.values());

    if (query) {
      customers = customers.filter((c) =>
        c.name.toLowerCase().includes(query) || c.phone.includes(query)
      );
    }

    // Only show customers who still have pending Udhar (settled customers are removed from Khata view
    // while their settled bill_number stays stored so Sales moves the amount into Cash Collected).
    const activeDebtors = customers.filter((c) => c.due_amount > 0);
    if (totalDueEl) totalDueEl.textContent = fmt(grandTotalDue);
    if (countEl) countEl.textContent = String(activeDebtors.length);

    if (!activeDebtors.length) {
      tbody.innerHTML = `<tr><td colspan="5" style="text-align:center;padding:24px;color:var(--muted);">No pending Khata (Udhar) dues. All clear! ✅</td></tr>`;
      return;
    }

    const nowMs = Date.now();
    tbody.innerHTML = activeDebtors
      .map((c) => {
        const dateStr = new Date(c.last_date).toLocaleDateString("en-IN", {
          day: "numeric",
          month: "short",
          year: "numeric"
        });
        const oldestUnpaidMs = Math.min(
          ...c.entries
            .filter((en) => Number(en.due_amount || 0) > 0)
            .map((en) => new Date(en.date).getTime())
        );
        const daysPending = Number.isFinite(oldestUnpaidMs)
          ? Math.max(0, Math.floor((nowMs - oldestUnpaidMs) / 86400000))
          : 0;
        const isOverdue3d = daysPending >= 3;
        const reminderBadge = isOverdue3d
          ? `<br><span class="status expired" style="font-size:10px;padding:2px 6px;margin-top:3px;display:inline-block;">⏰ ${daysPending}d unpaid — Remind!</span>`
          : `<br><small style="color:var(--muted);font-size:11px;">${daysPending === 0 ? "Added today" : `${daysPending}d pending`} (remind at 3d)</small>`;
        const custKey = c.phone || c.name;

        return `
          <tr>
            <td>
              <strong>${escHtml(c.name)}</strong>${reminderBadge}
            </td>
            <td>${c.phone ? `<a href="tel:${escHtml(c.phone)}" style="color:var(--blue);text-decoration:none;">📱 ${escHtml(c.phone)}</a>` : "—"}</td>
            <td><strong style="color:#dc2626; font-size:15px;">${fmt(c.due_amount)}</strong></td>
            <td><small style="color:var(--muted);">${dateStr}</small></td>
            <td>
              <div style="display:flex; gap:6px; flex-wrap:nowrap; white-space:nowrap;">
                <button type="button" class="small-button khata-mark-paid-btn" data-key="${escHtml(custKey)}" data-name="${escHtml(c.name)}" data-due="${c.due_amount}" style="background:#16a34a;color:#fff;" title="Mark full amount as Paid, remove from Khata, and move to Cash">✅ Paid</button>
                <button type="button" class="small-button khata-pay-btn" data-key="${escHtml(custKey)}" data-due="${c.due_amount}" title="Record partial payment">💵 Partial</button>
              </div>
            </td>
          </tr>
        `;
      })
      .join("");
  }

  function setupKhataEvents() {
    // Open Khata modal from nav
    document.querySelectorAll("#navKhataBtn").forEach((btn) => {
      btn.addEventListener("click", openKhataModal);
    });

    // Close buttons
    document.getElementById("closeKhataModal")?.addEventListener("click", closeKhataModal);
    document.getElementById("dismissKhataBtn")?.addEventListener("click", closeKhataModal);

    // Search filter
    document.getElementById("khataSearchInput")?.addEventListener("input", (e) => {
      renderKhataTable(e.target.value);
    });

    // Table actions (Record Payment)
    const tbody = document.getElementById("khataTableBody");
    if (!tbody) return;

    tbody.addEventListener("click", (e) => {
      // 1. One-click "Paid" button — settles full due, removes customer from Khata view, adds to Cash on Sales
      const markPaidBtn = e.target.closest(".khata-mark-paid-btn");
      if (markPaidBtn) {
        const customerKeyLower = String(markPaidBtn.dataset.key || "").toLowerCase();
        const customerName = markPaidBtn.dataset.name || markPaidBtn.dataset.key || "Customer";
        const currentDue = Number(markPaidBtn.dataset.due || 0);

        const ok = confirm(
          `Mark ₹${currentDue.toFixed(2)} from "${customerName}" as PAID?\n\nThis will remove ${customerName} from Khata and add ₹${currentDue.toFixed(2)} to Cash (Collected) on the Sales page.`
        );
        if (!ok) return;

        const ledger = getKhataLedger();
        const paidAt = new Date().toISOString();
        ledger.forEach((entry) => {
          const entryKey = String(entry.customer_phone || entry.customer_name || "").toLowerCase();
          if (entryKey === customerKeyLower && Number(entry.due_amount || 0) > 0) {
            const payingNow = Number(entry.due_amount || 0);
            entry.paid_amount = Number(entry.total_amount || 0);
            entry.due_amount = 0;
            entry.paid_at = paidAt;
            if (!Array.isArray(entry.payments)) entry.payments = [];
            entry.payments.push({ amount: payingNow, paid_at: paidAt, method: "cash" });
          }
        });

        saveKhataLedger(ledger);
        renderKhataTable(document.getElementById("khataSearchInput")?.value || "");
        return;
      }

      // 2. Partial payment
      const payBtn = e.target.closest(".khata-pay-btn");
      if (payBtn) {
        const customerKey = payBtn.dataset.key;
        const customerKeyLower = String(customerKey || "").toLowerCase();
        const currentDue = Number(payBtn.dataset.due || 0);

        const promptVal = prompt(
          `Record payment received from ${customerKey}:\n(Pending due: ₹${currentDue.toFixed(2)})`,
          currentDue.toFixed(2)
        );

        if (promptVal === null) return;
        const paidAmt = Number(promptVal);
        if (!Number.isFinite(paidAmt) || paidAmt <= 0) {
          alert("Please enter a valid payment amount.");
          return;
        }

        // Deduct from customer's entries in ledger starting from oldest
        const ledger = getKhataLedger();
        let remainingToDeduct = paidAmt;
        const paidAt = new Date().toISOString();

        for (let i = ledger.length - 1; i >= 0; i--) {
          const entry = ledger[i];
          const entryKey = String(entry.customer_phone || entry.customer_name || "").toLowerCase();
          if (entryKey === customerKeyLower && entry.due_amount > 0) {
            const deduct = Math.min(entry.due_amount, remainingToDeduct);
            entry.due_amount -= deduct;
            entry.paid_amount = (Number(entry.paid_amount) || 0) + deduct;
            entry.paid_at = paidAt;
            if (!Array.isArray(entry.payments)) entry.payments = [];
            entry.payments.push({ amount: deduct, paid_at: paidAt, method: "cash" });
            remainingToDeduct -= deduct;
            if (remainingToDeduct <= 0) break;
          }
        }

        saveKhataLedger(ledger);
        renderKhataTable(document.getElementById("khataSearchInput")?.value || "");
      }
    });
  }

  // ── Cashier Turbo Keyboard Shortcuts ────────────────────────
  function setupTurboKeyboardShortcuts() {
    window.addEventListener("keydown", (e) => {
      // 1. F2: Instant New Sale
      if (e.key === "F2") {
        e.preventDefault();
        openSaleModal();
        return;
      }

      // 2. Escape: Close modals (preserving held POS customer carts)
      if (e.key === "Escape") {
        const saleEl = document.getElementById("saleModal");
        if (saleEl && saleEl.style.display !== "none") {
          closeSaleModal();
        }
        const modals = ["billModal", "khataModal", "reorderModal", "clearanceModal"];
        modals.forEach((id) => {
          const el = document.getElementById(id);
          if (el && el.style.display !== "none") {
            el.style.display = "none";
          }
        });
        const res = document.getElementById("posSearchResults");
        if (res) res.style.display = "none";
        return;
      }

      // 3. F4: Cycle Payment Method in Sale modal
      if (e.key === "F4") {
        const saleModal = document.getElementById("saleModal");
        if (saleModal && saleModal.style.display === "flex") {
          e.preventDefault();
          const sel = document.getElementById("posPaymentMethod");
          if (sel) {
            const methods = ["cash", "UPI", "credit"];
            const currIdx = methods.indexOf(sel.value);
            const nextIdx = (currIdx + 1) % methods.length;
            sel.value = methods[nextIdx];
            sel.dispatchEvent(new Event("change"));
          }
        }
        return;
      }

      // 4. Ctrl + Enter or Cmd + Enter: Confirm & Pay
      if ((e.ctrlKey || e.metaKey) && e.key === "Enter") {
        const saleModal = document.getElementById("saleModal");
        if (saleModal && saleModal.style.display === "flex") {
          e.preventDefault();
          handleCheckout();
        }
      }
    });

    // Toggle contact highlight when payment method changes
    const paySelect = document.getElementById("posPaymentMethod");
    const contactField = document.getElementById("posCustomerContact");
    if (contactField && !contactField.dataset.boundValidation) {
      contactField.dataset.boundValidation = "1";
      contactField.addEventListener("input", () => {
        const res = parseCustomerContact(contactField.value);
        if (res.hasPhoneError) {
          contactField.style.outline = "2px solid #dc2626";
          posMsg(res.phoneErrorMsg, true);
        } else {
          contactField.style.outline = "";
          const msgEl = document.getElementById("posMessage");
          if (msgEl && msgEl.textContent.includes("10 digits")) posMsg("", false);
        }
      });
    }

    if (paySelect) {
      paySelect.addEventListener("change", () => {
        const contactInp = document.getElementById("posCustomerContact");
        const contactLabel = document.getElementById("posCustomerContactLabel");
        if (paySelect.value === "credit") {
          if (contactLabel) contactLabel.style.color = "#b91c1c";
          if (contactInp) {
            contactInp.placeholder = "Required: Name & Mobile for Khata";
            contactInp.focus();
          }
        } else {
          if (contactLabel) contactLabel.style.color = "";
          if (contactInp) contactInp.placeholder = "e.g. Ramesh - 9876543210";
        }
      });
    }
  }

  // ── Voice search in POS (Improved Accuracy & Live Feedback) ──
  function cleanVoiceTranscript(raw) {
    return String(raw || "")
      .replace(/[.,\/#!$%\^&\*;:{}=\-_`~()?]/g, " ")
      .replace(/\s+/g, " ")
      .trim()
      .replace(/^(add|search|find|show|give me|please|get)\s+/i, "")
      .trim();
  }

  function pickBestProductTranscript(alternatives, products) {
    const cleaned = alternatives.map(cleanVoiceTranscript).filter(Boolean);
    if (!cleaned.length) return "";
    if (!Array.isArray(products) || !products.length) return cleaned[0];

    for (const candidate of cleaned) {
      const lower = candidate.toLowerCase();
      const exact = products.find((p) => {
        const hay = [p.name, p.brand, p.sku].filter(Boolean).join(" ").toLowerCase();
        return hay.includes(lower);
      });
      if (exact) return candidate;
    }

    // Score alternatives by word overlap with product names/brands
    let bestText = cleaned[0];
    let bestScore = 0;
    for (const candidate of cleaned) {
      const words = candidate.toLowerCase().split(/\s+/).filter((w) => w.length >= 2);
      let score = 0;
      for (const p of products) {
        const hay = [p.name, p.brand, p.category].filter(Boolean).join(" ").toLowerCase();
        for (const w of words) {
          if (hay.includes(w)) score += w.length;
        }
      }
      if (score > bestScore) {
        bestScore = score;
        bestText = candidate;
      }
    }
    return bestText;
  }

  function setupPosVoice() {
    const btn = document.getElementById("posVoiceBtn");
    const inp = document.getElementById("posSearchInput");
    if (!btn || !inp) return;
    const SR = window.SpeechRecognition || window.webkitSpeechRecognition;
    if (!SR) {
      btn.style.display = "none";
      return;
    }

    const recognition = new SR();
    let isListening = false;
    const defaultPlaceholder = inp.placeholder;

    recognition.continuous = false;
    recognition.interimResults = true;
    recognition.maxAlternatives = 5;

    const resetUi = () => {
      isListening = false;
      btn.classList.remove("mic-active");
      btn.title = "Voice search (Click and speak product name)";
      inp.placeholder = defaultPlaceholder;
    };

    recognition.onstart = () => {
      isListening = true;
      btn.classList.add("mic-active");
      btn.title = "Listening… Click to stop";
      inp.placeholder = "🎤 Listening… Speak product name";
      posMsg("🎤 Listening… Speak clearly near the mic.", false);
    };

    recognition.onresult = (e) => {
      const result = e.results[e.results.length - 1];
      if (!result) return;

      if (!result.isFinal) {
        const liveText = cleanVoiceTranscript(result[0]?.transcript || "");
        if (liveText) {
          inp.value = liveText;
          inp.dispatchEvent(new Event("input"));
        }
        return;
      }

      const alternatives = [];
      for (let i = 0; i < result.length; i++) {
        if (result[i]?.transcript) alternatives.push(result[i].transcript);
      }

      const best = pickBestProductTranscript(alternatives, window.allProducts || []);
      if (best) {
        inp.value = best;
        inp.dispatchEvent(new Event("input"));
        posMsg(`🎤 Heard: "${best}"`, false);
        inp.focus();
      }
    };

    recognition.onerror = (e) => {
      const msgs = {
        "not-allowed": "Microphone permission blocked. Allow mic access in your browser bar.",
        "no-speech": "No speech heard. Please try again and speak closer to the mic.",
        "audio-capture": "No microphone found on this device.",
        "network": "Voice search needs an internet connection."
      };
      if (e.error !== "aborted") {
        posMsg(msgs[e.error] || `Voice search error: ${e.error}`, true);
      }
      resetUi();
    };

    recognition.onend = resetUi;

    btn.addEventListener("click", () => {
      if (isListening) {
        try { recognition.stop(); } catch {}
        return;
      }
      recognition.lang = localStorage.getItem("storewise_language") === "kn" ? "kn-IN" : "en-IN";
      try {
        recognition.start();
      } catch {
        resetUi();
      }
    });
  }

  // ── Init ────────────────────────────────────────────────────
  document.addEventListener("DOMContentLoaded", () => {
    // "New Sale" topbar button
    const quickBtn = document.getElementById("quickSaleButton");
    if (quickBtn) quickBtn.addEventListener("click", openSaleModal);

    // Close sale modal
    document.getElementById("closeSaleModal")?.addEventListener("click", closeSaleModal);
    document.getElementById("cancelSaleBtn")?.addEventListener("click", closeSaleModal);

    // Confirm & Pay
    document.getElementById("confirmSaleBtn")?.addEventListener("click", handleCheckout);

    // Discount & Tax recalculate totals live
    injectPosQueueAndTaxControls();
    document.getElementById("posDiscount")?.addEventListener("input", renderCart);
    document.getElementById("posTaxRate")?.addEventListener("change", renderCart);

    // Bill receipt
    document.getElementById("closeBillModal")?.addEventListener("click", () => {
      document.getElementById("billModal").style.display = "none";
    });
    document.getElementById("closeBillBtn")?.addEventListener("click", () => {
      document.getElementById("billModal").style.display = "none";
    });
    document.getElementById("printBillBtn")?.addEventListener("click", () => {
      window.print();
    });

    // Close modals on backdrop click
    document.getElementById("saleModal")?.addEventListener("click", (e) => {
      if (e.target === document.getElementById("saleModal")) closeSaleModal();
    });
    document.getElementById("billModal")?.addEventListener("click", (e) => {
      if (e.target === document.getElementById("billModal")) {
        document.getElementById("billModal").style.display = "none";
      }
    });
    document.getElementById("khataModal")?.addEventListener("click", (e) => {
      if (e.target === document.getElementById("khataModal")) closeKhataModal();
    });

    setupSearch();
    setupCartEvents();
    setupTurboKeyboardShortcuts();
    setupKhataEvents();
    renderKhataReminderBanner();
    setupPosVoice();
  });
})();
