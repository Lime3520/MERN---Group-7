export default {
    async fetch(request, env) {
        const API_KEY = env.API_KEY;
        const url = new URL(request.url);
        const auth = request.headers.get("Authorization");

        // 🔐 Simple API key check
        if (auth !== `Bearer ${API_KEY}`) {
            return json({ error: "Unauthorized" }, 401);
        }

        // 🚫 Only allow POST requests to /
        if (request.method !== "POST" || url.pathname !== "/") {
            return json({ error: "Not allowed" }, 405);
        }

        try {
            let prompt;
            let referenceImages = [];
            const contentType = request.headers.get("Content-Type") || "";

            if (contentType.includes("application/json")) {
                ({ prompt } = await request.json());
            } else if (contentType.includes("multipart/form-data")) {
                const form = await request.formData();
                prompt = form.get("prompt");
                referenceImages = form.getAll("image");
            } else {
                return json({ error: "Expected JSON or multipart form data" }, 415);
            }

            if (typeof prompt !== "string" || !prompt.trim() || prompt.length > 1000) {
                return json({ error: "Prompt must be a non-empty string of 1000 characters or fewer" }, 400);
            }

            if (referenceImages.length > 4) {
                return json({ error: "No more than four reference images are supported" }, 400);
            }
            if (referenceImages.some((image) => typeof image.arrayBuffer !== "function")) {
                return json({ error: "Reference image must be an uploaded image file" }, 400);
            }
            if (referenceImages.some((image) => image.size === 0)) {
                return json({ error: "Reference images cannot be empty" }, 400);
            }
            if (referenceImages.some((image) => image.size > 5 * 1024 * 1024)) {
                return json({ error: "Reference image must be 5 MB or smaller" }, 413);
            }
            if (referenceImages.some((image) => !["image/jpeg", "image/png", "image/webp"].includes(image.type))) {
                return json({ error: "Reference image must be JPEG, PNG, or WebP" }, 415);
            }

            const modelInput = new FormData();
            modelInput.set("prompt", prompt.trim());
            for (const [index, image] of referenceImages.entries()) {
                modelInput.set(`input_image_${index}`, image, image.name || `reference-image-${index + 1}`);
            }
            const modelRequest = new Request("http://workers-ai-input", {
                method: "POST",
                body: modelInput
            });

            const result = await env.AI.run(
                "@cf/black-forest-labs/flux-2-klein-4b",
                {
                    multipart: {
                        body: modelRequest.body,
                        contentType: modelRequest.headers.get("content-type")
                    }
                }
            );

            if (typeof result?.image !== "string" || !result.image) {
                throw new Error("Workers AI returned no image");
            }

            const binaryString = atob(result.image);
            const image = Uint8Array.from(binaryString, (character) => character.charCodeAt(0));

            return new Response(image, {
                headers: { "Content-Type": "image/jpeg" },
            });
        } catch (err) {
            return json({ error: "Failed to generate image", details: err.message }, 500);
        }
    },
};

// 📦 Function to return JSON responses
function json(data, status = 200) {
    return new Response(JSON.stringify(data), {
        status,
        headers: { "Content-Type": "application/json" },
    });
}