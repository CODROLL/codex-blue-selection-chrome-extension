"use strict";

const test = require("node:test");
const assert = require("node:assert/strict");
const Settings = require("../shared/settings.js");

test("normalizeConfig returns complete defaults for invalid input", () => {
  assert.deepEqual(Settings.normalizeConfig(null), {
    schemaVersion: 3,
    disabledHosts: [],
    features: {
      selection: true
    },
    palette: {
      selectionLight: "#D8E9FF",
      selectionDark: "#5684AE"
    }
  });
});

test("normalizeConfig preserves valid values and repairs unknown fields", () => {
  const normalized = Settings.normalizeConfig({
    schemaVersion: 99,
    disabledHosts: ["Example.com", " example.com ", 42, "docs.example.com"],
    features: { selection: false, scrollbar: true, focusRing: false },
    palette: { selectionLight: "#abcdef", selectionDark: "blue", accent: "#123456" }
  });

  assert.equal(normalized.schemaVersion, 3);
  assert.deepEqual(normalized.disabledHosts, ["docs.example.com", "example.com"]);
  assert.deepEqual(normalized.features, {
    selection: false
  });
  assert.deepEqual(normalized.palette, {
    selectionLight: "#ABCDEF",
    selectionDark: "#5684AE"
  });
});

test("contextFromUrl supports web pages and local files only", () => {
  assert.deepEqual(Settings.contextFromUrl("https://Docs.Example.com/path"), {
    supported: true,
    host: "docs.example.com",
    label: "docs.example.com"
  });
  assert.deepEqual(Settings.contextFromUrl("file:///D:/demo.html"), {
    supported: true,
    host: "__local_files__",
    label: "本地文件"
  });
  assert.equal(Settings.contextFromUrl("chrome://extensions").supported, false);
  assert.equal(Settings.contextFromUrl("not a url").supported, false);
});

test("host enablement is exact and case-insensitive", () => {
  const config = Settings.normalizeConfig({ disabledHosts: ["docs.example.com"] });
  assert.equal(Settings.isHostEnabled(config, "DOCS.EXAMPLE.COM"), false);
  assert.equal(Settings.isHostEnabled(config, "example.com"), true);
});

test("schema version 1 migrates the old default palette but keeps custom colors", () => {
  const normalized = Settings.normalizeConfig({
    schemaVersion: 1,
    palette: {
      selectionLight: "#B9D7FF",
      selectionDark: "#123456",
      accent: "#72AEF1"
    }
  });

  assert.deepEqual(normalized.palette, {
    selectionLight: "#D8E9FF",
    selectionDark: "#123456"
  });
});

test("chooseTextColor selects the stronger contrast color", () => {
  assert.equal(Settings.chooseTextColor("#D8E9FF"), "#102A43");
  assert.equal(Settings.chooseTextColor("#102030"), "#F7FBFF");
});
