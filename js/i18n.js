// js/i18n.js — StoreWise Multilanguage Engine (English, Kannada, Hindi)
// Translates navigation, page headings, labels, table headers, buttons,
// categories, units, and common product names across ALL pages.
(function (global) {
  "use strict";

  const LANG_KEY = "storewise_language";

  const SUPPORTED = [
    { code: "en", label: "English", short: "EN" },
    { code: "kn", label: "ಕನ್ನಡ", short: "KN" },
    { code: "hi", label: "हिन्दी", short: "HI" }
  ];

  const NAV_DICT = {
    en: {
      nav_dashboard: "🏠 Dashboard",
      nav_inventory: "📦 Inventory",
      nav_reorder: "📋 Reorder Sheet",
      nav_sales: "📊 Sales",
      nav_khata: "📒 Khata",
      btn_new_sale: "🛒 New Sale",
      btn_backup: "💾 Backup",
      btn_refresh: "↻ Refresh",
      btn_signout: "Sign out",
      logo_text: "Smart Inventory Management System",
      dashboard_title: "📦 Inventory",
      sales_title: "📊 Sales Report",
      reorder_title: "📋 Wholesale Supplier Reorder Sheet",
      low_selling_heading: "📉 Low Selling Items & Loss Analysis",
      top_selling_heading: "🏆 Top Selling Products"
    },
    kn: {
      nav_dashboard: "🏠 ಡ್ಯಾಶ್‌ಬೋರ್ಡ್",
      nav_inventory: "📦 ದಾಸ್ತಾನು",
      nav_reorder: "📋 ಮರು-ಆರ್ಡರ್ ಪಟ್ಟಿ",
      nav_sales: "📊 ಮಾರಾಟ",
      nav_khata: "📒 ಖಾತಾ",
      btn_new_sale: "🛒 ಹೊಸ ಮಾರಾಟ",
      btn_backup: "💾 ಬ್ಯಾಕಪ್",
      btn_refresh: "↻ ರೀಫ್ರೆಶ್",
      btn_signout: "ಲಾಗ್ ಔಟ್",
      logo_text: "ಸ್ಮಾರ್ಟ್ ಇನ್ವೆಂಟರಿ ಮ್ಯಾನೇಜ್‌ಮೆಂಟ್",
      dashboard_title: "📦 ದಾಸ್ತಾನು (Inventory)",
      sales_title: "📊 ಮಾರಾಟ ವರದಿ",
      reorder_title: "📋 ಸಗಟು ಪೂರೈಕೆದಾರರ ಮರು-ಆರ್ಡರ್ ಪಟ್ಟಿ",
      low_selling_heading: "📉 ಕಡಿಮೆ ಮಾರಾಟವಾಗುವ ವಸ್ತುಗಳು ಮತ್ತು ನಷ್ಟ",
      top_selling_heading: "🏆 ಹೆಚ್ಚು ಮಾರಾಟವಾಗುವ ವಸ್ತುಗಳು"
    },
    hi: {
      nav_dashboard: "🏠 डैशबोर्ड",
      nav_inventory: "📦 इन्वेंटरी",
      nav_reorder: "📋 रीऑर्डर शीट",
      nav_sales: "📊 बिक्री",
      nav_khata: "📒 खाता",
      btn_new_sale: "🛒 नई बिक्री",
      btn_backup: "💾 बैकअप",
      btn_refresh: "↻ रीफ्रेश",
      btn_signout: "लॉग आउट",
      logo_text: "स्मार्ट इन्वेंटरी मैनेजमेंट सिस्टम",
      dashboard_title: "📦 इन्वेंटरी",
      sales_title: "📊 बिक्री रिपोर्ट",
      reorder_title: "📋 थोक आपूर्तिकर्ता रीऑर्डर शीट",
      low_selling_heading: "📉 कम बिकने वाले उत्पाद और नुकसान",
      top_selling_heading: "🏆 सबसे अधिक बिकने वाले उत्पाद"
    }
  };

  // Exact-phrase translations for common UI labels across Dashboard, Sales, Reorder & Inventory
  const PHRASE_DICT = {
    kn: {
      "Inventory Overview": "ದಾಸ್ತಾನು ಅವಲೋಕನ",
      "Today’s Sales": "ಇಂದಿನ ಮಾರಾಟ",
      "Today's Sales": "ಇಂದಿನ ಮಾರಾಟ",
      "Needs Attention": "ಗಮನ ಅಗತ್ಯ",
      "Stock by Category": "ವರ್ಗದ ಪ್ರಕಾರ ದಾಸ್ತಾನು",
      "Recent Bills": "ಇತ್ತೀಚಿನ ಬಿಲ್‌ಗಳು",
      "New Sale": "ಹೊಸ ಮಾರಾಟ",
      "Sell to customer": "ಗ್ರಾಹಕರಿಗೆ ಮಾರಾಟ ಮಾಡಿ",
      "Add Product": "ಉತ್ಪನ್ನ ಸೇರಿಸಿ",
      "Add new inventory item": "ಹೊಸ ವಸ್ತು ಸೇರಿಸಿ",
      "Sales Report": "ಮಾರಾಟ ವರದಿ",
      "View today's sales": "ಇಂದಿನ ಮಾರಾಟ ನೋಡಿ",
      "Low Stock": "ಕಡಿಮೆ ದಾಸ್ತಾನು",
      "Out of Stock": "ಖಾಲಿಯಾಗಿದೆ",
      "Expiring Soon": "ಬೇಗ ಅವಧಿ ಮುಗಿಯುವವು",
      "Expired": "ಅವಧಿ ಮುಗಿದಿದೆ",
      "Product Types": "ಉತ್ಪನ್ನಗಳ ವಿಧಗಳು",
      "Total Stock Units": "ಒಟ್ಟು ದಾಸ್ತಾನು",
      "View all": "ಎಲ್ಲವನ್ನೂ ನೋಡಿ",
      "View in stock": "ದಾಸ್ತಾನಿನಲ್ಲಿ ನೋಡಿ",
      "Need reorder": "ಮರು-ಆರ್ಡರ್ ಅಗತ್ಯ",
      "Action needed": "ಕ್ರಮ ಅಗತ್ಯ",
      "Within 30 days": "30 ದಿನಗಳಲ್ಲಿ",
      "Remove immediately": "ತಕ್ಷಣ ತೆಗೆದುಹಾಕಿ",
      "Bills": "ಬಿಲ್‌ಗಳು",
      "Revenue": "ಆದಾಯ",
      "Profit": "ಲಾಭ",
      "Full report →": "ಪೂರ್ಣ ವರದಿ →",
      "View all →": "ಎಲ್ಲವನ್ನೂ ನೋಡಿ →",
      "All": "ಎಲ್ಲಾ",
      "All Products": "ಎಲ್ಲಾ ಉತ್ಪನ್ನಗಳು",
      "All Categories": "ಎಲ್ಲಾ ವರ್ಗಗಳು",
      "Brand": "ಬ್ರ್ಯಾಂಡ್",
      "Product": "ಉತ್ಪನ್ನ",
      "Category": "ವರ್ಗ",
      "Stock Left": "ಉಳಿದ ದಾಸ್ತಾನು",
      "Qty Sold": "ಮಾರಾಟವಾದ ಪ್ರಮಾಣ",
      "Profit / Loss": "ಲಾಭ / ನಷ್ಟ",
      "Tied-up / Expired Loss": "ಸಿಲುಕಿದ / ಅವಧಿ ಮುಗಿದ ನಷ್ಟ",
      "Low/Unsold Items": "ಕಡಿಮೆ/ಮಾರಾಟವಾಗದ ವಸ್ತುಗಳು",
      "Realized Loss": "ನೈಜ ನಷ್ಟ",
      "Expired Loss": "ಅವಧಿ ಮುಗಿದ ನಷ್ಟ",
      "Tied-up Stock Value": "ದಾಸ್ತಾನು ಮೌಲ್ಯ",
      "Wholesale Order Items": "ಸಗಟು ಆರ್ಡರ್ ವಸ್ತುಗಳು",
      "Placed Supplier Orders": "ಪೂರೈಕೆದಾರರಿಗೆ ನೀಡಿದ ಆರ್ಡರ್‌ಗಳು",
      "Items to Reorder": "ಮರು-ಆರ್ಡರ್ ವಸ್ತುಗಳು",
      "Est. Purchase Budget": "ಅಂದಾಜು ಖರೀದಿ ಬಜೆಟ್",
      "Total Units to Order": "ಒಟ್ಟು ಆರ್ಡರ್ ಪ್ರಮಾಣ",
      "Product Details": "ಉತ್ಪನ್ನದ ವಿವರಗಳು",
      "Current Stock": "ಪ್ರಸ್ತುತ ದಾಸ್ತಾನು",
      "Threshold": "ಎಚ್ಚರಿಕೆ ಮಿತಿ",
      "Order History": "ಆರ್ಡರ್ ಇತಿಹಾಸ",
      "Order Qty": "ಆರ್ಡರ್ ಪ್ರಮಾಣ",
      "Cost/Unit": "ಬೆಲೆ/ಘಟಕ",
      "Est. Line Cost": "ಅಂದಾಜು ಒಟ್ಟು ವೆಚ್ಚ",
      "Payment Breakdown": "ಪಾವತಿ ವಿವರಗಳು",
      "Cash": "ನಗದು",
      "UPI": "ಯುಪಿಐ",
      "Card": "ಕಾರ್ಡ್",
      "Today": "ಇಂದು",
      "Refresh": "ರೀಫ್ರೆಶ್",
      "Export CSV": "CSV ರಫ್ತು",
      "Download CSV": "CSV ಡೌನ್‌ಲೋಡ್",
      "Save product": "ಉತ್ಪನ್ನ ಉಳಿಸಿ",
      "Add New Product": "ಹೊಸ ಉತ್ಪನ್ನ ಸೇರಿಸಿ",
      "Low & Out of Stock": "ಕಡಿಮೆ & ಖಾಲಿ ದಾಸ್ತಾನು",
      "Out of Stock Only": "ಖಾಲಿ ದಾಸ್ತಾನು ಮಾತ್ರ",
      "Show all": "ಎಲ್ಲವನ್ನೂ ತೋರಿಸಿ",
      "All-time Revenue": "ಒಟ್ಟು ಆದಾಯ",
      "All-time Profit": "ಒಟ್ಟು ಲಾಭ",
      "Bills (selected day)": "ಬಿಲ್‌ಗಳು (ಆಯ್ದ ದಿನ)",
      "Items Sold (selected day)": "ಮಾರಾಟವಾದ ವಸ್ತುಗಳು",
      "Revenue (selected day)": "ಆದಾಯ (ಆಯ್ದ ದಿನ)",
      "Profit (selected day)": "ಲಾಭ (ಆಯ್ದ ದಿನ)"
    },
    hi: {
      "Inventory Overview": "इन्वेंटरी अवलोकन",
      "Today’s Sales": "आज की बिक्री",
      "Today's Sales": "आज की बिक्री",
      "Needs Attention": "ध्यान आवश्यक",
      "Stock by Category": "श्रेणी के अनुसार स्टॉक",
      "Recent Bills": "हाल के बिल",
      "Low Stock": "कम स्टॉक",
      "Out of Stock": "स्टॉक खत्म",
      "Expiring Soon": "जल्द समाप्त",
      "Expired": "एक्सपायर्ड",
      "Product Types": "उत्पाद प्रकार",
      "Total Stock Units": "कुल स्टॉक यूनिट",
      "Brand": "ब्रांड",
      "Product": "उत्पाद",
      "Category": "श्रेणी",
      "Stock Left": "बचा स्टॉक",
      "Qty Sold": "बिक्री मात्रा",
      "Profit / Loss": "लाभ / हानि",
      "Cash": "नकद",
      "Refresh": "रीफ्रेश",
      "All Products": "सभी उत्पाद",
      "All Categories": "सभी श्रेणियां"
    }
  };

  const CATEGORY_DICT = {
    kn: {
      "Groceries": "ದಿನಸಿ",
      "Beverages": "ಪಾನೀಯಗಳು",
      "Snacks": "ತಿಂಡಿಗಳು",
      "Household items": "ಗೃಹೋಪಯೋಗಿ ವಸ್ತುಗಳು"
    },
    hi: {
      "Groceries": "किराना",
      "Beverages": "पेय पदार्थ",
      "Snacks": "नाश्ता",
      "Household items": "घरेलू सामान"
    }
  };

  const UNIT_DICT = {
    kn: {
      "kg": "ಕೆ.ಜಿ",
      "g": "ಗ್ರಾಂ",
      "litre": "ಲೀಟರ್",
      "ml": "ಮಿ.ಲೀ",
      "packet": "ಪ್ಯಾಕೆಟ್",
      "piece": "ತುಂಡು",
      "box": "ಬಾಕ್ಸ್",
      "bottle": "ಬಾಟಲಿ"
    },
    hi: {
      "kg": "कि.ग्रा",
      "g": "ग्राम",
      "litre": "लीटर",
      "ml": "मि.ली",
      "packet": "पैकेट",
      "piece": "पीस",
      "box": "बॉक्स",
      "bottle": "बोतल"
    }
  };

  // Ordered specific → general word replacements for product names
  const PRODUCT_TERMS_KN = [
    ["basmati rice", "ಬಾಸ್ಮತಿ ಅಕ್ಕಿ"],
    ["sona masoori rice", "ಸೋನಾ ಮಸೂರಿ ಅಕ್ಕಿ"],
    ["sona masoori", "ಸೋನಾ ಮಸೂರಿ"],
    ["brown rice", "ಕಂದು ಅಕ್ಕಿ"],
    ["boiled rice", "ಕುಚ್ಚಲಕ್ಕಿ"],
    ["idli rice", "ಇಡ್ಲಿ ಅಕ್ಕಿ"],
    ["raw rice", "ಹಸಿ ಅಕ್ಕಿ"],
    ["rice bran oil", "ಅಕ್ಕಿ ಹೊಟ್ಟು ಎಣ್ಣೆ"],
    ["rice flour", "ಅಕ್ಕಿ ಹಿಟ್ಟು"],
    ["rice", "ಅಕ್ಕಿ"],
    ["sunflower oil", "ಸೂರ್ಯಕಾಂತಿ ಎಣ್ಣೆ"],
    ["groundnut oil", "ಕಡಲೆಕಾಯಿ ಎಣ್ಣೆ"],
    ["coconut oil", "ತೆಂಗಿನ ಎಣ್ಣೆ"],
    ["mustard oil", "ಸಾಸಿವೆ ಎಣ್ಣೆ"],
    ["olive oil", "ಆಲಿವ್ ಎಣ್ಣೆ"],
    ["cooking oil", "ಅಡುಗೆ ಎಣ್ಣೆ"],
    ["refined oil", "ರಿಫೈನ್ಡ್ ಎಣ್ಣೆ"],
    ["hair oil", "ಕೂದಲಿನ ಎಣ್ಣೆ"],
    ["oil", "ಎಣ್ಣೆ"],
    ["wheat flour", "ಗೋಧಿ ಹಿಟ್ಟು"],
    ["atta", "ಗೋಧಿ ಹಿಟ್ಟು"],
    ["wheat", "ಗೋಧಿ"],
    ["toor dal", "ತೊಗರಿ ಬೇಳೆ"],
    ["moong dal", "ಹೆಸರು ಬೇಳೆ"],
    ["urad dal", "ಉದ್ದಿನ ಬೇಳೆ"],
    ["chana dal", "ಕಡಲೆ ಬೇಳೆ"],
    ["masoor dal", "ಮಸೂರ್ ಬೇಳೆ"],
    ["dal", "ಬೇಳೆ"],
    ["sugar", "ಸಕ್ಕರೆ"],
    ["jaggery", "ಬೆಲ್ಲ"],
    ["salt", "ಉಪ್ಪು"],
    ["milk powder", "ಹಾಲಿನ ಪುಡಿ"],
    ["milk", "ಹಾಲು"],
    ["curd", "ಮೊಸರು"],
    ["butter", "ಬೆಣ್ಣೆ"],
    ["ghee", "ತುಪ್ಪ"],
    ["cheese", "ಚೀಸ್"],
    ["tea powder", "ಚಹಾ ಪುಡಿ"],
    ["tea", "ಚಹಾ"],
    ["coffee powder", "ಕಾಫಿ ಪುಡಿ"],
    ["coffee", "ಕಾಫಿ"],
    ["ragi", "ರಾಗಿ"],
    ["poha", "ಅವಲಕ್ಕಿ"],
    ["rava", "ರವೆ"],
    ["sooji", "ರವೆ"],
    ["suji", "ರವೆ"],
    ["maida", "ಮೈದಾ"],
    ["besan", "ಕಡಲೆ ಹಿಟ್ಟು"],
    ["turmeric", "ಅರಿಶಿನ"],
    ["chilli powder", "ಖಾರದ ಪುಡಿ"],
    ["coriander", "ಕೊತ್ತಂಬರಿ"],
    ["cumin", "ಜೀರಿಗೆ"],
    ["jeera", "ಜೀರಿಗೆ"],
    ["pepper", "ಮೆಣಸು"],
    ["garlic", "ಬೆಳ್ಳುಳ್ಳಿ"],
    ["ginger", "ಶುಂಠಿ"],
    ["onion", "ಈರುಳ್ಳಿ"],
    ["potato", "ಆಲೂಗಡ್ಡೆ"],
    ["tomato", "ಟೊಮೇಟೊ"],
    ["coconut", "ತೆಂಗಿನಕಾಯಿ"],
    ["groundnut", "ಕಡಲೆಕಾಯಿ"],
    ["peanut", "ಶೇಂಗಾ"],
    ["biscuits", "ಬಿಸ್ಕತ್ತು"],
    ["biscuit", "ಬಿಸ್ಕತ್ತು"],
    ["chips", "ಚಿಪ್ಸ್"],
    ["noodles", "ನೂಡಲ್ಸ್"],
    ["bread", "ಬ್ರೆಡ್"],
    ["eggs", "ಮೊಟ್ಟೆ"],
    ["egg", "ಮೊಟ್ಟೆ"],
    ["water bottle", "ನೀರಿನ ಬಾಟಲಿ"],
    ["water", "ನೀರು"],
    ["juice", "ಜ್ಯೂಸ್"],
    ["honey", "ಜೇನುತುಪ್ಪ"],
    ["soap", "ಸಾಬೂನು"],
    ["detergent", "ಡಿಟರ್ಜೆಂಟ್"],
    ["washing powder", "ಬಟ್ಟೆ ಒಗೆಯುವ ಪುಡಿ"],
    ["toothpaste", "ಟೂತ್‌ಪೇಸ್ಟ್"],
    ["toothbrush", "ಟೂತ್‌ಬ್ರಶ್"],
    ["shampoo", "ಶ್ಯಾಂಪೂ"],
    ["cleaner", "ಕ್ಲೀನರ್"],
    ["matchbox", "ಬೆಂಕಿಪೊಟ್ಟಣ"],
    ["candle", "ಮೇಣದಬತ್ತಿ"],
    ["brand", "ಬ್ರ್ಯಾಂಡ್"]
  ];

  const PRODUCT_TERMS_HI = [
    ["basmati rice", "बासमती चावल"],
    ["rice", "चावल"],
    ["sunflower oil", "सूरजमुखी तेल"],
    ["coconut oil", "नारियल तेल"],
    ["cooking oil", "खाना पकाने का तेल"],
    ["hair oil", "हेयर ऑयल"],
    ["oil", "तेल"],
    ["wheat flour", "गेहूं का आटा"],
    ["atta", "आटा"],
    ["wheat", "गेहूं"],
    ["toor dal", "अरहर दाल"],
    ["moong dal", "मूंग दाल"],
    ["urad dal", "उड़द दाल"],
    ["chana dal", "चना दाल"],
    ["dal", "दाल"],
    ["sugar", "चीनी"],
    ["jaggery", "गुड़"],
    ["salt", "नमक"],
    ["milk", "दूध"],
    ["tea", "चाय"],
    ["coffee", "कॉफी"],
    ["soap", "साबुन"],
    ["biscuit", "बिस्कुट"],
    ["bread", "ब्रेड"],
    ["egg", "अंडा"],
    ["onion", "प्याज"],
    ["potato", "आलू"],
    ["tomato", "टमाटर"]
  ];

  function getLang() {
    const saved = localStorage.getItem(LANG_KEY) || "en";
    return SUPPORTED.some((s) => s.code === saved) ? saved : "en";
  }

  function setLang(code) {
    const next = SUPPORTED.some((s) => s.code === code) ? code : "en";
    localStorage.setItem(LANG_KEY, next);
    document.documentElement.lang = next;
    applyGlobalTranslations(next);
    window.dispatchEvent(new CustomEvent("storewise:languagechange", { detail: { lang: next } }));
    return next;
  }

  function t(key, fallback = "") {
    const lang = getLang();
    return (NAV_DICT[lang] && NAV_DICT[lang][key]) || NAV_DICT.en[key] || fallback || key;
  }

  function localizeCategory(cat) {
    const lang = getLang();
    const raw = String(cat || "");
    if (lang === "en") return raw;
    return (CATEGORY_DICT[lang] && CATEGORY_DICT[lang][raw]) || raw;
  }

  function localizeUnit(unit) {
    const lang = getLang();
    const raw = String(unit || "");
    if (lang === "en") return raw;
    return (UNIT_DICT[lang] && UNIT_DICT[lang][raw.toLowerCase()]) || raw;
  }

  function localizeProductName(name) {
    const lang = getLang();
    const raw = String(name || "");
    if (!raw || lang === "en") return raw;

    const terms = lang === "kn" ? PRODUCT_TERMS_KN : lang === "hi" ? PRODUCT_TERMS_HI : [];
    let out = raw;
    for (const [eng, loc] of terms) {
      const rx = new RegExp(`\\b${eng.replace(/\s+/g, "\\s+")}\\b`, "gi");
      out = out.replace(rx, loc);
    }
    return out;
  }

  // Translates static text nodes matching known English phrases across every page
  function translatePagePhrases(lang) {
    const dict = PHRASE_DICT[lang] || {};
    const selectors = "h1, h2, h3, th, button, label > span, .stat-card > span, .card-hint, .today-stat > span, .action-label, .action-card small, .filter-tab, .pay-pill > span, .link-btn, .section-title";

    document.querySelectorAll(selectors).forEach((el) => {
      if (el.children.length > 0) return;
      if (el.hasAttribute("data-i18n") || el.hasAttribute("data-i18n-global")) return;

      if (!el.dataset.origEnText) {
        const initial = (el.textContent || "").trim();
        if (initial) el.dataset.origEnText = initial;
      }

      const orig = el.dataset.origEnText;
      if (!orig) return;

      if (lang === "en") {
        el.textContent = orig;
      } else if (dict[orig]) {
        el.textContent = dict[orig];
      }
    });

    // Also localize category filter options & search placeholders
    const searchMap = {
      en: "Search product name, category, brand or SKU…",
      kn: "ಉತ್ಪನ್ನದ ಹೆಸರು, ವರ್ಗ, ಬ್ರ್ಯಾಂಡ್ ಅಥವಾ SKU ಹುಡುಕಿ…",
      hi: "उत्पाद का नाम, श्रेणी, ब्रांड या SKU खोजें…"
    };
    const invSearch = document.getElementById("searchInput");
    if (invSearch) invSearch.placeholder = searchMap[lang] || searchMap.en;

    const reorderSearch = document.getElementById("reorderSearchInput");
    if (reorderSearch) reorderSearch.placeholder = searchMap[lang] || searchMap.en;
  }

  function applyGlobalTranslations(langOverride) {
    const lang = langOverride || getLang();
    const dict = NAV_DICT[lang] || NAV_DICT.en;

    const logo = document.querySelector(".topbar .logo");
    if (logo) logo.textContent = dict.logo_text;

    const navMap = [
      { sel: '.main-nav a[href="index.html"]', key: "nav_dashboard" },
      { sel: '.main-nav a[href="inventory.html"]', key: "nav_inventory" },
      { sel: '.main-nav a[href="reorder.html"]', key: "nav_reorder" },
      { sel: '.main-nav a[href="sales.html"]', key: "nav_sales" },
      { sel: '#navKhataBtn', key: "nav_khata" }
    ];
    navMap.forEach(({ sel, key }) => {
      const el = document.querySelector(sel);
      if (el) el.textContent = dict[key];
    });

    const saleBtn = document.getElementById("quickSaleButton");
    if (saleBtn) {
      saleBtn.innerHTML = `${dict.btn_new_sale} <span class="shortcut-badge">F2</span>`;
    }

    const backupBtn = document.getElementById("swBackupBtn");
    if (backupBtn) backupBtn.textContent = dict.btn_backup;

    document.querySelectorAll("[data-i18n-global]").forEach((el) => {
      const key = el.getAttribute("data-i18n-global");
      if (dict[key]) el.textContent = dict[key];
    });

    translatePagePhrases(lang);

    const select = document.getElementById("swLangSelect");
    if (select && select.value !== lang) select.value = lang;
  }

  function injectLanguageSelector() {
    const topActions = document.querySelector(".topbar .top-actions");
    if (!topActions) return;

    const oldBtn = document.getElementById("langButton");
    if (oldBtn) oldBtn.style.display = "none";

    if (!document.getElementById("swLangSelect")) {
      const sel = document.createElement("select");
      sel.id = "swLangSelect";
      sel.className = "lang-select";
      sel.title = "Select Language / ಭಾಷೆ / भाषा";
      sel.setAttribute("aria-label", "Select Language");
      sel.innerHTML = SUPPORTED.map(
        (l) => `<option value="${l.code}">${l.label}</option>`
      ).join("");
      sel.value = getLang();
      sel.addEventListener("change", () => setLang(sel.value));

      const themeBtn = document.getElementById("themeButton");
      if (themeBtn) {
        topActions.insertBefore(sel, themeBtn);
      } else {
        topActions.appendChild(sel);
      }
    }
  }

  document.addEventListener("DOMContentLoaded", () => {
    injectLanguageSelector();
    applyGlobalTranslations();
  });

  global.StoreWiseI18n = {
    getLang,
    setLang,
    t,
    localizeCategory,
    localizeUnit,
    localizeProductName,
    applyGlobalTranslations,
    SUPPORTED
  };
})(window);
