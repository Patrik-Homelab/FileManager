import { error, type Handle } from '@sveltejs/kit';
import { getCorsHeaders, isAllowedOrigin } from './lib/server/cors';

export const handle: Handle = async ({ event, resolve }) => {
    const { request, url } = event;

    const allowedPaths = ['/api/upload'];
    const isRaw = url.pathname.startsWith('/raw/');
    const origin = request.headers.get('origin');
    const isAllowed = isAllowedOrigin(origin);

    // Handle OPTIONS preflight requests immediately
    if (request.method === 'OPTIONS') {
        if (isRaw || isAllowed) {
            const corsHeaders = getCorsHeaders(request, isRaw);
            return new Response(null, {
                status: 204,
                headers: {
                    ...corsHeaders,
                    Vary: 'Origin, Access-Control-Request-Headers, Access-Control-Request-Method, Access-Control-Request-Private-Network'
                }
            });
        }
    }

    const isFormPost =
        request.method === 'POST' ||
        request.method === 'PUT' ||
        request.method === 'PATCH' ||
        request.method === 'DELETE';

    const contentType = request.headers.get('content-type') ?? '';
    const isFormType =
        contentType.includes('application/x-www-form-urlencoded') ||
        contentType.includes('multipart/form-data') ||
        contentType.includes('text/plain');

    if (isFormPost && isFormType && process.env.NODE_ENV === 'production') {
        if (!allowedPaths.includes(url.pathname) && !url.pathname.startsWith('/api/folder/')) {
            if (!origin || !isAllowed) {
                error(403, 'Cross-site POST form submissions are forbidden');
            }
        }
    }

    const response = await resolve(event);

    // Apply CORS and PNA headers to the response
    const corsHeaders = getCorsHeaders(request, isRaw);
    for (const [key, value] of Object.entries(corsHeaders)) {
        response.headers.set(key, value);
    }

    const currentVary = response.headers.get('Vary');
    if (currentVary) {
        if (!currentVary.toLowerCase().includes('origin')) {
            response.headers.set('Vary', `${currentVary}, Origin`);
        }
    } else {
        response.headers.set('Vary', 'Origin');
    }

    return response;
};
