import React from "react";
import ReactDOM from "react-dom/client";
import { App } from "./App";
import "./styles.css";
import { desktopReady } from './lib/desktop';
import { listen } from '@tauri-apps/api/event';

// The native initialization script sets the saved palette synchronously.
document.documentElement.dataset.theme = Reflect.get(window, '__LOCALFLOW_THEME') || 'dark';
ReactDOM.createRoot(document.getElementById("root") as HTMLElement).render(<App />);
// "Follow the system" changes the theme when the system changes between light and dark (src-tauri/src/native.rs).
void listen<string>('appearance', ({ payload }) => { document.documentElement.dataset.theme = payload; }).catch(() => {});
let started = false;
const start = () => { if (!started) { started = true; void desktopReady().catch(console.error); } };
requestAnimationFrame(() => requestAnimationFrame(start));
// WKWebView paints no frames for a window that was never shown, so macOS also starts on a timer.
if (navigator.platform.startsWith('Mac')) setTimeout(start, 250);
