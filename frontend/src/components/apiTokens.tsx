import { useEffect, useState } from "react";
import { toast } from "react-toastify";
import { clearSecret, getSecrets, setSecret, verifySecret } from "../api/client";
import type { SecretStatus, SecretVerifyResult } from "../types";
import { confirmToast } from "../utils/confirmToast";

interface SecretMeta {
    key: string;
    title: string;
    help: string;
    placeholder: string;
}

const SECRETS: SecretMeta[] = [
    {
        key: "hf_token",
        title: "Hugging Face token",
        help: "Required for diarization (speaker separation). Create a token at huggingface.co/settings/tokens and accept the pyannote/speaker-diarization-community-1 model license.",
        placeholder: "hf_...",
    },
    {
        key: "openrouter_api_key",
        title: "OpenRouter API key",
        help: "Required for the Analysis tab. Create a key at openrouter.ai/keys.",
        placeholder: "sk-or-...",
    },
];

interface CardState {
    draft: string;
    busy: "save" | "check" | "clear" | null;
    verify: SecretVerifyResult | null;
}

const EMPTY_CARD: CardState = { draft: "", busy: null, verify: null };

export function ApiTokens() {
    const [statuses, setStatuses] = useState<Record<string, SecretStatus> | null>(null);
    const [cards, setCards] = useState<Record<string, CardState>>({});
    const [error, setError] = useState<string | null>(null);

    useEffect(() => {
        let active = true;
        getSecrets()
            .then((list) => {
                if (!active) return;
                const map: Record<string, SecretStatus> = {};
                for (const item of list) map[item.key] = item;
                setStatuses(map);
            })
            .catch((err) => {
                if (active) setError(err instanceof Error ? err.message : "Failed to load tokens");
            });
        return () => {
            active = false;
        };
    }, []);

    function card(key: string): CardState {
        return cards[key] ?? EMPTY_CARD;
    }

    function updateCard(key: string, patch: Partial<CardState>) {
        setCards((prev) => ({ ...prev, [key]: { ...card(key), ...patch } }));
    }

    async function handleSave(meta: SecretMeta) {
        const value = card(meta.key).draft.trim();
        if (!value) return;
        updateCard(meta.key, { busy: "save", verify: null });
        try {
            const saved = await setSecret(meta.key, value);
            setStatuses((prev) => ({ ...(prev ?? {}), [meta.key]: saved }));
            updateCard(meta.key, { draft: "", busy: null });
            toast.success(`${meta.title} saved`);
        } catch (err) {
            updateCard(meta.key, { busy: null });
            toast.error(err instanceof Error ? err.message : `Failed to save ${meta.title}`);
        }
    }

    async function handleCheck(meta: SecretMeta) {
        updateCard(meta.key, { busy: "check", verify: null });
        try {
            const result = await verifySecret(meta.key);
            updateCard(meta.key, { busy: null, verify: result });
            if (result.valid) {
                toast.success(result.detail);
            } else {
                toast.error(result.detail);
            }
        } catch (err) {
            updateCard(meta.key, { busy: null });
            toast.error(err instanceof Error ? err.message : `Failed to check ${meta.title}`);
        }
    }

    function handleClear(meta: SecretMeta) {
        confirmToast(
            `Clear the saved ${meta.title}? Diarization and analysis will stop working until a new token is added.`,
            async () => {
                updateCard(meta.key, { busy: "clear", verify: null });
                try {
                    await clearSecret(meta.key);
                    setStatuses((prev) => ({
                        ...(prev ?? {}),
                        [meta.key]: {
                            key: meta.key,
                            configured: false,
                            masked: null,
                            updated_at: null,
                        },
                    }));
                    updateCard(meta.key, { busy: null });
                    toast.success(`${meta.title} cleared`);
                } catch (err) {
                    updateCard(meta.key, { busy: null });
                    toast.error(err instanceof Error ? err.message : `Failed to clear ${meta.title}`);
                }
            },
            "Clear"
        );
    }

    if (error) {
        return <div className="alert alert-danger">{error}</div>;
    }

    if (statuses === null) {
        return (
            <div className="text-center py-3">
                <div className="spinner-border spinner-border-sm" role="status" aria-label="Loading tokens"></div>
            </div>
        );
    }

    return (
        <div className="d-flex flex-column gap-3">
            {SECRETS.map((meta) => {
                const status = statuses[meta.key];
                const state = card(meta.key);
                const configured = status?.configured ?? false;
                const busy = state.busy !== null;
                return (
                    <div key={meta.key} className="border rounded p-3">
                        <div className="d-flex flex-wrap justify-content-between align-items-center gap-2 mb-2">
                            <label htmlFor={`secret-${meta.key}`} className="form-label fw-semibold mb-0">
                                {meta.title}
                            </label>
                            {configured ? (
                                <span className="badge text-bg-success">
                                    Configured{status?.masked ? ` · ${status.masked}` : ""}
                                </span>
                            ) : (
                                <span className="badge text-bg-secondary">Not set</span>
                            )}
                        </div>

                        <div className="input-group">
                            <input
                                id={`secret-${meta.key}`}
                                type="password"
                                className="form-control"
                                autoComplete="off"
                                placeholder={configured ? status?.masked ?? "••••" : meta.placeholder}
                                value={state.draft}
                                onChange={(e) => updateCard(meta.key, { draft: e.target.value })}
                                disabled={busy}
                            />
                            <button
                                type="button"
                                className="btn btn-primary"
                                onClick={() => void handleSave(meta)}
                                disabled={busy || state.draft.trim() === ""}
                            >
                                {state.busy === "save" ? "Saving..." : "Save"}
                            </button>
                            <button
                                type="button"
                                className="btn btn-outline-secondary"
                                onClick={() => void handleCheck(meta)}
                                disabled={busy || !configured}
                            >
                                {state.busy === "check" ? "Checking..." : "Check"}
                            </button>
                            <button
                                type="button"
                                className="btn btn-outline-danger"
                                onClick={() => handleClear(meta)}
                                disabled={busy || !configured}
                            >
                                {state.busy === "clear" ? "Clearing..." : "Clear"}
                            </button>
                        </div>

                        <div className="form-text">{meta.help}</div>

                        {state.verify && (
                            <div
                                className={`alert ${state.verify.valid ? "alert-success" : "alert-danger"} py-2 mt-2 mb-0 small`}
                            >
                                {state.verify.detail}
                            </div>
                        )}
                    </div>
                );
            })}
        </div>
    );
}
