import { useEffect, useState } from "react";
import { toast } from "react-toastify";
import { getDevices, getSettings, updateSettings } from "../api/client";
import type { AppSettings, DeviceInfo } from "../types";
import { LANGUAGES, languageLabel } from "../utils/languages";
import { ModelSelect } from "../components/modelSelect";
import { ApiTokens } from "../components/apiTokens";
import { getThemePreference, setThemePreference, type ThemePreference } from "../utils/theme";

const ONE_HOUR_CHARS = 54000;
const WHISPER_MODELS = [
    { id: "tiny", label: "Tiny — fastest, least accurate" },
    { id: "base", label: "Base — fast, low accuracy" },
    { id: "small", label: "Small — balanced" },
    { id: "medium", label: "Medium — good accuracy (default)" },
    { id: "large-v3", label: "Large v3 — best accuracy, slowest" },
];
const COMPUTE_TYPES = [
    { id: "float32", label: "float32 — most compatible" },
    { id: "float16", label: "float16 — faster on GPU" },
    { id: "int8", label: "int8 — lowest memory" },
];

export function Configure() {
    const [settings, setSettings] = useState<AppSettings | null>(null);
    const [devices, setDevices] = useState<DeviceInfo[]>([]);
    const [loading, setLoading] = useState(true);
    const [saving, setSaving] = useState(false);
    const [error, setError] = useState<string | null>(null);
    const [theme, setTheme] = useState<ThemePreference>(() => getThemePreference());

    function handleThemeChange(value: ThemePreference) {
        setTheme(value);
        setThemePreference(value);
    }

    useEffect(() => {
        getSettings()
            .then((data) => setSettings(data))
            .catch((err) => setError(err instanceof Error ? err.message : "Failed to load settings"))
            .finally(() => setLoading(false));
        getDevices()
            .then((list) => setDevices(list))
            .catch(() => setDevices([]));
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
    const selectedDevice = devices.find((d) => d.id === settings.device);
    const deviceOptions =
        devices.length > 0 && !selectedDevice
            ? [...devices, { id: settings.device, name: settings.device, type: "cpu" as const, memory_gb: null }]
            : devices;

    function handleDeviceChange(deviceId: string) {
        if (!settings) return;
        const device = devices.find((d) => d.id === deviceId);
        let computeType = settings.compute_type;
        if (device?.type === "cpu" && computeType === "float16") {
            computeType = "int8";
        } else if (device?.type === "cuda" && computeType === "int8") {
            computeType = "float16";
        }
        setSettings({ ...settings, device: deviceId, compute_type: computeType });
    }

    return (
        <div className="container py-3" style={{ maxWidth: 720 }}>
            <h1 className="h4 fw-semibold mb-3">Configuration</h1>

            <section className="mb-4">
                <h2 className="h5 fw-semibold">API tokens</h2>
                <p className="text-body-secondary small">
                    Tokens are stored encrypted on the backend and never shown in full.
                </p>
                <ApiTokens />
            </section>

            <section className="mb-4">
                <h2 className="h5 fw-semibold">Appearance</h2>
                <label htmlFor="themeMode" className="form-label fw-semibold">
                    Theme mode
                </label>
                <select
                    id="themeMode"
                    className="form-select"
                    value={theme}
                    onChange={(e) => handleThemeChange(e.target.value as ThemePreference)}
                >
                    <option value="system">System (auto)</option>
                    <option value="light">Light</option>
                    <option value="dark">Dark</option>
                </select>
                <div className="form-text">
                    Light or dark theme for this browser. System follows your operating system setting.
                </div>
            </section>

            <form className="d-flex flex-column gap-3" onSubmit={handleSubmit}>
                <section className="d-flex flex-column gap-3">
                    <h2 className="h5 fw-semibold mb-0">Analysis</h2>

                    <div>
                        <label htmlFor="openrouterModel" className="form-label fw-semibold">
                            OpenRouter model
                        </label>
                        <ModelSelect
                            value={settings.openrouter_model}
                            onChange={(value) => setSettings({ ...settings, openrouter_model: value })}
                        />
                        <div className="form-text">
                            Search the OpenRouter catalog and pick a model for the Analysis tab. You can
                            also type a custom model id. Add the OpenRouter API key in API tokens above.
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
                </section>

                <section className="d-flex flex-column gap-3">
                    <h2 className="h5 fw-semibold mb-0">Transcription</h2>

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
                </section>

                <section className="d-flex flex-column gap-3">
                    <h2 className="h5 fw-semibold mb-0">Compute</h2>

                    <div>
                        <label htmlFor="device" className="form-label fw-semibold">
                            Compute device
                        </label>
                        <select
                            id="device"
                            className="form-select"
                            value={settings.device}
                            onChange={(e) => handleDeviceChange(e.target.value)}
                        >
                            {deviceOptions.map((device) => (
                                <option key={device.id} value={device.id}>
                                    {device.id} — {device.name}
                                    {device.memory_gb != null ? ` (${device.memory_gb} GB)` : ""}
                                </option>
                            ))}
                        </select>
                        <div className="form-text">
                            Device used for transcription, alignment and diarization. Changes take effect on
                            the next job.
                        </div>
                        {selectedDevice?.type === "cpu" && (
                            <div className="alert alert-warning py-2 mt-2 mb-0 small">
                                CPU is much slower than a GPU; diarization on CPU can take a long time.
                            </div>
                        )}
                    </div>

                    <div>
                        <label htmlFor="whisperModel" className="form-label fw-semibold">
                            Whisper model
                        </label>
                        <select
                            id="whisperModel"
                            className="form-select"
                            value={settings.whisper_model}
                            onChange={(e) => setSettings({ ...settings, whisper_model: e.target.value })}
                        >
                            {WHISPER_MODELS.map((model) => (
                                <option key={model.id} value={model.id}>
                                    {model.label}
                                </option>
                            ))}
                        </select>
                        <div className="form-text">
                            Larger models are more accurate but slower and use more memory.
                        </div>
                    </div>

                    <div>
                        <label htmlFor="computeType" className="form-label fw-semibold">
                            Compute type
                        </label>
                        <select
                            id="computeType"
                            className="form-select"
                            value={settings.compute_type}
                            onChange={(e) => setSettings({ ...settings, compute_type: e.target.value })}
                        >
                            {COMPUTE_TYPES.map((type) => (
                                <option key={type.id} value={type.id}>
                                    {type.label}
                                </option>
                            ))}
                        </select>
                        <div className="form-text">
                            float16 is suggested on GPU and int8 on CPU; float32 works everywhere.
                        </div>
                    </div>

                    <div>
                        <label htmlFor="batchSize" className="form-label fw-semibold">
                            Batch size
                        </label>
                        <input
                            id="batchSize"
                            type="number"
                            className="form-control"
                            min={1}
                            max={16}
                            step={1}
                            value={settings.batch_size}
                            onChange={(e) =>
                                setSettings({ ...settings, batch_size: Number(e.target.value) || 1 })
                            }
                            required
                        />
                        <div className="form-text">
                            Number of audio chunks processed at once. Lower it if you run out of GPU memory.
                        </div>
                    </div>
                </section>

                <div>
                    <button type="submit" className="btn btn-primary" disabled={saving}>
                        {saving ? "Saving..." : "Save settings"}
                    </button>
                </div>
            </form>
        </div>
    );
}
