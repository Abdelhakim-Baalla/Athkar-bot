/**
 * Verify that a request really comes from Discord (Ed25519 signature over
 * timestamp + body). Returns the raw body when valid, otherwise null.
 */
const encoder = new TextEncoder();
const keyCache = new Map<string, Promise<CryptoKey>>();
const MAX_SKEW_SECONDS = 10 * 60; // reject replays of old interactions

function hexToBytes(hex: string): Uint8Array {
  if (hex.length % 2 !== 0 || /[^0-9a-f]/i.test(hex)) throw new Error("invalid hex");
  const out = new Uint8Array(hex.length / 2);
  for (let i = 0; i < out.length; i++) out[i] = parseInt(hex.slice(i * 2, i * 2 + 2), 16);
  return out;
}

function importKey(publicKeyHex: string): Promise<CryptoKey> {
  let key = keyCache.get(publicKeyHex);
  if (!key) {
    key = crypto.subtle.importKey("raw", hexToBytes(publicKeyHex), { name: "Ed25519" }, false, ["verify"]);
    keyCache.set(publicKeyHex, key);
  }
  return key;
}

export async function verifyDiscordRequest(
  request: Request,
  publicKeyHex: string,
  nowSeconds = Math.floor(Date.now() / 1000),
): Promise<string | null> {
  const signature = request.headers.get("x-signature-ed25519");
  const timestamp = request.headers.get("x-signature-timestamp");
  const body = await request.text();
  if (!signature || !timestamp || !publicKeyHex) return null;
  if (!/^\d+$/.test(timestamp) || Math.abs(nowSeconds - Number(timestamp)) > MAX_SKEW_SECONDS) return null;
  try {
    const ok = await crypto.subtle.verify(
      "Ed25519",
      await importKey(publicKeyHex),
      hexToBytes(signature),
      encoder.encode(timestamp + body),
    );
    return ok ? body : null;
  } catch {
    return null;
  }
}
