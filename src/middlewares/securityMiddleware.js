const crypto = require('crypto');

// ==========================================
// 1. RATE LIMITER PARA LOGIN (Fuerza bruta)
// ==========================================
const intentosLogin = new Map();
const VENTANA_MS = 15 * 60 * 1000; // 15 minutos
const MAX_INTENTOS = 5;

const loginRateLimiter = (req, res, next) => {
    const ip = req.ip || req.connection.remoteAddress || 'desconocida';
    const ahora = Date.now();
    const registro = intentosLogin.get(ip);

    if (!registro || ahora > registro.expiraEn) {
        intentosLogin.set(ip, { contador: 1, expiraEn: ahora + VENTANA_MS });
        return next();
    }

    if (registro.contador >= MAX_INTENTOS) {
        const minutosRestantes = Math.ceil((registro.expiraEn - ahora) / 60000);
        return res.status(429).json({
            success: false,
            message: `Demasiados intentos de inicio de sesión. Intenta nuevamente en ${minutosRestantes} minuto(s).`
        });
    }

    registro.contador += 1;
    intentosLogin.set(ip, registro);
    next();
};

// ==========================================
// 2. PROTECCIÓN CSRF (Synchronizer Token)
// ==========================================
const csrfMiddleware = (req, res, next) => {
    if (!req.session) return next();

    if (!req.session.csrfToken) {
        req.session.csrfToken = crypto.randomBytes(32).toString('hex');
    }

    res.locals.csrfToken = req.session.csrfToken;

    const metodosSeguros = ['GET', 'HEAD', 'OPTIONS'];
    if (metodosSeguros.includes(req.method)) {
        return next();
    }

    const tokenRecibido = (req.body && req.body._csrf) || req.headers['x-csrf-token'];

    if (!tokenRecibido || tokenRecibido !== req.session.csrfToken) {
        const esperaJson = req.is('application/json') || (req.headers.accept && req.headers.accept.includes('application/json'));
        if (esperaJson) {
            return res.status(403).json({
                success: false,
                message: 'Token de seguridad (CSRF) inválido o expirado. Recarga la página e intenta nuevamente.'
            });
        }
        return res.status(403).send('Solicitud bloqueada por seguridad (CSRF inválido). Recarga la página e intenta nuevamente.');
    }

    next();
};

module.exports = { loginRateLimiter, csrfMiddleware };