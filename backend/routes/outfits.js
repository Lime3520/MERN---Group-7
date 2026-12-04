const express = require('express');
const { requireAuth } = require('../middleware/tokenAuth');
const {
  generateOutfitSuggestions,
  generateOutfitPreview
} = require('../controllers/outfitController');

const router = express.Router();
router.post('/generate', requireAuth, generateOutfitSuggestions);
router.post('/visualize', requireAuth, generateOutfitPreview);
module.exports = router;
