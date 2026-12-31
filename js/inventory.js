// js/inventory.js — StoreWise High-Capacity Inventory Management
"use strict";

const client = () => window.storeWiseSupabase;

let currentUser = null;
let allProducts = [];
let editingProductId = null;
let realtimeSubscription = null;
let currentFilter = "all";
let currentCategory = "all";
let currentLanguage = localStorage.getItem("storewise_language") || "en";

// Pagination State
let currentPage = 1;
let itemsPerPage = 50;
let recentlySavedProductId = null;
let _toastTimer = null;

// Expose globals for pos.js
Object.defineProperty(window, "currentUser", {
  get: () => currentUser,
  set: (v) => { currentUser = v; },
  configurable: true
});
Object.defineProperty(window, "allProducts", {
  get: () => allProducts,
  set: (v) => { allProducts = v; },
  configurable: true
});

// Translations dictionary (English & Kannada)
const TRANSLATIONS = {
  en: {
    dashboard_title: "📦 Inventory",
    loading_shop: "Loading your shop...",
    refresh: "Refresh",
    dark_mode: "Dark mode",
    light_mode: "Light mode",
    sign_out: "Sign out",
    stat_product_types: "Product types",
    stat_total_stock: "Total stock units",
    stat_low_stock: "Low stock",
    stat_out_stock: "Out of stock",
    stat_expiring_soon: "Expiring soon",
    stat_expired: "Expired",
    hint_view_all: "View all",
    hint_in_stock: "View in stock",
    hint_low_stock: "Filter low stock",
    hint_out_stock: "Filter out of stock",
    hint_expiring: "Filter expiring",
    hint_expired: "Filter expired",
    heading_add_product: "Add a product",
    heading_edit_product: "Edit product: ",
    label_product_name: "Product name *",
    label_category: "Category *",
    opt_select_category: "Select category",
    label_brand: "Brand",
    label_unit: "Unit *",
    opt_select_unit: "Select unit",
    label_quantity: "Quantity *",
    label_threshold: "Low-stock threshold *",
    label_purchase_price: "Purchase price (₹) *",
    label_selling_price: "Selling price (₹) *",
    label_sku: "Product code / SKU",
    label_expiry_date: "Expiry date *",
    btn_save_product: "Save product",
    btn_update_product: "Update product",
    btn_cancel_edit: "Cancel edit",
    hint_batch_support: "For this initial version, each product has one expiry date. Batch-level expiry tracking will be added separately.",
    heading_products: "All Products",
    btn_import_csv: "Import CSV",
    btn_export_csv: "Export CSV",
    btn_show_all: "Show all",
    label_search_products: "Search products",
    th_product: "Product",
    th_category: "Category",
    th_stock: "Stock",
    th_threshold: "Threshold",
    th_selling_price: "Sell price",
    th_expiry_date: "Expiry",
    th_stock_status: "Stock Status",
    th_expiry_alert: "Expiry Alert",
    th_actions: "Actions",
    filter_expiring: "Filter Expiring",
    status_in_stock: "In stock",
    status_low_stock: "Low stock",
    status_out_stock: "Out of stock"
  },
  kn: {
    dashboard_title: "📦 ದಾಸ್ತಾನು (Inventory)",
    loading_shop: "ಅಂಗಡಿಯ ವಿವರಗಳನ್ನು ಲೋಡ್ ಮಾಡಲಾಗುತ್ತಿದೆ...",
    refresh: "ರೀಫ್ರೆಶ್ (Refresh)",
    dark_mode: "ಕತ್ತಲೆ ಮೋಡ್",
    light_mode: "ಬೆಳಕು ಮೋಡ್",
    sign_out: "ಲಾಗ್ ಔಟ್ (Sign out)",
    stat_product_types: "ಉತ್ಪನ್ನಗಳ ವಿಧಗಳು",
    stat_total_stock: "ಒಟ್ಟು ದಾಸ್ತಾನು",
    stat_low_stock: "ಕಡಿಮೆ ದಾಸ್ತಾನು",
    stat_out_stock: "ದಾಸ್ತಾನು ಖಾಲಿ",
    stat_expiring_soon: "ಬೇಗ ಅವಧಿ ಮುಗಿಯುವವು",
    stat_expired: "ಅವಧಿ ಮುಗಿದ ಸರಕುಗಳು",
    hint_view_all: "ಎಲ್ಲವನ್ನೂ ವೀಕ್ಷಿಸಿ",
    hint_in_stock: "ದಾಸ್ತಾನಿನಲ್ಲಿರುವವು",
    hint_low_stock: "ಕಡಿಮೆ ದಾಸ್ತಾನು ಮಾತ್ರ",
    hint_out_stock: "ಖಾಲಿಯಾದವುಗಳು",
    hint_expiring: "ಅವಧಿ ಮುಗಿಯುತ್ತಿರುವವು",
    hint_expired: "ಅವಧಿ ಮುಗಿದವುಗಳು",
    heading_add_product: "ಹೊಸ ಉತ್ಪನ್ನ ಸೇರಿಸಿ",
    heading_edit_product: "ಉತ್ಪನ್ನ ತಿದ್ದುಪಡಿ ಮಾಡಿ: ",
    label_product_name: "ಉತ್ಪನ್ನದ ಹೆಸರು *",
    label_category: "ವರ್ಗ (Category) *",
    opt_select_category: "ವರ್ಗ ಆಯ್ಕೆಮಾಡಿ",
    label_brand: "ಬ್ರ್ಯಾಂಡ್ ಹೆಸರು",
    label_unit: "ಪ್ರಮಾಣ ಅಳತೆ (Unit) *",
    opt_select_unit: "ಅಳತೆ ಆಯ್ಕೆಮಾಡಿ",
    label_quantity: "ಪ್ರಮಾಣ (Quantity) *",
    label_threshold: "ಕನಿಷ್ಠ ಎಚ್ಚರಿಕೆ ಮಿತಿ *",
    label_purchase_price: "ಖರೀದಿ ಬೆಲೆ (₹) *",
    label_selling_price: "ಮಾರಾಟ ಬೆಲೆ (₹) *",
    label_sku: "ಉತ್ಪನ್ನ ಕೋಡ್ / SKU",
    label_expiry_date: "ಮುಕ್ತಾಯ ದಿನಾಂಕ (Expiry) *",
    btn_save_product: "ಉತ್ಪನ್ನ ಉಳಿಸಿ",
    btn_update_product: "ಉತ್ಪನ್ನ ನವೀಕರಿಸಿ",
    btn_cancel_edit: "ರದ್ದುಮಾಡಿ",
    hint_batch_support: "ಪ್ರಸ್ತುತ ಆವೃತ್ತಿಯಲ್ಲಿ ಪ್ರತಿ ಉತ್ಪನ್ನಕ್ಕೆ ಒಂದು ಮುಕ್ತಾಯ ದಿನಾಂಕವಿರುತ್ತದೆ.",
    heading_products: "ಉತ್ಪನ್ನಗಳ ಪಟ್ಟಿ",
    btn_import_csv: "CSV ಇಂಪೋರ್ಟ್",
    btn_export_csv: "CSV ಎಕ್ಸ್‌ಪೋರ್ಟ್",
    btn_show_all: "ಎಲ್ಲವನ್ನೂ ತೋರಿಸಿ",
    label_search_products: "ಉತ್ಪನ್ನಗಳನ್ನು ಹುಡುಕಿ",
    th_product: "ಉತ್ಪನ್ನ",
    th_category: "ವರ್ಗ",
    th_stock: "ದಾಸ್ತಾನು",
    th_threshold: "ಎಚ್ಚರಿಕೆ ಮಿತಿ",
    th_selling_price: "ಮಾರಾಟ ಬೆಲೆ",
    th_expiry_date: "ಮುಕ್ತಾಯ ದಿನಾಂಕ",
    th_stock_status: "ದಾಸ್ತಾನು ಸ್ಥಿತಿ",
    th_expiry_alert: "ಅವಧಿ ಎಚ್ಚರಿಕೆ",
    th_actions: "ಕ್ರಮಗಳು",
    filter_expiring: "ಅವಧಿ ಮುಗಿಯುವವುಗಳನ್ನು ತೋರಿಸಿ",
    status_in_stock: "ದಾಸ್ತಾನು ಲಭ್ಯ",
    status_low_stock: "ಕಡಿಮೆ ದಾಸ್ತಾನು",
    status_out_stock: "ಖಾಲಿಯಾಗಿದೆ"
  },
  hi: {
    dashboard_title: "📦 इन्वेंटरी",
    loading_shop: "आपकी दुकान लोड हो रही है...",
    refresh: "रीफ्रेश",
    dark_mode: "डार्क मोड",
    light_mode: "लाइट मोड",
    sign_out: "लॉग आउट",
    stat_product_types: "उत्पाद प्रकार",
    stat_total_stock: "कुल स्टॉक यूनिट",
    stat_low_stock: "कम स्टॉक",
    stat_out_stock: "स्टॉक खत्म",
    stat_expiring_soon: "जल्द समाप्त",
    stat_expired: "एक्सपायर्ड",
    hint_view_all: "सभी देखें",
    hint_in_stock: "स्टॉक में देखें",
    hint_low_stock: "कम स्टॉक फ़िल्टर",
    hint_out_stock: "खत्म फ़िल्टर",
    hint_expiring: "जल्द समाप्त फ़िल्टर",
    hint_expired: "एक्सपायर्ड फ़िल्टर",
    heading_add_product: "नया उत्पाद जोड़ें",
    heading_edit_product: "उत्पाद संपादित करें: ",
    label_product_name: "उत्पाद का नाम *",
    label_category: "श्रेणी *",
    opt_select_category: "श्रेणी चुनें",
    label_brand: "ब्रांड",
    label_unit: "इकाई (Unit) *",
    opt_select_unit: "इकाई चुनें",
    label_quantity: "मात्रा *",
    label_threshold: "न्यूनतम स्टॉक सीमा *",
    label_purchase_price: "खरीद मूल्य (₹) *",
    label_selling_price: "बिक्री मूल्य (₹) *",
    label_sku: "उत्पाद कोड / SKU",
    label_expiry_date: "एक्सपायरी तिथि *",
    btn_save_product: "उत्पाद सहेजें",
    btn_update_product: "उत्पाद अपडेट करें",
    btn_cancel_edit: "रद्द करें",
    hint_batch_support: "इस संस्करण में प्रत्येक उत्पाद की एक एक्सपायरी तिथि होती है।",
    heading_products: "सभी उत्पाद",
    btn_import_csv: "CSV आयात",
    btn_export_csv: "CSV निर्यात",
    btn_show_all: "सभी दिखाएं",
    label_search_products: "उत्पाद खोजें",
    th_product: "उत्पाद",
    th_category: "श्रेणी",
    th_stock: "स्टॉक",
    th_threshold: "सीमा",
    th_selling_price: "बिक्री मूल्य",
    th_expiry_date: "एक्सपायरी",
    th_stock_status: "स्टॉक स्थिति",
    th_expiry_alert: "एक्सपायरी अलर्ट",
    th_actions: "कार्य",
    filter_expiring: "जल्द समाप्त फ़िल्टर",
    status_in_stock: "स्टॉक में",
    status_low_stock: "कम स्टॉक",
    status_out_stock: "स्टॉक खत्म"
  }
};

