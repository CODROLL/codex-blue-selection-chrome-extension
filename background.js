"use strict";

importScripts("shared/settings.js");

chrome.runtime.onMessage.addListener((message, sender, sendResponse) => {
  if (!message || message.type !== "codex-blue:get-top-context") {
    return false;
  }

  sendResponse(CodexBlueSettings.contextFromUrl(sender.tab?.url));
  return false;
});
