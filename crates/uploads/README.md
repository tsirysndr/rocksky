# Rocksky upload service

Route both `POST /uploads/track` and `GET /uploads/jobs/{id}` to the same
rocksky-uploads instance. Keep `POST /uploads/catalogue` on the main API.
Roll out the polling clients before switching the upload route. They also
accept the previous synchronous response.

## Storage and recovery

Set `UPLOADS_QUEUE_DIR` to a dedicated, private directory on persistent local
storage. The default is `./rocksky-upload-queue`. Mount the entire directory,
including SQLite's WAL and staged audio, across restarts. Allow space for
pending files and scratch space for one active track. The service takes an
exclusive worker lock. Each directory supports one instance.

Keep `STORAGE_ENCRYPTION_KEY` stable (32 bytes encoded as hex). Pending jobs
store an encrypted bearer for the catalogue call. Each attempt checks the
account and token again. Terminal jobs clear the token and remove the staged
file. Results are retained for 24 hours with hourly cleanup.

A single worker resumes unfinished jobs on startup. It checkpoints the
catalogue result and object key, and checks Postgres for an existing upload
before repeating an insert. Delivery is at least once. A crash between an
external write and its checkpoint can repeat that write.

Transient errors, including database failures, timeouts, HTTP 429 and upstream
5xx responses, get up to `UPLOADS_MAX_ATTEMPTS` attempts (default 20). Delays
double from 1 second to a maximum of 60 seconds. Other ready jobs can run
during backoff. Each attempt has a 15-minute timeout. A failed initial
account lookup gets three short retries before accepting the body.

## HTTP contract

Send the usual bearer token and multipart `file`, with optional
`storage_provider_id`. Authentication, size and file signature checks happen
before acceptance. HTTP 200 confirms that the file has been synced to disk
and the job committed to SQLite.

```json
{"status":"queued","jobId":"incoming-example","statusUrl":"/uploads/jobs/incoming-example"}
```

For a retryable submission, generate a fresh multipart `request_id` (1–128
bytes) per file and reuse it only when retrying the same POST after an
interruption. While the job is retained, matching requests from the same
account with identical bytes, filename and provider return the original job
ID, even after completion. A retry still transfers the file. Requests without
a key keep their previous duplicate-file behavior.

Poll the status URL with the same account. Retry interrupted status requests
without resending the file. Disconnecting does not cancel accepted work.

| HTTP | Status | Meaning |
| --- | --- | --- |
| 202 | queued, processing, retrying | Check again in a few seconds |
| 200 | completed | The response includes uploadId, trackId and track |
| 4xx or 5xx | failed | Terminal error with the original error code, message and any extra fields |
| 404 | No job status | Unknown, expired or another account's job |

Job responses include the attempt count. A duplicate still returns 409 with
the existing uploadId. Tag validation happens asynchronously. Cover art,
search indexing and key/BPM analysis remain best effort.
