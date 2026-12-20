import { useEffect, useState } from "react";
import { toast } from "react-toastify";
import { getSettings, updateSettings } from "../api/client";
import type { AppSettings } from "../types";
import { LANGUAGES, languageLabel } from "../utils/languages";
import { ModelSelect } from "../components/modelSelect";

const ONE_HOUR_CHARS = 54000;

export function Configure() {
    const [settings, setSettings] = useState<AppSettings | null>(null);
    const [loading, setLoading] = useState(true);
    const [saving, setSaving] = useState(false);
    const [error, setError] = useState<string | null>(null);

    useEffect(() => {
        getSettings()
            .then((data) => setSettings(data))
            .catch((err) => setError(err instanceof Error ? err.message : "Failed to load settings"))
            .finally(() => setLoading(false));
    }, []);

    async function handleSubmit(e: React.FormEvent<HTMLFormElement>) {
        e.preventDefault();
        if (!settings) return;
        setSaving(true);
        try {
            const saved = await updateSettings(settings);
            setSettings(saved);
            toast.success("Settings saved");
        } catch (err) {
            toast.error(err instanceof Error ? err.message : "Failed to save settings");
        } finally {
            setSaving(false);
        }
    }

    if (loading) {
        return (
            <div className="container py-5 text-center">
                <div className="spinner-border" role="status" aria-label="Loading settings"></div>
            </div>
        );
    }

    if (error || !settings) {
        return (
            <div className="container py-4">
                <div className="alert alert-danger">{error || "Settings unavailable"}</div>
            </div>
        );
    }

    const chunkChars = Math.max(1, settings.chunk_chars || 0);
    const estimatedChunks = Math.ceil(ONE_HOUR_CHARS / chunkChars);

    return (
        <div className="container py-3" style={{ maxWidth: 720 }}>
            <h1 className="h4 fw-semibold mb-3">Configuration</h1>
            <form className="d-flex flex-column gap-3" onSubmit={handleSubmit}>
                <div>
                    <label htmlFor="openrouterModel" className="form-label fw-semibold">
                        OpenRouter model
                    </label>
                    <ModelSelect
                        value={settings.openrouter_model}
                        onChange={(value) => setSettings({ ...settings, openrouter_model: value })}
                    />
                    <div className="form-text">
                        Search the OpenRouter catalog and pick a model for the Analysis tab. You can also
                        type a custom model id. The OpenRouter API key is read from backend/.env and is
                        never shown here.
                    </div>
                </div>

                <div>
                    <label htmlFor="language" className="form-label fw-semibold">
                        Transcription language
                    </label>
                    <select
                        id="language"
                        className="form-select"
                        value={settings.language}
                        onChange={(e) => setSettings({ ...settings, language: e.target.value })}
                    >
                        <option value="auto">Auto detect</option>
                        {LANGUAGES.map((lang) => (
                            <option key={lang.code} value={lang.code}>
                                {languageLabel(lang.code)}
                            </option>
                        ))}
                    </select>
                    <div className="form-text">
                        Language spoken in the audio. Auto detect lets WhisperX guess it.
                    </div>
                </div>

                <div>
                    <span className="form-label fw-semibold d-block">Default mode</span>
                    <div className="btn-group" role="group" aria-label="Default mode">
                        <input
                            type="radio"
                            className="btn-check"
                            name="defaultMode"
                            id="modeTranscribe"
                            autoComplete="off"
                            checked={settings.default_mode === "transcribe"}
                            onChange={() => setSettings({ ...settings, default_mode: "transcribe" })}
                        />
                        <label className="btn btn-outline-primary" htmlFor="modeTranscribe">
                            Transcribe
                        </label>

                        <input
                            type="radio"
                            className="btn-check"
                            name="defaultMode"
                            id="modeDiarize"
                            autoComplete="off"
                            checked={settings.default_mode === "diarize"}
                            onChange={() => setSettings({ ...settings, default_mode: "diarize" })}
                        />
                        <label className="btn btn-outline-primary" htmlFor="modeDiarize">
                            Diarize
                        </label>
                    </div>
                </div>

                <div>
                    <label htmlFor="chunkChars" className="form-label fw-semibold">
                        Analysis chunk size (characters)
                    </label>
                    <input
                        id="chunkChars"
                        type="number"
                        className="form-control"
                        min={2000}
                        max={60000}
                        step={500}
                        value={settings.chunk_chars}
                        onChange={(e) =>
                            setSettings({ ...settings, chunk_chars: Number(e.target.value) || 0 })
                        }
                        required
                    />
                    <div className="form-text">
                        Longer transcripts are split into chunks of this size before being summarised,
                        then merged into one final analysis.
                    </div>
                    <div className="form-text">
                        <strong>Smaller chunks (e.g. 4,000):</strong> more parts, more requests, more
                        detail — slower.
                        <br />
                        <strong>Larger chunks (e.g. 30,000):</strong> fewer parts — faster and cheaper,
                        but very long transcripts may lose some detail.
                    </div>
                    <div className="form-text">
                        At {chunkChars.toLocaleString()} characters, a 1-hour recording (~54,000
                        characters) would be split into about{" "}
                        <strong>{estimatedChunks.toLocaleString()}</strong>{" "}
                        {estimatedChunks === 1 ? "chunk" : "chunks"}.
                    </div>
                </div>

                <div>
                    <button type="submit" className="btn btn-primary" disabled={saving}>
                        {saving ? "Saving..." : "Save settings"}
                    </button>
                </div>
            </form>
        </div>
    );
}
