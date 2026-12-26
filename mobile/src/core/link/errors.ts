/** `offline`: nobody answered, try later. `unpaired`: pair again. Any other code is the computer's own answer. */
export class LinkError extends Error {
  readonly code: string;
  constructor(code: string, message: string) { super(message); this.name = 'LinkError'; this.code = code; }
}
export const offline = (): LinkError => new LinkError('offline', 'The computer is not reachable. Turn it on and open LocalFlow there.');
export const isOffline = (error: unknown): boolean => error instanceof LinkError && ['offline', 'unpaired', 'busy'].includes(error.code);
export const sentence = (error: unknown): string => error instanceof Error ? error.message : 'Something went wrong. Try again.';
