// Runs the editor's own modules in plain Node, with one copy of Tiptap and a small document.
import { createRequire, registerHooks } from 'node:module';
import './setup.mjs';

const mobile = new URL('../package.json', import.meta.url).href, shared = new URL('../../src/', import.meta.url).href;
registerHooks({ resolve: (specifier, context, next) => next(specifier, context.parentURL?.startsWith(shared) && /^[^./~]/.test(specifier) && !specifier.includes(':') ? { ...context, parentURL: mobile } : context) });

const { parseHTML } = createRequire(new URL('../../package.json', import.meta.url))('linkedom');
const page = () => parseHTML('<!DOCTYPE html><html><head></head><body></body></html>');
const { window } = page(), { document } = window;
document.implementation ??= { createHTMLDocument: () => page().document };
document.compatMode ??= 'CSS1Compat';
Object.assign(globalThis, { window, document, DOMParser: window.DOMParser, HTMLElement: window.HTMLElement, Node: window.Node });
