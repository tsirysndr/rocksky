import { Ok, Error as Failure } from "../../gleam.mjs";
import {
  Unauthorized,
  Forbidden,
  InvalidRequest,
  RateLimited,
  Upstream,
} from "../error.mjs";
import { deleteEvent, publishEvent } from "./event_publisher.mjs";
export { canPublish } from "./event_publisher.mjs";

export async function publish(agent, did, handle, input) {
  return response(await publishEvent(agent, did, handle, input));
}

export async function remove(pool, agent, did, handle, input) {
  return response(await deleteEvent(pool, agent, did, handle, input));
}

function response(result) {
  const { status, message } = result;
  switch (status) {
    case 400:
      return new Failure(new InvalidRequest(message));
    case 401:
      return new Failure(new Unauthorized(message));
    case 403:
      return new Failure(new Forbidden(message));
    case 429:
      return new Failure(new RateLimited(message));
    case 502:
      return new Failure(new Upstream(status, message));
    default:
      return new Ok(result);
  }
}
