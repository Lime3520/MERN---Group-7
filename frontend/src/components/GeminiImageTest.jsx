import { useEffect, useState } from 'react';
import { resizeImageForWorker } from '../utils/resizeImageForWorker.js';
import './geminiImageTest.css';

const apiBaseUrl = (import.meta.env.VITE_API_BASE_URL || '/api').replace(/\/$/, '');
const maxReferenceSize = 10 * 1024 * 1024;
const defaultPrompt = [
    'Create a high-quality fashion ecommerce catalog photograph of one complete outfit on a single gender-neutral mannequin.',
    'Show the mannequin head-to-toe in a clear three-quarter view, with a relaxed neutral pose that keeps the garments visible.',
    'The mannequin must have a smooth, blank, featureless face and head, with no hair or human physical features.',
    'Use every garment shown in the reference images, and use only those garments.',
    'Do not omit, duplicate, replace, redesign, or invent any clothing item or accessory.',
    'Preserve each garment’s exact visible colors, patterns, materials, cut, silhouette, and distinctive details.',
    'Place each provided garment where it belongs: tops on the torso, bottoms on the legs, outerwear layered naturally, and footwear on the feet.',
    'If the references do not provide a garment for part of the body, leave that area uncovered rather than inventing clothing.',
    'Use a plain seamless light gray studio background, soft balanced lighting, a clean composition, and sharp realistic fabric detail.',
    'Do not add props, captions, text, or watermarks.'
].join(' ');

function GeminiImageTest() {
    const [prompt, setPrompt] = useState(defaultPrompt);
    const [referenceImage, setReferenceImage] = useState(null);
    const [referencePreview, setReferencePreview] = useState('');
    const [isGenerating, setIsGenerating] = useState(false);
    const [generatedImage, setGeneratedImage] = useState('');
    const [error, setError] = useState('');

    useEffect(() => {
        if (!referenceImage) {
            setReferencePreview('');
            return undefined;
        }

        const previewUrl = URL.createObjectURL(referenceImage);
        setReferencePreview(previewUrl);
        return () => URL.revokeObjectURL(previewUrl);
    }, [referenceImage]);

    useEffect(() => () => {
        if (generatedImage) {
            URL.revokeObjectURL(generatedImage);
        }
    }, [generatedImage]);

    function selectReferenceImage(event) {
        const file = event.target.files?.[0] || null;
        setError('');
        if (file && !['image/jpeg', 'image/png', 'image/webp'].includes(file.type)) {
            setReferenceImage(null);
            setError('Choose a JPEG, PNG, or WebP reference image.');
            event.target.value = '';
            return;
        }
        if (file && file.size > maxReferenceSize) {
            setReferenceImage(null);
            setError('Reference images must be 10 MB or smaller.');
            event.target.value = '';
            return;
        }
        setReferenceImage(file);
    }

    async function generateImage() {
        setIsGenerating(true);
        setError('');
        setGeneratedImage('');

        try {
            const body = new FormData();
            body.set('prompt', prompt);
            if (referenceImage) {
                body.set('image', await resizeImageForWorker(referenceImage), 'reference.jpg');
            }

            const response = await fetch(`${apiBaseUrl}/images/test`, {
                method: 'POST',
                body,
            });

            if (!response.ok) {
                const result = await response.json().catch(() => ({}));
                throw new Error(result.error || 'Cloudflare Workers AI could not generate the image.');
            }

            const image = await response.blob();
            if (!image.type.startsWith('image/')) {
                throw new Error('The server returned an invalid image.');
            }
            setGeneratedImage(URL.createObjectURL(image));
        } catch (requestError) {
            setError(requestError instanceof TypeError
                ? 'Could not connect to the server.'
                : requestError.message);
        } finally {
            setIsGenerating(false);
        }
    }

    return (
        <main className="gemini-image-test">
            <h1>Cloudflare image generation test</h1>
            <p>Generate an image from a prompt, optionally using a reference image.</p>
            <label className="gemini-image-test__prompt-label" htmlFor="image-generation-prompt">
                Prompt
                <textarea
                    disabled={isGenerating}
                    id="image-generation-prompt"
                    maxLength={1000}
                    onChange={(event) => setPrompt(event.target.value)}
                    rows={6}
                    value={prompt}
                />
            </label>
            <label className="gemini-image-test__prompt-label" htmlFor="image-generation-reference">
                Reference image (optional; resized to fit within 512px before upload)
                <input
                    accept="image/jpeg,image/png,image/webp"
                    disabled={isGenerating}
                    id="image-generation-reference"
                    onChange={selectReferenceImage}
                    type="file"
                />
            </label>
            <div className="gemini-image-test__images">
                {referencePreview && (
                    <figure>
                        <figcaption>Reference image</figcaption>
                        <img alt="Selected image reference" src={referencePreview} />
                    </figure>
                )}
                {generatedImage && (
                    <figure>
                        <figcaption>Generated image</figcaption>
                        <img alt="Image generated by Cloudflare Workers AI" src={generatedImage} />
                    </figure>
                )}
            </div>
            <button disabled={isGenerating} onClick={generateImage} type="button">
                {isGenerating ? 'Generating…' : 'Generate'}
            </button>
            <p aria-live="polite" className="gemini-image-test__status" role={error ? 'alert' : 'status'}>
                {error || (isGenerating ? 'Waiting for Cloudflare Workers AI…' : '')}
            </p>
        </main>
    );
}

export default GeminiImageTest;
