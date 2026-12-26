import { createInterface } from "node:readline/promises";
import { stdin, stdout } from "node:process";

export async function prompt(message) {
  if (!stdin.isTTY || !stdout.isTTY) throw new Error("Confirmation requires an interactive terminal.");
  const terminal = createInterface({ input: stdin, output: stdout });
  try {
    return await terminal.question(message);
  } finally {
    terminal.close();
  }
}

export async function deleteReviewedRecord(agent, repo, collection, rkey, swapRecord) {
  await agent.com.atproto.repo.deleteRecord({ repo, collection, rkey, swapRecord });
}
