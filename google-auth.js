(() => {
    const clientId = '873751568520-28gl0d391epfqp6i0vujepkdc5nntkg6.apps.googleusercontent.com';
    const button = document.getElementById('google-auth');
    const modal = document.getElementById('amodal');
    const error = document.getElementById('auth-error');
    const decoder = new TextDecoder();
    let challenge = null;
    let generation = 0;

    function decodeBase64Url(value) {
        return Uint8Array.from(atob(value.replace(/-/g, '+').replace(/_/g, '/')), char => char.charCodeAt(0));
    }

    async function verifyCredential(token, nonce) {
        const parts = typeof token === 'string' ? token.split('.') : [];
        if (parts.length !== 3) throw new Error('Invalid credential');
        const [headerPart, payloadPart, signature] = parts;
        const header = JSON.parse(decoder.decode(decodeBase64Url(headerPart)));
        const claims = JSON.parse(decoder.decode(decodeBase64Url(payloadPart)));
        const now = Math.floor(Date.now() / 1000);
        if (header.alg !== 'RS256' || typeof header.kid !== 'string' ||
            !['accounts.google.com', 'https://accounts.google.com'].includes(claims.iss) ||
            claims.aud !== clientId || claims.nonce !== nonce ||
            !Number.isFinite(claims.exp) || claims.exp <= now ||
            !Number.isFinite(claims.iat) || claims.iat > now + 60 ||
            typeof claims.sub !== 'string' || !/^[0-9]{1,64}$/.test(claims.sub) ||
            claims.email_verified !== true) throw new Error('Unexpected credential claims');

        const response = await fetch('https://www.googleapis.com/oauth2/v3/certs', { credentials: 'omit' });
        if (!response.ok) throw new Error('Google keys unavailable');
        const { keys } = await response.json();
        const signingKey = keys.find(key => key.kid === header.kid && key.kty === 'RSA' && key.use === 'sig');
        if (!signingKey) throw new Error('Google signing key missing');
        const key = await crypto.subtle.importKey('jwk', signingKey, {
            name: 'RSASSA-PKCS1-v1_5',
            hash: 'SHA-256'
        }, false, ['verify']);
        const valid = await crypto.subtle.verify('RSASSA-PKCS1-v1_5', key, decodeBase64Url(signature),
            new TextEncoder().encode(headerPart + '.' + payloadPart));
        if (!valid) throw new Error('Google signature verification failed');
        return claims;
    }

    function render() {
        if (modal.style.display !== 'flex' || !window.google?.accounts?.id || !window.crypto?.subtle) return;
        const attempt = ++generation;
        const nonce = crypto.randomUUID();
        challenge = nonce;
        google.accounts.id.initialize({
            client_id: clientId,
            nonce,
            ux_mode: 'popup',
            callback: async ({ credential }) => {
                if (challenge !== nonce || attempt !== generation || modal.style.display !== 'flex') return;
                challenge = null;
                try {
                    const claims = await verifyCredential(credential, nonce);
                    if (attempt !== generation || modal.style.display !== 'flex') return;
                    loginWithGoogle(claims.sub, claims.given_name || claims.name || tr('Игрок'));
                    if (s.user === 'google:' + claims.sub) startAdmin(credential, claims);
                } catch {
                    if (attempt === generation && modal.style.display === 'flex') {
                        error.textContent = tr('Не удалось подтвердить вход через Google. Попробуй ещё раз.');
                        render();
                    }
                }
            }
        });
        button.replaceChildren();
        google.accounts.id.renderButton(button, {
            theme: 'filled_black',
            shape: 'pill',
            size: 'large',
            text: authMode === 'signup' ? 'signup_with' : 'signin_with',
            locale: document.documentElement.lang
        });
    }

    modal.addEventListener('tap:auth-open', render);
    modal.addEventListener('tap:auth-close', () => {
        generation++;
        challenge = null;
        button.replaceChildren();
    });

    const script = document.createElement('script');
    script.src = 'https://accounts.google.com/gsi/client';
    script.async = true;
    script.addEventListener('load', render);
    script.addEventListener('error', () => {
        if (modal.style.display === 'flex') error.textContent = tr('Google сейчас недоступен. Попробуй позже.');
    });
    document.head.appendChild(script);
})();
