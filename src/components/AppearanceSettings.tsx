import { useEffect, useState } from "react";
import { invoke } from "@tauri-apps/api/core";
import { Check } from "lucide-react";
import type { AppearanceChoice } from "../types";

const themes: { id: AppearanceChoice; label: string; description: string }[] = [
  { id: "system", label: "Follow the system", description: "Dark or light glass, as the system is set" },
  { id: "dark", label: "Dark glass", description: "Dark, translucent surfaces" },
  { id: "light", label: "Light glass", description: "Light, translucent surfaces" },
  { id: "static-black", label: "Pure black", description: "Solid black. No transparency." },
  { id: "static-white", label: "Pure white", description: "Solid white. No transparency." },
];

export function AppearanceSettings() {
  const [theme, setTheme] = useState<string>(document.documentElement.dataset.theme || "dark");
  const [saving, setSaving] = useState(false);
  const [error, setError] = useState("");
  // The window shows the theme itself; the saved choice may be "system".
  useEffect(() => { void invoke<string | null>("native_call", { method: "get-appearance-choice", args: [] }).then(choice => { if (choice) setTheme(choice); }).catch(() => {}); }, []);

  async function selectTheme(next: AppearanceChoice) {
    setSaving(true);
    setError("");
    try {
      const shown = await window.localflow.setAppearance(next);
      document.documentElement.dataset.theme = shown;
      setTheme(next);
    } catch (reason) {
      setError(reason instanceof Error ? reason.message : "Could not save appearance");
    } finally { setSaving(false); }
  }

  return <section className="settingsGroup appearanceGroup" aria-labelledby="appearance-heading">
    <div className="settingsGroupHeading">
      <strong id="appearance-heading">Appearance</strong>
    </div>
    <div className="appearanceGrid" role="group" aria-label="Theme">
      {themes.map(option => <button key={option.id} className="appearanceCard" data-theme-option={option.id}
        aria-pressed={theme === option.id} disabled={saving} onClick={() => void selectTheme(option.id)}>
        <span className={`themeThumbnail themeThumbnail-${option.id}`} aria-hidden="true">
          <i /><span><b /><b /><em /></span>
        </span>
        <strong>{option.label}</strong><small>{option.description}</small>
        {theme === option.id && <Check className="themeCheck" size={14} aria-hidden="true" />}
      </button>)}
    </div>
    {error && <p className="errorBox" role="alert">{error}</p>}
  </section>;
}
