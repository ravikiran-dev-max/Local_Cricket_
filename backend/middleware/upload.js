const fs = require('fs');
const path = require('path');
const crypto = require('crypto');
const multer = require('multer');
const env = require('../config/env');

const ALLOWED_MIME_TYPES = new Set(['image/jpeg', 'image/png', 'image/webp']);
const ALLOWED_EXTS = new Set(['.jpg', '.jpeg', '.png', '.webp']);

function createUploadMiddleware(subFolder = 'misc', maxFiles = 3) {
  const targetDir = path.join(__dirname, '..', 'uploads', subFolder);
  fs.mkdirSync(targetDir, { recursive: true });

  const storage = multer.diskStorage({
    destination: (_req, _file, cb) => cb(null, targetDir),
    filename: (_req, file, cb) => {
      const ext = path.extname(file.originalname || '').toLowerCase();
      const safeExt = ALLOWED_EXTS.has(ext) ? ext : '.png';
      const unique = `${Date.now()}-${crypto.randomBytes(8).toString('hex')}${safeExt}`;
      cb(null, unique);
    }
  });

  const fileFilter = (_req, file, cb) => {
    const ext = path.extname(file.originalname || '').toLowerCase();
    if (!ALLOWED_MIME_TYPES.has(file.mimetype) || !ALLOWED_EXTS.has(ext)) {
      const err = new Error('Only JPEG, PNG, and WEBP image attachments are allowed.');
      err.statusCode = 400;
      return cb(err, false);
    }
    return cb(null, true);
  };

  return multer({
    storage,
    fileFilter,
    limits: {
      fileSize: env.maxUploadSizeBytes,
      files: maxFiles
    }
  });
}

module.exports = {
  createUploadMiddleware,
  ALLOWED_MIME_TYPES
};
