"use strict";

const fs = require("node:fs");
const path = require("node:path");

const projectRoot = path.resolve(__dirname, "..");
const manifestPath = path.join(projectRoot, "manifest.json");
const manifest = JSON.parse(fs.readFileSync(manifestPath, "utf8"));
const packageJson = JSON.parse(fs.readFileSync(path.join(projectRoot, "package.json"), "utf8"));

function assert(condition, message) {
  if (!condition) {
    throw new Error(message);
  }
}

assert(manifest.manifest_version === 3, "manifest_version 必须为 3");
assert(manifest.version === "1.1.0", "扩展版本必须为 1.1.0");
assert(packageJson.version === manifest.version, "package.json 与 manifest 版本必须一致");
assert(manifest.permissions.includes("storage"), "缺少 storage 权限");
assert(!manifest.permissions.includes("tabs"), "不应申请宽泛的 tabs 权限");
assert(manifest.content_scripts?.[0]?.run_at === "document_start", "内容脚本必须尽早运行");
assert(manifest.content_scripts?.[0]?.all_frames === true, "内容脚本必须覆盖 iframe");

const referencedFiles = new Set([
  manifest.background.service_worker,
  manifest.action.default_popup,
  ...Object.values(manifest.icons),
  ...Object.values(manifest.action.default_icon),
  ...manifest.content_scripts.flatMap((entry) => [...(entry.js || []), ...(entry.css || [])])
]);

for (const relativeFile of referencedFiles) {
  const absoluteFile = path.join(projectRoot, relativeFile);
  assert(fs.existsSync(absoluteFile), `清单引用的文件不存在: ${relativeFile}`);
}

for (const iconFile of Object.values(manifest.icons)) {
  const signature = fs.readFileSync(path.join(projectRoot, iconFile)).subarray(0, 8).toString("hex");
  assert(signature === "89504e470d0a1a0a", `图标不是有效 PNG: ${iconFile}`);
}

const sourceFiles = [
  "background.js",
  "shared/settings.js",
  "content/content.js",
  "popup/popup.js"
];

for (const relativeFile of sourceFiles) {
  const source = fs.readFileSync(path.join(projectRoot, relativeFile), "utf8");
  assert(!/https?:\/\//i.test(source), `运行时代码不应包含网络地址: ${relativeFile}`);
  assert(!/\beval\s*\(/.test(source), `运行时代码不应使用 eval: ${relativeFile}`);
}

const popupHtml = fs.readFileSync(path.join(projectRoot, manifest.action.default_popup), "utf8");
const popupCss = fs.readFileSync(path.join(projectRoot, "popup/popup.css"), "utf8");
assert(popupCss.includes("::selection"), "弹窗本身必须使用品牌划词样式");
assert(popupCss.includes("--popup-selection-bg"), "弹窗划词颜色必须支持动态主题变量");
for (const id of [
  "status-pill",
  "site-label",
  "site-enabled",
  "site-action-label",
  "feature-summary-status",
  "preview-light",
  "preview-dark",
  "reset-style",
  "toast"
]) {
  assert(popupHtml.includes(`id="${id}"`), `弹窗缺少交互节点: #${id}`);
}
assert(
  popupHtml.includes('<details class="collapsible-panel feature-panel">'),
  "划词设置必须使用默认收起的 details 面板"
);
assert(
  !popupHtml.includes('<details class="collapsible-panel feature-panel" open>'),
  "划词设置不能默认展开"
);
assert(
  popupHtml.includes('<details class="collapsible-panel color-panel">'),
  "划词设置与配色设置必须复用统一面板结构"
);
for (const removedFeature of ["scrollbar", "focusRing", "formAccent"]) {
  assert(!popupHtml.includes(removedFeature), `弹窗不应包含已删除功能: ${removedFeature}`);
  assert(
    !fs.readFileSync(path.join(projectRoot, "content/content.js"), "utf8").includes(removedFeature),
    `内容脚本不应包含已删除功能: ${removedFeature}`
  );
}
assert(!popupHtml.includes("仅本机保存"), "弹窗底部不应显示本机保存说明");

for (const [sourceName, source] of [
  ["popup/popup.css", popupCss],
  ["content/content.js", fs.readFileSync(path.join(projectRoot, "content/content.js"), "utf8")]
]) {
  for (const match of source.matchAll(/(-?\d+(?:\.\d+)?)px/g)) {
    const value = Math.abs(Number(match[1]));
    assert(
      Number.isInteger(value) && (value % 2 === 0 || value % 5 === 0),
      `UI 尺寸必须是偶数或 5 的倍数: ${sourceName} 中的 ${match[0]}`
    );
  }
}

console.log(`Extension verification passed (${referencedFiles.size} manifest assets checked).`);
