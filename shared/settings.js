(function initCodexBlueSettings(globalScope) {
  "use strict";

  const CONFIG_KEY = "codexBlueConfig";
  const SCHEMA_VERSION = 3;
  const HEX_COLOR = /^#[0-9a-fA-F]{6}$/;

  const DEFAULT_CONFIG = Object.freeze({
    schemaVersion: SCHEMA_VERSION,
    disabledHosts: Object.freeze([]),
    features: Object.freeze({
      selection: true
    }),
    palette: Object.freeze({
      selectionLight: "#D8E9FF",
      selectionDark: "#5684AE"
    })
  });

  function isHexColor(value) {
    return typeof value === "string" && HEX_COLOR.test(value);
  }

  function normalizeHex(value, fallback) {
    return isHexColor(value) ? value.toUpperCase() : fallback;
  }

  function normalizeHosts(value) {
    if (!Array.isArray(value)) {
      return [];
    }

    return [...new Set(value
      .filter((host) => typeof host === "string")
      .map((host) => host.trim().toLowerCase())
      .filter(Boolean))]
      .sort();
  }

  function normalizeConfig(candidate) {
    const source = candidate && typeof candidate === "object" ? candidate : {};
    const featureSource = source.features && typeof source.features === "object"
      ? source.features
      : {};
    const paletteSource = source.palette && typeof source.palette === "object"
      ? source.palette
      : {};

    const legacyPalette = source.schemaVersion === 1;

    function migrateLegacyColor(key, oldDefault) {
      const value = paletteSource[key];
      if (legacyPalette && typeof value === "string" && value.toUpperCase() === oldDefault) {
        return DEFAULT_CONFIG.palette[key];
      }
      return normalizeHex(value, DEFAULT_CONFIG.palette[key]);
    }

    return {
      schemaVersion: SCHEMA_VERSION,
      disabledHosts: normalizeHosts(source.disabledHosts),
      features: {
        selection: typeof featureSource.selection === "boolean"
          ? featureSource.selection
          : DEFAULT_CONFIG.features.selection
      },
      palette: {
        selectionLight: migrateLegacyColor("selectionLight", "#B9D7FF"),
        selectionDark: migrateLegacyColor("selectionDark", "#2F6FA7")
      }
    };
  }

  async function loadConfig() {
    const stored = await chrome.storage.local.get(CONFIG_KEY);
    return normalizeConfig(stored[CONFIG_KEY]);
  }

  async function saveConfig(candidate) {
    const config = normalizeConfig(candidate);
    await chrome.storage.local.set({ [CONFIG_KEY]: config });
    return config;
  }

  function hexToRgb(hex) {
    const normalized = normalizeHex(hex, "#000000").slice(1);
    return {
      r: Number.parseInt(normalized.slice(0, 2), 16),
      g: Number.parseInt(normalized.slice(2, 4), 16),
      b: Number.parseInt(normalized.slice(4, 6), 16)
    };
  }

  function channelLuminance(channel) {
    const value = channel / 255;
    return value <= 0.04045
      ? value / 12.92
      : Math.pow((value + 0.055) / 1.055, 2.4);
  }

  function relativeLuminance(color) {
    const rgb = typeof color === "string" ? hexToRgb(color) : color;
    return (
      0.2126 * channelLuminance(rgb.r) +
      0.7152 * channelLuminance(rgb.g) +
      0.0722 * channelLuminance(rgb.b)
    );
  }

  function contrastRatio(luminanceA, luminanceB) {
    const lighter = Math.max(luminanceA, luminanceB);
    const darker = Math.min(luminanceA, luminanceB);
    return (lighter + 0.05) / (darker + 0.05);
  }

  function chooseTextColor(background) {
    const backgroundLuminance = relativeLuminance(background);
    const dark = "#102A43";
    const light = "#F7FBFF";
    const darkRatio = contrastRatio(backgroundLuminance, relativeLuminance(dark));
    const lightRatio = contrastRatio(backgroundLuminance, relativeLuminance(light));
    return darkRatio >= lightRatio ? dark : light;
  }

  function contextFromUrl(rawUrl) {
    if (typeof rawUrl !== "string" || !rawUrl) {
      return { supported: false, host: "", label: "此页面" };
    }

    try {
      const url = new URL(rawUrl);
      if (url.protocol === "http:" || url.protocol === "https:") {
        const host = url.hostname.toLowerCase();
        return { supported: Boolean(host), host, label: host || "此页面" };
      }
      if (url.protocol === "file:") {
        return { supported: true, host: "__local_files__", label: "本地文件" };
      }
    } catch (_error) {
      // Invalid and browser-internal URLs are handled as unsupported.
    }

    return { supported: false, host: "", label: "此页面" };
  }

  function isHostEnabled(config, host) {
    return Boolean(host) && !config.disabledHosts.includes(host.toLowerCase());
  }

  const api = Object.freeze({
    CONFIG_KEY,
    SCHEMA_VERSION,
    DEFAULT_CONFIG,
    isHexColor,
    normalizeConfig,
    loadConfig,
    saveConfig,
    hexToRgb,
    relativeLuminance,
    chooseTextColor,
    contextFromUrl,
    isHostEnabled
  });

  globalScope.CodexBlueSettings = api;

  if (typeof module !== "undefined" && module.exports) {
    module.exports = api;
  }
})(globalThis);
