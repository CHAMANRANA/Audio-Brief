import {atom} from 'jotai'
import type  { Segment}  from '../components/interface';


export const audioUrlAtom = atom('');
export const isPlayingAtom = atom(false);
export const currentTimeAtom = atom(0);
export const durationAtom = atom(0);
export const playbackRateAtom = atom(1);
export const segmentsAtom = atom<Segment[]>([])
export const diarizeAtom = atom<boolean>(false)

// Stable handle to the audio player controls. The object identity never
// changes, so consumers can read it once and still call the latest functions.
export type PlayerApi = {
    seek: (time: number) => void;
    togglePlay: () => void;
    setPlaybackRate: (rate: number) => void;
};

export const playerApiAtom = atom<PlayerApi>({
    seek: () => { },
    togglePlay: () => { },
    setPlaybackRate: () => { },
});

