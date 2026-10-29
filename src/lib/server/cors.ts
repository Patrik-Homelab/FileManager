import { ORIGIN } from '$env/static/private';

/**
 * Checks whether the given origin is allowed based on:
 * - configured ORIGIN in environment
 * - localhost / 127.0.0.1 / ::1
 * - patrick115.eu and its subdomains (*.patrick115.eu)
 * - mintel.cz and its subdomains (*.mintel.cz)
 * - botrix.live and its subdomains (*.botrix.live)
 */
export function isAllowedOrigin(origin: string | null): boolean {
    if (!origin) return false;

    try {
        const parsed = new URL(origin);
        const host = parsed.hostname.toLowerCase();

        // Check configured ORIGIN from env
        if (ORIGIN) {
            try {
                const originUrl = new URL(ORIGIN);
                if (originUrl.origin.toLowerCase() === parsed.origin.toLowerCase()) {
                    return true;
                }
            } catch {
                if (ORIGIN.toLowerCase() === origin.toLowerCase()) {
                    return true;
                }
            }
        }

        // Local development
        if (host === 'localhost' || host === '127.0.0.1' || host === '::1') {
            return true;
        }

        // patrick115.eu and all subdomains (e.g. upload.patrick115.eu)
        if (host === 'patrick115.eu' || host.endsWith('.patrick115.eu')) {
            return true;
        }

        // mintel.cz and all subdomains (e.g. patrik.mintel.cz)
        if (host === 'mintel.cz' || host.endsWith('.mintel.cz')) {
            return true;
        }

        // botrix.live and all subdomains (e.g. alerts.botrix.live)
        if (host === 'botrix.live' || host.endsWith('.botrix.live')) {
            return true;
        }

        return false;
    } catch {
        return false;
    }
}

/**
 * Returns CORS headers to attach to responses.
 * For `/raw/*`, requests from any origin are permitted so assets can be embedded anywhere.
 * For other routes, only allowed origins receive CORS headers.
 */
export function getCorsHeaders(request: Request, isRawPath: boolean): Record<string, string> {
    const origin = request.headers.get('origin');
    const isAllowed = isAllowedOrigin(origin);

    const allowed = isRawPath || isAllowed;
    if (!allowed) {
        return {};
    }

    const allowOrigin = origin || (isRawPath ? '*' : '');
    if (!allowOrigin) {
        return {};
    }

    const headers: Record<string, string> = {
        'Access-Control-Allow-Origin': allowOrigin,
        'Access-Control-Allow-Methods': 'GET, POST, PUT, PATCH, DELETE, OPTIONS, HEAD',
        'Access-Control-Allow-Headers':
            request.headers.get('access-control-request-headers') ||
            'Content-Type, Authorization, Range, X-Requested-With',
        'Access-Control-Expose-Headers':
            'Content-Length, Content-Range, Content-Type, Content-Disposition, Accept-Ranges',
        'Access-Control-Max-Age': '86400'
    };

    if (allowOrigin !== '*') {
        headers['Access-Control-Allow-Credentials'] = 'true';
    }

    // Crucial for Private Network Access (PNA) in Chromium / OBS Browser
    const isPnaRequest = request.headers.get('access-control-request-private-network') === 'true';
    if (isPnaRequest || isRawPath || isAllowed) {
        headers['Access-Control-Allow-Private-Network'] = 'true';
    }

    return headers;
}
