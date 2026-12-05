import React, { useEffect, useRef, useState } from 'react';
import { useNavigate } from 'react-router-dom';
import {
    ArrowRight,
    Briefcase,
    Camera,
    CheckCircle2,
    Clock,
    Cpu,
    Mic,
    MicOff,
    Radio,
    ShieldCheck,
    Sparkles,
    User,
    VideoOff,
    AlertCircle,
} from 'lucide-react';

const ROLES = [
    { id: 'software_engineer', label: 'Software Engineer', subtitle: 'DSA, system design & debugging' },
    { id: 'frontend_developer', label: 'Frontend Developer', subtitle: 'React, CSS, web perf & a11y' },
    { id: 'data_scientist', label: 'Data Scientist', subtitle: 'ML, statistics & experimentation' },
    { id: 'product_manager', label: 'Product Manager', subtitle: 'Strategy, metrics & prioritization' },
    { id: 'devops_engineer', label: 'DevOps Engineer', subtitle: 'CI/CD, cloud, Docker & K8s' },
];

const LEVELS = [
    { id: 'junior', label: 'Junior', hint: '0–2 yrs' },
    { id: 'mid', label: 'Mid-Level', hint: '2–5 yrs' },
    { id: 'senior', label: 'Senior', hint: '5+ yrs' },
];

const DURATIONS = [
    { value: 5, label: '5 min', tag: 'Quick Demo' },
    { value: 15, label: '15 min', tag: 'Standard' },
    { value: 30, label: '30 min', tag: 'Full Loop' },
];

