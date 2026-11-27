import fs from "node:fs/promises";
import path from "node:path";

/**
 * File storage: Vercel Blob when BLOB_READ_WRITE_TOKEN is set (production),
 * otherwise public/uploads on the local disk.
 */
export async function putFile(key: string, data: Buffer, contentType: string): Promise<string> {
  const safeKey = key.replace(/[^a-zA-Z0-9/_.-]/g, "_").replace(/\.\.+/g, ".");
  if (process.env.BLOB_READ_WRITE_TOKEN) {
    const { put } = await import("@vercel/blob");
    const blob = await put(safeKey, data, { access: "public", contentType, addRandomSuffix: true });
    return blob.url;
  }
  if (process.env.VERCEL) throw new Error("BLOB_READ_WRITE_TOKEN is required to store files on Vercel.");
  const file = path.join(process.cwd(), "public", "uploads", safeKey);
  await fs.mkdir(path.dirname(file), { recursive: true });
  await fs.writeFile(file, data);
  return `/uploads/${safeKey}`;
}
