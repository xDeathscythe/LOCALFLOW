import {
  FileAudio,
  FolderOpen,
  History,
  Info,
  Keyboard,
  KeyRound,
  Link2,
  LogOut,
  Mic,
  NotebookPen,
  Settings,
  Sparkles,
  ChevronRight,
  Smartphone,
  Upload,
  UserRound,
  X,
} from "lucide-react";
import { lazy, Suspense, useCallback, useEffect, useRef, useState } from "react";
import { version as APP_VERSION } from '../package.json';
import { WindowControls } from './components/WindowControls';
import { WindowNavigation } from './components/WindowNavigation';
import { GardenIcon } from './components/garden/GardenIcon';
import { useSidebar } from './lib/use-sidebar';
import { startWindowDrag, windowControl } from './lib/desktop';
import { TextTools } from './components/TextTools';
import { MeetingIcon } from './components/MeetingIcon';
import { ProfileMenu } from "./components/ProfileMenu";
import { PanelResize } from "./components/PanelResize";
import { RecordingOverlay } from './components/RecordingStatus';
import { AppearanceSettings } from "./components/AppearanceSettings";
import { InputNotice, InputSettings, useInputAccess } from './components/InputAccess';
import { ShellSettings } from "./components/ShellSettings";
import { TranscribePage } from "./components/TranscribePage";
import { FilesPage, HistoryPage } from "./components/HistoryPage";
import { formatDuration, type HistoryItem } from "./lib/history";
import { createAudioRecording, type AudioRecording } from "./lib/audio-recording";
import { EdgeSettings } from './components/EdgeSettings';
import { NiwaAgent } from './components/NiwaAgent';
import { ModelSettings } from './components/ModelSettings';
import { BrowserConnection } from './components/BrowserConnection';
import { AskPanel, type AskRequest } from "./components/ai/AskPanel";
import { AboutPage } from "./components/AboutPage";
import { ShortcutsPage, voiceShortcutRows } from "./components/ShortcutsPage";
import { ShortcutEditor } from "./components/ShortcutEditor";
import type {
  CleanupLevel,
  CleanupAuthStatus,
  PolishOptions,
  ShortcutConfig,
  TranscriptionLanguage,
  TranscriptResult,
  VoiceOutputConfig,
  VoiceOutputModel,
  WorkerProgress,
} from "./types";

type RunState = "idle" | "starting" | "recording" | "saving" | "ready" | "processing" | "done" | "error";
type NavSection = "brainstorm" | "transcribe" | "meetings" | "notes" | "scrub" | "niwa" | "files" | "history" | "account" | "phone" | "settings" | "shortcuts" | "about";
type WhisperModelId = "base" | "small" | "large-v3-turbo" | "large-v3" | "nemo-parakeet-tdt-0.6b-v3" | "nemo-canary-1b-v2";
type HotkeyMode = "hold" | "press";
type SettingsTab = "general" | "dictation" | "niwa" | "notes" | "connections";
type RecordingMode = "manual" | "dictation" | "voice-prompt" | "notes" | "niwa";
const isMac = navigator.platform.startsWith("Mac");
const NotesPage = lazy(() => import('./components/NotesPage').then(module => ({ default: module.NotesPage })));
const MeetingsPage = lazy(() => import('./components/MeetingsPage').then(module => ({ default: module.MeetingsPage })));
const AccountSettings = lazy(() => import('./components/AccountSettings').then(module => ({ default: module.AccountSettings })));
const NotesSettings = lazy(() => import("./components/ai/NotesSettings").then(module => ({ default: module.NotesSettings })));
const LocalAccess = lazy(() => import("./components/ai/LocalAccess").then(module => ({ default: module.LocalAccess })));
const ServicesCard = lazy(() => import("./components/connect/ServicesCard").then(module => ({ default: module.ServicesCard })));
const PhonePage = lazy(() => import('./components/PhonePage').then(module => ({ default: module.PhonePage })));
const ScrubBoard = lazy(() => import('./components/ScrubBoard').then(module => ({default:module.ScrubBoard})));
const CLEANUP_LEVEL_STORAGE_KEY = "localflow.cleanup-level.v1";
const HOTKEY_MODE_STORAGE_KEY = "localflow.hotkey-mode.v1";
const settingsTabs: { id: SettingsTab; label: string }[] = [{ id: "general", label: "General" }, { id: "dictation", label: "Dictation" }, { id: "niwa", label: "AI" }, { id: "notes", label: "Notes" }, { id: "connections", label: "Connections" }];
/** One settings page: what used to be pages of their own are tabs beside the others. */
const settingsPages = [...settingsTabs, { id: "account", label: "Account" }, { id: "phone", label: "Phone" }, { id: "shortcuts", label: "Shortcuts" }, { id: "about", label: "About" }] as const;
const ownPages = new Set<string>(["account", "phone", "shortcuts", "about"]);
const cleanupLevels = new Set<CleanupLevel>(["none", "light", "medium", "high"]);

function polishOptions(level: CleanupLevel): PolishOptions {
  return {
    cleanup: level !== "none",
    cleanupLevel: level,
    removeFillers: level !== "none",
    punctuation: level !== "none",
    logicalCorrection: level === "medium" || level === "high",
  };
}

function savedCleanupLevel(): CleanupLevel {
  const saved = window.localStorage.getItem(CLEANUP_LEVEL_STORAGE_KEY);
  return cleanupLevels.has(saved as CleanupLevel) ? saved as CleanupLevel : "none";
}

function savedHotkeyMode(): HotkeyMode {
  return window.localStorage.getItem(HOTKEY_MODE_STORAGE_KEY) === "press" ? "press" : "hold";
}

const defaultConfig = {
  whisperModel: "large-v3",
  whisperDownloadRoot: "",
  runtimeDataRoot: "",
  language: "auto",
  outputLanguage: "Original language",
  cleanupEngine: "Codex OAuth",
  cleanupModel: "gpt-5.6-terra",
};

const defaultVoiceOutputConfig: VoiceOutputConfig = { model: "piper", voiceRoot: "", options: [] };

const defaultCleanupAuthStatus: CleanupAuthStatus = {
  connected: false,
  mode: null,
  busy: false,
  stage: "idle",
  message: "Checking cleanup access…",
  deviceCode: null,
  deviceUrl: null,
};

const whisperModelOptions: Array<{
  id: WhisperModelId;
  label: string;
  description: string;
}> = [
  { id: "base", label: "Whisper Base", description: "Lightweight multilingual dictation; prioritizes speed." },
  { id: "small", label: "Whisper Small", description: "Multilingual dictation for CPU and smaller GPUs." },
  {
    id: "large-v3-turbo",
    label: "Whisper Large v3 Turbo",
    description: "Fast multilingual dictation.",
  },
  {
    id: "large-v3",
    label: "Whisper Large v3",
    description: "Higher accuracy, slower.",
  },
  {
    id: "nemo-parakeet-tdt-0.6b-v3",
    label: "Parakeet TDT 0.6B V3",
    description: "Fast local ONNX model that detects 25 languages by itself.",
  },
  {
    id: "nemo-canary-1b-v2",
    label: "Canary 1B V2",
    description: "More accurate local ONNX model. Serbian uses its closest language, Croatian.",
  },
];

const transcriptionLanguageOptions: Array<{
  id: TranscriptionLanguage;
  label: string;
  description: string;
}> = [
  { id: "sr", label: "Serbian", description: "Serbian speech, written in Latin script." },
  { id: "en", label: "English", description: "English speech and output." },
  { id: "sr-en", label: "Srpski + English", description: "Whisper checks the language for each part of the recording. Serbian is written in Latin script." },
  { id: "auto", label: "Auto detect", description: "The model picks the language of each recording." },
];

const hotkeyModeOptions: Array<{
  id: HotkeyMode;
  label: string;
  description: string;
}> = [
  { id: "hold", label: "Hold to speak", description: "Hold the shortcut while you speak; release it to finish." },
  { id: "press", label: "Press to speak", description: "Press to start; press again to finish." },
];

