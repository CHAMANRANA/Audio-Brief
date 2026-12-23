import { useEffect, useMemo, useRef } from "react";
import { useAtomValue, useSetAtom } from "jotai";
import { MediaPlayer, MediaProvider } from "@vidstack/react";
import {
    DefaultVideoLayout,
    defaultLayoutIcons,
} from "@vidstack/react/player/layouts/default";
import "@vidstack/react/player/styles/default/theme.css";
import "@vidstack/react/player/styles/default/layouts/video.css";
import type { MediaPlayerInstance, VideoSrc } from "@vidstack/react";
import {
    currentTimeAtom,
    durationAtom,
    isPlayingAtom,
    playbackRateAtom,
    playerApiAtom,
} from "../atoms/playerAtoms";
import { useColorScheme } from "../hooks/useColorScheme";
import type { Segment } from "./interface";
import "../css/videoPlayer.css";

interface VideoPlayerProps {
    src: string;
    title: string;
    /** MIME type of `src`; Vidstack cannot infer it from an extension-less URL. */
    mimeType?: string;
    segments?: Segment[];
    speakerNames?: Record<string, string> | null;
    /** Hide the transcript caption overlay (e.g. when subtitles are burned into the video). */
    hideCaptions?: boolean;
}

interface Cue {
    start: number;
    end: number;
    text: string;
}

function buildCues(segments: Segment[] | undefined, speakerNames: Record<string, string> | null | undefined): Cue[] {
    return (segments ?? []).map((segment) => {
        const speaker = segment.speaker
            ? speakerNames?.[segment.speaker] ?? segment.speaker
            : null;
        const text = segment.text.trim();
        return {
            start: segment.start,
            end: segment.end,
            text: speaker ? `${speaker} : ${text}` : text,
        };
    });
}

/** Subscribes to the current time on its own so time ticks do not re-render the player. */
function CaptionOverlay({ cues }: { cues: Cue[] }) {
    const currentTime = useAtomValue(currentTimeAtom);
    const activeCue = cues.find((cue) => currentTime >= cue.start && currentTime < cue.end) ?? null;
    if (!activeCue) return null;
    return (
        <div className="video-player-captions" aria-live="polite">
            <span>{activeCue.text}</span>
        </div>
    );
}

export function VideoPlayer({
    src,
    title,
    mimeType = "video/mp4",
    segments,
    speakerNames,
    hideCaptions = false,
}: VideoPlayerProps) {
    const player = useRef<MediaPlayerInstance>(null);
    const colorScheme = useColorScheme();

    const setIsPlaying = useSetAtom(isPlayingAtom);
    const setCurrentTime = useSetAtom(currentTimeAtom);
    const setDuration = useSetAtom(durationAtom);
    const setPlayerApi = useSetAtom(playerApiAtom);
    const playbackRate = useAtomValue(playbackRateAtom);

    const cues = useMemo(() => buildCues(segments, speakerNames), [segments, speakerNames]);
    // A stable source object: a new object on every render makes Vidstack reload the media.
    const source = useMemo(() => ({ src, type: mimeType }) as VideoSrc, [src, mimeType]);

    useEffect(() => {
        setPlayerApi({
            seek: (time: number) => {
                const instance = player.current;
                if (instance) instance.currentTime = Math.max(0, time);
            },
            togglePlay: () => {
                const instance = player.current;
                if (instance) instance.paused = !instance.paused;
            },
            setPlaybackRate: (rate: number) => {
                const instance = player.current;
                if (instance) instance.playbackRate = rate;
            },
        });
        return () => {
            setPlayerApi({ seek: () => { }, togglePlay: () => { }, setPlaybackRate: () => { } });
        };
    }, [setPlayerApi, src]);

    // Re-subscribe when `src` changes: the player is keyed by src, so it remounts.
    useEffect(() => {
        const instance = player.current;
        if (!instance) return;
        const offTime = instance.subscribe(({ currentTime: time }) => setCurrentTime(time));
        const offDuration = instance.subscribe(({ duration }) => setDuration(duration));
        const offPaused = instance.subscribe(({ paused }) => setIsPlaying(!paused));
        return () => {
            offTime();
            offDuration();
            offPaused();
        };
    }, [setCurrentTime, setDuration, setIsPlaying, src]);

    return (
        <div className="video-player-wrapper">
            <MediaPlayer
                key={src}
                ref={player}
                title={title}
                src={source}
                playbackRate={playbackRate}
                crossOrigin
                playsInline
                className="video-player"
                data-theme={colorScheme}
            >
                <MediaProvider />
                <DefaultVideoLayout icons={defaultLayoutIcons} noModal />
            </MediaPlayer>

            {!hideCaptions && <CaptionOverlay cues={cues} />}
        </div>
    );
}
