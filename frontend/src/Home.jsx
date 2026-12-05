import React, { useEffect, useRef, useState } from 'react';
import { useNavigate } from 'react-router-dom';
import {
    AlertCircle,
    ArrowLeft,
    ArrowRight,
    BarChart3,
    Briefcase,
    Camera,
    Check,
    CheckCircle2,
    Clock,
    Cloud,
    Code2,
    Cpu,
    Layers,
    Mic,
    MicOff,
    Plus,
    Radio,
    Server,
    Sparkles,
    User,
    VideoOff,
} from 'lucide-react';

const ROLES = [
    {
        id: 'software_engineer',
        label: 'Software Engineer',
        subtitle: 'DSA, system design & debugging',
        icon: Code2,
        accent: 'text-indigo-600 bg-indigo-50 border-indigo-200',
        topics: ['Data Structures', 'System Design', 'REST APIs', 'Databases & SQL', 'Debugging', 'Concurrency'],
        sampleQuestions: {
            junior: 'Walk me through a project you built end-to-end and how you structured the backend APIs.',
            mid: 'How would you design a rate-limited URL shortener handling high read traffic?',
            senior: 'How do you eliminate cascading failures and ensure idempotency in distributed microservices?',
        },
    },
    {
        id: 'frontend_developer',
        label: 'Frontend Developer',
        subtitle: 'React, state, perf & accessibility',
        icon: Layers,
        accent: 'text-sky-600 bg-sky-50 border-sky-200',
        topics: ['React Hooks', 'State Management', 'Web Performance', 'Responsive CSS', 'Accessibility', 'TypeScript'],
        sampleQuestions: {
            junior: 'How do React props and state differ, and when do you lift state up?',
            mid: 'How do you diagnose and fix unnecessary re-renders and bundle bloat in a React SPA?',
            senior: 'Design a real-time collaborative dashboard architecture with optimistic updates and offline resilience.',
        },
    },
    {
        id: 'data_scientist',
        label: 'Data Scientist',
        subtitle: 'ML models, stats & evaluation',
        icon: BarChart3,
        accent: 'text-emerald-600 bg-emerald-50 border-emerald-200',
        topics: ['Feature Engineering', 'A/B Testing', 'Class Imbalance', 'Model Evaluation', 'Python & SQL', 'LLM Evaluation'],
        sampleQuestions: {
            junior: 'How do you choose between precision, recall, and ROC-AUC for a classification problem?',
            mid: 'How do you handle severe class imbalance and data leakage during cross-validation?',
            senior: 'Design an end-to-end experimentation and drift-monitoring pipeline for a live ranking model.',
        },
    },
    {
        id: 'product_manager',
        label: 'Product Manager',
        subtitle: 'Strategy, KPIs & prioritization',
        icon: Briefcase,
        accent: 'text-amber-600 bg-amber-50 border-amber-200',
        topics: ['Prioritization', 'North Star Metrics', 'User Discovery', 'Go-to-Market', 'Trade-offs', 'Stakeholder Alignment'],
        sampleQuestions: {
            junior: 'How would you diagnose a sudden 15% drop in daily active users on an onboarding flow?',
            mid: 'Tell me about a time you said no to a high-profile stakeholder request using user data.',
            senior: 'How do you align engineering, growth, and monetization goals for a 0-to-1 AI product launch?',
        },
    },
    {
        id: 'devops_engineer',
        label: 'DevOps Engineer',
        subtitle: 'AWS, Docker, CI/CD & reliability',
        icon: Server,
        accent: 'text-violet-600 bg-violet-50 border-violet-200',
        topics: ['AWS EC2 & S3', 'Docker', 'Kubernetes', 'CI/CD Pipelines', 'Nginx & TLS', 'Observability'],
        sampleQuestions: {
            junior: 'What happens under the hood when you reverse-proxy an app with Nginx and TLS?',
            mid: 'How do you design a zero-downtime CI/CD deployment pipeline with fast rollback?',
            senior: 'Walk through how you mitigate multi-AZ outages, noisy neighbors, and latency spikes in production.',
        },
    },
];

