// import type { Segment } from "./interface";
import { formatTime } from "../utils/formatTime";
import { mergeSegments } from "../utils/merge";
import { useAtom, useAtomValue } from 'jotai';
import { playerApiAtom, currentTimeAtom, segmentsAtom, diarizeAtom } from '../atoms/playerAtoms'
import { speakerAtom } from "../atoms/speakerAtom";
import React, {  useMemo, useState } from "react";
import { getSpeakers } from "../utils/getSpeaker";
import { toast } from "react-toastify";
import Highlighter from "react-highlight-words";
import { confirmToast } from "../utils/confirmToast";
import { IdentifySpeakers } from "./identifySpeakers";





function ShowSegment({ text, query }: { text: string; query: string }) {
    if (!query) return <p>{text}</p>;

    return (
        <Highlighter
            searchWords={[query]}
            caseSensitive={false}
            autoEscape={true}
            textToHighlight={text}
        />
    );
}

export function Transcript({
    onSpeakerNamesChange,
    recordingId,
}: {
    onSpeakerNamesChange?: (names: Record<string, string>) => void | Promise<void>;
    recordingId?: string;
} = {}) {

    const segments = useAtomValue(segmentsAtom)
    const diarize = useAtomValue(diarizeAtom)

    const mergedSegments = useMemo(() => mergeSegments(segments), [segments]);
    const [appliedQuery, setAppliedQuery] = useState("");

    const visibleSegments = useMemo(() => {
        const searchText = appliedQuery.trim().toLowerCase();
        if (!searchText) return mergedSegments;

        return mergedSegments.filter((segment) =>
            segment.text.toLowerCase().includes(searchText)
        );
    }, [mergedSegments, appliedQuery]);

    const playerApi = useAtomValue(playerApiAtom);
    const currentTime = useAtomValue(currentTimeAtom);

    const [records, setRecords] = useAtom(speakerAtom)

    const [selectedSpeaker, setSelectedSpeaker] = useState<string>("SPEAKER_00")
    const [speaker, setSpeaker] = useState<string>(records[selectedSpeaker])

    const [query, setQuery] = useState("")


    function updateRecord() {

        if (speaker.trim() === "") {
            toast.error(`Speaker cannot be empty`)
            setSpeaker(records[selectedSpeaker])
            return
        }

        if ((records[selectedSpeaker] ?? "").toLocaleLowerCase() === speaker.toLocaleLowerCase()) {
            toast.error(`${selectedSpeaker} is already name of speaker`)
            return
        }

        const nextName = speaker.trim();
        confirmToast(
            `Rename ${selectedSpeaker} to "${nextName}"?`,
            () => {
                const next = { ...records, [selectedSpeaker]: nextName };
                setRecords(next);
                toast.success(`Updated ${selectedSpeaker} : ${nextName} `);
                onSpeakerNamesChange?.(next);
            },
            "Update",
            "primary"
        );
    }

    function resetRecord() {
        confirmToast(
            "Reset all speaker names to their defaults?",
            () => {
                const next = getSpeakers(segments);
                setRecords(next);
                setSpeaker(selectedSpeaker);
                toast.success("Speaker names reset");
                onSpeakerNamesChange?.(next);
            },
            "Reset"
        );
    }

    function handleSearchChange(e: React.ChangeEvent<HTMLInputElement>) {
        setQuery(e.target.value);
    }

    function applyIdentifiedNames(next: Record<string, string>) {
        setRecords(next);
        setSpeaker(next[selectedSpeaker] ?? speaker);
        onSpeakerNamesChange?.(next);
    }

    function search(e: React.SubmitEvent<HTMLFormElement>) {
        e.preventDefault();

        const searchText = query.trim();
        if (!searchText) {
            setAppliedQuery("");
            toast.info("Query cannot be empty");
            return;
        }

        const normalizedQuery = searchText.toLowerCase();
        const hasResults = mergedSegments.some((segment) =>
            segment.text.toLowerCase().includes(normalizedQuery)
        );

        if (!hasResults) {
            toast.info(`No result found for query - ${searchText}`);
            return;
        }

        setAppliedQuery(searchText);
        toast.success("Results found");
    }


    if (!diarize) {
        if (mergedSegments.length === 0) return <p>No transcript available.</p>;

        let text = '';
        mergedSegments.forEach((e) => {
            text += ('' + e.text);
        })
        return (
            <div className="row justify-content-center">
                <div className="col-12 col-md-10 col-lg-8">
                    <div className="bg-body-tertiary border p-2">
                        <p>{formatTime(mergedSegments[0].start)}-{formatTime(mergedSegments[mergedSegments.length - 1].end)} · {(mergedSegments[mergedSegments.length - 1].end - mergedSegments[0].start).toFixed(1)}s</p>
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
                    <button className="btn btn-outline-secondary dropdown-toggle" type="button" data-bs-toggle="dropdown" aria-expanded="false">
                        {selectedSpeaker}
                    </button>
                    <ul className="dropdown-menu">
                        {
                            Object.entries(records).map(([key, value]) => {
                                if (key === "" || value == "") return
                                return <li key={key}>
                                    <button type="button" onClick={() => { setSelectedSpeaker(key.trim()); setSpeaker(records[key].trim()) }} className={`dropdown-item ${selectedSpeaker === value ? 'active' : ""}`} >{key}</button>
                                </li>
                            })
                        }
                    </ul>

                </div>

                <div className="d-flex flex-row gap-2">
                    <input type="text" onChange={(e) => setSpeaker(e.target.value)} className="form-control" value={speaker} />
                    <button type="button" className="btn btn-outline-success" onClick={updateRecord}>Update</button>
                    <button type="button" className="btn btn-outline-danger" onClick={resetRecord}>Reset</button>
                </div>


                <form className="d-flex" onSubmit={(e) => { search(e) }} role="search">
                    <input className="form-control me-2" onChange={(e) => handleSearchChange(e)} value={query} type="search" placeholder="Search" name="search" aria-label="Search" />
                    <button className="btn btn-outline-success" type="submit">Search</button>
                </form>

                {recordingId && (
                    <IdentifySpeakers
                        recordingId={recordingId}
                        records={records}
                        onApply={applyIdentifiedNames}
                    />
                )}
            </div>




            <div className="row justify-content-center">
                <div className="col-12 col-md-10 col-lg-8 d-flex flex-column gap-2">
                    {visibleSegments.map((e) => {
                        const isActive = currentTime >= e.start && currentTime <= e.end;
                        return (
                            <div role="button" key={e.start} onClick={() => { playerApi.seek(e.start); }} className={`w-100 p-3 rounded-3 border transcript-segment  ${isActive
                                ? "bg-primary-subtle border-primary-subtle"
                                : "bg-body border-secondary-subtle"
                                }`}>
                                <p>{records[e.speaker as string]} · {formatTime(e.start)} - {formatTime(e.end)}  · {(e.end - e.start).toFixed(1)}s</p>
                                <ShowSegment text={e.text} query={appliedQuery} />
                            </div>

                        )
                    })}
                </div>
            </div>
        </div>
    )

}