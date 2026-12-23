import axios from "axios";
import type {
    AnalysisOut,
    AppSettings,
    CustomSubtitleApplyOut,
    CustomSubtitleList,
    CustomSubtitleOut,
    CustomSubtitleSummary,
    DeviceInfo,
    IdentifySpeakersOut,
    OpenRouterModel,
    RecordingDetail,
    RecordingList,
    SecretStatus,
    SecretVerifyResult,
    SubtitleExport,
} from "../types";

export const API_BASE =
    (import.meta.env.VITE_API_URL as string | undefined) ?? "http://127.0.0.1:8000/api";

const api = axios.create({ baseURL: API_BASE });

export function apiErrorMessage(error: unknown, fallback: string): string {
    if (axios.isAxiosError(error)) {
        const detail = (error.response?.data as { detail?: unknown } | undefined)?.detail;
        if (typeof detail === "string" && detail) return detail;
        if (Array.isArray(detail) && detail.length > 0) {
            const first = detail[0] as { msg?: string };
            if (first?.msg) return first.msg;
        }
        if (error.message) return error.message;
    }
    if (error instanceof Error && error.message) return error.message;
    return fallback;
}

export async function uploadRecording(file: File, diarize: boolean): Promise<RecordingDetail> {
    const form = new FormData();
    form.append("file", file);
    const { data } = await api.post<RecordingDetail>("/recordings", form, {
        params: { diarize },
    });
    return data;
}

export async function getRecording(id: string): Promise<RecordingDetail> {
    const { data } = await api.get<RecordingDetail>(`/recordings/${id}`);
    return data;
}

export async function listRecordings(params: {
    search?: string;
    limit?: number;
    offset?: number;
}): Promise<RecordingList> {
    const { data } = await api.get<RecordingList>("/recordings", { params });
    return data;
}

export async function deleteRecording(id: string): Promise<void> {
    await api.delete(`/recordings/${id}`);
}

export async function updateSpeakerNames(
    id: string,
    speakerNames: Record<string, string>
): Promise<RecordingDetail> {
    const { data } = await api.patch<RecordingDetail>(`/recordings/${id}/speakers`, {
        speaker_names: speakerNames,
    });
    return data;
}

export function audioUrl(id: string, download = false): string {
    return `${API_BASE}/recordings/${id}/audio${download ? "?download=true" : ""}`;
}

export function subtitlesUrl(id: string, offsetMs?: number): string {
    const params = new URLSearchParams();
    if (offsetMs !== undefined) params.set("offset_ms", String(offsetMs));
    const query = params.toString();
    return `${API_BASE}/recordings/${id}/subtitles.vtt${query ? `?${query}` : ""}`;
}

export function subtitledUrl(id: string, download = false): string {
    return `${API_BASE}/recordings/${id}/subtitled${download ? "?download=true" : ""}`;
}

export async function createSubtitles(
    id: string,
    mode: "soft" | "burn",
    format: "srt" | "vtt" = "srt"
): Promise<SubtitleExport> {
    const { data } = await api.post<SubtitleExport>(`/recordings/${id}/subtitles`, { mode, format });
    return data;
}

export async function deleteSubtitles(id: string): Promise<void> {
    await api.delete(`/recordings/${id}/subtitles`);
}

export function exportUrl(id: string, format: "txt" | "md" | "srt" | "vtt" | "ass"): string {
    return `${API_BASE}/recordings/${id}/export?format=${format}`;
}

export async function getAnalysis(id: string): Promise<AnalysisOut> {
    const { data } = await api.get<AnalysisOut>(`/recordings/${id}/analysis`);
    return data;
}

export async function generateAnalysis(id: string): Promise<AnalysisOut> {
    const { data } = await api.post<AnalysisOut>(`/recordings/${id}/analysis`);
    return data;
}

export async function getSettings(): Promise<AppSettings> {
    const { data } = await api.get<AppSettings>("/settings");
    return data;
}

export async function updateSettings(payload: Partial<AppSettings>): Promise<AppSettings> {
    const { data } = await api.put<AppSettings>("/settings", payload);
    return data;
}

export async function getOpenRouterModels(): Promise<OpenRouterModel[]> {
    const { data } = await api.get<{ models: OpenRouterModel[] }>("/models");
    return data.models;
}

export async function getSecrets(): Promise<SecretStatus[]> {
    const { data } = await api.get<{ secrets: SecretStatus[] }>("/secrets");
    return data.secrets;
}

export async function setSecret(key: string, value: string): Promise<SecretStatus> {
    const { data } = await api.put<SecretStatus>(`/secrets/${key}`, { value });
    return data;
}

export async function clearSecret(key: string): Promise<void> {
    await api.delete(`/secrets/${key}`);
}

export async function verifySecret(key: string): Promise<SecretVerifyResult> {
    const { data } = await api.post<SecretVerifyResult>(`/secrets/${key}/verify`);
    return data;
}

export async function getDevices(): Promise<DeviceInfo[]> {
    const { data } = await api.get<{ devices: DeviceInfo[] }>("/system/devices");
    return data.devices;
}

export function canvasVideoUrl(id: string, download = false): string {
    return `${API_BASE}/recordings/${id}/canvas-video${download ? "?download=true" : ""}`;
}

export async function createCanvasVideo(id: string): Promise<SubtitleExport> {
    const { data } = await api.post<SubtitleExport>(`/recordings/${id}/canvas-video`);
    return data;
}

export async function deleteCanvasVideo(id: string): Promise<void> {
    await api.delete(`/recordings/${id}/canvas-video`);
}

export async function generateCustomSubtitles(
    id: string,
    instructions: string
): Promise<CustomSubtitleOut> {
    const { data } = await api.post<CustomSubtitleOut>(`/recordings/${id}/custom-subtitles`, {
        instructions,
    });
    return data;
}

export async function listCustomSubtitles(id: string): Promise<CustomSubtitleSummary[]> {
    const { data } = await api.get<CustomSubtitleList>(`/recordings/${id}/custom-subtitles`);
    return data.items;
}

export function customSubtitleVideoUrl(
    id: string,
    subtitleId: string,
    download = false
): string {
    return `${API_BASE}/recordings/${id}/custom-subtitles/${subtitleId}/video${download ? "?download=true" : ""}`;
}

export async function applyCustomSubtitle(
    id: string,
    subtitleId: string
): Promise<CustomSubtitleApplyOut> {
    const { data } = await api.post<CustomSubtitleApplyOut>(
        `/recordings/${id}/custom-subtitles/${subtitleId}/apply`
    );
    return data;
}

export async function deleteCustomSubtitle(id: string, subtitleId: string): Promise<void> {
    await api.delete(`/recordings/${id}/custom-subtitles/${subtitleId}`);
}

export async function renameCustomSubtitle(
    id: string,
    subtitleId: string,
    name: string
): Promise<CustomSubtitleSummary> {
    const { data } = await api.patch<CustomSubtitleSummary>(
        `/recordings/${id}/custom-subtitles/${subtitleId}`,
        { name }
    );
    return data;
}

export function customSubtitleAssUrl(id: string, subtitleId: string): string {
    return `${API_BASE}/recordings/${id}/custom-subtitles/${subtitleId}/ass`;
}

export async function identifySpeakers(id: string): Promise<IdentifySpeakersOut> {
    const { data } = await api.post<IdentifySpeakersOut>(`/recordings/${id}/identify-speakers`);
    return data;
}
