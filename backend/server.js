import express from 'express';
import cors from 'cors';
import dotenv from 'dotenv';
import fs from 'fs';
import path from 'path';
import { fileURLToPath } from 'url';
import { AccessToken } from 'livekit-server-sdk';
import AWS from 'aws-sdk';
import { v4 as uuidv4 } from 'uuid';

const __filename = fileURLToPath(import.meta.url);
const __dirname = path.dirname(__filename);

dotenv.config({ path: path.join(__dirname, '../.env') });
dotenv.config({ path: path.join(__dirname, '.env') });

const cleanEnv = (v) => (v ? String(v).trim().replace(/^['"]|['"]$/g, '') : '');

const app = express();
const PORT = process.env.PORT || 3001;

// Render/most PaaS/Nginx hosts sit behind a reverse proxy — trust X-Forwarded-For
// so req.ip reflects the real client instead of the proxy.
app.set('trust proxy', 1);

// FRONTEND_URL may be a single origin or a comma-separated list.
const allowedOrigins = (process.env.FRONTEND_URL || 'http://localhost:5173')
    .split(',')
    .map((o) => o.trim().replace(/\/$/, ''))
    .filter(Boolean);

const corsOptions = {
    origin(origin, callback) {
        if (!origin) return callback(null, true);
        return callback(null, allowedOrigins.includes(origin.replace(/\/$/, '')));
    },
    credentials: true,
};

app.use(cors(corsOptions));
app.options('*', cors(corsOptions));
app.use(express.json({ limit: '1mb' }));

// LiveKit Configuration
const LIVEKIT_URL = cleanEnv(process.env.LIVEKIT_URL);
const LIVEKIT_API_KEY = cleanEnv(process.env.LIVEKIT_API_KEY);
const LIVEKIT_API_SECRET = cleanEnv(process.env.LIVEKIT_API_SECRET);
const GEMINI_API_KEY = cleanEnv(process.env.GOOGLE_API_KEY || process.env.GOOGLE_GENAI_API_KEY || process.env.GEMINI_API_KEY);

if (!LIVEKIT_API_KEY || !LIVEKIT_API_SECRET || !LIVEKIT_URL) {
    console.error('❌ Missing LiveKit credentials in .env');
    process.exit(1);
}

// AWS S3 Configuration (supports both AWS_* and S3_* env names)
const awsAccessKey = cleanEnv(process.env.AWS_ACCESS_KEY || process.env.S3_ACCESS_KEY);
const awsSecretKey = cleanEnv(process.env.AWS_SECRET_KEY || process.env.S3_SECRET_KEY);
const awsRegion = cleanEnv(process.env.AWS_REGION || process.env.S3_REGION) || 'us-east-1';
const awsBucket = cleanEnv(process.env.AWS_BUCKET || process.env.S3_BUCKET);
const s3Configured = Boolean(awsAccessKey && awsSecretKey && awsBucket);

const s3 = s3Configured
    ? new AWS.S3({
          accessKeyId: awsAccessKey,
          secretAccessKey: awsSecretKey,
          region: awsRegion,
          endpoint: `https://s3.${awsRegion}.amazonaws.com`,
          s3ForcePathStyle: false,
      })
    : null;

// Lightweight file-backed session store so session metadata & evaluations survive restarts.
const SESSIONS_FILE = path.join(__dirname, 'sessions.json');
const interviewSessions = new Map();

function loadSessionsFromDisk() {
    try {
        if (!fs.existsSync(SESSIONS_FILE)) return;
        const raw = fs.readFileSync(SESSIONS_FILE, 'utf8');
        const parsed = JSON.parse(raw);
        if (Array.isArray(parsed)) {
            for (const s of parsed) {
                if (s?.sessionId) interviewSessions.set(s.sessionId, s);
                if (s?.roomName) interviewSessions.set(s.roomName, s);
            }
        }
    } catch (err) {
        console.warn('Could not load sessions.json:', err.message);
    }
}

function persistSessionsToDisk() {
    try {
        const seen = new Set();
        const list = [];
        for (const s of interviewSessions.values()) {
            if (s?.sessionId && !seen.has(s.sessionId)) {
                seen.add(s.sessionId);
                list.push(s);
            }
        }
        // Keep last 200 sessions to bound file size
        const trimmed = list.slice(-200);
        fs.writeFileSync(SESSIONS_FILE, JSON.stringify(trimmed, null, 2));
    } catch (err) {
        console.warn('Could not persist sessions.json:', err.message);
    }
}

loadSessionsFromDisk();

function parseCandidateIdFromRoom(roomName) {
    if (!roomName || typeof roomName !== 'string') return null;
    const match = roomName.match(/^interview_(.+)_\d{10,}$/);
    return match ? match[1] : null;
}

function formatTranscriptList(transcriptArray) {
    if (!Array.isArray(transcriptArray) || transcriptArray.length === 0) return '';
    return transcriptArray
        .map((t) => {
            const label = t.speaker === 'user' ? 'CANDIDATE' : 'INTERVIEWER';
            return `${label}: ${String(t.text || '').trim()}`;
        })
        .filter((line) => line.length > 12)
        .join('\n\n');
}

// Per-IP rate limit for session creation (cost guardrail for public demos)
const RATE_LIMIT_MAX = Number(process.env.START_RATE_LIMIT_MAX || 20);
const RATE_LIMIT_WINDOW_MS = Number(process.env.START_RATE_LIMIT_WINDOW_MS || 60 * 60 * 1000);
const startRequestLog = new Map();

function isRateLimited(ip) {
    const now = Date.now();
    const timestamps = (startRequestLog.get(ip) || []).filter((t) => now - t < RATE_LIMIT_WINDOW_MS);
    timestamps.push(now);
    startRequestLog.set(ip, timestamps);
    return timestamps.length > RATE_LIMIT_MAX;
}

const VALID_LEVELS = new Set(['junior', 'mid', 'senior']);
const VALID_DURATIONS = new Set([5, 15, 30]);

/**
 * POST /api/interview/start
 * Creates a new interview session and returns room details + LiveKit token
 */
app.post('/api/interview/start', async (req, res) => {
    try {
        if (isRateLimited(req.ip)) {
            return res.status(429).json({
                error: 'Too many interviews started recently from this network. Please wait a bit and try again.',
            });
        }

        const { candidateName, jobRole, experienceLevel, interviewDuration, focusArea } = req.body || {};
        const trimmedName = typeof candidateName === 'string' ? candidateName.trim().slice(0, 80) : '';

        if (!trimmedName) {
            return res.status(400).json({ error: 'Candidate name is required' });
        }

        const safeRole = typeof jobRole === 'string' && jobRole.trim() ? jobRole.trim() : 'software_engineer';
        const safeLevel = VALID_LEVELS.has(experienceLevel) ? experienceLevel : 'mid';
        const parsedDuration = Number(interviewDuration);
        const safeDuration = VALID_DURATIONS.has(parsedDuration) ? parsedDuration : 15;
        const safeFocus = typeof focusArea === 'string' ? focusArea.trim().slice(0, 240) : '';

        const sessionId = uuidv4();
        const candidateId =
            trimmedName
                .toLowerCase()
                .replace(/\s+/g, '_')
                .replace(/[^a-z0-9_-]/g, '') || 'candidate';
        const roomName = `interview_${candidateId}_${Date.now()}`;
        const timestamp = new Date().toISOString();

        const at = new AccessToken(LIVEKIT_API_KEY, LIVEKIT_API_SECRET, {
            identity: candidateId,
            name: trimmedName,
            metadata: JSON.stringify({
                candidate_id: candidateId,
                candidate_name: trimmedName,
                job_role: safeRole,
                experience_level: safeLevel,
                interview_duration: safeDuration,
                focus_area: safeFocus,
                session_id: sessionId,
            }),
        });

        at.addGrant({
            roomJoin: true,
            room: roomName,
            canPublish: true,
            canSubscribe: true,
            canPublishData: true,
        });

        const token = await at.toJwt();

        const sessionData = {
            sessionId,
            roomName,
            candidateId,
            candidateName: trimmedName,
            jobRole: safeRole,
            experienceLevel: safeLevel,
            interviewDuration: safeDuration,
            focusArea: safeFocus,
            startTime: timestamp,
            endTime: null,
            status: 'active',
            recordingKey: null,
            egressId: null,
            clientTranscriptText: null,
            evaluation: null,
        };

        interviewSessions.set(sessionId, sessionData);
        interviewSessions.set(roomName, sessionData);
        persistSessionsToDisk();

        console.log(`✅ Created interview session: ${sessionId} | Room: ${roomName} | Role: ${safeRole} (${safeLevel}, ${safeDuration}m)`);

        res.json({
            success: true,
            sessionId,
            roomName,
            token,
            url: LIVEKIT_URL,
            candidateId,
            candidateName: trimmedName,
            jobRole: safeRole,
            experienceLevel: safeLevel,
            interviewDuration: safeDuration,
            message: 'Interview session created successfully',
        });
    } catch (error) {
        console.error('Error creating interview session:', error);
        res.status(500).json({
            error: 'Failed to create interview session',
            details: error.message,
        });
    }
});

/**
 * POST /api/interview/end
 * Marks an interview as ended and optionally caches client transcript snapshot
 */
app.post('/api/interview/end', async (req, res) => {
    try {
        const { sessionId, roomName, transcript } = req.body || {};
        const session = interviewSessions.get(sessionId) || interviewSessions.get(roomName);
        const formattedBackup = formatTranscriptList(transcript);

        if (!session) {
            return res.json({
                success: true,
                sessionId: sessionId || null,
                roomName: roomName || null,
                message: 'Interview marked as ended.',
            });
        }

        session.status = 'completed';
        session.endTime = session.endTime || new Date().toISOString();
        if (formattedBackup && !session.clientTranscriptText) {
            session.clientTranscriptText = formattedBackup;
        }
        persistSessionsToDisk();

        console.log(`✅ Interview ended: ${session.sessionId}`);

        res.json({
            success: true,
            sessionId: session.sessionId,
            roomName: session.roomName,
            message: 'Interview ended successfully. Recording will be available shortly.',
        });
    } catch (error) {
        console.error('Error ending interview:', error);
        res.status(500).json({
            error: 'Failed to end interview',
            details: error.message,
        });
    }
});

/**
 * GET /api/interview/:sessionId
 * Get interview session details
 */
app.get('/api/interview/:sessionId', async (req, res) => {
    try {
        const { sessionId } = req.params;
        const session = interviewSessions.get(sessionId);

        if (!session) {
            return res.status(404).json({ error: 'Session not found' });
        }

        res.json({
            success: true,
            session: {
                sessionId: session.sessionId,
                roomName: session.roomName,
                candidateId: session.candidateId,
                candidateName: session.candidateName,
                jobRole: session.jobRole,
                experienceLevel: session.experienceLevel,
                interviewDuration: session.interviewDuration,
                focusArea: session.focusArea,
                startTime: session.startTime,
                endTime: session.endTime,
                status: session.status,
                evaluation: session.evaluation || null,
            },
        });
    } catch (error) {
        console.error('Error fetching session:', error);
        res.status(500).json({
            error: 'Failed to fetch session',
            details: error.message,
        });
    }
});

async function fetchS3Artifacts(candidateId, session) {
    if (!s3 || !candidateId) {
        return {
            recordingUrl: null,
            transcriptUrl: null,
            transcriptText: session?.clientTranscriptText || null,
            recordingKey: null,
        };
    }

    const prefix = `ai_interview/${candidateId}/`;
    const s3Data = await s3.listObjectsV2({ Bucket: awsBucket, Prefix: prefix }).promise();
    const contents = s3Data.Contents || [];

    // Filter artifacts created on or after the session start time (with 10s tolerance) when known
    const startMs = session?.startTime ? new Date(session.startTime).getTime() - 10_000 : 0;
    const recentFirst = (ext) =>
        contents
            .filter((file) => file.Key.endsWith(ext) && (!startMs || new Date(file.LastModified).getTime() >= startMs))
            .sort((a, b) => new Date(b.LastModified) - new Date(a.LastModified));

    const mp4Files = recentFirst('.mp4');
    const txtFiles = recentFirst('_transcript.txt');

    const recordingKey = mp4Files[0]?.Key || null;
    const recordingUrl = recordingKey
        ? s3.getSignedUrl('getObject', { Bucket: awsBucket, Key: recordingKey, Expires: 3600 })
        : null;

    const preferredTxtKey = recordingKey ? recordingKey.replace('.mp4', '_transcript.txt') : null;
    const matchedTxt = (preferredTxtKey && contents.find((f) => f.Key === preferredTxtKey)?.Key) || txtFiles[0]?.Key || null;

    let transcriptUrl = null;
    let transcriptText = session?.clientTranscriptText || null;

    if (matchedTxt) {
        transcriptUrl = s3.getSignedUrl('getObject', { Bucket: awsBucket, Key: matchedTxt, Expires: 3600 });
        try {
            const obj = await s3.getObject({ Bucket: awsBucket, Key: matchedTxt }).promise();
            const body = obj.Body?.toString('utf8')?.trim();
            if (body) transcriptText = body;
        } catch (err) {
            console.warn('Could not read S3 transcript object:', err.message);
        }
    }

    return { recordingUrl, transcriptUrl, transcriptText, recordingKey };
}

/**
 * GET /api/recording/:roomName
 * Get recording URL, transcript URL, and inline transcript text for a room
 */
app.get('/api/recording/:roomName', async (req, res) => {
    try {
        const { roomName } = req.params;
        const session = interviewSessions.get(roomName);
        const candidateId = session?.candidateId || parseCandidateIdFromRoom(roomName);

        if (!candidateId) {
            return res.status(404).json({ error: 'Session not found' });
        }

        const { recordingUrl, transcriptUrl, transcriptText, recordingKey } = await fetchS3Artifacts(candidateId, session);

        const recordingStatus = recordingUrl ? 'available' : s3Configured ? 'processing' : 'unavailable';
        const status = recordingUrl
            ? 'available'
            : transcriptUrl || transcriptText
              ? 'transcript_ready'
              : s3Configured
                ? 'processing'
                : 'unavailable';

        res.json({
            success: true,
            status,
            recordingStatus,
            recordingUrl,
            transcriptUrl,
            transcriptText,
            recordingKey,
            evaluation: session?.evaluation || null,
            session: session
                ? {
                      sessionId: session.sessionId,
                      roomName: session.roomName,
                      candidateName: session.candidateName,
                      jobRole: session.jobRole,
                      experienceLevel: session.experienceLevel,
                      interviewDuration: session.interviewDuration,
                      startTime: session.startTime,
                      endTime: session.endTime,
                  }
                : null,
            message: recordingUrl
                ? 'Recording is ready'
                : transcriptText
                  ? 'Transcript is ready while video finishes processing'
                  : 'Recording is still processing',
        });
    } catch (error) {
        console.error('Error fetching recording:', error);
        res.status(500).json({
            error: 'Failed to fetch recording',
            details: error.message,
        });
    }
});

/**
 * POST /api/interview/:roomName/evaluate
 * Generates an automated structured AI scorecard from the interview transcript using Gemini
 */
app.post('/api/interview/:roomName/evaluate', async (req, res) => {
    try {
        const { roomName } = req.params;
        const { transcript: clientTranscript, force } = req.body || {};
        const session = interviewSessions.get(roomName);

        if (session?.evaluation && !force) {
            return res.json({ success: true, evaluation: session.evaluation, cached: true });
        }

        const candidateId = session?.candidateId || parseCandidateIdFromRoom(roomName);
        let transcriptText = formatTranscriptList(clientTranscript) || session?.clientTranscriptText || '';

        if (!transcriptText && candidateId && s3) {
            const artifacts = await fetchS3Artifacts(candidateId, session);
            transcriptText = artifacts.transcriptText || '';
        }

        if (!transcriptText || transcriptText.trim().length < 40) {
            return res.json({
                success: true,
                evaluation: {
                    insufficientData: true,
                    summary: 'Not enough conversation was captured to generate a meaningful evaluation report.',
                },
            });
        }

        if (!GEMINI_API_KEY) {
            return res.status(503).json({ error: 'Gemini API key is not configured on the backend' });
        }

        const roleLabel = (session?.jobRole || 'software_engineer').replace(/_/g, ' ');
        const levelLabel = session?.experienceLevel || 'mid';

        const prompt = `You are a senior technical hiring bar-raiser reviewing an AI-conducted interview transcript.
Role: ${roleLabel}
Target Level: ${levelLabel}

Evaluate strictly based on the candidate's actual responses in the transcript below. If the transcript is short or answers are brief, score fairly and note what was missing rather than inventing details.

Return ONLY valid JSON with this exact shape:
{
  "overallScore": <integer 0-100>,
  "recommendation": "<Strong Hire | Hire | Lean Hire | Needs Improvement>",
  "summary": "<2-3 concise sentences summarizing performance>",
  "dimensions": {
    "technicalDepth": { "score": <integer 0-100>, "note": "<1 concise sentence>" },
    "communication": { "score": <integer 0-100>, "note": "<1 concise sentence>" },
    "problemSolving": { "score": <integer 0-100>, "note": "<1 concise sentence>" },
    "roleFit": { "score": <integer 0-100>, "note": "<1 concise sentence>" }
  },
  "strengths": ["<bullet 1>", "<bullet 2>", "<bullet 3>"],
  "improvements": ["<bullet 1>", "<bullet 2>", "<bullet 3>"]
}

Transcript:
${transcriptText.slice(0, 24000)}`;

        const geminiRes = await fetch(
            `https://generativelanguage.googleapis.com/v1beta/models/gemini-2.5-flash:generateContent?key=${encodeURIComponent(GEMINI_API_KEY)}`,
            {
                method: 'POST',
                headers: { 'Content-Type': 'application/json' },
                body: JSON.stringify({
                    contents: [{ parts: [{ text: prompt }] }],
                    generationConfig: {
                        temperature: 0.2,
                        responseMimeType: 'application/json',
                    },
                }),
            }
        );

        if (!geminiRes.ok) {
            const errBody = await geminiRes.text();
            throw new Error(`Gemini API returned ${geminiRes.status}: ${errBody.slice(0, 200)}`);
        }

        const geminiJson = await geminiRes.json();
        const rawText = geminiJson?.candidates?.[0]?.content?.parts?.[0]?.text || '';
        const cleanedJson = rawText.replace(/^```json\s*/i, '').replace(/```$/i, '').trim();
        const evaluation = JSON.parse(cleanedJson);
        evaluation.generatedAt = new Date().toISOString();

        if (session) {
            session.evaluation = evaluation;
            persistSessionsToDisk();
        }

        res.json({ success: true, evaluation });
    } catch (error) {
        console.error('Error generating evaluation:', error);
        res.status(500).json({
            error: 'Failed to generate AI evaluation',
            details: error.message,
        });
    }
});

/**
 * GET /api/recordings/list
 * List all recordings (gated behind ADMIN_KEY)
 */
app.get('/api/recordings/list', async (req, res) => {
    if (!process.env.ADMIN_KEY || req.query.key !== process.env.ADMIN_KEY) {
        return res.status(404).json({ error: 'Not found' });
    }
    if (!s3) {
        return res.status(503).json({ error: 'S3 storage is not configured' });
    }
    try {
        const s3Data = await s3.listObjectsV2({ Bucket: awsBucket, Prefix: 'ai_interview/' }).promise();

        const recordings = (s3Data.Contents || [])
            .filter((file) => file.Key.endsWith('.mp4'))
            .map((file) => ({
                key: file.Key,
                size: file.Size,
                lastModified: file.LastModified,
                candidateId: file.Key.split('/')[1],
            }))
            .sort((a, b) => b.lastModified - a.lastModified);

        res.json({
            success: true,
            recordings,
            count: recordings.length,
        });
    } catch (error) {
        console.error('Error listing recordings:', error);
        res.status(500).json({
            error: 'Failed to list recordings',
            details: error.message,
        });
    }
});

/**
 * Health check endpoint
 */
app.get('/health', (req, res) => {
    res.json({
        status: 'healthy',
        timestamp: new Date().toISOString(),
        livekit: !!LIVEKIT_API_KEY,
        s3: s3Configured,
        gemini: !!GEMINI_API_KEY,
    });
});

app.listen(PORT, () => {
    console.log(`
╔═══════════════════════════════════════════════════════════╗
║   🚀 AI Interview System - Backend API                   ║
║   Port: ${PORT}                                          ║
║   LiveKit: Connected                                      ║
║   S3 Storage: ${s3Configured ? 'Configured' : 'Not configured'}                                  ║
║   Gemini Eval: ${GEMINI_API_KEY ? 'Configured' : 'Not configured'}                                 ║
╚═══════════════════════════════════════════════════════════╝
    `);
});

export default app;
