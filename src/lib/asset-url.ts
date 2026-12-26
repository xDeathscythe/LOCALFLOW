// Tauri serves custom schemes as http://<scheme>.localhost on Windows and as <scheme>://localhost on macOS.
const ASSET_ORIGIN = Reflect.get(window, '__LOCALFLOW_ASSET_ORIGIN') as string | undefined || (navigator.platform.startsWith('Mac') ? 'localflow-asset://localhost/' : 'http://localflow-asset.localhost/');
export function assetUrl(value?: string) {
  if (!value?.startsWith('localflow-asset://')) return value;
  return ASSET_ORIGIN + value.slice('localflow-asset://'.length);
}
