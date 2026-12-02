'use client';

import { createContext, useContext } from 'react';

export const RecordingContext = createContext(false);
export const useRecordingMode = () => useContext(RecordingContext);
