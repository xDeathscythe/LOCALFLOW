// A window with one page and its own tabs (src-tauri/src/notes_shell.rs). It saves by itself; the main window follows.
import { lazy, Suspense, useState } from 'react';
import ReactDOM from 'react-dom/client';
import { listen } from '@tauri-apps/api/event';
import './styles.css';
import './lib/desktop';
import { startWindowDrag } from './lib/desktop';
const NotesPage = lazy(() => import('./components/NotesPage').then(module => ({ default: module.NotesPage })));

document.documentElement.dataset.theme = Reflect.get(window, '__LOCALFLOW_THEME') || 'dark';
document.documentElement.dataset.platform = navigator.platform.startsWith('Mac') ? 'macos' : 'windows';
void listen<string>('appearance', ({ payload }) => { document.documentElement.dataset.theme = payload; });
const page = String(Reflect.get(window, '__LOCALFLOW_PAGE') || 'view:home'), nothing = () => {};
function PageWindow() {
  const [header, setHeader] = useState<HTMLElement | null>(null);
  return <main className="appShell notesWindow" data-mac={navigator.platform.startsWith('Mac') || undefined}><section className="workspace"><header className="workspaceHeader" ref={setHeader} onPointerDown={startWindowDrag}/>
    <Suspense fallback={null}><NotesPage sidebar={null} header={header} visible onOpen={nothing} capture={null} onCaptureHandled={nothing} onStatus={nothing} recording={false} recordDisabled onToggleRecording={nothing} standalone={page}/></Suspense></section></main>;
}
ReactDOM.createRoot(document.getElementById('root') as HTMLElement).render(<PageWindow />);
