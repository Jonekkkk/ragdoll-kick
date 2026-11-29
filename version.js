"use strict";

const BUILD_ID = "2026-11-29-i";
const DEV_KEY = "ragdoll-kick.dev";

// Listen before the remaining scripts load so startup errors are captured too.
const DevErrors = (() => {
  const params = new URLSearchParams(location.search);
  const debug = params.get("debug") === "1";
  let unlocked = params.get("dev") === "1";
  try { unlocked ||= JSON.parse(localStorage.getItem(DEV_KEY))?.unlocked === true; } catch {}
  const errors = [];
  let timer, toast, log, copy, status;
  const enabled = () => unlocked || debug;

  function showLatest() {
    if (!toast || !enabled() || !errors.length) return;
    toast.textContent = errors[errors.length - 1];
    toast.hidden = false;
    clearTimeout(timer);
    timer = setTimeout(() => { toast.hidden = true; }, 4500);
  }

  function updateLog() {
    if (!log) return;
    log.value = errors.join("\n\n");
    log.scrollTop = log.scrollHeight;
    copy.disabled = !errors.length;
    status.textContent = "";
  }

  function record(message, file, line, column) {
    const source = file && line ? file + ":" + line + (column ? ":" + column : "") :
      (file || "File unavailable") + " · line unavailable";
    errors.push(message + "\n" + source);
    if (errors.length > 10) errors.shift();
    updateLog();
    showLatest();
  }

  window.addEventListener("error", event => {
    if (enabled()) record(event.message || "Uncaught error", event.filename, event.lineno, event.colno);
  });
  window.addEventListener("unhandledrejection", event => {
    if (!enabled()) return;
    const reason = event.reason;
    let message = "Unhandled promise rejection", file, line, column;
    try {
      message += ": " + (reason?.message ?? String(reason));
      const frame = typeof reason?.stack === "string" &&
        reason.stack.match(/((?:https?|file):\/\/[^\s()]+):(\d+):(\d+)\)?$/m);
      file = frame?.[1] || reason?.fileName;
      line = frame?.[2] || reason?.lineNumber;
      column = frame?.[3] || reason?.columnNumber;
    } catch {}
    record(message, file, line, column);
  });

  document.addEventListener("DOMContentLoaded", () => {
    toast = document.getElementById("dev-error-toast");
    showLatest();
  });

  return {
    setUnlocked(value) {
      unlocked = value;
      if (enabled()) return;
      clearTimeout(timer);
      if (toast) toast.hidden = true;
    },
    bind(logField, copyButton, statusField) {
      log = logField;
      copy = copyButton;
      status = statusField;
      updateLog();
      copy.addEventListener("click", async () => {
        try {
          if (navigator.clipboard) {
            await navigator.clipboard.writeText(log.value);
            status.textContent = "Copied";
            return;
          }
        } catch {}
        // Clipboard API is unavailable when a phone opens the LAN address over HTTP.
        log.focus();
        log.select();
        try {
          if (document.execCommand("copy")) {
            status.textContent = "Copied";
            return;
          }
        } catch {}
        status.textContent = "Use your device’s Copy command";
      });
    }
  };
})();
