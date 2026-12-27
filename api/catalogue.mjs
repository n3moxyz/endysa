import { catalogue } from "../catalogue.mjs";

// Only the canonical, sign-in-protected production address can use paid edits.
export const config = { api: { bodyParser: false } };
export default catalogue(
  process.env.VERCEL_ENV === "production"
    ? process.env.OPENAI_API_KEY
    : undefined,
  fetch,
  "endysa.vercel.app",
);
