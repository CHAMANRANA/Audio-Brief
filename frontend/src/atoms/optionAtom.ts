import { atomWithStorage } from "jotai/utils";


type Status = 'Upload' | 'Processing'
export const audioStatusAtom = atomWithStorage<Status>(
    "audioStatus",
    'Upload'
);

type optionSelected = 'option1' | 'option2'

export const optionSelectedAtom = atomWithStorage<optionSelected>(
    "optionSelected",
    'option1'
);

export const transcribeAtom = atomWithStorage<boolean>(
    "transcribe",
    false
);