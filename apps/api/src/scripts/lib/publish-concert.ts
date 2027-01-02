import type * as EventMusic from "lexicon/types/app/rocksky/event/music";
import type { createAgent } from "lib/agent";
import {
  CALENDAR_EVENT,
  EVENT_MUSIC,
  type CalendarRecord,
  type EventMedia,
  type Prepared,
} from "./concert";

export async function publish(
  agent: Awaited<ReturnType<typeof createAgent>>,
  prepared: Prepared,
  media?: EventMedia,
) {
  const createdAt = new Date().toISOString();
  const calendarRecord: CalendarRecord = { ...prepared.calendar, createdAt };
  if (media) calendarRecord.media = [media];
  const calendar = await agent.com.atproto.repo.createRecord({
    repo: agent.assertDid,
    collection: CALENDAR_EVENT,
    record: calendarRecord,
  });
  const musicRecord: EventMusic.Record = {
    ...prepared.music,
    subject: { uri: calendar.data.uri, cid: calendar.data.cid },
    createdAt,
  };
  const music = await agent.com.atproto.repo.createRecord({
    repo: agent.assertDid,
    collection: EVENT_MUSIC,
    record: musicRecord,
  });
  return music.data.uri;
}
