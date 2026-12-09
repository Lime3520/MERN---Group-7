const { test } = require('node:test');
const assert = require('node:assert/strict');
const {
  parseImageGenerationRequest,
  validateReferenceImage,
  validateReferenceImages
} = require('../utils/imageGeneration');
const { generateImage } = require('../services/imageGenerationService');

const withWorkerConfig = async (config, action) => {
  const previous = {
    url: process.env.IMAGE_GENERATION_URL,
    key: process.env.IMAGE_GENERATION_API_KEY
  };
  if (config.url === undefined) delete process.env.IMAGE_GENERATION_URL;
  else process.env.IMAGE_GENERATION_URL = config.url;
  if (config.key === undefined) delete process.env.IMAGE_GENERATION_API_KEY;
  else process.env.IMAGE_GENERATION_API_KEY = config.key;

  try {
    return await action();
  } finally {
    if (previous.url === undefined) delete process.env.IMAGE_GENERATION_URL;
    else process.env.IMAGE_GENERATION_URL = previous.url;
    if (previous.key === undefined) delete process.env.IMAGE_GENERATION_API_KEY;
    else process.env.IMAGE_GENERATION_API_KEY = previous.key;
  }
};

test('image generation request accepts a trimmed prompt and rejects invalid bodies', () => {
  assert.equal(parseImageGenerationRequest({ prompt: '  A red umbrella  ' }), 'A red umbrella');
  for (const body of [null, [], {}, { prompt: '' }, { prompt: '  ' },
    { prompt: 'x'.repeat(1001) }, { prompt: 42 }, { prompt: 'valid', extra: true }]) {
    assert.throws(() => parseImageGenerationRequest(body), { statusCode: 400 });
  }
});

test('reference image validation accepts supported image bytes and rejects invalid uploads', () => {
  const image = { buffer: Buffer.from('reference'), mimetype: 'image/jpeg' };
  assert.equal(validateReferenceImage(image), image);
  assert.equal(validateReferenceImage(undefined), null);
  assert.deepEqual(validateReferenceImages([image]), [image]);
  assert.deepEqual(validateReferenceImages(), []);
  for (const invalid of [
    { buffer: 'not-a-buffer', mimetype: 'image/jpeg' },
    { buffer: Buffer.alloc(0), mimetype: 'image/jpeg' },
    { buffer: Buffer.from('image'), mimetype: 'image/gif' }
  ]) {
    assert.throws(() => validateReferenceImage(invalid), { statusCode: 415 });
  }
  assert.throws(() => validateReferenceImage({
    buffer: Buffer.alloc(5 * 1024 * 1024 + 1), mimetype: 'image/png'
  }), { statusCode: 413 });
  assert.throws(() => validateReferenceImages(Array(5).fill(image)), { statusCode: 400 });
  assert.throws(() => validateReferenceImages([
    ...Array(3).fill({ buffer: Buffer.alloc(5 * 1024 * 1024), mimetype: 'image/jpeg' })
  ]), { statusCode: 413 });
});

test('image service forwards the prompt and multiple optional references as multipart data', async () => {
  await withWorkerConfig({
    url: 'https://example.workers.dev/',
    key: 'test-secret'
  }, async () => {
    const imageBytes = Buffer.from('generated-image');
    const referenceBytes = Buffer.from('reference-image');
    const referenceImages = [
      { buffer: referenceBytes, mimetype: 'image/png' },
      { buffer: Buffer.from('second-reference'), mimetype: 'image/jpeg' }
    ];
    const fetchImpl = async (url, options) => {
      assert.equal(url.href, 'https://example.workers.dev/');
      assert.equal(options.method, 'POST');
      assert.equal(options.headers.Authorization, 'Bearer test-secret');
      assert.ok(options.body instanceof FormData);
      assert.equal(options.body.get('prompt'), 'A red umbrella');
      const uploads = options.body.getAll('image');
      assert.equal(uploads.length, 2);
      assert.equal(uploads[0].type, 'image/png');
      assert.equal(uploads[0].name, 'reference-1.png');
      assert.equal(Buffer.from(await uploads[0].arrayBuffer()).toString(), 'reference-image');
      assert.equal(uploads[1].type, 'image/jpeg');
      assert.equal(uploads[1].name, 'reference-2.jpg');
      return new Response(imageBytes, {
        headers: { 'Content-Type': 'image/jpeg' }
      });
    };

    assert.deepEqual(await generateImage('A red umbrella', referenceImages, fetchImpl), {
      image: imageBytes,
      mimeType: 'image/jpeg'
    });

    await generateImage('A red umbrella', [], async (url, options) => {
      assert.equal(options.body.get('prompt'), 'A red umbrella');
      assert.deepEqual(options.body.getAll('image'), []);
      return new Response(imageBytes, { headers: { 'Content-Type': 'image/jpeg' } });
    });
  });
});

test('image service reports missing config and invalid Worker responses', async () => {
  await withWorkerConfig({}, async () => {
    await assert.rejects(generateImage('prompt', [], async () => {}), {
      statusCode: 500,
      message: 'IMAGE_GENERATION_URL and IMAGE_GENERATION_API_KEY must be configured'
    });
  });

  await withWorkerConfig({
    url: 'https://example.workers.dev/',
    key: 'test-secret'
  }, async () => {
    await assert.rejects(generateImage('prompt', [], async () => new Response('Unauthorized', {
      status: 401
    })), { statusCode: 502, message: 'Image generation service returned HTTP 401' });

    await assert.rejects(generateImage('prompt', [], async () => new Response('{}', {
      headers: { 'Content-Type': 'application/json' }
    })), { statusCode: 502, message: 'Image generation service returned an unsupported content type' });

    await assert.rejects(generateImage('prompt', [], async () => new Response(null, {
      headers: { 'Content-Type': 'image/jpeg' }
    })), { statusCode: 502, message: 'Image generation service returned an empty image' });
  });
});
