import { useCallback, useEffect, useRef, useState } from "react";
import { useNavigate, useParams } from "react-router";
import { useAtomValue, useSetAtom } from "jotai";
import { toast } from "react-toastify";
import { apiErrorMessage, audioUrl, canvasVideoUrl, createCanvasVideo, getRecording, updateSpeakerNames } from "../api/client";
import type { RecordingDetail } from "../types";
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
import { segmentsAtom, diarizeAtom, playerApiAtom } from "../atoms/playerAtoms";
import { speakerAtom } from "../atoms/speakerAtom";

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

function ResultView({ id }: { id: string }) {
    const navigate = useNavigate();
    const [recording, setRecording] = useState<RecordingDetail | null>(null);
    const [loading, setLoading] = useState(true);
    const [error, setError] = useState<string | null>(null);
    const [tab, setTab] = useState<"transcript" | "analysis">("transcript");
    const [subtitledSrc, setSubtitledSrc] = useState<string | null>(null);
    const [customVideoSrc, setCustomVideoSrc] = useState<string | null>(null);
    const [canvasSrc, setCanvasSrc] = useState<string | null>(null);
    const [viewAsVideo, setViewAsVideo] = useState(false);
    const [canvasBusy, setCanvasBusy] = useState(false);

    const setSegments = useSetAtom(segmentsAtom);
    const setDiarize = useSetAtom(diarizeAtom);
    const setRecords = useSetAtom(speakerAtom);
    const playerApi = useAtomValue(playerApiAtom);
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
                        {statusLabel(recording)}… this page updates automatically when the transcript is ready.
                    </span>
                </div>
            )}

            {recording && recording.status === "completed" && recording.transcript && (
                <>
                    {recording.media_kind === "video" ? (
                        <VideoPlayer
                            src={customVideoSrc ?? subtitledSrc ?? audioUrl(recording.id)}
                            title={recording.original_filename}
                            segments={recording.transcript?.segments}
                            speakerNames={recording.speaker_names}
                            mimeType={
                                customVideoSrc || subtitledSrc
                                    ? "video/mp4"
                                    : VIDEO_MIME_TYPES[recording.file_type] ?? "video/mp4"
                            }
                            hideCaptions={Boolean(customVideoSrc)}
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
                                <Save />
                                {recording.media_kind === "video" ? (
                                    <SubtitleExport
                                        recordingId={recording.id}
                                        onGenerated={(url) => {
                                            setSubtitledSrc(url);
                                            setCustomVideoSrc(null);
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
                                            : viewAsVideo
                                                ? "Audio view"
                                                : "View as video"}
                                    </button>
                                )}
                                <CustomSubtitle
                                    recordingId={recording.id}
                                    mediaKind={recording.media_kind}
                                    onApplied={setCustomVideoSrc}
                                />
                                <a
                                    className="btn btn-outline-secondary"
                                    href={audioUrl(recording.id, true)}
                                >
                                    Download {recording.media_kind === "video" ? "video" : "audio"}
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
