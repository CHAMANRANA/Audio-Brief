import React, { useMemo, useState, useEffect, useRef } from 'react';
import { Link, useNavigate } from 'react-router';
import { useAtom, useAtomValue, useSetAtom } from 'jotai';
import { Transcript } from './transcript';
import type { Segment, AudioOut } from './interface';
import sampleTranscript from '../fixtures/sampleTranscript_2.json'
import { isFixture } from '../App';
import { formatTime } from '../utils/formatTime';
import ModernAudioPlayer from 'react-modern-audio-player';
import { PlayerBridge } from './playerBridge';
import { audioUrlAtom, isPlayingAtom, currentTimeAtom, durationAtom, playbackRateAtom, playerApiAtom, segmentsAtom, diarizeAtom } from '../atoms/playerAtoms';
import { toast } from 'react-toastify';
import { Save } from './save';
import { get, set } from 'idb-keyval';
import '../css/player.css';
import { speakerAtom } from '../atoms/speakerAtom';
import { getSpeakers } from '../utils/getSpeaker';
import { audioStatusAtom, optionSelectedAtom, transcribeAtom } from '../atoms/optionAtom';
import { getRecording, uploadRecording } from '../api/client';
import { RecordingsTable } from './recordingsTable';
import { useRecordings } from '../hooks/useRecordings';
import { useColorScheme } from '../hooks/useColorScheme';
import '../css/uploader.css';

const SPEEDS = [1, 1.25, 1.5, 1.75, 2, 3];
const AUDIO_EXTENSIONS = ['.mp3', '.wav', '.ogg', '.m4a', '.flac', '.webm', '.mp4', '.aac', '.opus', '.mov', '.mkv', '.m4v', '.avi', '.wma'];
const VIDEO_EXTENSIONS = ['.mp4', '.webm', '.mov', '.mkv', '.m4v', '.avi'];

function isMediaFile(file: File) {
    const name = file.name.toLowerCase();
    return file.type.startsWith('audio/') || file.type.startsWith('video/') || AUDIO_EXTENSIONS.some((ext) => name.endsWith(ext));
}

function isVideoFile(file: File | null) {
    if (!file) return false;
    const name = file.name.toLowerCase();
    return file.type.startsWith('video/') || VIDEO_EXTENSIONS.some((ext) => name.endsWith(ext));
}


