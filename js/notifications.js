// ============================================================
//  StoreWise – Unified Notification Center & Background Alerts
//  Handles:
//   1. Browser Desktop Notifications + Service Worker (/sw.js)
//   2. Syncing session & preferences to server.js Windows Monitor
//   3. Alert categories: Expired, Expiring Soon, Low Stock,
//      Out of Stock, Pending Khata Dues, Evening Sales Summary
//   4. Navbar 🔔 Bell Badge + Notification Center Modal
// ============================================================

(function () {
  "use strict";

  const PREFS_KEY = "storewise_notif_prefs_v1";
  const SENT_MAP_KEY = "storewise_notif_sent_v1";
  const READ_SIGS_KEY = "storewise_notif_read_v1";
  const DB_LOGGED_KEY = "storewise_notif_dblog_v1";

  const DEFAULT_PREFS = {
    enabled: true,
    intervalMinutes: 15,
    cooldownHours: 4,
    expiringDays: 7,
    expired: true,
    expiringSoon: true,
    lowStock: true,
    outOfStock: true,
    khataDue: true,
    dailySummary: false
  };

  let swRegistration = null;
  let currentAlerts = [];
  let serverStatus = { hasSession: false, available: false };
  let browserCheckTimer = null;

  const client = () => window.storeWiseSupabase;

  function escHtml(v) {
    return String(v ?? "").replace(
      /[&<>"']/g,
      (c) => ({ "&": "&amp;", "<": "&lt;", ">": "&gt;", '"': "&quot;", "'": "&#39;" }[c])
    );
  }

  function loadPrefs() {
    try {
      const raw = JSON.parse(localStorage.getItem(PREFS_KEY) || "{}");
      return { ...DEFAULT_PREFS, ...raw };
    } catch {
      return { ...DEFAULT_PREFS };
    }
  }

  function savePrefs(prefs) {
    localStorage.setItem(PREFS_KEY, JSON.stringify(prefs));
  }

  function loadMap(key) {
    try {
      return JSON.parse(localStorage.getItem(key) || "{}");
    } catch {
      return {};
    }
  }

  function saveMap(key, obj) {
    localStorage.setItem(key, JSON.stringify(obj));
  }

  function getLocalTodayStr() {
    const d = new Date();
    const y = d.getFullYear();
    const m = String(d.getMonth() + 1).padStart(2, "0");
    const day = String(d.getDate()).padStart(2, "0");
    return `${y}-${m}-${day}`;
  }

  function daysBetweenDates(dateStr, todayStr) {
    const t1 = new Date(`${todayStr}T00:00:00`);
    const t2 = new Date(`${dateStr}T00:00:00`);
    return Math.round((t2 - t1) / 86400000);
  }

  function getKhataSummary() {
    try {
      const ledger = JSON.parse(localStorage.getItem("storewise_khata_ledger") || "[]");
      let totalDue = 0;
      const byCustomer = new Map();
      const nowMs = Date.now();

      for (const entry of ledger) {
        const amt = Number(entry.due_amount || 0);
        if (amt > 0) {
          totalDue += amt;
          const key = (entry.customer_phone || entry.customer_name || entry.id || "").toLowerCase();
          if (!byCustomer.has(key)) {
            byCustomer.set(key, {
              name: entry.customer_name || "Customer",
              phone: entry.customer_phone || "",
              due: 0,
              oldestDate: entry.date
            });
          }
          const c = byCustomer.get(key);
          c.due += amt;
          if (entry.date && new Date(entry.date).getTime() < new Date(c.oldestDate).getTime()) {
            c.oldestDate = entry.date;
          }
        }
      }

      const overdueItems = [];
      byCustomer.forEach((c) => {
        const days = c.oldestDate ? Math.max(0, Math.floor((nowMs - new Date(c.oldestDate).getTime()) / 86400000)) : 0;
        if (days >= 3) {
          overdueItems.push({
            name: c.name,
            phone: c.phone,
            due: Number(c.due.toFixed(2)),
            days,
            oldestDate: c.oldestDate
          });
        }
      });

      return {
        count: byCustomer.size,
        totalDue: Number(totalDue.toFixed(2)),
        overdueItems
      };
    } catch {
      return { count: 0, totalDue: 0, overdueItems: [] };
    }
  }

  function formatPreviewNames(items, max = 3) {
    const names = items.slice(0, max).map((i) => i.name);
    if (items.length > max) {
      return `${names.join(", ")} +${items.length - max} more`;
    }
    return names.join(", ");
  }

  // ── 1. Register Service Worker ──────────────────────────────
  async function initServiceWorker() {
    if (!("serviceWorker" in navigator)) return null;
    try {
      swRegistration = await navigator.serviceWorker.register("/sw.js", { scope: "/" });
      if ("periodicSync" in swRegistration) {
        try {
          const perm = await navigator.permissions.query({ name: "periodic-background-sync" });
          if (perm.state === "granted") {
            await swRegistration.periodicSync.register("storewise-stock-check", {
              minInterval: 15 * 60 * 1000
            });
          }
        } catch {
          // Periodic background sync optional
        }
      }
      return swRegistration;
    } catch (err) {
      console.warn("SW registration skipped:", err.message);
      return null;
    }
  }

  // ── 2. Show Browser Desktop Notification ────────────────────
  async function showBrowserNotification(title, body, { tag = "storewise-alert", url = "/index.html", renotify = false } = {}) {
    if (!("Notification" in window) || Notification.permission !== "granted") {
      return false;
    }

    try {
      if (swRegistration && swRegistration.active) {
        swRegistration.active.postMessage({
          type: "SHOW_NOTIFICATION",
          title,
          body,
          tag,
          url,
          renotify,
          requireInteraction: false
        });
        return true;
      }

      if (swRegistration && typeof swRegistration.showNotification === "function") {
        await swRegistration.showNotification(title, {
          body,
          icon: "/assets/icon.svg",
          badge: "/assets/icon.svg",
          tag,
          renotify,
          data: { url }
        });
        return true;
      }

      const n = new Notification(title, {
        body,
        icon: "/assets/icon.svg",
        tag
      });
      n.onclick = () => {
        window.focus();
        if (url && url !== window.location.pathname + window.location.search) {
          window.location.href = url;
        }
        n.close();
      };
      return true;
    } catch (err) {
      console.warn("Desktop notification error:", err.message);
      return false;
    }
  }

  // ── 3. Evaluate Alerts from Supabase + Khata ────────────────
  async function fetchAndEvaluateAlerts() {
    const sb = client();
    if (!sb) return [];

    const { data: sessData } = await sb.auth.getSession();
    const session = sessData?.session;
    if (!session) return [];

    const prefs = loadPrefs();
    const todayStr = getLocalTodayStr();
    const expWindow = Math.max(1, Number(prefs.expiringDays || 7));

    const { data: products, error } = await sb
      .from("products")
      .select("id, name, category, quantity, unit, low_stock_threshold, expiry_date, selling_price, purchase_price")
      .is("archived_at", null)
      .limit(2000);

    if (error || !Array.isArray(products)) {
      console.warn("Notification product fetch error:", error?.message);
      return [];
    }

    const expired = [];
    const expiringSoon = [];
    const outOfStock = [];
    const lowStock = [];

    for (const p of products) {
      const qty = Number(p.quantity || 0);
      const thr = Number(p.low_stock_threshold || 0);

      if (qty <= 0) {
        outOfStock.push(p);
      } else if (qty <= thr) {
        lowStock.push(p);
      }

      if (p.expiry_date && qty > 0) {
        const diff = daysBetweenDates(String(p.expiry_date).slice(0, 10), todayStr);
        if (diff < 0) {
          expired.push({ ...p, daysLeft: diff });
        } else if (diff <= expWindow) {
          expiringSoon.push({ ...p, daysLeft: diff });
        }
      }
    }

    const alerts = [];

    if (prefs.expired && expired.length > 0) {
      alerts.push({
        type: "expired",
        severity: "critical",
        icon: "🔴",
        title: `Expired Items (${expired.length})`,
        body: `Remove from shelf: ${formatPreviewNames(expired)}`,
        actionLabel: "View Expired",
        url: "/inventory.html?filter=expired",
        count: expired.length,
        relatedProductId: expired[0].id,
        signature: `expired:${expired.map((p) => p.id).sort().join(",")}`
      });
    }

    if (prefs.outOfStock && outOfStock.length > 0) {
      alerts.push({
        type: "out_of_stock",
        severity: "critical",
        icon: "🚨",
        title: `Out of Stock (${outOfStock.length})`,
        body: `Zero stock — losing sales: ${formatPreviewNames(outOfStock)}`,
        actionLabel: "Reorder Now",
        url: "/reorder.html?filter=out_of_stock",
        count: outOfStock.length,
        relatedProductId: outOfStock[0].id,
        signature: `oos:${outOfStock.map((p) => p.id).sort().join(",")}`
      });
    }

    if (prefs.lowStock && lowStock.length > 0) {
      alerts.push({
        type: "low_stock",
        severity: "warning",
        icon: "🟠",
        title: `Low Stock Alert (${lowStock.length})`,
        body: `Running low: ${formatPreviewNames(lowStock)}`,
        actionLabel: "Open Reorder Sheet",
        url: "/reorder.html?filter=low_stock",
        count: lowStock.length,
        relatedProductId: lowStock[0].id,
        signature: `low:${lowStock.map((p) => p.id).sort().join(",")}`
      });
    }

    if (prefs.expiringSoon && expiringSoon.length > 0) {
      alerts.push({
        type: "expiring_soon",
        severity: "urgent",
        icon: "🟡",
        title: `Expiring Within ${expWindow} Days (${expiringSoon.length})`,
        body: `Offer clearance discount: ${formatPreviewNames(expiringSoon)}`,
        actionLabel: "View Expiring",
        url: "/inventory.html?filter=expiring_soon",
        count: expiringSoon.length,
        relatedProductId: expiringSoon[0].id,
        signature: `expSoon:${expiringSoon.map((p) => p.id).sort().join(",")}`
      });
    }

    const khata = getKhataSummary();
    if (prefs.khataDue && Array.isArray(khata.overdueItems) && khata.overdueItems.length > 0) {
      const listPreview = khata.overdueItems
        .slice(0, 3)
        .map((c) => `${c.name}${c.phone ? ` (${c.phone})` : ""} - ₹${c.due.toFixed(0)} (${c.days}d)`)
        .join(", ");
      alerts.push({
        type: "khata_overdue_3d",
        severity: "urgent",
        icon: "⏰",
        title: `Khata 3-Day Payment Reminder (${khata.overdueItems.length})`,
        body: listPreview + (khata.overdueItems.length > 3 ? ` +${khata.overdueItems.length - 3} more` : ""),
        actionLabel: "Open Khata",
        url: "#khata",
        count: khata.overdueItems.length,
        relatedProductId: null,
        signature: `khata3d:${khata.overdueItems.map((c) => `${c.name}:${Math.round(c.due)}:${Math.floor(c.days / 3)}`).sort().join(",")}`
      });
    } else if (prefs.khataDue && khata.totalDue > 0) {
      alerts.push({
        type: "khata_due",
        severity: "info",
        icon: "📒",
        title: `Pending Khata Dues (₹${khata.totalDue.toFixed(2)})`,
        body: `${khata.count} customer(s) have unpaid credit balance.`,
        actionLabel: "Open Khata",
        url: "#khata",
        count: khata.count,
        relatedProductId: null,
        signature: `khata:${khata.count}:${Math.round(khata.totalDue)}`
      });
    }

    if (prefs.dailySummary && new Date().getHours() >= 20) {
      const startIso = new Date(`${todayStr}T00:00:00`).toISOString();
      const { data: salesToday } = await sb
        .from("sales")
        .select("id, total_amount")
        .eq("status", "completed")
        .gte("created_at", startIso)
        .limit(500);

      if (Array.isArray(salesToday)) {
        const rev = salesToday.reduce((sum, s) => sum + Number(s.total_amount || 0), 0);
        alerts.push({
          type: "daily_summary",
          severity: "info",
          icon: "📊",
          title: `Today's Sales Summary (${todayStr})`,
          body: `${salesToday.length} bill(s) • Total Revenue: ₹${rev.toFixed(2)}`,
          actionLabel: "View Report",
          url: "/sales.html",
          count: salesToday.length,
          relatedProductId: null,
          signature: `summary:${todayStr}`
        });
      }
    }

    currentAlerts = alerts;
    updateBellBadge();
    renderAlertsList();
    await logAlertsToDatabase(alerts, session.user.id);
    return alerts;
  }

  // Persist new alerts cleanly into Supabase notifications table (deduplicated per day/signature)
  async function logAlertsToDatabase(alerts, userId) {
    const sb = client();
    if (!sb || !userId || !alerts.length) return;

    const logged = loadMap(DB_LOGGED_KEY);
    const todayStr = getLocalTodayStr();
    const toInsert = [];

    for (const a of alerts) {
      const key = `${todayStr}:${a.signature}`;
      if (!logged[key]) {
        toInsert.push({
          user_id: userId,
          notification_type: a.type,
          title: a.title,
          message: a.body,
          is_read: false,
          related_product_id: a.relatedProductId || null
        });
        logged[key] = Date.now();
      }
    }

    if (!toInsert.length) return;
    try {
      const { error } = await sb.from("notifications").insert(toInsert);
      if (!error) {
        saveMap(DB_LOGGED_KEY, logged);
      }
    } catch {
      // Non-fatal if notifications table isn't created yet
    }
  }

  // ── 4. Sync Session & Prefs to Local Server Windows Monitor ─
  async function syncWithServer() {
    const sb = client();
    if (!sb) return;
    try {
      const { data } = await sb.auth.getSession();
      const session = data?.session;
      if (!session) return;

      const meta = session.user?.user_metadata || {};
      const shopName = meta.shop_name || meta.full_name || "StoreWise";
      const prefs = loadPrefs();
      const khataSummary = getKhataSummary();

      const res = await fetch("/api/notifications/sync", {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({
          session: {
            access_token: session.access_token,
            refresh_token: session.refresh_token,
            expires_at: session.expires_at,
            user_id: session.user.id
          },
          shopName,
          prefs,
          khataSummary
        })
      });

      if (res.ok) {
        const json = await res.json();
        serverStatus = { ...json, available: true };
        renderStatusBanner();
      }
    } catch {
      serverStatus = { available: false, hasSession: false };
      renderStatusBanner();
    }
  }

  async function clearServerSession() {
    try {
      await fetch("/api/notifications/clear-session", { method: "POST" });
    } catch {
      // Ignore if server offline
    }
  }

  // ── 5. Notify Browser if Alerts Are New / Cooled Down ───────
  async function maybeSendBrowserAlerts(alerts, force = false) {
    const prefs = loadPrefs();
    if (!prefs.enabled && !force) return;
    if (!("Notification" in window) || Notification.permission !== "granted") return;

    const sentMap = loadMap(SENT_MAP_KEY);
    const cooldownMs = Math.max(1, Number(prefs.cooldownHours || 4)) * 3600 * 1000;
    const now = Date.now();

    const due = alerts.filter((a) => {
      if (force) return true;
      const prev = sentMap[a.type];
      if (!prev) return true;
      if (prev.signature !== a.signature) return true;
      return (now - Number(prev.sentAt || 0)) >= cooldownMs;
    });

    if (!due.length) return;

    const primary = due[0];
    const title = due.length === 1
      ? `StoreWise — ${primary.title}`
      : `StoreWise — ${due.length} Alert Categories`;
    const body = due.length === 1
      ? primary.body
      : due.slice(0, 3).map((a) => `${a.icon} ${a.title}: ${a.body}`).join("\n");

    const ok = await showBrowserNotification(title, body, {
      tag: "storewise-summary-alert",
      url: primary.url === "#khata" ? "/index.html" : primary.url,
      renotify: force
    });

    if (ok) {
      for (const a of due) {
        sentMap[a.type] = { signature: a.signature, sentAt: now };
      }
      saveMap(SENT_MAP_KEY, sentMap);
    }
  }

  // ── 6. UI Injection: 🔔 Bell + Notification Center Modal ────
  function injectBellAndModal() {
    const topActions = document.querySelector(".topbar .top-actions");
    if (topActions && !document.getElementById("notifBellBtn")) {
      const bellBtn = document.createElement("button");
      bellBtn.id = "notifBellBtn";
      bellBtn.type = "button";
      bellBtn.className = "icon-btn notif-bell-btn";
      bellBtn.title = "Notifications & Background Alerts";
      bellBtn.setAttribute("aria-label", "Notifications & Background Alerts");
      bellBtn.innerHTML = `🔔<span id="notifBadge" class="notif-badge" style="display:none;">0</span>`;

      const themeBtn = document.getElementById("themeButton");
      if (themeBtn) {
        topActions.insertBefore(bellBtn, themeBtn);
      } else {
        topActions.appendChild(bellBtn);
      }
    }

    if (!document.getElementById("notificationCenterModal")) {
      const modalHtml = `
        <div id="notificationCenterModal" class="modal-overlay" style="display:none;" role="dialog" aria-modal="true" aria-labelledby="notifModalTitle">
          <div class="modal-card notif-modal-card">
            <div class="modal-header">
              <div>
                <h2 id="notifModalTitle" style="margin:0;">🔔 Alerts &amp; Background Notifications</h2>
                <small style="color:var(--muted);">Stay alerted for expired items, low stock &amp; dues even when not using the website</small>
              </div>
              <button id="closeNotifModalBtn" type="button" class="close-btn" aria-label="Close">&times;</button>
            </div>

            <div class="notif-modal-body">
              <!-- Quick Action Bar -->
              <div class="notif-actions-bar">
                <button id="notifEnableBrowserBtn" type="button" class="btn-pos" style="margin:0; font-size:13px;">🔔 Enable Desktop Alerts</button>
                <button id="notifCheckNowBtn" type="button" class="secondary-button" style="margin:0; font-size:13px;">🔄 Check Now</button>
                <button id="notifTestBtn" type="button" class="secondary-button" style="margin:0; font-size:13px;">⚡ Test Alert</button>
                <button id="notifMarkReadBtn" type="button" class="secondary-button" style="margin:0; font-size:13px;">✓ Mark All Read</button>
              </div>

              <p id="notifFeedbackMsg" class="notif-feedback" style="display:none;"></p>

              <!-- Active Alerts List -->
              <div class="notif-section">
                <div class="notif-section-head">
                  <strong>Active Shop Alerts</strong>
                  <span id="notifLastCheckedLabel" style="font-size:12px; color:var(--muted);"></span>
                </div>
                <div id="notifAlertsList" class="notif-alerts-list">
                  <p style="color:var(--muted); margin:8px 0;">Checking your inventory…</p>
                </div>
              </div>

              <!-- Settings Panel -->
              <details class="notif-settings-details">
                <summary>⚙️ Customize Which Notifications &amp; Timing You Receive</summary>
                <div class="notif-settings-grid">
                  <label class="notif-toggle"><input type="checkbox" id="prefNotifEnabled"> Enable Background Monitoring</label>
                  <label class="notif-toggle"><input type="checkbox" id="prefNotifExpired"> 🔴 Expired Items</label>
                  <label class="notif-toggle"><input type="checkbox" id="prefNotifLowStock"> 🟠 Low Stock Items</label>
                  <label class="notif-toggle"><input type="checkbox" id="prefNotifOutOfStock"> 🚨 Out of Stock Items</label>
                  <label class="notif-toggle"><input type="checkbox" id="prefNotifExpiringSoon"> 🟡 Expiring Soon Items</label>
                  <label class="notif-toggle"><input type="checkbox" id="prefNotifKhataDue"> 📒 Pending Khata / Credit Dues</label>
                  <label class="notif-toggle"><input type="checkbox" id="prefNotifDailySummary"> 📊 Evening Sales Summary (after 8 PM)</label>

                  <div class="notif-select-row">
                    <label>
                      Expiring Alert Window
                      <select id="prefNotifExpDays">
                        <option value="3">Within 3 days</option>
                        <option value="7">Within 7 days</option>
                        <option value="15">Within 15 days</option>
                        <option value="30">Within 30 days</option>
                      </select>
                    </label>
                    <label>
                      Background Check Every
                      <select id="prefNotifInterval">
                        <option value="5">5 minutes</option>
                        <option value="15">15 minutes</option>
                        <option value="30">30 minutes</option>
                        <option value="60">60 minutes</option>
                      </select>
                    </label>
                    <label>
                      Repeat Reminder Cooldown
                      <select id="prefNotifCooldown">
                        <option value="1">Every 1 hour</option>
                        <option value="4">Every 4 hours</option>
                        <option value="12">Every 12 hours</option>
                        <option value="24">Once a day</option>
                      </select>
                    </label>
                  </div>
                </div>
              </details>
            </div>

            <div class="modal-actions" style="padding:12px 18px; display:flex; justify-content:flex-end; border-top:1px solid var(--border);">
              <button id="dismissNotifModalBtn" type="button" class="secondary-button" style="margin:0;">Close</button>
            </div>
          </div>
        </div>
      `;
      document.body.insertAdjacentHTML("beforeend", modalHtml);
    }
  }

  function getUnreadAlerts() {
    const readMap = loadMap(READ_SIGS_KEY);
    return currentAlerts.filter((a) => readMap[a.type] !== a.signature);
  }

  function updateBellBadge() {
    const badge = document.getElementById("notifBadge");
    if (!badge) return;
    const unread = getUnreadAlerts();
    if (unread.length > 0) {
      badge.textContent = String(unread.length);
      badge.style.display = "inline-flex";
    } else {
      badge.style.display = "none";
    }
  }

  function renderStatusBanner() {
    const enableBtn = document.getElementById("notifEnableBrowserBtn");
    const perm = "Notification" in window ? Notification.permission : "unsupported";

    if (enableBtn) {
      if (perm === "granted") {
        enableBtn.style.display = "none";
      } else if (perm === "denied") {
        enableBtn.textContent = "🚫 Blocked in Browser";
        enableBtn.disabled = false;
        enableBtn.style.display = "";
      } else if (perm === "default") {
        enableBtn.textContent = "🔔 Enable Desktop Alerts";
        enableBtn.disabled = false;
        enableBtn.style.display = "";
      } else {
        enableBtn.style.display = "none";
      }
    }

    const lastEl = document.getElementById("notifLastCheckedLabel");
    if (lastEl && serverStatus.lastCheckAt) {
      const t = new Date(serverStatus.lastCheckAt).toLocaleTimeString("en-IN", { hour: "2-digit", minute: "2-digit" });
      lastEl.textContent = `Last background check: ${t}`;
    }
  }

  function renderAlertsList() {
    const list = document.getElementById("notifAlertsList");
    if (!list) return;

    const readMap = loadMap(READ_SIGS_KEY);

    if (!currentAlerts.length) {
      list.innerHTML = `
        <div class="notif-empty-state">
          ✅ <strong>All clear!</strong> No expired items, low stock warnings, or pending alerts right now.
        </div>`;
      return;
    }

    list.innerHTML = currentAlerts
      .map((a) => {
        const isRead = readMap[a.type] === a.signature;
        return `
          <div class="notif-card notif-sev-${escHtml(a.severity)} ${isRead ? "notif-read" : ""}">
            <div class="notif-card-main">
              <div class="notif-card-title">
                <span>${a.icon}</span>
                <strong>${escHtml(a.title)}</strong>
                ${!isRead ? `<span class="notif-new-dot">NEW</span>` : ""}
              </div>
              <p class="notif-card-body">${escHtml(a.body)}</p>
            </div>
            <div class="notif-card-actions">
              <button type="button" class="notif-go-btn" data-url="${escHtml(a.url)}" data-type="${escHtml(a.type)}" data-sig="${escHtml(a.signature)}">
                ${escHtml(a.actionLabel)}
              </button>
            </div>
          </div>`;
      })
      .join("");
  }

  function showFeedback(msg, isError = false) {
    const el = document.getElementById("notifFeedbackMsg");
    if (!el) return;
    el.textContent = msg;
    el.className = `notif-feedback ${isError ? "error" : "success"}`;
    el.style.display = "block";
    setTimeout(() => {
      if (el.textContent === msg) el.style.display = "none";
    }, 5000);
  }

  function populatePrefsForm() {
    const p = loadPrefs();
    const setChk = (id, val) => {
      const el = document.getElementById(id);
      if (el) el.checked = Boolean(val);
    };
    const setVal = (id, val) => {
      const el = document.getElementById(id);
      if (el) el.value = String(val);
    };

    setChk("prefNotifEnabled", p.enabled);
    setChk("prefNotifExpired", p.expired);
    setChk("prefNotifLowStock", p.lowStock);
    setChk("prefNotifOutOfStock", p.outOfStock);
    setChk("prefNotifExpiringSoon", p.expiringSoon);
    setChk("prefNotifKhataDue", p.khataDue);
    setChk("prefNotifDailySummary", p.dailySummary);
    setVal("prefNotifExpDays", p.expiringDays);
    setVal("prefNotifInterval", p.intervalMinutes);
    setVal("prefNotifCooldown", p.cooldownHours);
  }

  async function savePrefsFromForm() {
    const getChk = (id, def) => document.getElementById(id)?.checked ?? def;
    const getNum = (id, def) => Number(document.getElementById(id)?.value || def);

    const updated = {
      enabled: getChk("prefNotifEnabled", true),
      expired: getChk("prefNotifExpired", true),
      lowStock: getChk("prefNotifLowStock", true),
      outOfStock: getChk("prefNotifOutOfStock", true),
      expiringSoon: getChk("prefNotifExpiringSoon", true),
      khataDue: getChk("prefNotifKhataDue", true),
      dailySummary: getChk("prefNotifDailySummary", false),
      expiringDays: getNum("prefNotifExpDays", 7),
      intervalMinutes: getNum("prefNotifInterval", 15),
      cooldownHours: getNum("prefNotifCooldown", 4)
    };

    savePrefs(updated);
    scheduleBrowserPolling();
    await fetchAndEvaluateAlerts();
    await syncWithServer();
    showFeedback("Notification preferences saved.");
  }

  async function openNotifModal() {
    const modal = document.getElementById("notificationCenterModal");
    if (!modal) return;
    populatePrefsForm();
    renderStatusBanner();
    modal.style.display = "flex";
    await fetchAndEvaluateAlerts();
    await syncWithServer();
  }

  function closeNotifModal() {
    const modal = document.getElementById("notificationCenterModal");
    if (modal) modal.style.display = "none";
  }

  function scheduleBrowserPolling() {
    if (browserCheckTimer) {
      clearInterval(browserCheckTimer);
      browserCheckTimer = null;
    }
    const prefs = loadPrefs();
    const mins = Math.max(1, Math.min(240, Number(prefs.intervalMinutes || 15)));
    browserCheckTimer = setInterval(async () => {
      const alerts = await fetchAndEvaluateAlerts();
      await syncWithServer();
      await maybeSendBrowserAlerts(alerts, false);
    }, mins * 60 * 1000);
  }

  // ── 7. Wire Events ──────────────────────────────────────────
  function wireEvents() {
    document.getElementById("notifBellBtn")?.addEventListener("click", openNotifModal);
    document.getElementById("closeNotifModalBtn")?.addEventListener("click", closeNotifModal);
    document.getElementById("dismissNotifModalBtn")?.addEventListener("click", closeNotifModal);

    document.getElementById("notificationCenterModal")?.addEventListener("click", (e) => {
      if (e.target.id === "notificationCenterModal") closeNotifModal();
    });

    document.getElementById("notifEnableBrowserBtn")?.addEventListener("click", async () => {
      if (!("Notification" in window)) {
        showFeedback("Your browser does not support desktop notifications.", true);
        return;
      }
      if (Notification.permission === "denied") {
        showFeedback("Notifications are blocked in your browser. Click the lock/tune icon next to localhost:3000 and set Notifications to Allow.", true);
        return;
      }
      const perm = await Notification.requestPermission();
      renderStatusBanner();
      if (perm === "granted") {
        await showBrowserNotification(
          "StoreWise Alerts Enabled!",
          "You will now get desktop alerts for expired items, low stock, and pending dues.",
          { tag: "storewise-enabled", renotify: true }
        );
        showFeedback("Desktop notifications enabled! Alerts will show even when you're in other apps.");
      } else {
        showFeedback("Notification permission was not granted.", true);
      }
    });

    document.getElementById("notifCheckNowBtn")?.addEventListener("click", async () => {
      const btn = document.getElementById("notifCheckNowBtn");
      if (btn) {
        btn.disabled = true;
        btn.textContent = "Checking…";
      }
      try {
        await syncWithServer();
        const alerts = await fetchAndEvaluateAlerts();
        await maybeSendBrowserAlerts(alerts, true);

        let serverMsg = "";
        try {
          const r = await fetch("/api/notifications/check-now", {
            method: "POST",
            headers: { "Content-Type": "application/json" },
            body: JSON.stringify({ forceNotify: true })
          });
          if (r.ok) {
            const d = await r.json();
            if (d.sent && d.sent.length) serverMsg = " Windows notification sent!";
          }
        } catch {
          // Ignore if local server unavailable
        }

        if (alerts.length > 0) {
          showFeedback(`Found ${alerts.length} alert category(ies).${serverMsg}`);
        } else {
          showFeedback("Checked inventory — everything is healthy with zero alerts!");
        }
      } finally {
        if (btn) {
          btn.disabled = false;
          btn.textContent = "🔄 Check Now";
        }
      }
    });

    document.getElementById("notifTestBtn")?.addEventListener("click", async () => {
      if ("Notification" in window && Notification.permission === "default") {
        await Notification.requestPermission();
        renderStatusBanner();
      }

      const browserOk = await showBrowserNotification(
        "StoreWise — Test Notification",
        "Example: 2 Expired Items & 4 Low Stock items ready for review.",
        { tag: "storewise-test", renotify: true }
      );

      let winOk = false;
      try {
        const res = await fetch("/api/notifications/test", { method: "POST" });
        if (res.ok) {
          const data = await res.json();
          winOk = Boolean(data.sent);
        }
      } catch {
        winOk = false;
      }

      if (browserOk || winOk) {
        const parts = [];
        if (winOk) parts.push("Windows Desktop Alert");
        if (browserOk) parts.push("Browser Desktop Alert");
        showFeedback(`Test sent via: ${parts.join(" + ")}!`);
      } else {
        showFeedback("Click 'Enable Desktop Alerts' or make sure StoreWise is running via run_storewise.bat.", true);
      }
    });

    document.getElementById("notifMarkReadBtn")?.addEventListener("click", async () => {
      const readMap = loadMap(READ_SIGS_KEY);
      for (const a of currentAlerts) {
        readMap[a.type] = a.signature;
      }
      saveMap(READ_SIGS_KEY, readMap);
      updateBellBadge();
      renderAlertsList();

      const sb = client();
      if (sb) {
        try {
          const { data } = await sb.auth.getSession();
          if (data?.session?.user?.id) {
            await sb
              .from("notifications")
              .update({ is_read: true })
              .eq("user_id", data.session.user.id)
              .eq("is_read", false);
          }
        } catch {
          // Ignore DB error
        }
      }
      showFeedback("All active alerts marked as read.");
    });

    document.getElementById("notifAlertsList")?.addEventListener("click", (e) => {
      const btn = e.target.closest(".notif-go-btn");
      if (!btn) return;
      const url = btn.dataset.url;
      const type = btn.dataset.type;
      const sig = btn.dataset.sig;

      if (type && sig) {
        const readMap = loadMap(READ_SIGS_KEY);
        readMap[type] = sig;
        saveMap(READ_SIGS_KEY, readMap);
        updateBellBadge();
      }

      closeNotifModal();
      if (url === "#khata") {
        document.getElementById("navKhataBtn")?.click();
      } else if (url) {
        window.location.href = url;
      }
    });

    // Preference controls
    [
      "prefNotifEnabled",
      "prefNotifExpired",
      "prefNotifLowStock",
      "prefNotifOutOfStock",
      "prefNotifExpiringSoon",
      "prefNotifKhataDue",
      "prefNotifDailySummary",
      "prefNotifExpDays",
      "prefNotifInterval",
      "prefNotifCooldown"
    ].forEach((id) => {
      document.getElementById(id)?.addEventListener("change", savePrefsFromForm);
    });

    // Clear server background session if user explicitly signs out
    document.getElementById("logoutButton")?.addEventListener("click", () => {
      clearServerSession();
    });
  }

  // ── 8. Bootstrap ────────────────────────────────────────────
  document.addEventListener("DOMContentLoaded", async () => {
    injectBellAndModal();
    wireEvents();
    await initServiceWorker();

    const sb = client();
    if (sb) {
      sb.auth.onAuthStateChange((event) => {
        if (event === "SIGNED_OUT") {
          clearServerSession();
        } else if (event === "SIGNED_IN" || event === "TOKEN_REFRESHED") {
          syncWithServer();
        }
      });
    }

    // Initial check + server sync slightly after page scripts settle
    setTimeout(async () => {
      const alerts = await fetchAndEvaluateAlerts();
      await syncWithServer();
      await maybeSendBrowserAlerts(alerts, false);
      scheduleBrowserPolling();

      // Open Khata modal automatically if navigated from #khata notification
      if (window.location.hash === "#khata") {
        setTimeout(() => document.getElementById("navKhataBtn")?.click(), 250);
      }
    }, 1200);
  });

  window.refreshStoreWiseNotifications = async () => {
    const alerts = await fetchAndEvaluateAlerts();
    await syncWithServer();
    return alerts;
  };
})();
