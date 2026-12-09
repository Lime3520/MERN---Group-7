import { useState } from 'react';

function PasswordReset() {
    const token = new URLSearchParams(window.location.search).get('token') || '';
    const [error, setError] = useState('');
    const [success, setSuccess] = useState('');
    const [isSubmitting, setIsSubmitting] = useState(false);

    async function handleSubmit(event) {
        event.preventDefault();
        const formData = new FormData(event.currentTarget);
        const password = formData.get('password');
        const confirmPassword = formData.get('confirmPassword');

        setError('');
        setSuccess('');

        if (password !== confirmPassword) {
            setError('The passwords do not match.');
            return;
        }

        setIsSubmitting(true);

        try {
            const apiBaseUrl = (import.meta.env.VITE_API_BASE_URL || '/api').replace(/\/$/, '');
            const response = await fetch(`${apiBaseUrl}/auth/reset-password`, {
                method: 'POST',
                headers: { 'Content-Type': 'application/json' },
                body: JSON.stringify({ token, password }),
            });
            const result = await response.json().catch(() => ({}));

            if (!response.ok) {
                setError(result.error || result.message || 'The password could not be reset.');
                return;
            }

            window.history.replaceState({}, '', '/reset-password');
            setSuccess(result.message || 'Your password has been reset. You can now sign in.');
        } catch (requestError) {
            setError(
                requestError instanceof TypeError
                    ? 'Could not connect to the server.'
                    : requestError.message
            );
        } finally {
            setIsSubmitting(false);
        }
    }

    return (
        <main className="verification-page">
            <section aria-labelledby="password-reset-title" className="verification-card">
                <p className="verification-brand">Fit'd</p>
                <h1 id="password-reset-title">Reset your password</h1>
                {!token ? (
                    <>
                        <p role="alert">This password reset link is missing its token.</p>
                        <a href="/?auth=login">Return to sign in</a>
                    </>
                ) : (
                    <>
                        <p>Choose a new password with at least 8 characters.</p>
                        <form className="password-reset-form" onSubmit={handleSubmit}>
                            <label>
                                New password
                                <input
                                    autoComplete="new-password"
                                    minLength={8}
                                    name="password"
                                    required
                                    type="password"
                                />
                            </label>
                            <label>
                                Confirm new password
                                <input
                                    autoComplete="new-password"
                                    minLength={8}
                                    name="confirmPassword"
                                    required
                                    type="password"
                                />
                            </label>
                            <button disabled={isSubmitting || Boolean(success)} type="submit">
                                {isSubmitting ? 'Updating password...' : 'Update password'}
                            </button>
                        </form>
                        {error && <p className="password-reset-error" role="alert">{error}</p>}
                        {success && <p className="password-reset-success" role="status">{success}</p>}
                        {success && <a href="/?auth=login">Return to sign in</a>}
                    </>
                )}
            </section>
        </main>
    );
}

export default PasswordReset;
