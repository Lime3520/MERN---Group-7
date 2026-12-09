const { test, mock } = require('node:test');
const assert = require('node:assert/strict');
const mongoose = require('mongoose');
const {
  STYLE_PRESETS,
  parseOutfitRequest,
  parseOutfitImageRequest,
  compactWardrobe,
  validateOutfitResponse
} = require('../utils/outfitGeneration');
const { generateOutfits, generateOutfitImage } = require('../services/outfitService');
const { getUserWardrobe, getUserWardrobeItems } = require('../services/wardrobeService');

const analysis = {
  name: 'Blue shirt', category: 'top', subcategory: 'shirt', intendedAudience: 'unisex',
  primaryColor: 'blue', secondaryColors: [], pattern: 'solid', materials: ['unknown'],
  fit: 'regular', styleTags: ['casual'], seasons: ['summer'], occasions: ['casual'],
  formality: 'casual', warmth: 'light', description: 'A blue shirt.', confidence: 0.8
};
const items = [
  { _id: '000000000000000000000001', analysis },
  { _id: '000000000000000000000002', analysis: { ...analysis, category: 'bottom', subcategory: 'jeans' } }
];
const result = () => ({
  outfits: [{ name: 'Everyday blue', clothingIds: items.map((item) => item._id), explanation: 'A casual combination.' }],
  message: 'Only one distinct combination is available.'
});
const preferences = parseOutfitRequest({});

test('requests support random defaults and specific preferences', () => {
  assert.equal(preferences.mode, 'random');
  assert.equal(preferences.count, 3);
  assert.deepEqual(parseOutfitRequest({ mode: 'specific', prompt: '  Dinner date  ', count: 5, weather: 'Cool' }), {
    mode: 'specific', prompt: 'Dinner date', count: 5, weather: 'Cool', occasion: '', style: ''
  });
  assert.deepEqual(STYLE_PRESETS, [
    'professional', 'casual', '2000s', 'streetwear',
    'formal', 'minimalist', 'vintage', 'sporty'
  ]);
  assert.equal(parseOutfitRequest({ style: 'professional' }).style, 'professional');
});

test('requests reject invalid input and caller-supplied ownership', () => {
  for (const body of [null, [], { mode: 'other' }, { mode: 'specific' }, { count: 6 },
    { count: '3' }, { weather: {} }, { prompt: 'x'.repeat(1001) }, { userId: 'another-user' }]) {
    assert.throws(() => parseOutfitRequest(body), { statusCode: 400 });
  }
  for (const style of ['smart casual', 'unlisted', {}]) {
    assert.throws(() => parseOutfitRequest({ style }), { statusCode: 400 });
  }
});

test('outfit image requests accept unique clothing IDs and reject malformed IDs', () => {
  const firstId = 'abcdefabcdefabcdefabcdef';
  const secondId = '123456789012345678901234';
  assert.deepEqual(parseOutfitImageRequest({ clothingIds: [firstId.toUpperCase(), secondId] }), {
    clothingIds: [firstId, secondId]
  });
  for (const body of [
    {},
    { clothingIds: [] },
    { clothingIds: ['invalid'] },
    { clothingIds: [firstId, firstId.toUpperCase()] },
    { clothingIds: Array(13).fill(firstId) },
    { clothingIds: [firstId], userId: 'another-user' }
  ]) {
    assert.throws(() => parseOutfitImageRequest(body), { statusCode: 400 });
  }
});

test('compaction excludes invalid analysis, images and unrelated fields', () => {
  const compact = compactWardrobe([
    { ...items[0], imageUrl: 'private-url', userId: 'private-user' },
    { _id: 'bad', analysis: {} }
  ]);
  assert.equal(compact.length, 1);
  assert.equal(compact[0].id, items[0]._id);
  assert.equal(compact[0].imageUrl, undefined);
  assert.equal(compact[0].userId, undefined);
  assert.equal(compact[0].description, undefined);
});

