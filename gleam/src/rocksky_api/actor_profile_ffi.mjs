import jwt from "jsonwebtoken";
import { Ok } from "../gleam.mjs";
import { actorProfile } from "@rocksky/actor-profile/app.mjs";

export const routes = (resolver, secret, agent) =>
  actorProfile({
    resolver,
    verify: async (token) => jwt.verify(token, secret),
    agent: async (did) => {
      const result = await agent(did);
      return result instanceof Ok ? result[0] : null;
    },
  });
