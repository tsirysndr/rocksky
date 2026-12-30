// Older servers return a finished track directly. Never replay a multipart
// POST on a polling failure. The server already owns the file.
export async function finishUpload(receipt, read, signal) {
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
      const response = error?.response;
      // A terminal job error retains the original HTTP error and message.
      if (
        signal?.aborted ||
        response?.data?.status === "failed" ||
        (response &&
          response.status < 500 &&
          ![408, 429].includes(response.status)) ||
        ++failures >= 8
      )
        throw error;
      delay = Math.min(15000, delay * 2);
    }
  }
}

// Only retry the transfer until a receipt arrives. Rebuild each multipart
// body because Node streams cannot be read twice.
export async function submitUpload(send, signal) {
  const id = globalThis.crypto?.randomUUID?.() ??
    `${Date.now()}-${Math.random().toString(36).slice(2)}`;
  for (let attempt = 0; ; attempt++) {
    if (signal?.aborted) throw new Error("Upload cancelled");
    try {
      return await send(id);
    } catch (error) {
      const reply = error?.response;
      const transient = reply
        ? reply.status >= 500 || [408, 429].includes(reply.status) ||
          (reply.status === 400 && reply.data?.error === "INVALID_FORM")
        : error?.isAxiosError && error.code !== "ERR_CANCELED";
      if (signal?.aborted || !transient || attempt >= 3) throw error;
      await new Promise(resolve => setTimeout(resolve, 1000 * 2 ** attempt));
    }
  }
}
