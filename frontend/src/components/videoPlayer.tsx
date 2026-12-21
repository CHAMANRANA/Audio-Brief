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
    const currentTime = useAtomValue(currentTimeAtom);

    const setIsPlaying = useSetAtom(isPlayingAtom);
    const setCurrentTime = useSetAtom(currentTimeAtom);
    const setDuration = useSetAtom(durationAtom);
    const setPlayerApi = useSetAtom(playerApiAtom);

    const cues = useMemo(() => buildCues(segments, speakerNames), [segments, speakerNames]);
    const activeCue = cues.find((cue) => currentTime >= cue.start && currentTime < cue.end) ?? null;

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
    }, [setPlayerApi]);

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
    }, [setCurrentTime, setDuration, setIsPlaying]);

    return (
        <div className="video-player-wrapper">
            <MediaPlayer
                key={src}
                ref={player}
                title={title}
                src={{ src, type: mimeType } as VideoSrc}
                crossOrigin
                playsInline
                className="video-player"
                data-theme={colorScheme}
            >
                <MediaProvider />
                <DefaultVideoLayout icons={defaultLayoutIcons} noModal />
            </MediaPlayer>

            {activeCue && !hideCaptions && (
                <div className="video-player-captions" aria-live="polite">
                    <span>{activeCue.text}</span>
                </div>
            )}
        </div>
    );
}
