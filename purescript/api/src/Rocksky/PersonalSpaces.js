import jwt from "jsonwebtoken";
import { personalSpaces } from "@rocksky/personal-spaces/app.mjs";
import { privateHistory } from "@rocksky/personal-spaces/history.mjs";
import { saveOwnListen } from "@rocksky/personal-spaces/spaces.mjs";

export const appImpl = (db) => (secret) => (agent) => (mirrored) => () =>
  personalSpaces({
    db: () => db,
    verify: async (token) => jwt.verify(token, secret),
    agent: (did) => agent(did)(),
    mirrored: (uri) => mirrored(uri)(),
  });
export const enabledImpl = (db) => (did) => (key) => () =>
  privateHistory(db, did, key);
export const saveImpl = (agent) => (did) => (track) => (key) => () =>
  saveOwnListen(agent, did, track, key);