const FILTER_TITLES = {
  all: "All Products",
  in_stock: "In Stock Products",
  low_stock: "Low Stock Products (Need Reorder)",
  out_of_stock: "Out of Stock Products",
  expiring_soon: "Products Expiring Soon (Within 30 Days)",
  expired: "Expired Products (Action Required)"
};

function applyTranslations() {
  const dict = TRANSLATIONS[currentLanguage] || TRANSLATIONS.en;
  document.querySelectorAll("[data-i18n]").forEach((el) => {
    const key = el.getAttribute("data-i18n");
    if (dict[key]) {
      el.textContent = dict[key];
    }
  });

  const langBtn = document.getElementById("langButton");
  if (langBtn) {
    langBtn.textContent = currentLanguage === "en" ? "ಕನ್ನಡ" : "English";
  }

  const themeBtn = document.getElementById("themeButton");
  if (themeBtn) {
    const isDark = document.body.classList.contains("dark");
    themeBtn.textContent = isDark ? dict.light_mode : dict.dark_mode;
  }
}

function showToast(text, type = "") {
  if (!text) return;
  let toast = document.getElementById("swToast");
  if (!toast) {
    toast = document.createElement("div");
    toast.id = "swToast";
    toast.className = "sw-toast";
    toast.setAttribute("role", "status");
    toast.setAttribute("aria-live", "polite");
    document.body.appendChild(toast);
  }
  toast.textContent = text;
  toast.className = "sw-toast " + type + " show";
  if (_toastTimer) clearTimeout(_toastTimer);
  _toastTimer = setTimeout(() => {
    toast.classList.remove("show");
  }, type === "error" ? 6000 : 4000);
}

function showMessage(text, type = "", options = {}) {
  const element = document.getElementById("message");
  if (element) {
    element.textContent = text;
    element.className = "message " + type;
  }
  if (options.inline) {
    const formMsg = document.getElementById("formMessage");
    if (formMsg) {
      formMsg.textContent = text;
      formMsg.className = "form-inline-message " + type;
    }
  }
  if (options.toast || type === "error" || (type === "success" && options.inline)) {
    showToast(text, type);
  }
}

function syncUnitLockForProductName(nameOverride) {
  const form = document.getElementById("productForm");
  if (!form) return;
  const nameInput = form.elements["name"];
  const unitSelect = form.elements["unit"];
  const hint = document.getElementById("standardUnitHint");
  if (!nameInput || !unitSelect) return;

  const productName = typeof nameOverride === "string" ? nameOverride : nameInput.value;
  const allowedUnits = typeof window.getAllowedUnits === "function"
    ? window.getAllowedUnits(productName)
    : (typeof window.getStandardUnit === "function" && window.getStandardUnit(productName)
        ? [window.getStandardUnit(productName)]
        : null);

  Array.from(unitSelect.options).forEach((opt) => {
    if (!opt.value) {
      opt.disabled = Boolean(allowedUnits && allowedUnits.length);
      return;
    }
    if (!allowedUnits || !allowedUnits.length) {
      opt.disabled = false;
    } else {
      opt.disabled = !allowedUnits.some((u) => u.toLowerCase() === opt.value.toLowerCase());
    }
  });

  if (allowedUnits && allowedUnits.length) {
    const currentAllowed = allowedUnits.some((u) => u.toLowerCase() === String(unitSelect.value || "").toLowerCase());
    if (!currentAllowed) {
      unitSelect.value = allowedUnits[0];
    }
    if (hint) {
      hint.textContent = `Allowed units for "${productName.trim()}": ${allowedUnits.join(", ")}`;
      hint.style.display = "block";
    }
  } else if (hint) {
    hint.textContent = "";
    hint.style.display = "none";
  }
}

function escapeHtml(value) {
  return String(value ?? "").replace(/[&<>"']/g, (character) => ({
    "&": "&amp;",
    "<": "&lt;",
    ">": "&gt;",
    '"': "&quot;",
    "'": "&#39;"
  })[character]);
}

function money(value) {
  return "₹" + Number(value || 0).toFixed(2);
}

function productStatus(product) {
  const quantity = Number(product.quantity);
  const threshold = Number(product.low_stock_threshold);
  const dict = TRANSLATIONS[currentLanguage] || TRANSLATIONS.en;

  if (quantity <= 0) return [dict.status_out_stock, "out"];
  if (quantity <= threshold) return [dict.status_low_stock, "low"];

  return [dict.status_in_stock, "ok"];
}

function getExpiryAlert(product) {
  if (!product.expiry_date) {
    return {
      label: currentLanguage === "kn" ? "ಅವಧಿ ಇಲ್ಲ" : "No expiry",
      statusClass: "expiry-safe",
      daysLeft: null,
      level: "none"
    };
  }

  const today = new Date();
  today.setHours(0, 0, 0, 0);

  const [y, m, d] = product.expiry_date.split("-").map(Number);
  const expDate = new Date(y, m - 1, d);
  expDate.setHours(0, 0, 0, 0);

  const diffTime = expDate - today;
  const daysLeft = Math.ceil(diffTime / (1000 * 60 * 60 * 24));

  if (daysLeft < 0) {
    const daysAgo = Math.abs(daysLeft);
    const label = currentLanguage === "kn" ? `ಅವಧಿ ಮುಗಿದಿದೆ (${daysAgo} ದಿನಗಳ ಹಿಂದೆ)` : `Expired (${daysAgo}d ago)`;
    return { label, statusClass: "expired", daysLeft, level: "expired" };
  }

  if (daysLeft === 0) {
    const label = currentLanguage === "kn" ? "ಇಂದೇ ಮುಕ್ತಾಯವಾಗುತ್ತದೆ!" : "Expires TODAY!";
    return { label, statusClass: "expiring-critical", daysLeft, level: "critical" };
  }

  if (daysLeft <= 7) {
    const label = currentLanguage === "kn" ? `${daysLeft} ದಿನಗಳು ಉಳಿದಿವೆ` : `${daysLeft} days left`;
    return { label, statusClass: "expiring-critical", daysLeft, level: "critical" };
  }

  if (daysLeft <= 30) {
    const label = currentLanguage === "kn" ? `${daysLeft} ದಿನಗಳು ಉಳಿದಿವೆ` : `${daysLeft} days left`;
    return { label, statusClass: "expiring-soon", daysLeft, level: "warning" };
  }

  const label = currentLanguage === "kn" ? `${daysLeft} ದಿನಗಳು` : `${daysLeft} days`;
  return { label, statusClass: "expiry-safe", daysLeft, level: "safe" };
}

function updateSummary(products) {
  document.getElementById("productCount").textContent = products.length;

  const total = products.reduce((sum, product) => sum + Math.round(Number(product.quantity || 0)), 0);
  const low = products.filter((product) => {
    const quantity = Math.round(Number(product.quantity || 0));
    return quantity > 0 && quantity <= Math.round(Number(product.low_stock_threshold || 0));
  }).length;
  const out = products.filter((product) => Math.round(Number(product.quantity || 0)) <= 0).length;

  let expiringSoonCount = 0;
  let expiredCount = 0;

  products.forEach((p) => {
    const alert = getExpiryAlert(p);
    if (alert.level === "expired") {
      expiredCount++;
    } else if (alert.level === "critical" || alert.level === "warning") {
      expiringSoonCount++;
    }
  });

  document.getElementById("stockCount").textContent = Math.round(total).toLocaleString("en-IN");
  document.getElementById("lowStockCount").textContent = low;
  document.getElementById("outStockCount").textContent = out;
  document.getElementById("expiringSoonCount").textContent = expiringSoonCount;
  document.getElementById("expiredCount").textContent = expiredCount;

  // Expiry Alert Banner
  const alertBanner = document.getElementById("expiryAlertBanner");
  const alertText = document.getElementById("expiryAlertText");

  if (expiredCount > 0 || expiringSoonCount > 0) {
    alertBanner.style.display = "flex";
    let messageParts = [];
    if (expiredCount > 0) messageParts.push(`<strong>${expiredCount}</strong> product(s) have EXPIRED`);
    if (expiringSoonCount > 0) messageParts.push(`<strong>${expiringSoonCount}</strong> product(s) expire within 30 days`);
    alertText.innerHTML = `⚠️ <strong>Action Required:</strong> ${messageParts.join(" and ")}!`;
  } else {
    alertBanner.style.display = "none";
  }
}

function setCategoryFilter(categoryName, scroll = false) {
  currentCategory = categoryName || "all";
  currentPage = 1;
  const catSel = document.getElementById("categoryFilterSelect");
  if (catSel) catSel.value = currentCategory;
  setFilter(currentFilter, scroll);
}

function setFilter(filterName, scroll = false) {
  currentFilter = filterName;
  currentPage = 1;

  // Update stat cards
  document.querySelectorAll(".stat-card.clickable").forEach((card) => {
    if (card.dataset.filter === filterName) {
      card.classList.add("active");
    } else {
      card.classList.remove("active");
    }
  });

  // Update filter tabs
  document.querySelectorAll(".filter-tab").forEach((tab) => {
    if (tab.dataset.filter === filterName) {
      tab.classList.add("active");
    } else {
      tab.classList.remove("active");
    }
  });

  const heading = document.getElementById("tableHeading");
  const badge = document.getElementById("activeFilterBadge");
  const clearBtn = document.getElementById("clearFilterButton");

  const baseTitle = FILTER_TITLES[filterName] || "Products";
  heading.textContent = currentCategory !== "all" ? `${baseTitle} — ${currentCategory}` : baseTitle;

  if (filterName !== "all" || currentCategory !== "all") {
    const parts = [];
    if (filterName !== "all") parts.push(baseTitle);
    if (currentCategory !== "all") parts.push(`Category: ${currentCategory}`);
    badge.style.display = "inline-block";
    badge.innerHTML = `Viewing: <strong>${escapeHtml(parts.join(" • "))}</strong>`;
    clearBtn.style.display = "inline-block";
  } else {
    badge.style.display = "none";
    clearBtn.style.display = "none";
  }

  renderProducts();

  if (scroll) {
    const section = document.getElementById("productsSection");
    if (section) {
      section.scrollIntoView({ behavior: "smooth", block: "start" });
    }
  }
}

