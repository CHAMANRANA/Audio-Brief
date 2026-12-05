import { useState } from "react";
import { speakerAtom } from "../atoms/speakerAtom";
import { useAtom } from "jotai";
import { toast } from "react-toastify";


export function SpeakerChange({ name, value }: { name: string, value: string }) {
    const [speaker, setSpeaker] = useState<string>(value)
    const [records, setRecords] = useAtom(speakerAtom)



    function updateRecord(name: string) {
        if (records[name].trim() === speaker.trim()) {
            toast.error(`${records[name].trim()} is already name of speaker`)
            return
        }
        setRecords({ ...records, [name.trim()]: speaker.trim() })
        toast.info(`changed ${name} : ${speaker}`)
    }

    function resetRecord(name:string){
        setSpeaker(name)
        setRecords({...records,
            [name]:name
        })
    }

    return (
        <>
            <div className="d-flex gap-2">
                <label htmlFor={name} > {name} :  </label>
                <input id={name} onChange={(e) => setSpeaker(e.target.value.trim())} onKeyDown={(e) => { e.stopPropagation() }} value={speaker}></input>
                <div className="dropdown">
                    <button className="btn btn-primary dropdown-toggle" type="button" data-bs-toggle="dropdown" aria-expanded="false">
                        Update/Reset
                    </button>
                    <ul className="dropdown-menu">
                        <li><button className="dropdown-item" type="button" onClick={() => updateRecord(name)}>Update</button></li>
                        <li><button className="dropdown-item" type="button" onClick={() => resetRecord(name)} >Reset</button></li>
                    </ul>
                </div>

            </div>
        </>
    )

}