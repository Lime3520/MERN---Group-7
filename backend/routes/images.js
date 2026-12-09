const express = require('express');
const multer = require('multer');
const { requireAuth } = require('../middleware/tokenAuth');
const limitDiagnosticRequests = require('../middleware/diagnosticRateLimit');
const { generateImage } = require('../controllers/imageController');

const router = express.Router();

const upload = multer({
  storage: multer.memoryStorage(),
  limits: { fileSize: 5 * 1024 * 1024, files: 4 },
  fileFilter: (req, file, callback) => {
    if (!['image/jpeg', 'image/png', 'image/webp'].includes(file.mimetype)) {
      const error = new Error('Reference image must be JPEG, PNG, or WebP');
      error.statusCode = 415;
      return callback(error);
    }
    callback(null, true);
  }
});

router.post('/test', limitDiagnosticRequests, upload.array('image', 4), generateImage);
router.post('/generate', requireAuth, upload.array('image', 4), generateImage);

module.exports = router;
