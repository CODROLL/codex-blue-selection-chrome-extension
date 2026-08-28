(function initCodexBlueContent() {
  "use strict";

  const Settings = globalThis.CodexBlueSettings;
  const STYLE_ID = "codex-blue-injected-style";
  const ROOT_ATTRIBUTES = {
    enabled: "data-codex-blue-enabled",
    theme: "data-codex-blue-theme",
    selection: "data-codex-blue-selection"
  };

  let config = Settings.normalizeConfig();
  let topContext = fallbackTopContext();
  let currentTheme = prefersDarkTheme() ? "dark" : "light";
  let themeTimer = null;
  let bodyObserver = null;

  function fallbackTopContext() {
    if (window.top === window) {
      return Settings.contextFromUrl(location.href);
    }
    return Settings.contextFromUrl(document.referrer || location.href);
  }

  function prefersDarkTheme() {
    return window.matchMedia?.("(prefers-color-scheme: dark)").matches === true;
  }

  function requestTopContext() {
    return new Promise((resolve) => {
      chrome.runtime.sendMessage(
        { type: "codex-blue:get-top-context" },
        (response) => {
          if (chrome.runtime.lastError || !response) {
            resolve(fallbackTopContext());
            return;
          }
          resolve(response);
        }
      );
    });
  }

  function parseCssColor(value) {
    if (typeof value !== "string") {
      return null;
    }

    const match = value.match(
      /^rgba?\(\s*([\d.]+)[,\s]+([\d.]+)[,\s]+([\d.]+)(?:\s*[,/]\s*([\d.]+))?\s*\)$/i
    );
    if (!match) {
      return null;
    }

    return {
      r: Math.min(255, Number(match[1])),
      g: Math.min(255, Number(match[2])),
      b: Math.min(255, Number(match[3])),
      a: match[4] === undefined ? 1 : Math.max(0, Math.min(1, Number(match[4])))
    };
  }

  function compositeOnFallback(color, fallbackValue) {
    if (color.a >= 0.99) {
      return color;
    }
    const base = fallbackValue === "dark" ? 18 : 255;
    return {
      r: color.r * color.a + base * (1 - color.a),
      g: color.g * color.a + base * (1 - color.a),
      b: color.b * color.a + base * (1 - color.a)
    };
  }

  function detectTheme() {
    const fallback = prefersDarkTheme() ? "dark" : "light";
    const candidates = [document.body, document.documentElement].filter(Boolean);

    for (const element of candidates) {
      const color = parseCssColor(getComputedStyle(element).backgroundColor);
      if (!color || color.a <= 0.04) {
        continue;
      }
      const composited = compositeOnFallback(color, fallback);
      return Settings.relativeLuminance(composited) < 0.42 ? "dark" : "light";
    }

    return fallback;
  }

  function strongRootSelector(featureAttribute) {
    return `html:not(#codex-blue-never):not(#codex-blue-never-either)` +
      `[${ROOT_ATTRIBUTES.enabled}="true"][${featureAttribute}="true"]`;
  }

  function buildStyles(theme) {
    const selectionBackground = theme === "dark"
      ? config.palette.selectionDark
      : config.palette.selectionLight;
    const selectionForeground = Settings.chooseTextColor(selectionBackground);
    const selectionRoot = strongRootSelector(ROOT_ATTRIBUTES.selection);

    return `
${selectionRoot}::selection,
${selectionRoot} *::selection {
  background-color: ${selectionBackground} !important;
  color: ${selectionForeground} !important;
  text-shadow: none !important;
}
`;
  }

  function ensureStyleElement() {
    let style = document.getElementById(STYLE_ID);
    if (!style) {
      style = document.createElement("style");
      style.id = STYLE_ID;
      style.dataset.extension = "codex-blue";
      (document.head || document.documentElement).appendChild(style);
    }
    return style;
  }

  function applyState({ redetectTheme = false } = {}) {
    const root = document.documentElement;
    if (!root) {
      return;
    }

    if (redetectTheme) {
      currentTheme = detectTheme();
    }

    const enabled = topContext.supported && Settings.isHostEnabled(config, topContext.host);
    root.setAttribute(ROOT_ATTRIBUTES.enabled, String(enabled));
    root.setAttribute(ROOT_ATTRIBUTES.theme, currentTheme);
    root.setAttribute(ROOT_ATTRIBUTES.selection, String(config.features.selection));
    ensureStyleElement().textContent = buildStyles(currentTheme);
  }

  function scheduleThemeDetection() {
    clearTimeout(themeTimer);
    themeTimer = setTimeout(() => applyState({ redetectTheme: true }), 120);
  }

  function observeThemeSignals() {
    const root = document.documentElement;
    if (!root) {
      return;
    }

    const observerOptions = {
      attributes: true,
      attributeFilter: ["class", "style", "data-theme", "data-color-mode"]
    };
    const rootObserver = new MutationObserver(scheduleThemeDetection);
    rootObserver.observe(root, observerOptions);

    function observeBody() {
      if (!document.body || bodyObserver) {
        return;
      }
      bodyObserver = new MutationObserver(scheduleThemeDetection);
      bodyObserver.observe(document.body, observerOptions);
      scheduleThemeDetection();
    }

    if (document.body) {
      observeBody();
    } else {
      document.addEventListener("DOMContentLoaded", observeBody, { once: true });
    }

    const media = window.matchMedia?.("(prefers-color-scheme: dark)");
    media?.addEventListener?.("change", scheduleThemeDetection);
  }

  chrome.storage.onChanged.addListener((changes, areaName) => {
    if (areaName !== "local" || !changes[Settings.CONFIG_KEY]) {
      return;
    }
    config = Settings.normalizeConfig(changes[Settings.CONFIG_KEY].newValue);
    applyState({ redetectTheme: true });
  });

  chrome.runtime.onMessage.addListener((message, _sender, sendResponse) => {
    if (message?.type === "codex-blue:ping") {
      sendResponse({ ok: true, host: topContext.host });
    }
    return false;
  });

  async function start() {
    if (!document.documentElement) {
      await new Promise((resolve) => {
        const observer = new MutationObserver(() => {
          if (document.documentElement) {
            observer.disconnect();
            resolve();
          }
        });
        observer.observe(document, { childList: true });
      });
    }

    applyState();
    observeThemeSignals();

    const [loadedConfig, loadedContext] = await Promise.all([
      Settings.loadConfig().catch(() => Settings.normalizeConfig()),
      requestTopContext()
    ]);
    config = loadedConfig;
    topContext = loadedContext;
    applyState({ redetectTheme: true });
  }

  start();
})();
