/** First login on a fresh deployment creates the admin from env vars (PRD §9 seed, without a shell). */
export function shouldBootstrapAdmin(input: { adminExists: boolean; username: string; env: { SEED_ADMIN_USERNAME?: string; SEED_ADMIN_PASSWORD?: string } }) {
  const u = input.env.SEED_ADMIN_USERNAME?.trim().toLowerCase();
  const p = input.env.SEED_ADMIN_PASSWORD;
  return !input.adminExists && !!u && !!p && p.length >= 8 && input.username.trim().toLowerCase() === u;
}
