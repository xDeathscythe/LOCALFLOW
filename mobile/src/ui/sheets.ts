import { createContext, type ReactNode, useContext } from 'react';
import { store } from './store';

export type SheetEntry = { key: number; node: ReactNode; /** Takes the height that is left below the status bar. */ tall?: boolean };
const sheets = store<SheetEntry[]>([]);
let next = 1;
export const useSheets = sheets.useValue;

/** Opens a sheet above everything. Call `useCloseSheet()` inside it to close it. */
export const openSheet = (node: ReactNode, { tall }: { tall?: boolean } = {}) => sheets.set([...sheets.get(), { key: next++, node, tall }]);
export const dropSheet = (key: number) => sheets.set(sheets.get().filter(sheet => sheet.key !== key));

export const CloseSheet = createContext<() => void>(() => undefined);
export const useCloseSheet = () => useContext(CloseSheet);
