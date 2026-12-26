import { requireOptionalNativeModule } from 'expo';

export type Command = { action: string; id?: string; name?: string; text?: string };
export const system = requireOptionalNativeModule<{
  publishWidgets(snapshot: string): Promise<void>;
  publishSearch(pages: { id: string; label: string }[]): Promise<void>;
  takeActions(): Promise<Command[]>;
  addListener(event: 'onAction', listener: () => void): { remove(): void };
  readImage(uri: string): Promise<string[] | undefined>;
}>('LocalFlowSystem');
