# Clothing upload and outfit generation

## Upload and persistence

`POST /api/clothing/analyze` accepts one multipart image under `image`, analyzes it with Gemini, validates the response, and saves the original image and analysis to MongoDB. It returns `201` with the analysis and the new clothing record ID. A failed analysis is not saved.

The authenticated user's records are stored in the `clothingitems` collection:

```js
{
  _id: ObjectId('...'),
  userId: ObjectId('...'), // Matches the authenticated User._id; not a string.
  image: Buffer, // Original upload; maximum size is 10 MB.
  mimeType: 'image/jpeg',
  analysis: { /* Validated JSON from Gemini */ },
  createdAt: Date
}
```

Ownership always comes from the verified JWT, not a request parameter. `GET /api/clothing` lists the authenticated user's analyses and metadata. `GET /api/clothing/:id/image` returns an image only when that record belongs to the authenticated user. `services/wardrobeService.js` reads the same collection for outfit generation. An index on `userId` is recommended for production scale.

The initial limit is 200 stored items per wardrobe; larger wardrobes receive 422 rather than silently truncating. Photos are sent to Gemini for clothing analysis; outfit suggestions use saved metadata and do not send images again.

## Outfit suggestions

`POST /api/outfits/generate` uses Bearer-token authentication. It reads the caller's saved wardrobe, makes one Gemini generation request, and returns recommendations without saving them.

Random everyday suggestions:

```json
{ "mode": "random", "count": 3 }
```

Specific suggestions:

```json
{
  "mode": "specific",
  "prompt": "Outfits for an outdoor dinner date; avoid graphic shirts",
  "occasion": "date",
  "weather": "About 65 F and breezy",
  "style": "professional",
  "count": 3
}
```

`mode` defaults to `random`. `count` defaults to 3 and accepts integers 3–5. `prompt` is required for `specific` and is limited to 1000 characters. `occasion` and `weather` are optional strings, each limited to 200 characters. `style` is optional and must be one of `professional`, `casual`, `2000s`, `streetwear`, `formal`, `minimalist`, `vintage`, or `sporty`. Presets are validated on the server for both random and specific requests. Preferences are also honored in random mode. Weather is user-supplied; this endpoint does not fetch forecasts. Unknown fields, including `userId` or caller-provided clothing IDs, are rejected.

```sh
curl -X POST http://localhost:5000/api/outfits/generate \
  -H 'Authorization: Bearer <login-token>' \
  -H 'Content-Type: application/json' \
  -d '{"mode":"random","style":"casual","count":3}'
```

## Response and validation

Illustrative response when only one suitable combination exists:

```json
{
  "outfits": [
    {
      "name": "Relaxed evening",
      "clothingIds": ["000000000000000000000001", "000000000000000000000002"],
      "explanation": "A simple shirt and jeans combination for a casual evening."
    }
  ],
  "message": "Only one distinct suitable combination is available."
}
```

IDs reference existing database clothing records; names/explanations are AI-generated. Clients match IDs against wardrobe data to display saved photos. The server validates structure, result count, IDs belonging to the supplied wardrobe, repeated IDs within an outfit, and duplicate outfit combinations.

Fewer than the requested number is valid when accompanied by a message. If no suitable combinations exist, `outfits: []` plus a message is a successful 200 response. Errors: 400 invalid request, 401 missing/invalid authentication, 422 empty/unusable or oversized wardrobe, 502 Gemini failure or invalid AI output.

## Outfit image previews

The client can request a preview for an individual suggestion with `POST /api/outfits/visualize`. Image generation uses the Gemini Interactions API `v1beta` endpoint because `response_modalities` is only supported there:

```json
{ "clothingIds": ["000000000000000000000001", "000000000000000000000002"] }
```

The endpoint verifies that every clothing ID belongs to the authenticated user, sends those saved garment photos as references to Gemini’s `gemini-nano-banana-2.1` image model, and returns the generated image bytes. The prompt requests a full-body androgynous mannequin with a featureless gray head and no hair, wearing only the referenced garments against a plain gray background. The generated preview is not persisted. Set `GEMINI_IMAGE_MODEL` to override the default image model. Reference photos must total no more than 14 MiB; invalid requests receive 400, photos not owned by the user receive 404, oversized photos receive 413, and generation failures receive 502.

For isolated Gemini image-generation diagnostics, `POST /api/outfits/test-image` remains unauthenticated and always uses `frontend/src/assets/generic_1.jpg`; it accepts no image input and is limited to five requests per 15-minute process window. The `/gemini-image-test` page now tests the separate Cloudflare text-to-image endpoint described in `image-generation.md`.

## Validation

Run from `backend`:

```sh
node --test tests/clothingPersistence.test.js tests/outfitGeneration.test.js
```

Tests use mocked Gemini and database access; no keys, database, or paid calls are needed. A live test requires MongoDB, a verified account/login JWT, and the configured Gemini key/model.
