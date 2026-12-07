import { useEffect } from 'react';
import { useSetAtom } from 'jotai';
import { useAudioPlayer } from 'react-modern-audio-player';
import { toast } from 'react-toastify';
import { currentTimeAtom, durationAtom, isPlayingAtom, playbackRateAtom, playerApiAtom } from '../atoms/playerAtoms';

/**
 * Lives inside <AudioPlayer> so it can read the player state through
 * useAudioPlayer() and publish it to jotai for the rest of the app.
 */
export function PlayerBridge() {
    const { isPlaying, currentTime, duration, playbackRate, seek, togglePlay, setPlaybackRate } = useAudioPlayer();

    const setIsPlaying = useSetAtom(isPlayingAtom);
    const setCurrentTime = useSetAtom(currentTimeAtom);
    const setDuration = useSetAtom(durationAtom);
    const setPlaybackRateAtom = useSetAtom(playbackRateAtom);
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
        setPlaybackRateAtom(playbackRate);
    }, [playbackRate, setPlaybackRateAtom]);

    // Publish the player's current controls. Returning the previous object when
    // the functions are unchanged keeps subscribers from re-rendering in a loop.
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
        const handleKeyDown = (e: KeyboardEvent) => { 

            const target = e.target as HTMLElement | null;

            if (
                target instanceof HTMLInputElement ||
                target instanceof HTMLTextAreaElement ||
                target instanceof HTMLSelectElement ||
                target?.isContentEditable
            ) return;


            switch (e.key) {
                case ' ':
                    e.preventDefault();
                    togglePlay();
                    break;
                case 'ArrowLeft': {
                    e.preventDefault();
                    if (currentTime - 1 <= 0 ) {
                        if (e.repeat) break
                        seek(0);
                        toast.info("you reached begging of audio");
                        break;
                    }
                    seek(currentTime - 1);
                    break;
                }
                case 'ArrowRight': {
                    e.preventDefault();
                    if (currentTime + 1 >= duration ) {
                        if(e.repeat) break
                        seek(Math.max(currentTime, Math.max(0, duration - 0.1)));
                        toast.info("you reached end of audio");
                        break;
                    }
                    seek(currentTime + 1);
                    break;
                }
            }
        };

        window.addEventListener('keydown', handleKeyDown);

        return () => {
            window.removeEventListener('keydown', handleKeyDown);
        };
    }, [currentTime, duration, seek, togglePlay]);

    return null;
}
