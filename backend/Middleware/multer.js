const multer = require("multer");
const path = require("path");
const fs = require("fs");
const cloudinary = require("../utils/cloudinary");

const supportedExtensions = {
  ".png": { kind: "png", mimeTypes: ["image/png"], folder: "uploads/images" },
  ".jpg": {
    kind: "jpeg",
    mimeTypes: ["image/jpeg", "image/jpg"],
    folder: "uploads/images",
  },
  ".jpeg": {
    kind: "jpeg",
    mimeTypes: ["image/jpeg", "image/jpg"],
    folder: "uploads/images",
  },
  ".mp4": { kind: "mp4", mimeTypes: ["video/mp4"], folder: "uploads/videos" },
  ".pdf": {
    kind: "pdf",
    mimeTypes: ["application/pdf"],
    folder: "uploads/documents",
  },
};

const extensionFor = (file) =>
  path.extname(file.originalname || "").toLowerCase();

const fileFilter = (req, file, cb) => {
  const extension = extensionFor(file);
  const supported = supportedExtensions[extension];
  if (!supported || !supported.mimeTypes.includes(file.mimetype)) {
    const error = new Error("Unsupported file type or extension");
    error.status = 415;
    return cb(error, false);
  }
  return cb(null, true);
};

const matchesFileSignature = (buffer, kind) => {
  if (kind === "png") {
    return buffer.length >= 8 && buffer.subarray(0, 8).equals(
      Buffer.from([0x89, 0x50, 0x4e, 0x47, 0x0d, 0x0a, 0x1a, 0x0a]),
    );
  }
  if (kind === "jpeg") {
    return buffer.length >= 3 && buffer[0] === 0xff && buffer[1] === 0xd8 && buffer[2] === 0xff;
  }
  if (kind === "mp4") {
    return buffer.length >= 12 && buffer.toString("ascii", 4, 8) === "ftyp";
  }
  if (kind === "pdf") return buffer.toString("ascii", 0, 5) === "%PDF-";
  return false;
};

const hasValidSignature = async (file) => {
  const supported = supportedExtensions[extensionFor(file)];
  if (!supported) return false;
  if (file.buffer) return matchesFileSignature(file.buffer, supported.kind);
  if (!file.path) return false;

  const handle = await fs.promises.open(file.path, "r");
  try {
    const header = Buffer.alloc(16);
    const { bytesRead } = await handle.read(header, 0, header.length, 0);
    return matchesFileSignature(header.subarray(0, bytesRead), supported.kind);
  } finally {
    await handle.close();
  }
};

const ensureDir = (dir) => {
  if (!fs.existsSync(dir)) {
    fs.mkdirSync(dir, { recursive: true });
  }
};

const storage = multer.diskStorage({
  destination: (req, file, cb) => {
    const folder = supportedExtensions[extensionFor(file)]?.folder;
    if (!folder) return cb(new Error("Unsupported file extension"));

    ensureDir(folder);
    cb(null, folder);
  },

  filename: (req, file, cb) => {
    const unique = Date.now() + "-" + Math.round(Math.random() * 1e9);

    cb(null, unique + extensionFor(file));
  },
});

const diskMulter = multer({
  storage,
  fileFilter,
  limits: {
    fileSize: Number(process.env.MAX_UPLOAD_FILE_BYTES || 20 * 1024 * 1024), // 20MB default
  },
});

const memoryMulter = multer({
  storage: multer.memoryStorage(),
  fileFilter,
  limits: {
    fileSize: Number(process.env.MAX_MEMORY_FILE_BYTES || 1 * 1024 * 1024), // 1MB default in memory
  },
});


const hasCloudinaryCredentials = Boolean(
  process.env.CLOUDINARY_URL ||
    (process.env.CLOUDINARY_CLOUD_NAME &&
      process.env.CLOUDINARY_API_KEY &&
      process.env.CLOUDINARY_API_SECRET),
);
const useCloudinary =
  process.env.USE_CLOUDINARY === "true" || hasCloudinaryCredentials;

const MEMORY_THRESHOLD = Number(process.env.MEMORY_UPLOAD_LIMIT_BYTES || 1 * 1024 * 1024);

const uploadToCloudinaryFromPath = async (localPath) => {
  if (!useCloudinary) return null;
  return cloudinary.uploadFile(localPath);
};

const uploadToCloudinaryFromBuffer = async (buffer) => {
  if (!useCloudinary) return null;
  return cloudinary.uploadStream(buffer);
};

// Preserve API: export an object with `single` method so existing code using upload.single(...) continues to work.
module.exports = {
  single: (fieldName) => {
    return (req, res, next) => {
      // Decide which multer to use based on Content-Length header when available.
      const contentLength = Number(req.headers["content-length"] || 0);
      const chosen = contentLength > 0 && contentLength <= MEMORY_THRESHOLD ? memoryMulter.single(fieldName) : diskMulter.single(fieldName);

      chosen(req, res, async (err) => {
        if (err) {
          if (err.code === "LIMIT_FILE_SIZE") err.status = 413;
          return next(err);
        }

        try {
          if (!req.file) return next();

          if (!(await hasValidSignature(req.file))) {
            if (req.file.path) await fs.promises.unlink(req.file.path).catch(() => {});
            const invalidFileError = new Error(
              "File contents do not match the allowed file type.",
            );
            invalidFileError.status = 415;
            return next(invalidFileError);
          }

          // If Cloudinary configured
          if (useCloudinary) {
            if (req.file.buffer) {
              const uploaded = await uploadToCloudinaryFromBuffer(req.file.buffer);
              if (uploaded && uploaded.secure_url) req.file.filename = uploaded.secure_url;
            } else if (req.file.path) {
              const uploaded = await uploadToCloudinaryFromPath(req.file.path);
              if (uploaded && uploaded.secure_url) req.file.filename = uploaded.secure_url;
            }
          } else if (req.file.buffer) {
            const extension = extensionFor(req.file);
            const supported = supportedExtensions[extension];
            if (!supported) {
              const unsupportedError = new Error("Unsupported file extension");
              unsupportedError.status = 415;
              return next(unsupportedError);
            }
            ensureDir(supported.folder);
            const filename = `${Date.now()}-${Math.round(Math.random() * 1e9)}${extension}`;
            const localPath = path.join(supported.folder, filename);
            await fs.promises.writeFile(localPath, req.file.buffer, { flag: "wx" });
            req.file.destination = supported.folder;
            req.file.filename = filename;
            req.file.path = localPath;
          }

          // cleanup local file when present and we uploaded remotely
          if (req.file.path && useCloudinary) {
            try {
              if (fs.existsSync(req.file.path)) fs.unlinkSync(req.file.path);
            } catch (_) {
              // ignore
            }
          }

          return next();
        } catch (e) {
          return next(e);
        }
      });
    };
  },
};