function locName(name) {
  return window.StoreWiseI18n?.localizeProductName ? window.StoreWiseI18n.localizeProductName(name) : String(name ?? "");
}
function locCat(cat) {
  return window.StoreWiseI18n?.localizeCategory ? window.StoreWiseI18n.localizeCategory(cat) : String(cat ?? "");
}
function locUnit(unit) {
  return window.StoreWiseI18n?.localizeUnit ? window.StoreWiseI18n.localizeUnit(unit) : String(unit ?? "");
}

function getFilteredProducts() {
  const search = document.getElementById("searchInput").value.trim().toLowerCase();

  return allProducts.filter((product) => {
    if (currentCategory !== "all" && (product.category || "") !== currentCategory) {
      return false;
    }

    const searchable = [
      product.name,
      locName(product.name),
      product.category,
      locCat(product.category),
      product.brand,
      product.sku,
      product.barcode
    ].join(" ").toLowerCase();

    const matchesSearch = !search || searchable.includes(search);
    if (!matchesSearch) return false;

    if (currentFilter === "in_stock") {
      return Math.round(Number(product.quantity)) > 0;
    } else if (currentFilter === "low_stock") {
      const q = Math.round(Number(product.quantity));
      return q > 0 && q <= Math.round(Number(product.low_stock_threshold));
    } else if (currentFilter === "out_of_stock") {
      return Math.round(Number(product.quantity)) <= 0;
    } else if (currentFilter === "expiring_soon") {
      const alert = getExpiryAlert(product);
      return alert.level === "critical" || alert.level === "warning";
    } else if (currentFilter === "expired") {
      const alert = getExpiryAlert(product);
      return alert.level === "expired";
    }

    return true;
  });
}

function updatePaginationUI(totalItems, totalPages) {
  const startIdx = totalItems === 0 ? 0 : (currentPage - 1) * itemsPerPage + 1;
  const endIdx = Math.min(currentPage * itemsPerPage, totalItems);

  const infoText = totalItems === 0
    ? "No products to display"
    : `Showing ${startIdx}–${endIdx} of ${totalItems} products`;

  const pageText = `Page ${currentPage} of ${Math.max(1, totalPages)}`;

  const setControls = (infoId, prevId, pageId, nextId) => {
    const elInfo = document.getElementById(infoId);
    const elPrev = document.getElementById(prevId);
    const elPage = document.getElementById(pageId);
    const elNext = document.getElementById(nextId);

    if (elInfo) elInfo.textContent = infoText;
    if (elPage) elPage.textContent = pageText;
    if (elPrev) elPrev.disabled = currentPage <= 1;
    if (elNext) elNext.disabled = currentPage >= totalPages;
  };

  setControls("paginationInfo", "prevPageBtn", "pageIndicator", "nextPageBtn");
  setControls("paginationInfoBottom", "prevPageBtnBottom", "pageIndicatorBottom", "nextPageBtnBottom");
}

function renderProducts() {
  const tbody = document.getElementById("productsTable");
  const filtered = getFilteredProducts();

  updateSummary(allProducts);

  const totalItems = filtered.length;
  const totalPages = Math.ceil(totalItems / itemsPerPage) || 1;

  if (currentPage > totalPages) currentPage = totalPages;
  if (currentPage < 1) currentPage = 1;

  updatePaginationUI(totalItems, totalPages);

  if (!totalItems) {
    const emptyMsg = currentFilter !== "all"
      ? `No products found matching "${FILTER_TITLES[currentFilter]}".`
      : "No products found. Click '+ Add New Product' above to create one.";
    tbody.innerHTML = `<tr><td colspan="10" style="text-align:center;padding:28px;color:var(--muted);">${emptyMsg}</td></tr>`;
    return;
  }

  // Slice for current page (enables smooth handling of 1800+ items!)
  const startIndex = (currentPage - 1) * itemsPerPage;
  const pageItems = filtered.slice(startIndex, startIndex + itemsPerPage);

  tbody.innerHTML = pageItems.map((product) => {
    const [status, statusClass] = productStatus(product);
    const expiry = product.expiry_date || "—";
    const expiryAlert = getExpiryAlert(product);
    const isExpiring = expiryAlert.level === "critical" || expiryAlert.level === "warning" || expiryAlert.level === "expired";

    const pendingTag = product._offlinePending
      ? ` <span class="status low" style="font-size:10px;padding:1px 6px;">Offline</span>`
      : "";

    return `
      <tr class="${product.id === recentlySavedProductId ? "row-just-saved" : ""}">
        <td>
          <strong>${escapeHtml(locName(product.name))}</strong>${pendingTag}
          <br><small style="color:var(--muted);">${escapeHtml(product.sku ? "SKU: " + product.sku : "")}${product.barcode ? " | Barcode: " + escapeHtml(product.barcode) : ""}</small>
        </td>
        <td>${escapeHtml(locCat(product.category))}</td>
        <td>${escapeHtml(product.brand || "—")}</td>
        <td><strong>${Math.round(Number(product.quantity || 0))}</strong> <small>${escapeHtml(locUnit(product.unit))}</small></td>
        <td>${Math.round(Number(product.low_stock_threshold || 0))}</td>
        <td><strong>${money(product.selling_price)}</strong></td>
        <td>${escapeHtml(expiry)}</td>
        <td><span class="status ${statusClass}">${status}</span></td>
        <td><span class="status ${expiryAlert.statusClass}" ${isExpiring ? `style="cursor:pointer;" title="Click to apply clearance markdown" data-action="clearance" data-id="${escapeHtml(product.id)}"` : ""}>${escapeHtml(expiryAlert.label)}</span></td>
        <td>
          <button class="small-button" data-action="edit" data-id="${escapeHtml(product.id)}" title="Edit product details">Edit</button>
          <button class="small-button" data-action="adjust" data-id="${escapeHtml(product.id)}" title="Adjust stock count">Adjust</button>
          ${isExpiring ? `<button class="small-button" data-action="clearance" data-id="${escapeHtml(product.id)}" style="background:#d97706;color:#fff;" title="Apply Clearance Discount">🏷️ Clearance</button>` : ""}
          <button class="small-button" data-action="delete" data-id="${escapeHtml(product.id)}" style="background:#dc2626;" title="Permanently delete">Delete</button>
        </td>
      </tr>
    `;
  }).join("");
}

async function loadProducts(silent = false) {
  if (!silent) showMessage("Loading products...");

  // Offline fallback using local backup snapshot
  if (!navigator.onLine && window.StoreWiseBackup) {
    const snap = window.StoreWiseBackup.loadSnapshot();
    if (snap && Array.isArray(snap.products)) {
      allProducts = snap.products.filter((p) => !p.archived_at);
      renderProducts();
      showMessage("🟠 Offline mode — showing last saved backup.", "");
      return;
    }
  }

  // Fetch in 1000-row pages so Supabase's default 1000-row API cap never hides products
  const pageSize = 1000;
  let allRows = [];
  let from = 0;

  while (true) {
    const { data, error } = await client()
      .from("products")
      .select("*")
      .is("archived_at", null)
      .order("name", { ascending: true })
      .range(from, from + pageSize - 1);

    if (error) {
      const snap = window.StoreWiseBackup?.loadSnapshot();
      if (snap && Array.isArray(snap.products) && snap.products.length) {
        allProducts = snap.products.filter((p) => !p.archived_at);
        renderProducts();
        showMessage("🟠 Showing offline backup (" + error.message + ")", "");
        return;
      }
      showMessage("Could not load products: " + error.message, "error");
      return;
    }

    const batch = data || [];
    allRows = allRows.concat(batch);
    if (batch.length < pageSize) break;
    from += pageSize;
  }

  allProducts = allRows;
  if (window.StoreWiseBackup) {
    window.StoreWiseBackup.saveSnapshot({ products: allRows });
  }
  renderProducts();
  if (!silent) showMessage("Inventory loaded.", "success");
}
window.loadProducts = loadProducts;

function openAddProductForm() {
  const panel = document.getElementById("collapsibleForm");
  const toggleBtn = document.getElementById("toggleFormBtn");
  if (panel) {
    panel.style.display = "block";
    if (toggleBtn) toggleBtn.textContent = "✖ Close Form";
  }
}

function toggleAddProductForm() {
  const panel = document.getElementById("collapsibleForm");
  const toggleBtn = document.getElementById("toggleFormBtn");
  if (!panel) return;

  const isHidden = panel.style.display === "none";
  panel.style.display = isHidden ? "block" : "none";
  if (toggleBtn) {
    toggleBtn.textContent = isHidden ? "✖ Close Form" : "➕ Add New Product";
  }
}

function startEditProduct(productId) {
  const product = allProducts.find((item) => item.id === productId);
  if (!product) return;

  editingProductId = productId;
  const form = document.getElementById("productForm");

  form.elements["product_id"].value = product.id;
  form.elements["name"].value = product.name || "";
  form.elements["category"].value = product.category || "";
  form.elements["brand"].value = product.brand || "";
  form.elements["unit"].value = product.unit || "piece";
  form.elements["quantity"].value = Math.round(Number(product.quantity || 0));
  form.elements["threshold"].value = Math.round(Number(product.low_stock_threshold || 0));
  form.elements["purchase_price"].value = Number(product.purchase_price);
  form.elements["selling_price"].value = Number(product.selling_price);
  form.elements["sku"].value = product.sku || "";
  if (form.elements["barcode"]) form.elements["barcode"].value = product.barcode || "";
  form.elements["expiry_date"].value = product.expiry_date || "";

  syncUnitLockForProductName(product.name || "");

  const formMsg = document.getElementById("formMessage");
  if (formMsg) {
    formMsg.textContent = "";
    formMsg.className = "form-inline-message";
  }

  const dict = TRANSLATIONS[currentLanguage] || TRANSLATIONS.en;
  document.getElementById("formHeading").textContent = dict.heading_edit_product + product.name;
  document.getElementById("saveProductButton").textContent = dict.btn_update_product;
  document.getElementById("cancelEditButton").style.display = "inline-block";

  openAddProductForm();
  form.scrollIntoView({ behavior: "smooth" });
  form.elements["name"].focus();
}

