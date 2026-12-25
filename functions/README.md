# Firebase LINE Bot integration — implementation contract
The batch core in src/batch-core.cjs is tested, dependency-free workflow logic. Firebase Functions, Firestore queue, LINE API, Sharp and private Storage adapters now have source code. Deployment, dependency-installed native Sharp tests, actual cloud emulator and end-to-end LINE verification are pending.
Production flow:
1. Firebase HTTPS Function verifies LINE x-line-signature against raw request body using LINE_CHANNEL_SECRET, accepts only approved groupId.
2. Image events record only the LINE message ID, group/sender scope, timestamp, imageSet ID/index/total. Never process automatically before a command. Firestore transactional deduplication by LINE webhook event ID and message ID. Queue TTL initially 10 minutes (confirm with owner).
3. Exact command e.g. /bpk matches current enabled preset. Atomically claim that sender's pending, not-yet-processed images up through command timestamp; wait briefly for missing imageSet entries. Do not mix users or consume new photos sent after the command.
4. Download via LINE Get Content with access token, validate content, then process per preset using shared geometry and Sharp, crop only overlay beyond source bounds. Never alter original image, never use the user's original photos as persistent fixtures.
5. Save each JPEG and preview to private Cloud Storage temporary output; send expiring signed HTTPS URLs (LINE needs original <=10MB and preview <=1MB).
6. LINE Reply first up to five image messages, no extra status bubble if five images. Subsequent push requests contain up to five each and require explicit cost allowance; if off, report batch too large and keep it pending. Reply token is one-use and time-limited, so measure latency; for slow batches use approved Push delivery after a brief reply.
7. Do not claim all delivered until API confirms each request. Store per-batch progress and deterministic retry tracking; use LINE retry keys for supported push retries. Mark only successful output entries processed; handle partial failure with safe retry that doesn't duplicate already-sent outputs.
8. Clean temporary output using lifecycle/explicit deletes. Firestore TTL is a background deletion mechanism, not precise immediate deletion. Do not log photos, channel secrets or private links.
9. Use Firebase Blaze with budget alerts, cap maxInstances, approve hosting and data processing with hospital IT.
10. Keep a private GitHub repository for source only, with reviewed GitHub Actions; never commit credentials, real patient photos, private logos unless authorized, or Firebase service-account keys. Deploy Hosting preview branches and deploy Functions only from approved workflow.
This directory does not create a live LINE webhook or call a paid API.
