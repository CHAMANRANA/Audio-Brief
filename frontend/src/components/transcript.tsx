// import type { Segment } from "./interface";
import { formatTime } from "../utils/formatTime";
import { mergeSegments } from "../utils/merge";
import { useAtom, useAtomValue, } from 'jotai';
import { playerApiAtom, currentTimeAtom, segmentsAtom, diarizeAtom } from '../atoms/playerAtoms'
import { speakerAtom } from "../atoms/speakerAtom";
import { useEffect, useState } from "react";
import { getSpeakers } from "../utils/getSpeaker";
import { toast } from "react-toastify";





export function Transcript() {

    const segments = useAtomValue(segmentsAtom)
    const diarize = useAtomValue(diarizeAtom)

    const merged_Segments = mergeSegments(segments)
    const playerApi = useAtomValue(playerApiAtom);
    const currentTime = useAtomValue(currentTimeAtom);

    const [records, setRecords] = useAtom(speakerAtom)

    const [selectedSpeaker, setSelectedSpeaker] = useState<string>("SPEAKER_00")
    const [speaker,setSpeaker] = useState<string>(records[selectedSpeaker])



    useEffect(
        () => {
            setRecords(getSpeakers(segments))
        }
        , [segments, setRecords])

    
    function updateRecord(){

        if (speaker.trim() === "" ) {
            toast.error(`Speaker cannot be empty`)
            setSpeaker(records[selectedSpeaker])
            return   
        }

        if (records[selectedSpeaker].toLocaleLowerCase() === speaker.toLocaleLowerCase() ){
            toast.error(`${selectedSpeaker} is already name of speaker`)
            return
        }
        setRecords({...records , [selectedSpeaker] : speaker.trim() });
        toast.success(`Updated ${selectedSpeaker} : ${speaker} `); 
    }

    function resetRecord(){
        setRecords(getSpeakers(segments));
        setSpeaker(selectedSpeaker)
    }


    if (!diarize) {
        let text = '';
        merged_Segments.forEach((e) => {
            text += ('' + e.text);
        })
        return (
            <div className="row justify-content-center">
                <div className="col-12 col-md-10 col-lg-8">
                    <div className="bg-light border p-2">
                        <p>{formatTime(merged_Segments[0].start)}-{formatTime(merged_Segments[merged_Segments.length - 1].end)} · {(merged_Segments[merged_Segments.length - 1].end - merged_Segments[0].start).toFixed(1)}s</p>
                        <p>{text}</p>
                    </div>
                </div>
            </div>
        )
    }
    return (
        <div className="container d-flex flex-column gap-3">

            <div className="d-flex flex-wrap justify-content-center align-items-center gap-2">

                <div className="dropdown">
                    <button className="btn btn-outline-dark dropdown-toggle" type="button" data-bs-toggle="dropdown" aria-expanded="false">
                        {selectedSpeaker}
                    </button>
                    <ul className="dropdown-menu">
                        {
                            Object.entries(records).map(([key, value]) => {
                                if (key === "" || value == "") return
                                return <li key={key}>
                                    <button type="button" onClick={() => {setSelectedSpeaker(key.trim()); setSpeaker(records[key].trim())} } className={`dropdown-item ${selectedSpeaker === value ? 'active' : ""}`} >{key}</button>
                                </li>
                            })
                        }
                    </ul>

                </div>

                <div className="d-flex flex-row gap-2">
                    <input type="text"  onChange={(e)=>  setSpeaker(e.target.value)} className="form-control"  value={speaker} />
                    <button type="button" className="btn btn-outline-success" onClick={updateRecord}>Update</button>
                    <button type="button" className="btn btn-outline-danger" onClick={resetRecord}>Reset</button>
                </div>
            </div>


            <div className="row justify-content-center">
                <div className="col-12 col-md-10 col-lg-8 d-flex flex-column gap-2">
                    {merged_Segments.map((e) => {
                        const isActive = currentTime >= e.start && currentTime <= e.end;
                        return (
                            <div role="button" key={e.start} onClick={() => { playerApi.seek(e.start); }} className={`w-100 p-3 rounded-3 border transcript-segment  ${isActive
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
        </div>
    )

}