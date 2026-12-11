import { randomBytes } from 'node:crypto';
import { z } from 'zod';

export const mongodbUri = z.string().regex(/^mongodb(?:\+srv)?:\/\//);

const envSchema = z.object({
  MONGODB_URI: mongodbUri,
  PORT: z.coerce.number().int().min(1).max(65535).default(3001),
  HOST: z.string().trim().min(1).default('127.0.0.1'),
  NODE_ENV: z.enum(['development', 'test', 'production']).default('development'),
  APP_ORIGIN: z
    .url({ protocol: /^https?$/ })
    .refine((value) => {
      try {
        return new URL(value).origin === value;
      } catch {
        return false;
      }
    })
    .optional(),
  JWT_SECRET: z.union([z.literal(''), z.string().min(32)]).optional(),
}).superRefine((config, context) => {
  if (config.NODE_ENV === 'production') {
    if (!config.APP_ORIGIN?.startsWith('https://')) {
      context.addIssue({ code: 'custom', path: ['APP_ORIGIN'], message: 'HTTPS origin required' });
    }
    if (!config.JWT_SECRET) {
      context.addIssue({ code: 'custom', path: ['JWT_SECRET'], message: 'Secret required' });
    }
  }
});

export function readConfig(env: NodeJS.ProcessEnv) {
  const result = envSchema.safeParse(env);

  if (!result.success) {
    const fields = result.error.issues.map((issue) => issue.path.join('.')).join(', ');
    throw new Error(`Missing or invalid server configuration: ${fields}`);
  }

  return {
    ...result.data,
    appOrigin: result.data.APP_ORIGIN ?? 'http://localhost:5173',
    secureCookies: result.data.NODE_ENV === 'production',
    jwtSecret: result.data.JWT_SECRET || randomBytes(32).toString('base64url'),
  };
}

export type AppConfig = Pick<ReturnType<typeof readConfig>, 'appOrigin' | 'secureCookies' | 'jwtSecret'>;
