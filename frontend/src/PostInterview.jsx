import React, { useCallback, useEffect, useMemo, useRef, useState } from 'react';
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
    Printer,
    RefreshCw,
    Search,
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
    'Strong Hire': 'bg-emerald-50 border-emerald-200 text-emerald-700',
    Hire: 'bg-teal-50 border-teal-200 text-teal-800',
    'Lean Hire': 'bg-amber-50 border-amber-200 text-amber-800',
    'Needs Improvement': 'bg-red-50 border-red-200 text-red-700',
};

function parseTranscriptTurns(text) {
    if (!text) return [];
    const blocks = text.split(/\n{2,}/);
    const turns = [];
    for (const block of blocks) {
        const trimmed = block.trim();
        if (
            !trimmed ||
            trimmed.startsWith('Interview Transcript') ||
            trimmed.startsWith('Candidate ID:') ||
            trimmed.startsWith('Egress ID:') ||
            trimmed.startsWith('Generated:') ||
            /^=+$/.test(trimmed)
        ) {
            continue;
        }
        if (trimmed.startsWith('INTERVIEWER:')) {
            turns.push({ speaker: 'bot', text: trimmed.replace(/^INTERVIEWER:\s*/, '') });
        } else if (trimmed.startsWith('CANDIDATE:')) {
            turns.push({ speaker: 'user', text: trimmed.replace(/^CANDIDATE:\s*/, '') });
        } else if (turns.length > 0) {
            turns[turns.length - 1].text += `\n${trimmed}`;
        }
    }
    return turns;
}