const cleanupLevelOptions: Array<{
  id: CleanupLevel;
  label: string;
  description: string;
}> = [
  {
    id: "none",
    label: "None",
    description: "No cloud cleanup pass.",
  },
  {
    id: "light",
    label: "Light",
    description: "Punctuation, spacing and capitalization.",
  },
  {
    id: "medium",
    label: "Medium",
    description: "Cleaner logic, same voice.",
  },
  {
    id: "high",
    label: "High",
    description: "Compact intended meaning.",
  },
];

const navItems = [
  { id: "transcribe", label: "Transcribe", icon: Mic },
  { id: "meetings", label: "Meetings", icon: MeetingIcon },
  { id: "notes", label: "Notes", icon: NotebookPen },
  { id: "brainstorm", label: "Brainstorm space", icon: GardenIcon },
  { id: "niwa", label: "Stormy", icon: Sparkles },
  { id: "files", label: "Files", icon: FolderOpen },
  { id: "history", label: "History", icon: History },
  { id: "account", label: "Account & connections", icon: UserRound },
  { id: "phone", label: "Phone", icon: Smartphone },
  { id: "settings", label: "Settings", icon: Settings },
  { id: "shortcuts", label: "Shortcuts", icon: Keyboard },
  { id: "about", label: "About", icon: Info },
] satisfies Array<{
  id: NavSection;
  label: string;
  icon: typeof Mic;
}>;

function audioExtensionFromMime(mimeType: string) {
  if (mimeType.includes("ogg")) return ".ogg";
  if (mimeType.includes("mp4")) return ".m4a";
  if (mimeType.includes("wav")) return ".wav";
  return ".webm";
}

