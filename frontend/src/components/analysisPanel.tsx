import { useCallback, useEffect, useState } from "react";
import { toast } from "react-toastify";
import { generateAnalysis, getAnalysis } from "../api/client";
import type { AnalysisOut } from "../types";
import { formatTime } from "../utils/formatTime";

interface Props {
    recordingId: string;
    speakerNames: Record<string, string>;
    onSeek?: (time: number) => void;
}

export function AnalysisPanel({ recordingId, speakerNames, onSeek }: Props) {
    const [analysis, setAnalysis] = useState<AnalysisOut | null>(null);
    const [loading, setLoading] = useState(true);
    const [starting, setStarting] = useState(false);
    const [error, setError] = useState<string | null>(null);

    const applyAnalysis = useCallback((data: AnalysisOut) => {
        setAnalysis(data);
        setError(null);
    }, []);

    const load = useCallback(async () => {
        try {
            applyAnalysis(await getAnalysis(recordingId));
        } catch (err) {
            setError(err instanceof Error ? err.message : "Failed to load analysis");
        } finally {
            setLoading(false);
        }
    }, [recordingId, applyAnalysis]);

    useEffect(() => {
        let active = true;
        getAnalysis(recordingId)
            .then((data) => {
                if (active) applyAnalysis(data);
            })
            .catch((err) => {
                if (active) setError(err instanceof Error ? err.message : "Failed to load analysis");
            })
            .finally(() => {
                if (active) setLoading(false);
            });
        return () => {
            active = false;
        };
    }, [recordingId, applyAnalysis]);

    useEffect(() => {
        if (analysis?.status !== "pending") return;
        const timer = window.setInterval(load, 1500);
        return () => window.clearInterval(timer);
    }, [analysis?.status, load]);

    async function handleGenerate() {
        setStarting(true);
        try {
            const data = await generateAnalysis(recordingId);
            setAnalysis(data);
            if (data.status === "completed") {
                toast.success("Analysis ready");
            }
        } catch (err) {
            toast.error(err instanceof Error ? err.message : "Failed to start analysis");
        } finally {
            setStarting(false);
        }
    }

    const display = (speaker: string) => speakerNames[speaker] ?? speaker;

    if (loading) {
        return (
            <div className="text-center py-4">
                <div className="spinner-border" role="status" aria-label="Loading analysis"></div>
            </div>
        );
    }

    if (error) {
        return <div className="alert alert-danger">{error}</div>;
    }

    const talkTime = analysis?.talk_time ?? [];
    const result = analysis?.result ?? null;
    const status = analysis?.status ?? "none";

    return (
        <div className="d-flex flex-column gap-4">
            {talkTime.length > 0 && (
                <section>
                    <h3 className="h6 fw-semibold">Talk time</h3>
                    <div className="d-flex flex-column gap-2">
                        {talkTime.map((item) => (
                            <div key={item.speaker}>
                                <div className="d-flex justify-content-between small">
                                    <span>{display(item.speaker)}</span>
                                    <span className="text-body-secondary">
                                        {formatTime(item.seconds)}s · {item.percent}%
                                    </span>
                                </div>
                                <div className="progress" style={{ height: "8px" }}>
                                    <div
                                        className="progress-bar"
                                        style={{ width: `${Math.min(100, item.percent)}%` }}
                                    />
                                </div>
                            </div>
                        ))}
                    </div>
                </section>
            )}

            <section>
                <div className="d-flex flex-wrap align-items-center gap-2 mb-2">
                    <h3 className="h6 fw-semibold mb-0">AI analysis</h3>
                    {status === "completed" && (
                        <span className="badge text-bg-success">Completed</span>
                    )}
                    {status === "pending" && (
                        <span className="badge text-bg-warning">
                            <span className="spinner-border spinner-border-sm me-1" aria-hidden="true"></span>
                            Generating
                        </span>
                    )}
                    {status === "failed" && <span className="badge text-bg-danger">Failed</span>}
                </div>

                {status === "none" && (
                    <div className="border rounded p-3 bg-body-tertiary">
                        <p className="mb-2">
                            Generate a summary, key points, decisions, action items and speaker-wise analysis
                            from this transcript.
                        </p>
                        <button
                            type="button"
                            className="btn btn-primary btn-sm"
                            onClick={handleGenerate}
                            disabled={starting}
                        >
                            {starting ? "Starting…" : "Generate analysis"}
                        </button>
                    </div>
                )}

                {status === "pending" && (
                    <p className="text-body-secondary mb-0">
                        Analysis is being generated. This can take a little while for long recordings.
                    </p>
                )}

                {status === "failed" && (
                    <div className="alert alert-danger d-flex flex-wrap align-items-center justify-content-between gap-2">
                        <span>{analysis?.error_message || "Analysis failed."}</span>
                        <button type="button" className="btn btn-sm btn-outline-danger" onClick={handleGenerate} disabled={starting}>
                            Try again
                        </button>
                    </div>
                )}

                {status === "completed" && result && (
                    <div className="d-flex flex-column gap-3">
                        <div>
                            <h4 className="h6 fw-semibold">Short summary</h4>
                            <p className="mb-0">{result.short_summary}</p>
                        </div>

                        <div>
                            <h4 className="h6 fw-semibold">Detailed summary</h4>
                            <p className="mb-0" style={{ whiteSpace: "pre-line" }}>{result.detailed_summary}</p>
                        </div>

                        {result.key_points.length > 0 && (
                            <div>
                                <h4 className="h6 fw-semibold">Key points</h4>
                                <ul className="mb-0">
                                    {result.key_points.map((point, idx) => (
                                        <li key={idx}>{point}</li>
                                    ))}
                                </ul>
                            </div>
                        )}

                        {result.topics.length > 0 && (
                            <div>
                                <h4 className="h6 fw-semibold">Topics</h4>
                                <div className="d-flex flex-wrap gap-2">
                                    {result.topics.map((topic, idx) => (
                                        <span key={idx} className="badge bg-body-secondary text-body border">{topic}</span>
                                    ))}
                                </div>
                            </div>
                        )}

                        {result.decisions.length > 0 && (
                            <div>
                                <h4 className="h6 fw-semibold">Decisions</h4>
                                <ul className="mb-0">
                                    {result.decisions.map((decision, idx) => (
                                        <li key={idx}>{decision}</li>
                                    ))}
                                </ul>
                            </div>
                        )}

                        {result.action_items.length > 0 && (
                            <div>
                                <h4 className="h6 fw-semibold">Action items</h4>
                                <ul className="list-group">
                                    {result.action_items.map((item, idx) => (
                                        <li key={idx} className="list-group-item d-flex flex-wrap justify-content-between gap-2">
                                            <div>
                                                <div>{item.task}</div>
                                                <div className="small text-body-secondary">
                                                    {item.owner ? `Owner: ${item.owner}` : "Owner: —"}
                                                    {item.due ? ` · Due: ${item.due}` : ""}
                                                </div>
                                            </div>
                                            {item.timestamp != null && (
                                                <button
                                                    type="button"
                                                    className="btn btn-sm btn-outline-secondary align-self-start"
                                                    onClick={() => onSeek?.(item.timestamp as number)}
                                                >
                                                    {formatTime(item.timestamp)}s
                                                </button>
                                            )}
                                        </li>
                                    ))}
                                </ul>
                            </div>
                        )}

                        {result.speaker_analysis.length > 0 && (
                            <div>
                                <h4 className="h6 fw-semibold">Speaker-wise analysis</h4>
                                <div className="d-flex flex-column gap-2">
                                    {result.speaker_analysis.map((speaker, idx) => (
                                        <div key={idx} className="border rounded p-3">
                                            <div className="fw-semibold mb-1">{display(speaker.speaker)}</div>
                                            <p className="mb-2">{speaker.summary}</p>
                                            {speaker.key_points.length > 0 && (
                                                <ul className="mb-2">
                                                    {speaker.key_points.map((point, pIdx) => (
                                                        <li key={pIdx}>{point}</li>
                                                    ))}
                                                </ul>
                                            )}
                                            {speaker.action_items.length > 0 && (
                                                <ul className="mb-0">
                                                    {speaker.action_items.map((task, tIdx) => (
                                                        <li key={tIdx}>{task}</li>
                                                    ))}
                                                </ul>
                                            )}
                                        </div>
                                    ))}
                                </div>
                            </div>
                        )}

                        {analysis?.model && (
                            <div className="small text-body-secondary">
                                Generated with {analysis.model}
                                {analysis.created_at ? ` · ${new Date(analysis.created_at).toLocaleString()}` : ""}
                            </div>
                        )}
                    </div>
                )}
            </section>
        </div>
    );
}
