import {atom} from 'jotai'
import WaveSurfer from 'wavesurfer.js';
import type  {Segment}  from '../components/interface';

export const audioUrlAtom = atom('');
export const isPlayingAtom = atom(false);
export const currentTimeAtom = atom(0);
export const wavesurferAtom = atom<WaveSurfer | null>(null);
export const segmentsAtom = atom<Segment[]>([])
export const diarizeAtom = atom<boolean>(false)