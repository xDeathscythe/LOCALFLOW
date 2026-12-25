// The command search window (src-tauri/src/command_search.rs): the search of Notes above any app.
import ReactDOM from 'react-dom/client';
import { listen } from '@tauri-apps/api/event';
import './styles.css';
import './lib/desktop';
import { CommandSearch } from './components/CommandSearch';

document.documentElement.dataset.theme = Reflect.get(window, '__LOCALFLOW_THEME') || 'dark';
document.documentElement.dataset.platform = navigator.platform.startsWith('Mac') ? 'macos' : 'windows';
void listen<string>('appearance', ({ payload }) => { document.documentElement.dataset.theme = payload; });
ReactDOM.createRoot(document.getElementById('root') as HTMLElement).render(<CommandSearch />);
