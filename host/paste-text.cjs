const { randomUUID } = require("node:crypto");

function createPasteHandler({ clipboard, getWorker, timeoutMs = 3000 }) {
  let busy = false;
  return async function paste(value, format = "text") {
    if (typeof value !== "string" || !value.trim()) return false;
    if (busy) throw new Error("A paste is already in progress");
    const worker = getWorker();
    if (!worker?.stdin.writable) throw new Error("Keyboard helper is unavailable");
    busy = true;
    try {
      return await new Promise((resolve, reject) => {
        const id = randomUUID();
        let settled = false;
        const finish = (error) => {
          if (settled) return;
          settled = true;
          clearTimeout(timer);
          worker.off("paste-result", onResult);
          worker.off("exit", onExit);
          worker.off("error", finish);
          if (error) reject(error);
          else resolve(true);
        };
        const onResult = (result) => {
          if (result.id === id) finish(result.ok ? null : new Error(result.error || "Paste failed"));
        };
        const onExit = () => finish(new Error("Keyboard helper stopped before paste completed"));
        const timer = setTimeout(() => finish(new Error("Paste timed out")), timeoutMs);
        worker.on("paste-result", onResult);
        worker.once("exit", onExit);
        worker.once("error", finish);
        const send = result => {
          if (settled) return;
          const sequence = format === "audio" ? result : undefined;
          worker.stdin.write(`${JSON.stringify({ type: "paste", id, sequence })}\n`, error => { if (error) finish(error); });
        };
        try {
          const result = format === "audio" ? clipboard.writeAudio(value) : clipboard.writeText(value);
          if (result?.then) result.then(send, finish); else send(result);
        } catch(error) { finish(error); }
      });
    } finally {
      busy = false;
    }
  };
}

module.exports = { createPasteHandler };
