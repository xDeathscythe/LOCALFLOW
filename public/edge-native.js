(() => {
const { invoke } = window.__TAURI__.core;
const { listen } = window.__TAURI__.event;
const call = (method, value) => invoke('native_call', { method, args:[value] });
let hovered = false;
window.edge = {
  hover: value => { const next = value !== null; if (next === hovered) return; hovered = next; void call('edge-hover', value); },
  action: value => { void call('edge-action', value); },
  meeting: value => call('edge-meeting-action', value),
  // Only Windows clips the window to the shape.
  region: value => navigator.platform.startsWith('Mac') ? undefined : call('edge-region', value),
  // macOS reports the pointer natively: [x, y] in the page, or null when it leaves.
  onPointer: callback => { void listen('edge-pointer', event => callback(event.payload)); },
  // Loudness of the microphone and the call while a meeting is recorded.
  onLevel: callback => { void listen('meeting-level', event => callback(event.payload)); },
  onState: callback => { void listen('edge-state', event => callback(event.payload)).then(() => call('edge-ready', null)); },
};
})();
