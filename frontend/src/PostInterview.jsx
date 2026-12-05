import React, { useCallback, useEffect, useRef, useState } from 'react';
import { Link, useParams } from 'react-router-dom';
import {
    AlertCircle,
    Award,
    Check,
    CheckCircle2,
    Copy,
    Download,
    FileText,
    Home,
    Loader2,
    RefreshCw,
    Sparkles,
    Video,
} from 'lucide-react';

const ROLE_LABELS = {
    software_engineer: 'Software Engineer',
    frontend_developer: 'Frontend Developer',
    data_scientist: 'Data Scientist',
    product_manager: 'Product Manager',
    devops_engineer: 'DevOps Engineer',
};

const RECOMMENDATION_STYLES = {
    'Strong Hire': 'bg-emerald-500/15 border-emerald-500/35 text-emerald-300',
    Hire: 'bg-sky-500/15 border-sky-500/35 text-sky-300',
    'Lean Hire': 'bg-amber-500/15 border-amber-500/35 text-amber-300',
    'Needs Improvement': 'bg-red-500/15 border-red-500/35 text-red-300',
};

const PostInterview = () => {
    const { sessionId } = useParams();
    const API_BASE_URL = (import.meta.env.VITE_API_URL || '').replace(/\/$/, '');

    const [roomName, setRoomName] = useState('');
    const [sessionMeta, setSessionMeta] = useState({});
    const [recordingData, setRecordingData] = useState(null);
    const [transcriptText, setTranscriptText] = useState('');
    const [loadingRecording, setLoadingRecording] = useState(true);
    const [pollTimedOut, setPollTimedOut] = useState(false);

    const [evaluation, setEvaluation] = useState(null);
    const [evalLoading, setEvalLoading] = useState(false);
    const [evalError, setEvalError] = useState('');
    const [copied, setCopied] = useState(false);

    const evalTriggeredRef = useRef(false);

    const triggerEvaluation = useCallback(
        async (targetRoom, localTranscriptBackup, force = false) => {
            if (!targetRoom) return;
            setEvalLoading(true);
            setEvalError('');
            try {
                const res = await fetch(`${API_BASE_URL}/api/interview/${encodeURIComponent(targetRoom)}/evaluate`, {
                    method: 'POST',
                    headers: { 'Content-Type': 'application/json' },
                    body: JSON.stringify({
                        transcript: localTranscriptBackup || undefined,
                        force,
                    }),
                });
                const data = await res.json();
                if (!res.ok || !data.success) {
                    setEvalError(data.error || 'Could not generate AI evaluation yet.');
                } else {
                    setEvaluation(data.evaluation);
                }
            } catch (err) {
                console.error('Evaluation error:', err);
                setEvalError('Failed to reach evaluation service.');
            } finally {
                setEvalLoading(false);
            }
        },
        [API_BASE_URL]
    );

    useEffect(() => {
        const storedRoom = localStorage.getItem(`interview_room_${sessionId}`);
        const targetRoom = storedRoom || sessionId;
        setRoomName(targetRoom);

        let localMeta = {};
        try {
            const rawMeta = localStorage.getItem(`interview_meta_${sessionId}`);
            if (rawMeta) {
                localMeta = JSON.parse(rawMeta);
                setSessionMeta(localMeta);
            }
        } catch {
            /* ignore */
        }

        let localTranscriptArr = null;
        try {
            const rawTranscript = localStorage.getItem(`interview_transcript_${sessionId}`);
            if (rawTranscript) {
                localTranscriptArr = JSON.parse(rawTranscript);
                const formatted = localTranscriptArr
                    .map((t) => `${t.speaker === 'user' ? 'CANDIDATE' : 'INTERVIEWER'}: ${t.text}`)
                    .join('\n\n');
                if (formatted) setTranscriptText(formatted);
            }
        } catch {
            /* ignore */
        }

        // Notify backend that interview ended + persist local transcript backup
        fetch(`${API_BASE_URL}/api/interview/end`, {
            method: 'POST',
            headers: { 'Content-Type': 'application/json' },
            body: JSON.stringify({ sessionId, roomName: targetRoom, transcript: localTranscriptArr }),
        }).catch((err) => console.error('Error ending session:', err));

        // Poll for S3 recording & transcript — max 36 attempts × 5s = 3 minutes
        const MAX_POLLS = 36;
        let pollCount = 0;
        let pollTimer = null;
        let cancelled = false;

        const pollRecording = async () => {
            if (cancelled) return;
            pollCount++;
            if (pollCount > MAX_POLLS) {
                setLoadingRecording(false);
                setPollTimedOut(true);
                return;
            }

            try {
                const res = await fetch(`${API_BASE_URL}/api/recording/${encodeURIComponent(targetRoom)}`);
                const data = await res.json();
                if (cancelled) return;

                if (data.session) {
                    setSessionMeta((prev) => ({ ...prev, ...data.session }));
                }
                if (data.transcriptText) {
                    setTranscriptText(data.transcriptText);
                }
                if (data.evaluation && !evaluation) {
                    setEvaluation(data.evaluation);
                    evalTriggeredRef.current = true;
                }

                // Trigger AI evaluation as soon as we have transcript text
                if (!evalTriggeredRef.current && (data.transcriptText || (localTranscriptArr && localTranscriptArr.length > 0))) {
                    evalTriggeredRef.current = true;
                    triggerEvaluation(targetRoom, localTranscriptArr);
                }

                if (data.recordingUrl) {
                    setRecordingData(data);
                    setLoadingRecording(false);
                    return;
                }

                if (data.recordingStatus === 'unavailable') {
                    setRecordingData(data);
                    setLoadingRecording(false);
                    return;
                }

                if (data.transcriptUrl) {
                    setRecordingData(data);
                }

                pollTimer = setTimeout(pollRecording, 5000);
            } catch (error) {
                console.error('Error polling recording:', error);
                pollTimer = setTimeout(pollRecording, 5000);
            }
        };

        pollRecording();

        return () => {
            cancelled = true;
            if (pollTimer) clearTimeout(pollTimer);
        };
    }, [sessionId, API_BASE_URL, triggerEvaluation]);

    const handleCopyRoomId = async () => {
        try {
            await navigator.clipboard.writeText(roomName);
            setCopied(true);
            setTimeout(() => setCopied(false), 2000);
        } catch {
            /* ignore */
        }
    };

    const handleDownloadLocalTranscript = () => {
        if (!transcriptText) return;
        const blob = new Blob([transcriptText], { type: 'text/plain;charset=utf-8' });
        const blobUrl = URL.createObjectURL(blob);
        const a = document.createElement('a');
        a.href = blobUrl;
        a.download = `${roomName || 'interview'}_transcript.txt`;
        a.click();
        URL.revokeObjectURL(blobUrl);
    };

    const handleManualRefresh = async () => {
        if (!roomName) return;
        setLoadingRecording(true);
        setPollTimedOut(false);
        try {
            const res = await fetch(`${API_BASE_URL}/api/recording/${encodeURIComponent(roomName)}`);
            const data = await res.json();
            if (data.transcriptText) setTranscriptText(data.transcriptText);
            if (data.recordingUrl) setRecordingData(data);
        } finally {
            setLoadingRecording(false);
        }
    };

    const roleLabel = ROLE_LABELS[sessionMeta.jobRole] || 'Technical Interview';

    return (
        <div className="min-h-screen flex flex-col">
            {/* Header */}
            <header className="border-b border-white/[0.07] bg-zinc-950/70 backdrop-blur-md">
                <div className="max-w-6xl mx-auto px-5 py-3.5 flex flex-wrap items-center justify-between gap-3">
                    <div className="flex items-center gap-3">
                        <div className="w-8 h-8 rounded-lg bg-emerald-500/15 border border-emerald-400/30 flex items-center justify-center text-emerald-400">
                            <CheckCircle2 className="w-4 h-4" />
                        </div>
                        <div>
                            <div className="font-display font-bold text-sm text-white">Interview Report & Archive</div>
                            <div className="text-[11px] text-zinc-400">
                                {sessionMeta.candidateName ? `${sessionMeta.candidateName} • ` : ''}
                                {roleLabel}
                                {sessionMeta.experienceLevel ? ` (${sessionMeta.experienceLevel})` : ''}
                            </div>
                        </div>
                    </div>

                    <Link
                        to="/"
                        className="inline-flex items-center gap-2 px-3.5 py-2 rounded-xl bg-white/5 hover:bg-white/10 border border-white/10 text-xs font-semibold text-zinc-200 transition-colors"
                    >
                        <Home className="w-3.5 h-3.5" /> Start New Interview
                    </Link>
                </div>
            </header>

            <main className="flex-1 max-w-6xl w-full mx-auto px-5 py-8 space-y-6">
                {/* Room ID Banner */}
                <div className="studio-card rounded-2xl p-5 flex flex-col sm:flex-row sm:items-center justify-between gap-4">
                    <div>
                        <div className="text-[11px] uppercase tracking-wider text-zinc-500 font-semibold">Session Room ID</div>
                        <code className="text-sm font-mono text-indigo-300 mt-1 block break-all">{roomName || 'Loading...'}</code>
                    </div>
                    <button
                        type="button"
                        onClick={handleCopyRoomId}
                        className="inline-flex items-center gap-2 px-3.5 py-2 rounded-xl bg-white/5 hover:bg-white/10 border border-white/10 text-xs font-medium text-zinc-200 transition-colors self-start sm:self-center"
                    >
                        {copied ? <Check className="w-3.5 h-3.5 text-emerald-400" /> : <Copy className="w-3.5 h-3.5" />}
                        {copied ? 'Copied' : 'Copy Room ID'}
                    </button>
                </div>

                {/* Automated AI Evaluation Scorecard */}
                <section className="studio-card rounded-2xl p-6">
                    <div className="flex flex-wrap items-center justify-between gap-3 mb-5">
                        <div className="flex items-center gap-2.5">
                            <Sparkles className="w-5 h-5 text-indigo-400" />
                            <h2 className="font-display text-lg font-bold text-white">Automated AI Evaluation</h2>
                        </div>
                        {transcriptText && (
                            <button
                                type="button"
                                disabled={evalLoading}
                                onClick={() => triggerEvaluation(roomName, null, true)}
                                className="inline-flex items-center gap-1.5 px-3 py-1.5 rounded-lg bg-white/5 hover:bg-white/10 border border-white/10 text-xs font-medium text-zinc-300 disabled:opacity-50"
                            >
                                <RefreshCw className={`w-3.5 h-3.5 ${evalLoading ? 'animate-spin' : ''}`} />
                                {evaluation ? 'Re-evaluate' : 'Generate Scorecard'}
                            </button>
                        )}
                    </div>

                    {evalLoading ? (
                        <div className="flex items-center gap-3 py-8 justify-center text-sm text-zinc-400">
                            <Loader2 className="w-5 h-5 animate-spin text-indigo-400" />
                            <span>Analyzing transcript and generating structured scorecard...</span>
                        </div>
                    ) : evalError ? (
                        <div className="flex items-center gap-2.5 p-4 rounded-xl bg-red-500/10 border border-red-500/20 text-sm text-red-300">
                            <AlertCircle className="w-4 h-4 shrink-0" />
                            <span>{evalError}</span>
                        </div>
                    ) : evaluation?.insufficientData ? (
                        <div className="p-4 rounded-xl studio-subcard text-sm text-zinc-400">
                            {evaluation.summary}
                        </div>
                    ) : evaluation ? (
                        <div className="space-y-6">
                            <div className="grid grid-cols-1 md:grid-cols-12 gap-5 items-center">
                                <div className="md:col-span-4 studio-subcard rounded-xl p-5 flex items-center gap-4">
                                    <div className="w-16 h-16 rounded-2xl bg-indigo-500/15 border border-indigo-400/30 flex flex-col items-center justify-center shrink-0">
                                        <span className="font-display text-2xl font-bold text-white">{evaluation.overallScore}</span>
                                        <span className="text-[10px] text-zinc-400">/ 100</span>
                                    </div>
                                    <div>
                                        <span
                                            className={`inline-flex items-center gap-1.5 px-2.5 py-1 rounded-full text-xs font-semibold border ${
                                                RECOMMENDATION_STYLES[evaluation.recommendation] ||
                                                'bg-white/10 border-white/15 text-zinc-200'
                                            }`}
                                        >
                                            <Award className="w-3.5 h-3.5" /> {evaluation.recommendation}
                                        </span>
                                        <div className="text-[11px] text-zinc-500 mt-1.5">Overall Readiness</div>
                                    </div>
                                </div>

                                <div className="md:col-span-8 text-sm text-zinc-300 leading-relaxed">{evaluation.summary}</div>
                            </div>

                            {evaluation.dimensions && (
                                <div className="grid grid-cols-1 sm:grid-cols-2 lg:grid-cols-4 gap-3.5">
                                    {[
                                        { key: 'technicalDepth', label: 'Technical Depth' },
                                        { key: 'communication', label: 'Communication' },
                                        { key: 'problemSolving', label: 'Problem Solving' },
                                        { key: 'roleFit', label: 'Role Fit' },
                                    ].map(({ key, label }) => {
                                        const dim = evaluation.dimensions[key];
                                        if (!dim) return null;
                                        return (
                                            <div key={key} className="studio-subcard rounded-xl p-4 space-y-2">
                                                <div className="flex items-center justify-between text-xs">
                                                    <span className="font-semibold text-zinc-200">{label}</span>
                                                    <span className="font-mono text-indigo-300">{dim.score}%</span>
                                                </div>
                                                <div className="h-1.5 rounded-full bg-zinc-800 overflow-hidden">
                                                    <div
                                                        className="h-full bg-indigo-500 rounded-full"
                                                        style={{ width: `${Math.min(100, Math.max(0, dim.score))}%` }}
                                                    />
                                                </div>
                                                <p className="text-[11px] text-zinc-400 leading-snug">{dim.note}</p>
                                            </div>
                                        );
                                    })}
                                </div>
                            )}

                            <div className="grid grid-cols-1 md:grid-cols-2 gap-4">
                                <div className="studio-subcard rounded-xl p-4">
                                    <h3 className="text-xs font-semibold uppercase tracking-wider text-emerald-400 mb-2.5">
                                        Key Strengths
                                    </h3>
                                    <ul className="space-y-1.5 text-xs sm:text-sm text-zinc-300 list-disc list-inside">
                                        {(evaluation.strengths || []).map((item, i) => (
                                            <li key={i}>{item}</li>
                                        ))}
                                    </ul>
                                </div>
                                <div className="studio-subcard rounded-xl p-4">
                                    <h3 className="text-xs font-semibold uppercase tracking-wider text-amber-400 mb-2.5">
                                        Areas to Improve
                                    </h3>
                                    <ul className="space-y-1.5 text-xs sm:text-sm text-zinc-300 list-disc list-inside">
                                        {(evaluation.improvements || []).map((item, i) => (
                                            <li key={i}>{item}</li>
                                        ))}
                                    </ul>
                                </div>
                            </div>
                        </div>
                    ) : (
                        <div className="p-4 rounded-xl studio-subcard text-sm text-zinc-400">
                            Waiting for interview transcript before generating evaluation...
                        </div>
                    )}
                </section>

                {/* Recording & Transcript Grid */}
                <div className="grid grid-cols-1 lg:grid-cols-12 gap-6">
                    {/* Video Recording */}
                    <section className="lg:col-span-6 studio-card rounded-2xl p-6 flex flex-col">
                        <div className="flex items-center justify-between mb-4">
                            <div className="flex items-center gap-2 text-sm font-semibold text-white">
                                <Video className="w-4 h-4 text-indigo-400" />
                                <span>Cloud Video Recording</span>
                            </div>
                            <button
                                type="button"
                                onClick={handleManualRefresh}
                                className="inline-flex items-center gap-1 text-xs text-zinc-400 hover:text-white"
                            >
                                <RefreshCw className={`w-3.5 h-3.5 ${loadingRecording ? 'animate-spin' : ''}`} /> Refresh
                            </button>
                        </div>

                        {recordingData?.recordingUrl ? (
                            <div className="space-y-4 flex-1 flex flex-col">
                                <video
                                    src={recordingData.recordingUrl}
                                    controls
                                    playsInline
                                    className="w-full rounded-xl bg-black border border-white/10 aspect-video"
                                />
                                <a
                                    href={recordingData.recordingUrl}
                                    target="_blank"
                                    rel="noopener noreferrer"
                                    className="inline-flex items-center justify-center gap-2 w-full py-2.5 rounded-xl bg-indigo-600 hover:bg-indigo-500 text-white text-sm font-semibold transition-colors"
                                >
                                    <Download className="w-4 h-4" /> Download MP4 Recording
                                </a>
                            </div>
                        ) : loadingRecording && !pollTimedOut ? (
                            <div className="flex-1 flex flex-col items-center justify-center py-12 text-center studio-subcard rounded-xl px-4">
                                <RefreshCw className="w-6 h-6 text-amber-400 animate-spin mb-3" />
                                <p className="text-sm font-medium text-zinc-200">Processing S3 video recording...</p>
                                <p className="text-xs text-zinc-400 mt-1">
                                    LiveKit Egress typically finalizes MP4 uploads within 30–90 seconds.
                                </p>
                            </div>
                        ) : (
                            <div className="flex-1 flex flex-col items-center justify-center py-12 text-center studio-subcard rounded-xl px-4">
                                <p className="text-sm font-medium text-zinc-300">Video recording not available yet</p>
                                <p className="text-xs text-zinc-500 mt-1">
                                    Click Refresh above after a moment, or use your Room ID to retrieve it later.
                                </p>
                            </div>
                        )}
                    </section>

                    {/* Transcript Viewer */}
                    <section className="lg:col-span-6 studio-card rounded-2xl p-6 flex flex-col">
                        <div className="flex items-center justify-between mb-4">
                            <div className="flex items-center gap-2 text-sm font-semibold text-white">
                                <FileText className="w-4 h-4 text-emerald-400" />
                                <span>Session Transcript</span>
                            </div>

                            {recordingData?.transcriptUrl ? (
                                <a
                                    href={recordingData.transcriptUrl}
                                    target="_blank"
                                    rel="noopener noreferrer"
                                    className="inline-flex items-center gap-1.5 px-3 py-1.5 rounded-lg bg-white/5 hover:bg-white/10 border border-white/10 text-xs font-medium text-zinc-200"
                                >
                                    <Download className="w-3.5 h-3.5" /> Download .txt
                                </a>
                            ) : (
                                transcriptText && (
                                    <button
                                        type="button"
                                        onClick={handleDownloadLocalTranscript}
                                        className="inline-flex items-center gap-1.5 px-3 py-1.5 rounded-lg bg-white/5 hover:bg-white/10 border border-white/10 text-xs font-medium text-zinc-200"
                                    >
                                        <Download className="w-3.5 h-3.5" /> Download .txt
                                    </button>
                                )
                            )}
                        </div>

                        {transcriptText ? (
                            <pre className="flex-1 max-h-[380px] overflow-y-auto custom-scrollbar studio-subcard rounded-xl p-4 text-xs text-zinc-300 whitespace-pre-wrap font-sans leading-relaxed">
                                {transcriptText}
                            </pre>
                        ) : (
                            <div className="flex-1 flex items-center justify-center py-12 text-center studio-subcard rounded-xl px-4 text-xs text-zinc-500">
                                Waiting for transcript upload from the interview session...
                            </div>
                        )}
                    </section>
                </div>
            </main>
        </div>
    );
};

export default PostInterview;