export default function AudioPlayer() {
    const [file, setFile] = useState<File | null>(null);
    const [isDragging, setIsDragging] = useState(false);
    const colorScheme = useColorScheme();
    const [transcribe, setTranscribe] = useAtom(transcribeAtom)


    const [selected, setSelected] = useAtom(optionSelectedAtom)

    const [audioUrl, setAudioUrl] = useAtom(audioUrlAtom);

    const isPlaying = useAtomValue(isPlayingAtom);
    const setIsPlaying = useSetAtom(isPlayingAtom);
    const currentTime = useAtomValue(currentTimeAtom);
    const duration = useAtomValue(durationAtom);
    const [playbackRate, setPlaybackRate] = useAtom(playbackRateAtom);
    const playerApi = useAtomValue(playerApiAtom);
    const videoRef = useRef<HTMLVideoElement>(null);

    const setSegmentsAtom = useSetAtom(segmentsAtom);
    const setDiarizeAtom = useSetAtom(diarizeAtom);

    const setRecords = useSetAtom(speakerAtom)



    useEffect(() => {
        get<File>('savedAudioFile').then((savedFile) => {
            if (savedFile) {
                setFile(savedFile)
                const freshUrl = URL.createObjectURL(savedFile);
                setAudioUrl(freshUrl);
            }
        });
    }, [setAudioUrl]);


    const [audioStatus, setAudioStatus] = useAtom(audioStatusAtom)
    const [jobStage, setJobStage] = useState<string | null>(null);
    const navigate = useNavigate();
    const recent = useRecordings({ limit: 5 });

    useEffect(() => {
        setAudioStatus('Upload');
    }, [setAudioStatus]);

    const playList = useMemo(
        () => [{ id: 1, src: audioUrl, name: file?.name ?? 'Audio' }],
        [audioUrl, file]
    );


    // Select a local audio file (from the file picker or drag and drop)
    const selectFile = async (file: File) => {
        if (audioUrl) {
            URL.revokeObjectURL(audioUrl);
        }
        await set('savedAudioFile', file);
        const newUrl = URL.createObjectURL(file);

        setAudioUrl(newUrl);
        setIsPlaying(false);
        setTranscribe(false);
        setAudioStatus('Upload');
        setSegmentsAtom([]);
        setFile(file);
    };

    const handleFileChange = async (e: React.ChangeEvent<HTMLInputElement>) => {
        const selectedFile = e.target.files?.[0];
        if (selectedFile) {
            await selectFile(selectedFile);
        }
    };

    const handleDragOver = (e: React.DragEvent<HTMLDivElement>) => {
        if (!e.dataTransfer.types.includes('Files')) return;
        e.preventDefault();
        e.dataTransfer.dropEffect = 'copy';
        setIsDragging(true);
    };

    const handleDragLeave = (e: React.DragEvent<HTMLDivElement>) => {
        if (e.currentTarget.contains(e.relatedTarget as Node | null)) return;
        setIsDragging(false);
    };

    const handleDrop = async (e: React.DragEvent<HTMLDivElement>) => {
        e.preventDefault();
        setIsDragging(false);
        const dropped = e.dataTransfer.files?.[0];
        if (!dropped) return;
        if (!isMediaFile(dropped)) {
            toast.error('Please drop an audio or video file');
            return;
        }
        await selectFile(dropped);
    };

    // Stop the browser from opening a file dropped outside the drop zone
    useEffect(() => {
        const preventFileDrop = (e: DragEvent) => {
            if (e.dataTransfer?.types.includes('Files')) e.preventDefault();
        };
        window.addEventListener('dragover', preventFileDrop);
        window.addEventListener('drop', preventFileDrop);
        return () => {
            window.removeEventListener('dragover', preventFileDrop);
            window.removeEventListener('drop', preventFileDrop);
        };
    }, []);

    const onPlayPause = () => {
        const video = videoRef.current;
        if (video) {
            if (video.paused) void video.play();
            else video.pause();
            return;
        }
        playerApi.togglePlay();
    };

    const progressPercent = duration > 0 ? Math.min(100, (currentTime / duration) * 100) : 0;

    const handleSeek = (e: React.MouseEvent<HTMLDivElement>) => {
        if (duration <= 0) return;
        const rect = e.currentTarget.getBoundingClientRect();
        const ratio = Math.min(1, Math.max(0, (e.clientX - rect.left) / rect.width));
        playerApi.seek(ratio * duration);
    };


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

            setSegmentsAtom(response["segments"] as Segment[]);
            setDiarizeAtom(response.diarize)
            setRecords(getSpeakers(response["segments"]))
            setTranscribe(true)
            setAudioStatus('Upload')
            return
        }

        if (!file) {
            return
        }

        setTranscribe(false);
        setAudioStatus('Processing');
        setJobStage('queued');
        try {
            const created = await uploadRecording(file, selected === 'option2');
            recent.refresh();
            let current = created;
            while (current.status === 'queued' || current.status === 'processing') {
                setJobStage(current.stage);
                await new Promise((resolve) => setTimeout(resolve, 1500));
                current = await getRecording(created.id);
            }

            if (current.status === 'completed') {
                toast.success(current.diarize ? "Audio Diarized" : "Audio Transcribed");
                if (current.transcript) {
                    setDiarizeAtom(current.transcript.diarize);
                    setSegmentsAtom(current.transcript.segments);
                    setRecords({
                        ...getSpeakers(current.transcript.segments),
                        ...(current.speaker_names ?? {}),
                    });
                }
                setAudioStatus('Upload');
                setJobStage(null);
                recent.refresh();
                navigate(`/result/${created.id}`);
            } else {
                toast.error(current.error_message || "Processing failed");
                setAudioStatus('Upload');
                setJobStage(null);
                recent.refresh();
            }
        } catch (error) {
            toast.error(error instanceof Error ? error.message : "Upload failed");
            setAudioStatus('Upload');
            setJobStage(null);
        }

    }

    const stageText =
        jobStage === 'queued' ? 'Queued…'
            : jobStage === 'transcribing' ? 'Transcribing…'
                : jobStage === 'aligning' ? 'Aligning…'
                    : jobStage === 'diarizing' ? 'Diarizing…'
                        : 'Processing…';

    return (
        <div className='container d-flex flex-column gap-3'>

            <div className='row justify-content-center'>
                <div
                    className={`text-center p-2 m-4 border rounded bg-body-tertiary drop-zone${isDragging ? ' drop-zone-active' : ''}`}
                    onDragOver={handleDragOver}
                    onDragEnter={handleDragOver}
                    onDragLeave={handleDragLeave}
                    onDrop={handleDrop}
                >
                    {file ? (
                        <h2 className="h5 fw-semibold mb-1">
                            {file.name}
                            {duration > 0 ? ` · ${formatTime(duration)}` : ""}
                        </h2>
                    ) : (
                        <h2 className="h5 fw-semibold mb-1">No file selected</h2>
                    )}
                    <p className="text-body-secondary small mb-3">
                        {isDragging
                            ? 'Drop the file here'
                            : 'Audio (MP3, WAV, OGG) or video (MP4, WEBM, MOV) — or drag and drop a file here'}
                    </p>

                    <label htmlFor="audioUpload" className="btn btn-primary btn-sm">
                        Browse Files
                    </label>
                    <input type="file" id="audioUpload" accept="audio/*,video/*" className="d-none" onChange={handleFileChange} />
                </div>
            </div>


            {/* Waveform player for audio, video preview for video files */}
            {audioUrl && isVideoFile(file) && (
                <div className='d-flex flex-column gap-2'>
                    <video
                        key={audioUrl}
                        ref={videoRef}
                        className='w-100 rounded bg-black'
                        style={{ maxHeight: '60vh' }}
                        src={audioUrl}
                        controls
                        preload='metadata'
                        onLoadedMetadata={(e) => {
                            e.currentTarget.playbackRate = playbackRate;
                        }}
                        onPlay={() => setIsPlaying(true)}
                        onPause={() => setIsPlaying(false)}
                        onEnded={() => setIsPlaying(false)}
                    />
                    <span className='text-body-secondary small text-center'>
                        Video preview — subtitles appear on the result page after processing.
                    </span>
                </div>
            )}

            {audioUrl && !isVideoFile(file) && (
                <div className='d-flex flex-column gap-2 '>
                    <ModernAudioPlayer
                        key={audioUrl}
                        playList={playList}
                        colorScheme={colorScheme}
                        audioInitialState={{ curPlayId: 1, repeatType: 'NONE' }}
                        activeUI={{ all: false, progress: 'waveform' }}
                        rootContainerProps={{
                            className: 'audio-player-full-width',
                            style: {
                                margin: '20px 0 0',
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
                <div className='d-flex flex-wrap justify-content-center align-items-center gap-2 '>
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
                                        onClick={() => {
                                            setPlaybackRate(speed);
                                            if (videoRef.current) videoRef.current.playbackRate = speed;
                                            else playerApi.setPlaybackRate(speed);
                                        }}
                                    >
                                        {speed}x
                                    </button>
                                </li>
                            ))}
                        </ul>
                    </div>

                    <button className={audioStatus === "Upload" ? "btn btn-success" : "btn btn-success disabled"} onClick={uploadAudio}>
                        {audioStatus === "Upload" ? 'Process' : stageText}
                    </button>

                    <div className="btn-group" role="group" aria-label="Basic radio toggle button group">

                        <input type="radio" className="btn-check" name="btnradio" id="btnradio1" autoComplete="off" checked={selected === 'option1'} onChange={() => setSelected('option1')} />
                        <label className="btn btn-outline-primary" htmlFor="btnradio1">Transcribe</label>

                        <input type="radio" className="btn-check" name="btnradio" id="btnradio2" autoComplete="off" checked={selected === 'option2'} onChange={() => setSelected('option2')} />
                        <label className="btn btn-outline-primary" htmlFor="btnradio2">Diarize</label>
                    </div>

                    {transcribe && <button onClick={() => setTranscribe(false)} className='btn btn-danger'>Clear</button>}
                    {transcribe && <Save></Save>}
                </div>
            )}

            {transcribe && (<Transcript ></Transcript>)}

            {!isFixture && (
                <div className="mt-4">
                    <div className="d-flex justify-content-between align-items-center mb-2">
                        <h2 className="h5 mb-0">Recent</h2>
                        <Link to="/history" className="btn btn-sm btn-outline-secondary">View all</Link>
                    </div>
                    {recent.error && <div className="alert alert-danger py-2">{recent.error}</div>}
                    <RecordingsTable items={recent.items} />
                </div>
            )}
        </div>
    );
}
