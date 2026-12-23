import { useCallback, useEffect, useRef, useState } from "react";
import { useNavigate, useParams } from "react-router";
import { useAtom, useAtomValue, useSetAtom } from "jotai";
import { toast } from "react-toastify";
import {
    apiErrorMessage,
    applyCustomSubtitle,
    audioUrl,
    canvasVideoUrl,
    createCanvasVideo,
    customSubtitleVideoUrl,
    deleteCustomSubtitle,
    getRecording,
    listCustomSubtitles,
    renameCustomSubtitle,
    updateSpeakerNames,
} from "../api/client";
import { confirmToast } from "../utils/confirmToast";
import type { CustomSubtitleOut, CustomSubtitleSummary, RecordingDetail } from "../types";
import { isProcessing, statusClass, statusLabel } from "../utils/status";
import { formatTime } from "../utils/formatTime";
import { getSpeakers } from "../utils/getSpeaker";
import { languageName } from "../utils/languages";
import { RecordingPlayer } from "../components/recordingPlayer";
import { VideoPlayer } from "../components/videoPlayer";
import { SubtitleExport } from "../components/subtitleExport";
import { CustomSubtitle } from "../components/customSubtitle";
import { Transcript } from "../components/transcript";
import { Save } from "../components/save";
import { AnalysisPanel } from "../components/analysisPanel";
import {
    segmentsAtom,
    diarizeAtom,
    playerApiAtom,
    isPlayingAtom,
    playbackRateAtom,
} from "../atoms/playerAtoms";
import { speakerAtom } from "../atoms/speakerAtom";

const SPEEDS = [1, 1.25, 1.5, 1.75, 2, 3];

const VIDEO_MIME_TYPES: Record<string, string> = {
    mp4: "video/mp4",
    m4v: "video/x-m4v",
    webm: "video/webm",
    mov: "video/quicktime",
    mkv: "video/x-matroska",
    avi: "video/x-msvideo",
};

export function Result() {
    const { id } = useParams<{ id: string }>();
    if (!id) {
        return (
            <div className="container py-4">
                <div className="alert alert-danger">Missing recording id.</div>
            </div>
        );
    }
    return <ResultView key={id} id={id} />;
}

function subtitleLabel(entry: CustomSubtitleSummary, index: number): string {
    if (entry.name) return entry.name;
    return `Custom ${index + 1}${entry.styles.length > 0 ? ` · ${entry.styles.join(", ")}` : ""}`;
}