function cancelEdit() {
  editingProductId = null;
  const form = document.getElementById("productForm");
  form.reset();
  form.elements["product_id"].value = "";
  syncUnitLockForProductName("");
  const dict = TRANSLATIONS[currentLanguage] || TRANSLATIONS.en;
  document.getElementById("formHeading").textContent = dict.heading_add_product;
  document.getElementById("saveProductButton").textContent = dict.btn_save_product;
  document.getElementById("cancelEditButton").style.display = "none";
}

async function handleProductFormSubmit(event) {
  event.preventDefault();

  const form = event.currentTarget;
  const button = document.getElementById("saveProductButton");
  const data = new FormData(form);

  const name = String(data.get("name") || "").trim();
  const category = String(data.get("category") || "").trim();
  const brand = String(data.get("brand") || "").trim();
  const unitSelect = form.elements["unit"];
  const unit = String(data.get("unit") || (unitSelect ? unitSelect.value : "") || "").trim();
  const sku = String(data.get("sku") || "").trim();
  const barcode = String(data.get("barcode") || "").trim();
  const quantityRaw = Number(data.get("quantity"));
  const thresholdRaw = Number(data.get("threshold"));
  const purchasePrice = Number(data.get("purchase_price"));
  const sellingPrice = Number(data.get("selling_price"));
  const expiryDate = String(data.get("expiry_date") || "") || null;

  if (
    !name || !category || !unit ||
    !Number.isFinite(quantityRaw) || quantityRaw < 0 ||
    !Number.isFinite(thresholdRaw) || thresholdRaw < 0 ||
    !Number.isFinite(purchasePrice) || purchasePrice < 0 ||
    !Number.isFinite(sellingPrice) || sellingPrice < 0
  ) {
    showMessage("Check the required fields and numeric values.", "error", { inline: true, toast: true });
    return;
  }

  // Enforce standard unit per item (e.g. Rice -> kg only)
  if (typeof window.validateProductUnit === "function") {
    const unitCheck = window.validateProductUnit(name, unit);
    if (!unitCheck.valid) {
      syncUnitLockForProductName(name);
      showMessage(unitCheck.message, "error", { inline: true, toast: true });
      if (unitSelect) unitSelect.focus();
      return;
    }
  }

  const quantity = Math.round(quantityRaw);
  const threshold = Math.round(thresholdRaw);

  if (!expiryDate) {
    showMessage("Expiry date is required. Please select an expiry date.", "error", { inline: true, toast: true });
    if (form.elements["expiry_date"]) form.elements["expiry_date"].focus();
    return;
  }

  if (!editingProductId && quantity <= threshold) {
    showMessage(
      `Quantity (${quantity}) must be greater than the low-stock threshold (${threshold}) when adding a new product.`,
      "error",
      { inline: true, toast: true }
    );
    if (form.elements["quantity"]) form.elements["quantity"].focus();
    return;
  }

  if (purchasePrice > sellingPrice && sellingPrice >= 0) {
    const okLoss = confirm(
      `⚠️ Purchase price (₹${purchasePrice.toFixed(2)}) is higher than Selling price (₹${sellingPrice.toFixed(2)}).\n\nSelling this product will result in NEGATIVE profit!\nClick OK to save anyway, or Cancel to fix the prices.`
    );
    if (!okLoss) return;
  }

  button.disabled = true;

  try {
    const nameLower = name.toLowerCase();
    const brandLower = brand.toLowerCase();
    const skuLower = sku.toLowerCase();
    const barcodeLower = barcode.toLowerCase();

    if (editingProductId) {
      button.textContent = "Updating...";

      if (skuLower) {
        const skuConflict = allProducts.find((p) =>
          p.id !== editingProductId && (p.sku || "").trim().toLowerCase() === skuLower
        );
        if (skuConflict) {
          throw new Error(`Another product already uses SKU "${sku}" (${skuConflict.name}${skuConflict.brand ? " - " + skuConflict.brand : ""}).`);
        }
      }

      if (barcodeLower) {
        const barcodeConflict = allProducts.find((p) =>
          p.id !== editingProductId && (p.barcode || "").trim().toLowerCase() === barcodeLower
        );
        if (barcodeConflict) {
          throw new Error(`Another product already uses Barcode "${barcode}" (${barcodeConflict.name}).`);
        }
      }

      const duplicateOnEdit = allProducts.find((p) =>
        p.id !== editingProductId &&
        (p.name || "").trim().toLowerCase() === nameLower &&
        (p.brand || "").trim().toLowerCase() === brandLower &&
        (p.sku || "").trim().toLowerCase() === skuLower
      );
      if (duplicateOnEdit) {
        throw new Error("Another product with the same name, brand, and SKU already exists.");
      }

      const oldProduct = allProducts.find((p) => p.id === editingProductId);
      const oldQuantity = oldProduct ? Number(oldProduct.quantity) : quantity;

      const updatePayload = {
        name,
        category,
        brand: brand || null,
        unit,
        quantity,
        low_stock_threshold: threshold,
        purchase_price: purchasePrice,
        selling_price: sellingPrice,
        sku: sku || null,
        barcode: barcode || null,
        expiry_date: expiryDate,
        updated_at: new Date().toISOString()
      };

      const saveUpdateOffline = () => {
        if (!window.StoreWiseBackup?.queueProductUpdate) {
          throw new Error("Offline save module not available.");
        }
        window.StoreWiseBackup.queueProductUpdate(editingProductId, updatePayload);
        const idx = allProducts.findIndex((p) => p.id === editingProductId);
        if (idx >= 0) {
          allProducts[idx] = { ...allProducts[idx], ...updatePayload, _offlinePending: true };
        }
        recentlySavedProductId = editingProductId;
        renderProducts();
        showMessage(`🟠 Product "${locName(name)}" updated offline! It will sync automatically when online.`, "success", { inline: true, toast: true });
        cancelEdit();
      };

      if (!navigator.onLine || String(editingProductId).startsWith("offline_")) {
        saveUpdateOffline();
        return;
      }

      let updatedProduct = null;
      const { data: updData, error: updateError } = await client()
        .from("products")
        .update(updatePayload)
        .eq("id", editingProductId)
        .select()
        .single();

      if (updateError) {
        if (!navigator.onLine || /fetch|network/i.test(updateError.message || "")) {
          saveUpdateOffline();
          return;
        }
        throw updateError;
      }
      updatedProduct = updData;

      if (oldQuantity !== quantity) {
        const { error: moveError } = await client().from("stock_movements").insert({
          user_id: currentUser.id,
          product_id: editingProductId,
          movement_type: "adjustment",
          quantity_change: quantity - oldQuantity,
          old_quantity: oldQuantity,
          new_quantity: quantity,
          reason: "Product details updated"
        });
        if (moveError) console.warn("Could not record stock movement:", moveError.message);
      }

      if (updatedProduct) {
        recentlySavedProductId = updatedProduct.id;
        setTimeout(() => {
          if (recentlySavedProductId === updatedProduct.id) {
            recentlySavedProductId = null;
            renderProducts();
          }
        }, 4000);
      }

      showMessage(`✅ Product "${locName(name)}"${brand ? " (" + brand + ")" : ""} updated successfully!`, "success", { inline: true, toast: true });
      cancelEdit();
    } else {
      button.textContent = "Saving...";

      // Allow same product name if brand and SKU code are different.
      if (skuLower) {
        const skuExists = allProducts.find((p) => (p.sku || "").trim().toLowerCase() === skuLower);
        if (skuExists) {
          throw new Error(`A product with SKU "${sku}" already exists (${skuExists.name}${skuExists.brand ? " - " + skuExists.brand : ""}).`);
        }
      }

      if (barcodeLower) {
        const barcodeExists = allProducts.find((p) => (p.barcode || "").trim().toLowerCase() === barcodeLower);
        if (barcodeExists) {
          throw new Error(`A product with Barcode "${barcode}" already exists (${barcodeExists.name}).`);
        }
      }

      const duplicate = allProducts.find((product) =>
        (product.name || "").trim().toLowerCase() === nameLower &&
        (product.brand || "").trim().toLowerCase() === brandLower &&
        (product.sku || "").trim().toLowerCase() === skuLower
      );

      if (duplicate) {
        throw new Error("A product with the same name, brand, and SKU already exists. Change the brand/SKU or use Edit instead.");
      }

      const insertPayload = {
        user_id: currentUser.id,
        name,
        category,
        brand: brand || null,
        unit,
        quantity,
        low_stock_threshold: threshold,
        purchase_price: purchasePrice,
        selling_price: sellingPrice,
        sku: sku || null,
        barcode: barcode || null,
        expiry_date: expiryDate
      };

      const finishLocalInsert = (savedProduct, isOffline) => {
        allProducts.push(savedProduct);
        allProducts.sort((a, b) => (a.name || "").localeCompare(b.name || ""));
        recentlySavedProductId = savedProduct.id;

        const searchInput = document.getElementById("searchInput");
        if (currentFilter !== "all" || currentCategory !== "all" || (searchInput && searchInput.value.trim())) {
          if (searchInput) searchInput.value = "";
          currentCategory = "all";
          const catSel = document.getElementById("categoryFilterSelect");
          if (catSel) catSel.value = "all";
          currentFilter = "all";
        }

        const filteredNow = getFilteredProducts();
        const idx = filteredNow.findIndex((p) => p.id === savedProduct.id);
        if (idx >= 0) currentPage = Math.floor(idx / itemsPerPage) + 1;

        renderProducts();
        setTimeout(() => {
          if (recentlySavedProductId === savedProduct.id) {
            recentlySavedProductId = null;
            renderProducts();
          }
        }, 4500);

        const metaParts = [];
        if (brand) metaParts.push(brand);
        if (sku) metaParts.push("SKU: " + sku);
        const metaText = metaParts.length ? ` (${metaParts.join(", ")})` : "";
        const msg = isOffline
          ? `🟠 Product "${locName(name)}"${metaText} saved offline! Will sync when online.`
          : `✅ Product "${locName(name)}"${metaText} saved successfully in ${locUnit(unit)}!`;
        showMessage(msg, "success", { inline: true, toast: true });
        form.reset();
        syncUnitLockForProductName("");
      };

      if (!navigator.onLine && window.StoreWiseBackup?.queueProductCreate) {
        const offlineProduct = window.StoreWiseBackup.queueProductCreate(insertPayload);
        finishLocalInsert(offlineProduct, true);
        return;
      }

      const { data: product, error } = await client()
        .from("products")
        .insert(insertPayload)
        .select()
        .single();

      if (error) {
        if ((!navigator.onLine || /fetch|network/i.test(error.message || "")) && window.StoreWiseBackup?.queueProductCreate) {
          const offlineProduct = window.StoreWiseBackup.queueProductCreate(insertPayload);
          finishLocalInsert(offlineProduct, true);
          return;
        }
        throw error;
      }

      const { error: moveError } = await client()
        .from("stock_movements")
        .insert({
          user_id: currentUser.id,
          product_id: product.id,
          movement_type: "initial_stock",
          quantity_change: quantity,
          old_quantity: 0,
          new_quantity: quantity,
          reason: "Initial stock"
        });
      if (moveError) console.warn("Could not record initial stock movement:", moveError.message);

      finishLocalInsert(product, false);
    }

    if (navigator.onLine) {
      await loadProducts(true);
    }
  } catch (error) {
    showMessage(error.message || "Operation failed.", "error", { inline: true, toast: true });
  } finally {
    button.disabled = false;
    const dict = TRANSLATIONS[currentLanguage] || TRANSLATIONS.en;
    button.textContent = editingProductId ? dict.btn_update_product : dict.btn_save_product;
  }
}

