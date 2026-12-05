const fs = require("fs");
const path = require("path");
const crypto = require("crypto");
const ApiError = require("../utils/ApiError");
const asyncHandler = require("../utils/asyncHandler");
const storage = require("../config/storage");
const { UPLOAD_DIR } = require("../config/uploads");

const EXT = {
  "image/jpeg": "jpg",
  "image/png": "png",
  "image/gif": "gif",
  "image/webp": "webp",
  "image/svg+xml": "svg",
};

const uploadImage = asyncHandler(async (req, res) => {
  if (!req.file) throw ApiError.badRequest("No image file provided");
  const ext = EXT[req.file.mimetype] || "jpg";
  const filename = `${Date.now()}-${crypto.randomBytes(6).toString("hex")}.${ext}`;
  const key = `whiteboards/${filename}`;

  let url;
  if (storage.isEnabled()) {
    await storage.putObject(key, req.file.buffer, req.file.mimetype);
    url = await storage.getReadUrl(key);
  } else {
    fs.writeFileSync(path.join(UPLOAD_DIR, filename), req.file.buffer);
    const base =
      process.env.PUBLIC_URL || `${req.protocol}://${req.get("host")}`;
    url = `${base}/uploads/${filename}`;
  }

  res.status(201).json({
    url,
    filename,
    size: req.file.size,
    storageKey: storage.isEnabled() ? key : null,
  });
});

const proxyImage = asyncHandler(async (req, res) => {
  const key = String(req.query.key || "").trim();
  if (!key || !key.startsWith("whiteboards/")) {
    throw ApiError.badRequest("Invalid image key");
  }
  if (!storage.isEnabled()) {
    throw ApiError.notFound("Object storage is not enabled");
  }
  const signedUrl = await storage.getReadUrl(key);
  const upstream = await fetch(signedUrl);
  if (!upstream.ok) {
    throw ApiError.notFound("Image not found");
  }
  const contentType = upstream.headers.get("content-type") || "application/octet-stream";
  const buffer = Buffer.from(await upstream.arrayBuffer());
  res.setHeader("Content-Type", contentType);
  res.setHeader("Cache-Control", "private, max-age=300");
  res.send(buffer);
});

module.exports = { uploadImage, proxyImage };
