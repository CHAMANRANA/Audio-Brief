import { useState } from "react";
import { toast } from "react-toastify";
import { apiErrorMessage, identifySpeakers } from "../api/client";
import type { SpeakerSuggestion } from "../types";

interface IdentifySpeakersProps {
    recordingId: string;
    records: Record<string, string>;
    onApply: (names: Record<string, string>) => void | Promise<void>;
}

export function IdentifySpeakers({ recordingId, records, onApply }: IdentifySpeakersProps) {
    const [busy, setBusy] = useState(false);
    const [suggestions, setSuggestions] = useState<SpeakerSuggestion[] | null>(null);
    const [selected, setSelected] = useState<Record<string, boolean>>({});
    const [model, setModel] = useState<string | null>(null);

    async function identify() {
        setBusy(true);
        try {
            const out = await identifySpeakers(recordingId);
            setSuggestions(out.suggestions);
            setModel(out.model);
            const initial: Record<string, boolean> = {};
            for (const item of out.suggestions) {
                initial[item.speaker] = Boolean(item.name);
            }
            setSelected(initial);
            if (!out.suggestions.some((item) => item.name)) {
                toast.info("No speaker names could be identified from the transcript");
            }
        } catch (error) {
            toast.error(apiErrorMessage(error, "Could not identify speakers"));
        } finally {
            setBusy(false);
        }
    }

    async function apply() {
        if (!suggestions) return;
        const next = { ...records };
        let changed = 0;
        for (const item of suggestions) {
            if (item.name && selected[item.speaker]) {
                next[item.speaker] = item.name;
                changed += 1;
            }
        }
        if (changed === 0) {
            toast.info("Select at least one speaker name to apply");
            return;
        }
        await onApply(next);
        toast.success(`Updated ${changed} speaker name${changed === 1 ? "" : "s"}`);
        setSuggestions(null);
    }

    const selectedCount = suggestions
        ? suggestions.filter((item) => item.name && selected[item.speaker]).length
        : 0;

    return (
        <>
            <button
                type="button"
                className="btn btn-outline-primary"
                disabled={busy}
                onClick={() => void identify()}
            >
                {busy ? (
                    <>
                        <span className="spinner-border spinner-border-sm me-1" aria-hidden="true"></span>
                        Identifying...
                    </>
                ) : (
                    "Identify speakers"
                )}
            </button>

            {suggestions && (
                <div className="w-100">
                    <div className="card bg-body-tertiary text-start">
                        <div className="card-body d-flex flex-column gap-2">
                            <div className="d-flex flex-wrap justify-content-between align-items-center gap-2">
                                <span className="fw-semibold">Suggested speaker names</span>
                                {model && <span className="small text-body-secondary">{model}</span>}
                            </div>
                            <ul className="list-group">
                                {suggestions.map((item) => (
                                    <li key={item.speaker} className="list-group-item bg-body">
                                        <div className="form-check d-flex align-items-start gap-2">
                                            <input
                                                className="form-check-input mt-1"
                                                type="checkbox"
                                                id={`identify-${item.speaker}`}
                                                disabled={!item.name}
                                                checked={Boolean(item.name && selected[item.speaker])}
                                                onChange={(e) =>
                                                    setSelected((prev) => ({
                                                        ...prev,
                                                        [item.speaker]: e.target.checked,
                                                    }))
                                                }
                                            />
                                            <label
                                                className="form-check-label flex-grow-1"
                                                htmlFor={`identify-${item.speaker}`}
                                            >
                                                <span className="fw-semibold">{item.speaker}</span>
                                                {" → "}
                                                {item.name ? (
                                                    <span>{item.name}</span>
                                                ) : (
                                                    <span className="text-body-secondary fst-italic">
                                                        no name found
                                                    </span>
                                                )}
                                                {item.reason && (
                                                    <div className="small text-body-secondary">{item.reason}</div>
                                                )}
                                            </label>
                                        </div>
                                    </li>
                                ))}
                            </ul>
                            <div className="d-flex flex-wrap gap-2">
                                <button
                                    type="button"
                                    className="btn btn-success btn-sm"
                                    disabled={selectedCount === 0}
                                    onClick={() => void apply()}
                                >
                                    Apply selected ({selectedCount})
                                </button>
                                <button
                                    type="button"
                                    className="btn btn-outline-secondary btn-sm"
                                    onClick={() => setSuggestions(null)}
                                >
                                    Cancel
                                </button>
                            </div>
                        </div>
                    </div>
                </div>
            )}
        </>
    );
}
