export type UploadReceipt = { jobId: string; status: "queued" };

// Older servers return a finished track directly. Never replay a multipart
// POST on a polling failure. The server already owns the file.
export function finishUpload<T extends { uploadId: string }>(
  receipt: T | UploadReceipt,
  read: (
    id: string,
  ) => Promise<{ status: number; data: T | { status: string } }>,
  signal?: AbortSignal,
): Promise<T>;

export function submitUpload<T>(
  send: (requestId: string) => Promise<T>,
  signal?: AbortSignal,
): Promise<T>;
