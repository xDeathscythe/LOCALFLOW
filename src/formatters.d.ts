// The WebAssembly formatters are found through "exports", which the module resolution of tsconfig.json does not read.
declare module '@wasm-fmt/clang-format/vite' { export default function init(): Promise<unknown>; export function format(code: string, filename?: string, style?: string): string; }
declare module '@wasm-fmt/ruff_fmt/vite' { export default function init(): Promise<unknown>; export function format(code: string, path?: string | null, config?: object | null): string; }
declare module '@wasm-fmt/gofmt/vite' { export default function init(): Promise<unknown>; export function format(code: string, path?: string): string; }
declare module '@wasm-fmt/shfmt/vite' { export default function init(): Promise<unknown>; export function format(code: string, path?: string, options?: { indent?: number }): string; }
declare module '@wasm-fmt/zig_fmt/web' { export default function init(input: string): Promise<unknown>; export function format(code: string, filename?: string): string; }
declare module '@wasm-fmt/zig_fmt/zig_fmt.wasm?url' { const url: string; export default url; }
/** prettier 2, only for prettier-plugin-rust. */
declare module 'prettier2/standalone' { const prettier: { format(code: string, options: { parser: string; plugins: unknown[]; printWidth?: number }): string }; export default prettier; }
declare module 'prettier-plugin-rust' { const plugin: unknown; export = plugin; }
declare module '@prettier/plugin-php/standalone' { const plugin: object; export default plugin; }
