import { useRef, useState } from "react";
import { Link } from "react-router";
import { toast } from "react-toastify";
import {
    audioUrl,
    customSubtitleAssUrl,
    deleteRecording,
    exportUrl,
    listCustomSubtitles,
} from "../api/client";
import type { CustomSubtitleSummary, RecordingSummary } from "../types";
import { formatTime } from "../utils/formatTime";
import { confirmToast } from "../utils/confirmToast";
import { isProcessing, statusClass, statusLabel } from "../utils/status";

const EXPORT_FORMATS = ["txt", "md", "srt", "vtt", "ass"] as const;

interface Props {
    items: RecordingSummary[];
    showActions?: boolean;
    serialStart?: number;
    onChanged?: () => void;
}

export function RecordingsTable({ items, showActions = false, serialStart = 1, onChanged }: Props) {
    const audioRef = useRef<HTMLAudioElement | null>(null);
    const [playingId, setPlayingId] = useState<string | null>(null);
    const [customByRecording, setCustomByRecording] = useState<
        Record<string, CustomSubtitleSummary[]>
    >({});

    function loadCustomSubtitles(rec: RecordingSummary) {
        if (customByRecording[rec.id]) return;
        listCustomSubtitles(rec.id)
            .then((items) => {
                setCustomByRecording((prev) => ({ ...prev, [rec.id]: items }));
            })
            .catch(() => {
                setCustomByRecording((prev) => ({ ...prev, [rec.id]: [] }));
            });
    }

    function handleCustomExport(rec: RecordingSummary, subtitleId: string) {
        const link = document.createElement("a");
        link.href = customSubtitleAssUrl(rec.id, subtitleId);
        link.download = "";
        link.click();
    }

    function togglePlay(rec: RecordingSummary) {
        const audio = audioRef.current;
        if (!audio) return;
        if (playingId === rec.id) {
            audio.pause();
            setPlayingId(null);
            return;
        }
        audio.src = audioUrl(rec.id);
        audio.play().then(() => setPlayingId(rec.id)).catch(() => {
            toast.error("Could not play audio");
            setPlayingId(null);
        });
    }

    function handleDelete(rec: RecordingSummary) {
        confirmToast(
            `Delete "${rec.original_filename}"? This removes the audio file, transcript and analysis.`,
            async () => {
                try {
                    await deleteRecording(rec.id);
                    if (playingId === rec.id) {
                        audioRef.current?.pause();
                        setPlayingId(null);
                    }
                    toast.success("Recording deleted");
                    onChanged?.();
                } catch {
                    toast.error("Failed to delete recording");
                }
            },
            "Delete"
        );
    }

    function handleExport(rec: RecordingSummary, format: (typeof EXPORT_FORMATS)[number]) {
        const link = document.createElement("a");
        link.href = exportUrl(rec.id, format);
        link.download = "";
        link.click();
    }

    const columnCount = showActions ? 9 : 6;

    return (
        <div className="table-responsive">
            <audio ref={audioRef} onEnded={() => setPlayingId(null)} />
            <table className="table align-middle">
                <thead>
                    <tr>
                        <th scope="col">#</th>
                        <th scope="col">File name</th>
                        <th scope="col">File type</th>
                        <th scope="col">Duration</th>
                        <th scope="col">Status</th>
                        <th scope="col">View</th>
                        {showActions && (
                            <>
                                <th scope="col">Download audio</th>
                                <th scope="col">Save subtitle</th>
                                <th scope="col"></th>
                            </>
                        )}
                    </tr>
                </thead>
                <tbody>
                    {items.length === 0 && (
                        <tr>
                            <td colSpan={columnCount} className="text-center text-body-secondary py-4">
                                No recordings yet.
                            </td>
                        </tr>
                    )}
                    {items.map((rec, idx) => (
                        <tr key={rec.id}>
                            <td>{serialStart + idx}</td>
                            <td>
                                <div className="d-flex align-items-center gap-2">
                                    {showActions && rec.status !== "failed" && (
                                        <button
                                            type="button"
                                            className="btn btn-sm btn-outline-primary"
                                            onClick={() => togglePlay(rec)}
                                            title={playingId === rec.id ? "Pause" : "Play"}
                                        >
                                            {playingId === rec.id ? "Pause" : "Play"}
                                        </button>
                                    )}
                                    <span className="text-break">{rec.original_filename}</span>
                                </div>
                            </td>
                            <td>
                                {rec.file_type.toUpperCase()}
                                {rec.media_kind === "video" && (
                                    <span className="badge bg-body-secondary text-body border ms-1">Video</span>
                                )}
                            </td>
                            <td>{rec.duration_seconds != null ? formatTime(rec.duration_seconds) : "—"}</td>
                            <td>
                                <span className={`badge ${statusClass(rec)}`}>
                                    {isProcessing(rec) && (
                                        <span className="spinner-border spinner-border-sm me-1" aria-hidden="true"></span>
                                    )}
                                    {statusLabel(rec)}
                                </span>
                                {rec.status === "failed" && rec.error_message && (
                                    <div
                                        className="small text-danger text-truncate"
                                        style={{ maxWidth: 220 }}
                                        title={rec.error_message}
                                    >
                                        {rec.error_message}
                                    </div>
                                )}
                            </td>
                            <td>
                                <Link className="btn btn-sm btn-outline-secondary" to={`/result/${rec.id}`}>
                                    View
                                </Link>
                            </td>
                            {showActions && (
                                <>
                                    <td>
                                        <a className="btn btn-sm btn-outline-secondary" href={audioUrl(rec.id, true)}>
                                            Download
                                        </a>
                                    </td>
                                    <td>
                                        <div className="dropdown">
                                            <button
                                                className="btn btn-sm btn-outline-success dropdown-toggle"
                                                type="button"
                                                data-bs-toggle="dropdown"
                                                data-bs-popper-config='{"strategy":"fixed"}'
                                                aria-expanded="false"
                                                disabled={rec.status !== "completed"}
                                                onClick={() => loadCustomSubtitles(rec)}
                                            >
                                                Save subtitle
                                            </button>
                                            <ul className="dropdown-menu">
                                                {EXPORT_FORMATS.map((fmt) => (
                                                    <li key={fmt}>
                                                        <button
                                                            type="button"
                                                            className="dropdown-item"
                                                            onClick={() => handleExport(rec, fmt)}
                                                        >
                                                            .{fmt.toUpperCase()}
                                                        </button>
                                                    </li>
                                                ))}
                                                {(customByRecording[rec.id] ?? []).length > 0 && (
                                                    <>
                                                        <li><hr className="dropdown-divider" /></li>
                                                        <li>
                                                            <h6 className="dropdown-header">
                                                                Custom subtitles (.ASS)
                                                            </h6>
                                                        </li>
                                                        {(customByRecording[rec.id] ?? []).map(
                                                            (entry, index) => (
                                                                <li key={entry.id}>
                                                                    <button
                                                                        type="button"
                                                                        className="dropdown-item"
                                                                        onClick={() =>
                                                                            handleCustomExport(rec, entry.id)
                                                                        }
                                                                    >
                                                                        {entry.name ?? `Custom ${index + 1}`}
                                                                    </button>
                                                                </li>
                                                            )
                                                        )}
                                                    </>
                                                )}
                                            </ul>
                                        </div>
                                    </td>
                                    <td>
                                        <button
                                            type="button"
                                            className="btn btn-sm btn-outline-danger"
                                            onClick={() => handleDelete(rec)}
                                        >
                                            Delete
                                        </button>
                                    </td>
                                </>
                            )}
                        </tr>
                    ))}
                </tbody>
            </table>
        </div>
    );
}
