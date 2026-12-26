// Own highlight.js grammars for languages that highlight.js does not bring: ABAP, Agda, Dhall, Idris, PureScript,
// Racket, HCL, Solidity and Zig. Small on purpose: keywords, types, literals, strings, numbers and comments.
import type { HLJSApi, Language, LanguageFn } from 'highlight.js';

/** A keyword followed by a name: `function transfer`. */
const named = (keyword: RegExp, scope: string) => ({ begin: [keyword, /\s+/, /[A-Za-z_]\w*/], beginScope: { 1: 'keyword', 3: scope } });
const words = (text: string) => text.trim().split(/\s+/).join(' ');
/** `{- -}` and `--` comments of the Haskell family; `{-# … #-}` pragmas. */
const haskellish = (hljs: HLJSApi, keyword: string, type: string, literal = '', extra: Language['contains'] = []): Language => ({
  keywords: { keyword: words(keyword), type: words(type), literal: words(literal) },
  contains: [
    { scope: 'meta', begin: /\{-#/, end: /#-\}/ }, hljs.COMMENT(/\{-/, /-\}/, { contains: ['self'] }), hljs.COMMENT(/--(?![!#$%&*+./<=>?@\\^|~:-])/, /$/),
    hljs.QUOTE_STRING_MODE, { scope: 'string', begin: /'(?:\\.|[^'\\])'/ }, hljs.C_NUMBER_MODE,
    { scope: 'title.class', begin: new RegExp(`\\b(?!(?:${[...words(type).split(' '), ...words(literal).split(' ')].filter(Boolean).join('|')})\\b)[A-Z][\\w']*`), relevance: 0 }, { scope: 'operator', begin: /[→λ∀]|->|=>|::|<-/, relevance: 0 }, ...extra,
  ],
});

const abap: LanguageFn = hljs => ({
  name: 'ABAP', case_insensitive: true,
  keywords: { $pattern: '[\\w-]+',
    keyword: words(`report program data types type ref to value constants field-symbols parameters select-options tables class endclass definition implementation
      public private protected section method methods endmethod form endform perform using changing returning importing exporting exceptions raising raise
      if else elseif endif case when others endcase do enddo while endwhile loop at into endloop select from where endselect order by group up rows
      write call function endfunction try catch endtry cleanup assign append insert modify delete read table clear refresh free new and or not is initial
      bound assigned in between like begin end of start-of-selection end-of-selection initialization interface endinterface inheriting create final abstract
      check exit continue return message sort collect move concatenate split condense translate replace find occurrences with key binary search`),
    type: words('i int8 f p c n d t x string xstring decfloat16 decfloat34 abap_bool'),
    literal: words('abap_true abap_false space me super'),
  },
  contains: [hljs.COMMENT(/^\*/, /$/), hljs.COMMENT(/"/, /$/), { scope: 'string', begin: /'/, end: /'/, contains: [{ begin: /''/ }] }, { scope: 'string', begin: /`/, end: /`/ }, { scope: 'string', begin: /\|/, end: /\|/, contains: [{ scope: 'subst', begin: /\{/, end: /\}/ }] }, hljs.C_NUMBER_MODE],
});
const agda: LanguageFn = hljs => ({ name: 'Agda', ...haskellish(hljs, 'module where import open data record field constructor postulate let in with rewrite instance mutual abstract private infix infixl infixr syntax pattern primitive variable using hiding renaming to public forall eta-equality no-eta-equality coinductive inductive macro quote unquote tactic opaque unfolding', 'Set Prop') });
const idris: LanguageFn = hljs => ({ name: 'Idris', ...haskellish(hljs, 'module import data record where case of let in if then else do interface implementation total partial covering public export private namespace mutual parameters using auto implicit with rewrite impossible proof infix infixl infixr failing', 'Type Nat Int Integer Double String Char Bool List Maybe Either IO Vect', 'True False Nothing Just', [hljs.COMMENT(/\|\|\|/, /$/)]) });
const purescript: LanguageFn = hljs => ({ name: 'PureScript', ...haskellish(hljs, 'module import where data type newtype class instance derive foreign case of let in if then else do ado forall infix infixl infixr as hiding role nominal representational phantom', 'Int Number String Char Boolean Array Record Effect Aff Maybe Either Unit', 'true false') });
const dhall: LanguageFn = hljs => ({
  name: 'Dhall',
  keywords: { keyword: words('let in if then else merge toMap with forall assert as using missing showConstructor'), type: words('Bool Natural Integer Double Text List Optional Date Time TimeZone Bytes Type Kind Sort'), literal: words('True False None NaN Infinity'), built_in: words('Natural/fold Natural/build Natural/isZero Natural/even Natural/odd Natural/show List/build List/fold List/length List/head List/last List/indexed List/reverse Text/show Text/replace Double/show Integer/show Integer/toDouble') },
  contains: [hljs.COMMENT(/\{-/, /-\}/, { contains: ['self'] }), hljs.COMMENT(/--/, /$/), { scope: 'string', begin: /"/, end: /"/, contains: [hljs.BACKSLASH_ESCAPE, { scope: 'subst', begin: /\$\{/, end: /\}/ }] }, { scope: 'string', begin: /''/, end: /''(?!')/, contains: [{ scope: 'subst', begin: /\$\{/, end: /\}/ }] }, { scope: 'link', begin: /https?:\/\/\S+|(?:\.\.?|~)?\/[\w./-]+/ }, { scope: 'meta', begin: /sha256:[0-9a-f]{64}/ }, hljs.C_NUMBER_MODE, { scope: 'operator', begin: /[→λ∀⩓∧]|->|\\|::|===|\/\\|\/\/\\\\|\/\/|\+\+|#/, relevance: 0 }],
});
const racket: LanguageFn = hljs => ({
  name: 'Racket',
  keywords: { $pattern: '[^\\s()[\\]{}",\'`;#|\\\\]+', keyword: words('define define-values define-syntax define-syntax-rule define-struct lambda λ case-lambda let let* letrec let-values let*-values letrec-values if cond case else when unless begin begin0 and or not set! quote quasiquote unquote unquote-splicing syntax-rules syntax-case require provide module module+ module* struct match match-define for for/list for/vector for/hash for/fold for/sum for* do with-handlers parameterize raise error values call-with-values dynamic-wind delay force'), literal: words('#t #f #true #false null empty'), built_in: words('car cdr cons list list? null? pair? map filter foldl foldr apply append length reverse first rest second third assoc member display displayln printf format string-append number->string string->number vector hash hash-ref hash-set! add1 sub1 equal? eq? eqv? zero? void') },
  contains: [{ scope: 'meta', begin: /^#lang\b.*$/ }, hljs.COMMENT(/;/, /$/), hljs.COMMENT(/#\|/, /\|#/, { contains: ['self'] }), hljs.COMMENT(/#;/, /\s/), hljs.QUOTE_STRING_MODE, { scope: 'string', begin: /#\\(?:space|newline|tab|nul|[^\s()])/ }, { scope: 'symbol', begin: /'[^\s()[\]{}",'`;#|\\]+/ }, { scope: 'literal', begin: /#(?:t|f|true|false)\b/ }, { scope: 'number', begin: /[-+]?\b\d+(?:\.\d+)?(?:[eE][-+]?\d+)?(?:\/\d+)?\b/ }],
});
const hcl: LanguageFn = hljs => {
  const template = { scope: 'subst', begin: /\$\{|%\{/, end: /\}/ };
  return {
    name: 'HCL', aliases: ['terraform', 'tf'],
    keywords: { keyword: words('for in if else endif endfor'), literal: words('true false null'), built_in: words('resource data variable output module provider locals terraform backend required_providers dynamic content lifecycle count for_each depends_on source version') },
    contains: [hljs.HASH_COMMENT_MODE, hljs.C_LINE_COMMENT_MODE, hljs.C_BLOCK_COMMENT_MODE, { scope: 'string', begin: /<<-?\s*([A-Z_]+)\s*$/, end: /^\s*([A-Z_]+)\s*$/, contains: [template] }, { scope: 'string', begin: /"/, end: /"/, contains: [hljs.BACKSLASH_ESCAPE, template] }, hljs.C_NUMBER_MODE, { scope: 'attr', begin: /\b[A-Za-z_][\w-]*(?=\s*=(?!=))/, relevance: 0 }, { scope: 'title.function', begin: /\b[a-z_][\w]*(?=\()/, relevance: 0 }],
  };
};
const solidity: LanguageFn = hljs => ({
  name: 'Solidity', aliases: ['sol'],
  keywords: {
    keyword: words(`pragma solidity contract interface library abstract function modifier event emit error struct enum mapping public private internal external view pure payable
      returns return if else for while do break continue new delete memory storage calldata constant immutable override virtual import from as is using require assert revert
      try catch constructor fallback receive unchecked assembly let type indexed anonymous`),
    type: words('address bool string bytes byte int uint int8 int16 int32 int64 int128 int256 uint8 uint16 uint32 uint64 uint128 uint256 bytes1 bytes4 bytes8 bytes16 bytes20 bytes32 fixed ufixed'),
    literal: words('true false wei gwei ether seconds minutes hours days weeks'), built_in: words('msg block tx abi this super selfdestruct keccak256 sha256 ecrecover addmod mulmod gasleft blockhash'),
  },
  contains: [hljs.C_LINE_COMMENT_MODE, hljs.C_BLOCK_COMMENT_MODE, hljs.QUOTE_STRING_MODE, hljs.APOS_STRING_MODE, { scope: 'number', begin: /\b0x[0-9a-fA-F_]+\b|\b\d[\d_]*(?:\.\d+)?(?:e\d+)?\b/ }, named(/\b(?:contract|interface|library|struct|enum|event|error)/, 'title.class'), named(/\bfunction/, 'title.function')],
});
const zig: LanguageFn = hljs => ({
  name: 'Zig',
  keywords: {
    keyword: words(`const var fn pub return if else while for switch break continue defer errdefer try catch orelse unreachable struct enum union error comptime inline noinline
      export extern test async await suspend resume nosuspend usingnamespace threadlocal align packed and or allowzero volatile linksection callconv addrspace asm opaque`),
    type: words('u8 u16 u32 u64 u128 usize i8 i16 i32 i64 i128 isize f16 f32 f64 f80 f128 bool void type anyerror anyopaque anytype noreturn comptime_int comptime_float c_int c_uint c_long c_char'),
    literal: words('true false null undefined'),
  },
  contains: [hljs.C_LINE_COMMENT_MODE, { scope: 'string', begin: /\\\\/, end: /$/ }, { scope: 'string', begin: /"/, end: /"/, contains: [hljs.BACKSLASH_ESCAPE] }, { scope: 'string', begin: /'(?:\\.|[^'\\])'/ }, { scope: 'built_in', begin: /@[A-Za-z_]\w*/ }, { scope: 'number', begin: /\b0x[0-9a-fA-F_]+|\b0o[0-7_]+|\b0b[01_]+|\b\d[\d_]*(?:\.\d[\d_]*)?(?:[eE][-+]?\d+)?\b/ }, named(/\bfn/, 'title.function')],
});

export const ownGrammars: Record<string, LanguageFn> = { abap, agda, dhall, idris, purescript, racket, hcl, solidity, zig };
