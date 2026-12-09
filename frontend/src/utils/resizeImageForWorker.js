const maxImageDimension = 511;
const maxInputSize = 10 * 1024 * 1024;

export async function resizeImageForWorker(image) {
    if (!image || typeof image.type !== 'string' || !image.type.startsWith('image/')) {
        throw new Error('Choose a valid image file.');
    }
    if (image.size > maxInputSize) {
        throw new Error('Reference images must be 10 MB or smaller.');
    }

    let bitmap;
    try {
        bitmap = await createImageBitmap(image);
    } catch {
        throw new Error('The reference image could not be read. Use a JPEG, PNG, or WebP image.');
    }

    try {
        const scale = Math.min(
            maxImageDimension / bitmap.width,
            maxImageDimension / bitmap.height,
            1
        );
        const canvas = document.createElement('canvas');
        canvas.width = Math.max(1, Math.floor(bitmap.width * scale));
        canvas.height = Math.max(1, Math.floor(bitmap.height * scale));
        const context = canvas.getContext('2d');
        if (!context) {
            throw new Error('Could not prepare the reference image.');
        }
        context.drawImage(bitmap, 0, 0, canvas.width, canvas.height);

        const resizedImage = await new Promise((resolve) => {
            canvas.toBlob(resolve, 'image/jpeg', 0.9);
        });
        if (!resizedImage) {
            throw new Error('Could not prepare the reference image.');
        }
        return resizedImage;
    } finally {
        bitmap.close();
    }
}
