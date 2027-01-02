import { chinaPhoneRegex } from "@xpense/shared";
import { z } from "zod";
import { parseLoggingConfig } from "./logging-config.js";

const defaultSystemRoles = ["owner", "admin", "member", "viewer"] as const;
const defaultSystemRolesValue = defaultSystemRoles.join(",");

function hasPostgreSqlProtocol(value: string): boolean {
  try {
    return ["postgres:", "postgresql:"].includes(new URL(value).protocol);
  } catch {
    return false;
  }
}

function decodeBase64Key(value: string): Buffer | null {
  if (!/^(?:[A-Za-z0-9+/]{4})*(?:[A-Za-z0-9+/]{2}==|[A-Za-z0-9+/]{3}=)?$/.test(value)) {
    return null;
  }

  const key = Buffer.from(value, "base64");
  return key.toString("base64") === value ? key : null;
}

const rentalPiiKeySchema = z.string().transform((value, ctx) => {
  const key = decodeBase64Key(value);
  if (key === null || key.length !== 32) {
    ctx.addIssue({
      code: "custom",
      message: "must be a Base64-encoded 32-byte key",
    });
    return z.NEVER;
  }

  return key;
});

const serverEnvSchema = z
  .object({
    OPEN_API_KEY: z.string().trim().optional(),
    OPEN_API_BASE_URL: z
      .url({ protocol: /^https?$/ })
      .or(z.literal(""))
      .optional(),
    OPEN_API_MODEL: z.string().trim().optional(),
    DATABASE_URL: z.string().url().refine(hasPostgreSqlProtocol, {
      message: "DATABASE_URL must use a PostgreSQL protocol",
    }),
    JWT_ACCESS_SECRET: z.string().min(32),
    RENTAL_PII_ENCRYPTION_KEY: rentalPiiKeySchema,
    RENTAL_PII_LOOKUP_KEY: rentalPiiKeySchema,
    ACCESS_TOKEN_TTL_SECONDS: z.coerce.number().int().positive().default(900),
    REFRESH_TOKEN_TTL_DAYS: z.coerce.number().int().positive().default(30),
    TRUSTED_PROXY_IP: z.ipv4().optional(),
    WEB_ORIGIN: z.string().url(),
    VITE_API_PREFIX: z
      .string()
      .regex(/^[A-Za-z0-9_-]+$/)
      .default("api"),
    WEB_REFRESH_TOKEN_COOKIE: z.string().min(1).default("xpense_refresh_token"),
    APP_REFRESH_TOKEN_TRANSPORT: z.literal("json_body").default("json_body"),
    SYSTEM_ROLES: z
      .string()
      .default(defaultSystemRolesValue)
      .transform((value, ctx) => {
        const roles = value.split(",").map((role) => role.trim());

        if (roles.length !== defaultSystemRoles.length) {
          ctx.addIssue({
            code: "custom",
            message: `SYSTEM_ROLES must be ${defaultSystemRolesValue}`,
          });

          return z.NEVER;
        }

        for (const [index, expectedRole] of defaultSystemRoles.entries()) {
          if (roles[index] !== expectedRole) {
            ctx.addIssue({
              code: "custom",
              message: `SYSTEM_ROLES must be ${defaultSystemRolesValue}`,
            });

            return z.NEVER;
          }
        }

        return roles as [...typeof defaultSystemRoles];
      }),
    BOOTSTRAP_SOURCE: z.literal("environment_variables").default("environment_variables"),
    PASSWORD_HASH: z.literal("argon2id").default("argon2id"),
    ACCESS_TOKEN: z.literal("jwt").default("jwt"),
    REFRESH_TOKEN: z.literal("opaque_random_hash_at_rest").default("opaque_random_hash_at_rest"),
    BOOTSTRAP_SUPER_ADMIN_EMAIL: z.string().email().optional(),
    BOOTSTRAP_SUPER_ADMIN_PHONE: z.string().regex(chinaPhoneRegex).optional(),
    BOOTSTRAP_SUPER_ADMIN_PASSWORD: z.string().min(8).optional(),
    BOOTSTRAP_ORGANIZATION_NAME: z.string().min(1).optional(),
    CAPTCHA_TTL_SECONDS: z.coerce.number().int().positive().default(60),
    LOGIN_RATE_LIMIT_IP_MAX: z.coerce.number().int().positive().default(10),
    LOGIN_RATE_LIMIT_PHONE_MAX: z.coerce.number().int().positive().default(5),
    LOGIN_RATE_LIMIT_WINDOW_SECONDS: z.coerce.number().int().positive().default(300),
  })
  .superRefine((env, ctx) => {
    if (env.RENTAL_PII_ENCRYPTION_KEY.equals(env.RENTAL_PII_LOOKUP_KEY)) {
      ctx.addIssue({
        code: "custom",
        message: "RENTAL_PII_ENCRYPTION_KEY and RENTAL_PII_LOOKUP_KEY must be different",
        path: ["RENTAL_PII_LOOKUP_KEY"],
      });
    }

    const bootstrapValues = [
      env.BOOTSTRAP_SUPER_ADMIN_EMAIL,
      env.BOOTSTRAP_SUPER_ADMIN_PHONE,
      env.BOOTSTRAP_SUPER_ADMIN_PASSWORD,
      env.BOOTSTRAP_ORGANIZATION_NAME,
    ];

    const hasBootstrapValue = bootstrapValues.some((value) => value !== undefined);
    const hasCompleteBootstrapValues = bootstrapValues.every((value) => value !== undefined);

    if (!hasBootstrapValue || hasCompleteBootstrapValues) {
      return;
    }

    if (env.BOOTSTRAP_SUPER_ADMIN_EMAIL === undefined) {
      ctx.addIssue({
        code: "custom",
        message: "BOOTSTRAP_SUPER_ADMIN_EMAIL is required when bootstrap env is configured",
        path: ["BOOTSTRAP_SUPER_ADMIN_EMAIL"],
      });
    }

    if (env.BOOTSTRAP_SUPER_ADMIN_PHONE === undefined) {
      ctx.addIssue({
        code: "custom",
        message: "BOOTSTRAP_SUPER_ADMIN_PHONE is required when bootstrap env is configured",
        path: ["BOOTSTRAP_SUPER_ADMIN_PHONE"],
      });
    }

    if (env.BOOTSTRAP_SUPER_ADMIN_PASSWORD === undefined) {
      ctx.addIssue({
        code: "custom",
        message: "BOOTSTRAP_SUPER_ADMIN_PASSWORD is required when bootstrap env is configured",
        path: ["BOOTSTRAP_SUPER_ADMIN_PASSWORD"],
      });
    }

    if (env.BOOTSTRAP_ORGANIZATION_NAME === undefined) {
      ctx.addIssue({
        code: "custom",
        message: "BOOTSTRAP_ORGANIZATION_NAME is required when bootstrap env is configured",
        path: ["BOOTSTRAP_ORGANIZATION_NAME"],
      });
    }
  });

export type ServerEnv = ReturnType<typeof parseServerEnv>;

export function parseServerEnv(env: NodeJS.ProcessEnv) {
  const parsed = serverEnvSchema.parse(env);
  return { ...parsed, logging: parseLoggingConfig(env, parsed.VITE_API_PREFIX) };
}
