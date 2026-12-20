'use client';
import {createContext,useContext} from 'react';
/** 'demo': fictional local accounts. 'steam': approved real Steam sign-in. */
export type AppMode='demo'|'steam';
export const ModeContext=createContext<AppMode>('demo');
export const useMode=()=>useContext(ModeContext);