async function adjustStock(productId) {
  const product = allProducts.find((item) => item.id === productId);
  if (!product) return;

  const currentQtyInt = Math.round(Number(product.quantity || 0));
  const quantityText = prompt(
    `Current stock: ${currentQtyInt} ${product.unit}\nEnter the new total quantity (whole number):`,
    String(currentQtyInt)
  );
  if (quantityText === null) return;

  const parsedQuantity = Number(quantityText);
  if (!Number.isFinite(parsedQuantity) || parsedQuantity < 0) {
    showMessage("Enter a valid whole number quantity of zero or more.", "error");
    return;
  }
  const newQuantity = Math.round(parsedQuantity);

  const reason = prompt("Why is the stock changing? (e.g. 'Received stock', 'Damaged goods')");
  if (!reason || !reason.trim()) {
    showMessage("A reason is required for stock adjustments.", "error");
    return;
  }

  if (newQuantity === currentQtyInt && newQuantity === Number(product.quantity)) {
    showMessage("Quantity has not changed.");
    return;
  }

  const { error } = await client().rpc("adjust_stock", {
    p_product_id: productId,
    p_new_quantity: newQuantity,
    p_reason: reason.trim()
  });

  if (error) {
    showMessage("Stock adjustment failed: " + error.message, "error");
    return;
  }

  showMessage("Stock updated.", "success");
  await loadProducts(true);
}

async function deleteProduct(productId) {
  const product = allProducts.find((item) => item.id === productId);
  if (!product) return;

  const confirmed = confirm(
    `⚠️ Are you sure you want to DELETE "${product.name}"?\n\nThis will remove the product from your inventory.`
  );

  if (!confirmed) return;

  showMessage(`Deleting "${product.name}"...`);

  try {
    await client().from("product_batches").delete().eq("product_id", productId);
    await client().from("stock_movements").delete().eq("product_id", productId);

    const { data: deletedRows, error: delErr } = await client()
      .from("products")
      .delete()
      .eq("id", productId)
      .select("id");

    // If foreign-key constraints (stock_movements / sale_items / purchase_order_items) block hard delete,
    // archive the product so it is removed from active inventory without breaking sales reports.
    if (delErr || !deletedRows || deletedRows.length === 0) {
      const { data: archivedRows, error: archiveErr } = await client()
        .from("products")
        .update({
          archived_at: new Date().toISOString(),
          sku: null,
          barcode: null,
          updated_at: new Date().toISOString()
        })
        .eq("id", productId)
        .select("id");

      if (archiveErr) throw archiveErr;
      if (!archivedRows || archivedRows.length === 0) {
        throw new Error(delErr?.message || "Permission denied or product not found.");
      }
    }

    if (editingProductId === productId) {
      cancelEdit();
    }

    allProducts = allProducts.filter((item) => item.id !== productId);
    _stockMovementsCache = null;
    renderProducts();

    showMessage(`Product "${product.name}" deleted successfully.`, "success");
    await loadProducts(true);
  } catch (error) {
    showMessage("Could not delete product: " + error.message, "error");
  }
}

// ═══════════════════════════════════════════════════════════════
//  FEATURE 3 — 📋 Wholesale Supplier Reorder Sheet
//  Shows low/out-of-stock items with how much was originally
//  ordered (from stock_movements), how much remains, and the
//  suggested reorder quantity.
// ═══════════════════════════════════════════════════════════════

// In-memory cache for stock movement history (fetched once per session)
let _stockMovementsCache = null;

async function fetchStockMovements() {
  if (_stockMovementsCache !== null) return _stockMovementsCache;
  try {
    const { data } = await client()
      .from("stock_movements")
      .select("product_id, quantity_change, movement_type, created_at")
      .order("created_at", { ascending: true });
    _stockMovementsCache = data || [];
  } catch (e) {
    _stockMovementsCache = [];
  }
  return _stockMovementsCache;
}

async function openReorderSheet() {
  const modal = document.getElementById("reorderModal");
  if (!modal) return;
  modal.style.display = "flex";

  // Show loading state
  const tbody = document.getElementById("reorderTableBody");
  if (tbody) tbody.innerHTML = `<tr><td colspan="6" style="text-align:center;padding:20px;color:var(--muted);">Loading reorder data…</td></tr>`;

  const movements = await fetchStockMovements();

  // Build "originally ordered quantity" per product
  // We look at stock_movements of type 'initial_stock', 'purchase', 'adjustment' with positive change
  const originalQtyMap = {};
  const lastOrderDateMap = {};

  movements.forEach((m) => {
    const pid = m.product_id;
    const change = Number(m.quantity_change || 0);
    const type = m.movement_type || "";

    if (change > 0 && (type === "initial_stock" || type === "purchase" || type === "adjustment")) {
      originalQtyMap[pid] = (originalQtyMap[pid] || 0) + change;
      // Track the most recent purchase/stock-in date
      if (!lastOrderDateMap[pid] || new Date(m.created_at) > new Date(lastOrderDateMap[pid])) {
        lastOrderDateMap[pid] = m.created_at;
      }
    }
  });

  const lowStockItems = allProducts.filter((p) => {
    const q = Number(p.quantity);
    return q <= Number(p.low_stock_threshold);
  });

  const reorderCountEl = document.getElementById("reorderItemCount");
  if (reorderCountEl) reorderCountEl.textContent = String(lowStockItems.length);

  if (!lowStockItems.length) {
    if (tbody) tbody.innerHTML = `<tr><td colspan="6" style="text-align:center;padding:28px;color:#16a34a;font-weight:600;">✅ All products are well stocked! No reorder needed.</td></tr>`;
    const budgetEl = document.getElementById("reorderTotalBudget");
    if (budgetEl) budgetEl.textContent = "₹0.00";
    return;
  }

  let grandBudget = 0;
  const rows = lowStockItems.map((p) => {
    const currentQty = Math.round(Number(p.quantity || 0));
    const threshold = Math.round(Number(p.low_stock_threshold || 0));
    const originalOrdered = Math.round(originalQtyMap[p.id] || 0);
    const sold = Math.max(0, originalOrdered - currentQty);

    // Exact deficit to reach threshold, minimum 1 unit (never arbitrary 2x or 3x multipliers!)
    const suggestedOrder = Math.max(1, Math.ceil(threshold - currentQty));
    const costPerUnit = Number(p.purchase_price || 0);
    const estimatedCost = suggestedOrder * costPerUnit;
    grandBudget += estimatedCost;

    // Last order date
    const lastOrderDate = lastOrderDateMap[p.id]
      ? new Date(lastOrderDateMap[p.id]).toLocaleDateString("en-IN", { day: "numeric", month: "short", year: "numeric" })
      : "—";

    const isOut = currentQty <= 0;

    return {
      product: p,
      currentQty,
      originalOrdered,
      sold,
      suggestedOrder,
      costPerUnit,
      estimatedCost,
      lastOrderDate,
      isOut
    };
  });

  const budgetEl = document.getElementById("reorderTotalBudget");
  if (budgetEl) budgetEl.textContent = "₹" + grandBudget.toFixed(2);

  if (tbody) {
    tbody.innerHTML = rows.map((r) => `
      <tr class="${r.isOut ? "reorder-row-out" : ""}">
        <td>
          <strong>${escapeHtml(r.product.name)}</strong>
          ${r.product.brand ? `<br><small style="color:var(--muted);">${escapeHtml(r.product.brand)}</small>` : ""}
        </td>
        <td>${escapeHtml(r.product.category)}</td>
        <td>
          <strong class="${r.isOut ? "accent-danger" : ""}" style="${r.isOut ? "" : "color:#d97706;"}">${r.currentQty} ${escapeHtml(r.product.unit)}</strong>
          <br><small style="color:var(--muted);">Threshold: ${Math.round(Number(r.product.low_stock_threshold || 0))}</small>
        </td>
        <td>
          <div style="font-size:12px;color:var(--muted);">Originally stocked: <strong>${r.originalOrdered || "?"} ${escapeHtml(r.product.unit)}</strong></div>
          <div style="font-size:12px;color:var(--muted);">Sold so far: <strong>${r.sold}</strong></div>
          <div style="font-size:11px;color:var(--muted);">Last order: ${r.lastOrderDate}</div>
        </td>
        <td>
          <div style="display:flex; align-items:center; gap:4px;">
            <input type="number" min="0" step="1" class="reorder-qty-inp"
                   data-pid="${r.product.id}"
                   data-name="${escapeHtml(r.product.name)}"
                   data-category="${escapeHtml(r.product.category)}"
                   data-unit="${escapeHtml(r.product.unit)}"
                   data-stock="${r.currentQty}"
                   data-cost="${r.costPerUnit}"
                   value="${r.suggestedOrder}"
                   style="width:70px; padding:5px 6px; font-weight:700; text-align:center; border:1px solid var(--border); border-radius:6px; background:var(--panel); color:var(--text);">
            <small style="color:var(--muted); font-size:12px;">${escapeHtml(r.product.unit)}</small>
          </div>
        </td>
        <td>
          <div>₹${r.costPerUnit.toFixed(2)}/unit</div>
          <strong class="line-reorder-cost accent-green" id="reorderCost_${r.product.id}">₹${r.estimatedCost.toFixed(2)}</strong>
        </td>
      </tr>
    `).join("");
  }
}

