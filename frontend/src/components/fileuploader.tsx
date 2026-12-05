import React, { useEffect, useRef, useState } from 'react';
import axios from 'axios';
import { useAtom, useSetAtom } from 'jotai';
import { Transcript } from './transcript';
import type { Segment, AudioOut } from './interface';
import sampleTranscript from '../fixtures/sampleTranscript_2.json'
import { isFixture } from '../App';
import { formatTime } from '../utils/formatTime';
import { useWavesurfer } from '@wavesurfer/react';
import { audioUrlAtom, isPlayingAtom, currentTimeAtom, wavesurferAtom, segmentsAtom, diarizeAtom } from '../atoms/playerAtoms';
import { toast } from 'react-toastify';


export default function AudioPlayer() {
    const containerRef = useRef<HTMLDivElement>(null);
    const [file, setFile] = useState<File | null>(null);
    const [transcribe, setTranscribe] = useState<boolean>(false);
    const [selected, setSelected] = useState<string>('option1')
    const [audioUrl, setAudioUrl] = useAtom(audioUrlAtom);

    const setIsPlayingAtom = useSetAtom(isPlayingAtom);
    const setCurrentTimeAtom = useSetAtom(currentTimeAtom);
    const setWavesurferAtom = useSetAtom(wavesurferAtom);

    const setSegmentsAtom = useSetAtom(segmentsAtom);
    const setDiarizeAtom = useSetAtom(diarizeAtom);

    type Status = 'Upload' | 'Processing'
    const [audioStatus, setAudioStatus] = useState<Status>('Upload')


    const { wavesurfer, isPlaying, currentTime, isReady } = useWavesurfer({
        container: containerRef,
        height: 100,
        waveColor: '#2111d1',
        progressColor: '#1b1a1f',
        url: audioUrl,
    });

    // Copy hook values into atoms so other files can read them
    useEffect(() => {
        setIsPlayingAtom(isPlaying);
    }, [isPlaying, setIsPlayingAtom]);

    useEffect(() => {
        setCurrentTimeAtom(currentTime);
    }, [currentTime, setCurrentTimeAtom]);

    useEffect(() => {
        setWavesurferAtom(wavesurfer ?? null);
    }, [wavesurfer, setWavesurferAtom]);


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
        wavesurfer?.playPause();

    };

    function clear() {
        setTranscribe(false);
    }


    useEffect(() => {
        if (!wavesurfer || !isReady) return;

        const handleKeyDown = (e: KeyboardEvent) => {
            if (e.repeat) return;
            switch (e.key) {
                case ' ':
                    e.preventDefault();
                    wavesurfer.playPause();
                    break;
                case 'ArrowLeft': {
                    e.preventDefault();
                    const actualTime = wavesurfer.getCurrentTime();
                    if (actualTime - 1 <= 0) {
                        wavesurfer.setTime(0);
                        setCurrentTimeAtom(0);
                        toast.info("you reached begging of audio");
                        break;
                    }
                    wavesurfer.setTime(actualTime - 1);
                    setCurrentTimeAtom(actualTime - 1);
                    break;
                }
                case 'ArrowRight': {
                    e.preventDefault();
                    const actualTime = wavesurfer.getCurrentTime();
                    const duration = wavesurfer.getDuration();
                    if (actualTime + 1 >= duration) {
                        wavesurfer.setTime(duration);
                        setCurrentTimeAtom(duration);
                        toast.info("you reached end of audio");
                        break;
                    }
                    wavesurfer.setTime(actualTime + 1);
                    setCurrentTimeAtom(actualTime + 1);
                    break;
                }
            }
        };

        window.addEventListener('keydown', handleKeyDown);

        return () => {
            window.removeEventListener('keydown', handleKeyDown);
        };
    }, [wavesurfer, isReady, setCurrentTimeAtom]);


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
        } catch (error) {
            if (axios.isAxiosError(error)) {
                console.error("Request failed:", error.response?.status, error.message);
                toast.error(`Request failed: ${error.response?.status} - ${error.message}`)
                setAudioStatus('Upload')
            }
        }

    }

    return (
        <div className='d-flex flex-column gap-3'>

            <div>
                <h3 className="text-center m-2">Choose a Audio file</h3>
                <input className='form-control' type="file" accept="audio/*" onChange={handleFileChange} />
            </div>


            {/* Waveform renders inside this div */}
            <div role="button" style={{ margin: '20px 0' }} ref={containerRef} />

            {audioUrl && (
                <div className='d-flex gap-2'>
                    <button className='btn btn-primary' onClick={onPlayPause}>
                        {isPlaying ? 'Pause' : 'Play'}
                    </button>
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
                    <span style={{ marginLeft: '10px' }}>
                        Time: {formatTime(currentTime)}/{formatTime(wavesurfer?.getDuration() as number)}
                    </span>
                </div>
            )}

            {transcribe && (<Transcript ></Transcript>)}
        </div>
    );
}