const Home = () => {
    const navigate = useNavigate();
    const API_BASE_URL = (import.meta.env.VITE_API_URL || '').replace(/\/$/, '');

    const [formData, setFormData] = useState({
        candidateName: '',
        jobRole: 'software_engineer',
        experienceLevel: 'mid',
        interviewDuration: 15,
        focusArea: '',
    });

    const [loading, setLoading] = useState(false);
    const [errorMsg, setErrorMsg] = useState('');
    const [backendHealth, setBackendHealth] = useState({ status: 'checking', livekit: false, s3: false, gemini: false });

    // Pre-call device check state
    const [previewActive, setPreviewActive] = useState(false);
    const [previewError, setPreviewError] = useState('');
    const [hasCamera, setHasCamera] = useState(false);
    const [hasMic, setHasMic] = useState(false);
    const [micLevel, setMicLevel] = useState(0);

    const previewVideoRef = useRef(null);
    const previewStreamRef = useRef(null);
    const audioCtxRef = useRef(null);
    const rafRef = useRef(null);

    // Check backend API status on load
    useEffect(() => {
        let cancelled = false;
        const checkHealth = async () => {
            try {
                const res = await fetch(`${API_BASE_URL}/health`);
                if (!res.ok) throw new Error('Health check failed');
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
        setMicLevel(0);
    };

    useEffect(() => {
        return () => stopDevicePreview();
    }, []);

    const startDevicePreview = async () => {
        setPreviewError('');
        stopDevicePreview();

        try {
            let stream;
            let camOk = false;
            try {
                stream = await navigator.mediaDevices.getUserMedia({ video: true, audio: true });
                camOk = stream.getVideoTracks().length > 0;
            } catch {
                // Fallback to audio-only if camera isn't present or blocked
                stream = await navigator.mediaDevices.getUserMedia({ video: false, audio: true });
                camOk = false;
            }

            previewStreamRef.current = stream;
            setHasCamera(camOk);
            setHasMic(stream.getAudioTracks().length > 0);
            setPreviewActive(true);

            if (camOk && previewVideoRef.current) {
                previewVideoRef.current.srcObject = stream;
            }

            // Live mic level meter
            if (stream.getAudioTracks().length > 0) {
                const AudioCtx = window.AudioContext || window.webkitAudioContext;
                const ctx = new AudioCtx();
                audioCtxRef.current = ctx;
                const src = ctx.createMediaStreamSource(stream);
                const analyser = ctx.createAnalyser();
                analyser.fftSize = 256;
                src.connect(analyser);
                const data = new Uint8Array(analyser.frequencyBinCount);

                const tick = () => {
                    analyser.getByteFrequencyData(data);
                    const avg = data.reduce((sum, val) => sum + val, 0) / data.length;
                    setMicLevel(Math.min(100, Math.round((avg / 90) * 100)));
                    rafRef.current = requestAnimationFrame(tick);
                };
                tick();
            }
        } catch (err) {
            setPreviewError(
                err?.name === 'NotAllowedError'
                    ? 'Microphone permission was denied. Allow mic access in your browser address bar before starting.'
                    : 'Could not access microphone/camera. Check that a mic is connected.'
            );
        }
    };

    const handleSubmit = async (e) => {
        e.preventDefault();
        setErrorMsg('');

        const trimmedName = formData.candidateName.trim();
        if (!trimmedName) {
            setErrorMsg('Please enter your full name to start.');
            return;
        }

        // Release preview tracks so LiveKit can acquire camera/mic cleanly
        stopDevicePreview();
        setLoading(true);

        try {
            const response = await fetch(`${API_BASE_URL}/api/interview/start`, {
                method: 'POST',
                headers: { 'Content-Type': 'application/json' },
                body: JSON.stringify({ ...formData, candidateName: trimmedName }),
            });

            const data = await response.json();

            if (!response.ok || !data.success) {
                setErrorMsg(data.error || 'Failed to start interview session.');
                return;
            }

            localStorage.setItem(`interview_token_${data.sessionId}`, data.token);
            localStorage.setItem(`interview_url_${data.sessionId}`, data.url);
            localStorage.setItem(`interview_room_${data.sessionId}`, data.roomName);
            localStorage.setItem(
                `interview_meta_${data.sessionId}`,
                JSON.stringify({
                    candidateName: data.candidateName || trimmedName,
                    jobRole: data.jobRole || formData.jobRole,
                    experienceLevel: data.experienceLevel || formData.experienceLevel,
                    interviewDuration: data.interviewDuration || formData.interviewDuration,
                    roomName: data.roomName,
                    startedAt: Date.now(),
                })
            );

            navigate(`/room/${data.sessionId}`);
        } catch (error) {
            console.error('Error starting session:', error);
            setErrorMsg('Could not reach the backend server. Please verify the API is online.');
        } finally {
            setLoading(false);
        }
    };

    const selectedRoleObj = ROLES.find((r) => r.id === formData.jobRole) || ROLES[0];

    return (
        <div className="min-h-screen flex flex-col">
            {/* Top Studio Navigation */}
            <header className="border-b border-white/[0.07] bg-zinc-950/60 backdrop-blur-md">
                <div className="max-w-6xl mx-auto px-5 py-3.5 flex flex-wrap items-center justify-between gap-3">
                    <div className="flex items-center gap-3">
                        <div className="w-9 h-9 rounded-xl bg-indigo-500/15 border border-indigo-400/30 flex items-center justify-center text-indigo-400">
                            <Sparkles className="w-4 h-4" />
                        </div>
                        <div>
                            <div className="font-display font-bold text-base tracking-tight text-white">VoiceEval Studio</div>
                            <div className="text-[11px] text-zinc-400">Real-Time AI Technical Interviewer</div>
                        </div>
                    </div>

                    <div className="flex items-center gap-2.5">
                        <span className="hidden sm:inline-flex items-center gap-1.5 px-2.5 py-1 rounded-full bg-white/[0.04] border border-white/[0.08] text-[11px] text-zinc-400 font-mono">
                            LiveKit WebRTC • Gemini 2.5 • AWS S3
                        </span>
                        <div
                            className={`inline-flex items-center gap-2 px-3 py-1 rounded-full text-xs font-medium border ${
                                backendHealth.status === 'online'
                                    ? 'bg-emerald-500/10 border-emerald-500/25 text-emerald-300'
                                    : backendHealth.status === 'checking'
                                      ? 'bg-zinc-800 border-white/10 text-zinc-400'
                                      : 'bg-red-500/10 border-red-500/25 text-red-300'
                            }`}
                        >
                            <span
                                className={`w-1.5 h-1.5 rounded-full ${
                                    backendHealth.status === 'online'
                                        ? 'bg-emerald-400'
                                        : backendHealth.status === 'checking'
                                          ? 'bg-zinc-400 animate-pulse'
                                          : 'bg-red-400'
                                }`}
                            />
                            {backendHealth.status === 'online'
                                ? 'API Online'
                                : backendHealth.status === 'checking'
                                  ? 'Checking API...'
                                  : 'API Offline'}
                        </div>
                    </div>
                </div>
            </header>

            {/* Main Two-Column Studio */}
            <main className="flex-1 max-w-6xl w-full mx-auto px-5 py-8 lg:py-12 grid grid-cols-1 lg:grid-cols-12 gap-8 items-start">
                {/* Left: Configuration Form */}
                <section className="lg:col-span-7 studio-card rounded-2xl p-6 sm:p-8">
                    <div className="mb-6">
                        <h1 className="font-display text-2xl sm:text-3xl font-bold tracking-tight text-white">
                            Configure Your Interview Session
                        </h1>
                        <p className="text-sm text-zinc-400 mt-1.5">
                            Live voice conversation tailored to your target role, seniority level, and time budget—complete with cloud recording, transcript, and AI scorecard.
                        </p>
                    </div>

                    {errorMsg && (
                        <div className="mb-5 flex items-start gap-2.5 p-3.5 rounded-xl bg-red-500/10 border border-red-500/25 text-red-300 text-sm">
                            <AlertCircle className="w-4 h-4 mt-0.5 shrink-0" />
                            <span>{errorMsg}</span>
                        </div>
                    )}

                    <form onSubmit={handleSubmit} className="space-y-5">
                        {/* Candidate Name */}
                        <div>
                            <label className="text-xs font-medium uppercase tracking-wider text-zinc-400 flex items-center gap-1.5 mb-2">
                                <User className="w-3.5 h-3.5 text-indigo-400" /> Candidate Name
                            </label>
                            <input
                                type="text"
                                required
                                maxLength={80}
                                className="w-full bg-zinc-950/70 border border-white/10 rounded-xl px-4 py-3 text-sm text-white placeholder:text-zinc-600 focus:outline-none focus:border-indigo-500 focus:ring-1 focus:ring-indigo-500 transition-colors"
                                placeholder="e.g. Priyanka Kommani"
                                value={formData.candidateName}
                                onChange={(e) => setFormData({ ...formData, candidateName: e.target.value })}
                            />
                        </div>

                        {/* Target Role */}
                        <div>
                            <label className="text-xs font-medium uppercase tracking-wider text-zinc-400 flex items-center gap-1.5 mb-2">
                                <Briefcase className="w-3.5 h-3.5 text-indigo-400" /> Target Role
                            </label>
                            <div className="grid grid-cols-1 sm:grid-cols-2 gap-2.5">
                                {ROLES.map((role) => {
                                    const active = formData.jobRole === role.id;
                                    return (
                                        <button
                                            key={role.id}
                                            type="button"
                                            onClick={() => setFormData({ ...formData, jobRole: role.id })}
                                            className={`text-left p-3 rounded-xl border transition-all ${
                                                active
                                                    ? 'bg-indigo-500/12 border-indigo-400/50 text-white'
                                                    : 'bg-zinc-950/50 border-white/[0.07] text-zinc-300 hover:border-white/15'
                                            }`}
                                        >
                                            <div className="text-sm font-semibold">{role.label}</div>
                                            <div className="text-[11px] text-zinc-400 mt-0.5">{role.subtitle}</div>
                                        </button>
                                    );
                                })}
                            </div>
                        </div>

                        {/* Level + Duration Row */}
                        <div className="grid grid-cols-1 sm:grid-cols-2 gap-4">
                            <div>
                                <label className="text-xs font-medium uppercase tracking-wider text-zinc-400 flex items-center gap-1.5 mb-2">
                                    <Cpu className="w-3.5 h-3.5 text-indigo-400" /> Seniority Level
                                </label>
                                <div className="grid grid-cols-3 gap-2">
                                    {LEVELS.map((lvl) => {
                                        const active = formData.experienceLevel === lvl.id;
                                        return (
                                            <button
                                                key={lvl.id}
                                                type="button"
                                                onClick={() => setFormData({ ...formData, experienceLevel: lvl.id })}
                                                className={`py-2 px-2 rounded-xl border text-center transition-all ${
                                                    active
                                                        ? 'bg-indigo-500/15 border-indigo-400/50 text-white'
                                                        : 'bg-zinc-950/50 border-white/[0.07] text-zinc-400 hover:text-zinc-200'
                                                }`}
                                            >
                                                <div className="text-xs font-semibold">{lvl.label}</div>
                                                <div className="text-[10px] text-zinc-500">{lvl.hint}</div>
                                            </button>
                                        );
                                    })}
                                </div>
                            </div>

                            <div>
                                <label className="text-xs font-medium uppercase tracking-wider text-zinc-400 flex items-center gap-1.5 mb-2">
                                    <Clock className="w-3.5 h-3.5 text-indigo-400" /> Duration
                                </label>
                                <div className="grid grid-cols-3 gap-2">
                                    {DURATIONS.map((d) => {
                                        const active = formData.interviewDuration === d.value;
                                        return (
                                            <button
                                                key={d.value}
                                                type="button"
                                                onClick={() => setFormData({ ...formData, interviewDuration: d.value })}
                                                className={`py-2 px-2 rounded-xl border text-center transition-all ${
                                                    active
                                                        ? 'bg-emerald-500/15 border-emerald-400/50 text-white'
                                                        : 'bg-zinc-950/50 border-white/[0.07] text-zinc-400 hover:text-zinc-200'
                                                }`}
                                            >
                                                <div className="text-xs font-semibold">{d.label}</div>
                                                <div className="text-[10px] text-zinc-500">{d.tag}</div>
                                            </button>
                                        );
                                    })}
                                </div>
                            </div>
                        </div>

                        {/* Optional Focus Topics */}
                        <div>
                            <label className="text-xs font-medium uppercase tracking-wider text-zinc-400 mb-2 block">
                                Focus Topics <span className="normal-case text-zinc-500">(optional)</span>
                            </label>
                            <input
                                type="text"
                                maxLength={240}
                                className="w-full bg-zinc-950/70 border border-white/10 rounded-xl px-4 py-2.5 text-sm text-white placeholder:text-zinc-600 focus:outline-none focus:border-indigo-500 focus:ring-1 focus:ring-indigo-500 transition-colors"
                                placeholder="e.g. React hooks, Node.js APIs, AWS EC2, system design"
                                value={formData.focusArea}
                                onChange={(e) => setFormData({ ...formData, focusArea: e.target.value })}
                            />
                        </div>

                        <button
                            type="submit"
                            disabled={loading || backendHealth.status === 'offline'}
                            className="w-full bg-indigo-600 hover:bg-indigo-500 text-white font-semibold py-3.5 px-5 rounded-xl transition-all flex items-center justify-center gap-2 shadow-lg shadow-indigo-950/50 disabled:opacity-50 disabled:cursor-not-allowed"
                        >
                            {loading ? (
                                <span className="animate-pulse">Creating LiveKit Room...</span>
                            ) : (
                                <>
                                    Join Interview Room <ArrowRight className="w-4 h-4" />
                                </>
                            )}
                        </button>
                    </form>
                </section>

                {/* Right: Green Room Device Check & Session Summary */}
                <aside className="lg:col-span-5 space-y-5">
                    <div className="studio-card rounded-2xl p-6">
                        <div className="flex items-center justify-between mb-4">
                            <div>
                                <h2 className="font-display font-semibold text-base text-white">Pre-Call Audio & Video Check</h2>
                                <p className="text-xs text-zinc-400">Verify your mic & camera before entering the room</p>
                            </div>
                            <button
                                type="button"
                                onClick={previewActive ? stopDevicePreview : startDevicePreview}
                                className={`px-3 py-1.5 rounded-lg text-xs font-medium border transition-colors ${
                                    previewActive
                                        ? 'bg-red-500/10 border-red-500/25 text-red-300 hover:bg-red-500/20'
                                        : 'bg-white/5 border-white/10 text-zinc-200 hover:bg-white/10'
                                }`}
                            >
                                {previewActive ? 'Stop Test' : 'Test Mic & Cam'}
                            </button>
                        </div>

                        <div className="relative aspect-video rounded-xl overflow-hidden bg-zinc-950 border border-white/[0.08] flex items-center justify-center">
                            <video
                                ref={previewVideoRef}
                                autoPlay
                                playsInline
                                muted
                                className={`w-full h-full object-cover transform scale-x-[-1] ${
                                    previewActive && hasCamera ? 'block' : 'hidden'
                                }`}
                            />

                            {(!previewActive || !hasCamera) && (
                                <div className="flex flex-col items-center text-center px-6">
                                    <div className="w-12 h-12 rounded-full bg-white/5 border border-white/10 flex items-center justify-center text-zinc-400 mb-3">
                                        {previewActive ? <VideoOff className="w-5 h-5" /> : <Camera className="w-5 h-5" />}
                                    </div>
                                    <p className="text-xs text-zinc-400">
                                        {previewActive
                                            ? 'No camera detected — voice-only mode is ready.'
                                            : 'Click "Test Mic & Cam" to preview video and test your microphone.'}
                                    </p>
                                </div>
                            )}

                            {previewActive && (
                                <div className="absolute bottom-2.5 left-2.5 right-2.5 flex items-center justify-between gap-2 px-3 py-1.5 rounded-lg bg-black/70 backdrop-blur-md border border-white/10">
                                    <div className="flex items-center gap-2 text-[11px] text-zinc-200">
                                        {hasMic ? <Mic className="w-3.5 h-3.5 text-emerald-400" /> : <MicOff className="w-3.5 h-3.5 text-red-400" />}
                                        <span>Mic Input</span>
                                    </div>
                                    <div className="flex-1 max-w-[140px] h-1.5 bg-zinc-800 rounded-full overflow-hidden">
                                        <div
                                            className="h-full bg-emerald-400 transition-all duration-75"
                                            style={{ width: `${micLevel}%` }}
                                        />
                                    </div>
                                </div>
                            )}
                        </div>

                        {previewError && (
                            <p className="mt-3 text-xs text-amber-300 bg-amber-500/10 border border-amber-500/20 rounded-lg p-2.5">
                                {previewError}
                            </p>
                        )}
                    </div>

                    {/* Session Architecture & Flow Summary */}
                    <div className="studio-card rounded-2xl p-6 space-y-3.5">
                        <div className="flex items-center justify-between">
                            <span className="text-xs font-semibold uppercase tracking-wider text-zinc-400">Selected Loop</span>
                            <span className="text-xs font-mono text-indigo-300">
                                {selectedRoleObj.label} • {formData.experienceLevel} • {formData.interviewDuration}m
                            </span>
                        </div>
                        <div className="space-y-2.5 pt-1 border-t border-white/[0.06] text-xs text-zinc-300">
                            <div className="flex items-start gap-2.5">
                                <Radio className="w-4 h-4 text-indigo-400 shrink-0 mt-0.5" />
                                <span>Ultra-low latency duplex audio powered by LiveKit WebRTC & Gemini Native Audio.</span>
                            </div>
                            <div className="flex items-start gap-2.5">
                                <CheckCircle2 className="w-4 h-4 text-emerald-400 shrink-0 mt-0.5" />
                                <span>Live Q&A transcription synced over Data Channels and archived to AWS S3.</span>
                            </div>
                            <div className="flex items-start gap-2.5">
                                <ShieldCheck className="w-4 h-4 text-sky-400 shrink-0 mt-0.5" />
                                <span>Automated post-interview AI scorecard, video playback, and transcript export.</span>
                            </div>
                        </div>
                    </div>
                </aside>
            </main>
        </div>
    );
};

export default Home;
