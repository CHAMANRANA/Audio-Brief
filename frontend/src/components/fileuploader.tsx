import React, { useMemo, useState } from 'react';
import axios from 'axios';
import { useAtom, useAtomValue, useSetAtom } from 'jotai';
import { Transcript } from './transcript';
import type { Segment, AudioOut, StoredSegmentsData } from './interface';
import sampleTranscript from '../fixtures/sampleTranscript_2.json'
import { isFixture } from '../App';
import { formatTime } from '../utils/formatTime';
import ModernAudioPlayer from 'react-modern-audio-player';
import { PlayerBridge } from './playerBridge';
import { audioUrlAtom, isPlayingAtom, currentTimeAtom, durationAtom, playbackRateAtom, playerApiAtom, segmentsAtom, diarizeAtom } from '../atoms/playerAtoms';
import { toast } from 'react-toastify';
import '../css/player.css';

const SPEEDS = [1, 1.25, 1.5, 1.75, 2, 3];


export default function AudioPlayer() {
    const [file, setFile] = useState<File | null>(null);
    const [transcribe, setTranscribe] = useState<boolean>(false);
    const [selected, setSelected] = useState<string>('option1')

    const [audioUrl, setAudioUrl] = useAtom(audioUrlAtom);

    const isPlaying = useAtomValue(isPlayingAtom);
    const currentTime = useAtomValue(currentTimeAtom);
    const duration = useAtomValue(durationAtom);
    const playbackRate = useAtomValue(playbackRateAtom);
    const playerApi = useAtomValue(playerApiAtom);

    const setSegmentsAtom = useSetAtom(segmentsAtom);
    const setDiarizeAtom = useSetAtom(diarizeAtom);

    const savedData: StoredSegmentsData | null = JSON.parse(
        localStorage.getItem("segments") ?? "null"
    );
    if (savedData != null) {
        setDiarizeAtom(savedData["diarize"])
        setSegmentsAtom(savedData["segments"])
        
    }


    type Status = 'Upload' | 'Processing'
    const [audioStatus, setAudioStatus] = useState<Status>('Upload')

    const playList = useMemo(
        () => [{ id: 1, src: audioUrl, name: file?.name ?? 'Audio' }],
        [audioUrl, file]
    );


    // Handle local audio file selection
    const handleFileChange = (e: React.ChangeEvent<HTMLInputElement>) => {
        const file = e.target.files?.[0];
        if (file) {
            setFile(file)
            const objectUrl = URL.createObjectURL(file);
            setAudioUrl(objectUrl);
        }
    };

    const onPlayPause = () => {
        playerApi.togglePlay();
    };

    const progressPercent = duration > 0 ? Math.min(100, (currentTime / duration) * 100) : 0;

    const handleSeek = (e: React.MouseEvent<HTMLDivElement>) => {
        if (duration <= 0) return;
        const rect = e.currentTarget.getBoundingClientRect();
        const ratio = Math.min(1, Math.max(0, (e.clientX - rect.left) / rect.width));
        playerApi.seek(ratio * duration);
    };

    function clear() {
        setTranscribe(false);
    }


    async function uploadAudio() {
        if (!audioUrl) {
            return
        }

        if (isFixture) {
            setTranscribe(false);
            setAudioStatus('Processing')
            const response = await new Promise((resolve) => {
                setTimeout(async () => {
                    resolve(sampleTranscript)
                }, 5000)
            }) as AudioOut

            toast.success("Audio Diarized")

            setDiarizeAtom(response.diarize)
            setSegmentsAtom(response["segments"] as Segment[]);
            setTranscribe(true)
            setAudioStatus('Upload')
            localStorage.setItem("segments", JSON.stringify({ "diarize": true, "segments": response["segments"] }))
            return
        }

        if (!file) {
            return
        }

        try {
            const form = new FormData();
            setTranscribe(false);
            form.append('file', file)
            setAudioStatus('Processing')
            let response;
            if (selected === 'option1') {
                response = (await axios.post("http://127.0.0.1:8000/transcribe?diarize=False", form)).data as AudioOut
            } else {
                response = (await axios.post("http://127.0.0.1:8000/transcribe?diarize=True", form)).data as AudioOut
            }

            toast.success("Audio Diarized")

            setDiarizeAtom(response.diarize)
            setSegmentsAtom(response["segments"] as Segment[]);
            setTranscribe(true)
            setAudioStatus('Upload')
            localStorage.setItem("segments", JSON.stringify({ "diarize": true, "segments": response["segments"] }))
        } catch (error) {
            if (axios.isAxiosError(error)) {
                console.error("Request failed:", error.response?.status, error.message);
                toast.error(`Request failed: ${error.response?.status} - ${error.message}`)
                setAudioStatus('Upload')
            }
        }

    }

    return (
        <div className='container d-flex flex-column gap-3'>

            <div className='row justify-content-center'>
                <div className='col-12 col-md-10 col-lg-8'>
                    <h3 className="text-center m-2">Choose a Audio file</h3>
                    <input className='form-control' type="file" accept="audio/*" onChange={handleFileChange} />
                </div>
            </div>


            {/* Waveform player */}
            {audioUrl && (
                <div className='d-flex flex-column gap-2'>
                    <ModernAudioPlayer
                        key={audioUrl}
                        playList={playList}
                        audioInitialState={{ curPlayId: 1, repeatType: 'NONE' }}
                        activeUI={{ all: false, progress: 'waveform' }}
                        rootContainerProps={{
                            className: 'audio-player-full-width',
                            style: {
                                margin: '20px 0 0',
                                '--rm-audio-player-interface-container': 'transparent',
                                '--rm-audio-player-waveform-background': '#2111d1',
                                '--rm-audio-player-waveform-bar': '#1b1a1f',
                            } as React.CSSProperties,
                        }}
                    >
                        <ModernAudioPlayer.CustomComponent id='player-bridge'>
                            <PlayerBridge />
                        </ModernAudioPlayer.CustomComponent>
                    </ModernAudioPlayer>

                    <div
                        className='progress'
                        role='progressbar'
                        aria-label='Audio timeline'
                        aria-valuenow={Math.round(progressPercent)}
                        aria-valuemin={0}
                        aria-valuemax={100}
                        style={{ height: '8px', cursor: 'pointer' }}
                        onClick={handleSeek}
                    >
                        <div className='progress-bar' style={{ width: `${progressPercent}%` }} />
                    </div>

                    <div className='text-center'>
                        Time: {formatTime(currentTime)}/{formatTime(duration)}
                    </div>
                </div>
            )}

            {audioUrl && (
                <div className='d-flex flex-wrap justify-content-center align-items-center gap-2'>
                    <button className='btn btn-primary' onClick={onPlayPause}>
                        {isPlaying ? 'Pause' : 'Play'}
                    </button>

                    <div className="dropdown">
                        <button className="btn btn-outline-secondary dropdown-toggle" type="button" data-bs-toggle="dropdown" aria-expanded="false">
                            {playbackRate}x
                        </button>
                        <ul className="dropdown-menu">
                            {SPEEDS.map((speed) => (
                                <li key={speed}>
                                    <button
                                        type="button"
                                        className={`dropdown-item ${playbackRate === speed ? 'active' : ''}`}
                                        onClick={() => playerApi.setPlaybackRate(speed)}
                                    >
                                        {speed}x
                                    </button>
                                </li>
                            ))}
                        </ul>
                    </div>

                    <button className={audioStatus === "Upload" ? "btn btn-success" : "btn btn-success disabled"} onClick={uploadAudio}>
                        {audioStatus === "Upload" ? 'Process' : "Processing"}
                    </button>

                    <div className="btn-group" role="group" aria-label="Basic radio toggle button group">

                        <input type="radio" className="btn-check" name="btnradio" id="btnradio1" autoComplete="off" checked={selected === 'option1'} onChange={() => setSelected('option1')} />
                        <label className="btn btn-outline-primary" htmlFor="btnradio1">Transcribe</label>

                        <input type="radio" className="btn-check" name="btnradio" id="btnradio2" autoComplete="off" checked={selected === 'option2'} onChange={() => setSelected('option2')} />
                        <label className="btn btn-outline-primary" htmlFor="btnradio2">Diarize</label>
                    </div>


                    {transcribe && <button onClick={clear} className='btn btn-danger'>Clear</button>}
                </div>
            )}

            {transcribe || savedData && (<Transcript ></Transcript>)}
        </div>
    );
}
