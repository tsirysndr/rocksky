import { expect, test } from "bun:test";
import { finishUpload, submitUpload } from "./upload-job";

const receipt = { jobId: "abc", status: "queued" } as const;
const track = { uploadId: "finished" };

test("legacy results skip polling", async () => {
  expect(
    await finishUpload(track, async () => {
      throw new Error();
    }),
  ).toBe(track);
});

test("polls through a network interruption and a pending response", async () => {
  let calls = 0;
  const result = await finishUpload(receipt, async (id) => {
    expect(id).toBe("abc");
    if (++calls === 1) throw new Error("offline");
    if (calls === 2) return { status: 202, data: { status: "processing" } };
    return { status: 200, data: track };
  });
  expect(result).toEqual(track);
  expect(calls).toBe(3);
});

test("a terminal job error is passed through immediately", async () => {
  const error = { response: { status: 502, data: { status: "failed" } } };
  let calls = 0;
  await expect(
    finishUpload(receipt, async () => {
      calls++;
      throw error;
    }),
  ).rejects.toBe(error);
  expect(calls).toBe(1);
});

test("a lost POST reply retries with the original submission ID", async () => {
  const ids: string[] = [];
  const result = await submitUpload(async id => {
    ids.push(id);
    if (ids.length === 1) throw { isAxiosError: true, code: "ECONNRESET" };
    return receipt;
  });
  expect(result).toBe(receipt);
  expect(ids).toHaveLength(2);
  expect(ids[0]).toBeTruthy();
  expect(ids[1]).toBe(ids[0]);
});

test("a validation failure does not resend the file", async () => {
  const error = { response: { status: 422 } };
  let calls = 0;
  await expect(submitUpload(async () => {
    calls++;
    throw error;
  })).rejects.toBe(error);
  expect(calls).toBe(1);
});
