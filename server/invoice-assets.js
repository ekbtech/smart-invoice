const imageMimeTypes = new Set(["image/png", "image/jpeg"]);

export function snapshotImage(buffer, mimeType) {
  return Buffer.isBuffer(buffer) && buffer.length > 0 && buffer.length <= 2 * 1024 * 1024 && imageMimeTypes.has(mimeType)
    ? { mimeType, data: buffer.toString("base64") }
    : null;
}

export function imageFromSnapshot(image) {
  if (!image || !imageMimeTypes.has(image.mimeType) || typeof image.data !== "string" || image.data.length === 0 || image.data.length > 2_800_000
    || !/^(?:[A-Za-z0-9+/]{4})*(?:[A-Za-z0-9+/]{2}==|[A-Za-z0-9+/]{3}=)?$/.test(image.data)) {
    return null;
  }
  return Buffer.from(image.data, "base64");
}
