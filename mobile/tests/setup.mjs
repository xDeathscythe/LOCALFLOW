// Lets plain Node run the core: resolves the `@/` and `~/` aliases and imports without an extension.
import { existsSync } from 'node:fs';
import { registerHooks } from 'node:module';
import { fileURLToPath } from 'node:url';

const mobile = new URL('../', import.meta.url), root = new URL('../../', import.meta.url);
registerHooks({
  resolve(specifier, context, next) {
    const base = specifier.startsWith('@/') ? new URL(`src/${specifier.slice(2)}`, mobile) : specifier.startsWith('~/') ? new URL(specifier.slice(2), root)
      : specifier.startsWith('.') && context.parentURL ? new URL(specifier, context.parentURL) : null;
    if (!base) return next(specifier, context);
    const found = ['', '.ts', '/index.ts'].map(end => new URL(base.href + end)).find(url => existsSync(url) && /\.\w+$/.test(url.pathname));
    if (!found) return next(specifier, context);
    // package.json of an Expo app has no "type", and Node would first try CommonJS.
    return { url: found.href, format: fileURLToPath(found).endsWith('.ts') ? 'module-typescript' : undefined, shortCircuit: true };
  },
});
