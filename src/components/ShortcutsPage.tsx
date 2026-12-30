import { Keyboard } from "lucide-react";
import { ShortcutEditor, type ShortcutRow } from "./ShortcutEditor";
import type { ShortcutConfig } from "@/types";

export const voiceShortcutRows: ShortcutRow[] = [
  { action: "voice-prompt", title: "Voice prompt", description: "Record and paste an audio file without transcription." },
  { action: "paste-audio", title: "Paste audio", description: "Paste the last microphone recording into an app that accepts audio files." },
];

const fixedRows: ShortcutRow[] = [
  { action: 'select-copy', title: 'Select Copy', description: 'Select an area of the screen and copy its text. Press Esc to cancel.' },
  { action: 'niwa-agent', title: 'Talk to Stormy', description: 'Hold to talk to Stormy and release when you are done.' },
  { action: "dictation", title: "Quick dictation", description: "Start and stop dictation using the recording mode selected in Settings." },
  { action: 'quick-note', title: 'Note anywhere', description: 'Open a small note above any app. It is saved in Notes. Press Esc to close it.', optional: true },
  { action: 'command-search', title: 'Command search', description: 'Search your pages and run commands above any app. Pages open in LocalFlow. Press Esc to close it.', optional: true },
  { action: 'join-call', title: 'Join call', description: 'Open the video link of the call that is running, or of the next call today, from your Google Calendar.', optional: true },
  ...voiceShortcutRows,
  { action: "import-audio", title: "Import audio", description: "Choose an audio file to transcribe. Works while LocalFlow is in front." },
  { action: "reset-session", title: "Reset session", description: "Stop and clear the current recording or transcript." },
];

export function ShortcutsPage({
  config,
  onChange,
  onStatus,
}: {
  config: ShortcutConfig | null;
  onChange: (config: ShortcutConfig) => void;
  onStatus: (message: string) => void;
}) {
  return (
    <section className="utilityPanel shortcutsPanel">
      <header><Keyboard size={24} /><div><h2>Shortcuts</h2><p>Global shortcuts. They work in every app unless noted.</p></div></header>
      <ShortcutEditor
        rows={fixedRows}
        config={config}
        onChange={onChange}
        onStatus={onStatus}
      />
    </section>
  );
}
