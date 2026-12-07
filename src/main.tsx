import React from "react";
import ReactDOM from "react-dom/client";
import { App } from "./App";
import "./styles.css";
import { desktopReady } from './lib/desktop';

// The native initialization script sets the saved palette synchronously.
document.documentElement.dataset.theme = Reflect.get(window, '__LOCALFLOW_THEME') || 'dark';
ReactDOM.createRoot(document.getElementById("root") as HTMLElement).render(<App />);
let started = false;
const start = () => { if (!started) { started = true; void desktopReady().catch(console.error); } };
requestAnimationFrame(() => requestAnimationFrame(start));
// WKWebView paints no frames for a window that was never shown, so macOS also starts on a timer.
if (navigator.platform.startsWith('Mac')) setTimeout(start, 250);
