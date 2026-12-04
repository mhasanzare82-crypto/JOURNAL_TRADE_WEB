const FONT_FIELDS = [
  ["persianText", "فونت نوشته‌های فارسی", "fontFilePersianText", "fontStatusPersianText"],
  ["englishText", "فونت نوشته‌های انگلیسی", "fontFileEnglishText", "fontStatusEnglishText"],
  ["persianNumbers", "فونت اعداد فارسی", "fontFilePersianNumbers", "fontStatusPersianNumbers"],
  ["englishNumbers", "فونت اعداد انگلیسی", "fontFileEnglishNumbers", "fontStatusEnglishNumbers"]
];

const DEFAULTS = {
  persianText: null,
  englishText: null,
  persianNumbers: null,
  englishNumbers: null
};

const DB_NAME = "journal-trade-custom-fonts";
const STORE_NAME = "fonts";
const MAX_FONT_BYTES = 15 * 1024 * 1024;
const FONT_TYPES = new Set([".ttf", ".otf", ".woff", ".woff2"]);

export function createTypography({ $, S, persist }) {
  let observer = null;
  let databasePromise = null;
  const loadedFaces = new Map();

  function settings() {
    const current = S.settings.typography && typeof S.settings.typography === "object"
      ? S.settings.typography
      : {};
    S.settings.typography = { ...DEFAULTS, ...current };
    FONT_FIELDS.forEach(([key]) => {
      S.settings.typography[key] = current[key] === true;
    });
    return S.settings.typography;
  }

  function openDatabase() {
    if (databasePromise) return databasePromise;
    databasePromise = new Promise((resolve, reject) => {
      if (!("indexedDB" in window)) {
        reject(new Error("مرورگر از ذخیره‌سازی محلی فونت پشتیبانی نمی‌کند."));
        return;
      }
      const request = indexedDB.open(DB_NAME, 1);
      request.onupgradeneeded = () => {
        const db = request.result;
        if (!db.objectStoreNames.contains(STORE_NAME)) {
          db.createObjectStore(STORE_NAME, { keyPath: "key" });
        }
      };
      request.onsuccess = () => resolve(request.result);
      request.onerror = () => reject(request.error || new Error("باز کردن حافظه فونت‌ها ناموفق بود."));
    });
    return databasePromise;
  }

  async function saveFont(key, file) {
    const db = await openDatabase();
    return new Promise((resolve, reject) => {
      const transaction = db.transaction(STORE_NAME, "readwrite");
      transaction.objectStore(STORE_NAME).put({
        key,
        name: file.name,
        type: file.type || "",
        blob: file,
        savedAt: Date.now()
      });
      transaction.oncomplete = resolve;
      transaction.onerror = () => reject(transaction.error || new Error("ذخیره فونت انجام نشد."));
      transaction.onabort = () => reject(transaction.error || new Error("ذخیره فونت لغو شد."));
    });
  }

  async function readFont(key) {
    const db = await openDatabase();
    return new Promise((resolve, reject) => {
      const request = db.transaction(STORE_NAME, "readonly").objectStore(STORE_NAME).get(key);
      request.onsuccess = () => resolve(request.result || null);
      request.onerror = () => reject(request.error || new Error("خواندن فونت ذخیره‌شده ناموفق بود."));
    });
  }

  async function removeFont(key) {
    const db = await openDatabase();
    return new Promise((resolve, reject) => {
      const transaction = db.transaction(STORE_NAME, "readwrite");
      transaction.objectStore(STORE_NAME).delete(key);
      transaction.oncomplete = resolve;
      transaction.onerror = () => reject(transaction.error || new Error("حذف فونت انجام نشد."));
    });
  }

  function familyFor(key) {
    return "JournalCustom_" + key;
  }

  function apply() {
    const value = settings();
    const root = document.documentElement;
    FONT_FIELDS.forEach(([key]) => {
      const family = value[key] ? familyFor(key) : "";
      const fallback = key === "persianText" || key === "persianNumbers" ? "Tahoma" : "Arial";
      root.style.setProperty("--font-" + key.replace(/[A-Z]/g, m => "-" + m.toLowerCase()),
        family ? '"' + family + '",' + fallback + ",sans-serif" : fallback + ",sans-serif");
    });
  }

  async function installFont(key, blob) {
    if (typeof FontFace === "undefined" || !document.fonts) {
      throw new Error("مرورگر این دستگاه امکان بارگذاری فونت سفارشی را ندارد.");
    }
    const family = familyFor(key);
    const previous = loadedFaces.get(key);
    if (previous) document.fonts.delete(previous);
    const face = new FontFace(family, await blob.arrayBuffer());
    await face.load();
    document.fonts.add(face);
    loadedFaces.set(key, face);
    settings()[key] = true;
    apply();
  }

  function setStatus(id, message, isError = false) {
    const node = $(id);
    if (!node) return;
    node.textContent = message;
    node.classList.toggle("error-text", isError);
  }

  async function handleUpload(key, inputId, statusId) {
    const input = $(inputId);
    const file = input && input.files && input.files[0];
    if (!file) return;
    const extension = file.name.slice(file.name.lastIndexOf(".")).toLowerCase();
    if (!FONT_TYPES.has(extension)) {
      setStatus(statusId, "فرمت پشتیبانی نمی‌شود؛ فایل TTF، OTF، WOFF یا WOFF2 انتخاب کن.", true);
      input.value = "";
      return;
    }
    if (!file.size || file.size > MAX_FONT_BYTES) {
      setStatus(statusId, "حجم فونت باید کمتر از ۱۵ مگابایت باشد.", true);
      input.value = "";
      return;
    }
    setStatus(statusId, "در حال بررسی و ذخیره فونت…");
    try {
      const family = familyFor(key);
      const testFace = new FontFace(family, await file.arrayBuffer());
      await testFace.load();
      document.fonts.add(testFace);
      await saveFont(key, file);
      const previous = loadedFaces.get(key);
      if (previous) document.fonts.delete(previous);
      loadedFaces.set(key, testFace);
      settings()[key] = true;
      persist();
      apply();
      setStatus(statusId, "فونت فعال است: " + file.name);
    } catch (error) {
      setStatus(statusId, error && error.message ? error.message : "بارگذاری فونت ناموفق بود.", true);
    } finally {
      input.value = "";
    }
  }

  async function clearFont(key, statusId) {
    try {
      await removeFont(key);
      const face = loadedFaces.get(key);
      if (face) document.fonts.delete(face);
      loadedFaces.delete(key);
      settings()[key] = false;
      persist();
      apply();
      setStatus(statusId, "فونت سفارشی حذف شد؛ فونت پیش‌فرض فعال است.");
    } catch (error) {
      setStatus(statusId, error && error.message ? error.message : "حذف فونت ناموفق بود.", true);
    }
  }

  function bind() {
    FONT_FIELDS.forEach(([key, , inputId, statusId]) => {
      const input = $(inputId);
      const clear = $("clear" + inputId.slice(8));
      if (input) input.onchange = () => handleUpload(key, inputId, statusId);
      if (clear) clear.onclick = () => clearFont(key, statusId);
    });
  }

  async function restoreFonts() {
    for (const [key, , , statusId] of FONT_FIELDS) {
      if (!settings()[key]) continue;
      try {
        const saved = await readFont(key);
        if (!saved || !saved.blob) {
          settings()[key] = false;
          continue;
        }
        await installFont(key, saved.blob);
        setStatus(statusId, "فونت فعال است: " + saved.name);
      } catch (error) {
        setStatus(statusId, "بازیابی فونت ناموفق بود؛ دوباره فایل را انتخاب کن.", true);
      }
    }
    persist();
    apply();
  }

  function formatNumericInput(input) {
    if (!input || !input.classList.contains("grouped-number-input")) return;
    const raw = String(input.value || "").trim().replace(/,/g, "");
    if (!raw) return;
    const match = raw.match(/^([+-]?)(\d*)(?:\.(\d*))?$/);
    if (!match || (!match[2] && match[3] === undefined)) return;
    const integer = (match[2] || "0").replace(/\B(?=(\d{3})+(?!\d))/g, ",");
    input.value = match[1] + integer + (match[3] === undefined ? "" : "." + match[3]);
  }

  function enhanceNumericInput(input) {
    if (!input || input.dataset.globalNumberGrouping === "true") return;
    input.dataset.globalNumberGrouping = "true";
    input.type = "text";
    input.inputMode = input.inputMode || "decimal";
    input.classList.add("grouped-number-input");
    input.addEventListener("focus", () => { input.value = String(input.value || "").replace(/,/g, ""); });
    input.addEventListener("blur", () => formatNumericInput(input));
    formatNumericInput(input);
  }

  function appendTextRun(fragment, text) {
    if (!text) return;
    let run = "";
    let kind = "";
    const flush = () => {
      if (!run) return;
      if (kind === "fa" || kind === "en") {
        const span = document.createElement("span");
        span.className = kind === "fa" ? "typography-persian-text" : "typography-english-text";
        span.textContent = run;
        fragment.appendChild(span);
      } else fragment.appendChild(document.createTextNode(run));
      run = "";
    };
    for (const character of Array.from(text)) {
      const code = character.codePointAt(0);
      const nextKind = (code >= 0x0600 && code <= 0x08FF) ? "fa" : (/[A-Za-z]/.test(character) ? "en" : "neutral");
      if (run && nextKind !== kind) flush();
      kind = nextKind;
      run += character;
    }
    flush();
  }

  function formatTextNode(node) {
    if (!node || node.nodeType !== Node.TEXT_NODE || !node.nodeValue || !/[0-9۰-۹٠-٩A-Za-z\u0600-\u06FF]/.test(node.nodeValue)) return;
    const parent = node.parentElement;
    if (!parent || parent.closest(".typography-persian-text,.typography-english-text,.typography-number-run") ||
        /^(SCRIPT|STYLE|TEXTAREA|INPUT|SELECT|OPTION|CODE|PRE)$/i.test(parent.tagName)) return;
    const value = node.nodeValue;
    const fragment = document.createDocumentFragment();
    let cursor = 0;
    for (const match of value.matchAll(/[0-9۰-۹٠-٩][0-9۰-۹٠-٩,٬٫.:%٪$]*/g)) {
      appendTextRun(fragment, value.slice(cursor, match.index));
      const span = document.createElement("span");
      span.className = /[۰-۹٠-٩]/.test(match[0])
        ? "typography-number-run typography-persian-numbers"
        : "typography-number-run typography-english-numbers";
      span.textContent = match[0];
      fragment.appendChild(span);
      cursor = match.index + match[0].length;
    }
    appendTextRun(fragment, value.slice(cursor));
    if (fragment.childNodes.length) node.parentNode.replaceChild(fragment, node);
  }

  function refreshTextNode(node) {
    const parent = node && node.parentElement;
    if (parent && parent.childNodes.length === 1 &&
        parent.matches(".typography-persian-text,.typography-english-text,.typography-number-run")) {
      const replacement = document.createTextNode(node.nodeValue || "");
      parent.replaceWith(replacement);
      formatTextNode(replacement);
    } else formatTextNode(node);
  }

  function scan(root) {
    if (!root) return;
    if (root.nodeType === Node.TEXT_NODE) { refreshTextNode(root); return; }
    if (root.nodeType !== Node.ELEMENT_NODE && root.nodeType !== Node.DOCUMENT_FRAGMENT_NODE) return;
    if (root.nodeType === Node.ELEMENT_NODE) {
      if (root.matches("input[type='number']")) enhanceNumericInput(root);
      if (root.querySelectorAll) root.querySelectorAll("input[type='number']").forEach(enhanceNumericInput);
    }
    if (root.nodeType === Node.ELEMENT_NODE && root.closest &&
        root.closest(".typography-persian-text,.typography-english-text,.typography-number-run")) return;
    const walker = document.createTreeWalker(root, NodeFilter.SHOW_TEXT);
    const nodes = [];
    while (walker.nextNode()) nodes.push(walker.currentNode);
    nodes.forEach(formatTextNode);
  }

  function init() {
    apply();
    restoreFonts();
    scan(document.body);
    if (typeof MutationObserver !== "undefined") {
      observer = new MutationObserver(records => records.forEach(record => {
        if (record.type === "characterData") refreshTextNode(record.target);
        if (record.addedNodes) record.addedNodes.forEach(scan);
      }));
      observer.observe(document.body, { childList: true, subtree: true, characterData: true });
    }
  }

  return { bind, init, apply, formatNumericInput };
}
