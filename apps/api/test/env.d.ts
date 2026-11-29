import type { D1Migration } from "@cloudflare/vitest-plugin";

declare global {
  namespace Cloudflare {
    interface Env {
      DB: D1Database;
      EXTENSION_ORIGINS: string;
      TEST_MIGRATIONS: D1Migration[];
    }
  }
}
