import { useMemo } from "react";
import { useAtomValue, useSetAtom } from "jotai";
import ModernAudioPlayer from "react-modern-audio-player";
import { PlayerBridge } from "./playerBridge";
import {
    currentTimeAtom,
    durationAtom,
    isPlayingAtom,
    playbackRateAtom,
    playerApiAtom,
} from "../atoms/playerAtoms";
import { formatTime } from "../utils/formatTime";
import "../css/player.css";

const SPEEDS = [1, 1.25, 1.5, 1.75, 2, 3];

export function RecordingPlayer({ src, name }: { src: string; name: string }) {
    const isPlaying = useAtomValue(isPlayingAtom);
    const currentTime = useAtomValue(currentTimeAtom);
    const duration = useAtomValue(durationAtom);
    const playbackRate = useAtomValue(playbackRateAtom);
    const setPlaybackRate = useSetAtom(playbackRateAtom);
    const playerApi = useAtomValue(playerApiAtom);

    const playList = useMemo(() => [{ id: 1, src, name }], [src, name]);
    const progressPercent = duration > 0 ? Math.min(100, (currentTime / duration) * 100) : 0;

    const handleSeek = (e: React.MouseEvent<HTMLDivElement>) => {
        if (duration <= 0) return;
        const rect = e.currentTarget.getBoundingClientRect();
        const ratio = Math.min(1, Math.max(0, (e.clientX - rect.left) / rect.width));
        playerApi.seek(ratio * duration);
    };

    return (
        <div className="d-flex flex-column gap-2">
            <ModernAudioPlayer
                key={src}
                playList={playList}
                audioInitialState={{ curPlayId: 1, repeatType: "NONE" }}
                activeUI={{ all: false, progress: "waveform" }}
                rootContainerProps={{
                    className: "audio-player-full-width",
                    style: {
                        margin: "20px 0 0",
                        "--rm-audio-player-interface-container": "transparent",
                        "--rm-audio-player-waveform-background": "#2111d1",
                        "--rm-audio-player-waveform-bar": "#1b1a1f",
                    } as React.CSSProperties,
                }}
            >
                <ModernAudioPlayer.CustomComponent id="player-bridge">
                    <PlayerBridge />
                </ModernAudioPlayer.CustomComponent>
            </ModernAudioPlayer>

            <div
                className="progress"
                role="progressbar"
                aria-label="Audio timeline"
                aria-valuenow={Math.round(progressPercent)}
                aria-valuemin={0}
                aria-valuemax={100}
                style={{ height: "8px", cursor: "pointer" }}
                onClick={handleSeek}
            >
                <div className="progress-bar" style={{ width: `${progressPercent}%` }} />
            </div>

            <div className="d-flex flex-wrap justify-content-center align-items-center gap-2">
                <button className="btn btn-primary" onClick={() => playerApi.togglePlay()}>
                    {isPlaying ? "Pause" : "Play"}
                </button>

                <div className="dropdown">
                    <button
                        className="btn btn-outline-secondary dropdown-toggle"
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

                <span className="text-body-secondary small">
                    {formatTime(currentTime)} / {formatTime(duration)}
                </span>
            </div>
        </div>
    );
}