export function App() {
  const [speechRuntime, setSpeechRuntime] = useState<WorkerProgress["speechRuntime"]>();
  const [speechNotice, setSpeechNotice] = useState("");
  const [notesSidebar, setNotesSidebar] = useState<HTMLDivElement | null>(null);
  const [notesHeader, setNotesHeader] = useState<HTMLElement | null>(null);
  const [state, setState] = useState<RunState>("idle");
  const [audioPath, setAudioPath] = useState("");
  const [audioName, setAudioName] = useState("New transcription");
  const [status, setStatus] = useState("Ready");
  const [options, setOptions] = useState<PolishOptions>(() => polishOptions(savedCleanupLevel()));
  const [result, setResult] = useState<TranscriptResult | null>(null);
  const [config, setConfig] = useState(defaultConfig);
  const [navigation, setNavigation] = useState<{ sections: NavSection[]; position: number }>({
    sections: ["brainstorm"],
    position: 0,
  });
  const activeSection = navigation.sections[navigation.position];
  const sidebarPane = useRef<HTMLElement>(null), workspacePane = useRef<HTMLElement>(null);
  const sidebar = useSidebar(sidebarPane, workspacePane);
  // Notes hides and shows the sidebar with the same button and keys.
  useEffect(() => { window.addEventListener('localflow-toggle-sidebar', sidebar.toggle); return () => window.removeEventListener('localflow-toggle-sidebar', sidebar.toggle); }, [sidebar.toggle]);
  const setActiveSection = useCallback((section: NavSection) => {
    setNavigation(current => current.sections[current.position] === section ? current : {
      sections: [...current.sections.slice(0, current.position + 1), section],
      position: current.position + 1,
    });
  }, []);
  function moveInHistory(direction: -1 | 1) {
    // Inside Notes back and forward go through its pages first, then through the sections of the app.
    if (activeSection === 'notes' && !window.dispatchEvent(new CustomEvent('localflow-notes-history', { cancelable: true, detail: direction }))) return;
    setNavigation(current => {
      const position = current.position + direction;
      return position >= 0 && position < current.sections.length ? { ...current, position } : current;
    });
  }
  const [notesHistory, setNotesHistory] = useState({ back: false, forward: false });
  useEffect(() => { const changed = (event: Event) => setNotesHistory((event as CustomEvent<{ back: boolean; forward: boolean }>).detail); window.addEventListener('localflow-notes-history-state', changed); return () => window.removeEventListener('localflow-notes-history-state', changed); }, []);
  const [scrubCapture,setScrubCapture]=useState<{id:string;text:string}|null>(null);
  const [notesOpened, setNotesOpened] = useState(false);
  const [openMeetingNote, setOpenMeetingNote] = useState<{id:string;request:number} | null>(null);
  const [exportedPath, setExportedPath] = useState("");
  const inputAccess = useInputAccess();
  const [pasteFailure, setPasteFailure] = useState('');
  const [error, setError] = useState("");
  const [settingsTab, setSettingsTab] = useState<SettingsTab>("general"), [notesSettings, setNotesSettings] = useState<HTMLDivElement | null>(null);
  const [askOpen, setAskOpen] = useState(false);
  const [agentNotice, setAgentNotice] = useState('');
  const [askLayout, setAskLayout] = useState<"side" | "float" | "full" | "">("");
  const [askRequest, setAskRequest] = useState<{ id: number; value: AskRequest } | null>(null);
  const [switchingModel, setSwitchingModel] = useState(false);
  const [switchingLanguage, setSwitchingLanguage] = useState(false);
  const [hotkeyMode, setHotkeyMode] = useState<HotkeyMode>(() => savedHotkeyMode());
  const [switchingVoiceOutput, setSwitchingVoiceOutput] = useState(false);
  const [voiceOutputConfig, setVoiceOutputConfig] = useState<VoiceOutputConfig>(defaultVoiceOutputConfig);
  const [voiceOutputError, setVoiceOutputError] = useState("");
  const [cleanupAuthStatus, setCleanupAuthStatus] = useState<CleanupAuthStatus>(defaultCleanupAuthStatus);
  const [cleanupAuthError, setCleanupAuthError] = useState("");
  const [openAiApiKey, setOpenAiApiKey] = useState("");
  const [recordingSeconds, setRecordingSeconds] = useState(0);
  const [audioStream, setAudioStream] = useState<MediaStream | null>(null);
  const [windowVisible, setWindowVisible] = useState(true);
  const [niwaVoice, setNiwaVoice] = useState(false);
  const [niwaMicrophone, setNiwaMicrophone] = useState(false);
  const [niwaListening, setNiwaListening] = useState(false);
  const microphoneOwner = useRef<'niwa' | 'dictation' | null>(null);
  const niwaModeRef = useRef('realtime');
  const [notesCapture, setNotesCapture] = useState<{ id: number; text: string } | null>(null);
  const [shortcutConfig, setShortcutConfig] = useState<ShortcutConfig | null>(null);

  const mediaRecorderRef = useRef<AudioRecording | null>(null);
  const recordingGeneration = useRef(0);
  const activeRequest = useRef<string | null>(null);
  const hotkeyStopRequestedRef = useRef(false);
  const startedAtRef = useRef(0);
  const optionsRef = useRef(options);
  const stateRef = useRef<RunState>(state);
  const hotkeyRecordingRef = useRef(false);
  const recordingModeRef = useRef<RecordingMode>("manual");
  const lastRecordingRef = useRef("");
  const hotkeyModeRef = useRef<HotkeyMode>(hotkeyMode);

  useEffect(() => window.localflow.onWindowVisibility(setWindowVisible), []);
  useEffect(() => {
    const failed = (event: Event) => setError(String((event as CustomEvent).detail));
    window.addEventListener('localflow-host-error', failed);
    return () => window.removeEventListener('localflow-host-error', failed);
  }, []);
  useEffect(() => { if (activeSection === 'notes') setNotesOpened(true); }, [activeSection]);
  useEffect(() => {
    const open = (id: string) => { setOpenMeetingNote({id,request:Date.now()}); setNotesOpened(true); setActiveSection('notes'); };
    const stops = [window.localflow.onMeetingEvent(event => { if (event.type === 'meeting-open-note') open(event.noteId); }), window.localflow.onOpenNote(open)];
    return () => stops.forEach(stop => stop());
  }, []);
  useEffect(() => {
    // Links to notes in chats, answers and other pages. An open NotesPage takes the event itself and marks it.
    const openNote = (event: Event) => { const detail = (event as CustomEvent<{ id: string; handled?: boolean }>).detail, { id } = detail; if (id === 'view:settings') { setSettingsTab('notes'); setActiveSection('settings'); return; } setTimeout(() => { if (detail.handled) { setActiveSection('notes'); return; } setOpenMeetingNote({ id, request: Date.now() }); setNotesOpened(true); setActiveSection('notes'); }); };
    const ask = (event: Event) => { setAskRequest({ id: Date.now(), value: (event as CustomEvent<AskRequest>).detail || {} }); setAskOpen(true); setNotesOpened(true); setActiveSection('notes'); };
    const key = (event: KeyboardEvent) => { if ((isMac ? event.metaKey && !event.ctrlKey : event.ctrlKey) && !event.altKey && event.key.toLowerCase() === 'j') { event.preventDefault(); if (event.shiftKey) window.dispatchEvent(new CustomEvent('localflow-ask', { detail: {} })); else if (document.querySelector('.workspace[data-page="notes"]')) setAskOpen(open => !open); } };
    const section = (event: Event) => setActiveSection((event as CustomEvent<{ section: NavSection }>).detail.section);
    window.addEventListener('localflow-open-section', section); window.addEventListener('localflow-open-page', openNote); window.addEventListener('localflow-ask', ask); window.addEventListener('keydown', key);
    return () => { window.removeEventListener('localflow-open-section', section); window.removeEventListener('localflow-open-page', openNote); window.removeEventListener('localflow-ask', ask); window.removeEventListener('keydown', key); };
  }, []);
  useEffect(() => { const open = (event: Event) => { const { section, tab } = (event as CustomEvent<{ section?: NavSection; tab?: SettingsTab }>).detail || {}; if (section === 'settings' && tab) setSettingsTab(tab); if (section && navItems.some(item => item.id === section)) setActiveSection(section); }; window.addEventListener('localflow-open-section', open); return () => window.removeEventListener('localflow-open-section', open); }, []);
  useEffect(() => window.localflow.onNotesAi(event => { if (event.type === 'agent-attention') setAgentNotice(event.name); if (event.type === 'agent-run' && event.run.status !== 'waiting') setAgentNotice(''); }), []);
  useEffect(() => { void (window.localflow.notesCall as unknown as (method: string) => Promise<{ settings?: { spellcheck?: boolean } }>)('workspaceRead').then(value => { document.documentElement.spellcheck = value.settings?.spellcheck !== false; }).catch(() => {}); }, []);
  useEffect(() => window.localflow.onNiwaEvent(event => {
    if (event.type === 'approval') setActiveSection('niwa');
  }), []);

  useEffect(() => {
    optionsRef.current = options;
  }, [options]);

  // The shortcut can come before the next drawing, so it has to see the new state at once.
  const enter = (next: RunState) => { stateRef.current = next; setState(next); };

  useEffect(() => {
    hotkeyModeRef.current = hotkeyMode;
  }, [hotkeyMode]);

  useEffect(() => {
    if (activeSection !== 'settings' || !window.localflow?.getVoiceOutputConfig) return;
    let active = true;
    window.localflow.getVoiceOutputConfig()
      .then((nextConfig) => {
        if (active) setVoiceOutputConfig(nextConfig);
      })
      .catch((configError) => {
        if (active) setVoiceOutputError(configError instanceof Error ? configError.message : String(configError));
      });
    return () => {
      active = false;
    };
  }, [activeSection]);

  useEffect(() => {
    let active = true;
    void (async () => {
      try {
        const nextShortcuts = await window.localflow.getShortcuts();
        if (active) setShortcutConfig(nextShortcuts);
      } catch (startupError) {
        if (active) setStatus(startupError instanceof Error ? startupError.message : String(startupError));
      }
    })();
    return () => { active = false; };
  }, []);

  // A failed check says so and can be repeated; it never stays at "Checking".
  const readCleanupAuth = (wanted: () => boolean = () => true) => {
    setCleanupAuthStatus(defaultCleanupAuthStatus); setCleanupAuthError("");
    void window.localflow.getCleanupAuthStatus().then(next => { if (next && wanted()) setCleanupAuthStatus(next); }).catch(authError => {
      if (wanted()) setCleanupAuthStatus({ ...defaultCleanupAuthStatus, stage: "error", message: `The account could not be read. ${authError instanceof Error ? authError.message : String(authError)}` });
    });
  };
  useEffect(() => {
    let active = true;
    readCleanupAuth(() => active);
    const unsubscribe = window.localflow.onCleanupAuthEvent((nextStatus) => {
      if (!active) return;
      setCleanupAuthStatus(nextStatus);
      if (nextStatus.stage !== "error") setCleanupAuthError("");
    });
    return () => {
      active = false;
      unsubscribe();
    };
  }, []);

  useEffect(() => {
    let current = true;
    let receivedConfig = false;
    const unsubscribe = window.localflow.onWorkerProgress((payload: WorkerProgress) => {
      if (payload.type === "stderr") { if (payload.message) console.warn(payload.message); return; }
      if (payload.action === "transcribe" && payload.id !== activeRequest.current) return;
      if (payload.speechRuntime) { setSpeechRuntime(payload.speechRuntime); setSpeechNotice(""); }
      if (payload.stage === "loading-whisper" || payload.stage === "loading-stt") setSpeechNotice("Loading the model…");
      if (payload.stage === "warmup-failed") setSpeechNotice(payload.message || "The model could not be loaded");
      if (payload.stage === "loading-whisper" || payload.stage === "loading-stt" || payload.stage === "warmup-failed") setSpeechRuntime(undefined);
      if (payload.config) {
        receivedConfig = true;
        setConfig((current) => ({ ...current, ...payload.config }));
      }
      if (payload.type === "partial-result" && payload.data?.rawText !== undefined) {
        setResult((current) => ({
          rawText: payload.data?.rawText || "",
          polishedText: current?.polishedText || "",
          language: payload.data?.language,
          duration: payload.data?.duration,
          segments: payload.data?.segments,
        }));
        if (payload.data.duration) {
          setRecordingSeconds(payload.data.duration);
        }
        setStatus(optionsRef.current.cleanupLevel === "none" ? "Transcript ready" : "Raw transcript ready; polishing with Codex");
      }
      if (payload.message) {
        setStatus(payload.message);
      }
    });
    void window.localflow.getTranscriptionConfig?.().then((initialConfig) => {
      if (current && !receivedConfig && initialConfig) setConfig((config) => ({ ...config, ...initialConfig }));
    }).catch(() => {});
    return () => {
      current = false;
      unsubscribe();
    };
  }, []);

  useEffect(() => {
    return () => {
      recordingGeneration.current += 1;
      mediaRecorderRef.current?.stop(true);
      cleanupRecordingResources();
      if (activeRequest.current) void window.localflow.cancelTranscription();
      activeRequest.current = null;
    };
  }, []);

  useEffect(() => {
    return window.localflow.onDictationHotkey((payload) => {
      const action = payload.action || "dictation";
      if (action === "import-audio") {
        // Ctrl + O belongs to the app in front; LocalFlow answers only when it is that app.
        if (payload.event === "pressed" && document.hasFocus()) void chooseFile();
        return;
      }
      if (action === "reset-session") {
        if (payload.event === "pressed" && (document.hasFocus() || hotkeyRecordingRef.current)) reset();
        return;
      }
      if (action === "paste-audio") {
        if (payload.event !== "pressed") return;
        const dictating = recordingModeRef.current === "dictation";
        if (hotkeyStopRequestedRef.current || stateRef.current === "saving") {
          if (dictating) recordingModeRef.current = "voice-prompt";
          return;
        }
        if (stateRef.current === "starting" || stateRef.current === "recording") return;
        // If transcription is still running, don't paste its text after the file.
        if (dictating) recordingModeRef.current = "manual";
        void pasteRecording();
        return;
      }
      if (action === 'niwa-agent' && niwaModeRef.current === 'realtime') {
        if (payload.event === 'pressed') setActiveSection('niwa');
        // NiwaAgent handles both edges directly so key release mutes capture immediately.
        return;
      }
      if (microphoneOwner.current === 'niwa') return;
      if (action !== "dictation" && action !== "voice-prompt" && action !== "niwa-agent") return;
      const mode = action === "niwa-agent" ? "niwa" : action;
      if (payload.event === "pressed") {
        if (hotkeyRecordingRef.current && recordingModeRef.current !== mode) return;
        if (action !== 'niwa-agent' && hotkeyModeRef.current === "press" && hotkeyRecordingRef.current && (stateRef.current === "starting" || stateRef.current === "recording")) {
          stopHotkeyRecording();
          return;
        }
        if (stateRef.current === "idle" || stateRef.current === "ready" || stateRef.current === "done" || stateRef.current === "error") {
          // A second press during microphone startup must not erase an earlier release.
          hotkeyStopRequestedRef.current = false;
          hotkeyRecordingRef.current = true;
          if (mode === 'niwa') setActiveSection('niwa');
          void startRecording(mode);
        }
        return;
      }
      if (payload.event === "released" && hotkeyRecordingRef.current && recordingModeRef.current === mode && (action === 'niwa-agent' || hotkeyModeRef.current === "hold")) {
        if (action === 'niwa-agent') {
          if (stateRef.current === 'starting') reset();
          else stopRecording();
        } else stopHotkeyRecording();
      }
    });
  }, []);

  useEffect(() => window.localflow.onEdgeAction(action => {
    if (action === 'transcribe') { setActiveSection('meetings'); return; }
    if (action === 'agent') { setActiveSection('niwa'); return; }
    if (stateRef.current === 'starting') { reset(); return; }
    if (stateRef.current === 'recording') { stopRecording(); return; }
    if (!['saving', 'processing'].includes(stateRef.current) && microphoneOwner.current !== 'niwa') void startRecording('dictation');
  }), []);

  const cleanupRecordingResources = () => {
    if (microphoneOwner.current === 'dictation') microphoneOwner.current = null;
    if (startedAtRef.current) setRecordingSeconds(Math.floor((Date.now() - startedAtRef.current) / 1000));
    startedAtRef.current = 0;
    hotkeyStopRequestedRef.current = false;
    setAudioStream(null);
  };

  const updateCleanupLevel = (level: CleanupLevel) => {
    window.localStorage.setItem(CLEANUP_LEVEL_STORAGE_KEY, level);
    setOptions(polishOptions(level));
  };

  const updateHotkeyMode = (mode: HotkeyMode) => {
    window.localStorage.setItem(HOTKEY_MODE_STORAGE_KEY, mode);
    setHotkeyMode(mode);
    setStatus(`${mode === "hold" ? "Hold" : "Press"} to speak selected`);
  };

  const transcribePath = async (path: string, name: string, kind: HistoryItem["kind"] = "recording") => {
    const previous = activeRequest.current;
    const requestId = crypto.randomUUID();
    activeRequest.current = requestId;
    setAudioPath(path);
    setAudioName(name);
    enter("processing");
    setError("");
    setResult(null);
    setExportedPath("");
    try {
      if (previous) await window.localflow.cancelTranscription();
      if (activeRequest.current !== requestId) return null;
      const data = await window.localflow.transcribeFile({ path, name, kind, options: optionsRef.current, requestId });
      if (activeRequest.current !== requestId) return null;
      activeRequest.current = null;
      setResult(data);
      // History keeps the recording in its own folder; "Transcribe again" uses it there.
      if (data.path) {
        if (lastRecordingRef.current === path) lastRecordingRef.current = data.path;
        setAudioPath(data.path);
      }
      if (data.duration !== undefined) setRecordingSeconds(data.duration);
      setStatus("Transcript ready");
      enter("done");
      return data;
    } catch (transcriptionError) {
      if (activeRequest.current !== requestId) return null;
      activeRequest.current = null;
      const message = transcriptionError instanceof Error ? transcriptionError.message : String(transcriptionError);
      setError(message);
      setStatus("Transcription failed");
      enter("error");
      return null;
    }
  };

  const chooseFile = async () => {
    if (mediaRecorderRef.current || hotkeyRecordingRef.current || stateRef.current === "starting") return;
    const generation = ++recordingGeneration.current;
    const selected = await window.localflow.selectAudioFile();
    if (!selected || generation !== recordingGeneration.current) {
      return;
    }
    const name = selected.split(/[\\/]/).pop() || selected;
    await transcribePath(selected, name, "import");
  };

  const saveDroppedFile = async (file: File) => {
    if (mediaRecorderRef.current || hotkeyRecordingRef.current || stateRef.current === "starting") return;
    const generation = ++recordingGeneration.current;
    const buffer = await file.arrayBuffer();
    if (generation !== recordingGeneration.current) return;
    const extension = file.name.includes(".") ? `.${file.name.split(".").pop()}` : audioExtensionFromMime(file.type);
    const savedPath = await window.localflow.saveAudioBuffer({ buffer, extension });
    if (generation !== recordingGeneration.current) return;
    await transcribePath(savedPath, file.name, "import");
  };

  const onDrop = async (event: React.DragEvent<HTMLElement>) => {
    event.preventDefault();
    const file = event.dataTransfer.files?.[0];
    if (file) {
      await saveDroppedFile(file);
    }
  };

  const pasteRecording = async () => {
    const path = lastRecordingRef.current;
    if (!path) {
      setError("Record a voice prompt or dictate something first.");
      return;
    }
    try {
      await window.localflow.pasteAudio(path);
      if (path !== lastRecordingRef.current) return;
      setError("");
      setStatus("Audio on clipboard");
    } catch (error) {
      if (path === lastRecordingRef.current) setError(`Could not paste audio. ${String(error)}`);
    }
  };

  const startRecording = async (mode: RecordingMode = "manual") => {
    if (mediaRecorderRef.current || stateRef.current === "starting" || microphoneOwner.current === 'niwa') return;
    microphoneOwner.current = 'dictation';
    enter("starting");
    setStatus("Opening microphone");
    recordingModeRef.current = mode;
    const shareable = mode === "manual" || mode === "dictation" || mode === "voice-prompt";
    if (shareable) lastRecordingRef.current = "";
    const generation = ++recordingGeneration.current;
    try {
      setError("");
      setResult(null);
      setExportedPath("");
      setRecordingSeconds(0);
      const recorder = await createAudioRecording((stream) => {
        if (generation === recordingGeneration.current) setAudioStream(stream);
      }, shareable, (mode === "dictation" || mode === "voice-prompt") && (document.hidden || !document.hasFocus()));
      if (generation !== recordingGeneration.current) { recorder.stop(true); return; }
      mediaRecorderRef.current = recorder;
      startedAtRef.current = Date.now();
      enter("recording");
      setStatus("Recording");
      if (mode !== "manual" && hotkeyStopRequestedRef.current) stopRecording();
      const blob = await recorder.complete;
      if (generation !== recordingGeneration.current) return;
      mediaRecorderRef.current = null;
      cleanupRecordingResources();
      enter("saving");
      setStatus("Saving local recording");
      const savedPath = typeof blob === "string" ? blob : await window.localflow.saveAudioBuffer({
        buffer: await blob.arrayBuffer(), extension: audioExtensionFromMime(blob.type), microphone: shareable,
      });
      if (generation !== recordingGeneration.current) return;
      if (shareable) lastRecordingRef.current = savedPath;
      const name = `Recording ${new Date().toLocaleTimeString()}`;
      if (recordingModeRef.current === "voice-prompt") {
        setAudioPath(savedPath);
        setAudioName(name);
        setStatus("Audio recorded");
        await pasteRecording();
        if (generation === recordingGeneration.current) enter("ready");
        return;
      }
      const data = await transcribePath(savedPath, name, mode === "manual" || mode === "voice-prompt" ? "recording" : mode);
      if (generation !== recordingGeneration.current) return;
      const completedMode = recordingModeRef.current;
      if (completedMode === "dictation" && data) {
        const text = data.polishedText || data.rawText;
        if (text) {
          setPasteFailure('');
          try {
            const pasted = await window.localflow.pasteText(text);
            if (pasted && generation === recordingGeneration.current) setStatus("Pasted transcript");
          } catch (error) {
            if (generation === recordingGeneration.current) {
              setPasteFailure(error instanceof Error ? error.message : String(error));
              setStatus("Transcript ready");
            }
          }
          if (generation !== recordingGeneration.current) return;
        }
      } else if (completedMode === 'niwa' && data) {
        const text = data.polishedText || data.rawText;
        if (text) { setActiveSection('niwa'); await window.localflow.niwaSend(text); }
      } else if (completedMode === "notes" && data) {
        const text = (data.polishedText || data.rawText || "").trim();
        if (text) {
          setNotesCapture({ id: Date.now(), text });
          setActiveSection("notes");
          setStatus("Saving voice transcript to note");
        }
      }
    } catch (recordingError) {
      if (generation !== recordingGeneration.current) return;
      mediaRecorderRef.current = null;
      cleanupRecordingResources();
      const message = recordingError instanceof Error ? recordingError.message : String(recordingError);
      setError(`Microphone recording failed: ${message}`);
      setStatus("Recording failed");
      enter("error");
    } finally {
      if (generation === recordingGeneration.current) {
        hotkeyRecordingRef.current = false;
        recordingModeRef.current = "manual";
      }
    }
  };

  const stopRecording = () => {
    if (mediaRecorderRef.current) {
      setStatus("Stopping");
      mediaRecorderRef.current.stop();
    }
    mediaRecorderRef.current = null;
  };

  const stopHotkeyRecording = () => {
    // Remember release through microphone startup and the final dataavailable event.
    hotkeyStopRequestedRef.current = true;
    if (mediaRecorderRef.current) stopRecording();
  };

  useEffect(() => {
    return window.localflow.onRecordingOverlayStop(() => {
      if (stateRef.current === "starting") { reset(); return; }
      if (stateRef.current !== "recording") return;
      hotkeyRecordingRef.current = false;
      stopRecording();
    });
  }, []);

  const runTranscription = async () => {
    if (!audioPath) {
      setStatus("Record or import audio first");
      return;
    }
    await transcribePath(audioPath, audioName);
  };

  const copyText = async (text?: string) => {
    if (!text) return;
    try {
      await window.localflow.copyText(text);
      setStatus("Copied");
    } catch (copyError) {
      setError(copyError instanceof Error ? copyError.message : String(copyError));
      setStatus("Copy failed");
    }
  };

  const exportText = async (text?: string, defaultName = "localflow-transcript.txt") => {
    if (!text) {
      return;
    }
    try {
      const saved = await window.localflow.exportText({ text, defaultName });
      if (saved) {
        setExportedPath(saved);
        setStatus("Exported");
      }
    } catch (exportError) {
      setError(exportError instanceof Error ? exportError.message : String(exportError));
      setStatus("Export failed");
    }
  };

  const reset = () => {
    recordingGeneration.current += 1;
    lastRecordingRef.current = "";
    recordingModeRef.current = "manual";
    mediaRecorderRef.current?.stop(true);
    mediaRecorderRef.current = null;
    if (activeRequest.current) void window.localflow.cancelTranscription();
    activeRequest.current = null;
    hotkeyRecordingRef.current = false;
    cleanupRecordingResources();
    enter("idle");
    setAudioPath("");
    setAudioName("New transcription");
    setResult(null);
    setExportedPath("");
    setError("");
    setRecordingSeconds(0);
    setStatus("Ready");
  };

  const openSession = async (id: string) => {
    if (stateRef.current === "recording" || activeRequest.current) return;
    try {
      const session = await window.localflow.historyCall("read", { id });
      setAudioPath(session.available ? session.path : ""); setAudioName(session.name); setResult(session.result);
      setRecordingSeconds(session.duration); enter("done"); setStatus("Transcript ready");
      setError(""); setActiveSection("transcribe");
    } catch (openError) { setError(openError instanceof Error ? openError.message : String(openError)); }
  };

  const audioOnly = recordingModeRef.current === "voice-prompt";
  const isBusy = niwaMicrophone || state === "starting" || state === "processing" || state === "saving" || switchingModel || switchingLanguage || switchingVoiceOutput;
  const activeNavItem = navItems.find((item) => item.id === activeSection) || navItems[0];
  const pageTitle = activeSection==='scrub'?'Scrub board':activeNavItem.label;

  const switchWhisperModel = async (model: WhisperModelId) => {
    if (model === config.whisperModel || state === "recording" || switchingModel) {
      return;
    }
    setSwitchingModel(true);
    setError("");
    setStatus(`Loading STT model ${model}`);
    try {
      const nextConfig = await window.localflow.setWhisperModel(model);
      if (!nextConfig) { setStatus("Model download cancelled"); return; }
      setConfig((current) => ({ ...current, ...nextConfig }));
      setStatus(`${model} ready`);
    } catch (modelError) {
      const message = modelError instanceof Error ? modelError.message : String(modelError);
      setError(message);
      setStatus("Model switch failed");
    } finally {
      setSwitchingModel(false);
    }
  };

  const switchWhisperLanguage = async (language: TranscriptionLanguage) => {
    if (language === config.language || state === "recording" || switchingLanguage) return;
    const option = transcriptionLanguageOptions.find((candidate) => candidate.id === language);
    setSwitchingLanguage(true);
    setError("");
    setStatus(`Selecting ${option?.label || language}`);
    try {
      const nextConfig = await window.localflow.setWhisperLanguage(language);
      setConfig((current) => ({ ...current, ...nextConfig }));
      setStatus(`${option?.label || language} transcription ready`);
    } catch (languageError) {
      setError(languageError instanceof Error ? languageError.message : String(languageError));
      setStatus("Language switch failed");
    } finally {
      setSwitchingLanguage(false);
    }
  };

  const switchVoiceOutputModel = async (model: VoiceOutputModel) => {
    if (model === voiceOutputConfig.model || switchingVoiceOutput) return;
    const option = voiceOutputConfig.options.find((candidate) => candidate.id === model);
    if (!option || (!option.available && model === "xvasynth")) return;
    setSwitchingVoiceOutput(true);
    setVoiceOutputError("");
    setStatus(`Selecting ${option.label}`);
    try {
      const nextConfig = await window.localflow.setVoiceOutputModel(model);
      setVoiceOutputConfig(nextConfig);
      setStatus(`${option.label} selected for Stormy voice output`);
    } catch (voiceError) {
      const message = voiceError instanceof Error ? voiceError.message : String(voiceError);
      setVoiceOutputError(message);
      setStatus("Voice output switch failed");
    } finally {
      setSwitchingVoiceOutput(false);
    }
  };

  const connectCleanupWithCodex = () => {
    setCleanupAuthError("");
    void window.localflow.connectCleanupWithCodex().catch((authError) => {
      setCleanupAuthError(authError instanceof Error ? authError.message : String(authError));
    });
  };

  const connectCleanupWithApiKey = () => {
    const apiKey = openAiApiKey.trim();
    setCleanupAuthError("");
    setOpenAiApiKey("");
    void window.localflow.connectCleanupWithApiKey(apiKey).catch((authError) => {
      setCleanupAuthError(authError instanceof Error ? authError.message : String(authError));
    });
  };

  const disconnectCleanup = () => {
    setCleanupAuthError("");
    void window.localflow.disconnectCleanup()
      .then(setCleanupAuthStatus)
      .catch((authError) => setCleanupAuthError(authError instanceof Error ? authError.message : String(authError)));
  };

  const cancelCleanupConnection = () => {
    void window.localflow.cancelCleanupConnection().then(setCleanupAuthStatus);
  };

  const cleanupAccessLabel = cleanupAuthStatus.busy
    ? cleanupAuthStatus.stage === "device-code" ? "Connecting Codex" : "Checking API key"
    : cleanupAuthStatus.connected
      ? cleanupAuthStatus.mode === "api-key" ? "OpenAI API key" : "Codex account"
      : "Not connected";

  const renderUtilityView = () => {
    if (activeSection === 'niwa' || activeSection === 'brainstorm') return null;
    if (activeSection === 'account') return <section className="utilityPanel"><Suspense fallback={<p>Loading account…</p>}><AccountSettings call={window.localflow.accountCall} onState={window.localflow.onAccountState} onOpenNote={id => { setOpenMeetingNote({id,request:Date.now()}); setNotesOpened(true); setActiveSection('notes'); }} /></Suspense></section>;

    if (activeSection === "files") return <FilesPage disabled={isBusy || state === "recording"} exportedPath={exportedPath} onImport={() => { setActiveSection("transcribe"); void chooseFile(); }} onRecorder={() => setActiveSection("transcribe")}
      onTranscribe={item => { setActiveSection("transcribe"); void transcribePath(item.path, item.name, item.kind); }} />;
    if (activeSection === "history") return <HistoryPage disabled={isBusy || state === "recording"} onOpen={id => void openSession(id)} onStatus={setStatus}
      onNote={text => { setNotesCapture({ id: Date.now(), text }); setActiveSection("notes"); }} />;

    if (activeSection === "settings") {
      return (
        <section className="utilityPanel">
          <div className="settingsList" role="tabpanel" aria-label={settingsTabs.find(tab => tab.id === settingsTab)?.label}>
            {settingsTab === "general" && <>
            <AppearanceSettings />
            <div className="settingsGroup">
              <div className="settingsGroupHeading">
                <strong>Voice shortcuts</strong>
              </div>
              <ShortcutEditor rows={voiceShortcutRows} config={shortcutConfig} onChange={setShortcutConfig} onStatus={setStatus} showHint={false} />
              <div className="modelSwitch" role="group" aria-label="Recording mode for voice prompts and dictation">
                {hotkeyModeOptions.map((option) => (
                  <button
                    key={option.id}
                    className={hotkeyMode === option.id ? "active" : ""}
                    aria-pressed={hotkeyMode === option.id}
                    disabled={state === "recording"}
                    onClick={() => updateHotkeyMode(option.id)}
                  >
                    <strong>{option.label}</strong>
                    <span>{option.description}</span>
                  </button>
                ))}
              </div>
            </div>
            <EdgeSettings />
            <ShellSettings />
            <div className="settingsGroup settingsLink"><div className="settingsGroupHeading"><strong>Account, calendar and devices</strong><span>Google sign-in, meeting calendar and access from your other devices.</span></div><button onClick={() => setActiveSection('account')}>Open account<ChevronRight size={14} /></button></div>
            <div className="settingsGroup settingsLink"><div className="settingsGroupHeading"><strong>Shortcuts</strong><span>Dictation, Stormy, notes and text tools.</span></div><button onClick={() => setActiveSection('shortcuts')}>Open shortcuts<ChevronRight size={14} /></button></div>
            <div className="settingsGroup settingsLink"><div className="settingsGroupHeading"><strong>History</strong><span>Turn saving on or off and choose how long recordings are kept.</span></div><button onClick={() => setActiveSection('history')}>Open history<ChevronRight size={14} /></button></div>
            </>}
            {settingsTab === "dictation" && <>
            <InputSettings access={inputAccess} />
            <div className="settingsGroup">
              <div className="settingsGroupHeading">
                <strong>Transcription language</strong>
              </div>
              <div className="modelSwitch">
                {transcriptionLanguageOptions.map((option) => (
                  <button
                    key={option.id}
                    aria-pressed={config.language === option.id} className={config.language === option.id ? "active" : ""}
                    disabled={switchingLanguage || state === "recording" || (option.id === "sr-en" && config.whisperModel.startsWith("nemo-"))}
                    onClick={() => switchWhisperLanguage(option.id)}
                  >
                    <strong>{option.label}</strong>
                    <span>{option.description}</span>
                  </button>
                ))}
              </div>
            </div>

            <div className="settingsGroup">
              <div className="settingsGroupHeading">
                <strong>Shortcut recording mode</strong>
              </div>
              <div className="modelSwitch">
                {hotkeyModeOptions.map((option) => (
                  <button
                    key={option.id}
                    aria-pressed={hotkeyMode === option.id} className={hotkeyMode === option.id ? "active" : ""}
                    disabled={state === "recording"}
                    onClick={() => updateHotkeyMode(option.id)}
                  >
                    <strong>{option.label}</strong>
                    <span>{option.description}</span>
                  </button>
                ))}
              </div>
            </div>

            <div className="settingsGroup">
              <div className="settingsGroupHeading">
                <strong>Transcription model</strong>
              </div>
              <div className="modelSwitch">
                {whisperModelOptions.map((model) => (
                  <button
                    key={model.id}
                    aria-pressed={model.id === config.whisperModel} className={model.id === config.whisperModel ? "active" : ""}
                    disabled={switchingModel || state === "recording" || (config.language === "sr-en" && model.id.startsWith("nemo-"))}
                    onClick={() => switchWhisperModel(model.id)}
                    title={config.language === "sr-en" && model.id.startsWith("nemo-") ? "Select a different language mode first." : model.description}
                  >
                    <strong>{model.label}</strong>
                    <span>{model.description}</span>
                  </button>
                ))}
              </div>
              <div className="infoGrid settingsInfoGrid">
                <div>
                  <small>Model folder</small>
                  <strong>{config.whisperDownloadRoot || "LocalFlow application data"}</strong>
                </div>
                <div>
                  <small>Runs on</small>
                  <strong>{speechRuntime ? `${speechRuntime.device === "cuda" ? "NVIDIA GPU" : speechRuntime.device === "mps" ? "Apple GPU" : speechRuntime.device.toUpperCase()} · ${speechRuntime.model}` : speechNotice || "Shown after the model is loaded"}</strong>
                </div>
              </div>
            </div>

            {speechRuntime?.device === "cpu" && ["large-v3", "large-v3-turbo"].includes(speechRuntime.model) && <p role="status">This large model is running on the CPU and may be slow.</p>}
            <div className="settingsGroup">
              <div className="settingsGroupHeading">
                <strong>Cleanup & formatting</strong>
              </div>
              <div className="cleanupLevelGrid settingsCleanupGrid">
                {cleanupLevelOptions.map((level) => (
                  <button
                    key={level.id}
                    aria-pressed={options.cleanupLevel === level.id} className={options.cleanupLevel === level.id ? "active" : ""}
                    onClick={() => updateCleanupLevel(level.id)}
                    disabled={isBusy || state === "recording"}
                  >
                    <strong>{level.label}</strong>
                    <span>{level.description}</span>
                  </button>
                ))}
              </div>
            </div>

            </>}
            {settingsTab === "niwa" && <>
            <div className="settingsGroup cleanupAuthGroup">
              <div className="settingsGroupHeading">
                <strong>AI account</strong>
                <span>Used for text cleanup, Stormy and AI in Notes.</span>
              </div>
              <div className="cleanupAuthStatusRow">
                <span className={`cleanupAuthDot ${cleanupAuthStatus.connected ? "connected" : ""}`} />
                <div>
                  <strong>{cleanupAccessLabel}</strong>
                  <span>{cleanupAuthStatus.message}</span>
                </div>
                {cleanupAuthStatus.connected ? (
                  <button className="cleanupAuthDisconnect" onClick={disconnectCleanup} disabled={cleanupAuthStatus.busy}>
                    <LogOut size={14} /> Disconnect
                  </button>
                ) : cleanupAuthStatus.stage === "error" ? <button className="cleanupAuthDisconnect" onClick={() => readCleanupAuth()}>Check again</button> : null}
              </div>
              <div className="cleanupAuthMethods">
                <article className="cleanupAuthMethod">
                  <div className="cleanupAuthMethodHeading">
                    <span><Link2 size={16} /></span>
                    <div>
                      <strong>Connect with Codex</strong>
                      <small>Use your ChatGPT subscription in a secure browser flow.</small>
                    </div>
                  </div>
                  {cleanupAuthStatus.deviceCode ? (
                    <div className="cleanupDeviceCode">
                      <small>One-time code · copied</small>
                      <strong>{cleanupAuthStatus.deviceCode}</strong>
                      <button onClick={() => window.localflow.openCleanupAuthBrowser()}>Open browser again</button>
                    </div>
                  ) : null}
                  {cleanupAuthStatus.busy && cleanupAuthStatus.stage === "device-code" ? (
                    <button className="cleanupAuthButton secondary" onClick={cancelCleanupConnection}>
                      <X size={15} /> Cancel
                    </button>
                  ) : (
                    <button className="cleanupAuthButton" onClick={connectCleanupWithCodex} disabled={cleanupAuthStatus.busy}>
                      <Link2 size={15} /> {cleanupAuthStatus.connected ? "Reconnect Codex" : "Connect with Codex"}
                    </button>
                  )}
                </article>

                <article className="cleanupAuthMethod">
                  <div className="cleanupAuthMethodHeading">
                    <span><KeyRound size={16} /></span>
                    <div>
                      <strong>OpenAI API key</strong>
                      <small>Use API billing instead of a ChatGPT subscription.</small>
                    </div>
                  </div>
                  <label className="cleanupApiKeyField">
                    <span>API key</span>
                    <input
                      type="password"
                      autoComplete="off"
                      spellCheck={false}
                      placeholder="sk-…"
                      value={openAiApiKey}
                      onChange={(event) => setOpenAiApiKey(event.target.value)}
                      onKeyDown={(event) => {
                        if (event.key === "Enter" && openAiApiKey.trim() && !cleanupAuthStatus.busy) connectCleanupWithApiKey();
                      }}
                      disabled={cleanupAuthStatus.busy}
                    />
                  </label>
                  <button
                    className="cleanupAuthButton"
                    onClick={connectCleanupWithApiKey}
                    disabled={cleanupAuthStatus.busy || !openAiApiKey.trim()}
                  >
                    <KeyRound size={15} /> Connect API key
                  </button>
                  <small className="cleanupAuthPrivacy">LocalFlow does not store the key. It goes straight to the Codex credential store on this computer.</small>
                </article>
              </div>
              {cleanupAuthError ? <div className="errorBox">{cleanupAuthError}</div> : null}
            </div>

            <ModelSettings visible={activeSection === 'settings'} disabled={isBusy || state === 'recording'} onModel={cleanupModel => setConfig(current => ({ ...current, cleanupModel }))} />
            <div className="settingsGroup">
              <div className="settingsGroupHeading">
                <strong>Stormy voice output</strong>
              </div>
              <div className="modelSwitch voiceOutputSwitch">
                {voiceOutputConfig.options.map((option) => (
                  <button
                    key={option.id}
                    aria-pressed={voiceOutputConfig.model === option.id} className={voiceOutputConfig.model === option.id ? "active" : ""}
                    onClick={() => switchVoiceOutputModel(option.id)}
                    disabled={(!option.available && option.id === "xvasynth") || switchingVoiceOutput || niwaVoice}
                    title={option.detail}
                  >
                    <strong>{option.label}</strong>
                    <span>{option.description}</span>
                    <small>{option.available ? option.detail : `Not installed · ${option.detail}`}</small>
                  </button>
                ))}
              </div>
              {voiceOutputConfig.voiceRoot ? <div className="voiceOutputPath">Models: {voiceOutputConfig.voiceRoot}</div> : <div className="voiceOutputPath">Checking installed voices…</div>}
              {voiceOutputError ? <div className="errorBox">{voiceOutputError}</div> : null}
            </div>
            </>}
            {settingsTab === "niwa" && <Suspense fallback={<p>Loading…</p>}><NotesSettings part="ai" /></Suspense>}
            {settingsTab === "notes" && <><div ref={setNotesSettings} /><Suspense fallback={null}><NotesSettings part="pages" /></Suspense></>}
            {settingsTab === "connections" && <>
            <BrowserConnection disabled={isBusy || state === 'recording'} />
              <Suspense fallback={<p>Loading…</p>}><LocalAccess /></Suspense>
              <Suspense fallback={<p>Loading…</p>}><ServicesCard /></Suspense>
            </>}
          </div>
        </section>
      );
    }

    if (activeSection === "shortcuts") {
      return (
        <ShortcutsPage config={shortcutConfig} onChange={setShortcutConfig} onStatus={setStatus} />
      );
    }

    return <AboutPage version={APP_VERSION} onOpen={url => void window.localflow.openUrl(url).catch(openError => setError(String(openError)))} />;
  };

  const inSettings = activeSection === 'settings' || ownPages.has(activeSection), settingsPage = activeSection === 'settings' ? settingsTab : activeSection;
  const openSettings = (id: string) => { if (ownPages.has(id)) setActiveSection(id as NavSection); else { setSettingsTab(id as SettingsTab); setActiveSection('settings'); } };
  const settingsHeader = () => <header className="settingsFrame"><h2>Settings</h2>
    <div className="settingsTabs" role="tablist" aria-label="Settings sections" onKeyDown={event => {
      const step = event.key === "ArrowRight" ? 1 : event.key === "ArrowLeft" ? -1 : 0; if (!step) return;
      const next = settingsPages[(settingsPages.findIndex(tab => tab.id === settingsPage) + step + settingsPages.length) % settingsPages.length].id, list = event.currentTarget;
      event.preventDefault(); openSettings(next); requestAnimationFrame(() => list.querySelector<HTMLElement>(`[data-tab="${next}"]`)?.focus());
    }}>{settingsPages.map(tab => <button key={tab.id} role="tab" data-tab={tab.id} aria-selected={settingsPage === tab.id} tabIndex={settingsPage === tab.id ? 0 : -1} onClick={() => openSettings(tab.id)}>{tab.label}</button>)}</div>
  </header>;

  const renderNavItem = (item: typeof navItems[number]) => {
    const Icon = item.icon;
    const active = item.id === activeSection || item.id === 'settings' && inSettings;
    return <button className={`navItem ${active ? "active" : ""}`} key={item.id} data-section={item.id}
      onClick={(event) => { setActiveSection(item.id); event.currentTarget.closest<HTMLElement>("[popover]")?.hidePopover(); }} aria-current={active ? "page" : undefined} aria-label={item.label} title={item.label}>
      <Icon size={17} /><span>{item.label}</span>
    </button>;
  };

  return <main className="appShell" data-mac={isMac || undefined} data-sidebar-collapsed={!sidebar.open || undefined}>
      <RecordingOverlay startedAt={state === 'recording' ? startedAtRef.current : 0} seconds={recordingSeconds} section={activeSection}
        recording={state === 'recording'} starting={state === 'starting'}
        audioOnly={audioOnly}
        agentListening={niwaListening || (state === 'recording' && recordingModeRef.current === 'niwa')}
        recordingTarget={recordingModeRef.current === 'niwa' ? 'agent' : 'microphone'} />
      {!isMac && <WindowControls />}
      <InputNotice access={inputAccess} failure={pasteFailure} clear={() => setPasteFailure('')}
        hidden={Boolean(error || agentNotice) || (!pasteFailure && activeSection === 'settings' && settingsTab === 'dictation')} />
      {error && activeSection !== "transcribe" && <div className="appNotice" role="alert"><p>{error}</p><button aria-label="Dismiss message" title="Dismiss" onClick={() => setError("")}><X size={14} /></button></div>}
      {agentNotice && !error && <div className="appNotice" role="status"><p>The agent “{agentNotice}” needs your answer.</p><button className="appNoticeAction" onClick={() => { setAgentNotice(''); window.dispatchEvent(new CustomEvent('localflow-ask', { detail: { view: 'agents' } })); }}>Open</button><button aria-label="Dismiss message" title="Dismiss" onClick={() => setAgentNotice('')}><X size={14} /></button></div>}
      <WindowNavigation open={sidebar.open} toggle={sidebar.toggle} move={moveInHistory} canGoBack={navigation.position > 0 || activeSection === 'notes' && notesHistory.back} canGoForward={navigation.position < navigation.sections.length - 1 || activeSection === 'notes' && notesHistory.forward} />
      {!sidebar.open && <div className="sidebarEdge" ref={sidebar.edge} />}
      <aside className="sidebar" id="workspace-sidebar" ref={sidebarPane} data-peek={sidebar.peek || undefined} inert={!sidebar.open && !sidebar.peek}>
        <PanelResize label="Resize folders" property="--sidebar-width" edge="right" min={180} max={480} fraction={0.35} />
        <div className="brand">
          <img className="brandLogo" src="./localflow-logo.png" width="28" height="28" alt="" aria-hidden="true" />
          <strong>LocalFlow</strong>
        </div>
        <nav className="navList" aria-label="Workspace">{["brainstorm", "notes", "niwa", "meetings"].map(id => renderNavItem(navItems.find(item => item.id === id)!))}</nav>
        <div className="sidebarNotes" ref={setNotesSidebar} />
        <div className="sidebarBottom">
          <ProfileMenu version={APP_VERSION} onAccount={() => setActiveSection('account')}>{navItems.filter(item => ["transcribe", "files", "history"].includes(item.id)).map(renderNavItem)}
            <TextTools shortcut={shortcutConfig?.["select-copy"]?.label} boardOpen={activeSection === "scrub"} onBoard={text=>{setScrubCapture(text?{id:crypto.randomUUID(),text}:null);setActiveSection('scrub');}} />
            {renderNavItem(navItems.find(item => item.id === "settings")!)}</ProfileMenu>
        </div>
      </aside>
      <section className="workspace" data-page={activeSection} data-settings={inSettings || undefined} data-ask={askLayout || undefined} ref={workspacePane}>
        <header className="workspaceHeader" ref={setNotesHeader} onPointerDown={startWindowDrag} onDoubleClick={event => { if (!(event.target as HTMLElement).closest('button,input,a,[role=tab]')) void windowControl('maximize'); }}>{activeSection !== 'notes' && activeSection !== 'niwa' && activeSection !== 'meetings' && <strong>{inSettings ? 'Settings' : pageTitle}</strong>}</header>
        <NiwaAgent connected={cleanupAuthStatus.connected} header={notesHeader} garden={activeSection === 'brainstorm'} openNote={id => { setOpenMeetingNote({ id, request: Date.now() }); setNotesOpened(true); setActiveSection('notes'); }} sidebar={notesSidebar} visible={activeSection === 'niwa'} onOpen={() => setActiveSection('niwa')} shortcutLabel={shortcutConfig?.['niwa-agent']?.label || (isMac ? 'Ctrl + Option' : 'Ctrl + Caps Lock')}
          recording={state === 'recording' && recordingModeRef.current === 'niwa'}
          microphoneBusy={state === 'recording' || state === 'starting'}
          claimMicrophone={() => {
            if (microphoneOwner.current === 'dictation') return false;
            microphoneOwner.current = 'niwa'; setNiwaMicrophone(true); return true;
          }}
          releaseMicrophone={() => {
            if (microphoneOwner.current === 'niwa') { microphoneOwner.current = null; setNiwaMicrophone(false); }
          }}
          onVoiceActive={setNiwaVoice}
          onListening={setNiwaListening}
          onMode={mode => { niwaModeRef.current = mode; }}
          onLocalRecord={() => state === 'recording' && recordingModeRef.current === 'niwa' ? stopRecording() : void startRecording('niwa')} />
        {(notesOpened || activeSection === 'notes' || notesCapture || activeSection === 'settings' && settingsTab === 'notes') && <Suspense fallback={null}><NotesPage sidebar={notesSidebar} header={notesHeader}
          ask={<button className="askToggle" aria-label="Ask AI" aria-pressed={askOpen} title={`Ask AI (${isMac ? '⌘J' : 'Ctrl+J'})`} onClick={() => setAskOpen(!askOpen)}><Sparkles size={16} /></button>} visible={activeSection === "notes"} settingsPane={notesSettings} onOpen={() => setActiveSection("notes")}
          openRequest={openMeetingNote} onOpenRequestHandled={() => setOpenMeetingNote(null)}
          capture={notesCapture} onCaptureHandled={() => setNotesCapture(null)} onStatus={setStatus}
          recording={state === "recording" && recordingModeRef.current === "notes"}
          recordDisabled={isBusy || (state === "recording" && recordingModeRef.current !== "notes")}
          onToggleRecording={() => state === "recording" && recordingModeRef.current === "notes" ? stopRecording() : void startRecording("notes")}
        /></Suspense>}
        <AskPanel open={askOpen} visible={activeSection === 'notes'} close={() => setAskOpen(false)} request={askRequest} onLayout={setAskLayout} onSettings={tab => { setSettingsTab(tab); setActiveSection('settings'); }} />
        {inSettings && settingsHeader()}
        {activeSection === 'phone' ? <Suspense fallback={null}><PhonePage /></Suspense> : activeSection === 'scrub' ? <Suspense fallback={null}><ScrubBoard capture={scrubCapture}/></Suspense> : activeSection === 'meetings' ? <Suspense fallback={<div className="meetingEmpty">Loading meetings…</div>}><MeetingsPage onAccount={() => setActiveSection('account')} /></Suspense> : activeSection === "transcribe" ? <TranscribePage
          result={result} name={audioName} state={state} status={status} error={error}
          audioOnly={audioOnly}
          seconds={recordingSeconds} startedAt={state === 'recording' ? startedAtRef.current : 0} stream={audioStream} visible={windowVisible} busy={isBusy} hasAudio={Boolean(audioPath)}
          model={config.whisperModel} language={config.language as TranscriptionLanguage} cleanup={options.cleanupLevel}
          shortcut={audioOnly ? shortcutConfig?.["voice-prompt"]?.label || "Ctrl + F8" : shortcutConfig?.dictation?.label || "Ctrl + Shift"}
          hold={hotkeyMode === "hold"}
          onLanguage={language => void switchWhisperLanguage(language)} onCleanup={updateCleanupLevel}
          onRecord={() => void startRecording()} onStop={stopRecording} onReset={reset} onImport={() => void chooseFile()} onRetry={() => void runTranscription()}
          onCopy={text => void copyText(text)} onExport={(text, name) => void exportText(text, name)}
          onSaveNote={() => { const text = (options.cleanupLevel !== "none" && result?.polishedText) || result?.rawText; if (text) { setNotesCapture({ id: Date.now(), text }); setActiveSection("notes"); } }}
          onHistory={() => setActiveSection("history")} onOpenSession={id => void openSession(id)} onDrop={onDrop}
        /> : activeSection === "notes" ? null : renderUtilityView()}
      </section>
    </main>;
}
