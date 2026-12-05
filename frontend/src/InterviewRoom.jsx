import React, { useCallback, useEffect, useRef, useState } from 'react';
import { useNavigate, useParams } from 'react-router-dom';
import { Room, RoomEvent, Track, createLocalAudioTrack, createLocalVideoTrack } from 'livekit-client';
import {
    AlertTriangle,
    Bot,
    Clock,
    Columns2,
    FileEdit,
    Loader2,
    Maximize2,
    MessageSquare,
    Mic,
    MicOff,
    PanelRightClose,
    PanelRightOpen,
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

const PHASES = ['Intro', 'Background', 'Technical', 'Wrap-up'];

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
    const [preferredDevices, setPreferredDevices] = useState({});

    const [isConnected, setIsConnected] = useState(false);
    const [connectionError, setConnectionError] = useState('');
    const [agentJoined, setAgentJoined] = useState(false);
    const [aiSpeaking, setAiSpeaking] = useState(false);
    const [userSpeaking, setUserSpeaking] = useState(false);

    const [isMicOn, setIsMicOn] = useState(false);
    const [isCamOn, setIsCamOn] = useState(false);
    const [camAvailable, setCamAvailable] = useState(true);
    const [mediaWarning, setMediaWarning] = useState('');
    const [micError, setMicError] = useState('');
    const [audioEnabled, setAudioEnabled] = useState(true);

    // Interactive layout & drawer controls
    const [stageLayout, setStageLayout] = useState('split'); // 'split' | 'ai' | 'user'
    const [showSidebar, setShowSidebar] = useState(true);
    const [activeTab, setActiveTab] = useState('transcript');
    const [scratchpad, setScratchpad] = useState('');

    const [transcripts, setTranscripts] = useState([]);
    const [elapsedSeconds, setElapsedSeconds] = useState(0);
    const [showEndModal, setShowEndModal] = useState(false);
    const [isEnding, setIsEnding] = useState(false);

    const localVideoRef = useRef(null);
    const transcriptRef = useRef(null);
    const audioElementsRef = useRef([]);
    const localTracksRef = useRef([]);
    const roomRef = useRef(null);
    const navigatingAwayRef = useRef(false);

    useEffect(() => {
        if (sessionId && transcripts.length > 0) {
            localStorage.setItem(`interview_transcript_${sessionId}`, JSON.stringify(transcripts));
        }
    }, [transcripts, sessionId]);

    useEffect(() => {
        if (sessionId) {
            localStorage.setItem(`interview_notes_${sessionId}`, scratchpad);
        }
    }, [scratchpad, sessionId]);

    useEffect(() => {
        if (transcriptRef.current && activeTab === 'transcript') {
            transcriptRef.current.scrollTop = transcriptRef.current.scrollHeight;
        }
    }, [transcripts, activeTab]);

    // Load stored session details
    useEffect(() => {
        const storedToken = localStorage.getItem(`interview_token_${sessionId}`);
        const storedUrl = localStorage.getItem(`interview_url_${sessionId}`);
        const storedRoom = localStorage.getItem(`interview_room_${sessionId}`);
        const storedMetaRaw = localStorage.getItem(`interview_meta_${sessionId}`);
        const storedDevicesRaw = localStorage.getItem(`interview_devices_${sessionId}`);
        const storedNotes = localStorage.getItem(`interview_notes_${sessionId}`);

        if (!storedToken || !storedUrl) {
            navigate('/');
            return;
        }

        setToken(storedToken);
        setUrl(storedUrl);
        setRoomName(storedRoom || sessionId);
        if (storedNotes) setScratchpad(storedNotes);
        if (storedMetaRaw) {
            try {
                setMeta(JSON.parse(storedMetaRaw));
            } catch {
                setMeta({});
            }
        }
        if (storedDevicesRaw) {
            try {
                setPreferredDevices(JSON.parse(storedDevicesRaw));
            } catch {
                setPreferredDevices({});
            }
        }
    }, [sessionId, navigate]);

    // Timer
    useEffect(() => {
        if (!isConnected) return;
        const timer = setInterval(() => {
            setElapsedSeconds((prev) => prev + 1);
        }, 1000);
        return () => clearInterval(timer);
    }, [isConnected]);

    const publishTracks = useCallback(
        async (currentRoom) => {
            setMicError('');
            setMediaWarning('');

            try {
                const baseAudioOpts = {
                    echoCancellation: true,
                    noiseSuppression: true,
                    autoGainControl: true,
                };
                let audioTrack;
                try {
                    audioTrack = await createLocalAudioTrack({
                        ...baseAudioOpts,
                        ...(preferredDevices.audioDeviceId ? { deviceId: preferredDevices.audioDeviceId } : {}),
                    });
                } catch (deviceErr) {
                    if (!preferredDevices.audioDeviceId) throw deviceErr;
                    audioTrack = await createLocalAudioTrack(baseAudioOpts);
                }
                localTracksRef.current.push(audioTrack);
                await currentRoom.localParticipant.publishTrack(audioTrack, { source: Track.Source.Microphone });
                setIsMicOn(true);
            } catch (err) {
                console.error('Microphone error:', err);
                setIsMicOn(false);
                setMicError('Microphone access failed. Enable mic permissions in your browser and click Retry Mic.');
            }

            try {
                const videoOpts = preferredDevices.videoDeviceId ? { deviceId: preferredDevices.videoDeviceId } : {};
                let videoTrack;
                try {
                    videoTrack = await createLocalVideoTrack(videoOpts);
                } catch (deviceErr) {
                    if (!preferredDevices.videoDeviceId) throw deviceErr;
                    videoTrack = await createLocalVideoTrack();
                }
                localTracksRef.current.push(videoTrack);
                await currentRoom.localParticipant.publishTrack(videoTrack, { source: Track.Source.Camera });
                if (localVideoRef.current) {
                    videoTrack.attach(localVideoRef.current);
                }
                setIsCamOn(true);
                setCamAvailable(true);
            } catch (err) {
                console.warn('Camera unavailable, continuing voice-only:', err);
                setIsCamOn(false);
                setCamAvailable(false);
                setMediaWarning('Camera unavailable — continuing cleanly in voice-only mode.');
            }
        },
        [preferredDevices.audioDeviceId, preferredDevices.videoDeviceId]
    );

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
            if (newRoom.remoteParticipants.size > 0) setAgentJoined(true);
            publishTracks(newRoom);
        });

        newRoom.on(RoomEvent.ParticipantConnected, () => {
            if (!active) return;
            setAgentJoined(true);
        });

        newRoom.on(RoomEvent.ActiveSpeakersChanged, (speakers) => {
            if (!active) return;
            const localId = newRoom.localParticipant?.identity;
            const remoteSpeaking = speakers.some((p) => p.identity !== localId);
            const localSpeaking = Boolean(localId && speakers.some((p) => p.identity === localId));
            setAiSpeaking(remoteSpeaking);
            setUserSpeaking(localSpeaking);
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
                console.error('Failed to connect:', error);
                if (active) {
                    setConnectionError('Unable to connect to the LiveKit room. Please check your connection and try again.');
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

        if (isMicOn) audioTrack.mute();
        else audioTrack.unmute();
        setIsMicOn(!isMicOn);
    }, [isMicOn]);

    const toggleCam = useCallback(() => {
        const currentRoom = roomRef.current;
        if (!currentRoom || !camAvailable) return;
        const videoTrack = currentRoom.localParticipant
            .getTrackPublications()
            .find((pub) => pub.kind === 'video')?.track;
        if (!videoTrack) return;

        if (isCamOn) videoTrack.mute();
        else videoTrack.unmute();
        setIsCamOn(!isCamOn);
    }, [isCamOn, camAvailable]);

    useEffect(() => {
        const onKeyDown = (e) => {
            if (e.target.tagName === 'INPUT' || e.target.tagName === 'TEXTAREA') return;
            if (e.key === 'm' || e.key === 'M') toggleMic();
            if (e.key === 'v' || e.key === 'V') toggleCam();
            if (e.key === 't' || e.key === 'T') setShowSidebar((prev) => !prev);
        };
        window.addEventListener('keydown', onKeyDown);
        return () => window.removeEventListener('keydown', onKeyDown);
    }, [toggleMic, toggleCam]);

    const enableAudio = async () => {
        try {
            if (room) await room.startAudio();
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
    const progressPct = Math.min(1, elapsedSeconds / (targetMinutes * 60));
    const currentPhaseIdx = progressPct < 0.15 ? 0 : progressPct < 0.4 ? 1 : progressPct < 0.85 ? 2 : 3;
    const lastBotTurn = [...transcripts].reverse().find((t) => t.speaker !== 'user');
    const roleLabel = ROLE_LABELS[meta.jobRole] || 'Technical Interview';

    return (
        <div className="h-screen w-full flex flex-col bg-[#eef2f6] overflow-hidden">
            {/* Full-Width Top Studio Header */}
            <header className="px-5 py-2.5 border-b border-slate-200 bg-white/95 backdrop-blur-md flex flex-wrap items-center justify-between gap-3 z-10">
                <div className="flex items-center gap-3">
                    <div className="w-9 h-9 rounded-xl bg-gradient-to-br from-teal-600 to-indigo-700 text-white flex items-center justify-center shadow-sm">
                        <Bot className="w-4 h-4" />
                    </div>
                    <div>
                        <div className="flex items-center gap-2">
                            <span className="font-display font-bold text-sm text-slate-900">
                                {meta.candidateName ? `${meta.candidateName} — ` : ''}
                                {roleLabel}
                            </span>
                            {meta.experienceLevel && (
                                <span className="text-[10px] font-semibold uppercase tracking-wider px-2 py-0.5 rounded-full bg-teal-50 border border-teal-200 text-teal-800">
                                    {meta.experienceLevel}
                                </span>
                            )}
                        </div>
                        <div className="text-[11px] font-mono text-slate-400 truncate max-w-[220px] sm:max-w-sm">{roomName}</div>
                    </div>
                </div>

                {/* Live Phase Tracker */}
                <div className="hidden xl:flex items-center gap-1 bg-slate-100 p-1 rounded-full border border-slate-200">
                    {PHASES.map((phase, idx) => (
                        <span
                            key={phase}
                            className={`px-3 py-1 rounded-full text-[11px] font-semibold transition-all ${
                                idx === currentPhaseIdx
                                    ? 'bg-white text-teal-700 shadow-sm'
                                    : idx < currentPhaseIdx
                                      ? 'text-emerald-700'
                                      : 'text-slate-400'
                            }`}
                        >
                            {phase}
                        </span>
                    ))}
                </div>

                <div className="flex items-center gap-2">
                    <div className="flex items-center gap-1.5 px-3 py-1.5 rounded-xl bg-slate-100 border border-slate-200 font-mono text-xs text-slate-800">
                        <Clock className="w-3.5 h-3.5 text-slate-500" />
                        <span className="font-semibold">{formatClock(elapsedSeconds)}</span>
                        <span className="text-slate-400">/ {formatClock(targetMinutes * 60)}</span>
                    </div>

                    <div
                        className={`flex items-center gap-2 px-3 py-1.5 rounded-xl border text-xs font-semibold ${
                            !isConnected
                                ? 'bg-amber-50 border-amber-200 text-amber-700'
                                : agentJoined
                                  ? 'bg-emerald-50 border-emerald-200 text-emerald-700'
                                  : 'bg-teal-50 border-teal-200 text-teal-800'
                        }`}
                    >
                        <span
                            className={`w-2 h-2 rounded-full ${
                                !isConnected
                                    ? 'bg-amber-500 animate-pulse'
                                    : agentJoined
                                      ? 'bg-emerald-500'
                                      : 'bg-teal-500 animate-pulse'
                            }`}
                        />
                        {!isConnected ? 'Connecting...' : agentJoined ? 'AI Connected' : 'Joining...'}
                    </div>

                    {!audioEnabled && isConnected && (
                        <button
                            onClick={enableAudio}
                            className="flex items-center gap-1.5 px-3 py-1.5 rounded-xl bg-teal-600 hover:bg-teal-700 text-white text-xs font-semibold shadow-sm animate-pulse"
                        >
                            <Volume2 className="w-3.5 h-3.5" /> Enable AI Audio
                        </button>
                    )}

                    <button
                        type="button"
                        onClick={() => setShowSidebar((prev) => !prev)}
                        className="p-2 rounded-xl border border-slate-200 bg-white hover:bg-slate-50 text-slate-700"
                        title="Toggle Transcript & Scratchpad (T)"
                    >
                        {showSidebar ? <PanelRightClose className="w-4 h-4" /> : <PanelRightOpen className="w-4 h-4" />}
                    </button>
                </div>
            </header>

            {/* Non-blocking Alerts */}
            {(connectionError || micError || mediaWarning) && (
                <div className="px-5 pt-2.5 space-y-2">
                    {connectionError && (
                        <div className="flex items-center justify-between gap-3 px-4 py-2 rounded-xl bg-red-50 border border-red-200 text-red-700 text-xs font-medium">
                            <span className="flex items-center gap-2">
                                <AlertTriangle className="w-4 h-4 shrink-0" /> {connectionError}
                            </span>
                            <button
                                onClick={() => navigate('/')}
                                className="px-3 py-1 rounded-lg bg-red-100 hover:bg-red-200 font-semibold"
                            >
                                Back to Setup
                            </button>
                        </div>
                    )}
                    {micError && (
                        <div className="flex items-center justify-between gap-3 px-4 py-2 rounded-xl bg-red-50 border border-red-200 text-red-700 text-xs font-medium">
                            <span className="flex items-center gap-2">
                                <MicOff className="w-4 h-4 shrink-0" /> {micError}
                            </span>
                            <button
                                onClick={() => room && publishTracks(room)}
                                className="flex items-center gap-1 px-3 py-1 rounded-lg bg-red-100 hover:bg-red-200 font-semibold"
                            >
                                <RefreshCw className="w-3 h-3" /> Retry Mic
                            </button>
                        </div>
                    )}
                    {mediaWarning && !micError && (
                        <div className="flex items-center justify-between gap-3 px-4 py-2 rounded-xl bg-amber-50 border border-amber-200 text-amber-800 text-xs">
                            <span>{mediaWarning}</span>
                            <button onClick={() => setMediaWarning('')} className="font-semibold hover:underline">
                                Dismiss
                            </button>
                        </div>
                    )}
                </div>
            )}

            {/* Full-Width Split Studio Area */}
            <div className="flex-1 p-4 flex gap-4 overflow-hidden">
                {/* LEFT / MAIN DUAL-VIDEO STAGE */}
                <div className="flex-1 flex flex-col gap-3 min-w-0 overflow-hidden">
                    <div
                        className={`flex-1 grid gap-4 min-h-0 ${
                            stageLayout === 'split'
                                ? 'grid-cols-1 md:grid-cols-2'
                                : 'grid-cols-1'
                        }`}
                    >
                        {/* TILE 1: BIG CANDIDATE LIVE CAMERA */}
                        <div
                            className={`relative video-stage rounded-3xl overflow-hidden border border-slate-800/40 flex items-center justify-center min-h-[240px] ${
                                stageLayout === 'ai' ? 'hidden' : 'block'
                            }`}
                        >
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
                                <div className="text-center px-6 text-slate-300">
                                    <div className="w-20 h-20 rounded-full bg-white/10 border border-white/20 flex items-center justify-center mx-auto mb-3">
                                        <User className="w-8 h-8 text-teal-300" />
                                    </div>
                                    <p className="text-sm font-semibold text-white">
                                        {meta.candidateName || 'Candidate'}
                                    </p>
                                    <p className="text-xs text-slate-400 mt-1">
                                        {camAvailable ? 'Camera is turned off' : 'Voice-only mode'}
                                    </p>
                                </div>
                            )}

                            {/* Top-left candidate badge */}
                            <div
                                className={`absolute top-4 left-4 flex items-center gap-2 px-3 py-1.5 rounded-full backdrop-blur-md border text-xs font-medium text-white transition-all ${
                                    userSpeaking && isMicOn
                                        ? 'bg-emerald-600/85 border-emerald-300 shadow-lg shadow-emerald-950/30'
                                        : 'bg-slate-950/70 border-white/15'
                                }`}
                            >
                                {isMicOn ? (
                                    <Mic className={`w-3.5 h-3.5 ${userSpeaking ? 'text-white animate-pulse' : 'text-emerald-400'}`} />
                                ) : (
                                    <MicOff className="w-3.5 h-3.5 text-red-400" />
                                )}
                                <span>{meta.candidateName || 'You'}</span>
                                {userSpeaking && isMicOn && <span className="text-[10px] text-emerald-100">• Speaking</span>}
                            </div>

                            <button
                                type="button"
                                onClick={() => setStageLayout(stageLayout === 'user' ? 'split' : 'user')}
                                className="absolute top-4 right-4 p-2 rounded-xl bg-slate-950/60 hover:bg-slate-900/80 text-white border border-white/15"
                                title={stageLayout === 'user' ? 'Back to Split View' : 'Expand Your Video'}
                            >
                                {stageLayout === 'user' ? <Columns2 className="w-4 h-4" /> : <Maximize2 className="w-4 h-4" />}
                            </button>
                        </div>

                        {/* TILE 2: BIG AI INTERVIEWER STAGE */}
                        <div
                            className={`relative video-stage rounded-3xl overflow-hidden border border-slate-800/40 flex flex-col items-center justify-center p-6 min-h-[240px] ${
                                stageLayout === 'user' ? 'hidden' : 'flex'
                            }`}
                        >
                            {/* Top-left AI speech status */}
                            <div className="absolute top-4 left-4 flex items-center gap-2 px-3 py-1.5 rounded-full bg-slate-950/70 backdrop-blur-md border border-white/15 text-xs font-medium text-white">
                                <span
                                    className={`w-2 h-2 rounded-full ${
                                        aiSpeaking ? 'bg-teal-400 animate-ping' : 'bg-slate-400'
                                    }`}
                                />
                                {!isConnected
                                    ? 'Connecting to room...'
                                    : !agentJoined
                                      ? 'Dispatching AI interviewer...'
                                      : aiSpeaking
                                        ? 'AI Interviewer speaking'
                                        : 'AI listening...'}
                            </div>

                            <button
                                type="button"
                                onClick={() => setStageLayout(stageLayout === 'ai' ? 'split' : 'ai')}
                                className="absolute top-4 right-4 p-2 rounded-xl bg-slate-950/60 hover:bg-slate-900/80 text-white border border-white/15"
                                title={stageLayout === 'ai' ? 'Back to Split View' : 'Expand AI Stage'}
                            >
                                {stageLayout === 'ai' ? <Columns2 className="w-4 h-4" /> : <Maximize2 className="w-4 h-4" />}
                            </button>

                            {/* Reactive Voice Orb */}
                            <div className="relative flex items-center justify-center">
                                {aiSpeaking && (
                                    <>
                                        <span className="absolute w-44 h-44 rounded-full bg-teal-400/15 animate-ping" />
                                        <span className="absolute w-36 h-36 rounded-full border border-teal-300/50 animate-pulse" />
                                    </>
                                )}
                                <div
                                    className={`relative w-28 h-28 sm:w-32 sm:h-32 rounded-full flex items-center justify-center transition-all duration-300 ${
                                        aiSpeaking
                                            ? 'bg-gradient-to-br from-teal-500 to-indigo-600 text-white shadow-[0_0_60px_rgba(20,184,166,0.4)] scale-105'
                                            : 'bg-white/10 text-teal-300 border border-white/20'
                                    }`}
                                >
                                    {!agentJoined ? (
                                        <Loader2 className="w-8 h-8 animate-spin" />
                                    ) : (
                                        <div className="flex items-center gap-1.5 h-10">
                                            {[0, 140, 280, 140, 0].map((delay, idx) => (
                                                <span
                                                    key={idx}
                                                    style={{ animationDelay: `${delay}ms` }}
                                                    className={`w-1.5 rounded-full transition-all ${
                                                        aiSpeaking
                                                            ? 'h-9 bg-white animate-wave'
                                                            : idx === 2
                                                              ? 'h-5 bg-teal-300'
                                                              : 'h-3 bg-teal-300/50'
                                                    }`}
                                                />
                                            ))}
                                        </div>
                                    )}
                                </div>
                            </div>

                            {/* Live Subtitle / Question Caption */}
                            <div className="mt-6 w-full max-w-lg text-center">
                                <div className="text-xs font-semibold uppercase tracking-wider text-teal-300 mb-2">
                                    Gemini AI Technical Interviewer
                                </div>
                                <div className="bg-slate-950/65 backdrop-blur-md border border-white/15 rounded-2xl px-4 py-3 text-xs sm:text-sm text-slate-100 leading-relaxed">
                                    {lastBotTurn
                                        ? `“${lastBotTurn.text}”`
                                        : agentJoined
                                          ? 'Connected — say hello or wait a moment for the opening question.'
                                          : 'Starting voice session...'}
                                </div>
                            </div>
                        </div>
                    </div>

                    {/* Bottom Control Bar */}
                    <div className="flex flex-wrap items-center justify-between gap-3 px-5 py-2.5 rounded-2xl studio-card">
                        <div className="hidden sm:flex items-center gap-3 text-[11px] text-slate-500">
                            <span>Shortcuts:</span>
                            <kbd className="px-1.5 py-0.5 rounded bg-slate-100 border border-slate-200 font-mono text-slate-700">M</kbd>
                            <span>Mic</span>
                            <kbd className="px-1.5 py-0.5 rounded bg-slate-100 border border-slate-200 font-mono text-slate-700">V</kbd>
                            <span>Cam</span>
                            <kbd className="px-1.5 py-0.5 rounded bg-slate-100 border border-slate-200 font-mono text-slate-700">T</kbd>
                            <span>Panel</span>
                        </div>

                        <div className="flex items-center gap-2.5 mx-auto sm:mx-0">
                            <button
                                onClick={toggleMic}
                                className={`flex items-center gap-2 px-4 py-2.5 rounded-xl text-xs font-semibold transition-all ${
                                    isMicOn
                                        ? 'bg-slate-100 hover:bg-slate-200 text-slate-800'
                                        : 'bg-red-50 text-red-700 border border-red-200'
                                }`}
                            >
                                {isMicOn ? <Mic className="w-4 h-4" /> : <MicOff className="w-4 h-4" />}
                                <span>{isMicOn ? 'Mute' : 'Unmuted Off'}</span>
                            </button>

                            <button
                                onClick={toggleCam}
                                disabled={!camAvailable}
                                className={`flex items-center gap-2 px-4 py-2.5 rounded-xl text-xs font-semibold transition-all disabled:opacity-40 ${
                                    isCamOn && camAvailable
                                        ? 'bg-slate-100 hover:bg-slate-200 text-slate-800'
                                        : 'bg-slate-100 text-slate-500'
                                }`}
                            >
                                {isCamOn && camAvailable ? <Video className="w-4 h-4" /> : <VideoOff className="w-4 h-4" />}
                                <span>{isCamOn && camAvailable ? 'Stop Cam' : 'Cam Off'}</span>
                            </button>

                            <button
                                type="button"
                                onClick={() => setStageLayout(stageLayout === 'split' ? 'ai' : 'split')}
                                className="hidden md:flex items-center gap-1.5 px-3.5 py-2.5 rounded-xl bg-slate-100 hover:bg-slate-200 text-xs font-semibold text-slate-700"
                            >
                                <Columns2 className="w-4 h-4" />
                                <span>{stageLayout === 'split' ? 'Focus AI' : 'Split View'}</span>
                            </button>

                            <button
                                onClick={() => setShowEndModal(true)}
                                className="flex items-center gap-2 px-5 py-2.5 rounded-xl bg-red-600 hover:bg-red-700 text-white text-xs font-semibold shadow-sm transition-colors"
                            >
                                <PhoneOff className="w-4 h-4" />
                                <span>End Interview</span>
                            </button>
                        </div>

                        <div className="hidden lg:block text-[11px] font-mono text-slate-400">AWS S3 Recording Active</div>
                    </div>
                </div>

                {/* RIGHT COLLAPSIBLE PANEL: Live Transcript & Candidate Scratchpad */}
                {showSidebar && (
                    <aside className="hidden lg:flex w-[360px] xl:w-[410px] shrink-0 studio-card rounded-3xl p-5 flex-col overflow-hidden">
                        <div className="flex items-center justify-between gap-2 pb-3 mb-3 border-b border-slate-100">
                            <div className="flex items-center gap-1 bg-slate-100 p-1 rounded-xl">
                                <button
                                    type="button"
                                    onClick={() => setActiveTab('transcript')}
                                    className={`flex items-center gap-1.5 px-3 py-1.5 rounded-lg text-xs font-semibold transition-all ${
                                        activeTab === 'transcript' ? 'bg-white text-teal-700 shadow-sm' : 'text-slate-600 hover:text-slate-900'
                                    }`}
                                >
                                    <MessageSquare className="w-3.5 h-3.5" /> Transcript
                                </button>
                                <button
                                    type="button"
                                    onClick={() => setActiveTab('notes')}
                                    className={`flex items-center gap-1.5 px-3 py-1.5 rounded-lg text-xs font-semibold transition-all ${
                                        activeTab === 'notes' ? 'bg-white text-teal-700 shadow-sm' : 'text-slate-600 hover:text-slate-900'
                                    }`}
                                >
                                    <FileEdit className="w-3.5 h-3.5" /> Scratchpad
                                </button>
                            </div>
                            <span className="text-[11px] font-mono text-slate-400">{transcripts.length} turns</span>
                        </div>

                        {activeTab === 'transcript' ? (
                            <div ref={transcriptRef} className="flex-1 overflow-y-auto custom-scrollbar space-y-3 pr-1">
                                {transcripts.length === 0 ? (
                                    <div className="h-full flex items-center justify-center text-center px-4 text-slate-400 text-xs leading-relaxed">
                                        Live Q&amp;A transcription will appear here as soon as the interview begins.
                                    </div>
                                ) : (
                                    transcripts.map((t) => {
                                        const isUser = t.speaker === 'user';
                                        return (
                                            <div
                                                key={t.id}
                                                className={`p-3 rounded-2xl border text-xs sm:text-sm leading-relaxed ${
                                                    isUser
                                                        ? 'bg-indigo-50/70 border-indigo-200 ml-4 text-slate-900'
                                                        : 'bg-teal-50/50 border-teal-200/80 mr-4 text-slate-800'
                                                }`}
                                            >
                                                <div className="flex items-center justify-between mb-1">
                                                    <span
                                                        className={`text-[10px] font-bold uppercase tracking-wider ${
                                                            isUser ? 'text-indigo-700' : 'text-teal-700'
                                                        }`}
                                                    >
                                                        {isUser ? 'You' : 'AI Interviewer'}
                                                    </span>
                                                    <span className="text-[10px] font-mono text-slate-400">{t.timestamp}</span>
                                                </div>
                                                <p>{t.text}</p>
                                            </div>
                                        );
                                    })
                                )}
                            </div>
                        ) : (
                            <div className="flex-1 flex flex-col">
                                <p className="text-[11px] text-slate-500 mb-2">
                                    Draft system design steps, pseudocode, or bullet points while speaking:
                                </p>
                                <textarea
                                    value={scratchpad}
                                    onChange={(e) => setScratchpad(e.target.value)}
                                    placeholder="- Requirements & scale&#10;- API + Data model&#10;- Trade-offs & bottlenecks..."
                                    className="flex-1 w-full resize-none rounded-2xl border border-slate-200 bg-slate-50 p-3.5 text-xs sm:text-sm text-slate-800 placeholder:text-slate-400 focus:outline-none focus:border-teal-600 focus:bg-white"
                                />
                            </div>
                        )}
                    </aside>
                )}
            </div>

            {/* End Interview Confirmation Modal */}
            {showEndModal && (
                <div className="fixed inset-0 z-50 bg-slate-900/45 backdrop-blur-sm flex items-center justify-center p-4">
                    <div className="max-w-md w-full studio-card rounded-3xl p-6 space-y-4">
                        <h3 className="font-display text-lg font-bold text-slate-900">Finish &amp; Generate Report?</h3>
                        <p className="text-sm text-slate-600">
                            This ends the LiveKit call, archives your recording &amp; transcript to S3, and generates your AI Hiring Scorecard.
                        </p>
                        <div className="flex items-center justify-end gap-3 pt-2">
                            <button
                                type="button"
                                disabled={isEnding}
                                onClick={() => setShowEndModal(false)}
                                className="px-4 py-2 rounded-xl border border-slate-200 hover:bg-slate-50 text-sm font-medium text-slate-700"
                            >
                                Keep Talking
                            </button>
                            <button
                                type="button"
                                disabled={isEnding}
                                onClick={confirmEndInterview}
                                className="px-5 py-2 rounded-xl bg-red-600 hover:bg-red-700 text-sm font-semibold text-white disabled:opacity-50"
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
