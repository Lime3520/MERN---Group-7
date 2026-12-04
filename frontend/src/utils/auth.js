export function getAuthorizationHeader() {
    const storedToken = sessionStorage.getItem('authToken')?.trim() || '';
    const token = storedToken.replace(/^Bearer\s+/i, '').trim();

    if (!token) {
        throw new Error('Your login session is missing. Please log in again.');
    }

    return ['Bearer', token].join(' ');
}
