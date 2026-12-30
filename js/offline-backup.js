// js/offline-backup.js — StoreWise Offline Data Backup & Restore Engine
// Automatically caches a local JSON snapshot of store data for offline access
// and lets the shop owner download/restore full backups anytime (even offline).
(function (global) {
  "use strict";

  const BACKUP_KEY = "storewise_offline_backup_v1";
  const OFFLINE_USER_KEY = "storewise_offline_user_v1";
  const OFFLINE_QUEUE_KEY = "storewise_offline_queue_v1";
  const OFFLINE_SALES_KEY = "storewise_offline_sales_queue_v1";
  const LOCAL_KEYS_TO_INCLUDE = [
    "storewise_purchase_orders_v1",
    "storewise_received_po_ids_v1",
    "storewise_cancelled_po_ids_v1",
    "storewise_hidden_po_ids_v1",
    "storewise_saved_gmails_v1",
    "storewise_sender_gmail_v1",
    "storewise_khata_ledger",
    "storewise_language",
    "storewise_theme"
  ];

  const client = () => window.storeWiseSupabase;

  function saveOfflineUser(user) {
    if (!user || !user.id) return;
    try {
      localStorage.setItem(
        OFFLINE_USER_KEY,
        JSON.stringify({
          id: user.id,
          email: user.email || "",
          user_metadata: user.user_metadata || {},
          savedAt: new Date().toISOString()
        })
      );
    } catch {}
  }

  function getOfflineUser() {
    try {
      const raw = JSON.parse(localStorage.getItem(OFFLINE_USER_KEY) || "null");
      return raw && raw.id ? raw : null;
    } catch {
      return null;
    }
  }

  // Resolves the logged-in user online, and falls back to cached user info when offline
  // so every page stays usable and viewable without a network connection.
  async function resolveUser(sbClient) {
    const sb = sbClient || client();
    if (sb && navigator.onLine) {
      try {
        let { data, error } = await sb.auth.getUser();
        if (error || !data?.user) {
          const { data: sData } = await sb.auth.getSession();
          if (sData?.session?.user) {
            data = { user: sData.session.user };
            error = null;
          }
        }
        if (!error && data?.user) {
          saveOfflineUser(data.user);
          return { user: data.user, offline: false };
        }
      } catch {
        // Network failure — fall through to offline cache
      }
    }

    if (sb) {
      try {
        const { data: sData } = await sb.auth.getSession();
        if (sData?.session?.user) {
          saveOfflineUser(sData.session.user);
          return { user: sData.session.user, offline: !navigator.onLine };
        }
      } catch {}
    }

    const cached = getOfflineUser();
    if (cached && (!navigator.onLine || true)) {
      // Only allow cached fallback when offline or if a snapshot exists
      if (!navigator.onLine) {
        return { user: cached, offline: true };
      }
    }
    return { user: null, offline: !navigator.onLine };
  }

  // ── Offline Product Save Queue (saves offline, auto-syncs online) ──
  function loadQueue() {
    try {
      const q = JSON.parse(localStorage.getItem(OFFLINE_QUEUE_KEY) || "[]");
      return Array.isArray(q) ? q : [];
    } catch {
      return [];
    }
  }

  function saveQueue(q) {
    try {
      localStorage.setItem(OFFLINE_QUEUE_KEY, JSON.stringify(q));
    } catch {}
    updateOfflineBanner();
    updateModalInfo();
  }

  function queueProductCreate(productPayload) {
    const tempId = "offline_" + Date.now() + "_" + Math.floor(Math.random() * 10000);
    const localRecord = {
      ...productPayload,
      id: tempId,
      created_at: new Date().toISOString(),
      updated_at: new Date().toISOString(),
      _offlinePending: true
    };
    const q = loadQueue();
    q.push({ type: "create", tempId, payload: productPayload, createdAt: Date.now() });
    saveQueue(q);

    const snap = loadSnapshot() || {};
    const products = Array.isArray(snap.products) ? [...snap.products, localRecord] : [localRecord];
    saveSnapshot({ products });
    return localRecord;
  }

  function queueProductUpdate(productId, updates) {
    const q = loadQueue();
    const createIdx = q.findIndex((op) => op.type === "create" && op.tempId === productId);
    if (createIdx >= 0) {
      q[createIdx].payload = { ...q[createIdx].payload, ...updates };
    } else {
      q.push({ type: "update", productId, payload: updates, createdAt: Date.now() });
    }
    saveQueue(q);

    const snap = loadSnapshot() || {};
    const products = (snap.products || []).map((p) =>
      p.id === productId ? { ...p, ...updates, _offlinePending: true } : p
    );
    saveSnapshot({ products });
  }

  function getPendingQueueCount() {
    return loadQueue().length + loadSalesQueue().length;
  }

  // ── Offline POS Sales Queue (allows billing offline, auto-syncs online) ──
  function loadSalesQueue() {
    try {
      const q = JSON.parse(localStorage.getItem(OFFLINE_SALES_KEY) || "[]");
      return Array.isArray(q) ? q : [];
    } catch {
      return [];
    }
  }

  function saveSalesQueue(q) {
    try {
      localStorage.setItem(OFFLINE_SALES_KEY, JSON.stringify(q));
    } catch {}
    updateOfflineBanner();
    updateModalInfo();
  }

  function queueOfflineSale({ items, cartItems, paymentMethod, dbPaymentMethod, discount, taxRate, subtotal, tax, total, customerContact }) {
    const now = new Date();
    const ymd = now.toLocaleDateString("en-CA", { timeZone: "Asia/Kolkata" }).replace(/-/g, "");
    const suffix = String(Math.floor(1000 + Math.random() * 9000));
    const billNumber = `OFF-${ymd}-${suffix}`;

    const q = loadSalesQueue();
    q.push({
      id: "offsale_" + Date.now() + "_" + suffix,
      billNumber,
      items,
      dbPaymentMethod: dbPaymentMethod || (paymentMethod === "credit" ? "cash" : paymentMethod),
      paymentMethod,
      discount: Number(discount || 0),
      taxRate: Number(taxRate || 0),
      customerContact: customerContact || "",
      createdAt: now.toISOString()
    });
    saveSalesQueue(q);

    // Optimistically decrement stock in local offline snapshot
    const snap = loadSnapshot() || {};
    const qtyByProd = new Map((cartItems || []).map((c) => [c.product_id, Number(c.quantity || 0)]));
    const updatedProducts = (snap.products || []).map((p) => {
      const dec = qtyByProd.get(p.id);
      if (!dec) return p;
      return { ...p, quantity: Math.max(0, Number(p.quantity || 0) - dec) };
    });
    saveSnapshot({ products: updatedProducts });

    return {
      success: true,
      offline: true,
      bill_number: billNumber,
      subtotal: Number(subtotal || 0),
      discount: Number(discount || 0),
      tax: Number(tax || 0),
      total: Number(total || 0)
    };
  }

  async function syncPendingSales(sbClient) {
    const sb = sbClient || client();
    if (!sb || !navigator.onLine) return { synced: 0, remaining: loadSalesQueue().length };
    const q = loadSalesQueue();
    if (!q.length) return { synced: 0, remaining: 0 };

    const remaining = [];
    let synced = 0;

    for (const s of q) {
      try {
        const { data, error } = await sb.rpc("storewise_checkout", {
          p_items: s.items,
          p_payment_method: s.dbPaymentMethod || "cash",
          p_discount_amount: Number(s.discount || 0),
          p_tax_rate: Number(s.taxRate || 0)
        });
        if (error) throw error;

        // If it was a Khata/Credit sale, update the local Khata entry with the synced bill_number
        if (s.paymentMethod === "credit" && data?.bill_number) {
          try {
            const ledger = JSON.parse(localStorage.getItem("storewise_khata_ledger") || "[]");
            let changed = false;
            ledger.forEach((k) => {
              if (k && k.bill_number === s.billNumber) {
                k.bill_number = data.bill_number;
                changed = true;
              }
            });
            if (changed) {
              localStorage.setItem("storewise_khata_ledger", JSON.stringify(ledger));
              window.dispatchEvent(new CustomEvent("storewise:khatachange"));
            }
          } catch {}
        }
        synced++;
      } catch (err) {
        console.warn("Offline sale sync failed:", s.billNumber, err.message);
        remaining.push(s);
      }
    }

    saveSalesQueue(remaining);
    if (synced > 0) {
      try { await backupNowFromCloud(); } catch {}
    }
    return { synced, remaining: remaining.length };
  }

  async function syncPendingQueue(sbClient) {
    const sb = sbClient || client();
    if (!sb || !navigator.onLine) return { synced: 0, remaining: loadQueue().length };
    const q = loadQueue();
    if (!q.length) return { synced: 0, remaining: 0 };

    const remaining = [];
    let synced = 0;

    for (const op of q) {
      try {
        if (op.type === "create") {
          const { data: inserted, error } = await sb
            .from("products")
            .insert(op.payload)
            .select()
            .single();
          if (error) throw error;
          if (inserted?.id) {
            await sb.from("stock_movements").insert({
              user_id: op.payload.user_id,
              product_id: inserted.id,
              movement_type: "initial_stock",
              quantity_change: inserted.quantity,
              old_quantity: 0,
              new_quantity: inserted.quantity,
              reason: "Initial stock (synced from offline)"
            });
          }
          synced++;
        } else if (op.type === "update") {
          const { error } = await sb
            .from("products")
            .update(op.payload)
            .eq("id", op.productId);
          if (error) throw error;
          synced++;
        }
      } catch (err) {
        console.warn("Offline queue sync failed for op:", op.type, err.message);
        remaining.push(op);
      }
    }

    saveQueue(remaining);
    if (synced > 0) {
      try { await backupNowFromCloud(); } catch {}
    }
    return { synced, remaining: remaining.length };
  }

  function updateOfflineBanner() {
    let banner = document.getElementById("swOfflineBanner");
    const pending = getPendingQueueCount();
    if (!navigator.onLine) {
      if (!banner) {
        banner = document.createElement("div");
        banner.id = "swOfflineBanner";
        banner.className = "sw-offline-banner";
        banner.setAttribute("role", "status");
        const header = document.querySelector(".topbar");
        if (header && header.parentNode) {
          header.parentNode.insertBefore(banner, header.nextSibling);
        } else {
          document.body.prepend(banner);
        }
      }
      const snap = loadSnapshot();
      const when = snap?.updatedAt ? formatTimestamp(snap.updatedAt) : "local cache";
      banner.innerHTML = `🟠 <strong>Offline Mode:</strong> Viewing &amp; saving to local backup (${when})${pending ? ` • <strong>${pending} pending sync</strong>` : ""}.`;
      banner.style.display = "flex";
    } else if (pending > 0) {
      if (!banner) {
        banner = document.createElement("div");
        banner.id = "swOfflineBanner";
        banner.className = "sw-offline-banner";
        banner.setAttribute("role", "status");
        const header = document.querySelector(".topbar");
        if (header && header.parentNode) {
          header.parentNode.insertBefore(banner, header.nextSibling);
        } else {
          document.body.prepend(banner);
        }
      }
      banner.innerHTML = `🔄 <strong>${pending} offline item(s)</strong> waiting to sync to cloud.`;
      banner.style.display = "flex";
    } else if (banner) {
      banner.style.display = "none";
    }
  }

  function loadSnapshot() {
    try {
      return JSON.parse(localStorage.getItem(BACKUP_KEY) || "null");
    } catch {
      return null;
    }
  }

  function saveSnapshot(partial = {}) {
    const existing = loadSnapshot() || {};
    const localData = {};
    LOCAL_KEYS_TO_INCLUDE.forEach((k) => {
      const val = localStorage.getItem(k);
      if (val !== null) localData[k] = val;
    });

    const snapshot = {
      version: 1,
      updatedAt: new Date().toISOString(),
      products: Array.isArray(partial.products) ? partial.products : (existing.products || []),
      sales: Array.isArray(partial.sales) ? partial.sales : (existing.sales || []),
      sale_items: Array.isArray(partial.sale_items) ? partial.sale_items : (existing.sale_items || []),
      stock_movements: Array.isArray(partial.stock_movements) ? partial.stock_movements : (existing.stock_movements || []),
      localData
    };

    try {
      localStorage.setItem(BACKUP_KEY, JSON.stringify(snapshot));
    } catch (err) {
      console.warn("Offline backup storage quota warning:", err.message);
    }
    return snapshot;
  }

  async function fetchAllRows(table, orderCol) {
    const pageSize = 1000;
    let allRows = [];
    let from = 0;

    while (true) {
      let query = client().from(table).select("*");
      if (orderCol) query = query.order(orderCol, { ascending: false });
      const { data, error } = await query.range(from, from + pageSize - 1);
      if (error) throw error;
      const batch = data || [];
      allRows = allRows.concat(batch);
      if (batch.length < pageSize) break;
      from += pageSize;
    }
    return allRows;
  }

  async function backupNowFromCloud() {
    if (!navigator.onLine) {
      return { ok: false, offline: true, snapshot: saveSnapshot() };
    }
    if (!client()) {
      return { ok: false, error: "Supabase not configured", snapshot: saveSnapshot() };
    }

    const products = await fetchAllRows("products", "name");
    let sales = [];
    let sale_items = [];
    let stock_movements = [];

    try { sales = await fetchAllRows("sales", "sale_date"); } catch {}
    try { sale_items = await fetchAllRows("sale_items"); } catch {}
    try { stock_movements = await fetchAllRows("stock_movements", "created_at"); } catch {}

    const snapshot = saveSnapshot({ products, sales, sale_items, stock_movements });
    return { ok: true, snapshot };
  }

  function downloadBackupJson() {
    const snapshot = loadSnapshot() || saveSnapshot();
    const dateTag = new Date().toISOString().slice(0, 10);
    const blob = new Blob([JSON.stringify(snapshot, null, 2)], { type: "application/json" });
    const url = URL.createObjectURL(blob);
    const link = document.createElement("a");
    link.href = url;
    link.download = `storewise-backup-${dateTag}.json`;
    document.body.appendChild(link);
    link.click();
    document.body.removeChild(link);
    URL.revokeObjectURL(url);
  }

  async function restoreFromJsonFile(file) {
    const text = await file.text();
    const parsed = JSON.parse(text);
    if (!parsed || typeof parsed !== "object") {
      throw new Error("Invalid backup file format.");
    }

    if (parsed.localData && typeof parsed.localData === "object") {
      Object.entries(parsed.localData).forEach(([k, v]) => {
        if (typeof v === "string") localStorage.setItem(k, v);
      });
    }

    saveSnapshot({
      products: Array.isArray(parsed.products) ? parsed.products : [],
      sales: Array.isArray(parsed.sales) ? parsed.sales : [],
      sale_items: Array.isArray(parsed.sale_items) ? parsed.sale_items : [],
      stock_movements: Array.isArray(parsed.stock_movements) ? parsed.stock_movements : []
    });

    return {
      productsCount: Array.isArray(parsed.products) ? parsed.products.length : 0,
      salesCount: Array.isArray(parsed.sales) ? parsed.sales.length : 0
    };
  }

  function formatTimestamp(iso) {
    if (!iso) return "Never";
    try {
      return new Date(iso).toLocaleString("en-IN", {
        day: "numeric",
        month: "short",
        year: "numeric",
        hour: "2-digit",
        minute: "2-digit"
      });
    } catch {
      return iso;
    }
  }

  function updateModalInfo() {
    const snap = loadSnapshot();
    const statusEl = document.getElementById("swBackupConnStatus");
    const lastEl = document.getElementById("swBackupLastTime");
    const countsEl = document.getElementById("swBackupCounts");

    if (statusEl) {
      statusEl.textContent = navigator.onLine ? "🟢 Online" : "🟠 Offline Mode (local backup active)";
      statusEl.style.color = navigator.onLine ? "#15803d" : "#d97706";
    }
    if (lastEl) lastEl.textContent = snap?.updatedAt ? formatTimestamp(snap.updatedAt) : "Not backed up yet";
    if (countsEl) {
      const pending = getPendingQueueCount();
      countsEl.textContent = snap
        ? `${(snap.products || []).length} products • ${(snap.sales || []).length} sales • ${pending} pending offline`
        : `${pending} pending offline`;
    }
  }

  function setFeedback(text, isErr = false) {
    const el = document.getElementById("swBackupMsg");
    if (!el) return;
    el.textContent = text;
    el.style.color = isErr ? "#dc2626" : "#15803d";
    el.style.display = text ? "block" : "none";
  }

  function injectBackupUi() {
    const topActions = document.querySelector(".topbar .top-actions");
    if (topActions && !document.getElementById("swBackupBtn")) {
      const btn = document.createElement("button");
      btn.id = "swBackupBtn";
      btn.type = "button";
      btn.className = "secondary-button backup-nav-btn";
      btn.title = "Offline Data Backup & Restore";
      btn.textContent = (window.StoreWiseI18n && window.StoreWiseI18n.t("btn_backup")) || "💾 Backup";

      const langEl = document.getElementById("swLangSelect") || document.getElementById("themeButton");
      if (langEl) {
        topActions.insertBefore(btn, langEl);
      } else {
        topActions.appendChild(btn);
      }
      btn.addEventListener("click", () => {
        updateModalInfo();
        setFeedback("");
        const m = document.getElementById("swBackupModal");
        if (m) m.style.display = "flex";
      });
    }

    const openBackupModal = () => {
      updateModalInfo();
      setFeedback("");
      const m = document.getElementById("swBackupModal");
      if (m) m.style.display = "flex";
    };
    document.getElementById("qaOfflineBackup")?.addEventListener("click", openBackupModal);

    if (!document.getElementById("swBackupModal")) {
      const html = `
        <div id="swBackupModal" class="modal-overlay" style="display:none;" role="dialog" aria-modal="true" aria-labelledby="swBackupTitle">
          <div class="modal-card" style="max-width:520px; width:94vw;">
            <div class="modal-header">
              <h2 id="swBackupTitle" style="margin:0;">💾 Offline Data Backup &amp; Restore</h2>
              <button id="closeSwBackupModal" type="button" class="close-btn" aria-label="Close">&times;</button>
            </div>
            <div style="padding:18px 20px;">
              <div class="subpanel-card" style="margin-bottom:14px; font-size:13px; line-height:1.7;">
                <div>Status: <strong id="swBackupConnStatus">Checking…</strong></div>
                <div>Last offline backup: <strong id="swBackupLastTime">Never</strong></div>
                <div>Cached data: <strong id="swBackupCounts">0 records</strong></div>
              </div>
              <div style="display:grid; gap:10px;">
                <button id="swBackupNowBtn" type="button" class="btn-pos" style="width:100%; justify-content:center;">
                  🔄 Save Offline Backup Now
                </button>
                <button id="swDownloadBackupBtn" type="button" style="width:100%; justify-content:center;">
                  📥 Download Backup File (.json)
                </button>
                <label class="secondary-button" style="width:100%; margin:0; text-align:center; cursor:pointer; display:flex; justify-content:center; align-items:center; padding:11px 16px;">
                  📤 Restore from Backup File (.json)
                  <input id="swRestoreBackupInput" type="file" accept=".json" style="display:none;">
                </label>
              </div>
              <p id="swBackupMsg" style="display:none; font-size:13px; font-weight:600; margin:12px 0 0;"></p>
              <small style="display:block; margin-top:12px; color:var(--muted); font-size:12px; line-height:1.4;">
                Includes products, sales, stock logs, purchase orders, Khata ledger, and frequently used Gmail addresses. Works even when you are offline.
              </small>
            </div>
            <div class="modal-actions" style="padding:12px 20px; display:flex; justify-content:flex-end; border-top:1px solid var(--border);">
              <button id="dismissSwBackupModal" type="button" class="secondary-button" style="margin:0;">Close</button>
            </div>
          </div>
        </div>
      `;
      document.body.insertAdjacentHTML("beforeend", html);

      const close = () => {
        const m = document.getElementById("swBackupModal");
        if (m) m.style.display = "none";
      };
      document.getElementById("closeSwBackupModal")?.addEventListener("click", close);
      document.getElementById("dismissSwBackupModal")?.addEventListener("click", close);
      document.getElementById("swBackupModal")?.addEventListener("click", (e) => {
        if (e.target.id === "swBackupModal") close();
      });

      document.getElementById("swBackupNowBtn")?.addEventListener("click", async () => {
        const b = document.getElementById("swBackupNowBtn");
        if (b) { b.disabled = true; b.textContent = "Backing up…"; }
        try {
          const res = await backupNowFromCloud();
          updateModalInfo();
          if (res.offline) {
            setFeedback("Offline right now — local settings & orders snapshot saved to this device.");
          } else if (res.ok) {
            setFeedback(`✅ Backup saved offline! (${res.snapshot.products.length} products, ${res.snapshot.sales.length} sales)`);
          } else {
            setFeedback("⚠️ Could not fetch cloud data; local snapshot updated.", true);
          }
        } catch (err) {
          setFeedback("Backup failed: " + err.message, true);
        } finally {
          if (b) { b.disabled = false; b.textContent = "🔄 Save Offline Backup Now"; }
        }
      });

      document.getElementById("swDownloadBackupBtn")?.addEventListener("click", () => {
        downloadBackupJson();
        updateModalInfo();
        setFeedback("✅ Backup JSON file downloaded to your computer.");
      });

      document.getElementById("swRestoreBackupInput")?.addEventListener("change", async (e) => {
        const file = e.target.files?.[0];
        if (!file) return;
        try {
          const info = await restoreFromJsonFile(file);
          updateModalInfo();
          setFeedback(`✅ Restored offline backup (${info.productsCount} products, ${info.salesCount} sales). Refresh page to see updated data.`);
        } catch (err) {
          setFeedback("Restore failed: " + err.message, true);
        } finally {
          e.target.value = "";
        }
      });
    }
  }

  document.addEventListener("DOMContentLoaded", () => {
    injectBackupUi();
    updateOfflineBanner();
    window.addEventListener("online", async () => {
      updateModalInfo();
      updateOfflineBanner();
      const prodRes = await syncPendingQueue(client());
      const saleRes = await syncPendingSales(client());
      if (prodRes.synced > 0 && typeof window.loadProducts === "function") {
        window.loadProducts(true);
      }
      if (saleRes.synced > 0 && typeof window.loadSales === "function") {
        window.loadSales();
      }
    });
    window.addEventListener("offline", () => {
      updateModalInfo();
      updateOfflineBanner();
    });
    if (navigator.onLine && getPendingQueueCount() > 0) {
      syncPendingQueue(client()).then((prodRes) => {
        if (prodRes.synced > 0 && typeof window.loadProducts === "function") {
          window.loadProducts(true);
        }
      });
      syncPendingSales(client()).then((saleRes) => {
        if (saleRes.synced > 0 && typeof window.loadSales === "function") {
          window.loadSales();
        }
      });
    }
  });

  global.StoreWiseBackup = {
    saveSnapshot,
    loadSnapshot,
    backupNowFromCloud,
    downloadBackupJson,
    restoreFromJsonFile,
    saveOfflineUser,
    getOfflineUser,
    resolveUser,
    queueProductCreate,
    queueProductUpdate,
    getPendingQueueCount,
    syncPendingQueue,
    queueOfflineSale,
    syncPendingSales
  };
})(window);
