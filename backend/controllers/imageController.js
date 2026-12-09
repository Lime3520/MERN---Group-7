const { parseImageGenerationRequest, validateReferenceImages } = require('../utils/imageGeneration');
const { generateImage } = require('../services/imageGenerationService');

exports.generateImage = async (req, res, next) => {
  try {
    const prompt = parseImageGenerationRequest(req.body);
    const referenceImages = validateReferenceImages(req.files);
    const { image, mimeType } = await generateImage(prompt, referenceImages);
    return res
      .set('Cache-Control', 'private, no-store')
      .set('X-Content-Type-Options', 'nosniff')
      .type(mimeType)
      .send(image);
  } catch (error) {
    next(error);
  }
};