function downloadReorderCsv() {
  const inputs = document.querySelectorAll("#reorderTableBody .reorder-qty-inp");
  if (!inputs.length) {
    alert("No items need reordering right now.");
    return;
  }

  const headers = ["Product", "Category", "Unit", "Current Stock", "Order Quantity", "Cost Per Unit (INR)", "Estimated Cost (INR)"];
  const rows = [];

  inputs.forEach((inp) => {
    const qty = Math.max(0, Math.round(Number(inp.value || 0)));
    if (qty > 0) {
      const name = inp.dataset.name;
      const category = inp.dataset.category;
      const unit = inp.dataset.unit;
      const stock = Math.round(Number(inp.dataset.stock || 0));
      const cost = Number(inp.dataset.cost || 0);
      const lineCost = (qty * cost).toFixed(2);
      rows.push([name, category, unit, stock, qty, cost.toFixed(2), lineCost]);
    }
  });

  if (!rows.length) {
    alert("All order quantities are set to 0. Please specify quantity for at least one item.");
    return;
  }

  const csvContent = [headers, ...rows].map((row) => row.map((v) => `"${String(v).replace(/"/g, '""')}"`).join(",")).join("\n");
  const blob = new Blob([csvContent], { type: "text/csv" });
  const url = URL.createObjectURL(blob);
  const a = document.createElement("a");
  a.href = url;
  a.download = `reorder_sheet_${new Date().toISOString().slice(0, 10)}.csv`;
  document.body.appendChild(a);
  a.click();
  document.body.removeChild(a);
  URL.revokeObjectURL(url);
}

// ═══════════════════════════════════════════════════════════════
//  FEATURE 4 — ⏰ Near-Expiry Clearance Discount
//  Tracks: when product was ordered (created_at / last stocked),
//  how much was originally ordered vs remaining, days to expiry.
//  Lets shopkeeper apply 15/25/35/50% markdown before expiry.
// ═══════════════════════════════════════════════════════════════

let _clearanceProductId = null; // Product being discounted
let _clearanceSelectedPct = 15; // Current selected %

async function openClearanceModal(productId) {
  const product = allProducts.find((p) => p.id === productId);
  if (!product) return;

  _clearanceProductId = productId;
  _clearanceSelectedPct = 15;

  const modal = document.getElementById("clearanceModal");
  if (!modal) return;

  // Load stock movements for this product
  const movements = await fetchStockMovements();
  const productMovements = movements.filter((m) => m.product_id === productId);

  // Calculate original quantity ordered (sum of all positive stock-ins)
  const originalOrdered = productMovements
    .filter((m) => Number(m.quantity_change) > 0 && (m.movement_type === "initial_stock" || m.movement_type === "purchase" || m.movement_type === "adjustment"))
    .reduce((sum, m) => sum + Number(m.quantity_change), 0);

  // When was it first stocked / last received?
  const purchaseMovements = productMovements.filter((m) =>
    Number(m.quantity_change) > 0 && (m.movement_type === "initial_stock" || m.movement_type === "purchase")
  );
  const orderedDates = purchaseMovements.map((m) => new Date(m.created_at));
  const firstOrderedDate = orderedDates.length > 0
    ? new Date(Math.min(...orderedDates.map((d) => d.getTime())))
    : (product.created_at ? new Date(product.created_at) : null);
  const lastOrderedDate = orderedDates.length > 0
    ? new Date(Math.max(...orderedDates.map((d) => d.getTime())))
    : (product.created_at ? new Date(product.created_at) : null);

  const currentStock = Math.round(Number(product.quantity || 0));
  const originalInt = Math.round(originalOrdered);
  const soldSoFar = Math.max(0, originalInt - currentStock);
  const percentSold = originalInt > 0 ? Math.round((soldSoFar / originalInt) * 100) : 0;

  // Expiry info
  const expiryAlert = getExpiryAlert(product);
  const daysLeft = expiryAlert.daysLeft;

  const originalPrice = Number(product.selling_price);
  const purchasePrice = Number(product.purchase_price);

  // Render product details section
  const detailsEl = document.getElementById("clearanceProductDetails");
  if (detailsEl) {
    detailsEl.innerHTML = `
      <div style="display:grid;grid-template-columns:1fr 1fr;gap:10px;margin-bottom:10px;">
        <div class="subpanel-card" style="padding:10px;">
          <div style="font-size:11px;color:var(--muted);font-weight:600;margin-bottom:4px;">PRODUCT</div>
          <strong style="font-size:14px;">${escapeHtml(product.name)}</strong>
          ${product.brand ? `<div style="font-size:12px;color:var(--muted);">${escapeHtml(product.brand)}</div>` : ""}
          <div style="font-size:12px;color:var(--muted);">Category: ${escapeHtml(product.category)}</div>
        </div>
        <div class="khata-due-box" style="padding:10px;">
          <div class="accent-red" style="font-size:11px;font-weight:600;margin-bottom:4px;">EXPIRY STATUS</div>
          <span class="status ${expiryAlert.statusClass}" style="font-size:13px;">${escapeHtml(expiryAlert.label)}</span>
          ${daysLeft !== null ? `<div class="accent-red" style="font-size:12px;margin-top:4px;font-weight:700;">${daysLeft > 0 ? daysLeft + " days remaining" : "EXPIRED"}</div>` : ""}
        </div>
      </div>
      <div style="display:grid;grid-template-columns:repeat(3,1fr);gap:8px;font-size:12px;">
        <div class="dash-month-box" style="margin-top:0;padding:8px;text-align:center;">
          <div style="color:var(--muted);font-weight:600;margin-bottom:2px;">ORDERED</div>
          <strong style="font-size:16px;">${originalInt > 0 ? originalInt : "?"} ${escapeHtml(product.unit)}</strong>
          ${lastOrderedDate ? `<div style="color:var(--muted);font-size:11px;">on ${lastOrderedDate.toLocaleDateString("en-IN", {day:"numeric",month:"short",year:"numeric"})}</div>` : ""}
        </div>
        <div class="subpanel-card" style="padding:8px;text-align:center;">
          <div style="color:var(--muted);font-weight:600;margin-bottom:2px;">SOLD</div>
          <strong style="font-size:16px;">${soldSoFar} ${escapeHtml(product.unit)}</strong>
          <div style="color:var(--muted);font-size:11px;">(${percentSold}% of stock)</div>
        </div>
        <div class="khata-due-box" style="padding:8px;text-align:center;">
          <div class="accent-red" style="font-weight:600;margin-bottom:2px;">REMAINING</div>
          <strong class="accent-danger" style="font-size:16px;">${currentStock} ${escapeHtml(product.unit)}</strong>
          <div style="color:var(--muted);font-size:11px;">${originalInt > 0 ? (100 - percentSold) + "% unsold" : "in stock"}</div>
        </div>
      </div>
    `;
  }

  // Set price displays
  const origPriceEl = document.getElementById("clearanceOrigPrice");
  const newPriceEl = document.getElementById("clearanceNewPrice");
  const costPriceEl = document.getElementById("clearanceCostPrice");
  if (origPriceEl) origPriceEl.textContent = `₹${originalPrice.toFixed(2)}`;
  if (costPriceEl) costPriceEl.textContent = `₹${purchasePrice.toFixed(2)}`;

  // Set active button and price
  updateClearancePriceDisplay(originalPrice, _clearanceSelectedPct);

  // Highlight selected button
  document.querySelectorAll(".clearance-pct-btn").forEach((btn) => {
    btn.classList.toggle("active", Number(btn.dataset.pct) === _clearanceSelectedPct);
  });

  modal.style.display = "flex";
}

function updateClearancePriceDisplay(originalPrice, pct) {
  const discountedPrice = originalPrice * (1 - pct / 100);
  const newPriceEl = document.getElementById("clearanceNewPrice");
  if (newPriceEl) {
    newPriceEl.textContent = `₹${discountedPrice.toFixed(2)}`;
    newPriceEl.style.color = "#16a34a";
  }
}

async function applyClearanceDiscount() {
  if (!_clearanceProductId) return;
  const product = allProducts.find((p) => p.id === _clearanceProductId);
  if (!product) return;

  const originalPrice = Number(product.selling_price);
  const pct = _clearanceSelectedPct;
  const newPrice = parseFloat((originalPrice * (1 - pct / 100)).toFixed(2));
  const purchasePrice = Number(product.purchase_price);

  if (newPrice < purchasePrice * 0.5) {
    const proceed = confirm(
      `⚠️ Warning: The clearance price ₹${newPrice.toFixed(2)} is very close to or below cost price ₹${purchasePrice.toFixed(2)}.\n\nAre you sure you want to sell at a potential loss? Click OK to proceed.`
    );
    if (!proceed) return;
  }

  const btn = document.getElementById("applyClearanceConfirmBtn");
  if (btn) { btn.disabled = true; btn.textContent = "Applying…"; }

  try {
    const { error } = await client()
      .from("products")
      .update({
        selling_price: newPrice,
        updated_at: new Date().toISOString()
      })
      .eq("id", _clearanceProductId);

    if (error) throw error;

    // Log it as a stock movement note
    await client().from("stock_movements").insert({
      user_id: currentUser.id,
      product_id: _clearanceProductId,
      movement_type: "adjustment",
      quantity_change: 0,
      old_quantity: Number(product.quantity),
      new_quantity: Number(product.quantity),
      reason: `Clearance markdown: ${pct}% off (₹${originalPrice} → ₹${newPrice}). Expires: ${product.expiry_date || "N/A"}`
    }).catch(() => {}); // Non-blocking

    showMessage(`✅ Clearance price applied! "${product.name}" marked down ${pct}% → ₹${newPrice}`, "success");
    document.getElementById("clearanceModal").style.display = "none";
    _clearanceProductId = null;

    // Invalidate stock movements cache so next open gets fresh data
    _stockMovementsCache = null;

    await loadProducts(true);
  } catch (err) {
    showMessage("Could not apply clearance discount: " + err.message, "error");
  } finally {
    if (btn) { btn.disabled = false; btn.textContent = "Apply Clearance Price"; }
  }
}

async function resetToRegularPrice() {
  if (!_clearanceProductId) return;
  const product = allProducts.find((p) => p.id === _clearanceProductId);
  if (!product) return;

  // Find the original selling price from stock_movements notes if available
  // Otherwise just ask the user to enter it
  const entered = prompt(
    `Reset "${product.name}" to regular selling price:\n(Current clearance price: ₹${product.selling_price})`,
    product.selling_price
  );
  if (entered === null) return;
  const regularPrice = Number(entered);
  if (!Number.isFinite(regularPrice) || regularPrice <= 0) {
    alert("Please enter a valid price.");
    return;
  }

  const { error } = await client()
    .from("products")
    .update({ selling_price: regularPrice, updated_at: new Date().toISOString() })
    .eq("id", _clearanceProductId);

  if (error) {
    showMessage("Could not reset price: " + error.message, "error");
    return;
  }

  showMessage(`✅ "${product.name}" price reset to ₹${regularPrice}.`, "success");
  document.getElementById("clearanceModal").style.display = "none";
  _clearanceProductId = null;
  _stockMovementsCache = null;
  await loadProducts(true);
}

