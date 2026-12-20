import { atomWithStorage } from "jotai/utils";

export const speakerAtom = atomWithStorage<Record<string, string>>(
    "records",
    { "SPEAKER_00": "SPEAKER_00" },
    undefined,
    {getOnInit:false}
);