test('service sends preferences and wardrobe in one structured Gemini call', async () => {
  let calls = 0;
  const client = { models: { generateContent: async (request) => {
    calls++;
    const input = JSON.parse(request.contents);
    assert.deepEqual(input.preferences, preferences);
    assert.equal(input.wardrobe.length, 2);
    assert.equal(request.config.responseMimeType, 'application/json');
    assert.equal(request.config.httpOptions.timeout, 30000);
    return { text: JSON.stringify(result()) };
  } } };
  assert.deepEqual(await generateOutfits(items, preferences, client), result());
  assert.equal(calls, 1);
});

test('image service sends selected garment photos and returns generated image bytes', async () => {
  const image = Buffer.from('wardrobe-photo');
  const generated = Buffer.from('generated-preview');
  const client = { interactions: { create: async (request, options) => {
    assert.equal(request.api_version, 'v1beta');
    assert.equal(request.model, 'gemini-nano-banana-2.1');
    assert.deepEqual(request.response_modalities, ['image']);
    assert.equal(request.input.length, 2);
    assert.equal(request.input[0].type, 'text');
    assert.match(request.input[0].text, /featureless, matte gray head/);
    assert.deepEqual(request.input[1], {
      type: 'image',
      mime_type: 'image/jpeg',
      data: image.toString('base64')
    });
    assert.equal(options.timeout_ms, 90000);
    return {
      output_image: {
        data: generated.toString('base64'),
        mime_type: 'image/jpeg'
      }
    };
  } } };

  assert.deepEqual(await generateOutfitImage([{
    image,
    mimeType: 'image/jpeg',
    analysis
  }], client), { image: generated, mimeType: 'image/jpeg' });
});

test('image service surfaces missing garment photos and provider failures', async () => {
  await assert.rejects(generateOutfitImage([{
    image: 'not-a-buffer', mimeType: 'image/jpeg', analysis
  }], {}), { statusCode: 422 });

  const broken = { interactions: { create: async () => { throw new Error('private provider details'); } } };
  await assert.rejects(generateOutfitImage([{
    image: Buffer.from('photo'), mimeType: 'image/jpeg', analysis
  }], broken), (error) => {
    assert.equal(error.statusCode, 502);
    assert.equal(error.message, 'Gemini could not generate an outfit image. Please try again.');
    assert.equal(error.cause.message, 'private provider details');
    return true;
  });
});

test('empty or invalid wardrobes do not call Gemini', async () => {
  let called = false;
  const client = { models: { generateContent: async () => { called = true; } } };
  await assert.rejects(generateOutfits([], preferences, client), { statusCode: 422 });
  await assert.rejects(generateOutfits([{ _id: 'bad', analysis: {} }], preferences, client), { statusCode: 422 });
  assert.equal(called, false);
});

test('response validation accepts a shortage with an explanation', () => {
  const wardrobe = compactWardrobe(items);
  assert.deepEqual(validateOutfitResponse(result(), wardrobe, 3), result());
  assert.deepEqual(validateOutfitResponse({ outfits: [], message: 'No suitable formal clothing.' }, wardrobe, 3), {
    outfits: [], message: 'No suitable formal clothing.'
  });
});

test('response validation rejects foreign IDs and duplicate items or outfits', () => {
  const wardrobe = compactWardrobe(items);
  const unknownId = result();
  unknownId.outfits[0].clothingIds.push('another-users-item');
  const duplicateId = result();
  duplicateId.outfits[0].clothingIds.push(items[0]._id);
  const duplicateOutfit = result();
  duplicateOutfit.outfits.push({ ...duplicateOutfit.outfits[0], clothingIds: [...duplicateOutfit.outfits[0].clothingIds].reverse() });
  for (const value of [unknownId, duplicateId, duplicateOutfit]) {
    assert.throws(() => validateOutfitResponse(value, wardrobe, 3), { statusCode: 502 });
  }
});

