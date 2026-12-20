import { useEffect, useMemo, useRef, useState } from "react";
import { getOpenRouterModels } from "../api/client";
import type { OpenRouterModel } from "../types";

const MAX_VISIBLE = 100;

function formatContext(length: number | null): string {
    if (!length) return "";
    if (length >= 1_000_000) return `${(length / 1_000_000).toFixed(1)}M ctx`;
    if (length >= 1000) return `${Math.round(length / 1000)}k ctx`;
    return `${length} ctx`;
}

interface Props {
    value: string;
    onChange: (value: string) => void;
    id?: string;
}

export function ModelSelect({ value, onChange, id = "openrouterModel" }: Props) {
    const [models, setModels] = useState<OpenRouterModel[] | null>(null);
    const [error, setError] = useState<string | null>(null);
    const [open, setOpen] = useState(false);
    const [highlight, setHighlight] = useState(0);
    const containerRef = useRef<HTMLDivElement | null>(null);

    useEffect(() => {
        let active = true;
        getOpenRouterModels()
            .then((data) => {
                if (active) setModels(data);
            })
            .catch((err) => {
                if (active) setError(err instanceof Error ? err.message : "Failed to load models");
            });
        return () => {
            active = false;
        };
    }, []);

    useEffect(() => {
        function handleOutside(e: MouseEvent) {
            if (containerRef.current && !containerRef.current.contains(e.target as Node)) {
                setOpen(false);
            }
        }
        document.addEventListener("mousedown", handleOutside);
        return () => document.removeEventListener("mousedown", handleOutside);
    }, []);

    const filtered = useMemo(() => {
        if (!models) return [];
        const q = value.trim().toLowerCase();
        if (!q) return models;
        return models.filter(
            (m) => m.id.toLowerCase().includes(q) || m.name.toLowerCase().includes(q)
        );
    }, [models, value]);

    const visible = filtered.slice(0, MAX_VISIBLE);
    const activeIndex = Math.min(highlight, Math.max(0, visible.length - 1));
    const selected = models?.find((m) => m.id === value) ?? null;

    function selectModel(model: OpenRouterModel) {
        onChange(model.id);
        setOpen(false);
    }

    function handleKeyDown(e: React.KeyboardEvent<HTMLInputElement>) {
        if (e.key === "ArrowDown") {
            e.preventDefault();
            setOpen(true);
            setHighlight(Math.min(activeIndex + 1, Math.max(0, visible.length - 1)));
        } else if (e.key === "ArrowUp") {
            e.preventDefault();
            setOpen(true);
            setHighlight(Math.max(activeIndex - 1, 0));
        } else if (e.key === "Enter") {
            if (open && visible[activeIndex]) {
                e.preventDefault();
                selectModel(visible[activeIndex]);
            }
        } else if (e.key === "Escape") {
            setOpen(false);
        }
    }

    return (
        <div className="position-relative" ref={containerRef}>
            <div className="input-group">
                <input
                    id={id}
                    type="text"
                    className="form-control"
                    role="combobox"
                    aria-expanded={open}
                    aria-controls={`${id}-list`}
                    aria-autocomplete="list"
                    autoComplete="off"
                    placeholder="Search models, e.g. gpt-4o-mini or claude"
                    value={value}
                    onChange={(e) => {
                        onChange(e.target.value);
                        setOpen(true);
                        setHighlight(0);
                    }}
                    onFocus={() => setOpen(true)}
                    onKeyDown={handleKeyDown}
                    required
                />
                {models === null && !error && (
                    <span className="input-group-text">
                        <span className="spinner-border spinner-border-sm" aria-hidden="true"></span>
                    </span>
                )}
            </div>

            {open && (
                <ul
                    id={`${id}-list`}
                    role="listbox"
                    className="list-group position-absolute w-100 shadow-sm"
                    style={{ zIndex: 1050, maxHeight: 320, overflowY: "auto", top: "100%" }}
                >
                    {error && (
                        <li className="list-group-item small text-danger">
                            Could not load the model list ({error}). You can still type a model id
                            manually.
                        </li>
                    )}
                    {!error && models === null && (
                        <li className="list-group-item small text-body-secondary">Loading models…</li>
                    )}
                    {!error && models !== null && visible.length === 0 && (
                        <li className="list-group-item small text-body-secondary">
                            No models match "{value}". You can still use this as a custom model id.
                        </li>
                    )}
                    {visible.map((model, idx) => (
                        <li key={model.id}>
                            <button
                                type="button"
                                role="option"
                                aria-selected={model.id === value}
                                className={`list-group-item list-group-item-action py-2 ${
                                    idx === activeIndex ? "active" : ""
                                }`}
                                onMouseEnter={() => setHighlight(idx)}
                                onMouseDown={(e) => e.preventDefault()}
                                onClick={() => selectModel(model)}
                            >
                                <div className="d-flex justify-content-between gap-2">
                                    <span className="fw-semibold text-break">{model.name}</span>
                                    {model.context_length != null && (
                                        <span className="small text-nowrap opacity-75">
                                            {formatContext(model.context_length)}
                                        </span>
                                    )}
                                </div>
                                <div className="small opacity-75 text-break">{model.id}</div>
                            </button>
                        </li>
                    ))}
                    {filtered.length > MAX_VISIBLE && (
                        <li className="list-group-item small text-body-secondary">
                            Showing {MAX_VISIBLE} of {filtered.length} models — type to narrow the list.
                        </li>
                    )}
                </ul>
            )}

            {selected && (
                <div className="form-text">
                    {selected.name}
                    {selected.context_length != null ? ` · ${formatContext(selected.context_length)}` : ""}
                </div>
            )}
        </div>
    );
}
