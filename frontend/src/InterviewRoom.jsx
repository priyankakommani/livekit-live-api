import React, { useCallback, useEffect, useRef, useState } from 'react';
import { useNavigate, useParams } from 'react-router-dom';
import { Room, RoomEvent, createLocalAudioTrack, createLocalVideoTrack } from 'livekit-client';
import {
    AlertTriangle,
    Bot,
    Clock,
    Loader2,
    MessageSquare,
    Mic,
    MicOff,
    PhoneOff,
    RefreshCw,
    User,
    Video,
    VideoOff,
    Volume2,
} from 'lucide-react';

const ROLE_LABELS = {
    software_engineer: 'Software Engineer',
    frontend_developer: 'Frontend Developer',
    data_scientist: 'Data Scientist',
    product_manager: 'Product Manager',
    devops_engineer: 'DevOps Engineer',
};

const formatClock = (totalSeconds) => {
    const mins = Math.floor(totalSeconds / 60);
    const secs = totalSeconds % 60;
    return `${String(mins).padStart(2, '0')}:${String(secs).padStart(2, '0')}`;
};

const InterviewRoom = () => {
    const { sessionId } = useParams();
    const navigate = useNavigate();

    const [room, setRoom] = useState(null);
    const [token, setToken] = useState('');
    const [url, setUrl] = useState('');
    const [roomName, setRoomName] = useState('');
    const [meta, setMeta] = useState({});

    const [isConnected, setIsConnected] = useState(false);
    const [connectionError, setConnectionError] = useState('');
    const [agentJoined, setAgentJoined] = useState(false);
    const [aiSpeaking, setAiSpeaking] = useState(false);

    const [isMicOn, setIsMicOn] = useState(false);
    const [isCamOn, setIsCamOn] = useState(false);
    const [camAvailable, setCamAvailable] = useState(true);
    const [mediaWarning, setMediaWarning] = useState('');
    const [micError, setMicError] = useState('');
    const [audioEnabled, setAudioEnabled] = useState(true);

    const [transcripts, setTranscripts] = useState([]);
    const [elapsedSeconds, setElapsedSeconds] = useState(0);
    const [showEndModal, setShowEndModal] = useState(false);
    const [isEnding, setIsEnding] = useState(false);

    const localVideoRef = useRef(null);
    const transcriptRef = useRef(null);
    const audioElementsRef = useRef([]);
    const localTracksRef = useRef([]);
    const transcriptsRef = useRef([]);
    const roomRef = useRef(null);
    const navigatingAwayRef = useRef(false);

    useEffect(() => {
        transcriptsRef.current = transcripts;
        if (sessionId && transcripts.length > 0) {
            localStorage.setItem(`interview_transcript_${sessionId}`, JSON.stringify(transcripts));
        }
    }, [transcripts, sessionId]);

    useEffect(() => {
        if (transcriptRef.current) {
            transcriptRef.current.scrollTop = transcriptRef.current.scrollHeight;
        }
    }, [transcripts]);

    // Load stored session details
    useEffect(() => {
        const storedToken = localStorage.getItem(`interview_token_${sessionId}`);
        const storedUrl = localStorage.getItem(`interview_url_${sessionId}`);
        const storedRoom = localStorage.getItem(`interview_room_${sessionId}`);
        const storedMetaRaw = localStorage.getItem(`interview_meta_${sessionId}`);

        if (!storedToken || !storedUrl) {
            navigate('/');
            return;
        }

        setToken(storedToken);
        setUrl(storedUrl);
        setRoomName(storedRoom || sessionId);
        if (storedMetaRaw) {
            try {
                setMeta(JSON.parse(storedMetaRaw));
            } catch {
                setMeta({});
            }
        }
    }, [sessionId, navigate]);

    // Interview elapsed timer
    useEffect(() => {
        if (!isConnected) return;
        const timer = setInterval(() => {
            setElapsedSeconds((prev) => prev + 1);
        }, 1000);
        return () => clearInterval(timer);
    }, [isConnected]);

    const publishTracks = useCallback(async (currentRoom) => {
        setMicError('');
        setMediaWarning('');

        // 1. Publish microphone independently so camera failures never block voice
        try {
            const audioTrack = await createLocalAudioTrack({
                echoCancellation: true,
                noiseSuppression: true,
                autoGainControl: true,
            });
            localTracksRef.current.push(audioTrack);
            await currentRoom.localParticipant.publishTrack(audioTrack);
            setIsMicOn(true);
        } catch (err) {
            console.error('Microphone error:', err);
            setIsMicOn(false);
            setMicError('Microphone access failed. Enable mic permissions in your browser and retry.');
        }

        // 2. Publish camera optionally
        try {
            const videoTrack = await createLocalVideoTrack();
            localTracksRef.current.push(videoTrack);
            await currentRoom.localParticipant.publishTrack(videoTrack);
            if (localVideoRef.current) {
                videoTrack.attach(localVideoRef.current);
            }
            setIsCamOn(true);
            setCamAvailable(true);
        } catch (err) {
            console.warn('Camera unavailable, continuing voice-only:', err);
            setIsCamOn(false);
            setCamAvailable(false);
            setMediaWarning('Camera unavailable — continuing in voice-only mode.');
        }
    }, []);

    // Connect to LiveKit Room
    useEffect(() => {
        if (!token || !url) return;

        let active = true;
        navigatingAwayRef.current = false;

        const newRoom = new Room({
            adaptiveStream: true,
            dynacast: true,
        });
        roomRef.current = newRoom;
        setRoom(newRoom);

        const goToSummary = () => {
            if (!active || navigatingAwayRef.current) return;
            navigatingAwayRef.current = true;
            navigate(`/success/${sessionId}`);
        };

        newRoom.on(RoomEvent.Connected, () => {
            if (!active) return;
            setIsConnected(true);
            setConnectionError('');
            if (newRoom.remoteParticipants.size > 0) {
                setAgentJoined(true);
            }
            publishTracks(newRoom);
        });

        newRoom.on(RoomEvent.ParticipantConnected, () => {
            if (!active) return;
            setAgentJoined(true);
        });

        newRoom.on(RoomEvent.ActiveSpeakersChanged, (speakers) => {
            if (!active) return;
            const remoteSpeaking = speakers.some((p) => p.identity !== newRoom.localParticipant?.identity);
            setAiSpeaking(remoteSpeaking);
        });

        newRoom.on(RoomEvent.Disconnected, () => {
            if (!active) return;
            setIsConnected(false);
            goToSummary();
        });

        newRoom.on(RoomEvent.TrackSubscribed, (track) => {
            if (!active) return;
            setAgentJoined(true);

            if (track.kind === 'audio') {
                const audioElement = track.attach();
                audioElement.autoplay = true;
                audioElement.setAttribute('playsinline', 'true');
                audioElement.volume = 1.0;
                audioElement.style.display = 'none';
                document.body.appendChild(audioElement);
                audioElementsRef.current.push(audioElement);

                audioElement.play().catch(() => {});
                setAudioEnabled(newRoom.canPlaybackAudio);
            }
        });

        newRoom.on(RoomEvent.AudioPlaybackStatusChanged, () => {
            if (!active) return;
            setAudioEnabled(newRoom.canPlaybackAudio);
        });

        newRoom.on(RoomEvent.DataReceived, (payload) => {
            if (!active) return;
            try {
                const data = JSON.parse(new TextDecoder().decode(payload));

                if (data.type === 'AGENT_READY') {
                    setAgentJoined(true);
                } else if (data.type === 'INTERVIEW_ENDED') {
                    newRoom.disconnect();
                    goToSummary();
                } else if (data.type === 'TRANSCRIPT' && data.text) {
                    setAgentJoined(true);
                    setTranscripts((prev) => [
                        ...prev.slice(-80),
                        {
                            id: `${Date.now()}-${Math.random()}`,
                            speaker: data.speaker,
                            text: data.text,
                            timestamp: new Date().toLocaleTimeString([], { hour: '2-digit', minute: '2-digit' }),
                        },
                    ]);
                }
            } catch (e) {
                console.error('Failed to parse data packet:', e);
            }
        });

        const connect = async () => {
            try {
                await newRoom.connect(url, token);
                if (!active) return;
                setAudioEnabled(newRoom.canPlaybackAudio);
                if (!newRoom.canPlaybackAudio) {
                    newRoom.startAudio().catch(() => {});
                }
            } catch (error) {
                console.error('Failed to connect to LiveKit:', error);
                if (active) {
                    setConnectionError('Unable to connect to the LiveKit room. Check your network and try again.');
                }
            }
        };

        connect();

        const unlockAudio = () => {
            newRoom.startAudio().catch(() => {});
            audioElementsRef.current.forEach((el) => el.play().catch(() => {}));
        };
        document.addEventListener('pointerdown', unlockAudio);
        document.addEventListener('keydown', unlockAudio);

        return () => {
            active = false;
            document.removeEventListener('pointerdown', unlockAudio);
            document.removeEventListener('keydown', unlockAudio);

            localTracksRef.current.forEach((track) => {
                try {
                    track.stop();
                } catch {
                    /* ignore */
                }
            });
            localTracksRef.current = [];

            audioElementsRef.current.forEach((el) => {
                try {
                    el.pause();
                    el.remove();
                } catch {
                    /* ignore */
                }
            });
            audioElementsRef.current = [];

            newRoom.disconnect();
        };
    }, [token, url, sessionId, navigate, publishTracks]);

    const toggleMic = useCallback(() => {
        const currentRoom = roomRef.current;
        if (!currentRoom) return;
        const audioTrack = currentRoom.localParticipant
            .getTrackPublications()
            .find((pub) => pub.kind === 'audio')?.track;
        if (!audioTrack) return;

        if (isMicOn) {
            audioTrack.mute();
        } else {
            audioTrack.unmute();
        }
        setIsMicOn(!isMicOn);
    }, [isMicOn]);

    const toggleCam = useCallback(() => {
        const currentRoom = roomRef.current;
        if (!currentRoom || !camAvailable) return;
        const videoTrack = currentRoom.localParticipant
            .getTrackPublications()
            .find((pub) => pub.kind === 'video')?.track;
        if (!videoTrack) return;

        if (isCamOn) {
            videoTrack.mute();
        } else {
            videoTrack.unmute();
        }
        setIsCamOn(!isCamOn);
    }, [isCamOn, camAvailable]);

    // Keyboard shortcuts: M for mic, V for camera
    useEffect(() => {
        const onKeyDown = (e) => {
            if (e.target.tagName === 'INPUT' || e.target.tagName === 'TEXTAREA') return;
            if (e.key === 'm' || e.key === 'M') toggleMic();
            if (e.key === 'v' || e.key === 'V') toggleCam();
        };
        window.addEventListener('keydown', onKeyDown);
        return () => window.removeEventListener('keydown', onKeyDown);
    }, [toggleMic, toggleCam]);

    const enableAudio = async () => {
        try {
            if (room) {
                await room.startAudio();
            }
            await Promise.all(audioElementsRef.current.map((el) => el.play().catch(() => {})));
            setAudioEnabled(room ? room.canPlaybackAudio : true);
        } catch (err) {
            console.error('Failed to enable audio:', err);
        }
    };

    const confirmEndInterview = async () => {
        setIsEnding(true);
        if (room && room.localParticipant) {
            try {
                const payload = JSON.stringify({ type: 'USER_ENDED_CALL' });
                await room.localParticipant.publishData(new TextEncoder().encode(payload), {
                    reliable: true,
                    topic: 'user_actions',
                });
            } catch (e) {
                console.warn('Could not send USER_ENDED_CALL signal:', e);
            }
            setTimeout(() => {
                if (!navigatingAwayRef.current) {
                    navigatingAwayRef.current = true;
                    room.disconnect();
                    navigate(`/success/${sessionId}`);
                }
            }, 900);
        } else {
            navigate(`/success/${sessionId}`);
        }
    };

    const targetMinutes = meta.interviewDuration || 15;
    const lastBotTurn = [...transcripts].reverse().find((t) => t.speaker !== 'user');
    const roleLabel = ROLE_LABELS[meta.jobRole] || 'Technical Interview';

    return (
        <div className="h-screen flex flex-col bg-[#09090b] overflow-hidden">
            {/* Top Studio Header */}
            <header className="px-5 py-3 border-b border-white/[0.07] bg-zinc-950/80 backdrop-blur-md flex flex-wrap items-center justify-between gap-3 z-10">
                <div className="flex items-center gap-3">
                    <div className="w-8 h-8 rounded-lg bg-indigo-500/15 border border-indigo-400/30 flex items-center justify-center text-indigo-400">
                        <Bot className="w-4 h-4" />
                    </div>
                    <div>
                        <div className="flex items-center gap-2">
                            <span className="font-display font-semibold text-sm text-white">
                                {meta.candidateName ? `${meta.candidateName} — ` : ''}
                                {roleLabel}
                            </span>
                            {meta.experienceLevel && (
                                <span className="text-[10px] uppercase tracking-wider px-2 py-0.5 rounded-full bg-white/5 border border-white/10 text-zinc-300">
                                    {meta.experienceLevel}
                                </span>
                            )}
                        </div>
                        <div className="text-[11px] font-mono text-zinc-500 truncate max-w-[260px] sm:max-w-md">{roomName}</div>
                    </div>
                </div>

                <div className="flex items-center gap-2.5">
                    {/* Timer */}
                    <div className="flex items-center gap-1.5 px-3 py-1.5 rounded-lg bg-white/[0.04] border border-white/[0.08] font-mono text-xs text-zinc-200">
                        <Clock className="w-3.5 h-3.5 text-zinc-400" />
                        <span>{formatClock(elapsedSeconds)}</span>
                        <span className="text-zinc-500">/ {formatClock(targetMinutes * 60)}</span>
                    </div>

                    {/* Agent Status Badge */}
                    <div
                        className={`flex items-center gap-2 px-3 py-1.5 rounded-lg border text-xs font-medium ${
                            !isConnected
                                ? 'bg-amber-500/10 border-amber-500/25 text-amber-300'
                                : agentJoined
                                  ? 'bg-emerald-500/10 border-emerald-500/25 text-emerald-300'
                                  : 'bg-indigo-500/10 border-indigo-500/25 text-indigo-300'
                        }`}
                    >
                        <span
                            className={`w-2 h-2 rounded-full ${
                                !isConnected
                                    ? 'bg-amber-400 animate-pulse'
                                    : agentJoined
                                      ? 'bg-emerald-400'
                                      : 'bg-indigo-400 animate-pulse'
                            }`}
                        />
                        {!isConnected ? 'Connecting...' : agentJoined ? 'AI Connected' : 'Waiting for AI...'}
                    </div>

                    {!audioEnabled && isConnected && (
                        <button
                            onClick={enableAudio}
                            className="flex items-center gap-1.5 px-3 py-1.5 rounded-lg bg-indigo-600 hover:bg-indigo-500 text-white text-xs font-semibold transition-colors animate-pulse"
                        >
                            <Volume2 className="w-3.5 h-3.5" /> Enable AI Audio
                        </button>
                    )}
                </div>
            </header>

            {/* Non-blocking Alerts */}
            {(connectionError || micError || mediaWarning) && (
                <div className="px-5 pt-3 space-y-2">
                    {connectionError && (
                        <div className="flex items-center justify-between gap-3 px-4 py-2.5 rounded-xl bg-red-500/10 border border-red-500/25 text-red-200 text-xs">
                            <span className="flex items-center gap-2">
                                <AlertTriangle className="w-4 h-4 shrink-0" /> {connectionError}
                            </span>
                            <button
                                onClick={() => navigate('/')}
                                className="px-3 py-1 rounded-lg bg-red-500/20 hover:bg-red-500/30 font-medium"
                            >
                                Back to Setup
                            </button>
                        </div>
                    )}
                    {micError && (
                        <div className="flex items-center justify-between gap-3 px-4 py-2.5 rounded-xl bg-red-500/10 border border-red-500/25 text-red-200 text-xs">
                            <span className="flex items-center gap-2">
                                <MicOff className="w-4 h-4 shrink-0" /> {micError}
                            </span>
                            <button
                                onClick={() => room && publishTracks(room)}
                                className="flex items-center gap-1 px-3 py-1 rounded-lg bg-red-500/20 hover:bg-red-500/30 font-medium"
                            >
                                <RefreshCw className="w-3 h-3" /> Retry Mic
                            </button>
                        </div>
                    )}
                    {mediaWarning && !micError && (
                        <div className="flex items-center justify-between gap-3 px-4 py-2 rounded-xl bg-amber-500/10 border border-amber-500/20 text-amber-200 text-xs">
                            <span>{mediaWarning}</span>
                            <button onClick={() => setMediaWarning('')} className="text-amber-300 hover:text-white">
                                Dismiss
                            </button>
                        </div>
                    )}
                </div>
            )}

            {/* Main Studio Grid */}
            <div className="flex-1 p-4 sm:p-5 grid grid-cols-1 lg:grid-cols-12 gap-5 overflow-hidden">
                {/* Left: AI Interviewer Stage + PiP Candidate Camera */}
                <div className="lg:col-span-7 xl:col-span-8 relative studio-card rounded-2xl overflow-hidden flex flex-col items-center justify-center p-6">
                    {/* Subtle status label */}
                    <div className="absolute top-4 left-4 flex items-center gap-2 px-3 py-1.5 rounded-full bg-white/[0.04] border border-white/[0.08] text-xs text-zinc-300">
                        <span className={`w-2 h-2 rounded-full ${aiSpeaking ? 'bg-emerald-400 animate-ping' : 'bg-zinc-500'}`} />
                        {!isConnected
                            ? 'Connecting to room...'
                            : !agentJoined
                              ? 'Dispatching AI interviewer...'
                              : aiSpeaking
                                ? 'AI Interviewer is speaking'
                                : 'Listening to you...'}
                    </div>

                    {/* Reactive AI Voice Orb & Bars */}
                    <div className="flex flex-col items-center max-w-xl text-center">
                        <div
                            className={`relative w-32 h-32 sm:w-36 sm:h-36 rounded-full flex items-center justify-center transition-all duration-300 ${
                                aiSpeaking
                                    ? 'bg-indigo-500/20 border-2 border-indigo-400/60 shadow-[0_0_70px_rgba(99,102,241,0.35)] scale-105'
                                    : 'bg-white/[0.04] border border-white/10 shadow-[0_0_40px_rgba(99,102,241,0.12)]'
                            }`}
                        >
                            {!agentJoined ? (
                                <Loader2 className="w-9 h-9 text-indigo-400 animate-spin" />
                            ) : (
                                <div className="flex items-center gap-1.5 h-12">
                                    {[0, 150, 300, 150, 0].map((delay, idx) => (
                                        <span
                                            key={idx}
                                            style={{ animationDelay: `${delay}ms` }}
                                            className={`w-2 rounded-full transition-all ${
                                                aiSpeaking
                                                    ? 'h-11 bg-indigo-400 animate-wave'
                                                    : idx === 2
                                                      ? 'h-5 bg-zinc-400'
                                                      : 'h-3 bg-zinc-600'
                                            }`}
                                        />
                                    ))}
                                </div>
                            )}
                        </div>

                        <div className="mt-6">
                            <h2 className="font-display text-lg font-semibold text-white">Gemini AI Technical Interviewer</h2>
                            <p className="text-xs text-zinc-400 mt-1">
                                {lastBotTurn
                                    ? `“${lastBotTurn.text}”`
                                    : agentJoined
                                      ? 'Connected — say hello or wait a moment for the opening greeting.'
                                      : 'Setting up live audio session...'}
                            </p>
                        </div>
                    </div>

                    {/* Candidate PiP Video */}
                    <div className="absolute bottom-24 right-4 sm:bottom-5 sm:right-5 w-36 sm:w-48 aspect-video rounded-xl overflow-hidden border border-white/15 bg-zinc-950 shadow-2xl">
                        <video
                            ref={localVideoRef}
                            className={`w-full h-full object-cover transform scale-x-[-1] ${
                                camAvailable && isCamOn ? 'block' : 'hidden'
                            }`}
                            autoPlay
                            playsInline
                            muted
                        />
                        {(!camAvailable || !isCamOn) && (
                            <div className="w-full h-full flex flex-col items-center justify-center text-zinc-500">
                                <User className="w-6 h-6 mb-1" />
                                <span className="text-[10px]">{camAvailable ? 'Camera Off' : 'Voice Only'}</span>
                            </div>
                        )}
                        <div className="absolute bottom-1.5 left-1.5 px-2 py-0.5 rounded bg-black/70 text-[10px] font-medium text-zinc-200 flex items-center gap-1">
                            {isMicOn ? <Mic className="w-2.5 h-2.5 text-emerald-400" /> : <MicOff className="w-2.5 h-2.5 text-red-400" />}
                            <span>You</span>
                        </div>
                    </div>

                    {/* Floating Control Dock */}
                    <div className="absolute bottom-5 left-1/2 -translate-x-1/2 flex items-center gap-3 px-4 py-2.5 rounded-2xl bg-zinc-950/90 border border-white/10 backdrop-blur-xl shadow-2xl">
                        <button
                            onClick={toggleMic}
                            title="Toggle Mic (M)"
                            className={`p-3.5 rounded-xl transition-all ${
                                isMicOn
                                    ? 'bg-white/10 hover:bg-white/15 text-white'
                                    : 'bg-red-500/20 text-red-300 border border-red-500/35'
                            }`}
                        >
                            {isMicOn ? <Mic className="w-5 h-5" /> : <MicOff className="w-5 h-5" />}
                        </button>

                        <button
                            onClick={toggleCam}
                            disabled={!camAvailable}
                            title={camAvailable ? 'Toggle Camera (V)' : 'Camera unavailable'}
                            className={`p-3.5 rounded-xl transition-all disabled:opacity-40 disabled:cursor-not-allowed ${
                                isCamOn && camAvailable
                                    ? 'bg-white/10 hover:bg-white/15 text-white'
                                    : 'bg-white/5 text-zinc-400 border border-white/10'
                            }`}
                        >
                            {isCamOn && camAvailable ? <Video className="w-5 h-5" /> : <VideoOff className="w-5 h-5" />}
                        </button>

                        <div className="w-px h-7 bg-white/10" />

                        <button
                            onClick={() => setShowEndModal(true)}
                            className="flex items-center gap-2 px-4 py-3 rounded-xl bg-red-600 hover:bg-red-500 text-white text-sm font-semibold transition-colors"
                        >
                            <PhoneOff className="w-4 h-4" />
                            <span>End</span>
                        </button>
                    </div>
                </div>

                {/* Right: Live Transcript Feed */}
                <div className="lg:col-span-5 xl:col-span-4 studio-card rounded-2xl p-4 sm:p-5 flex flex-col overflow-hidden">
                    <div className="flex items-center justify-between pb-3 mb-3 border-b border-white/[0.07]">
                        <div className="flex items-center gap-2 text-xs font-semibold uppercase tracking-wider text-zinc-300">
                            <MessageSquare className="w-4 h-4 text-indigo-400" />
                            <span>Live Transcript</span>
                        </div>
                        <span className="text-[11px] font-mono text-zinc-500">{transcripts.length} turns</span>
                    </div>

                    <div ref={transcriptRef} className="flex-1 overflow-y-auto custom-scrollbar space-y-3 pr-1">
                        {transcripts.length === 0 ? (
                            <div className="h-full flex flex-col items-center justify-center text-center px-4 text-zinc-500">
                                <p className="text-xs leading-relaxed">
                                    Live conversation transcripts will appear here in real time once you and the AI interviewer begin speaking.
                                </p>
                            </div>
                        ) : (
                            transcripts.map((t) => {
                                const isUser = t.speaker === 'user';
                                return (
                                    <div
                                        key={t.id}
                                        className={`p-3 rounded-xl border text-sm leading-relaxed ${
                                            isUser
                                                ? 'bg-indigo-500/10 border-indigo-400/20 ml-4 text-zinc-100'
                                                : 'bg-white/[0.03] border-white/[0.07] mr-4 text-zinc-200'
                                        }`}
                                    >
                                        <div className="flex items-center justify-between mb-1">
                                            <span
                                                className={`text-[11px] font-semibold uppercase tracking-wider ${
                                                    isUser ? 'text-indigo-300' : 'text-emerald-300'
                                                }`}
                                            >
                                                {isUser ? 'You' : 'AI Interviewer'}
                                            </span>
                                            <span className="text-[10px] font-mono text-zinc-500">{t.timestamp}</span>
                                        </div>
                                        <p className="text-xs sm:text-sm">{t.text}</p>
                                    </div>
                                );
                            })
                        )}
                    </div>

                    <div className="pt-3 mt-3 border-t border-white/[0.06] text-[11px] text-zinc-500 flex items-center justify-between">
                        <span>Shortcuts: M = mic, V = camera</span>
                        <span>Synced to S3</span>
                    </div>
                </div>
            </div>

            {/* In-App End Interview Confirmation Modal */}
            {showEndModal && (
                <div className="fixed inset-0 z-50 bg-black/70 backdrop-blur-sm flex items-center justify-center p-4">
                    <div className="max-w-md w-full studio-card rounded-2xl p-6 space-y-4">
                        <h3 className="font-display text-lg font-bold text-white">End Interview Session?</h3>
                        <p className="text-sm text-zinc-400">
                            This will conclude the interview, finalize your S3 cloud recording & transcript, and generate your AI evaluation scorecard.
                        </p>
                        <div className="flex items-center justify-end gap-3 pt-2">
                            <button
                                type="button"
                                disabled={isEnding}
                                onClick={() => setShowEndModal(false)}
                                className="px-4 py-2 rounded-xl bg-white/5 hover:bg-white/10 text-sm font-medium text-zinc-200 transition-colors"
                            >
                                Keep Talking
                            </button>
                            <button
                                type="button"
                                disabled={isEnding}
                                onClick={confirmEndInterview}
                                className="px-4 py-2 rounded-xl bg-red-600 hover:bg-red-500 text-sm font-semibold text-white transition-colors disabled:opacity-50"
                            >
                                {isEnding ? 'Finishing...' : 'End & View Report'}
                            </button>
                        </div>
                    </div>
                </div>
            )}
        </div>
    );
};

export default InterviewRoom;
