import jwt from "jsonwebtoken";
import { actorProfile } from "@rocksky/actor-profile/app.mjs";

export const appImpl = (resolver) => (secret) => (agent) => () =>
  actorProfile({
    resolver,
    verify: async (token) => jwt.verify(token, secret),
    agent: (did) => agent(did)(),
  });
