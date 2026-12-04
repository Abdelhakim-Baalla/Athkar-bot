import { generateKeyPairSync } from "node:crypto";
import { cloudflareTest, readD1Migrations } from "@cloudflare/vitest-plugin";
import { defineConfig } from "vitest/config";

// A throwaway Ed25519 key pair so tests can sign interactions exactly like Discord does.
const { publicKey, privateKey } = generateKeyPairSync("ed25519");
const publicKeyHex = Buffer.from(publicKey.export({ format: "der", type: "spki" }))
  .subarray(-32)
  .toString("hex");
const privateKeyPkcs8 = Buffer.from(privateKey.export({ format: "der", type: "pkcs8" })).toString("base64");

export default defineConfig(async () => ({
  plugins: [
    cloudflareTest({
      wrangler: { configPath: "./wrangler.jsonc" },
      miniflare: {
        bindings: {
          TEST_MIGRATIONS: await readD1Migrations("./migrations"),
          TEST_PRIVATE_KEY: privateKeyPkcs8,
          DISCORD_PUBLIC_KEY: publicKeyHex,
          DISCORD_TOKEN: "test-bot-token",
        },
      },
    }),
  ],
  test: { setupFiles: ["./test/setup.ts"] },
}));
