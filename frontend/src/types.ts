import type { Segment } from "./components/interface";

export type { Segment };

export interface Transcript {
    language?: string | null;
    segments: Segment[];
    diarize: boolean;
}

export type RecordingStatus = "queued" | "processing" | "completed" | "failed";

export interface RecordingSummary {
    id: string;
    original_filename: string;
    file_type: string;
    media_kind: "audio" | "video";
    file_size: number;
    duration_seconds: number | null;
    language: string | null;
    diarize: boolean;
    status: RecordingStatus;
    stage: string;
    error_message: string | null;
    speaker_names: Record<string, string> | null;
    has_analysis: boolean;
    created_at: string;
    updated_at: string;
    completed_at: string | null;
}

export interface RecordingDetail extends RecordingSummary {
    transcript: Transcript | null;
}

export interface RecordingList {
    items: RecordingSummary[];
    total: number;
    limit: number;
    offset: number;
}

export interface TalkTimeItem {
    speaker: string;
    seconds: number;
    percent: number;
}

export interface ActionItem {
    task: string;
    owner?: string | null;
    due?: string | null;
    timestamp?: number | null;
}

export interface SpeakerAnalysis {
    speaker: string;
    summary: string;
    key_points: string[];
    action_items: string[];
}

export interface AnalysisResult {
    short_summary: string;
    detailed_summary: string;
    key_points: string[];
    topics: string[];
    decisions: string[];
    action_items: ActionItem[];
    speaker_analysis: SpeakerAnalysis[];
}

export interface AnalysisOut {
    status: "none" | "pending" | "completed" | "failed";
    result: AnalysisResult | null;
    talk_time: TalkTimeItem[];
    model: string | null;
    created_at: string | null;
    error_message: string | null;
}

export interface AppSettings {
    openrouter_model: string;
    language: string;
    default_mode: "transcribe" | "diarize";
    chunk_chars: number;
    device: string;
    whisper_model: string;
    compute_type: string;
    batch_size: number;
}

export interface OpenRouterModel {
    id: string;
    name: string;
    context_length: number | null;
    prompt_price: string | null;
    completion_price: string | null;
}

export interface SecretStatus {
    key: string;
    configured: boolean;
    masked: string | null;
    updated_at: string | null;
}

export interface SecretVerifyResult {
    valid: boolean;
    detail: string;
    username: string | null;
    can_access_diarization?: boolean | null;
}

export interface DeviceInfo {
    id: string;
    name: string;
    type: "cuda" | "cpu";
    memory_gb: number | null;
}

export interface CustomSubtitleSummary {
    id: string;
    name: string | null;
    instructions: string;
    model: string;
    styles: string[];
    has_video: boolean;
    video_url: string | null;
    created_at: string;
}

export interface CustomSubtitleList {
    items: CustomSubtitleSummary[];
}

export interface CustomSubtitleOut extends CustomSubtitleSummary {
    content: string;
    filename: string;
}

export interface CustomSubtitleApplyOut {
    video_url: string;
    file_size: number;
    created_at: string;
}

export interface SpeakerSuggestion {
    speaker: string;
    name: string | null;
    reason: string | null;
}

export interface IdentifySpeakersOut {
    suggestions: SpeakerSuggestion[];
    model: string;
}

export interface SubtitleExport {
    mode: "soft" | "burn";
    format: "srt" | "vtt";
    file_size: number;
    created_at: string;
    download_url: string;
}
