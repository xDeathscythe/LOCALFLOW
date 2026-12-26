// Scripts that run sentences together. Everything else, Thai and Khmer included, separates phrases with a space.
const TOGETHER = /[\p{Script=Han}\p{Script=Hiragana}\p{Script=Katakana}\p{Script=Bopomofo}\u3000-\u303f\uff00-\uffef]/u;
const OPENS = /(?:^|[\s\p{Ps}\p{Pi}])["'\p{Ps}\p{Pi}]*$/u, CLOSES = /^["']*(?:$|[\s\p{Pe}\p{Pf}.,;:!?…،؛؟])/u;

const touch = (left: string, right: string) => !left || !right || OPENS.test(left) || CLOSES.test(right) || TOGETHER.test([...left].at(-1)!) || TOGETHER.test([...right][0]);
/** `text` with the spaces it needs between what stands before and after it. */
export const joinWords = (before: string, text: string, after: string) => `${touch(before, text) ? '' : ' '}${text}${touch(text, after) ? '' : ' '}`;
