# Text-to-image generation

`POST /api/images/generate` proxies a text prompt and an optional reference image to the configured Cloudflare Worker and returns the generated image bytes. The route requires the app's normal Bearer-token authentication.

The test page is available at `/gemini-image-test` while the frontend is running. It lets you edit the prompt and optionally upload one reference image to the unauthenticated, diagnostic-only `POST /api/images/test` route. The page resizes the reference image to fit within 512 by 512 pixels before upload. That route shares a limit of five requests per 15 minutes with the Gemini diagnostic endpoint. Use the authenticated `/api/images/generate` route for normal app features. The Worker secret is never sent to the browser.

Configure these values in `backend/.env`:

```env
IMAGE_GENERATION_URL=https://<your-worker>.<your-subdomain>.workers.dev/
IMAGE_GENERATION_API_KEY=<the API_KEY secret configured on the Worker>
```

Keep the Worker secret in the backend environment only. The backend sends it to the Worker as a Bearer token and does not return it to the caller.

Example authenticated request with a reference:

```sh
curl -X POST http://localhost:5000/api/images/generate \
  -H 'Authorization: Bearer <login-token>' \
  -F 'prompt=Create a fashion catalog image based on the clothing in the reference image' \
  -F 'image=@reference.jpg' \
  --output generated-image.jpg
```

The multipart request accepts a non-empty `prompt` string of up to 1000 characters and an optional JPEG, PNG, or WebP image up to 5 MB. Cloudflare's FLUX.2 Klein 4B model supports reference-image editing through multipart input. The endpoint returns JPEG, PNG, or WebP bytes with private no-store caching headers. Invalid input returns 400; missing backend configuration returns 500; Worker errors or invalid image responses return 502.

The Worker source is `backend/services/worker.js`; deploy its updated contents to Cloudflare separately from the backend. Workers AI includes a daily free neuron allocation, but usage varies with image size and model; see [Cloudflare pricing](https://developers.cloudflare.com/workers-ai/platform/pricing/).
