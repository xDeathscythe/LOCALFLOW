// Opening at login and the menu bar (macOS) or notification area (Windows) icon, kept by src-tauri/src/shell.rs.
import { useEffect, useState } from "react";
import { invoke } from "@tauri-apps/api/core";

type Shell = { tray: boolean; trayTitle?: boolean; login: boolean; loginAvailable: boolean };
const isMac = navigator.platform.startsWith("Mac");
const call = (method: string, value?: boolean) => invoke<Shell | null>("native_call", { method, args: value === undefined ? [] : [value] });

export function ShellSettings() {
  const [shell, setShell] = useState<Shell | null>(null), [error, setError] = useState("");
  useEffect(() => { void call("shell-settings").then(setShell).catch(reason => setError(String(reason))); }, []);
  const change = (method: string, value: boolean) => { setError(""); void call(method, value).then(setShell).catch(reason => setError(reason instanceof Error ? reason.message : String(reason))); };
  if (!shell) return error ? <p className="errorBox" role="alert">{error}</p> : null;
  return <div className="edgeSettings settingsBlock"><div><strong>System</strong></div>
    {shell.loginAvailable && <label><input type="checkbox" checked={shell.login} onChange={event => change("shell-login", event.target.checked)} /> Open LocalFlow at login</label>}
    <label><input type="checkbox" checked={shell.tray} onChange={event => change("shell-tray", event.target.checked)} /> {isMac ? "Show in the menu bar, with your next events" : "Show in the notification area, with your next events"}</label>
    {shell.tray && <label><input type="checkbox" checked={shell.trayTitle !== false} onChange={event => change("shell-tray-title", event.target.checked)} /> {isMac ? "Name the next event beside the icon, with a countdown" : "Name the next event when pointing at the icon"}</label>}
    {error && <p className="errorBox" role="alert">{error}</p>}
  </div>;
}