function ResultView({ id }: { id: string }) {
    const navigate = useNavigate();
    const [recording, setRecording] = useState<RecordingDetail | null>(null);
    const [loading, setLoading] = useState(true);
    const [error, setError] = useState<string | null>(null);
    const [tab, setTab] = useState<"transcript" | "analysis">("transcript");
    const [subtitledSrc, setSubtitledSrc] = useState<string | null>(null);
    const [canvasSrc, setCanvasSrc] = useState<string | null>(null);
    const [viewAsVideo, setViewAsVideo] = useState(false);
    const [canvasBusy, setCanvasBusy] = useState(false);
    const [customSubtitles, setCustomSubtitles] = useState<CustomSubtitleSummary[]>([]);
    const [selectedSubtitleId, setSelectedSubtitleId] = useState<string | null>(null);
    const [customVideoUrls, setCustomVideoUrls] = useState<Record<string, string>>({});
    const [applyingId, setApplyingId] = useState<string | null>(null);
    const [renamingId, setRenamingId] = useState<string | null>(null);
    const [renameValue, setRenameValue] = useState("");
    const [savingRename, setSavingRename] = useState(false);
    const subtitleToggleRef = useRef<HTMLButtonElement>(null);

    const setSegments = useSetAtom(segmentsAtom);
    const setDiarize = useSetAtom(diarizeAtom);
    const setRecords = useSetAtom(speakerAtom);
    const playerApi = useAtomValue(playerApiAtom);
    const isPlaying = useAtomValue(isPlayingAtom);
    const [playbackRate, setPlaybackRate] = useAtom(playbackRateAtom);
    const hydrated = useRef(false);

    const applyRecording = useCallback(
        (data: RecordingDetail) => {
            setRecording(data);
            setError(null);
            if (data.transcript && !hydrated.current) {
                hydrated.current = true;
                setSegments(data.transcript.segments);
                setDiarize(data.transcript.diarize);
                setRecords({
                    ...getSpeakers(data.transcript.segments),
                    ...(data.speaker_names ?? {}),
                });
            }
        },
        [setSegments, setDiarize, setRecords]
    );

    const load = useCallback(async () => {
        try {
            applyRecording(await getRecording(id));
        } catch (err) {
            setError(err instanceof Error ? err.message : "Failed to load recording");
        } finally {
            setLoading(false);
        }
    }, [id, applyRecording]);

    useEffect(() => {
        let active = true;
        getRecording(id)
            .then((data) => {
                if (active) applyRecording(data);
            })
            .catch((err) => {
                if (active) setError(err instanceof Error ? err.message : "Failed to load recording");
            })
            .finally(() => {
                if (active) setLoading(false);
            });
        return () => {
            active = false;
        };
    }, [id, applyRecording]);

    // Every generated custom subtitle is stored; load them so the dropdown can
    // offer the original subtitles and each generated one.
    useEffect(() => {
        let active = true;
        listCustomSubtitles(id)
            .then((items) => {
                if (!active) return;
                setCustomSubtitles(items);
                const urls: Record<string, string> = {};
                for (const item of items) {
                    if (item.has_video) urls[item.id] = customSubtitleVideoUrl(id, item.id);
                }
                setCustomVideoUrls(urls);
            })
            .catch(() => {
                // The list is optional; the page still works without it.
            });
        return () => {
            active = false;
        };
    }, [id]);

    const status = recording?.status;
    useEffect(() => {
        if (status !== "queued" && status !== "processing") return;
        const timer = window.setInterval(() => {
            void load();
        }, 1500);
        return () => window.clearInterval(timer);
    }, [status, load]);

    const handleSpeakerNamesChange = useCallback(
        async (names: Record<string, string>) => {
            try {
                const updated = await updateSpeakerNames(id, names);
                setRecording((prev) =>
                    prev ? { ...prev, speaker_names: updated.speaker_names } : prev
                );
            } catch {
                toast.error("Failed to save speaker names");
            }
        },
        [id]
    );

    const speakerNames = recording?.speaker_names ?? {};

    async function toggleVideoView() {
        if (selectedSubtitleId) {
            // A custom subtitle video is showing; go back to the audio view.
            setSelectedSubtitleId(null);
            setViewAsVideo(false);
            return;
        }
        if (viewAsVideo) {
            setViewAsVideo(false);
            return;
        }
        if (canvasSrc) {
            setViewAsVideo(true);
            return;
        }
        setCanvasBusy(true);
        try {
            await createCanvasVideo(id);
            setCanvasSrc(canvasVideoUrl(id));
            setViewAsVideo(true);
            toast.success("Audio packed into a video view");
        } catch (error) {
            toast.error(apiErrorMessage(error, "Could not create the video view"));
        } finally {
            setCanvasBusy(false);
        }
    }

    /** Burn a custom subtitle into the video (or a black canvas for audio) and show it. */
    async function applyAndSelect(entry: CustomSubtitleSummary) {
        setApplyingId(entry.id);
        try {
            await applyCustomSubtitle(id, entry.id);
            setCustomVideoUrls((prev) => ({
                ...prev,
                [entry.id]: `${customSubtitleVideoUrl(id, entry.id)}?t=${Date.now()}`,
            }));
            setCustomSubtitles((prev) =>
                prev.map((item) => (item.id === entry.id ? { ...item, has_video: true } : item))
            );
            setSelectedSubtitleId(entry.id);
        } finally {
            setApplyingId(null);
        }
    }

    async function handleCustomSubtitleCreated(entry: CustomSubtitleOut) {
        const summary: CustomSubtitleSummary = {
            id: entry.id,
            name: entry.name,
            instructions: entry.instructions,
            model: entry.model,
            styles: entry.styles,
            has_video: false,
            video_url: null,
            created_at: entry.created_at,
        };
        setCustomSubtitles((prev) => [...prev.filter((item) => item.id !== entry.id), summary]);
        await applyAndSelect(summary);
    }

    function closeSubtitleMenu() {
        subtitleToggleRef.current?.click();
    }

    function handleSubtitleChange(value: string) {
        closeSubtitleMenu();
        if (value === "original") {
            setSelectedSubtitleId(null);
            return;
        }
        const entry = customSubtitles.find((item) => item.id === value);
        if (!entry) return;
        if (customVideoUrls[value]) {
            setSelectedSubtitleId(value);
            return;
        }
        void applyAndSelect(entry).catch((err) => {
            toast.error(apiErrorMessage(err, "Could not apply the custom subtitle to the video"));
        });
    }

    async function handleRenameSubtitle(entry: CustomSubtitleSummary) {
        const name = renameValue.trim();
        if (!name) {
            toast.info("Subtitle name cannot be empty");
            return;
        }
        setSavingRename(true);
        try {
            const updated = await renameCustomSubtitle(id, entry.id, name);
            setCustomSubtitles((prev) =>
                prev.map((item) => (item.id === entry.id ? { ...item, name: updated.name } : item))
            );
            setRenamingId(null);
            closeSubtitleMenu();
            toast.success("Subtitle renamed");
        } catch (err) {
            toast.error(apiErrorMessage(err, "Could not rename the subtitle"));
        } finally {
            setSavingRename(false);
        }
    }

    function handleDeleteSubtitle(entry: CustomSubtitleSummary, label: string) {
        confirmToast(
            `Delete custom subtitle "${label}"?`,
            async () => {
                try {
                    await deleteCustomSubtitle(id, entry.id);
                    setCustomSubtitles((prev) => prev.filter((item) => item.id !== entry.id));
                    setCustomVideoUrls((prev) => {
                        const next = { ...prev };
                        delete next[entry.id];
                        return next;
                    });
                    if (selectedSubtitleId === entry.id) setSelectedSubtitleId(null);
                    toast.success("Custom subtitle deleted");
                } catch (err) {
                    toast.error(apiErrorMessage(err, "Could not delete the subtitle"));
                }
            },
            "Delete"
        );
    }

    const customVideoSrc = selectedSubtitleId ? customVideoUrls[selectedSubtitleId] ?? null : null;
    const isVideoRecording = recording?.media_kind === "video";
    const selectedIndex = customSubtitles.findIndex((item) => item.id === selectedSubtitleId);
    const selectedLabel =
        selectedIndex >= 0 ? subtitleLabel(customSubtitles[selectedIndex], selectedIndex) : "Original";
    const customSubtitleOptions = customSubtitles.map((entry, index) => ({
        id: entry.id,
        label: subtitleLabel(entry, index),
    }));

    return (
        <div className="container d-flex flex-column gap-3 py-3">
            <div className="d-flex flex-wrap align-items-center gap-2">
                <button
                    type="button"
                    className="btn btn-outline-secondary btn-sm"
                    onClick={() => navigate("/dashboard")}
                >
                    Back to home
                </button>
                {recording && (
                    <>
                        <h1 className="h5 fw-semibold mb-0 text-break">
                            {recording.original_filename}
                            {recording.duration_seconds != null
                                ? ` · ${formatTime(recording.duration_seconds)}`
                                : ""}
                        </h1>
                        <span className={`badge ${statusClass(recording)}`}>
                            {isProcessing(recording) && (
                                <span className="spinner-border spinner-border-sm me-1" aria-hidden="true"></span>
                            )}
                            {statusLabel(recording)}
                        </span>
                        {recording.language && (
                            <span className="badge bg-body-secondary text-body border">
                                {languageName(recording.language)}
                            </span>
                        )}
                        <span className="badge bg-body-secondary text-body border">
                            {recording.diarize ? "Diarized" : "Transcribed"}
                        </span>
                    </>
                )}
            </div>

            {loading && (
                <div className="text-center py-5">
                    <div className="spinner-border" role="status" aria-label="Loading recording"></div>
                </div>
            )}

            {error && (
                <div className="alert alert-danger d-flex flex-wrap align-items-center justify-content-between gap-2">
                    <span>{error}</span>
                    <button type="button" className="btn btn-sm btn-outline-danger" onClick={() => void load()}>
                        Retry
                    </button>
                </div>
            )}

            {recording && recording.status === "failed" && (
                <div className="alert alert-danger">
                    <div className="fw-semibold">Processing failed</div>
                    <div>{recording.error_message || "Something went wrong while processing this file."}</div>
                </div>
            )}

            {recording && isProcessing(recording) && (
                <div className="alert alert-info d-flex align-items-center gap-2">
                    <span className="spinner-border spinner-border-sm" aria-hidden="true"></span>
                    <span>
                        {statusLabel(recording)}... this page updates automatically when the transcript is ready.
                    </span>
                </div>
            )}

            {recording && recording.status === "completed" && recording.transcript && (
                <>
                    {customVideoSrc ? (
                        <VideoPlayer
                            src={customVideoSrc}
                            title={recording.original_filename}
                            segments={recording.transcript?.segments}
                            speakerNames={recording.speaker_names}
                            mimeType="video/mp4"
                            hideCaptions
                        />
                    ) : isVideoRecording ? (
                        <VideoPlayer
                            src={subtitledSrc ?? audioUrl(recording.id)}
                            title={recording.original_filename}
                            segments={recording.transcript?.segments}
                            speakerNames={recording.speaker_names}
                            mimeType={
                                subtitledSrc
                                    ? "video/mp4"
                                    : VIDEO_MIME_TYPES[recording.file_type] ?? "video/mp4"
                            }
                        />
                    ) : viewAsVideo && canvasSrc ? (
                        <VideoPlayer
                            src={canvasSrc}
                            title={recording.original_filename}
                            segments={recording.transcript?.segments}
                            speakerNames={recording.speaker_names}
                            mimeType="video/mp4"
                        />
                    ) : (
                        <RecordingPlayer
                            src={audioUrl(recording.id)}
                            name={recording.original_filename}
                        />
                    )}

                    <div className="d-flex flex-wrap align-items-center justify-content-center gap-2">
                        {!isVideoRecording && (customVideoSrc || (viewAsVideo && canvasSrc)) && (
                            <>
                                <button
                                    type="button"
                                    className="btn btn-primary btn-sm"
                                    onClick={() => playerApi.togglePlay()}
                                >
                                    {isPlaying ? "Pause" : "Play"}
                                </button>
                                <div className="dropdown">
                                    <button
                                        className="btn btn-outline-secondary btn-sm dropdown-toggle"
                                        type="button"
                                        data-bs-toggle="dropdown"
                                        aria-expanded="false"
                                    >
                                        {playbackRate}x
                                    </button>
                                    <ul className="dropdown-menu">
                                        {SPEEDS.map((speed) => (
                                            <li key={speed}>
                                                <button
                                                    type="button"
                                                    className={`dropdown-item ${playbackRate === speed ? "active" : ""}`}
                                                    onClick={() => {
                                                        setPlaybackRate(speed);
                                                        playerApi.setPlaybackRate(speed);
                                                    }}
                                                >
                                                    {speed}x
                                                </button>
                                            </li>
                                        ))}
                                    </ul>
                                </div>
                            </>
                        )}
                        <div className="dropdown">
                            <button
                                ref={subtitleToggleRef}
                                className="btn btn-outline-secondary btn-sm dropdown-toggle"
                                type="button"
                                data-bs-toggle="dropdown"
                                data-bs-auto-close="outside"
                                data-bs-popper-config='{"strategy":"fixed"}'
                                aria-expanded="false"
                                disabled={applyingId !== null}
                            >
                                Subtitles: {selectedLabel}
                            </button>
                            <ul className="dropdown-menu" data-bs-popper-config='{"strategy":"fixed"}'>
                                <li>
                                    <button
                                        type="button"
                                        className={`dropdown-item ${selectedSubtitleId === null ? "active" : ""}`}
                                        onClick={() => handleSubtitleChange("original")}
                                    >
                                        Original
                                    </button>
                                </li>
                                {customSubtitles.length > 0 && (
                                    <li><hr className="dropdown-divider" /></li>
                                )}
                                {customSubtitles.map((entry, index) => {
                                    const label = subtitleLabel(entry, index);
                                    if (renamingId === entry.id) {
                                        return (
                                            <li key={entry.id} className="px-2 py-1">
                                                <form
                                                    className="d-flex gap-1"
                                                    onSubmit={(e) => {
                                                        e.preventDefault();
                                                        void handleRenameSubtitle(entry);
                                                    }}
                                                >
                                                    <input
                                                        className="form-control form-control-sm"
                                                        aria-label="Subtitle name"
                                                        value={renameValue}
                                                        maxLength={120}
                                                        autoFocus
                                                        onChange={(e) => setRenameValue(e.target.value)}
                                                    />
                                                    <button
                                                        type="submit"
                                                        className="btn btn-sm btn-primary"
                                                        disabled={savingRename}
                                                    >
                                                        Save
                                                    </button>
                                                    <button
                                                        type="button"
                                                        className="btn btn-sm btn-outline-secondary"
                                                        onClick={() => setRenamingId(null)}
                                                    >
                                                        Cancel
                                                    </button>
                                                </form>
                                            </li>
                                        );
                                    }
                                    return (
                                        <li key={entry.id} className="d-flex align-items-center">
                                            <button
                                                type="button"
                                                className={`dropdown-item flex-grow-1 ${selectedSubtitleId === entry.id ? "active" : ""}`}
                                                onClick={() => handleSubtitleChange(entry.id)}
                                            >
                                                {label}
                                            </button>
                                            <div className="dropdown">
                                                <button
                                                    type="button"
                                                    className="btn btn-sm btn-link text-body-secondary px-2"
                                                    data-bs-toggle="dropdown"
                                                    data-bs-popper-config='{"strategy":"fixed"}'
                                                    aria-label={`Options for ${label}`}
                                                    title="Rename or delete"
                                                >
                                                    &#8942;
                                                </button>
                                                <ul className="dropdown-menu dropdown-menu-end">
                                                    <li>
                                                        <button
                                                            type="button"
                                                            className="dropdown-item"
                                                            onClick={() => {
                                                                setRenamingId(entry.id);
                                                                setRenameValue(label);
                                                            }}
                                                        >
                                                            Rename subtitle
                                                        </button>
                                                    </li>
                                                    <li>
                                                        <button
                                                            type="button"
                                                            className="dropdown-item text-danger"
                                                            onClick={() => handleDeleteSubtitle(entry, label)}
                                                        >
                                                            Delete subtitle
                                                        </button>
                                                    </li>
                                                </ul>
                                            </div>
                                        </li>
                                    );
                                })}
                            </ul>
                        </div>
                        {applyingId && (
                            <span className="text-body-secondary small d-inline-flex align-items-center gap-1">
                                <span className="spinner-border spinner-border-sm" aria-hidden="true"></span>
                                Applying custom subtitle to the video...
                            </span>
                        )}
                        {selectedSubtitleId && customVideoSrc && (
                            <a
                                className="btn btn-sm btn-outline-secondary"
                                href={customSubtitleVideoUrl(id, selectedSubtitleId, true)}
                            >
                                Download video with custom subtitles
                            </a>
                        )}
                    </div>

                    <ul className="nav nav-tabs" role="tablist">
                        <li className="nav-item" role="presentation">
                            <button
                                type="button"
                                role="tab"
                                aria-selected={tab === "transcript"}
                                className={`nav-link ${tab === "transcript" ? "active" : ""}`}
                                onClick={() => setTab("transcript")}
                            >
                                Transcript
                            </button>
                        </li>
                        <li className="nav-item" role="presentation">
                            <button
                                type="button"
                                role="tab"
                                aria-selected={tab === "analysis"}
                                className={`nav-link ${tab === "analysis" ? "active" : ""}`}
                                onClick={() => setTab("analysis")}
                            >
                                Analysis
                            </button>
                        </li>
                    </ul>

                    {tab === "transcript" && (
                        <div className="d-flex flex-column gap-3">
                            <div className="d-flex flex-wrap justify-content-center align-items-center gap-2">
                                <Save
                                    recordingId={recording.id}
                                    customSubtitles={customSubtitleOptions}
                                />
                                {isVideoRecording ? (
                                    <SubtitleExport
                                        recordingId={recording.id}
                                        onGenerated={(url) => {
                                            setSubtitledSrc(url);
                                            setSelectedSubtitleId(null);
                                        }}
                                    />
                                ) : (
                                    <button
                                        type="button"
                                        className="btn btn-outline-primary"
                                        disabled={canvasBusy}
                                        onClick={() => void toggleVideoView()}
                                    >
                                        {canvasBusy
                                            ? "Preparing..."
                                            : viewAsVideo || customVideoSrc
                                                ? "Audio view"
                                                : "View as video"}
                                    </button>
                                )}
                                <CustomSubtitle
                                    recordingId={recording.id}
                                    onCreated={handleCustomSubtitleCreated}
                                />
                                <a
                                    className="btn btn-outline-secondary"
                                    href={audioUrl(recording.id, true)}
                                >
                                    Download {isVideoRecording ? "video" : "audio"}
                                </a>
                            </div>
                            <Transcript
                                recordingId={recording.id}
                                onSpeakerNamesChange={handleSpeakerNamesChange}
                            />
                        </div>
                    )}

                    {tab === "analysis" && (
                        <AnalysisPanel
                            key={recording.id}
                            recordingId={recording.id}
                            speakerNames={speakerNames}
                            onSeek={(time) => playerApi.seek(time)}
                        />
                    )}
                </>
            )}
        </div>
    );
}
