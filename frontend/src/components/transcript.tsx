// import type { Segment } from "./interface";
import { formatTime } from "../utils/formatTime";
import { mergeSegments } from "../utils/merge";
import { useAtom, useAtomValue, } from 'jotai';
import { wavesurferAtom, currentTimeAtom, segmentsAtom, diarizeAtom } from '../atoms/playerAtoms'
import {  speakerAtom } from "../atoms/speakerAtom";
import { useEffect } from "react";
import { getSpeakers } from "../utils/getSpeaker";
import { SpeakerChange } from "./speakerChange";





export function Transcript() {

    const segments = useAtomValue(segmentsAtom)
    const diarize = useAtomValue(diarizeAtom)

    const merged_Segments = mergeSegments(segments)
    const wavesuffer = useAtomValue(wavesurferAtom);
    const currentTime = useAtomValue(currentTimeAtom);

    const [records, setRecords] = useAtom(speakerAtom)



    useEffect(
        () => {
            setRecords(getSpeakers(segments))
        }
        , [segments, setRecords])




    if (!diarize) {
        let text = '';
        merged_Segments.forEach((e) => {
            text += ('' + e.text);
        })
        return (
            <div className="bg-light border p-2 ">
                <p>{formatTime(merged_Segments[0].start)}-{formatTime(merged_Segments[merged_Segments.length - 1].end)} · {(merged_Segments[merged_Segments.length - 1].end - merged_Segments[0].start).toFixed(1)}s</p>
                <p>{text}</p>
            </div>
        )
    }
    return (
        <div className="d-flex flex-column gap-2">

            <div className="d-flex gap-2">
                {
                    Object.entries(records).map(
                        ([key, value]) => {
                            if (key === "" || value === "") {
                                return;
                            }
                            return <div key={key}>
                                <SpeakerChange name={key} value={value} />
                            </div>
                        }
                    )
                }


            </div>

            <div className="d-flex flex-column gap-2">
                {merged_Segments.map((e) => {
                    const isActive = currentTime >= e.start && currentTime <= e.end;
                    return (
                        <div role="button" key={e.start} onClick={() => { wavesuffer?.setTime(e.start); }} className={`p-3 rounded-3 border transcript-segment ${isActive
                            ? "bg-primary-subtle border-primary-subtle"
                            : "bg-body border-secondary-subtle"
                            }`}>
                            <p>{records[e.speaker as string]} · {formatTime(e.start)} - {formatTime(e.end)}  · {(e.end - e.start).toFixed(1)}s</p>
                            <p>{e.text}</p>
                        </div>

                    )
                })}
            </div>
        </div>
    )

}