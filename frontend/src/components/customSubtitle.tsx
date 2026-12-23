import { useState } from "react";
import { toast } from "react-toastify";
import { apiErrorMessage, generateCustomSubtitles } from "../api/client";
import type { CustomSubtitleOut } from "../types";

interface CustomSubtitleProps {
    recordingId: string;
    /** Adds the new subtitle to the list, selects it and applies it to the video. */
    onCreated: (entry: CustomSubtitleOut) => Promise<void>;
}

const EXAMPLE =
    "Speaker 1: bold yellow text at the top of the screen. Speaker 2: italic cyan text at the bottom.";

const SUCCESS_MESSAGE = "Custom subtitle generated successfully — view it in the video";

function downloadAss(result: CustomSubtitleOut) {
    const blob = new Blob([result.content], { type: "text/x-ssa;charset=utf-8" });
    const url = URL.createObjectURL(blob);
    const link = document.createElement("a");
    link.href = url;
    link.download = result.filename;
    link.click();
    setTimeout(() => URL.revokeObjectURL(url), 10000);
}

export function CustomSubtitle({ recordingId, onCreated }: CustomSubtitleProps) {
    const [open, setOpen] = useState(false);
    const [instructions, setInstructions] = useState("");
    const [busy, setBusy] = useState(false);
    const [applying, setApplying] = useState(false);
    const [result, setResult] = useState<CustomSubtitleOut | null>(null);
    const [message, setMessage] = useState<{ kind: "success" | "warning"; text: string } | null>(
        null
    );

    async function generate() {
        const text = instructions.trim();
        if (!text) {
            toast.info("Describe how the subtitles should look");
            return;
        }
        setBusy(true);
        setMessage(null);
        try {
            const out = await generateCustomSubtitles(recordingId, text);
            setResult(out);
            downloadAss(out);

            setApplying(true);
            try {
                await onCreated(out);
                setMessage({ kind: "success", text: SUCCESS_MESSAGE });
                toast.success(SUCCESS_MESSAGE);
            } catch (error) {
                const detail = apiErrorMessage(error, "unknown error");
                const warning = `Custom subtitle generated, but it could not be applied to the video: ${detail}`;
                setMessage({ kind: "warning", text: warning });
                toast.error(warning);
            } finally {
                setApplying(false);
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
                                stay exactly the same. The styled subtitle is then burned into the video so you
                                can view it. Every generation is kept in the subtitles dropdown.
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
                                    {result.styles.length > 0
                                        ? ` · styles: ${result.styles.join(", ")}`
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
