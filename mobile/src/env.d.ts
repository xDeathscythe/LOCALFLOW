/// <reference types="expo/types" />

declare module '~/host/notes/database-schema.mjs' {
  type View = import('./core/types').DatabaseView;
  export function cleanView(view: View, keep: (id: string) => boolean): View;
  type Metadata = Pick<import('./core/types').DatabaseResult['database'], 'id' | 'properties' | 'views'>;
  export function renameOption(database: Metadata, property: string, from: string, to: string): Metadata;
  export function renamePropertiesInFormulas(properties: import('~/src/lib/database').Property[], names: Map<string, string>): import('~/src/lib/database').Property[];
}
