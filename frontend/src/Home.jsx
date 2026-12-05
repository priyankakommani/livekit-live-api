import React, { useEffect, useRef, useState } from 'react';
import { useNavigate } from 'react-router-dom';
import {
    AlertCircle,
    ArrowRight,
    BarChart3,
    Briefcase,
    Camera,
    Check,
    Clock,
    Cloud,
    Code2,
    Cpu,
    Layers,
    Mic,
    MicOff,
    Play,
    Plus,
    Radio,
    Server,
    Sparkles,
    Square,
    User,
    Video,
    VideoOff,
    Volume2,
} from 'lucide-react';

const ROLES = [
    {
        id: 'software_engineer',
        label: 'Software Engineer',
        subtitle: 'DSA, system design & backend architecture',
        icon: Code2,
        topics: ['System Design', 'REST APIs', 'Data Structures', 'Databases & SQL', 'Debugging', 'Concurrency'],
        sampleQuestions: {
            junior: 'Walk me through a project you built end-to-end and how you structured your APIs and database.',
            mid: 'How would you design a rate-limited URL shortener handling high read traffic and low latency?',
            senior: 'How do you prevent cascading failures and ensure idempotency across distributed microservices?',
        },
    },
    {
        id: 'frontend_developer',
        label: 'Frontend Developer',
        subtitle: 'React, state management, perf & accessibility',
        icon: Layers,
        topics: ['React Hooks', 'State Management', 'Web Performance', 'Responsive UI', 'Accessibility', 'TypeScript'],
        sampleQuestions: {
            junior: 'How do React props and state differ, and when should you lift state up?',
            mid: 'How do you diagnose and fix unnecessary re-renders and bundle bloat in a React application?',
            senior: 'Design a real-time collaborative workspace with optimistic updates and resilient network recovery.',
        },
    },
    {
        id: 'data_scientist',
        label: 'Data Scientist',
        subtitle: 'ML modeling, statistics & experiment design',
        icon: BarChart3,
        topics: ['Feature Engineering', 'A/B Testing', 'Class Imbalance', 'Model Evaluation', 'Python & SQL', 'LLM Evals'],
        sampleQuestions: {
            junior: 'How do you choose between precision, recall, and ROC-AUC for an imbalanced dataset?',
            mid: 'How do you prevent data leakage and tune thresholds for a production binary classifier?',
            senior: 'Design an online experimentation and drift-monitoring pipeline for a real-time ranking system.',
        },
    },
    {
        id: 'product_manager',
        label: 'Product Manager',
        subtitle: 'Strategy, North Star metrics & prioritization',
        icon: Briefcase,
        topics: ['Prioritization', 'North Star Metrics', 'User Discovery', 'Go-to-Market', 'Trade-offs', 'Roadmapping'],
        sampleQuestions: {
            junior: 'How would you investigate a sudden 15% drop in daily active users on an onboarding flow?',
            mid: 'Tell me about a time you pushed back on a stakeholder request using customer evidence.',
            senior: 'How do you align engineering, design, and monetization goals for a 0-to-1 AI product launch?',
        },
    },
    {
        id: 'devops_engineer',
        label: 'DevOps Engineer',
        subtitle: 'AWS cloud, Docker, CI/CD & observability',
        icon: Server,
        topics: ['AWS EC2 & S3', 'Docker', 'Kubernetes', 'CI/CD Pipelines', 'Nginx & TLS', 'Monitoring'],
        sampleQuestions: {
            junior: 'What happens step-by-step when Nginx reverse-proxies HTTPS traffic to a Node.js backend?',
            mid: 'How do you design a zero-downtime CI/CD pipeline with automated health checks and fast rollback?',
            senior: 'Walk through how you mitigate multi-AZ outages, memory leaks, and tail-latency spikes in production.',
        },
    },
];

const LEVELS = [
    { id: 'junior', label: 'Junior', hint: '0–2 yrs' },
    { id: 'mid', label: 'Mid-Level', hint: '2–5 yrs' },
    { id: 'senior', label: 'Senior', hint: '5+ yrs' },
];

const DURATIONS = [
    { value: 5, label: '5 min', tag: 'Demo' },
    { value: 15, label: '15 min', tag: 'Standard' },
    { value: 30, label: '30 min', tag: 'Deep' },
];

