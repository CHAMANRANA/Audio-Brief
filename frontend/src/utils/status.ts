import type { RecordingSummary } from "../types";

export function isProcessing(rec: Pick<RecordingSummary, "status">): boolean {
    return rec.status === "queued" || rec.status === "processing";
}

export function statusLabel(rec: Pick<RecordingSummary, "status" | "stage">): string {
    if (rec.status === "queued") return "Queued";
    if (rec.status === "completed") return "Completed";
    if (rec.status === "failed") return "Failed";
    switch (rec.stage) {
        case "transcribing":
            return "Transcribing";
        case "aligning":
            return "Aligning";
        case "diarizing":
            return "Diarizing";
        default:
            return "Processing";
    }
}

export function statusClass(rec: Pick<RecordingSummary, "status" | "stage">): string {
    if (rec.status === "completed") return "text-bg-success";
    if (rec.status === "failed") return "text-bg-danger";
    if (rec.status === "queued") return "text-bg-secondary";
    return "text-bg-warning";
}
