import type { Segment } from "../components/interface"


export function mergeSegments(segments: Segment[]) {

    if (!segments || segments.length === 0) return [];

    
    const merged: Segment[] = [
        {
            ...segments[0],
            speaker: segments[0].speaker ?? "UNKNOWN",
            text: segments[0].text.trim(),
            words: [...segments[0].words],
        },
    ];

    let i = 1;
    while (i < segments.length) {
        const current = merged[merged.length - 1];
        const next = segments[i];

        
        const nextSpeaker = next.speaker ?? current.speaker;

        if (current.speaker === nextSpeaker) {
            
            current.end = next.end;

           
            current.text = `${current.text} ${next.text.trim()}`;

            
            current.words.push(...next.words);
        } else {

            merged.push({
                ...next,
                speaker: nextSpeaker,
                text: next.text.trim(),
                words: [...next.words],
            });
        }

        i++;
    }

    return merged;

}

