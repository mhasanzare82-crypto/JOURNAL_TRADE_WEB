const FONT_CHOICES = {
  persianText: [
    ["Tahoma", "Tahoma"],
    ["Segoe UI", "Segoe UI"],
    ["system-ui", "System UI"],
    ["serif", "Serif"],
    ["sans-serif", "Sans Serif"]
  ],
  englishText: [
    ["Arial", "Arial"],
    ["Verdana", "Verdana"],
    ["Georgia", "Georgia"],
    ["system-ui", "System UI"],
    ["monospace", "Monospace"]
  ],
  persianNumbers: [
    ["Tahoma", "Tahoma"],
    ["Segoe UI", "Segoe UI"],
    ["system-ui", "System UI"],
    ["serif", "Serif"],
    ["monospace", "Monospace"]
  ],
  englishNumbers: [
    ["Arial", "Arial"],
    ["Verdana", "Verdana"],
    ["Georgia", "Georgia"],
    ["system-ui", "System UI"],
    ["monospace", "Monospace"]
  ]
};

const DEFAULTS = {
  persianText: "Tahoma",
  englishText: "Arial",
  persianNumbers: "Tahoma",
  englishNumbers: "Arial"
};

const PERSIAN_RE = /[\u0600-\u06FF\u0750-\u077F\u08A0-\u08FF]/;
const LATIN_RE = /[A-Za-z]/;
const NUMBER_RE = /[0-9۰-۹٠-٩][0-9۰-۹٠-٩,٬٫.:%٪$]*/g;
const PERSIAN_DIGIT_RE = /[۰-۹٠-٩]/;

export function createTypography({ $, S, persist }) {
  let observer = null;

  function settings() {
    const current = S.settings.typography && typeof S.settings.typography === "object"
      ? S.settings.typography
      : {};
    S.settings.typography = { ...DEFAULTS, ...current };
    Object.keys(DEFAULTS).forEach(key => {
      if (!FONT_CHOICES[key].some(([value]) => value === S.settings.typography[key])) {
        S.settings.typography[key] = DEFAULTS[key];
      }
    });
    return S.settings.typography;
  }

  function cssFamily(value) {
    return ["system-ui", "serif", "sans-serif", "monospace"].includes(value)
      ? value
      : '"' + value + '"';
  }

  function apply() {
    const value = settings();
    const root = document.documentElement;
    root.style.setProperty("--font-persian-text", cssFamily(value.persianText));
    root.style.setProperty("--font-english-text", cssFamily(value.englishText));
    root.style.setProperty("--font-persian-numbers", cssFamily(value.persianNumbers));
    root.style.setProperty("--font-english-numbers", cssFamily(value.englishNumbers));
  }

  function formatNumericInput(input) {
    if (!input || !input.classList.contains("grouped-number-input")) return;
    const raw = String(input.value || "").trim().replace(/,/g, "");
    if (!raw) return;
    const match = raw.match(/^([+-]?)(\\d*)(?:\\.(\\d*))?$/);
    if (!match || (!match[2] && match[3] === undefined)) return;
    const integer = (match[2] || "0").replace(/\\B(?=(\\d{3})+(?!\\d))/g, ",");
    input.value = match[1] + integer + (match[3] === undefined ? "" : "." + match[3]);
  }

  function enhanceNumericInput(input) {
    if (!input || input.dataset.globalNumberGrouping === "true") return;
    input.dataset.globalNumberGrouping = "true";
    input.type = "text";
    input.inputMode = input.inputMode || "decimal";
    input.classList.add("grouped-number-input");
    input.addEventListener("focus", () => {
      input.value = String(input.value || "").replace(/,/g, "");
    });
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
      } else {
        fragment.appendChild(document.createTextNode(run));
      }
      run = "";
    };
    for (const character of Array.from(text)) {
      const code = character.codePointAt(0);
      const nextKind = (code >= 0x0600 && code <= 0x08FF) ? "fa"
        : (/[A-Za-z]/.test(character) ? "en" : "neutral");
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
    for (const match of value.matchAll(NUMBER_RE)) {
      const index = match.index;
      appendTextRun(fragment, value.slice(cursor, index));
      const span = document.createElement("span");
      span.className = PERSIAN_DIGIT_RE.test(match[0])
        ? "typography-number-run typography-persian-numbers"
        : "typography-number-run typography-english-numbers";
      span.textContent = match[0];
      fragment.appendChild(span);
      cursor = index + match[0].length;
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
      return;
    }
    formatTextNode(node);
  }

  function scan(root) {
    if (!root) return;
    if (root.nodeType === Node.TEXT_NODE) {
      refreshTextNode(root);
      return;
    }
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

  function bind() {
    Object.keys(DEFAULTS).forEach(key => {
      const id = "font" + key[0].toUpperCase() + key.slice(1);
      const control = $(id);
      if (!control) return;
      control.value = settings()[key];
      control.onchange = () => {
        const next = control.value;
        if (!FONT_CHOICES[key].some(([value]) => value === next)) {
          control.value = settings()[key];
          return;
        }
        settings()[key] = next;
        persist();
        apply();
      };
    });
  }

  function init() {
    apply();
    scan(document.body);
    if (typeof MutationObserver !== "undefined") {
      observer = new MutationObserver(records => {
        records.forEach(record => {
          if (record.type === "characterData") refreshTextNode(record.target);
          record.addedNodes && record.addedNodes.forEach(scan);
        });
      });
      observer.observe(document.body, { childList: true, subtree: true, characterData: true });
    }
  }

  return { bind, init, apply, formatNumericInput };
}
