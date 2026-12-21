import { useState } from "react";
import { toast } from "react-toastify";
import {
    apiErrorMessage,
    applyCustomSubtitles,
    customVideoUrl,
    generateCustomSubtitles,
} from "../api/client";
import type { CustomSubtitleOut } from "../types";

interface CustomSubtitleProps {
    recordingId: string;
    mediaKind: "audio" | "video";
    /** Called with the URL of the video that has the custom subtitle burned in. */
    onApplied?: (url: string) => void;
}

const EXAMPLE =
    "Speaker 1: bold yellow text at the top of the screen. Speaker 2: italic cyan text at the bottom.";

const VIDEO_MESSAGE = "Custom subtitle generated successfully — view it in the video";
const AUDIO_MESSAGE =
    "Custom subtitle generated successfully — download the .ASS file to use it in your video player";

function downloadAss(result: CustomSubtitleOut) {
    const blob = new Blob([result.content], { type: "text/x-ssa;charset=utf-8" });
    const url = URL.createObjectURL(blob);
    const link = document.createElement("a");
    link.href = url;
    link.download = result.filename;
    link.click();
    setTimeout(() => URL.revokeObjectURL(url), 10000);
}

function styleNames(content: string): string[] {
    return content
        .split(/\r?\n/)
        .filter((line) => line.startsWith("Style:"))
        .map((line) => line.slice("Style:".length).split(",")[0].trim())
        .filter(Boolean);
}

export function CustomSubtitle({ recordingId, mediaKind, onApplied }: CustomSubtitleProps) {
    const [open, setOpen] = useState(false);
    const [instructions, setInstructions] = useState("");
    const [busy, setBusy] = useState(false);
    const [applying, setApplying] = useState(false);
    const [result, setResult] = useState<CustomSubtitleOut | null>(null);
    const [message, setMessage] = useState<{ kind: "success" | "warning"; text: string } | null>(
        null
    );
    const [applied, setApplied] = useState(false);

    async function generate() {
        const text = instructions.trim();
        if (!text) {
            toast.info("Describe how the subtitles should look");
            return;
        }
        setBusy(true);
        setMessage(null);
        setApplied(false);
        try {
            const out = await generateCustomSubtitles(recordingId, text);
            setResult(out);
            downloadAss(out);

            if (mediaKind === "video") {
                setApplying(true);
                try {
                    await applyCustomSubtitles(recordingId);
                    onApplied?.(`${customVideoUrl(recordingId)}?t=${Date.now()}`);
                    setApplied(true);
                    setMessage({ kind: "success", text: VIDEO_MESSAGE });
                    toast.success(VIDEO_MESSAGE);
                } catch (error) {
                    const detail = apiErrorMessage(error, "unknown error");
                    const warning = `Custom subtitle generated, but it could not be applied to the video: ${detail}`;
                    setMessage({ kind: "warning", text: warning });
                    toast.error(warning);
                } finally {
                    setApplying(false);
                }
            } else {
                setMessage({ kind: "success", text: AUDIO_MESSAGE });
                toast.success(AUDIO_MESSAGE);
            }
        } catch (error) {
            toast.error(apiErrorMessage(error, "Could not generate the custom subtitle"));
        } finally {
            setBusy(false);
        }
    }

    return (
        <>
            <button
                type="button"
                className="btn btn-outline-primary"
                aria-expanded={open}
                onClick={() => setOpen((value) => !value)}
            >
                Custom subtitle
            </button>

            {open && (
                <div className="w-100 d-flex justify-content-center">
                    <div className="card bg-body-tertiary text-start" style={{ maxWidth: "40rem", width: "100%" }}>
                        <div className="card-body d-flex flex-column gap-2">
                            <label htmlFor="customSubtitleStyle" className="form-label fw-semibold mb-0">
                                Describe the style for each speaker
                            </label>
                            <textarea
                                id="customSubtitleStyle"
                                className="form-control"
                                rows={3}
                                maxLength={4000}
                                placeholder={EXAMPLE}
                                value={instructions}
                                onChange={(e) => setInstructions(e.target.value)}
                                disabled={busy}
                            />
                            <div className="form-text mt-0">
                                Generates an .ASS subtitle with only the formatting changed — text and timings
                                stay exactly the same.
                                {mediaKind === "video"
                                    ? " The styled subtitle is then burned into the video so you can view it."
                                    : ""}
                            </div>
                            <div className="d-flex flex-wrap align-items-center gap-2">
                                <button
                                    type="button"
                                    className="btn btn-primary"
                                    disabled={busy}
                                    onClick={() => void generate()}
                                >
                                    {busy ? (
                                        <>
                                            <span
                                                className="spinner-border spinner-border-sm me-1"
                                                aria-hidden="true"
                                            ></span>
                                            {applying ? "Applying to video..." : "Generating..."}
                                        </>
                                    ) : (
                                        "Generate .ASS"
                                    )}
                                </button>
                                {result && (
                                    <button
                                        type="button"
                                        className="btn btn-outline-secondary"
                                        onClick={() => downloadAss(result)}
                                    >
                                        Download {result.filename}
                                    </button>
                                )}
                                {applied && (
                                    <a
                                        className="btn btn-outline-secondary"
                                        href={customVideoUrl(recordingId, true)}
                                    >
                                        Download video with custom subtitles
                                    </a>
                                )}
                            </div>
                            {message && (
                                <div
                                    className={`alert alert-${message.kind} py-2 mb-0 small`}
                                    role="alert"
                                >
                                    {message.text}
                                </div>
                            )}
                            {result && (
                                <div className="small text-body-secondary">
                                    Generated with {result.model}
                                    {styleNames(result.content).length > 0
                                        ? ` · styles: ${styleNames(result.content).join(", ")}`
                                        : ""}
                                </div>
                            )}
                        </div>
                    </div>
                </div>
            )}
        </>
    );
}