const LEVELS = [
    { id: 'junior', label: 'Junior', hint: '0–2 yrs', desc: 'Fundamentals, clarity & practical project walkthroughs' },
    { id: 'mid', label: 'Mid-Level', hint: '2–5 yrs', desc: 'Architecture trade-offs, debugging & ownership' },
    { id: 'senior', label: 'Senior', hint: '5+ yrs', desc: 'Scale, reliability, leadership & deep trade-offs' },
];

const DURATIONS = [
    { value: 5, label: '5 min', tag: 'Quick Demo', rounds: 'Intro (1m) • Technical (3m) • Wrap-up (1m)' },
    { value: 15, label: '15 min', tag: 'Standard', rounds: 'Intro (2m) • Core Tech (9m) • Behavioral (3m) • Q&A (1m)' },
    { value: 30, label: '30 min', tag: 'Full Loop', rounds: 'Intro (3m) • Experience (7m) • Deep Dive (14m) • Behavioral (4m) • Q&A (2m)' },
];

const STEPS = [
    { id: 1, title: 'Role & Topics' },
    { id: 2, title: 'Loop & Preview' },
    { id: 3, title: 'Audio & Video Check' },
];

const Home = () => {
    const navigate = useNavigate();
    const API_BASE_URL = (import.meta.env.VITE_API_URL || '').replace(/\/$/, '');

    const [step, setStep] = useState(1);
    const [candidateName, setCandidateName] = useState('');
    const [jobRole, setJobRole] = useState('software_engineer');
    const [selectedTopics, setSelectedTopics] = useState(['System Design', 'REST APIs', 'Debugging']);
    const [customTopic, setCustomTopic] = useState('');
    const [experienceLevel, setExperienceLevel] = useState('mid');
    const [interviewDuration, setInterviewDuration] = useState(15);

    const [loading, setLoading] = useState(false);
    const [errorMsg, setErrorMsg] = useState('');
    const [backendHealth, setBackendHealth] = useState({ status: 'checking', livekit: false, s3: false, gemini: false });

    // Pre-call Green Room state
    const [previewActive, setPreviewActive] = useState(false);
    const [previewError, setPreviewError] = useState('');
    const [hasCamera, setHasCamera] = useState(false);
    const [hasMic, setHasMic] = useState(false);
    const [audioDevices, setAudioDevices] = useState([]);
    const [videoDevices, setVideoDevices] = useState([]);
    const [selectedAudioId, setSelectedAudioId] = useState('');
    const [selectedVideoId, setSelectedVideoId] = useState('');
    const [spectrumBars, setSpectrumBars] = useState(new Array(14).fill(12));

    const previewVideoRef = useRef(null);
    const previewStreamRef = useRef(null);
    const audioCtxRef = useRef(null);
    const rafRef = useRef(null);

    const activeRole = ROLES.find((r) => r.id === jobRole) || ROLES[0];
    const activeDuration = DURATIONS.find((d) => d.value === interviewDuration) || DURATIONS[1];

    // Health check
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
        if (!selectedTopics.includes(clean)) {
            setSelectedTopics((prev) => [...prev, clean]);
        }
        setCustomTopic('');
    };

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
        setSpectrumBars(new Array(14).fill(12));
    };

    useEffect(() => {
        return () => stopDevicePreview();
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

            // Populate device list after permission is granted
            try {
                const devices = await navigator.mediaDevices.enumerateDevices();
                const mics = devices.filter((d) => d.kind === 'audioinput');
                const cams = devices.filter((d) => d.kind === 'videoinput');
                setAudioDevices(mics);
                setVideoDevices(cams);
                if (!overrideAudioId && mics[0]?.deviceId) setSelectedAudioId(mics[0].deviceId);
                if (!overrideVideoId && cams[0]?.deviceId) setSelectedVideoId(cams[0].deviceId);
            } catch {
                /* ignore enumerateDevices errors */
            }

            // 14-bar live voice spectrum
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
                    const nextBars = Array.from({ length: 14 }, (_, idx) => {
                        const val = data[idx + 1] || 0;
                        return Math.max(12, Math.min(100, Math.round((val / 160) * 100)));
                    });
                    setSpectrumBars(nextBars);
                    rafRef.current = requestAnimationFrame(tick);
                };
                tick();
            }
        } catch (err) {
            setPreviewError(
                err?.name === 'NotAllowedError'
                    ? 'Microphone access was blocked. Allow microphone permission in your browser bar and click Test Again.'
                    : 'Could not detect a microphone. Connect an audio input device and try again.'
            );
        }
    };

    const goToStep = (targetStep) => {
        setErrorMsg('');
        if (targetStep > 1 && !candidateName.trim()) {
            setErrorMsg('Enter your full name first so the AI interviewer knows how to greet you.');
            return;
        }
        setStep(targetStep);
    };

    const handleStartInterview = async () => {
        setErrorMsg('');
        const trimmedName = candidateName.trim();
        if (!trimmedName) {
            setStep(1);
            setErrorMsg('Please enter your full name.');
            return;
        }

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
                setErrorMsg(data.error || 'Could not start interview session.');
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
            setErrorMsg('Failed to reach the backend server. Please verify the API is online.');
        } finally {
            setLoading(false);
        }
    };

    return (
        <div className="min-h-screen flex flex-col">
            {/* Crisp Daylight Header */}
            <header className="border-b border-slate-200/80 bg-white/85 backdrop-blur-md sticky top-0 z-20">
                <div className="max-w-6xl mx-auto px-5 py-3.5 flex flex-wrap items-center justify-between gap-3">
                    <div className="flex items-center gap-3">
                        <div className="w-9 h-9 rounded-xl bg-indigo-600 text-white flex items-center justify-center shadow-sm shadow-indigo-600/20">
                            <Sparkles className="w-4 h-4" />
                        </div>
                        <div>
                            <div className="font-display font-bold text-base tracking-tight text-slate-900">VoiceEval</div>
                            <div className="text-[11px] text-slate-500">Interactive AI Technical Interviewer</div>
                        </div>
                    </div>

                    {/* Interactive Step Progress Pills */}
                    <nav className="hidden md:flex items-center gap-2">
                        {STEPS.map((s, idx) => {
                            const isCurrent = step === s.id;
                            const isDone = step > s.id;
                            return (
                                <React.Fragment key={s.id}>
                                    <button
                                        type="button"
                                        onClick={() => goToStep(s.id)}
                                        className={`flex items-center gap-2 px-3 py-1.5 rounded-full text-xs font-medium transition-all ${
                                            isCurrent
                                                ? 'bg-indigo-50 text-indigo-700 border border-indigo-200'
                                                : isDone
                                                  ? 'bg-emerald-50 text-emerald-700 border border-emerald-200'
                                                  : 'text-slate-500 hover:text-slate-800 hover:bg-slate-100'
                                        }`}
                                    >
                                        <span
                                            className={`w-4 h-4 rounded-full flex items-center justify-center text-[10px] font-bold ${
                                                isCurrent
                                                    ? 'bg-indigo-600 text-white'
                                                    : isDone
                                                      ? 'bg-emerald-600 text-white'
                                                      : 'bg-slate-200 text-slate-600'
                                            }`}
                                        >
                                            {isDone ? <Check className="w-2.5 h-2.5" /> : s.id}
                                        </span>
                                        {s.title}
                                    </button>
                                    {idx < STEPS.length - 1 && <div className="w-5 h-px bg-slate-200" />}
                                </React.Fragment>
                            );
                        })}
                    </nav>

                    {/* Live Backend Health Badge */}
                    <div
                        className={`inline-flex items-center gap-2 px-3 py-1.5 rounded-full text-xs font-medium border ${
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
                            ? 'LiveKit & AI Ready'
                            : backendHealth.status === 'checking'
                              ? 'Connecting...'
                              : 'API Offline'}
                    </div>
                </div>
            </header>

            {/* Main Interactive Studio */}
            <main className="flex-1 max-w-6xl w-full mx-auto px-5 py-8 lg:py-10 grid grid-cols-1 lg:grid-cols-12 gap-7 items-start">
                {/* Left: 3-Step Interactive Setup */}
                <section className="lg:col-span-7 studio-card rounded-2xl p-6 sm:p-8 animate-fade-in">
                    {/* Mobile step bar */}
                    <div className="flex md:hidden items-center justify-between mb-5 pb-4 border-b border-slate-100">
                        {STEPS.map((s) => (
                            <button
                                key={s.id}
                                type="button"
                                onClick={() => goToStep(s.id)}
                                className={`text-xs font-semibold px-2.5 py-1 rounded-lg ${
                                    step === s.id ? 'bg-indigo-50 text-indigo-700' : 'text-slate-400'
                                }`}
                            >
                                {s.id}. {s.title}
                            </button>
                        ))}
                    </div>

                    {errorMsg && (
                        <div className="mb-5 flex items-start gap-2.5 p-3.5 rounded-xl bg-red-50 border border-red-200 text-red-700 text-sm">
                            <AlertCircle className="w-4 h-4 mt-0.5 shrink-0" />
                            <span>{errorMsg}</span>
                        </div>
                    )}

                    {/* STEP 1: Profile & Role */}
                    {step === 1 && (
                        <div className="space-y-6 animate-fade-in">
                            <div>
                                <span className="text-xs font-semibold uppercase tracking-wider text-indigo-600">Step 1 of 3</span>
                                <h1 className="font-display text-2xl sm:text-3xl font-bold text-slate-900 mt-1">
                                    {candidateName.trim()
                                        ? `Welcome, ${candidateName.trim().split(' ')[0]} — pick your track`
                                        : 'Set up your AI mock interview'}
                                </h1>
                                <p className="text-sm text-slate-500 mt-1">
                                    Select a role and customize focus topics. The AI interviewer adapts questions dynamically to your choices.
                                </p>
                            </div>

                            <div>
                                <label className="text-xs font-semibold uppercase tracking-wider text-slate-500 flex items-center gap-1.5 mb-2">
                                    <User className="w-3.5 h-3.5 text-indigo-600" /> Full Name
                                </label>
                                <input
                                    type="text"
                                    maxLength={80}
                                    className="w-full bg-white border border-slate-300 rounded-xl px-4 py-3 text-sm text-slate-900 placeholder:text-slate-400 focus:outline-none focus:border-indigo-500 focus:ring-2 focus:ring-indigo-500/20 transition-all"
                                    placeholder="e.g. Priyanka Kommani"
                                    value={candidateName}
                                    onChange={(e) => setCandidateName(e.target.value)}
                                />
                            </div>

                            <div>
                                <label className="text-xs font-semibold uppercase tracking-wider text-slate-500 mb-2.5 block">
                                    Interview Track
                                </label>
                                <div className="grid grid-cols-1 sm:grid-cols-2 gap-2.5">
                                    {ROLES.map((role) => {
                                        const Icon = role.icon;
                                        const active = jobRole === role.id;
                                        return (
                                            <button
                                                key={role.id}
                                                type="button"
                                                onClick={() => handleRoleSelect(role)}
                                                className={`text-left p-3.5 rounded-xl border transition-all flex items-start gap-3 ${
                                                    active
                                                        ? 'bg-indigo-50/70 border-indigo-500 ring-1 ring-indigo-500/30 shadow-sm'
                                                        : 'bg-white border-slate-200 hover:border-slate-300 hover:bg-slate-50/60'
                                                }`}
                                            >
                                                <div className={`p-2 rounded-lg border shrink-0 ${role.accent}`}>
                                                    <Icon className="w-4 h-4" />
                                                </div>
                                                <div>
                                                    <div className="text-sm font-semibold text-slate-900">{role.label}</div>
                                                    <div className="text-[11px] text-slate-500 mt-0.5">{role.subtitle}</div>
                                                </div>
                                            </button>
                                        );
                                    })}
                                </div>
                            </div>

                            {/* Interactive Topic Chips */}
                            <div>
                                <div className="flex items-center justify-between mb-2">
                                    <label className="text-xs font-semibold uppercase tracking-wider text-slate-500">
                                        Interactive Focus Topics
                                    </label>
                                    <span className="text-[11px] text-slate-400">Click to toggle</span>
                                </div>
                                <div className="flex flex-wrap gap-2 mb-3">
                                    {Array.from(new Set([...activeRole.topics, ...selectedTopics])).map((topic) => {
                                        const isOn = selectedTopics.includes(topic);
                                        return (
                                            <button
                                                key={topic}
                                                type="button"
                                                onClick={() => toggleTopic(topic)}
                                                className={`inline-flex items-center gap-1.5 px-3 py-1.5 rounded-full text-xs font-medium border transition-all ${
                                                    isOn
                                                        ? 'bg-indigo-600 border-indigo-600 text-white shadow-sm'
                                                        : 'bg-slate-50 border-slate-200 text-slate-600 hover:border-slate-300'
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
                                        placeholder="Add custom topic (e.g. GraphQL, Redis)..."
                                        className="flex-1 bg-slate-50 border border-slate-200 rounded-xl px-3.5 py-2 text-xs text-slate-900 placeholder:text-slate-400 focus:outline-none focus:border-indigo-500 focus:bg-white"
                                    />
                                    <button
                                        type="button"
                                        onClick={addCustomTopic}
                                        className="inline-flex items-center gap-1 px-3.5 py-2 rounded-xl bg-slate-100 hover:bg-slate-200 text-slate-700 text-xs font-semibold transition-colors"
                                    >
                                        <Plus className="w-3.5 h-3.5" /> Add
                                    </button>
                                </div>
                            </div>

                            <div className="pt-2 flex justify-end">
                                <button
                                    type="button"
                                    onClick={() => goToStep(2)}
                                    className="inline-flex items-center gap-2 px-5 py-3 rounded-xl bg-indigo-600 hover:bg-indigo-700 text-white text-sm font-semibold shadow-sm transition-all"
                                >
                                    Customize Pace & Preview <ArrowRight className="w-4 h-4" />
                                </button>
                            </div>
                        </div>
                    )}

                    {/* STEP 2: Level, Duration & Interactive Question Preview */}
                    {step === 2 && (
                        <div className="space-y-6 animate-fade-in">
                            <div>
                                <span className="text-xs font-semibold uppercase tracking-wider text-indigo-600">Step 2 of 3</span>
                                <h2 className="font-display text-2xl font-bold text-slate-900 mt-1">
                                    Calibrate Difficulty & Duration
                                </h2>
                                <p className="text-sm text-slate-500 mt-1">
                                    Adjust expectations and preview how the AI interviewer will structure your session.
                                </p>
                            </div>

                            <div>
                                <label className="text-xs font-semibold uppercase tracking-wider text-slate-500 flex items-center gap-1.5 mb-2.5">
                                    <Cpu className="w-3.5 h-3.5 text-indigo-600" /> Seniority Level
                                </label>
                                <div className="grid grid-cols-1 sm:grid-cols-3 gap-2.5">
                                    {LEVELS.map((lvl) => {
                                        const active = experienceLevel === lvl.id;
                                        return (
                                            <button
                                                key={lvl.id}
                                                type="button"
                                                onClick={() => setExperienceLevel(lvl.id)}
                                                className={`p-3.5 rounded-xl border text-left transition-all ${
                                                    active
                                                        ? 'bg-indigo-50/70 border-indigo-500 ring-1 ring-indigo-500/30'
                                                        : 'bg-white border-slate-200 hover:border-slate-300'
                                                }`}
                                            >
                                                <div className="flex items-center justify-between">
                                                    <span className="text-sm font-semibold text-slate-900">{lvl.label}</span>
                                                    <span className="text-[11px] font-mono text-indigo-600">{lvl.hint}</span>
                                                </div>
                                                <p className="text-[11px] text-slate-500 mt-1 leading-snug">{lvl.desc}</p>
                                            </button>
                                        );
                                    })}
                                </div>
                            </div>

                            <div>
                                <label className="text-xs font-semibold uppercase tracking-wider text-slate-500 flex items-center gap-1.5 mb-2.5">
                                    <Clock className="w-3.5 h-3.5 text-emerald-600" /> Session Duration
                                </label>
                                <div className="grid grid-cols-3 gap-2.5">
                                    {DURATIONS.map((d) => {
                                        const active = interviewDuration === d.value;
                                        return (
                                            <button
                                                key={d.value}
                                                type="button"
                                                onClick={() => setInterviewDuration(d.value)}
                                                className={`p-3.5 rounded-xl border text-center transition-all ${
                                                    active
                                                        ? 'bg-emerald-50/70 border-emerald-500 ring-1 ring-emerald-500/30'
                                                        : 'bg-white border-slate-200 hover:border-slate-300'
                                                }`}
                                            >
                                                <div className="text-base font-bold text-slate-900">{d.label}</div>
                                                <div className="text-[11px] font-medium text-emerald-700">{d.tag}</div>
                                            </button>
                                        );
                                    })}
                                </div>
                            </div>

                            {/* Live AI Prompt Preview Box */}
                            <div className="studio-subcard rounded-xl p-4 space-y-2.5">
                                <div className="flex items-center justify-between">
                                    <span className="text-xs font-semibold text-slate-700 flex items-center gap-1.5">
                                        <Sparkles className="w-3.5 h-3.5 text-indigo-600" /> Sample Question Preview
                                    </span>
                                    <span className="text-[11px] font-mono text-slate-500">{activeDuration.rounds}</span>
                                </div>
                                <p className="text-sm text-slate-800 italic bg-white border border-slate-200 rounded-lg p-3">
                                    “{activeRole.sampleQuestions[experienceLevel]}”
                                </p>
                            </div>

                            <div className="pt-2 flex items-center justify-between">
                                <button
                                    type="button"
                                    onClick={() => goToStep(1)}
                                    className="inline-flex items-center gap-1.5 px-4 py-2.5 rounded-xl border border-slate-200 hover:bg-slate-50 text-sm font-medium text-slate-700"
                                >
                                    <ArrowLeft className="w-4 h-4" /> Back
                                </button>
                                <button
                                    type="button"
                                    onClick={() => {
                                        goToStep(3);
                                        if (!previewActive) startDevicePreview();
                                    }}
                                    className="inline-flex items-center gap-2 px-5 py-3 rounded-xl bg-indigo-600 hover:bg-indigo-700 text-white text-sm font-semibold shadow-sm"
                                >
                                    Check Mic & Camera <ArrowRight className="w-4 h-4" />
                                </button>
                            </div>
                        </div>
                    )}

                    {/* STEP 3: Interactive Green Room */}
                    {step === 3 && (
                        <div className="space-y-5 animate-fade-in">
                            <div className="flex flex-wrap items-center justify-between gap-2">
                                <div>
                                    <span className="text-xs font-semibold uppercase tracking-wider text-emerald-600">Step 3 of 3</span>
                                    <h2 className="font-display text-2xl font-bold text-slate-900 mt-1">Green Room Check</h2>
                                </div>
                                <button
                                    type="button"
                                    onClick={() => (previewActive ? stopDevicePreview() : startDevicePreview())}
                                    className={`px-3.5 py-2 rounded-xl text-xs font-semibold border transition-colors ${
                                        previewActive
                                            ? 'bg-red-50 border-red-200 text-red-700 hover:bg-red-100'
                                            : 'bg-indigo-50 border-indigo-200 text-indigo-700 hover:bg-indigo-100'
                                    }`}
                                >
                                    {previewActive ? 'Stop Preview' : 'Test Mic & Camera'}
                                </button>
                            </div>

                            {/* Video Preview Box (dark only inside actual video viewport) */}
                            <div className="relative aspect-video rounded-2xl overflow-hidden bg-slate-900 border border-slate-200 flex items-center justify-center">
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
                                    <div className="text-center px-6 text-slate-300">
                                        <div className="w-12 h-12 rounded-full bg-white/10 flex items-center justify-center mx-auto mb-3">
                                            {previewActive ? <VideoOff className="w-5 h-5" /> : <Camera className="w-5 h-5" />}
                                        </div>
                                        <p className="text-sm font-medium">
                                            {previewActive ? 'No camera detected — voice-only mode ready' : 'Starting camera & mic check...'}
                                        </p>
                                    </div>
                                )}

                                {/* Live 14-Bar Spectrum Meter */}
                                {previewActive && (
                                    <div className="absolute bottom-3 left-3 right-3 flex items-center justify-between gap-3 px-3.5 py-2 rounded-xl bg-slate-950/75 backdrop-blur-md border border-white/10">
                                        <div className="flex items-center gap-2 text-xs text-white font-medium">
                                            {hasMic ? (
                                                <Mic className="w-4 h-4 text-emerald-400" />
                                            ) : (
                                                <MicOff className="w-4 h-4 text-red-400" />
                                            )}
                                            <span>{hasMic ? 'Speak to test mic' : 'Mic unavailable'}</span>
                                        </div>
                                        <div className="flex items-end gap-1 h-5">
                                            {spectrumBars.map((height, idx) => (
                                                <span
                                                    key={idx}
                                                    style={{ height: `${height}%` }}
                                                    className="w-1 rounded-full bg-emerald-400 transition-all duration-75"
                                                />
                                            ))}
                                        </div>
                                    </div>
                                )}
                            </div>

                            {/* Device Selector Dropdowns */}
                            {(audioDevices.length > 0 || videoDevices.length > 0) && (
                                <div className="grid grid-cols-1 sm:grid-cols-2 gap-3">
                                    {audioDevices.length > 0 && (
                                        <div>
                                            <label className="text-[11px] font-semibold text-slate-500 mb-1 block">Microphone</label>
                                            <select
                                                value={selectedAudioId}
                                                onChange={(e) => {
                                                    setSelectedAudioId(e.target.value);
                                                    startDevicePreview(e.target.value, selectedVideoId);
                                                }}
                                                className="w-full bg-white border border-slate-200 rounded-xl px-3 py-2 text-xs text-slate-800 focus:outline-none focus:border-indigo-500"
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
                                        <div>
                                            <label className="text-[11px] font-semibold text-slate-500 mb-1 block">Camera</label>
                                            <select
                                                value={selectedVideoId}
                                                onChange={(e) => {
                                                    setSelectedVideoId(e.target.value);
                                                    startDevicePreview(selectedAudioId, e.target.value);
                                                }}
                                                className="w-full bg-white border border-slate-200 rounded-xl px-3 py-2 text-xs text-slate-800 focus:outline-none focus:border-indigo-500"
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

                            {previewError && (
                                <div className="p-3 rounded-xl bg-amber-50 border border-amber-200 text-amber-800 text-xs">
                                    {previewError}
                                </div>
                            )}

                            <div className="pt-2 flex items-center justify-between gap-3">
                                <button
                                    type="button"
                                    onClick={() => {
                                        stopDevicePreview();
                                        goToStep(2);
                                    }}
                                    className="inline-flex items-center gap-1.5 px-4 py-2.5 rounded-xl border border-slate-200 hover:bg-slate-50 text-sm font-medium text-slate-700"
                                >
                                    <ArrowLeft className="w-4 h-4" /> Back
                                </button>
                                <button
                                    type="button"
                                    disabled={loading || backendHealth.status === 'offline'}
                                    onClick={handleStartInterview}
                                    className="flex-1 sm:flex-none inline-flex items-center justify-center gap-2 px-6 py-3.5 rounded-xl bg-emerald-600 hover:bg-emerald-700 text-white text-sm font-semibold shadow-sm transition-all disabled:opacity-50"
                                >
                                    {loading ? (
                                        <span className="animate-pulse">Connecting to Room...</span>
                                    ) : (
                                        <>
                                            Enter Interview Room <ArrowRight className="w-4 h-4" />
                                        </>
                                    )}
                                </button>
                            </div>
                        </div>
                    )}
                </section>

                {/* Right: Live Session Blueprint Card */}
                <aside className="lg:col-span-5 space-y-5 lg:sticky lg:top-24">
                    <div className="studio-card rounded-2xl p-6 space-y-5">
                        <div className="flex items-center justify-between pb-4 border-b border-slate-100">
                            <div>
                                <div className="text-[11px] font-semibold uppercase tracking-wider text-slate-400">
                                    Live Session Blueprint
                                </div>
                                <div className="font-display font-bold text-lg text-slate-900 mt-0.5">
                                    {candidateName.trim() || 'Candidate Session'}
                                </div>
                            </div>
                            <span className="px-2.5 py-1 rounded-full bg-indigo-50 border border-indigo-200 text-indigo-700 text-xs font-semibold">
                                {interviewDuration} min
                            </span>
                        </div>

                        <div className="space-y-3 text-sm">
                            <div className="flex items-center justify-between">
                                <span className="text-slate-500">Track</span>
                                <span className="font-semibold text-slate-900">{activeRole.label}</span>
                            </div>
                            <div className="flex items-center justify-between">
                                <span className="text-slate-500">Level</span>
                                <span className="font-semibold text-slate-900 capitalize">{experienceLevel}</span>
                            </div>
                            <div>
                                <span className="text-slate-500 text-xs block mb-2">Active Focus Areas</span>
                                <div className="flex flex-wrap gap-1.5">
                                    {selectedTopics.length > 0 ? (
                                        selectedTopics.map((t) => (
                                            <span
                                                key={t}
                                                className="px-2.5 py-1 rounded-md bg-slate-100 text-slate-700 text-[11px] font-medium"
                                            >
                                                {t}
                                            </span>
                                        ))
                                    ) : (
                                        <span className="text-xs text-slate-400">General role assessment</span>
                                    )}
                                </div>
                            </div>
                        </div>

                        <div className="pt-4 border-t border-slate-100 space-y-2.5 text-xs text-slate-600">
                            <div className="flex items-center gap-2.5">
                                <Radio className="w-4 h-4 text-indigo-600 shrink-0" />
                                <span>Real-time WebRTC audio with Gemini Native Live API</span>
                            </div>
                            <div className="flex items-center gap-2.5">
                                <Cloud className="w-4 h-4 text-emerald-600 shrink-0" />
                                <span>Automatic cloud recording & transcript archive to AWS S3</span>
                            </div>
                            <div className="flex items-center gap-2.5">
                                <CheckCircle2 className="w-4 h-4 text-sky-600 shrink-0" />
                                <span>Instant AI hiring scorecard generated right after call</span>
                            </div>
                        </div>
                    </div>
                </aside>
            </main>
        </div>
    );
};

export default Home;
