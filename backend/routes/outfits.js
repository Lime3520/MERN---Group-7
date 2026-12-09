const express = require('express');
const { requireAuth } = require('../middleware/tokenAuth');
const limitDiagnosticRequests = require('../middleware/diagnosticRateLimit');
const {
  generateOutfitSuggestions,
  generateOutfitPreview,
  generateGenericImageTest
} = require('../controllers/outfitController');

const router = express.Router();

router.post('/test-image', limitDiagnosticRequests, generateGenericImageTest);
router.post('/generate', requireAuth, generateOutfitSuggestions);
router.post('/visualize', requireAuth, generateOutfitPreview);
module.exports = router;
