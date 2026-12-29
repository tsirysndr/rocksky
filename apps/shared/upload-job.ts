export type UploadReceipt = { jobId: string; status: "queued" };

// Older servers return a finished track directly. Never replay a multipart
// POST on a polling failure. The server already owns the file.
export async function finishUpload<T extends { uploadId: string }>(
  receipt: T | UploadReceipt,
  read: (id: string) => Promise<{ status: number; data: T | { status: string } }>,
  signal?: AbortSignal,
): Promise<T> {
  if ("uploadId" in receipt) return receipt;
  const id = encodeURIComponent(receipt.jobId);
  let failures = 0;
  let delay = 500;
  for (;;) {
    if (signal?.aborted) throw new Error("Upload cancelled");
    await new Promise((resolve) => setTimeout(resolve, delay));
    try {
      const { status, data } = await read(id);
      if (status === 200 && "uploadId" in data) return data;
      if (status !== 202 || !("status" in data)) {
        throw new Error("Unexpected upload status response");
      }
      failures = 0;
      delay = Math.min(3000, delay + 500);
    } catch (error) {
      const { response } = error as {
        response?: { status: number; data?: { status?: string } };
      };
      // A terminal job error retains the original HTTP error and message.
      if (signal?.aborted || response?.data?.status === "failed" ||
          (response && response.status < 500 && ![408, 429].includes(response.status)) ||
          ++failures >= 8) throw error;
      delay = Math.min(15000, delay * 2);
    }
  }
}
