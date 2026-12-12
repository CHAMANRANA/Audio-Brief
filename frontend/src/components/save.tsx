import { useAtomValue } from "jotai";

import subsrt from "subsrt-ts";
import { speakerAtom } from "../atoms/speakerAtom";
import { segmentsAtom } from "../atoms/playerAtoms";
import { splitSegments } from "../utils/splitSegments";



export function Save() {

    const record = useAtomValue(speakerAtom)
    const mergedSegments = splitSegments(useAtomValue(segmentsAtom))

    const updatedSegments = mergedSegments.map((e) => {
        return { ...e, speaker: record[e.speaker as string] }
    })


    function downloadFile(e: React.MouseEvent<HTMLAnchorElement>,
        type: "vtt" | "srt"| "ass"  = "vtt") {
        e.preventDefault(); // Stops the browser from navigating to "#"

        const captions = updatedSegments.map((seg, idx) => {
            const startMs = Math.round(seg.start * 1000);
            const endMs = Math.round(seg.end * 1000);
            const formattedText = seg.speaker ? `${seg.speaker} : ${seg.text}` : seg.text;

            return {
                type: "caption" as const,
                index: idx + 1,
                start: startMs+500,
                end: endMs+500,
                duration: endMs - startMs,
                content: formattedText,
                text: formattedText,
            };
        });

        const content = subsrt.build(captions, { format: type });

        const blob = new Blob([content], { type: `text/${type};charset=utf-8` });
        const url = URL.createObjectURL(blob);

        // Create a temporary anchor and trigger the download directly
        const link = document.createElement("a");
        link.href = url;
        link.download = `transcript.${type}`;
        link.click();



        setTimeout(() => {
            URL.revokeObjectURL(url);
        }, 10000);
    }



    return (
        <div className="dropdown">
            <button className="btn btn-success dropdown-toggle" type="button" data-bs-toggle="dropdown" aria-expanded="false">
                Save as
            </button>
            <ul className="dropdown-menu dropdown-menu">
                <li><a className="dropdown-item btn" onClick={(e) => downloadFile(e,"srt")} >.SRT</a></li>
                <li><a className="dropdown-item btn" onClick={(e) => downloadFile(e,"vtt")}  >.VTT</a></li>
                 <li><a className="dropdown-item btn" onClick={(e) => downloadFile(e,"ass")}  >.ASS</a></li>
            </ul>
        </div>
    )
}
