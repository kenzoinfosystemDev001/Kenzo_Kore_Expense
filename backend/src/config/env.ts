function readEnv(name: string, fallback: string): string {
  const value = process.env[name];

  if (value && value.trim()) {
    return value.trim();
  }

  return fallback;
}

export const appConfig = {
  nodeEnv: process.env.NODE_ENV || 'development',
  port: Number(process.env.PORT || 3000),
  frontendUrl: readEnv('FRONTEND_URL', 'https://kenzo-kore-expense.vercel.app').replace(/\/$/, ''),
  corsOrigins: [
    'https://kenzo-kore-expense.vercel.app',
    'http://localhost:5173',
    'http://localhost:3000',
    ...(readEnv('CORS_ORIGINS', readEnv('FRONTEND_URL', 'https://kenzo-kore-expense.vercel.app')))
      .split(',')
      .map((origin) => origin.trim().replace(/\/$/, ''))
      .filter(Boolean),
  ],
  /**
   * Signing key for login tokens. There is deliberately no fallback: a missing or weak secret
   * would let anyone forge tokens, so the server refuses to start instead.
   */
  getJwtSecret(): string {
    const secret = (process.env.JWT_SECRET || '').trim();
    if (secret.length < 32) {
      throw new Error(
        'JWT_SECRET is missing or too short. Set it to a random string of at least 32 characters ' +
          '(for example: node -e "console.log(require(\'crypto\').randomBytes(48).toString(\'hex\'))").',
      );
    }
    return secret;
  },
};
