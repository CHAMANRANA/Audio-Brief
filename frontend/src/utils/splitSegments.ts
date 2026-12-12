import type { Segment,Cue } from "../components/interface";



const MAX_WORDS = 7; // target size of a cue
const KEEP_UP_TO = 8; // segments with up to 8 words stay as they are

export function splitSegments(segments: Segment[]): Cue[] {
  const result: Cue[] = [];

  for (const seg of segments) {
    const speaker = seg.speaker ?? "SPEAKER_00";
    const words = seg.words ?? [];

    // Short segment (or no word data): keep as is
    if (words.length <= KEEP_UP_TO) {
      result.push({
        start: seg.start,
        end: seg.end,
        speaker,
        text: seg.text.trim(),
      });
      continue;
    }

    // Long segment: split into even chunks of at most 7 words
    // e.g. 9 words -> 5 + 4, 15 words -> 5 + 5 + 5
    const chunkCount = Math.ceil(words.length / MAX_WORDS);
    const chunkSize = Math.ceil(words.length / chunkCount);

    for (let i = 0; i < words.length; i += chunkSize) {
      const chunk = words.slice(i, i + chunkSize);
      result.push({
        start: chunk[0].start,
        end: chunk[chunk.length - 1].end,
        speaker,
        text: chunk.map((w) => w.word).join(" "),
      });
    }
  }

  return result;
}