import { defineConfig } from "@neon/config/v1";

/**
 * Neon project config for TchristsFoM API.
 * Postgres only — auth/JWT is implemented in Express; no Neon Auth/Functions/etc.
 */
export default defineConfig({
  auth: false,
  branch: (branch) => {
    if (branch.isDefault) {
      return {};
    }
    if (!branch.exists) {
      return { ttl: "7d" };
    }
    return {};
  },
});
