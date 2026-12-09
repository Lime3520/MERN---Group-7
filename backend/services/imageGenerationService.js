const allowedMimeTypes = new Set(['image/jpeg', 'image/png', 'image/webp']);

const serviceError = (message, cause) => {
  const error = new Error(message, cause ? { cause } : undefined);
  error.statusCode = 502;
  return error;
};

exports.generateImage = async (prompt, referenceImages = [], fetchImpl = globalThis.fetch) => {
  const endpoint = process.env.IMAGE_GENERATION_URL;
  const apiKey = process.env.IMAGE_GENERATION_API_KEY;
  if (!endpoint || !apiKey) {
    const error = new Error('IMAGE_GENERATION_URL and IMAGE_GENERATION_API_KEY must be configured');
    error.statusCode = 500;
    throw error;
  }

  let url;
  try {
    url = new URL(endpoint);
  } catch (cause) {
    const error = new Error('IMAGE_GENERATION_URL must be a valid HTTPS URL', { cause });
    error.statusCode = 500;
    throw error;
  }
  if (url.protocol !== 'https:' || url.pathname !== '/' || url.search || url.hash) {
    const error = new Error('IMAGE_GENERATION_URL must be the HTTPS root URL of the Worker');
    error.statusCode = 500;
    throw error;
  }

  const form = new FormData();
  form.set('prompt', prompt);
  const extensionByMimeType = {
    'image/jpeg': 'jpg',
    'image/png': 'png',
    'image/webp': 'webp'
  };
  for (const [index, referenceImage] of referenceImages.entries()) {
    form.append(
      'image',
      new Blob([referenceImage.buffer], { type: referenceImage.mimetype }),
      `reference-${index + 1}.${extensionByMimeType[referenceImage.mimetype]}`
    );
  }

  let response;
  try {
    response = await fetchImpl(url, {
      method: 'POST',
      headers: {
        Authorization: `Bearer ${apiKey}`
      },
      body: form,
      signal: AbortSignal.timeout(90000)
    });
  } catch (cause) {
    throw serviceError('Image generation service could not be reached', cause);
  }

  if (!response.ok) {
    throw serviceError(`Image generation service returned HTTP ${response.status}`);
  }

  const mimeType = (response.headers.get('content-type') || '').split(';')[0].trim().toLowerCase();
  if (!allowedMimeTypes.has(mimeType)) {
    throw serviceError('Image generation service returned an unsupported content type');
  }

  let image;
  try {
    image = Buffer.from(await response.arrayBuffer());
  } catch (cause) {
    throw serviceError('Image generation service returned an unreadable response', cause);
  }
  if (image.length === 0) {
    throw serviceError('Image generation service returned an empty image');
  }

  return { image, mimeType };
};
