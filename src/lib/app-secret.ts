export function getAppSecret(): string {
  // Self-hosted (oniondas): without APP_SECRET, fall back to a value built from
  // the random JWT secret the Vercel Supabase integration injects, so no secret
  // has to be typed into the dashboard. Set APP_SECRET to override.
  const fallback =
    process.env.DATABASE_SUPABASE_JWT_SECRET || process.env.SUPABASE_JWT_SECRET;
  const value = process.env.APP_SECRET || (fallback ? `umami-selfhost:${fallback}` : undefined);

  if (!value?.trim() || value.trim() === 'replace-me-with-a-random-string') {
    throw new Error(
      'APP_SECRET must be set to a non-empty secret and cannot use the default placeholder. ' +
        'Generate one with "openssl rand -hex 32" and set APP_SECRET in your environment or .env file.',
    );
  }

  return value;
}
