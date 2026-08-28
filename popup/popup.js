(function initPopup() {
  "use strict";

  const Settings = globalThis.CodexBlueSettings;
  const elements = {
    status: document.getElementById("status-pill"),
    siteLabel: document.getElementById("site-label"),
    siteNote: document.getElementById("site-note"),
    siteEnabled: document.getElementById("site-enabled"),
    siteActionLabel: document.getElementById("site-action-label"),
    featureSummaryStatus: document.getElementById("feature-summary-status"),
    previewLight: document.getElementById("preview-light"),
    previewDark: document.getElementById("preview-dark"),
    resetStyle: document.getElementById("reset-style"),
    toast: document.getElementById("toast")
  };

  let config = Settings.normalizeConfig();
  let activeTab = null;
  let currentContext = Settings.contextFromUrl("");
  let pageReachable = false;
  let saveTimer = null;
  let toastTimer = null;

  function queryActiveTab() {
    return new Promise((resolve) => {
      chrome.tabs.query({ active: true, currentWindow: true }, (tabs) => {
        resolve(tabs[0] || null);
      });
    });
  }

  function pingTopFrame(tabId) {
    return new Promise((resolve) => {
      if (!Number.isInteger(tabId)) {
        resolve(false);
        return;
      }
      chrome.tabs.sendMessage(
        tabId,
        { type: "codex-blue:ping" },
        { frameId: 0 },
        (response) => {
          resolve(!chrome.runtime.lastError && response?.ok === true);
        }
      );
    });
  }

  function showToast(message) {
    clearTimeout(toastTimer);
    elements.toast.textContent = message;
    elements.toast.classList.add("is-visible");
    toastTimer = setTimeout(() => elements.toast.classList.remove("is-visible"), 1500);
  }

  function renderPreview() {
    const lightBackground = config.palette.selectionLight;
    const darkBackground = config.palette.selectionDark;
    document.documentElement.style.setProperty("--popup-selection-bg", lightBackground);
    document.documentElement.style.setProperty(
      "--popup-selection-text",
      Settings.chooseTextColor(lightBackground)
    );
    elements.previewLight.style.setProperty("--preview-selection", lightBackground);
    elements.previewLight.style.setProperty(
      "--preview-selection-text",
      Settings.chooseTextColor(lightBackground)
    );
    elements.previewDark.style.setProperty("--preview-selection", darkBackground);
    elements.previewDark.style.setProperty(
      "--preview-selection-text",
      Settings.chooseTextColor(darkBackground)
    );

    let previewStyle = document.getElementById("preview-selection-style");
    if (!previewStyle) {
      previewStyle = document.createElement("style");
      previewStyle.id = "preview-selection-style";
      document.head.appendChild(previewStyle);
    }
    previewStyle.textContent = `
      #preview-light::selection {
        background: ${lightBackground};
        color: ${Settings.chooseTextColor(lightBackground)};
      }
      #preview-dark::selection {
        background: ${darkBackground};
        color: ${Settings.chooseTextColor(darkBackground)};
      }
    `;
  }

  function renderConfigControls() {
    document.querySelectorAll("[data-feature]").forEach((input) => {
      input.checked = config.features[input.dataset.feature];
    });
    document.querySelectorAll("[data-color]").forEach((input) => {
      input.value = config.palette[input.dataset.color].toLowerCase();
    });
    document.querySelectorAll("[data-hex]").forEach((input) => {
      input.value = config.palette[input.dataset.hex];
      input.classList.remove("is-invalid");
    });
    elements.featureSummaryStatus.textContent = config.features.selection ? "已开启" : "已关闭";
    renderPreview();
  }

  function renderSiteState() {
    const supported = currentContext.supported && pageReachable;
    const enabled = supported && Settings.isHostEnabled(config, currentContext.host);

    elements.siteLabel.textContent = currentContext.label;
    elements.siteEnabled.disabled = !supported;
    elements.siteEnabled.setAttribute("aria-pressed", String(enabled));
    elements.siteEnabled.classList.toggle("is-active", enabled);
    elements.siteActionLabel.textContent = supported
      ? (enabled ? "当前网站已启用" : "为当前网站启用")
      : "此页面无法美化";
    elements.status.textContent = supported ? (enabled ? "已启用" : "已关闭") : "不支持";
    elements.status.classList.toggle("is-off", !enabled);
    elements.siteNote.textContent = supported
      ? "样式设置在所有启用的网站间共用。"
      : "浏览器内部页、扩展商店或未授权的本地文件无法注入样式。";
  }

  function render() {
    renderConfigControls();
    renderSiteState();
  }

  async function persist({ announce = false } = {}) {
    config = await Settings.saveConfig(config);
    render();
    if (announce) {
      showToast("设置已更新");
    }
  }

  function schedulePersist() {
    clearTimeout(saveTimer);
    saveTimer = setTimeout(() => persist(), 100);
  }

  elements.siteEnabled.addEventListener("click", async () => {
    if (!currentContext.supported || !pageReachable) {
      renderSiteState();
      return;
    }

    const disabled = new Set(config.disabledHosts);
    if (Settings.isHostEnabled(config, currentContext.host)) {
      disabled.add(currentContext.host);
    } else {
      disabled.delete(currentContext.host);
    }
    config.disabledHosts = [...disabled];
    await persist({ announce: true });
  });

  document.querySelectorAll("[data-feature]").forEach((input) => {
    input.addEventListener("change", () => {
      config.features[input.dataset.feature] = input.checked;
      elements.featureSummaryStatus.textContent = config.features.selection ? "已开启" : "已关闭";
      schedulePersist();
    });
  });

  document.querySelectorAll("[data-color]").forEach((input) => {
    input.addEventListener("input", () => {
      const key = input.dataset.color;
      config.palette[key] = input.value.toUpperCase();
      const hexInput = document.querySelector(`[data-hex="${key}"]`);
      hexInput.value = config.palette[key];
      hexInput.classList.remove("is-invalid");
      renderPreview();
      schedulePersist();
    });
  });

  document.querySelectorAll("[data-hex]").forEach((input) => {
    function commitHex() {
      const value = input.value.trim().toUpperCase();
      if (!Settings.isHexColor(value)) {
        input.classList.add("is-invalid");
        input.value = config.palette[input.dataset.hex];
        showToast("请输入 #RRGGBB 格式的颜色");
        return;
      }

      const key = input.dataset.hex;
      input.classList.remove("is-invalid");
      config.palette[key] = value;
      document.querySelector(`[data-color="${key}"]`).value = value.toLowerCase();
      renderPreview();
      schedulePersist();
    }

    input.addEventListener("change", commitHex);
    input.addEventListener("keydown", (event) => {
      if (event.key === "Enter") {
        input.blur();
      }
    });
  });

  elements.resetStyle.addEventListener("click", async () => {
    const disabledHosts = [...config.disabledHosts];
    config = Settings.normalizeConfig({ disabledHosts });
    await persist();
    showToast("已恢复默认样式");
  });

  async function start() {
    [config, activeTab] = await Promise.all([
      Settings.loadConfig().catch(() => Settings.normalizeConfig()),
      queryActiveTab()
    ]);
    currentContext = Settings.contextFromUrl(activeTab?.url);
    pageReachable = currentContext.supported && await pingTopFrame(activeTab?.id);
    render();
  }

  start();
})();
