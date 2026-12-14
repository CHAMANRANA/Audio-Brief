import {atom} from 'jotai'
import type  { Segment}  from '../components/interface';
import { atomWithStorage } from 'jotai/utils';


export const audioUrlAtom = atom('');
export const isPlayingAtom = atom(false);
export const currentTimeAtom = atom(0);
export const durationAtom = atom(0);
export const playbackRateAtom = atomWithStorage("playBackRate" ,1,undefined,{ getOnInit: true });
export const segmentsAtom = atom<Segment[]>([])
export const diarizeAtom = atom<boolean>(false)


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

