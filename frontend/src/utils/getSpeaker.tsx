import type { Segment } from "../components/interface"

export function getSpeakers(segments: Segment[]) {
    
    const speakers : Record<string, string> = {"":""}

    segments.forEach((e) => {
        if( e.speaker != undefined && !(e.speaker in speakers)) {
            speakers[e.speaker] = e.speaker
        }
    })

    return speakers
} 
