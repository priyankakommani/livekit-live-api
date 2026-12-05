import { EgressClient, S3Upload, EncodedFileOutput, EncodedFileType } from 'livekit-server-sdk';

const cleanEnv = (v) => (v ? String(v).trim().replace(/^['"]|['"]$/g, '') : '');

export class CloudRecordingManager {
    constructor() {
        this.egressId = null;
        this.candidateId = null;

        this.egressClient = new EgressClient(
            cleanEnv(process.env.LIVEKIT_URL),
            cleanEnv(process.env.LIVEKIT_API_KEY),
            cleanEnv(process.env.LIVEKIT_API_SECRET)
        );

        console.log("Cloud recording manager initialized");
    }

    /**
     * Start cloud recording for the entire room.
     */
    async startRecording(roomName, candidateId, filename) {
        this.candidateId = candidateId;

        console.log("=".repeat(60));
        console.log(`STARTING CLOUD RECORDING FOR ROOM: ${roomName}`);
        console.log("=".repeat(60));

        try {
            const accessKey = cleanEnv(process.env.S3_ACCESS_KEY || process.env.AWS_ACCESS_KEY);
            const secretKey = cleanEnv(process.env.S3_SECRET_KEY || process.env.AWS_SECRET_KEY);
            const bucket = cleanEnv(process.env.S3_BUCKET || process.env.AWS_BUCKET);
            const region = cleanEnv(process.env.S3_REGION || process.env.AWS_REGION) || "us-east-1";

            let s3Upload = null;
            if (accessKey && secretKey && bucket) {
                s3Upload = new S3Upload({
                    accessKey,
                    secret: secretKey,
                    region,
                    bucket,
                });
            }

            const basePath = `ai_interview/${candidateId}/${filename}.mp4`;

            const fileOutput = new EncodedFileOutput({
                fileType: EncodedFileType.MP4,
                filepath: basePath,
                ...(s3Upload && { output: { case: 's3', value: s3Upload } })
            });

            const egress = await this.egressClient.startRoomCompositeEgress(
                roomName,
                fileOutput,
                { layout: "grid" }
            );

            this.egressId = egress.egressId;

            console.log(`✓ Cloud recording started successfully`);
            console.log(`  Egress ID: ${this.egressId}`);
            console.log(`  Room: ${roomName}`);
            console.log(`  S3 path: s3://${bucket || 'default'}/${basePath}`);
            console.log("=".repeat(60));

            return egress;

        } catch (error) {
            console.error(`Failed to start cloud recording:`, error);
            throw error;
        }
    }

    /**
     * Stop the cloud recording
     */
    async stopRecording() {
        if (!this.egressId) {
            console.warn("No active recording to stop");
            return null;
        }

        console.log("=".repeat(60));
        console.log("STOPPING CLOUD RECORDING");
        console.log("=".repeat(60));

        try {
            const egress = await this.egressClient.stopEgress(this.egressId);

            console.log(`✓ Cloud recording stopped successfully`);
            console.log(`  Egress ID: ${this.egressId}`);
            console.log(`  Status: ${egress.status}`);

            const bucket = cleanEnv(process.env.S3_BUCKET || process.env.AWS_BUCKET);
            console.log("=".repeat(60));
            console.log("📥 TO VERIFY YOUR RECORDING:");
            console.log("1. Go to LiveKit Cloud Console: https://cloud.livekit.io/");
            console.log(`2. Find recording with Egress ID: ${this.egressId}`);
            console.log(`3. Or check S3 bucket: s3://${bucket}/ai_interview/${this.candidateId}/`);
            console.log("=".repeat(60));

            return egress;

        } catch (error) {
            console.error(`Error stopping cloud recording:`, error);
            return null;
        }
    }
}
