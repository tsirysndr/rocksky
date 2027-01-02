export function canPublish(did: string, handle?: string): boolean;
export function publishEvent(
  agent: unknown,
  did: string,
  handle: string,
  input: unknown,
): Promise<
  { uri: string; musicUri: string } | { status: number; message: string }
>;
