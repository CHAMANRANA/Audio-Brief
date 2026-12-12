interface Words {
    "word": string;
    "start": number;
    "end": number;
    "score": number;
    "speaker"?: string,

}

export interface Segment {
    "start": number;
    "end": number;
    "speaker"?: string,
    "text": string;
    "words": Words[]
}

export interface AudioOut {
    "language": string;
    "segments": Segment[],
    "diarize": boolean
}

export interface Cue {
  start: number;
  end: number;
  speaker: string;
  text: string;
}

