import { Type } from 'typebox';
import { Value } from 'typebox/value';

const upTo = (max, sentence) => Type.Refine(Type.String(), value => value.length <= max, () => sentence);
const oneOf = values => Type.Union(values.map(value => Type.Literal(value)));
const id = Type.String({ pattern: '^[\\w-]{1,100}$' }), ids = Type.Array(id, { maxItems: 600 });
const place = { x: Type.Number({ minimum: -100000, maximum: 100000 }), y: Type.Number({ minimum: -100000, maximum: 100000 }) };
const title = upTo(300, 'A title can be up to 300 characters long.');
const request = Type.Optional(upTo(2000, 'Keep the request under 2,000 characters.'));
const verb = oneOf(['further', 'challenge', 'turn', 'question', 'combine', 'ask']);
const thought = Type.Refine(Type.Object({
  id, text: upTo(4000, 'A thought holds up to 4,000 characters. Split this one in two.'), ...place,
  kind: oneOf(['thought', 'moss', 'leaf']), by: oneOf(['me', 'niwa']), createdAt: Type.Number({ minimum: 0 }),
  parents: Type.Optional(ids), verb: Type.Optional(verb), strong: Type.Optional(Type.Boolean()),
  image: Type.Optional(Type.Refine(Type.String(), value => value.length <= 4000 && value.startsWith('localflow-asset://') && URL.canParse(value), () => 'Add the picture from a file first.')),
  link: Type.Optional(Type.Refine(Type.String(), value => value.length <= 4000 && /^https?:\/\//i.test(value) && URL.canParse(value), () => 'Use a web address that starts with http:// or https://.')),
  source: Type.Optional(Type.Object({ noteId: id, label: title })),
}), value => Boolean(value.text?.trim?.() || value.image), () => 'A thought needs some words or a picture.');
const op = Type.Union([
  Type.Object({ type: Type.Literal('put'), thought }),
  Type.Object({ type: Type.Literal('remove'), ids }),
  Type.Object({ type: Type.Literal('move'), moves: Type.Array(Type.Object({ id, ...place }), { maxItems: 600 }) }),
  Type.Object({ type: Type.Literal('title'), title }),
]);

export const inputs = {
  list: Type.Object({}), open: Type.Object({ id }), create: Type.Object({ id: Type.Optional(Type.String({ pattern: '^[\\w-]{8,100}$' })), title: Type.Optional(title) }), remove: Type.Object({ id }), restore: Type.Object({ id }),
  edit: Type.Object({ id, origin: Type.Optional(Type.String({ maxLength: 100 })), ops: Type.Array(op, { minItems: 1, maxItems: 200 }) }),
  grow: Type.Object({ id, ids, verb, text: request }), gather: Type.Object({ id }), read: Type.Object({ id }),
  echoes: Type.Union([Type.Object({ id, thoughtId: id }), Type.Object({ text: upTo(4000, 'Search with up to 4,000 characters.') })]),
  write: Type.Object({ id, ids: Type.Optional(ids), text: request }),
};

/** A checked copy without unknown fields, or an error with a sentence for the owner. */
export function checked(schema, value) {
  const input = Value.Clean(schema, structuredClone(value ?? {}));
  if (Value.Check(schema, input)) return input;
  throw new Error(Value.Errors(schema, input).find(error => error.keyword === '~refine')?.message || 'The garden could not read this change. Try again.');
}