const PostInterview = () => {
    const { sessionId } = useParams();
    const API_BASE_URL = (import.meta.env.VITE_API_URL || '').replace(/\/$/, '');

    const [roomName, setRoomName] = useState('');
    const [sessionMeta, setSessionMeta] = useState({});
    const [recordingData, setRecordingData] = useState(null);
    const [transcriptText, setTranscriptText] = useState('');
    const [scratchpadNotes, setScratchpadNotes] = useState('');
    const [loadingRecording, setLoadingRecording] = useState(true);
    const [pollTimedOut, setPollTimedOut] = useState(false);

    const [evaluation, setEvaluation] = useState(null);
    const [evalLoading, setEvalLoading] = useState(false);
    const [evalError, setEvalError] = useState('');
    const [copied, setCopied] = useState(false);

    const [searchQuery, setSearchQuery] = useState('');
    const [speakerFilter, setSpeakerFilter] = useState('all');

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

        const notes = localStorage.getItem(`interview_notes_${sessionId}`);
        if (notes) setScratchpadNotes(notes);

        try {
            const rawMeta = localStorage.getItem(`interview_meta_${sessionId}`);
            if (rawMeta) setSessionMeta(JSON.parse(rawMeta));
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

        fetch(`${API_BASE_URL}/api/interview/end`, {
            method: 'POST',
            headers: { 'Content-Type': 'application/json' },
            body: JSON.stringify({ sessionId, roomName: targetRoom, transcript: localTranscriptArr }),
        }).catch((err) => console.error('Error ending session:', err));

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
                    if (data.session.roomName) setRoomName(data.session.roomName);
                }
                if (data.transcriptText) setTranscriptText(data.transcriptText);
                if (data.evaluation && !evaluation) {
                    setEvaluation(data.evaluation);
                    evalTriggeredRef.current = true;
                }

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

                if (data.transcriptUrl) setRecordingData(data);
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

    const parsedTurns = useMemo(() => parseTranscriptTurns(transcriptText), [transcriptText]);
    const filteredTurns = useMemo(() => {
        const q = searchQuery.trim().toLowerCase();
        return parsedTurns.filter((t) => {
            if (speakerFilter !== 'all' && t.speaker !== speakerFilter) return false;
            if (q && !t.text.toLowerCase().includes(q)) return false;
            return true;
        });
    }, [parsedTurns, speakerFilter, searchQuery]);

    const roleLabel = ROLE_LABELS[sessionMeta.jobRole] || 'Technical Interview';
    const score = Number(evaluation?.overallScore || 0);
    const circumference = 2 * Math.PI * 30;
    const strokeOffset = circumference - (Math.min(100, Math.max(0, score)) / 100) * circumference;

    return (
        <div className="min-h-screen flex flex-col">
            {/* Full-Width Top Header */}
            <header className="border-b border-slate-200/90 bg-white/90 backdrop-blur-md sticky top-0 z-20 no-print">
                <div className="w-full max-w-[1480px] mx-auto px-5 lg:px-8 py-3 flex flex-wrap items-center justify-between gap-3">
                    <div className="flex items-center gap-3">
                        <div className="w-9 h-9 rounded-xl bg-gradient-to-br from-teal-600 to-indigo-700 text-white flex items-center justify-center shadow-sm">
                            <CheckCircle2 className="w-4 h-4" />
                        </div>
                        <div>
                            <div className="font-display font-bold text-sm text-slate-900">VoiceEval Executive Report</div>
                            <div className="text-[11px] text-slate-500">
                                {sessionMeta.candidateName ? `${sessionMeta.candidateName} • ` : ''}
                                {roleLabel}
                                {sessionMeta.experienceLevel ? ` (${sessionMeta.experienceLevel})` : ''}
                            </div>
                        </div>
                    </div>

                    <div className="flex items-center gap-2.5">
                        <button
                            type="button"
                            onClick={() => window.print()}
                            className="inline-flex items-center gap-1.5 px-3.5 py-2 rounded-xl border border-slate-200 bg-white hover:bg-slate-50 text-xs font-semibold text-slate-700"
                        >
                            <Printer className="w-3.5 h-3.5" /> Save / Print PDF
                        </button>
                        <Link
                            to="/"
                            className="inline-flex items-center gap-1.5 px-4 py-2 rounded-xl bg-gradient-to-r from-teal-600 to-indigo-700 hover:from-teal-500 hover:to-indigo-600 text-xs font-semibold text-white shadow-sm"
                        >
                            <Home className="w-3.5 h-3.5" /> New Interview
                        </Link>
                    </div>
                </div>
            </header>

            <main className="flex-1 w-full max-w-[1480px] mx-auto px-5 lg:px-8 py-6 space-y-6">
                {/* Summary Header */}
                <div className="studio-card rounded-3xl p-5 lg:p-6 flex flex-col sm:flex-row sm:items-center justify-between gap-4">
                    <div>
                        <div className="text-[11px] uppercase tracking-wider text-slate-400 font-semibold">Candidate &amp; Session ID</div>
                        <div className="font-display font-bold text-xl text-slate-900 mt-0.5">
                            {sessionMeta.candidateName || 'Candidate'} — {roleLabel}
                        </div>
                        <code className="text-xs font-mono text-teal-700 mt-0.5 block break-all">{roomName || 'Loading...'}</code>
                    </div>
                    <button
                        type="button"
                        onClick={handleCopyRoomId}
                        className="no-print inline-flex items-center gap-2 px-4 py-2 rounded-xl bg-slate-100 hover:bg-slate-200 text-xs font-semibold text-slate-700 self-start sm:self-center"
                    >
                        {copied ? <Check className="w-3.5 h-3.5 text-emerald-600" /> : <Copy className="w-3.5 h-3.5" />}
                        {copied ? 'Copied!' : 'Copy Room ID'}
                    </button>
                </div>

                {/* Automated AI Evaluation Scorecard */}
                <section className="studio-card rounded-3xl p-6">
                    <div className="flex flex-wrap items-center justify-between gap-3 mb-5">
                        <div className="flex items-center gap-2.5">
                            <Sparkles className="w-5 h-5 text-teal-600" />
                            <h2 className="font-display text-lg font-bold text-slate-900">AI Hiring Scorecard</h2>
                        </div>
                        {transcriptText && (
                            <button
                                type="button"
                                disabled={evalLoading}
                                onClick={() => triggerEvaluation(roomName, null, true)}
                                className="no-print inline-flex items-center gap-1.5 px-3.5 py-1.5 rounded-xl border border-slate-200 bg-white hover:bg-slate-50 text-xs font-semibold text-slate-700 disabled:opacity-50"
                            >
                                <RefreshCw className={`w-3.5 h-3.5 ${evalLoading ? 'animate-spin' : ''}`} />
                                {evaluation ? 'Re-evaluate' : 'Generate Scorecard'}
                            </button>
                        )}
                    </div>

                    {evalLoading ? (
                        <div className="flex items-center gap-3 py-8 justify-center text-sm text-slate-500">
                            <Loader2 className="w-5 h-5 animate-spin text-teal-600" />
                            <span>Analyzing interview responses and building structured scorecard...</span>
                        </div>
                    ) : evalError ? (
                        <div className="flex items-center gap-2.5 p-4 rounded-xl bg-red-50 border border-red-200 text-sm text-red-700">
                            <AlertCircle className="w-4 h-4 shrink-0" />
                            <span>{evalError}</span>
                        </div>
                    ) : evaluation?.insufficientData ? (
                        <div className="p-4 rounded-xl studio-subcard text-sm text-slate-600">{evaluation.summary}</div>
                    ) : evaluation ? (
                        <div className="space-y-6">
                            <div className="grid grid-cols-1 md:grid-cols-12 gap-5 items-center">
                                <div className="md:col-span-4 studio-subcard rounded-2xl p-5 flex items-center gap-4">
                                    <div className="relative w-20 h-20 flex items-center justify-center shrink-0">
                                        <svg className="w-20 h-20 -rotate-90" viewBox="0 0 72 72">
                                            <circle cx="36" cy="36" r="30" stroke="#e2e8f0" strokeWidth="6" fill="none" />
                                            <circle
                                                cx="36"
                                                cy="36"
                                                r="30"
                                                stroke="#0f766e"
                                                strokeWidth="6"
                                                strokeLinecap="round"
                                                fill="none"
                                                strokeDasharray={circumference}
                                                strokeDashoffset={strokeOffset}
                                            />
                                        </svg>
                                        <div className="absolute inset-0 flex flex-col items-center justify-center">
                                            <span className="font-display text-xl font-bold text-slate-900">{evaluation.overallScore}</span>
                                        </div>
                                    </div>
                                    <div>
                                        <span
                                            className={`inline-flex items-center gap-1.5 px-2.5 py-1 rounded-full text-xs font-semibold border ${
                                                RECOMMENDATION_STYLES[evaluation.recommendation] ||
                                                'bg-slate-100 border-slate-200 text-slate-700'
                                            }`}
                                        >
                                            <Award className="w-3.5 h-3.5" /> {evaluation.recommendation}
                                        </span>
                                        <div className="text-[11px] text-slate-500 mt-1.5">Overall Assessment</div>
                                    </div>
                                </div>

                                <div className="md:col-span-8 text-sm text-slate-700 leading-relaxed">{evaluation.summary}</div>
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
                                            <div key={key} className="studio-subcard rounded-2xl p-4 space-y-2">
                                                <div className="flex items-center justify-between text-xs">
                                                    <span className="font-semibold text-slate-800">{label}</span>
                                                    <span className="font-mono font-semibold text-teal-700">{dim.score}%</span>
                                                </div>
                                                <div className="h-1.5 rounded-full bg-slate-200 overflow-hidden">
                                                    <div
                                                        className="h-full bg-teal-600 rounded-full"
                                                        style={{ width: `${Math.min(100, Math.max(0, dim.score))}%` }}
                                                    />
                                                </div>
                                                <p className="text-[11px] text-slate-600 leading-snug">{dim.note}</p>
                                            </div>
                                        );
                                    })}
                                </div>
                            )}

                            <div className="grid grid-cols-1 md:grid-cols-2 gap-4">
                                <div className="rounded-2xl p-4 bg-emerald-50/70 border border-emerald-200">
                                    <h3 className="text-xs font-bold uppercase tracking-wider text-emerald-800 mb-2">Key Strengths</h3>
                                    <ul className="space-y-1.5 text-xs sm:text-sm text-slate-700 list-disc list-inside">
                                        {(evaluation.strengths || []).map((item, i) => (
                                            <li key={i}>{item}</li>
                                        ))}
                                    </ul>
                                </div>
                                <div className="rounded-2xl p-4 bg-amber-50/70 border border-amber-200">
                                    <h3 className="text-xs font-bold uppercase tracking-wider text-amber-800 mb-2">Areas to Improve</h3>
                                    <ul className="space-y-1.5 text-xs sm:text-sm text-slate-700 list-disc list-inside">
                                        {(evaluation.improvements || []).map((item, i) => (
                                            <li key={i}>{item}</li>
                                        ))}
                                    </ul>
                                </div>
                            </div>
                        </div>
                    ) : (
                        <div className="p-4 rounded-xl studio-subcard text-sm text-slate-500">
                            Waiting for conversation transcript to generate the AI evaluation...
                        </div>
                    )}
                </section>

                {/* Full-Width Video Theater + Transcript Explorer */}
                <div className="grid grid-cols-1 lg:grid-cols-12 gap-6">
                    <section className="lg:col-span-6 studio-card rounded-3xl p-6 flex flex-col space-y-4">
                        <div className="flex items-center justify-between">
                            <div className="flex items-center gap-2 text-sm font-bold text-slate-900">
                                <Video className="w-4 h-4 text-teal-700" />
                                <span>Cloud Video Recording</span>
                            </div>
                            <button
                                type="button"
                                onClick={handleManualRefresh}
                                className="no-print inline-flex items-center gap-1 text-xs font-medium text-slate-500 hover:text-slate-900"
                            >
                                <RefreshCw className={`w-3.5 h-3.5 ${loadingRecording ? 'animate-spin' : ''}`} /> Refresh
                            </button>
                        </div>

                        {recordingData?.recordingUrl ? (
                            <div className="space-y-3 flex-1 flex flex-col">
                                <video
                                    src={recordingData.recordingUrl}
                                    controls
                                    playsInline
                                    className="w-full rounded-2xl bg-slate-900 border border-slate-200 aspect-video"
                                />
                                <a
                                    href={recordingData.recordingUrl}
                                    target="_blank"
                                    rel="noopener noreferrer"
                                    className="no-print inline-flex items-center justify-center gap-2 w-full py-2.5 rounded-xl bg-gradient-to-r from-teal-600 to-indigo-700 hover:from-teal-500 hover:to-indigo-600 text-white text-sm font-semibold"
                                >
                                    <Download className="w-4 h-4" /> Download MP4
                                </a>
                            </div>
                        ) : loadingRecording && !pollTimedOut ? (
                            <div className="flex-1 flex flex-col items-center justify-center py-12 text-center studio-subcard rounded-2xl px-4">
                                <RefreshCw className="w-6 h-6 text-amber-500 animate-spin mb-3" />
                                <p className="text-sm font-semibold text-slate-800">Finalizing S3 Video...</p>
                                <p className="text-xs text-slate-500 mt-1">LiveKit Egress uploads typically finish in 30–90 seconds.</p>
                            </div>
                        ) : (
                            <div className="flex-1 flex flex-col items-center justify-center py-12 text-center studio-subcard rounded-2xl px-4">
                                <p className="text-sm font-semibold text-slate-700">Video not ready yet</p>
                                <p className="text-xs text-slate-500 mt-1">Click Refresh in a moment or retrieve using your Room ID.</p>
                            </div>
                        )}

                        {scratchpadNotes.trim() && (
                            <div className="pt-3 border-t border-slate-100">
                                <div className="text-xs font-bold uppercase tracking-wider text-slate-500 mb-2">Your Scratchpad Notes</div>
                                <pre className="studio-subcard rounded-xl p-3 text-xs text-slate-700 whitespace-pre-wrap font-sans">
                                    {scratchpadNotes}
                                </pre>
                            </div>
                        )}
                    </section>

                    <section className="lg:col-span-6 studio-card rounded-3xl p-6 flex flex-col">
                        <div className="flex flex-wrap items-center justify-between gap-3 mb-4">
                            <div className="flex items-center gap-2 text-sm font-bold text-slate-900">
                                <FileText className="w-4 h-4 text-indigo-700" />
                                <span>Interactive Transcript</span>
                            </div>

                            {recordingData?.transcriptUrl ? (
                                <a
                                    href={recordingData.transcriptUrl}
                                    target="_blank"
                                    rel="noopener noreferrer"
                                    className="no-print inline-flex items-center gap-1.5 px-3 py-1.5 rounded-lg border border-slate-200 bg-white hover:bg-slate-50 text-xs font-semibold text-slate-700"
                                >
                                    <Download className="w-3.5 h-3.5" /> Download .txt
                                </a>
                            ) : (
                                transcriptText && (
                                    <button
                                        type="button"
                                        onClick={handleDownloadLocalTranscript}
                                        className="no-print inline-flex items-center gap-1.5 px-3 py-1.5 rounded-lg border border-slate-200 bg-white hover:bg-slate-50 text-xs font-semibold text-slate-700"
                                    >
                                        <Download className="w-3.5 h-3.5" /> Download .txt
                                    </button>
                                )
                            )}
                        </div>

                        {parsedTurns.length > 0 && (
                            <div className="no-print flex flex-wrap items-center gap-2.5 mb-4">
                                <div className="relative flex-1 min-w-[180px]">
                                    <Search className="w-3.5 h-3.5 text-slate-400 absolute left-3 top-1/2 -translate-y-1/2" />
                                    <input
                                        type="text"
                                        value={searchQuery}
                                        onChange={(e) => setSearchQuery(e.target.value)}
                                        placeholder="Search Q&A transcript..."
                                        className="w-full bg-slate-50 border border-slate-200 rounded-xl pl-8 pr-3 py-1.5 text-xs text-slate-800 placeholder:text-slate-400 focus:outline-none focus:border-teal-600 focus:bg-white"
                                    />
                                </div>
                                <div className="flex items-center gap-1 bg-slate-100 p-1 rounded-xl">
                                    {[
                                        { id: 'all', label: 'All' },
                                        { id: 'bot', label: 'AI' },
                                        { id: 'user', label: 'You' },
                                    ].map((f) => (
                                        <button
                                            key={f.id}
                                            type="button"
                                            onClick={() => setSpeakerFilter(f.id)}
                                            className={`px-2.5 py-1 rounded-lg text-[11px] font-semibold transition-all ${
                                                speakerFilter === f.id ? 'bg-white text-teal-700 shadow-sm' : 'text-slate-600'
                                            }`}
                                        >
                                            {f.label}
                                        </button>
                                    ))}
                                </div>
                            </div>
                        )}

                        {parsedTurns.length > 0 ? (
                            <div className="flex-1 max-h-[440px] overflow-y-auto custom-scrollbar space-y-2.5 pr-1">
                                {filteredTurns.length === 0 ? (
                                    <div className="py-10 text-center text-xs text-slate-400">No matching turns found.</div>
                                ) : (
                                    filteredTurns.map((t, i) => (
                                        <div
                                            key={i}
                                            className={`p-3 rounded-2xl border text-xs sm:text-sm leading-relaxed ${
                                                t.speaker === 'user'
                                                    ? 'bg-indigo-50/70 border-indigo-200 text-slate-900'
                                                    : 'bg-teal-50/50 border-teal-200/80 text-slate-800'
                                            }`}
                                        >
                                            <span
                                                className={`text-[10px] font-bold uppercase tracking-wider block mb-1 ${
                                                    t.speaker === 'user' ? 'text-indigo-700' : 'text-teal-700'
                                                }`}
                                            >
                                                {t.speaker === 'user' ? 'Candidate' : 'AI Interviewer'}
                                            </span>
                                            {t.text}
                                        </div>
                                    ))
                                )}
                            </div>
                        ) : transcriptText ? (
                            <pre className="flex-1 max-h-[440px] overflow-y-auto custom-scrollbar studio-subcard rounded-2xl p-4 text-xs text-slate-700 whitespace-pre-wrap font-sans leading-relaxed">
                                {transcriptText}
                            </pre>
                        ) : (
                            <div className="flex-1 flex items-center justify-center py-12 text-center studio-subcard rounded-2xl px-4 text-xs text-slate-500">
                                Waiting for transcript from your interview session...
                            </div>
                        )}
                    </section>
                </div>
            </main>
        </div>
    );
};

export default PostInterview;
