export class ConfigError extends Error {}

const origin = (v, name) => {
  if (!v) return null;
  let u;
  try {
    u = new URL(v);
  } catch {
    throw new ConfigError(`${name} must be an absolute URL`);
  }
  if (u.pathname !== "/" || u.search || u.hash) throw new ConfigError(`${name} must be an origin only, like https://trap.example.com`);
  return u.origin;
};

export function loadConfig(env = process.env) {
  const secret = env.SERVER_SECRET || "";
  if (Buffer.byteLength(secret) < 32) throw new ConfigError("SERVER_SECRET must be at least 32 bytes (openssl rand -base64 32)");
  const admin = env.ADMIN_TOKEN || "";
  if (admin.length < 24) throw new ConfigError("ADMIN_TOKEN must be at least 24 characters");
  const port = Number(env.PORT || 8080);
  if (!Number.isInteger(port) || port < 0 || port > 65535) throw new ConfigError("PORT must be 0-65535");
  const rate = Number(env.RATE_LIMIT_PER_MIN || 240);
  if (!Number.isInteger(rate) || rate < 1) throw new ConfigError("RATE_LIMIT_PER_MIN must be a positive integer");
  if (env.DASHBOARD_PIN && !/^[0-9]{3,8}$/.test(env.DASHBOARD_PIN)) throw new ConfigError("DASHBOARD_PIN must be 3 to 8 digits");
  return {
    port,
    host: env.HOST || "0.0.0.0",
    secret,
    adminToken: admin,
    dataDir: env.DATA_DIR || "data",
    publicOrigin: origin(env.PUBLIC_ORIGIN, "PUBLIC_ORIGIN"),
    attackerOrigin: origin(env.ATTACKER_ORIGIN, "ATTACKER_ORIGIN"),
    ratePerMin: rate,
    trustProxy: env.TRUST_PROXY === "1",
    dashboardPin: env.DASHBOARD_PIN || null,
  };
}