function setupClearanceModal() {
  // Percentage buttons
  document.querySelectorAll(".clearance-pct-btn").forEach((btn) => {
    btn.addEventListener("click", () => {
      _clearanceSelectedPct = Number(btn.dataset.pct);
      document.querySelectorAll(".clearance-pct-btn").forEach((b) => b.classList.remove("active"));
      btn.classList.add("active");

      const product = _clearanceProductId ? allProducts.find((p) => p.id === _clearanceProductId) : null;
      if (product) updateClearancePriceDisplay(Number(product.selling_price), _clearanceSelectedPct);
    });
  });

  document.getElementById("applyClearanceConfirmBtn")?.addEventListener("click", applyClearanceDiscount);
  document.getElementById("resetClearanceBtn")?.addEventListener("click", resetToRegularPrice);
  document.getElementById("dismissClearanceBtn")?.addEventListener("click", () => {
    document.getElementById("clearanceModal").style.display = "none";
    _clearanceProductId = null;
  });
  document.getElementById("closeClearanceModal")?.addEventListener("click", () => {
    document.getElementById("clearanceModal").style.display = "none";
    _clearanceProductId = null;
  });
}

function setupReorderModal() {
  document.getElementById("reorderSheetBtn")?.addEventListener("click", openReorderSheet);
  document.getElementById("closeReorderModal")?.addEventListener("click", () => {
    document.getElementById("reorderModal").style.display = "none";
  });
  document.getElementById("dismissReorderBtn")?.addEventListener("click", () => {
    document.getElementById("reorderModal").style.display = "none";
  });
  document.getElementById("downloadReorderCsvBtn")?.addEventListener("click", downloadReorderCsv);

  // Live recalculate line cost and total budget when user edits order quantity
  const tbody = document.getElementById("reorderTableBody");
  if (tbody) {
    tbody.addEventListener("input", (e) => {
      const inp = e.target.closest(".reorder-qty-inp");
      if (!inp) return;
      const pid = inp.dataset.pid;
      const cost = Number(inp.dataset.cost || 0);
      const val = Math.max(0, Number(inp.value || 0));
      const lineCostEl = document.getElementById(`reorderCost_${pid}`);
      if (lineCostEl) lineCostEl.textContent = "₹" + (val * cost).toFixed(2);

      let grandTotal = 0;
      tbody.querySelectorAll(".reorder-qty-inp").forEach((i) => {
        grandTotal += Math.max(0, Number(i.value || 0)) * Number(i.dataset.cost || 0);
      });
      const budgetEl = document.getElementById("reorderTotalBudget");
      if (budgetEl) budgetEl.textContent = "₹" + grandTotal.toFixed(2);
    });
  }
}