const Home = () => {
    const navigate = useNavigate();
    const API_BASE_URL = (import.meta.env.VITE_API_URL || '').replace(/\/$/, '');

    const [candidateName, setCandidateName] = useState('');
    const [nameError, setNameError] = useState(false);
    const [jobRole, setJobRole] = useState('software_engineer');
    const [selectedTopics, setSelectedTopics] = useState(['System Design', 'REST APIs', 'Debugging']);
    const [customTopic, setCustomTopic] = useState('');
    const [experienceLevel, setExperienceLevel] = useState('mid');
    const [interviewDuration, setInterviewDuration] = useState(15);

    const [loading, setLoading] = useState(false);
    const [serverError, setServerError] = useState('');
    const [backendHealth, setBackendHealth] = useState({ status: 'checking', livekit: false, s3: false, gemini: false });

    // Live Green Room stage state
    const [previewActive, setPreviewActive] = useState(false);
    const [previewMicMuted, setPreviewMicMuted] = useState(false);
    const [previewCamOff, setPreviewCamOff] = useState(false);
    const [previewError, setPreviewError] = useState('');
    const [hasCamera, setHasCamera] = useState(false);
    const [hasMic, setHasMic] = useState(false);
    const [audioDevices, setAudioDevices] = useState([]);
    const [videoDevices, setVideoDevices] = useState([]);
    const [selectedAudioId, setSelectedAudioId] = useState('');
    const [selectedVideoId, setSelectedVideoId] = useState('');
    const [spectrumBars, setSpectrumBars] = useState(new Array(18).fill(14));
    const [isSpeakingSample, setIsSpeakingSample] = useState(false);

    const previewVideoRef = useRef(null);
    const previewStreamRef = useRef(null);
    const audioCtxRef = useRef(null);
    const rafRef = useRef(null);
    const nameInputRef = useRef(null);

    const activeRole = ROLES.find((r) => r.id === jobRole) || ROLES[0];

    // Check backend health
    useEffect(() => {
        let cancelled = false;
        const checkHealth = async () => {
            try {
                const res = await fetch(`${API_BASE_URL}/health`);
                if (!res.ok) throw new Error('Health failed');
                const data = await res.json();
                if (!cancelled) {
                    setBackendHealth({
                        status: data.status === 'healthy' ? 'online' : 'degraded',
                        livekit: Boolean(data.livekit),
                        s3: Boolean(data.s3),
                        gemini: Boolean(data.gemini),
                    });
                }
            } catch {
                if (!cancelled) {
                    setBackendHealth({ status: 'offline', livekit: false, s3: false, gemini: false });
                }
            }
        };
        checkHealth();
        return () => {
            cancelled = true;
        };
    }, [API_BASE_URL]);

    const stopDevicePreview = () => {
        if (rafRef.current) {
            cancelAnimationFrame(rafRef.current);
            rafRef.current = null;
        }
        if (audioCtxRef.current) {
            audioCtxRef.current.close().catch(() => {});
            audioCtxRef.current = null;
        }
        if (previewStreamRef.current) {
            previewStreamRef.current.getTracks().forEach((t) => t.stop());
            previewStreamRef.current = null;
        }
        if (previewVideoRef.current) {
            previewVideoRef.current.srcObject = null;
        }
        setPreviewActive(false);
        setPreviewMicMuted(false);
        setPreviewCamOff(false);
        setSpectrumBars(new Array(18).fill(14));
    };

    useEffect(() => {
        return () => {
            stopDevicePreview();
            if ('speechSynthesis' in window) window.speechSynthesis.cancel();
        };
    }, []);

    const startDevicePreview = async (overrideAudioId = selectedAudioId, overrideVideoId = selectedVideoId) => {
        setPreviewError('');
        stopDevicePreview();

        const audioConstraint = overrideAudioId ? { deviceId: { exact: overrideAudioId } } : true;
        const videoConstraint = overrideVideoId ? { deviceId: { exact: overrideVideoId } } : true;

        try {
            let stream;
            let camOk = false;
            try {
                stream = await navigator.mediaDevices.getUserMedia({ video: videoConstraint, audio: audioConstraint });
                camOk = stream.getVideoTracks().length > 0;
            } catch {
                stream = await navigator.mediaDevices.getUserMedia({ video: false, audio: audioConstraint });
                camOk = false;
            }

            previewStreamRef.current = stream;
            setHasCamera(camOk);
            setHasMic(stream.getAudioTracks().length > 0);
            setPreviewActive(true);

            if (camOk && previewVideoRef.current) {
                previewVideoRef.current.srcObject = stream;
            }

            try {
                const devices = await navigator.mediaDevices.enumerateDevices();
                const mics = devices.filter((d) => d.kind === 'audioinput');
                const cams = devices.filter((d) => d.kind === 'videoinput');
                setAudioDevices(mics);
                setVideoDevices(cams);
                if (!overrideAudioId && mics[0]?.deviceId) setSelectedAudioId(mics[0].deviceId);
                if (!overrideVideoId && cams[0]?.deviceId) setSelectedVideoId(cams[0].deviceId);
            } catch {
                /* ignore */
            }

            if (stream.getAudioTracks().length > 0) {
                const AudioCtx = window.AudioContext || window.webkitAudioContext;
                const ctx = new AudioCtx();
                audioCtxRef.current = ctx;
                const src = ctx.createMediaStreamSource(stream);
                const analyser = ctx.createAnalyser();
                analyser.fftSize = 64;
                src.connect(analyser);
                const data = new Uint8Array(analyser.frequencyBinCount);

                const tick = () => {
                    analyser.getByteFrequencyData(data);
                    const nextBars = Array.from({ length: 18 }, (_, idx) => {
                        const val = data[idx % data.length] || 0;
                        return Math.max(14, Math.min(100, Math.round((val / 150) * 100)));
                    });
                    setSpectrumBars(nextBars);
                    rafRef.current = requestAnimationFrame(tick);
                };
                tick();
            }
        } catch (err) {
            setPreviewError(
                err?.name === 'NotAllowedError'
                    ? 'Mic permission blocked in browser. Click the lock/camera icon in your address bar to allow.'
                    : 'No microphone detected. Plug in a headset or check system audio input.'
            );
        }
    };

    const togglePreviewMic = () => {
        if (!previewStreamRef.current) return;
        const nextMuted = !previewMicMuted;
        previewStreamRef.current.getAudioTracks().forEach((t) => {
            t.enabled = !nextMuted;
        });
        setPreviewMicMuted(nextMuted);
    };

    const togglePreviewCam = () => {
        if (!previewStreamRef.current || !hasCamera) return;
        const nextOff = !previewCamOff;
        previewStreamRef.current.getVideoTracks().forEach((t) => {
            t.enabled = !nextOff;
        });
        setPreviewCamOff(nextOff);
    };

    const playSampleGreeting = () => {
        if (!('speechSynthesis' in window)) return;
        if (isSpeakingSample) {
            window.speechSynthesis.cancel();
            setIsSpeakingSample(false);
            return;
        }
        window.speechSynthesis.cancel();
        const firstName = candidateName.trim().split(' ')[0] || 'there';
        const text = `Hi ${firstName}! Welcome to your ${activeRole.label} interview. ${activeRole.sampleQuestions[experienceLevel]}`;
        const utter = new SpeechSynthesisUtterance(text);
        utter.rate = 1.02;
        utter.onend = () => setIsSpeakingSample(false);
        utter.onerror = () => setIsSpeakingSample(false);
        setIsSpeakingSample(true);
        window.speechSynthesis.speak(utter);
    };

    const handleRoleSelect = (roleObj) => {
        setJobRole(roleObj.id);
        setSelectedTopics(roleObj.topics.slice(0, 3));
    };

    const toggleTopic = (topic) => {
        setSelectedTopics((prev) => (prev.includes(topic) ? prev.filter((t) => t !== topic) : [...prev, topic]));
    };

    const addCustomTopic = () => {
        const clean = customTopic.trim();
        if (!clean) return;
        if (!selectedTopics.includes(clean)) setSelectedTopics((prev) => [...prev, clean]);
        setCustomTopic('');
    };

    const handleStartInterview = async (e) => {
        e.preventDefault();
        setServerError('');
        const trimmedName = candidateName.trim();

        if (!trimmedName) {
            setNameError(true);
            nameInputRef.current?.focus();
            return;
        }

        if ('speechSynthesis' in window) window.speechSynthesis.cancel();
        stopDevicePreview();
        setLoading(true);

        try {
            const response = await fetch(`${API_BASE_URL}/api/interview/start`, {
                method: 'POST',
                headers: { 'Content-Type': 'application/json' },
                body: JSON.stringify({
                    candidateName: trimmedName,
                    jobRole,
                    experienceLevel,
                    interviewDuration,
                    focusArea: selectedTopics.join(', '),
                }),
            });

            const data = await response.json();
            if (!response.ok || !data.success) {
                setServerError(data.error || 'Could not start interview session.');
                return;
            }

            localStorage.setItem(`interview_token_${data.sessionId}`, data.token);
            localStorage.setItem(`interview_url_${data.sessionId}`, data.url);
            localStorage.setItem(`interview_room_${data.sessionId}`, data.roomName);
            localStorage.setItem(
                `interview_devices_${data.sessionId}`,
                JSON.stringify({ audioDeviceId: selectedAudioId, videoDeviceId: selectedVideoId })
            );
            localStorage.setItem(
                `interview_meta_${data.sessionId}`,
                JSON.stringify({
                    candidateName: data.candidateName || trimmedName,
                    jobRole: data.jobRole || jobRole,
                    experienceLevel: data.experienceLevel || experienceLevel,
                    interviewDuration: data.interviewDuration || interviewDuration,
                    focusTopics: selectedTopics,
                    roomName: data.roomName,
                    startedAt: Date.now(),
                })
            );

            navigate(`/room/${data.sessionId}`);
        } catch (err) {
            console.error('Start error:', err);
            setServerError('Failed to reach the backend server. Please verify the API is online.');
        } finally {
            setLoading(false);
        }
    };

    return (
        <div className="min-h-screen flex flex-col">
            {/* Full-Width Top Navigation */}
            <header className="border-b border-slate-200/90 bg-white/85 backdrop-blur-md sticky top-0 z-20">
                <div className="w-full max-w-[1480px] mx-auto px-5 lg:px-8 py-3 flex flex-wrap items-center justify-between gap-3">
                    <div className="flex items-center gap-3">
                        <div className="w-9 h-9 rounded-xl bg-gradient-to-br from-teal-600 to-indigo-700 text-white flex items-center justify-center shadow-sm">
                            <Sparkles className="w-4 h-4" />
                        </div>
                        <div>
                            <div className="font-display font-bold text-base tracking-tight text-slate-900">
                                VoiceEval <span className="text-teal-700">Studio</span>
                            </div>
                            <div className="text-[11px] text-slate-500">Live Voice & Video AI Technical Interviewer</div>
                        </div>
                    </div>

                    <div className="flex items-center gap-3">
                        <span className="hidden md:inline-flex items-center gap-2 px-3 py-1 rounded-full bg-slate-100 border border-slate-200 text-[11px] font-mono text-slate-600">
                            LiveKit WebRTC • Gemini 2.5 Native Audio • AWS S3
                        </span>
                        <div
                            className={`inline-flex items-center gap-2 px-3 py-1.5 rounded-full text-xs font-semibold border ${
                                backendHealth.status === 'online'
                                    ? 'bg-emerald-50 border-emerald-200 text-emerald-700'
                                    : backendHealth.status === 'checking'
                                      ? 'bg-slate-100 border-slate-200 text-slate-600'
                                      : 'bg-red-50 border-red-200 text-red-700'
                            }`}
                        >
                            <span
                                className={`w-2 h-2 rounded-full ${
                                    backendHealth.status === 'online'
                                        ? 'bg-emerald-500'
                                        : backendHealth.status === 'checking'
                                          ? 'bg-slate-400 animate-pulse'
                                          : 'bg-red-500'
                                }`}
                            />
                            {backendHealth.status === 'online'
                                ? 'Studio Online'
                                : backendHealth.status === 'checking'
                                  ? 'Checking API...'
                                  : 'API Offline'}
                        </div>
                    </div>
                </div>
            </header>

            {/* Full-Viewport Split Studio */}
            <main className="flex-1 w-full max-w-[1480px] mx-auto px-5 lg:px-8 py-6 lg:py-7 grid grid-cols-1 lg:grid-cols-12 gap-6 items-stretch">
                {/* LEFT STAGE (7 cols): Big Live Video Green Room + Interactive AI Host Preview */}
                <section className="lg:col-span-7 flex flex-col gap-5">
                    {/* Big Cinematic Video Green Room */}
                    <div className="relative flex-1 min-h-[380px] lg:min-h-[460px] video-stage rounded-3xl overflow-hidden border border-slate-800/40 flex items-center justify-center">
                        <video
                            ref={previewVideoRef}
                            autoPlay
                            playsInline
                            muted
                            className={`w-full h-full object-cover transform scale-x-[-1] ${
                                previewActive && hasCamera && !previewCamOff ? 'block' : 'hidden'
                            }`}
                        />

                        {/* Empty / Camera-off state */}
                        {(!previewActive || !hasCamera || previewCamOff) && (
                            <div className="text-center px-6 max-w-md z-10">
                                <div className="w-20 h-20 rounded-full bg-white/10 border border-white/20 flex items-center justify-center mx-auto mb-4 text-teal-300 shadow-lg">
                                    {previewActive ? <VideoOff className="w-8 h-8" /> : <Camera className="w-8 h-8" />}
                                </div>
                                <h2 className="font-display text-xl sm:text-2xl font-bold text-white">
                                    {previewActive
                                        ? previewCamOff
                                            ? 'Camera Paused'
                                            : 'Voice-Only Ready'
                                        : 'Your Live Interview Stage'}
                                </h2>
                                <p className="text-xs sm:text-sm text-slate-300 mt-2 leading-relaxed">
                                    {previewActive
                                        ? 'Your microphone is active below. You can join with audio only or turn on your camera anytime.'
                                        : 'Turn on your camera & mic right here to check framing, lighting, and voice levels before entering.'}
                                </p>
                                {!previewActive && (
                                    <button
                                        type="button"
                                        onClick={() => startDevicePreview()}
                                        className="mt-5 inline-flex items-center gap-2 px-5 py-2.5 rounded-xl bg-teal-500 hover:bg-teal-400 text-slate-950 font-semibold text-sm transition-all shadow-lg shadow-teal-950/40"
                                    >
                                        <Camera className="w-4 h-4" /> Enable Camera & Mic Preview
                                    </button>
                                )}
                            </div>
                        )}

                        {/* Top-Left: Live AI Interviewer Interactive Badge */}
                        <div className="absolute top-4 left-4 right-4 flex flex-wrap items-center justify-between gap-2 z-10">
                            <div className="inline-flex items-center gap-2.5 px-3.5 py-2 rounded-2xl bg-slate-950/70 backdrop-blur-md border border-white/15 text-white">
                                <span className="w-2.5 h-2.5 rounded-full bg-teal-400 animate-pulse" />
                                <div className="text-left">
                                    <div className="text-xs font-semibold">AI Interviewer Ready</div>
                                    <div className="text-[10px] text-slate-300">
                                        {activeRole.label} • {experienceLevel} • {interviewDuration}m
                                    </div>
                                </div>
                            </div>

                            <button
                                type="button"
                                onClick={playSampleGreeting}
                                className={`inline-flex items-center gap-2 px-3.5 py-2 rounded-2xl backdrop-blur-md border text-xs font-semibold transition-all ${
                                    isSpeakingSample
                                        ? 'bg-amber-400 text-slate-950 border-amber-300'
                                        : 'bg-slate-950/70 hover:bg-slate-900/90 text-white border-white/15'
                                }`}
                            >
                                {isSpeakingSample ? <Square className="w-3.5 h-3.5" /> : <Volume2 className="w-3.5 h-3.5 text-teal-300" />}
                                {isSpeakingSample ? 'Stop Voice Preview' : 'Hear Sample Question'}
                            </button>
                        </div>

                        {/* Bottom Dock inside Big Video Stage */}
                        <div className="absolute bottom-4 left-4 right-4 flex flex-wrap items-center justify-between gap-3 px-4 py-2.5 rounded-2xl bg-slate-950/75 backdrop-blur-md border border-white/15 z-10">
                            <div className="flex items-center gap-2">
                                {previewActive ? (
                                    <>
                                        <button
                                            type="button"
                                            onClick={togglePreviewMic}
                                            className={`p-2.5 rounded-xl transition-colors ${
                                                !previewMicMuted
                                                    ? 'bg-white/15 hover:bg-white/25 text-white'
                                                    : 'bg-red-500/80 text-white'
                                            }`}
                                            title="Mute/Unmute Preview Mic"
                                        >
                                            {!previewMicMuted ? <Mic className="w-4 h-4" /> : <MicOff className="w-4 h-4" />}
                                        </button>
                                        <button
                                            type="button"
                                            disabled={!hasCamera}
                                            onClick={togglePreviewCam}
                                            className={`p-2.5 rounded-xl transition-colors disabled:opacity-40 ${
                                                hasCamera && !previewCamOff
                                                    ? 'bg-white/15 hover:bg-white/25 text-white'
                                                    : 'bg-white/10 text-slate-300'
                                            }`}
                                            title="Toggle Preview Camera"
                                        >
                                            {hasCamera && !previewCamOff ? <Video className="w-4 h-4" /> : <VideoOff className="w-4 h-4" />}
                                        </button>
                                        <button
                                            type="button"
                                            onClick={stopDevicePreview}
                                            className="px-3 py-1.5 rounded-xl bg-white/10 hover:bg-white/20 text-xs font-medium text-slate-200"
                                        >
                                            Stop Preview
                                        </button>
                                    </>
                                ) : (
                                    <span className="text-xs text-slate-300 flex items-center gap-2">
                                        <Mic className="w-3.5 h-3.5 text-teal-400" />
                                        Click &ldquo;Enable Camera &amp; Mic Preview&rdquo; to test audio levels
                                    </span>
                                )}
                            </div>

                            {/* 18-bar live mic spectrum */}
                            <div className="flex items-end gap-1 h-5">
                                {spectrumBars.map((h, idx) => (
                                    <span
                                        key={idx}
                                        style={{ height: `${previewActive && !previewMicMuted ? h : 16}%` }}
                                        className={`w-1 rounded-full transition-all duration-75 ${
                                            previewActive && !previewMicMuted ? 'bg-teal-400' : 'bg-slate-600'
                                        }`}
                                    />
                                ))}
                            </div>
                        </div>
                    </div>

                    {/* Device selectors (appear smoothly once preview is active) or error */}
                    {(audioDevices.length > 0 || videoDevices.length > 0 || previewError) && (
                        <div className="studio-card rounded-2xl p-4 flex flex-wrap items-center gap-3">
                            {previewError && <p className="text-xs text-amber-700 font-medium w-full">{previewError}</p>}
                            {audioDevices.length > 0 && (
                                <div className="flex-1 min-w-[200px]">
                                    <label className="text-[10px] font-semibold uppercase tracking-wider text-slate-500 block mb-1">
                                        Microphone Input
                                    </label>
                                    <select
                                        value={selectedAudioId}
                                        onChange={(e) => {
                                            setSelectedAudioId(e.target.value);
                                            startDevicePreview(e.target.value, selectedVideoId);
                                        }}
                                        className="w-full bg-slate-50 border border-slate-200 rounded-xl px-3 py-1.5 text-xs text-slate-800 focus:outline-none focus:border-teal-600"
                                    >
                                        {audioDevices.map((d, i) => (
                                            <option key={d.deviceId || i} value={d.deviceId}>
                                                {d.label || `Microphone ${i + 1}`}
                                            </option>
                                        ))}
                                    </select>
                                </div>
                            )}
                            {videoDevices.length > 0 && (
                                <div className="flex-1 min-w-[200px]">
                                    <label className="text-[10px] font-semibold uppercase tracking-wider text-slate-500 block mb-1">
                                        Camera Input
                                    </label>
                                    <select
                                        value={selectedVideoId}
                                        onChange={(e) => {
                                            setSelectedVideoId(e.target.value);
                                            startDevicePreview(selectedAudioId, e.target.value);
                                        }}
                                        className="w-full bg-slate-50 border border-slate-200 rounded-xl px-3 py-1.5 text-xs text-slate-800 focus:outline-none focus:border-teal-600"
                                    >
                                        {videoDevices.map((d, i) => (
                                            <option key={d.deviceId || i} value={d.deviceId}>
                                                {d.label || `Camera ${i + 1}`}
                                            </option>
                                        ))}
                                    </select>
                                </div>
                            )}
                        </div>
                    )}

                    {/* Bottom Feature Strip filling left grid cleanly */}
                    <div className="grid grid-cols-1 sm:grid-cols-3 gap-3.5">
                        <div className="studio-card rounded-2xl p-4 flex items-start gap-3">
                            <div className="p-2 rounded-xl bg-teal-50 text-teal-700 shrink-0">
                                <Radio className="w-4 h-4" />
                            </div>
                            <div>
                                <div className="text-xs font-bold text-slate-900">Duplex Live Voice</div>
                                <div className="text-[11px] text-slate-500 mt-0.5">Natural real-time interruptions & follow-ups</div>
                            </div>
                        </div>
                        <div className="studio-card rounded-2xl p-4 flex items-start gap-3">
                            <div className="p-2 rounded-xl bg-indigo-50 text-indigo-700 shrink-0">
                                <Cloud className="w-4 h-4" />
                            </div>
                            <div>
                                <div className="text-xs font-bold text-slate-900">S3 Video & Transcript</div>
                                <div className="text-[11px] text-slate-500 mt-0.5">Instant searchable Q&A + MP4 playback</div>
                            </div>
                        </div>
                        <div className="studio-card rounded-2xl p-4 flex items-start gap-3">
                            <div className="p-2 rounded-xl bg-emerald-50 text-emerald-700 shrink-0">
                                <Sparkles className="w-4 h-4" />
                            </div>
                            <div>
                                <div className="text-xs font-bold text-slate-900">AI Hiring Scorecard</div>
                                <div className="text-[11px] text-slate-500 mt-0.5">4-axis rubric & printable PDF feedback</div>
                            </div>
                        </div>
                    </div>
                </section>

                {/* RIGHT CONFIGURATOR (5 cols): Complete Interactive Setup */}
                <section className="lg:col-span-5 studio-card rounded-3xl p-6 lg:p-7 flex flex-col justify-between">
                    <form onSubmit={handleStartInterview} className="space-y-5">
                        <div>
                            <div className="inline-flex items-center gap-1.5 px-2.5 py-1 rounded-full bg-teal-50 border border-teal-200 text-teal-800 text-[11px] font-semibold mb-2">
                                <Play className="w-3 h-3" /> Ready in 10 seconds
                            </div>
                            <h1 className="font-display text-2xl font-bold tracking-tight text-slate-900">
                                {candidateName.trim()
                                    ? `Hi ${candidateName.trim().split(' ')[0]}, customize your loop`
                                    : 'Configure Your Live Interview'}
                            </h1>
                        </div>

                        {serverError && (
                            <div className="flex items-start gap-2.5 p-3 rounded-xl bg-red-50 border border-red-200 text-red-700 text-xs font-medium">
                                <AlertCircle className="w-4 h-4 mt-0.5 shrink-0" />
                                <span>{serverError}</span>
                            </div>
                        )}

                        {/* Candidate Name */}
                        <div>
                            <label className="text-xs font-semibold uppercase tracking-wider text-slate-500 flex items-center gap-1.5 mb-1.5">
                                <User className="w-3.5 h-3.5 text-teal-700" /> Full Name
                            </label>
                            <input
                                ref={nameInputRef}
                                type="text"
                                maxLength={80}
                                value={candidateName}
                                onChange={(e) => {
                                    setCandidateName(e.target.value);
                                    if (nameError && e.target.value.trim()) setNameError(false);
                                }}
                                placeholder="Enter your name (e.g. Priyanka Kommani)"
                                className={`w-full rounded-xl px-4 py-2.5 text-sm text-slate-900 placeholder:text-slate-400 focus:outline-none transition-all border ${
                                    nameError
                                        ? 'border-red-400 bg-red-50/40 ring-2 ring-red-200'
                                        : 'border-slate-300 bg-white focus:border-teal-600 focus:ring-2 focus:ring-teal-500/20'
                                }`}
                            />
                            {nameError && (
                                <p className="text-[11px] text-red-600 font-medium mt-1">Please enter your name to join the room.</p>
                            )}
                        </div>

                        {/* Balanced 5-Role Interactive Pill Selector (No Orphan Card!) */}
                        <div>
                            <label className="text-xs font-semibold uppercase tracking-wider text-slate-500 mb-2 block">
                                Target Role
                            </label>
                            <div className="flex flex-wrap gap-2">
                                {ROLES.map((role) => {
                                    const Icon = role.icon;
                                    const active = jobRole === role.id;
                                    return (
                                        <button
                                            key={role.id}
                                            type="button"
                                            onClick={() => handleRoleSelect(role)}
                                            className={`inline-flex items-center gap-2 px-3.5 py-2 rounded-xl border text-xs font-semibold transition-all ${
                                                active
                                                    ? 'bg-slate-900 border-slate-900 text-white shadow-sm'
                                                    : 'bg-slate-50 border-slate-200 text-slate-700 hover:border-slate-300 hover:bg-white'
                                            }`}
                                        >
                                            <Icon className={`w-3.5 h-3.5 ${active ? 'text-teal-300' : 'text-slate-500'}`} />
                                            {role.label}
                                        </button>
                                    );
                                })}
                            </div>
                            <p className="text-[11px] text-slate-500 mt-1.5">{activeRole.subtitle}</p>
                        </div>

                        {/* Interactive Focus Topics */}
                        <div>
                            <div className="flex items-center justify-between mb-1.5">
                                <label className="text-xs font-semibold uppercase tracking-wider text-slate-500">
                                    Focus Topics
                                </label>
                                <span className="text-[11px] text-slate-400">Tap to customize</span>
                            </div>
                            <div className="flex flex-wrap gap-1.5 mb-2.5">
                                {Array.from(new Set([...activeRole.topics, ...selectedTopics])).map((topic) => {
                                    const isOn = selectedTopics.includes(topic);
                                    return (
                                        <button
                                            key={topic}
                                            type="button"
                                            onClick={() => toggleTopic(topic)}
                                            className={`inline-flex items-center gap-1 px-2.5 py-1 rounded-full text-[11px] font-medium border transition-all ${
                                                isOn
                                                    ? 'bg-teal-600 border-teal-600 text-white'
                                                    : 'bg-white border-slate-200 text-slate-600 hover:border-slate-300'
                                            }`}
                                        >
                                            {isOn && <Check className="w-3 h-3" />}
                                            {topic}
                                        </button>
                                    );
                                })}
                            </div>
                            <div className="flex gap-2">
                                <input
                                    type="text"
                                    maxLength={40}
                                    value={customTopic}
                                    onChange={(e) => setCustomTopic(e.target.value)}
                                    onKeyDown={(e) => {
                                        if (e.key === 'Enter') {
                                            e.preventDefault();
                                            addCustomTopic();
                                        }
                                    }}
                                    placeholder="Add custom skill (e.g. Redis, GraphQL)..."
                                    className="flex-1 bg-slate-50 border border-slate-200 rounded-xl px-3 py-1.5 text-xs text-slate-900 placeholder:text-slate-400 focus:outline-none focus:border-teal-600 focus:bg-white"
                                />
                                <button
                                    type="button"
                                    onClick={addCustomTopic}
                                    className="inline-flex items-center gap-1 px-3 py-1.5 rounded-xl bg-slate-100 hover:bg-slate-200 text-slate-700 text-xs font-semibold"
                                >
                                    <Plus className="w-3.5 h-3.5" /> Add
                                </button>
                            </div>
                        </div>

                        {/* Level + Duration Compact Grid */}
                        <div className="grid grid-cols-1 sm:grid-cols-2 gap-3.5">
                            <div>
                                <label className="text-[11px] font-semibold uppercase tracking-wider text-slate-500 flex items-center gap-1 mb-1.5">
                                    <Cpu className="w-3 h-3 text-teal-700" /> Level
                                </label>
                                <div className="grid grid-cols-3 gap-1.5 bg-slate-100 p-1 rounded-xl border border-slate-200">
                                    {LEVELS.map((lvl) => (
                                        <button
                                            key={lvl.id}
                                            type="button"
                                            onClick={() => setExperienceLevel(lvl.id)}
                                            className={`py-1.5 px-1 rounded-lg text-center transition-all ${
                                                experienceLevel === lvl.id
                                                    ? 'bg-white text-slate-900 shadow-sm font-bold'
                                                    : 'text-slate-500 hover:text-slate-800 font-medium'
                                            }`}
                                        >
                                            <div className="text-[11px]">{lvl.label}</div>
                                        </button>
                                    ))}
                                </div>
                            </div>

                            <div>
                                <label className="text-[11px] font-semibold uppercase tracking-wider text-slate-500 flex items-center gap-1 mb-1.5">
                                    <Clock className="w-3 h-3 text-indigo-700" /> Duration
                                </label>
                                <div className="grid grid-cols-3 gap-1.5 bg-slate-100 p-1 rounded-xl border border-slate-200">
                                    {DURATIONS.map((d) => (
                                        <button
                                            key={d.value}
                                            type="button"
                                            onClick={() => setInterviewDuration(d.value)}
                                            className={`py-1.5 px-1 rounded-lg text-center transition-all ${
                                                interviewDuration === d.value
                                                    ? 'bg-white text-teal-700 shadow-sm font-bold'
                                                    : 'text-slate-500 hover:text-slate-800 font-medium'
                                            }`}
                                        >
                                            <div className="text-[11px]">{d.label}</div>
                                        </button>
                                    ))}
                                </div>
                            </div>
                        </div>

                        {/* Interactive Sample Question Card */}
                        <div className="studio-subcard rounded-2xl p-3.5 space-y-1.5">
                            <div className="flex items-center justify-between text-[11px]">
                                <span className="font-semibold text-teal-800">Sample Opening Question</span>
                                <button
                                    type="button"
                                    onClick={playSampleGreeting}
                                    className="text-indigo-700 hover:underline font-semibold inline-flex items-center gap-1"
                                >
                                    <Volume2 className="w-3 h-3" /> {isSpeakingSample ? 'Stop' : 'Listen'}
                                </button>
                            </div>
                            <p className="text-xs text-slate-700 italic leading-relaxed">
                                &ldquo;{activeRole.sampleQuestions[experienceLevel]}&rdquo;
                            </p>
                        </div>

                        <button
                            type="submit"
                            disabled={loading || backendHealth.status === 'offline'}
                            className="w-full py-3.5 px-5 rounded-2xl bg-gradient-to-r from-teal-600 to-indigo-700 hover:from-teal-500 hover:to-indigo-600 text-white font-semibold text-sm shadow-lg shadow-teal-900/15 transition-all flex items-center justify-center gap-2 disabled:opacity-50 disabled:cursor-not-allowed"
                        >
                            {loading ? (
                                <span className="animate-pulse">Launching Live Room...</span>
                            ) : (
                                <>
                                    Start Live Interview <ArrowRight className="w-4 h-4" />
                                </>
                            )}
                        </button>
                    </form>
                </section>
            </main>
        </div>
    );
};

export default Home;
