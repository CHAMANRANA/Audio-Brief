import { useState } from "react";
import { toast } from "react-toastify";
import { createSubtitles, deleteSubtitles, subtitledUrl } from "../api/client";

interface SubtitleExportProps {
    recordingId: string;
    onGenerated: (url: string | null) => void;
}

export function SubtitleExport({ recordingId, onGenerated }: SubtitleExportProps) {
    const [busy, setBusy] = useState<"soft" | "burn" | "clear" | null>(null);
    const [generated, setGenerated] = useState<"soft" | "burn" | null>(null);

    async function generate(mode: "soft" | "burn") {
        setBusy(mode);
        try {
            await createSubtitles(recordingId, mode, "srt");
            setGenerated(mode);
            onGenerated(subtitledUrl(recordingId));
            toast.success(
                mode === "soft"
                    ? "Subtitles added as a selectable track"
                    : "Subtitles burned into the video"
            );
        } catch (error) {
            toast.error(error instanceof Error ? error.message : "Could not add subtitles");
        } finally {
            setBusy(null);
        }
    }

    async function clear() {
        setBusy("clear");
        try {
            await deleteSubtitles(recordingId);
            setGenerated(null);
            onGenerated(null);
            toast.success("Subtitled video removed");
        } catch (error) {
            toast.error(error instanceof Error ? error.message : "Could not remove the video");
        } finally {
            setBusy(null);
        }
    }

    return (
        <div className="d-flex flex-wrap align-items-center gap-2">
            <div className="btn-group" role="group" aria-label="Add subtitles to the video">
                <button
                    type="button"
                    className="btn btn-outline-primary"
                    disabled={busy !== null}
                    onClick={() => void generate("soft")}
                >
                    {busy === "soft" ? "Adding..." : "Add subtitles"}
                </button>
                <button
                    type="button"
                    className="btn btn-outline-secondary"
                    disabled={busy !== null}
                    onClick={() => void generate("burn")}
                >
                    {busy === "burn" ? "Burning..." : "Burn in"}
                </button>
            </div>

            {generated && (
                <>
                    <a className="btn btn-outline-secondary" href={subtitledUrl(recordingId, true)}>
                        Download subtitled video
                    </a>
                    <button
                        type="button"
                        className="btn btn-outline-danger"
                        disabled={busy !== null}
                        onClick={() => void clear()}
                    >
                        {busy === "clear" ? "Removing..." : "Remove"}
                    </button>
                </>
            )}
        </div>
    );
}
