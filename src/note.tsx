import ReactDOM from 'react-dom/client';
import './styles.css';
import './lib/desktop';
import { QuickNote } from './components/QuickNote';

// The native initialization script sets the saved palette synchronously.
document.documentElement.dataset.theme = Reflect.get(window, '__LOCALFLOW_THEME') || 'dark';
document.documentElement.dataset.platform = Reflect.get(window, '__LOCALFLOW_PLATFORM') || 'macos';
ReactDOM.createRoot(document.getElementById('root') as HTMLElement).render(<QuickNote />);
