'use client';

import { createContext, useContext } from 'react';

/** True while the Start screen is in rearrange mode: press-tilt stands down, long-press picks tiles up. */
export const TileEditContext = createContext(false);
export const useTileEditing = () => useContext(TileEditContext);
