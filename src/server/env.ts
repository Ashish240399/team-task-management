import "server-only";

function req(name: string): string {
  const v = process.env[name];
  if (!v) throw new Error(`Missing environment variable ${name}. See .env.example.`);
  return v;
}

export const env = {
  get mongoUri() {
    return req("MONGODB_URI");
  },
  get encKey() {
    return req("CREDENTIAL_ENC_KEY");
  },
  get tz() {
    return process.env.APP_TIMEZONE || "Asia/Kolkata";
  },
};
