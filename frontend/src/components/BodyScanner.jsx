import { useEffect, useRef, useState } from 'react';
import { getAuthorizationHeader } from '../utils/auth.js';
import { resizeImageForWorker } from '../utils/resizeImageForWorker.js';
import './bodyScanner.css';

const apiBaseUrl = (import.meta.env.VITE_API_BASE_URL || '/api').replace(/\/$/, '');
const outfitImagePrompt = [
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
const maxOutfitReferenceImages = 4;

const stylePresets = [
    { value: 'professional', label: 'Professional' },
    { value: 'casual', label: 'Casual' },
    { value: '2000s', label: '2000s / Y2K' },
    { value: 'streetwear', label: 'Streetwear' },
    { value: 'formal', label: 'Formal' },
    { value: 'minimalist', label: 'Minimalist' },
    { value: 'vintage', label: 'Vintage' },
    { value: 'sporty', label: 'Sporty' },
];

function ClothingImage({ item }) {
    const [imageUrl, setImageUrl] = useState('');
    const [imageError, setImageError] = useState('');

    useEffect(() => {
        const controller = new AbortController();
        let objectUrl;

        async function loadImage() {
            try {
                const response = await fetch(`${apiBaseUrl}/clothing/${item.id}/image`, {
                    headers: { Authorization: getAuthorizationHeader() },
                    signal: controller.signal,
                });
                if (!response.ok) {
                    throw new Error('Photo could not be loaded.');
                }

                objectUrl = URL.createObjectURL(await response.blob());
                setImageUrl(objectUrl);
            } catch (error) {
                if (error.name !== 'AbortError') {
                    setImageError(error.message);
                }
            }
        }

        loadImage();
        return () => {
            controller.abort();
            if (objectUrl) URL.revokeObjectURL(objectUrl);
        };
    }, [item.id]);

    if (imageError) {
        return <span aria-label={imageError} className="closet-image-error">Photo unavailable</span>;
    }

    return imageUrl
        ? <img alt={item.analysis.name} src={imageUrl} />
        : <span aria-label="Loading photo" className="closet-image-loading" />;
}

function OutfitPreview({ outfit, clothingItems }) {
    const [imageUrl, setImageUrl] = useState('');
    const [isLoading, setIsLoading] = useState(false);
    const [error, setError] = useState('');
    const requestRef = useRef(null);
    const imageUrlRef = useRef('');
    const hasTooManyItems = outfit.clothingIds.length > maxOutfitReferenceImages;

    useEffect(() => () => {
        requestRef.current?.abort();
        requestRef.current = null;
        if (imageUrlRef.current) {
            URL.revokeObjectURL(imageUrlRef.current);
        }
    }, []);

    async function generatePreview() {
        if (hasTooManyItems) {
            setError(`Cloudflare previews support up to ${maxOutfitReferenceImages} clothing items.`);
            return;
        }

        const controller = new AbortController();
        requestRef.current = controller;
        setIsLoading(true);
        setError('');

        try {
            const authorization = getAuthorizationHeader();
            const body = new FormData();
            body.set('prompt', outfitImagePrompt);

            for (const [index, clothingId] of outfit.clothingIds.entries()) {
                const item = clothingItems.find((clothing) => clothing.id === clothingId);
                if (!item) {
                    throw new Error('A clothing item in this outfit is no longer available.');
                }

                const referenceResponse = await fetch(`${apiBaseUrl}/clothing/${clothingId}/image`, {
                    headers: { Authorization: authorization },
                    signal: controller.signal,
                });
                if (!referenceResponse.ok) {
                    throw new Error('A clothing reference image could not be loaded.');
                }

                const resizedImage = await resizeImageForWorker(await referenceResponse.blob());
                body.append('image', resizedImage, `outfit-item-${index + 1}.jpg`);
            }

            const response = await fetch(`${apiBaseUrl}/images/generate`, {
                method: 'POST',
                headers: {
                    Authorization: authorization,
                },
                body,
                signal: controller.signal,
            });

            if (!response.ok) {
                const result = await response.json().catch(() => ({}));
                throw new Error(result.error || 'The outfit image could not be generated.');
            }

            const image = await response.blob();
            if (!image.type.startsWith('image/') || image.size === 0) {
                throw new Error('The server returned an invalid outfit image.');
            }

            if (imageUrlRef.current) {
                URL.revokeObjectURL(imageUrlRef.current);
            }
            imageUrlRef.current = URL.createObjectURL(image);
            setImageUrl(imageUrlRef.current);
        } catch (requestError) {
            if (requestError.name !== 'AbortError') {
                setError(requestError instanceof TypeError
                    ? 'Could not connect to the server. Try generating the image again.'
                    : requestError.message);
            }
        } finally {
            if (requestRef.current === controller) {
                requestRef.current = null;
                setIsLoading(false);
            }
        }
    }

    return (
        <div className="outfit-preview">
            <button disabled={isLoading || hasTooManyItems} onClick={generatePreview} type="button">
                {isLoading ? 'Creating preview…' : imageUrl ? 'Regenerate AI preview' : 'Generate AI preview'}
            </button>
            {hasTooManyItems && (
                <p className="wardrobe-error">
                    Cloudflare previews support up to {maxOutfitReferenceImages} clothing items.
                </p>
            )}
            {error && <p aria-live="assertive" className="wardrobe-error">{error}</p>}
            {imageUrl && (
                <img
                    alt={`${outfit.name} generated from the wardrobe reference photos`}
                    src={imageUrl}
                />
            )}
        </div>
    );
}

function BodyScanner() {
    const [isMenuOpen, setIsMenuOpen] = useState(false);
    const [username] = useState(() => sessionStorage.getItem('authUsername') || 'Account');
    const [clothingItems, setClothingItems] = useState([]);
    const [wardrobeStatus, setWardrobeStatus] = useState('loading');
    const [wardrobeError, setWardrobeError] = useState('');
    const [stylePreset, setStylePreset] = useState('casual');
    const [outfitStatus, setOutfitStatus] = useState('idle');
    const [outfitError, setOutfitError] = useState('');
    const [outfitResult, setOutfitResult] = useState(null);
    const [deletingItemId, setDeletingItemId] = useState('');
    const [deleteError, setDeleteError] = useState('');
    const accountRef = useRef(null);
    const uploadInputRef = useRef(null);
    const [uploadStatus, setUploadStatus] = useState('idle');
    const [uploadError, setUploadError] = useState('');

    useEffect(() => {
        const controller = new AbortController();

        async function loadWardrobe() {
            try {
                const response = await fetch(`${apiBaseUrl}/clothing`, {
                    headers: { Authorization: getAuthorizationHeader() },
                    signal: controller.signal,
                });
                const result = await response.json().catch(() => ({}));

                if (!response.ok) {
                    throw new Error(result.error || 'Your wardrobe could not be loaded.');
                }

                if (!Array.isArray(result.items)) {
                    throw new Error('The server returned an invalid wardrobe response.');
                }
                setClothingItems(result.items);
                setWardrobeStatus('loaded');
            } catch (error) {
                if (error.name !== 'AbortError') {
                    setWardrobeError(error.message);
                    setWardrobeStatus('error');
                }
            }
        }

        loadWardrobe();
        return () => controller.abort();
    }, []);

    useEffect(() => {
        if (!isMenuOpen) {
            return undefined;
        }

        function handlePointerDown(event) {
            if (!accountRef.current?.contains(event.target)) {
                setIsMenuOpen(false);
            }
        }

        function handleKeyDown(event) {
            if (event.key === 'Escape') {
                setIsMenuOpen(false);
            }
        }

        document.addEventListener('pointerdown', handlePointerDown);
        document.addEventListener('keydown', handleKeyDown);

        return () => {
            document.removeEventListener('pointerdown', handlePointerDown);
            document.removeEventListener('keydown', handleKeyDown);
        };
    }, [isMenuOpen]);

    function handleLogout() {
        sessionStorage.removeItem('authToken');
        sessionStorage.removeItem('authUsername');
        window.location.assign('/');
    }

    async function generateOutfits() {
        setOutfitStatus('loading');
        setOutfitError('');
        setOutfitResult(null);

        try {
            const response = await fetch(`${apiBaseUrl}/outfits/generate`, {
                method: 'POST',
                headers: {
                    Authorization: getAuthorizationHeader(),
                    'Content-Type': 'application/json',
                },
                body: JSON.stringify({ mode: 'random', style: stylePreset, count: 3 }),
            });
            const result = await response.json().catch(() => ({}));

            if (!response.ok) {
                throw new Error(result.error || 'Outfit suggestions could not be generated.');
            }

            setOutfitResult(result);
            setOutfitStatus('loaded');
        } catch (error) {
            setOutfitError(error instanceof TypeError
                ? 'Could not connect to the server. Check your connection and try again.'
                : error.message);
            setOutfitStatus('error');
        }
    }

    async function uploadDevicePhoto(event) {
        const file = event.target.files?.[0];
        event.target.value = '';
        if (!file) return;

        setUploadStatus('uploading');
        setUploadError('');
        const formData = new FormData();
        formData.append('image', file);

        try {
            const response = await fetch(`${apiBaseUrl}/clothing/analyze`, {
                method: 'POST',
                headers: {Authorization: getAuthorizationHeader() },
                body: formData,
            });
            const result = await response.json().catch(() => ({}));

            if (!response.ok) {
                throw new Error(result.error || result.message || 'The photo could not be analyzed and saved.');
            }
            if (!result.analysis || !result.clothing?.id) {
                throw new Error('The server returned an invalid photo analysis response.');
            }

            setClothingItems((items) => [{
                id: result.clothing.id,
                analysis: result.analysis,
                mimeType: file.type,
                createdAt: result.clothing.createdAt,
            }, ...items]);
            setWardrobeStatus('loaded');
            setWardrobeError('');
            setUploadStatus('saved');
        } catch (error) {
            setUploadError(error instanceof TypeError
                ? 'Could not connect to the server. Check your connection and try uploading again.'
                : error.message);
            setUploadStatus('error');
        }
    }

    async function deleteClothingItem(item) {
        setDeletingItemId(item.id);
        setDeleteError('');

        try {
            const response = await fetch(`${apiBaseUrl}/clothing/${item.id}`, {
                method: 'DELETE',
                headers: { Authorization: getAuthorizationHeader() },
            });

            if (!response.ok) {
                const result = await response.json().catch(() => ({}));
                throw new Error(result.error || 'The photo could not be deleted.');
            }

            setClothingItems((items) => items.filter((clothing) => clothing.id !== item.id));
            setOutfitResult(null);
        } catch (error) {
            setDeleteError(error instanceof TypeError
                ? 'Could not connect to the server. Check your connection and try deleting the photo again.'
                : error.message);
        } finally {
            setDeletingItemId('');
        }
    }

    return (
        <main className="body-scanner-page">
            <div className="scanner-account" ref={accountRef}>
                <button
                    aria-expanded={isMenuOpen}
                    aria-haspopup="menu"
                    className="scanner-account-trigger"
                    onClick={() => setIsMenuOpen((isOpen) => !isOpen)}
                    type="button"
                >
                    <svg aria-hidden="true" fill="none" viewBox="0 0 24 24">
                        <circle cx="12" cy="8" r="3.5" />
                        <path d="M4.5 20c.5-3.7 3.4-5.8 7.5-5.8s7 2.1 7.5 5.8" />
                    </svg>
                    <span>{username}</span>
                </button>
                {isMenuOpen && (
                    <div className="scanner-account-menu" role="menu">
                        <button onClick={handleLogout} role="menuitem" type="button">
                            Log out
                        </button>
                    </div>
                )}
            </div>
            <section aria-labelledby="closet-title" className="closet">
                <header className="closet-header">
                    <p className="closet-eyebrow">Your wardrobe</p>
                    <h1 id="closet-title">My Closet</h1>
                    <p className="closet-description">Your saved clothing and AI-powered outfit ideas.</p>
                </header>
                <div className="closet-photo-actions">
                    <a aria-label="Open camera to take a photo" className="camera-launch" href="/camera">
                        <svg aria-hidden="true" fill="none" viewBox="0 0 24 24">
                            <path d="M4 7.5h3l1.5-2h7l1.5 2h3A1.5 1.5 0 0 1 21.5 9v9a1.5 1.5 0 0 1-1.5 1.5H4A1.5 1.5 0 0 1 2.5 18V9A1.5 1.5 0 0 1 4 7.5Z" />
                            <circle cx="12" cy="13" r="3.5" />
                        </svg>
                        <span>Take a photo</span>
                    </a>
                    <input
                        accept="image/jpeg,image/png,image/webp,image/heic,image/heif"
                        aria-label="Upload a clothing photo from your device"
                        className="closet-photo-input"
                        onChange={uploadDevicePhoto}
                        ref={uploadInputRef}
                        type="file"
                    />
                    <button
                        className="closet-photo-upload"
                        disabled={uploadStatus === 'uploading'}
                        onClick={() => uploadInputRef.current?.click()}
                        type="button"
                    >
                        {uploadStatus === 'uploading' ? 'Analyzing photo…' : 'upload photo from device'}
                    </button>
                </div>
                {uploadError && <p aria-live="assertive" className="wardrobe-error">{uploadError}</p>}
                {uploadStatus === 'saved' && (
                    <p aria-live="polite" className="photo-upload-success">Photo analyzed and saved to your wardrobe.</p>
                )}
                {wardrobeStatus === 'loading' && <p aria-live="polite">Loading your wardrobe…</p>}
                {wardrobeStatus === 'error' && <p aria-live="assertive" className="wardrobe-error">{wardrobeError}</p>}
                {deleteError && <p aria-live="assertive" className="wardrobe-error">{deleteError}</p>}
                {wardrobeStatus === 'loaded' && clothingItems.length === 0 && (
                    <p className="wardrobe-empty">Your wardrobe is empty. Take a photo of a clothing item to get started.</p>
                )}
                {clothingItems.length > 0 && (
                    <>
                        <div className="closet-grid">
                            {clothingItems.map((item) => (
                                <article className="closet-item" key={item.id}>
                                    <div className="closet-item-frame">
                                        <div className="closet-item-image">
                                            <ClothingImage item={item} />
                                        </div>
                                        <button
                                            aria-label={`Delete ${item.analysis.name} from your wardrobe`}
                                            className="closet-item-delete"
                                            disabled={deletingItemId === item.id}
                                            onClick={() => deleteClothingItem(item)}
                                            type="button"
                                        >
                                            <svg aria-hidden="true" fill="none" viewBox="0 0 24 24">
                                                <path d="m7 7 10 10M17 7 7 17" />
                                            </svg>
                                        </button>
                                        <div className="closet-item-caption">
                                            <h2>{item.analysis.name}</h2>
                                        </div>
                                    </div>
                                </article>
                            ))}
                        </div>
                        <section aria-labelledby="outfit-title" className="outfit-generator">
                            <div>
                                <p className="closet-eyebrow">Style it</p>
                                <h2 id="outfit-title">Generate outfits</h2>
                                <p>Choose a style and let AI combine pieces from your wardrobe.</p>
                            </div>
                            <div className="outfit-controls">
                                <label htmlFor="outfit-style">Style preset</label>
                                <select
                                    id="outfit-style"
                                    onChange={(event) => setStylePreset(event.target.value)}
                                    value={stylePreset}
                                >
                                    {stylePresets.map((preset) => (
                                        <option key={preset.value} value={preset.value}>{preset.label}</option>
                                    ))}
                                </select>
                                <button
                                    disabled={outfitStatus === 'loading'}
                                    onClick={generateOutfits}
                                    type="button"
                                >
                                    {outfitStatus === 'loading' ? 'Generating…' : 'Get outfit ideas'}
                                </button>
                            </div>
                            {outfitError && <p aria-live="assertive" className="wardrobe-error">{outfitError}</p>}
                            {outfitResult && (
                                <div aria-live="polite" className="outfit-results">
                                    {outfitResult.message && <p>{outfitResult.message}</p>}
                                    {outfitResult.outfits.map((outfit) => (
                                        <article className="outfit-result" key={`${outfit.name}-${outfit.clothingIds.join('-')}`}>
                                            <h3>{outfit.name}</h3>
                                            <p>{outfit.explanation}</p>
                                            <div className="outfit-items">
                                                {outfit.clothingIds.map((id) => {
                                                    const item = clothingItems.find((clothing) => clothing.id === id);
                                                    return item ? (
                                                        <ClothingImage item={item} key={id} />
                                                    ) : null;
                                                })}
                                            </div>
                                            <OutfitPreview clothingItems={clothingItems} outfit={outfit} />
                                        </article>
                                    ))}
                                </div>
                            )}
                        </section>
                    </>
                )}
            </section>
        </main>
    );
}

export default BodyScanner;
