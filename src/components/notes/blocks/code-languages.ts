// Shown name -> grammar of highlight.js, or of code-grammars.ts for the nine languages highlight.js does not bring.
export const codeLanguages: Record<string, string> = {
  'Plain text': '', ABAP: 'abap', Agda: 'agda', Arduino: 'arduino', Bash: 'bash', Basic: 'basic', BNF: 'bnf', C: 'c', 'C#': 'csharp', 'C++': 'cpp', Clojure: 'clojure', CoffeeScript: 'coffeescript', Coq: 'coq', CSS: 'css', Dart: 'dart', Dhall: 'dhall', Diff: 'diff', Docker: 'dockerfile', EBNF: 'ebnf', Elixir: 'elixir', Elm: 'elm', Erlang: 'erlang', 'F#': 'fsharp', Flow: 'javascript', Fortran: 'fortran', Gherkin: 'gherkin', GLSL: 'glsl', Go: 'go', GraphQL: 'graphql', Groovy: 'groovy', Haskell: 'haskell', HCL: 'hcl', HTML: 'xml', Idris: 'idris', INI: 'ini', Java: 'java', JavaScript: 'javascript', JSON: 'json', JSX: 'javascript', Julia: 'julia', Kotlin: 'kotlin', LaTeX: 'latex', Less: 'less', Lisp: 'lisp', LiveScript: 'livescript', 'LLVM IR': 'llvm', Lua: 'lua', Makefile: 'makefile', Markdown: 'markdown', Markup: 'xml', Mathematica: 'mathematica', MATLAB: 'matlab', Mermaid: '', Nix: 'nix', 'Objective-C': 'objectivec', OCaml: 'ocaml', Pascal: 'delphi', Perl: 'perl', PHP: 'php', PowerShell: 'powershell', Prolog: 'prolog', Protobuf: 'protobuf', PureScript: 'purescript', Python: 'python', R: 'r', Racket: 'racket', Reason: 'reasonml', Ruby: 'ruby', Rust: 'rust', Sass: 'scss', Scala: 'scala', Scheme: 'scheme', SCSS: 'scss', Shell: 'shell', Solidity: 'solidity', SQL: 'sql', Swift: 'swift', TOML: 'ini', TSX: 'typescript', TypeScript: 'typescript', 'VB.NET': 'vbnet', Verilog: 'verilog', VHDL: 'vhdl', 'Visual Basic': 'vbnet', WebAssembly: 'wasm', XML: 'xml', YAML: 'yaml', Zig: 'zig',
};
const slug = (name: string) => name.toLowerCase().replace(/\s+/g, '-');
export const languageId = (name: string) => name === 'Plain text' ? null : slug(name);
const byId = new Map<string, string>(Object.keys(codeLanguages).map(name => [slug(name), name]));
for (const [alias, name] of Object.entries({ js: 'JavaScript', ts: 'TypeScript', py: 'Python', sh: 'Bash', zsh: 'Bash', yml: 'YAML', md: 'Markdown', cs: 'C#', csharp: 'C#', cpp: 'C++', fsharp: 'F#', objectivec: 'Objective-C', dockerfile: 'Docker', plaintext: 'Plain text', text: 'Plain text', txt: 'Plain text', plain: 'Plain text', rb: 'Ruby', rs: 'Rust', golang: 'Go', tex: 'LaTeX', ps1: 'PowerShell', wasm: 'WebAssembly', vbnet: 'VB.NET', make: 'Makefile', svg: 'XML', kt: 'Kotlin', hs: 'Haskell', proto: 'Protobuf', sol: 'Solidity', tf: 'HCL', terraform: 'HCL', rkt: 'Racket', purs: 'PureScript', idr: 'Idris' })) byId.set(alias, name);
export const languageName = (id?: string | null) => !id ? 'Plain text' : byId.get(id.toLowerCase()) || id;
export const grammarOf = (id?: string | null) => { const name = languageName(id); return name in codeLanguages ? codeLanguages[name] : id?.toLowerCase() || ''; };
/** Languages that can be tidied, with the parser that does it. Every formatter runs on this computer and is loaded
 * only when its language is tidied for the first time (prettier, sql-formatter, xml-formatter and WebAssembly builds of
 * clang-format, Ruff, gofmt, shfmt and zig fmt; TOML is tidied by toml-format.ts). */
