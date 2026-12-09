import assert from "node:assert/strict";
import test from "node:test";
import { imageFromSnapshot, snapshotImage } from "./invoice-assets.js";

test("invoice image snapshots round-trip validated PNG and JPEG data", () => {
  const image = Buffer.from([137, 80, 78, 71, 13, 10, 26, 10]);
  const snapshot = snapshotImage(image, "image/png");
  assert.deepEqual(imageFromSnapshot(snapshot), image);
});

test("invoice image snapshots reject unsupported or malformed data", () => {
  assert.equal(snapshotImage(Buffer.from("image"), "image/svg+xml"), null);
  assert.equal(imageFromSnapshot({ mimeType: "image/svg+xml", data: "PHN2Zz4=" }), null);
  assert.equal(imageFromSnapshot({ mimeType: "image/png", data: "not-base64!" }), null);
  assert.equal(imageFromSnapshot({ mimeType: "image/png", data: "" }), null);
});
