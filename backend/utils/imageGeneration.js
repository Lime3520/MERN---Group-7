exports.parseImageGenerationRequest = (body) => {
  if (!body || typeof body !== 'object' || Array.isArray(body) ||
      Object.keys(body).some((key) => key !== 'prompt')) {
    const error = new Error('Request body must contain only a prompt');
    error.statusCode = 400;
    throw error;
  }

  if (typeof body.prompt !== 'string' || !body.prompt.trim() || body.prompt.trim().length > 1000) {
    const error = new Error('Prompt must be a non-empty string of 1000 characters or fewer');
    error.statusCode = 400;
    throw error;
  }

  return body.prompt.trim();
};

exports.validateReferenceImage = (image) => {
  if (!image) return null;

  const allowedMimeTypes = new Set(['image/jpeg', 'image/png', 'image/webp']);
  if (!Buffer.isBuffer(image.buffer) || image.buffer.length === 0 ||
      typeof image.mimetype !== 'string' || !allowedMimeTypes.has(image.mimetype)) {
    const error = new Error('Reference image must be a non-empty JPEG, PNG, or WebP image');
    error.statusCode = 415;
    throw error;
  }
  if (image.buffer.length > 5 * 1024 * 1024) {
    const error = new Error('Reference image must be 5 MB or smaller');
    error.statusCode = 413;
    throw error;
  }

  return image;
};

exports.validateReferenceImages = (images = []) => {
  if (!Array.isArray(images) || images.length > 4) {
    const error = new Error('Provide no more than four reference images');
    error.statusCode = 400;
    throw error;
  }

  const validatedImages = images.map(exports.validateReferenceImage);
  const totalSize = validatedImages.reduce((total, image) => total + image.buffer.length, 0);
  if (totalSize > 10 * 1024 * 1024) {
    const error = new Error('Reference images must total 10 MB or less');
    error.statusCode = 413;
    throw error;
  }
  return validatedImages;
};
