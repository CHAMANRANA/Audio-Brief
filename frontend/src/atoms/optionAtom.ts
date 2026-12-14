import { atomWithStorage } from "jotai/utils";


type Status = 'Upload' | 'Processing'
export const audioStatusAtom = atomWithStorage<Status>(
    "audioStatus",
    'Upload',
    undefined,
    { getOnInit: true }
);

type optionSelected = 'option1' | 'option2'

export const optionSelectedAtom = atomWithStorage<optionSelected>(
    "optionSelected",
    'option1',
    undefined,
    { getOnInit: true }
);

export const transcribeAtom = atomWithStorage<boolean>(
    "transcribe",
    false,
    undefined,
    { getOnInit: true }
);