export const formatters: Record<string, string> = { JavaScript: 'babel', JSX: 'babel', Flow: 'babel-flow', TypeScript: 'typescript', TSX: 'typescript', JSON: 'json', CSS: 'css', Less: 'less', SCSS: 'scss', HTML: 'html', Markup: 'html', Markdown: 'markdown', YAML: 'yaml', GraphQL: 'graphql',
  PHP: 'php', SQL: 'sql', XML: 'xml', Python: 'python', Rust: 'rust', Go: 'go', TOML: 'toml', Shell: 'shell', Bash: 'shell', Zig: 'zig',
  C: 'clang:main.c', 'C++': 'clang:main.cpp', Arduino: 'clang:main.cpp', 'C#': 'clang:main.cs', Java: 'clang:main.java', 'Objective-C': 'clang:main.m', Protobuf: 'clang:main.proto', Verilog: 'clang:main.v' };
/** clang-format styles: the usual one of each language, 100 columns. */
const clangStyle = (file: string) => file.endsWith('.java') ? '{BasedOnStyle: Google, IndentWidth: 4, ContinuationIndentWidth: 8, ColumnLimit: 100}' : file.endsWith('.cs') ? '{BasedOnStyle: Microsoft, ColumnLimit: 100}' : '{BasedOnStyle: LLVM, ColumnLimit: 100}';
const prettierPlugins = (parser: string) => parser === 'typescript' ? [import('prettier/plugins/typescript'), import('prettier/plugins/estree')] : ['babel', 'babel-flow', 'json'].includes(parser) ? [import('prettier/plugins/babel'), import('prettier/plugins/estree')] : ['css', 'less', 'scss'].includes(parser) ? [import('prettier/plugins/postcss')] : parser === 'html' ? [import('prettier/plugins/html')] : parser === 'markdown' ? [import('prettier/plugins/markdown')] : parser === 'yaml' ? [import('prettier/plugins/yaml')] : parser === 'php' ? [import('@prettier/plugin-php/standalone')] : [import('prettier/plugins/graphql')];
async function tidy(code: string, parser: string): Promise<string> {
  if (parser.startsWith('clang:')) { const file = parser.slice(6), clang = await import('@wasm-fmt/clang-format/vite'); await clang.default(); return clang.format(code, file, clangStyle(file)); }
  switch (parser) {
    case 'sql': return (await import('sql-formatter')).format(code, { language: 'sql', keywordCase: 'upper', tabWidth: 2 });
    case 'xml': return (await import('xml-formatter')).default(code, { indentation: '  ', collapseContent: true, lineSeparator: '\n' });
    case 'toml': return (await import('./toml-format')).formatToml(code);
    case 'python': { const ruff = await import('@wasm-fmt/ruff_fmt/vite'); await ruff.default(); return ruff.format(code, 'main.py'); }
    case 'go': { const go = await import('@wasm-fmt/gofmt/vite'); await go.default(); return go.format(code); }
    case 'shell': { const sh = await import('@wasm-fmt/shfmt/vite'); await sh.default(); return sh.format(code, 'main.sh', { indent: 2 }); }
    // The Vite entry of zig_fmt 0.16 declares its init twice; the web entry gets the file itself.
    case 'zig': { const [zig, file] = await Promise.all([import('@wasm-fmt/zig_fmt/web'), import('@wasm-fmt/zig_fmt/zig_fmt.wasm?url')]); await zig.default(file.default); return zig.format(code, 'main.zig'); }
    // prettier-plugin-rust is written for prettier 2, which comes along under its own name.
    case 'rust': { const [prettier, rust] = await Promise.all([import('prettier2/standalone'), import('prettier-plugin-rust')]); return prettier.default.format(code, { parser: 'jinx-rust', plugins: [rust as never], printWidth: 100 }); }
  }
  // With phpVersion missing the PHP plugin looks for a composer.json on disk.
  const [prettier, plugins] = await Promise.all([import('prettier/standalone'), Promise.all(prettierPlugins(parser))]);
  return prettier.format(code, { parser, plugins: plugins.map(plugin => ('default' in plugin && plugin.default) || plugin) as unknown as never[], printWidth: 100, singleQuote: parser !== 'php', ...(parser === 'php' ? { phpVersion: '8.4' } : {}) } as never);
}
export async function formatCode(code: string, language: string) {
  const parser = formatters[language]; if (!parser) throw new Error(`${language} code cannot be tidied here.`);
  try { return (await tidy(code, parser)).replace(/\n+$/, ''); }
  catch (failure) { const text = failure instanceof Error ? failure.message : String(failure); throw new Error(`${language} could not be tidied: ${text.split('\n')[0].slice(0, 300)}`); }
}
