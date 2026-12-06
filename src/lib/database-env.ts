// Self-hosted (oniondas): the Vercel Supabase integration injects
// DATABASE_POSTGRES_URL (or POSTGRES_URL) instead of DATABASE_URL.
// Map it once, before anything reads DATABASE_URL.
if (!process.env.DATABASE_URL) {
  const url = process.env.DATABASE_POSTGRES_URL || process.env.POSTGRES_URL;
  if (url) {
    process.env.DATABASE_URL = url;
  }
}

export {};
