// Code blocks: the own grammars of code-grammars.ts colour their languages, every language has a grammar,
// and the own TOML formatter keeps strings and comments while tidying the rest.
//   node --experimental-strip-types tests/code-blocks.test.ts
import assert from 'node:assert/strict';
import { all, createLowlight } from 'lowlight';
import { ownGrammars } from '../src/components/notes/blocks/code-grammars.ts';
import { codeLanguages, formatters, grammarOf } from '../src/components/notes/blocks/code-languages.ts';
import { formatToml } from '../src/components/notes/blocks/toml-format.ts';

const low = createLowlight({ ...all, ...ownGrammars });
// Every language that can be chosen has a grammar of its own, except plain text and Mermaid (drawn as a diagram).
for (const [name, grammar] of Object.entries(codeLanguages)) if (grammar) assert(low.registered(grammar), `${name} has the grammar ${grammar}`);
for (const name of ['ABAP', 'Agda', 'Dhall', 'Idris', 'PureScript', 'Racket', 'HCL', 'Solidity', 'Zig']) assert.equal(grammarOf(name.toLowerCase()), name.toLowerCase(), `${name} uses its own grammar`);

const scopes = (grammar: string, code: string) => { const found = new Map<string, string[]>(); const visit = (nodes: { type: string; value?: string; properties?: { className?: string[] }; children?: unknown[] }[], names: string[]) => { for (const node of nodes) { if (node.type === 'text') { for (const name of names) found.set(name, [...(found.get(name) || []), node.value!]); } else visit((node.children || []) as never, [...names, ...(node.properties?.className || [])]); } }; visit(low.highlight(grammar, code).children as never, []); return found; };
const has = (grammar: string, code: string, scope: string, text: string) => assert(scopes(grammar, code).get(`hljs-${scope}`)?.some(value => value.includes(text)), `${grammar}: "${text}" is ${scope} in ${JSON.stringify([...scopes(grammar, code)])}`);
has('abap', 'DATA lv_x TYPE string. " note\n* whole line\nWRITE \'hi\'.', 'keyword', 'DATA'); has('abap', 'DATA x TYPE i. " note', 'comment', 'note'); has('abap', 'START-OF-SELECTION.', 'keyword', 'START-OF-SELECTION');
has('agda', 'module M where\ndata Nat : Set where -- numbers', 'keyword', 'module'); has('agda', 'data Nat : Set where', 'type', 'Set'); has('agda', '{- a\n {- nested -} -}', 'comment', 'nested');
has('dhall', 'let x = 1 in { a = "s${x}" } -- c', 'keyword', 'let'); has('dhall', 'let t : Text = "x"', 'type', 'Text'); has('dhall', 'let f = ./file.dhall sha256:' + 'a'.repeat(64), 'meta', 'sha256');
has('idris', 'module Main\n||| docs\ntotal\nplus : Nat -> Nat', 'keyword', 'total'); has('idris', '||| docs', 'comment', 'docs');
has('purescript', 'module Main where\nimport Prelude\nmain :: Effect Unit', 'keyword', 'import'); has('purescript', 'main :: Effect Unit', 'type', 'Effect');
has('racket', '#lang racket\n(define (f x) (+ x 1)) ; one\n(f #t)', 'keyword', 'define'); has('racket', '#lang racket', 'meta', '#lang'); has('racket', '(f #t)', 'literal', '#t'); has('racket', '(f 1) ; one', 'comment', 'one');
has('hcl', 'resource "aws_instance" "web" {\n  ami = "${var.ami}" # c\n}', 'built_in', 'resource'); has('hcl', 'x = "${var.ami}"', 'subst', 'var.ami'); has('hcl', 'count = 2 // two', 'comment', 'two');
has('solidity', 'pragma solidity ^0.8.0;\ncontract Token { function transfer(address to) public {} }', 'keyword', 'contract'); has('solidity', 'contract Token {}', 'title', 'Token'); has('solidity', 'function f(uint256 a) {}', 'type', 'uint256');
has('zig', 'const std = @import("std");\npub fn main() void {}', 'built_in', '@import'); has('zig', 'pub fn main() void {}', 'title', 'main'); has('zig', 'var x: u8 = 0; // c', 'type', 'u8');

// Every language with a formatter can also be chosen.
for (const name of Object.keys(formatters)) assert(name in codeLanguages, `${name} can be chosen`);

assert.equal(formatToml('title="TOML"\n[owner]\nname  =  "Tom"   # who\n\n\n\n[database]\nports=[8000,8001,8002]\ninline={a=1,b="x , y"}\n[[products]]\nname="Hammer"'),
  'title = "TOML"\n\n[owner]\nname = "Tom" # who\n\n[database]\nports = [8000, 8001, 8002]\ninline = { a = 1, b = "x , y" }\n\n[[products]]\nname = "Hammer"');
assert.equal(formatToml('text = """\n  keep   this =  as is\n"""\nb=1'), 'text = """\n  keep   this =  as is\n"""\nb = 1', 'Multi-line strings stay as written.');
assert.equal(formatToml('a = [\n1,\n2,\n]\n[ server . main ]\nx=1'), 'a = [\n  1,\n  2,\n]\n\n[server.main]\nx = 1', 'Arrays over several lines are indented.');
assert.equal(formatToml("path='C:\\Users\\x'  # a = b"), "path = 'C:\\Users\\x' # a = b", 'Literal strings and comments stay.');
assert.throws(() => formatToml('a = "open'), /not closed/);
console.log('Code block grammars and the TOML formatter work.');
