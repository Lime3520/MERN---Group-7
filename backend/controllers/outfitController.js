const { getUserWardrobe, getUserWardrobeItems } = require('../services/wardrobeService');
const {
  generateOutfits,
  generateOutfitImage,
  generateGenericImageTest
} = require('../services/outfitService');
const { parseOutfitRequest, parseOutfitImageRequest } = require('../utils/outfitGeneration');

// POST /api/outfits/generate — recommendations only; no database writes.
exports.generateOutfitSuggestions = async (req, res, next) => {
  try {
    const preferences = parseOutfitRequest(req.body);
    // Ownership comes from the verified JWT, never from a request-body userId.
    const wardrobe = await getUserWardrobe(req.userId);
    const result = await generateOutfits(wardrobe, preferences);
    return res.status(200).json(result);
  } catch (error) {
    next(error);
  }
};

exports.generateOutfitPreview = async (req, res, next) => {
  try {
    const { clothingIds } = parseOutfitImageRequest(req.body);
    const items = await getUserWardrobeItems(req.userId, clothingIds);
    const { image, mimeType } = await generateOutfitImage(items);
    return res
      .set('Cache-Control', 'private, no-store')
      .set('X-Content-Type-Options', 'nosniff')
      .type(mimeType)
      .send(image);
  } catch (error) {
    next(error);
  }
};

exports.generateGenericImageTest = async (req, res, next) => {
  try {
    const { image, mimeType } = await generateGenericImageTest();
    return res
      .set('Cache-Control', 'private, no-store')
      .set('X-Content-Type-Options', 'nosniff')
      .type(mimeType)
      .send(image);
  } catch (error) {
    next(error);
  }
};