// High-Capacity Bulk Import CSV Handler (Handles 100+ items seamlessly)
async function handleCsvImport(event) {
  const file = event.target.files[0];
  if (!file) return;

  showMessage("Reading CSV file...");

  const reader = new FileReader();
  reader.onload = async (e) => {
    try {
      const text = e.target.result;
      const lines = text.split(/\r?\n/).map((l) => l.trim()).filter(Boolean);

      if (lines.length < 2) {
        throw new Error("CSV file is empty or missing data rows.");
      }

      const headers = lines[0].split(",").map((h) => h.trim().replace(/^"|"$/g, "").toLowerCase());

      // Flexible column keyword search
      const getColIdx = (...keywords) =>
        headers.findIndex((h) => keywords.some((kw) => h.includes(kw)));

      const nameIdx = getColIdx("name", "product", "item", "title", "description");
      const catIdx = getColIdx("category", "cat", "group");
      const unitIdx = getColIdx("unit", "uom");
      const qtyIdx = getColIdx("quantity", "qty", "stock");
      const threshIdx = getColIdx("threshold", "min");
      const buyIdx = getColIdx("purchase", "cost", "buy");
      const sellIdx = getColIdx("selling", "sell", "price", "mrp", "rate");
      const brandIdx = getColIdx("brand", "mfg", "make");
      const skuIdx = getColIdx("sku", "code", "item_code");
      const barcodeIdx = getColIdx("barcode", "upc", "ean");
      const expIdx = getColIdx("expir", "best_before");

      if (nameIdx === -1) {
        throw new Error("CSV must have a column for product Name/Item.");
      }

      const validCategories = ["Groceries", "Beverages", "Snacks", "Household items"];
      const newRows = [];

      for (let i = 1; i < lines.length; i++) {
        const cols = lines[i].split(/,(?=(?:(?:[^"]*"){2})*[^"]*$)/).map((v) => v.trim().replace(/^"|"$/g, ""));
        const name = cols[nameIdx];
        if (!name) continue;

        let category = catIdx !== -1 && cols[catIdx] ? cols[catIdx] : "Groceries";
        // Normalize category to schema constraint
        const matchedCat = validCategories.find((c) => c.toLowerCase() === category.toLowerCase());
        if (matchedCat) {
          category = matchedCat;
        } else {
          // Smart classification fallback
          const lowerName = name.toLowerCase();
          if (lowerName.includes("tea") || lowerName.includes("coffee") || lowerName.includes("milk") || lowerName.includes("juice") || lowerName.includes("drink")) {
            category = "Beverages";
          } else if (lowerName.includes("biscuit") || lowerName.includes("chips") || lowerName.includes("maggi") || lowerName.includes("snack") || lowerName.includes("namkeen")) {
            category = "Snacks";
          } else if (lowerName.includes("soap") || lowerName.includes("detergent") || lowerName.includes("cleaner") || lowerName.includes("paste") || lowerName.includes("shampoo")) {
            category = "Household items";
          } else {
            category = "Groceries";
          }
        }

        const qty = qtyIdx !== -1 && Number(cols[qtyIdx]) >= 0 ? Math.round(Number(cols[qtyIdx])) : 1;
        const buyPrice = buyIdx !== -1 && Number(cols[buyIdx]) >= 0 ? Number(cols[buyIdx]) : 0;
        let sellPrice = sellIdx !== -1 && Number(cols[sellIdx]) >= 0 ? Number(cols[sellIdx]) : 0;
        if (sellPrice === 0 && buyPrice > 0) sellPrice = parseFloat((buyPrice * 1.2).toFixed(2));

        const stdUnit = typeof window.getStandardUnit === "function" ? window.getStandardUnit(name) : null;
        newRows.push({
          user_id: currentUser.id,
          name: name,
          category: category,
          unit: stdUnit || (unitIdx !== -1 && cols[unitIdx] ? cols[unitIdx] : "piece"),
          quantity: qty,
          low_stock_threshold: threshIdx !== -1 && cols[threshIdx] ? Math.round(Number(cols[threshIdx])) : Math.max(5, Math.ceil(qty * 0.2)),
          purchase_price: buyPrice,
          selling_price: sellPrice,
          brand: brandIdx !== -1 && cols[brandIdx] ? cols[brandIdx] : null,
          sku: skuIdx !== -1 && cols[skuIdx] ? cols[skuIdx] : null,
          barcode: barcodeIdx !== -1 && cols[barcodeIdx] ? cols[barcodeIdx] : null,
          expiry_date: expIdx !== -1 && cols[expIdx] ? cols[expIdx] : null
        });
      }

      if (!newRows.length) {
        throw new Error("No valid product rows found in CSV.");
      }

      showMessage(`Importing ${newRows.length} products to database in batches...`);

      // Batch insert in chunks of 50 for smooth handling of 100+ items
      const chunkSize = 50;
      let insertedCount = 0;

      for (let i = 0; i < newRows.length; i += chunkSize) {
        const chunk = newRows.slice(i, i + chunkSize);
        const { error } = await client().from("products").insert(chunk);
        if (error) throw error;
        insertedCount += chunk.length;
        showMessage(`Imported ${insertedCount} of ${newRows.length} items…`);
      }

      showMessage(`🎉 Successfully imported all ${newRows.length} products to database!`, "success");
      await loadProducts(true);
    } catch (err) {
      showMessage("CSV Import Failed: " + err.message, "error");
    } finally {
      event.target.value = "";
    }
  };

  reader.readAsText(file);
}

function exportCsv() {
  const columns = [
    ["Product", "name"],
    ["Category", "category"],
    ["Brand", "brand"],
    ["Quantity", "quantity"],
    ["Unit", "unit"],
    ["Low stock threshold", "low_stock_threshold"],
    ["Purchase price", "purchase_price"],
    ["Selling price", "selling_price"],
    ["SKU", "sku"],
    ["Barcode", "barcode"],
    ["Expiry date", "expiry_date"]
  ];
  const quote = (value) => '"' + String(value ?? "").replace(/"/g, '""') + '"';
  const rows = [
    columns.map(([heading]) => quote(heading)).join(","),
    ...allProducts.map((product) =>
      columns.map(([, key]) => {
        if (key === "quantity" || key === "low_stock_threshold") {
          return quote(Math.round(Number(product[key] || 0)));
        }
        return quote(product[key]);
      }).join(",")
    )
  ];
  const blob = new Blob(["\uFEFF" + rows.join("\r\n")], { type: "text/csv;charset=utf-8;" });
  const url = URL.createObjectURL(blob);
  const link = document.createElement("a");
  link.href = url;
  link.download = `storewise-inventory-${new Date().toISOString().slice(0, 10)}.csv`;
  link.click();
  URL.revokeObjectURL(url);
}

// ── Voice Search (Improved Accuracy & Live Feedback) ──────────────
function cleanInvVoiceTranscript(raw) {
  return String(raw || "")
    .replace(/[.,\/#!$%\^&\*;:{}=\-_`~()?]/g, " ")
    .replace(/\s+/g, " ")
    .trim()
    .replace(/^(add|search|find|show|give me|please|get)\s+/i, "")
    .trim();
}

function pickBestInvTranscript(alternatives, products) {
  const cleaned = alternatives.map(cleanInvVoiceTranscript).filter(Boolean);
  if (!cleaned.length) return "";
  if (!Array.isArray(products) || !products.length) return cleaned[0];

  for (const candidate of cleaned) {
    const lower = candidate.toLowerCase();
    const match = products.find((p) => {
      const hay = [p.name, p.brand, p.sku, p.category].filter(Boolean).join(" ").toLowerCase();
      return hay.includes(lower);
    });
    if (match) return candidate;
  }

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

function setupVoiceSearch() {
  const voiceBtn = document.getElementById("voiceSearchBtn");
  const searchInput = document.getElementById("searchInput");
  if (!voiceBtn || !searchInput) return;

  const SpeechRecognition = window.SpeechRecognition || window.webkitSpeechRecognition;
  if (!SpeechRecognition) {
    voiceBtn.title = "Voice recognition not supported in this browser";
    voiceBtn.style.opacity = "0.5";
    voiceBtn.addEventListener("click", () => alert("Voice recognition is not supported in this browser. Please use Chrome or Edge."));
    return;
  }

  const recognition = new SpeechRecognition();
  let isListening = false;
  const defaultPlaceholder = searchInput.placeholder;

  recognition.continuous = false;
  recognition.interimResults = true;
  recognition.maxAlternatives = 5;

  const resetUi = () => {
    isListening = false;
    voiceBtn.classList.remove("mic-active");
    voiceBtn.title = "Voice search";
    searchInput.placeholder = defaultPlaceholder;
  };

  recognition.onstart = () => {
    isListening = true;
    voiceBtn.classList.add("mic-active");
    voiceBtn.title = "Listening… Click to stop";
    searchInput.placeholder = "🎤 Listening… Speak product name";
    showMessage("🎤 Listening… Speak clearly near the mic.");
  };

  recognition.onresult = (event) => {
    const result = event.results[event.results.length - 1];
    if (!result) return;

    if (!result.isFinal) {
      const liveText = cleanInvVoiceTranscript(result[0]?.transcript || "");
      if (liveText) {
        searchInput.value = liveText;
        currentPage = 1;
        renderProducts();
      }
      return;
    }

    const alternatives = [];
    for (let i = 0; i < result.length; i++) {
      if (result[i]?.transcript) alternatives.push(result[i].transcript);
    }

    const best = pickBestInvTranscript(alternatives, allProducts);
    if (best) {
      searchInput.value = best;
      currentPage = 1;
      renderProducts();
      showMessage(`🎤 Voice search: "${best}"`, "success");
    }
  };

  recognition.onerror = (event) => {
    const msgs = {
      "not-allowed": "Microphone permission blocked. Allow mic access in your browser bar.",
      "no-speech": "No speech heard. Please try again and speak closer to the mic.",
      "audio-capture": "No microphone found on this device.",
      "network": "Voice search needs an internet connection."
    };
    if (event.error !== "aborted") {
      showMessage(msgs[event.error] || `Voice search error: ${event.error}`, "error");
    }
    resetUi();
  };

  recognition.onend = resetUi;

  voiceBtn.addEventListener("click", () => {
    if (isListening) {
      try { recognition.stop(); } catch {}
      return;
    }
    recognition.lang = currentLanguage === "kn" ? "kn-IN" : "en-IN";
    try {
      recognition.start();
    } catch {
      resetUi();
    }
  });
}

// ── Realtime Synchronization ──────────────────────────────────────
function setupRealtimeSync() {
  try {
    realtimeSubscription = client()
      .channel("inventory-products-changes")
      .on(
        "postgres_changes",
        {
          event: "*",
          schema: "public",
          table: "products"
        },
        () => {
          loadProducts(true);
        }
      )
      .subscribe();
  } catch (e) {
    console.warn("Realtime subscription error:", e);
  }
}

// ── DOM Initialization ────────────────────────────────────────────
document.addEventListener("DOMContentLoaded", async () => {
  if (!client()) {
    showMessage(
      window.storeWiseSupabaseError || "Configure Supabase before using StoreWise.",
      "error"
    );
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
  const profileName = currentUser.user_metadata?.shop_name ||
    currentUser.user_metadata?.full_name ||
    currentUser.email;

  const welcomeEl = document.getElementById("welcomeText");
  if (welcomeEl) {
    welcomeEl.removeAttribute("data-i18n");
    welcomeEl.textContent = profileName;
  }

  // Form listeners
  const productForm = document.getElementById("productForm");
  productForm?.addEventListener("submit", handleProductFormSubmit);
  productForm?.elements["name"]?.addEventListener("input", () => syncUnitLockForProductName());
  productForm?.elements["name"]?.addEventListener("blur", () => syncUnitLockForProductName());
  productForm?.elements["unit"]?.addEventListener("change", () => {
    const pName = productForm.elements["name"]?.value || "";
    if (typeof window.validateProductUnit === "function") {
      const check = window.validateProductUnit(pName, productForm.elements["unit"].value);
      if (!check.valid) {
        syncUnitLockForProductName(pName);
        showMessage(check.message, "error", { inline: true, toast: true });
      }
    }
  });
  document.getElementById("cancelEditButton")?.addEventListener("click", cancelEdit);
  document.getElementById("toggleFormBtn")?.addEventListener("click", toggleAddProductForm);

  // Search input
  document.getElementById("searchInput")?.addEventListener("input", () => {
    currentPage = 1;
    renderProducts();
  });

  // Buttons
  document.getElementById("refreshButton")?.addEventListener("click", () => loadProducts(false));
  document.getElementById("exportButton")?.addEventListener("click", exportCsv);

  // CSV Import (Bulk modal in bulk-import.js handles #importCsvButton click cleanly)
  const csvInput = document.getElementById("csvFileInput");
  csvInput?.addEventListener("change", handleCsvImport);

  // Download 100-item template
  document.getElementById("downloadCsvTemplateBtn")?.addEventListener("click", () => {
    if (typeof window.download100ItemCsvTemplate === "function") {
      window.download100ItemCsvTemplate();
    }
  });

  // Language Toggle (legacy button + shared i18n dropdown)
  document.getElementById("langButton")?.addEventListener("click", () => {
    currentLanguage = currentLanguage === "en" ? "kn" : "en";
    localStorage.setItem("storewise_language", currentLanguage);
    applyTranslations();
    renderProducts();
  });

  window.addEventListener("storewise:languagechange", (e) => {
    currentLanguage = e.detail?.lang || localStorage.getItem("storewise_language") || "en";
    applyTranslations();
    renderProducts();
  });

  // Expiry alert banner action
  document.getElementById("viewExpiringButton")?.addEventListener("click", () => {
    setFilter("expiring_soon", true);
  });
  document.getElementById("clearFilterButton")?.addEventListener("click", () => {
    currentCategory = "all";
    const catSel = document.getElementById("categoryFilterSelect");
    if (catSel) catSel.value = "all";
    setFilter("all", true);
  });

  // Category dropdown filter
  document.getElementById("categoryFilterSelect")?.addEventListener("change", (e) => {
    setCategoryFilter(e.target.value, false);
  });

  // Filter Stat Cards
  document.querySelectorAll(".stat-card.clickable").forEach((card) => {
    card.addEventListener("click", () => {
      setFilter(card.dataset.filter, true);
    });
  });

  // Filter Tabs
  document.querySelectorAll(".filter-tab").forEach((tab) => {
    tab.addEventListener("click", () => {
      setFilter(tab.dataset.filter, false);
    });
  });

  // Items per page
  document.getElementById("itemsPerPageSelect")?.addEventListener("change", (e) => {
    itemsPerPage = Number(e.target.value) || 50;
    currentPage = 1;
    renderProducts();
  });

  // Pagination navigation
  const handlePrev = () => {
    if (currentPage > 1) {
      currentPage--;
      renderProducts();
      document.getElementById("productsSection")?.scrollIntoView({ behavior: "smooth", block: "start" });
    }
  };
  const handleNext = () => {
    const totalPages = Math.ceil(getFilteredProducts().length / itemsPerPage);
    if (currentPage < totalPages) {
      currentPage++;
      renderProducts();
      document.getElementById("productsSection")?.scrollIntoView({ behavior: "smooth", block: "start" });
    }
  };

  document.getElementById("prevPageBtn")?.addEventListener("click", handlePrev);
  document.getElementById("nextPageBtn")?.addEventListener("click", handleNext);
  document.getElementById("prevPageBtnBottom")?.addEventListener("click", handlePrev);
  document.getElementById("nextPageBtnBottom")?.addEventListener("click", handleNext);

  // Table action delegation (edit / adjust / delete / clearance)
  document.getElementById("productsTable")?.addEventListener("click", async (event) => {
    // Check for clearance action on expiry badge span click
    const badgeSpan = event.target.closest("span[data-action='clearance']");
    if (badgeSpan) {
      await openClearanceModal(badgeSpan.dataset.id);
      return;
    }

    const button = event.target.closest("button[data-action]");
    if (!button) return;

    const action = button.dataset.action;
    const id = button.dataset.id;

    if (action === "edit") {
      startEditProduct(id);
    } else if (action === "adjust") {
      await adjustStock(id);
    } else if (action === "delete") {
      await deleteProduct(id);
    } else if (action === "clearance") {
      await openClearanceModal(id);
    }
  });

  // Logout
  document.getElementById("logoutButton")?.addEventListener("click", async () => {
    if (realtimeSubscription) {
      client().removeChannel(realtimeSubscription);
    }
    const { error: signOutError } = await client().auth.signOut();
    if (signOutError) {
      showMessage("Could not sign out: " + signOutError.message, "error");
      return;
    }
    window.location.replace("login.html");
  });

  // Theme
  if (localStorage.getItem("storewise_theme") === "dark") {
    document.body.classList.add("dark");
  }
  document.getElementById("themeButton")?.addEventListener("click", () => {
    document.body.classList.toggle("dark");
    const isDark = document.body.classList.contains("dark");
    localStorage.setItem("storewise_theme", isDark ? "dark" : "light");
    const dict = TRANSLATIONS[currentLanguage] || TRANSLATIONS.en;
    document.getElementById("themeButton").textContent = isDark ? dict.light_mode : dict.dark_mode;
  });

  // Check URL query parameters (e.g. ?filter=low_stock or ?category=Groceries from Dashboard)
  const urlParams = new URLSearchParams(window.location.search);
  const filterParam = urlParams.get("filter");
  if (filterParam && FILTER_TITLES[filterParam]) {
    currentFilter = filterParam;
  }
  const catParam = urlParams.get("category");
  if (catParam) {
    currentCategory = catParam;
    const catSel = document.getElementById("categoryFilterSelect");
    if (catSel) catSel.value = currentCategory;
  }

  // Set up Voice search
  setupVoiceSearch();

  // Set up Feature 3: Reorder Sheet modal
  setupReorderModal();

  // Set up Feature 4: Clearance Discount modal
  setupClearanceModal();

  applyTranslations();
  await loadProducts();
  if (currentFilter !== "all" || currentCategory !== "all") {
    setFilter(currentFilter, currentCategory !== "all");
  }
  setupRealtimeSync();
});

