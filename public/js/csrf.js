(() => {
    const meta = document.querySelector('meta[name="csrf-token"]');
    const token = meta ? meta.getAttribute('content') : '';
    if (!token) return;

    // 1. Inyectar _csrf en todos los formularios POST
    const inyectarEnFormularios = () => {
        document.querySelectorAll('form').forEach((form) => {
            const method = (form.getAttribute('method') || 'GET').toUpperCase();
            if (method === 'POST' && !form.querySelector('input[name="_csrf"]')) {
                const input = document.createElement('input');
                input.type = 'hidden';
                input.name = '_csrf';
                input.value = token;
                form.appendChild(input);
            }
        });
    };

    if (document.readyState === 'loading') {
        document.addEventListener('DOMContentLoaded', inyectarEnFormularios);
    } else {
        inyectarEnFormularios();
    }

    // 2. Adjuntar x-csrf-token automáticamente en cada fetch() POST/PUT/DELETE
    const fetchOriginal = window.fetch;
    window.fetch = (url, options = {}) => {
        const method = (options.method || 'GET').toUpperCase();
        if (!['GET', 'HEAD', 'OPTIONS'].includes(method)) {
            options.headers = new Headers(options.headers || {});
            if (!options.headers.has('x-csrf-token')) {
                options.headers.set('x-csrf-token', token);
            }
        }
        return fetchOriginal(url, options);
    };
})();