test('response validation rejects malformed contracts', () => {
  const wardrobe = compactWardrobe(items);
  for (const value of [null, [], {}, { ...result(), extra: true },
    { outfits: [], message: '' }, { outfits: [{}], message: '' },
    { outfits: [result().outfits[0]], message: 3 }]) {
    assert.throws(() => validateOutfitResponse(value, wardrobe, 3), { statusCode: 502 });
  }
});

test('Gemini errors and malformed JSON become controlled 502 errors', async () => {
  const providerError = new Error('private provider details');
  const broken = { models: { generateContent: async () => { throw providerError; } } };
  const logger = mock.method(console, 'error', () => {});
  try {
    await assert.rejects(generateOutfits(items, preferences, broken), {
      statusCode: 502, message: 'Gemini could not generate outfits. Please try again.'
    });
    assert.deepEqual(logger.mock.calls[0].arguments, ['Gemini outfit generation failed:', providerError]);
  } finally { logger.mock.restore(); }

  const malformed = { models: { generateContent: async () => ({ text: 'not JSON' }) } };
  await assert.rejects(generateOutfits(items, preferences, malformed), { statusCode: 502 });
});

test('database adapter scopes reads to the authenticated ObjectId and limits results', async () => {
  const userId = '123456789012345678901234';
  const cursor = {
    sort(value) { assert.deepEqual(value, { _id: 1 }); return this; },
    limit(value) { assert.equal(value, 201); return this; },
    async toArray() { return items; }
  };
  const stub = mock.method(mongoose.connection, 'collection', (name) => {
    assert.equal(name, 'clothingitems');
    return { find(filter, options) {
      assert.deepEqual(Object.keys(filter), ['userId']);
      assert.equal(filter.userId.toHexString(), userId);
      assert.deepEqual(options.projection, { _id: 1, analysis: 1 });
      return cursor;
    } };
  });
  try {
    assert.deepEqual(await getUserWardrobe(userId), items);
    await assert.rejects(getUserWardrobe({ $ne: null }), { statusCode: 401 });
    assert.equal(stub.mock.callCount(), 1);
    cursor.toArray = async () => Array(201).fill(items[0]);
    await assert.rejects(getUserWardrobe(userId), { statusCode: 422 });
  } finally { stub.mock.restore(); }
});

test('image wardrobe lookup only returns the authenticated user’s photos in requested order', async () => {
  const userId = '123456789012345678901234';
  const firstId = 'abcdefabcdefabcdefabcdef';
  const secondId = '000000000000000000000002';
  let records = [
    { _id: new mongoose.Types.ObjectId(secondId), image: Buffer.from('second'), mimeType: 'image/jpeg' },
    { _id: new mongoose.Types.ObjectId(firstId), image: Buffer.from('first'), mimeType: 'image/png' }
  ];
  let expectedIds = [firstId, secondId];
  const stub = mock.method(mongoose.connection, 'collection', (name) => {
    assert.equal(name, 'clothingitems');
    return { find(filter, options) {
      assert.equal(filter.userId.toHexString(), userId);
      assert.deepEqual(filter._id.$in.map(String), expectedIds);
      assert.deepEqual(options.projection, { _id: 1, analysis: 1, image: 1, mimeType: 1 });
      return { async toArray() { return records; } };
    } };
  });

  try {
    const result = await getUserWardrobeItems(userId, [firstId, secondId]);
    assert.deepEqual(result.map((item) => item.image.toString()), ['first', 'second']);
    expectedIds = [firstId];
    records = [records[0]];
    await assert.rejects(getUserWardrobeItems(userId, ['abcdefabcdefabcdefabcdef']), { statusCode: 404 });
    await assert.rejects(getUserWardrobeItems('not-an-id', [firstId]), { statusCode: 401 });
  } finally { stub.mock.restore(); }
});
