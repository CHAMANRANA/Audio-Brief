import { useEffect } from 'react';
import { useSetAtom } from 'jotai';
import { useAudioPlayer } from 'react-modern-audio-player';
import { currentTimeAtom, durationAtom, isPlayingAtom, playbackRateAtom, playerApiAtom } from '../atoms/playerAtoms';
import { useAtomValue } from 'jotai';

/** The player's own seek slider, which carries its built-in arrow shortcuts. */
const SEEK_SLIDER_ID = 'rm-waveform';

function isTypingTarget(target: EventTarget | null) {
    return (
        target instanceof HTMLInputElement ||
        target instanceof HTMLTextAreaElement ||
        target instanceof HTMLSelectElement ||
        (target instanceof HTMLElement && target.isContentEditable)
    );
}

/**
 * Lives inside <AudioPlayer> so it can read the player state through
 * useAudioPlayer() and publish it to jotai for the rest of the app.
 */
export function PlayerBridge() {
    const { isPlaying, currentTime, duration, seek, togglePlay, setPlaybackRate } = useAudioPlayer();

    const setIsPlaying = useSetAtom(isPlayingAtom);
    const setCurrentTime = useSetAtom(currentTimeAtom);
    const setDuration = useSetAtom(durationAtom);
    const storedPlaybackRate = useAtomValue(playbackRateAtom);
    const storedCurrentTime = useAtomValue(currentTimeAtom);
    const setPlayerApi = useSetAtom(playerApiAtom);

    useEffect(() => {
        setIsPlaying(isPlaying);
    }, [isPlaying, setIsPlaying]);

    useEffect(() => {
        setCurrentTime(currentTime);
    }, [currentTime, setCurrentTime]);

    useEffect(() => {
        setDuration(duration);
    }, [duration, setDuration]);

    useEffect(() => {
        setPlaybackRate(storedPlaybackRate);
    }, [storedPlaybackRate, setPlaybackRate]);

    useEffect(()=> {
        setCurrentTime(storedCurrentTime)
    },[storedCurrentTime,setCurrentTime])

    useEffect(() => {
        setPlayerApi((prev) =>
            prev.seek === seek &&
                prev.togglePlay === togglePlay &&
                prev.setPlaybackRate === setPlaybackRate
                ? prev
                : { seek, togglePlay, setPlaybackRate }
        );
    }, [setPlayerApi, seek, togglePlay, setPlaybackRate]);


    useEffect(() => {
        const mapPlayerKey = (e: KeyboardEvent) => {
            if (isTypingTarget(e.target)) return;

            if (e.key === ' ') {

                if (e.target instanceof HTMLElement && e.target.closest('button, a, [role="button"]')) return;
                if (e.repeat) return;
                e.preventDefault();
                e.stopPropagation();
                togglePlay();
                return;
            }

            if (e.key !== 'ArrowLeft' && e.key !== 'ArrowRight') return;

            const slider = document.getElementById(SEEK_SLIDER_ID);
            // Focused slider: its own handler already receives the key.
            if (!slider || e.target === slider) return;

            e.preventDefault();
            e.stopPropagation();
            slider.dispatchEvent(
                new KeyboardEvent('keydown', { key: e.key, bubbles: true, cancelable: true })
            );
        };

        window.addEventListener('keydown', mapPlayerKey, true);

        return () => {
            window.removeEventListener('keydown', mapPlayerKey, true);
        };
    }, [togglePlay]);

    return null;
}
