import { createContext } from 'react';

export const ClosePane = createContext<(() => void) | undefined>(undefined);
