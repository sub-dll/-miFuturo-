const db = require('../infrastructure/database/db');
const bcrypt = require('bcryptjs');

// Columnas que se envían a la vista
const COLUMNAS_PERFIL = 'id_usuario, nombres, apellidos, email, telefono, username, avatar_url, tipo_perfil, biografia';

// Campos que el formulario del perfil puede modificar
const CAMPOS_EDITABLES = ['email', 'telefono', 'username', 'password', 'biografia'];

const NOMBRES_CAMPOS = {
    email: 'correo electrónico',
    telefono: 'número de teléfono',
    username: 'nombre de usuario',
    password: 'contraseña',
    biografia: 'biografía'
};

// ==========================================
// Helper: obtiene el ID de la sesión activa
// ==========================================
const obtenerIdSesion = (req) => req.session?.userId || req.session?.id_usuario;

// ==========================================
// Helper: SELECT del usuario por ID
// ==========================================
const buscarUsuarioPorId = async (idUsuario) => {
    const [filas] = await db.query(
        `SELECT ${COLUMNAS_PERFIL} FROM Usuario WHERE id_usuario = ?`,
        [idUsuario]
    );
    return filas[0] || null;
};

// ==========================================
// Helper: renderiza la vista del perfil
// ==========================================
const renderPerfil = (res, usuario, { error = null, exito = null, status = 200 } = {}) => {
    return res.status(status).render('perfil-cuenta', { usuario, error, exito });
};

// ==========================================
// Validaciones del backend
// ==========================================
const validarCampo = (campo, valor) => {
    if (!CAMPOS_EDITABLES.includes(campo)) {
        return 'El campo que intentas modificar no es válido.';
    }
    if (valor === '') {
        return `El ${NOMBRES_CAMPOS[campo]} no puede estar vacío.`;
    }
    switch (campo) {
        case 'email':
            if (valor.length > 100 || !/^[^\s@]+@[^\s@]+\.[^\s@]+$/.test(valor)) {
                return 'El correo electrónico no tiene un formato válido.';
            }
            break;
        case 'telefono':
            if (!/^\+?\d{8,15}$/.test(valor.replace(/[\s-]/g, ''))) {
                return 'El teléfono debe tener entre 8 y 15 dígitos (puede empezar con +).';
            }
            break;
        case 'username':
            if (!/^[\p{L}\p{N}_. -]{3,50}$/u.test(valor)) {
                return 'El nombre de usuario debe tener entre 3 y 50 caracteres (letras, números, espacios, _ . -).';
            }
            break;
        case 'password':
            if (valor.length < 8) {
                return 'La contraseña debe tener al menos 8 caracteres.';
            }
            break;
        case 'biografia':
            if (valor.length > 280) {
                return 'La biografía no puede exceder los 280 caracteres.';
            }
            break;
    }
    return null;
};

// ==========================================
// GET /perfil
// ==========================================
const obtenerPerfil = async (req, res) => {
    try {
        const usuario = await buscarUsuarioPorId(obtenerIdSesion(req));

        if (!usuario) {
            return req.session.destroy(() => res.redirect('/login'));
        }

        const exito = req.query.ok && NOMBRES_CAMPOS[req.query.ok]
            ? `Se ha modificado tu ${NOMBRES_CAMPOS[req.query.ok]} correctamente.`
            : null;

        return renderPerfil(res, usuario, { exito });
    } catch (error) {
        console.error('❌ Error al cargar el perfil:', error.message);
        return res.status(500).send('Error interno del servidor al cargar el perfil');
    }
};

// ==========================================
// POST /perfil/actualizar
// ==========================================
const actualizarPerfil = async (req, res) => {
    const idUsuario = obtenerIdSesion(req);

    try {
        const usuario = await buscarUsuarioPorId(idUsuario);
        if (!usuario) {
            return req.session.destroy(() => res.redirect('/login'));
        }

        const campo = String(req.body.campo || '');
        let valor = String(req.body.valor ?? '');
        if (campo === 'password') {
            const { password_actual } = req.body;
            const [rows] = await db.query('SELECT password FROM Usuario WHERE id_usuario = ?', [idUsuario]);

            if (!password_actual || rows.length === 0) {
                return renderPerfil(res, usuario, { error: 'Debes ingresar tu contraseña actual.', status: 400 });
            }

            const coincide = await bcrypt.compare(password_actual, rows[0].password);
            if (!coincide) {
                return renderPerfil(res, usuario, { error: 'La contraseña actual es incorrecta.', status: 400 });
            }
        }
        if (campo === 'email') valor = valor.toLowerCase();

        // 1. Validaciones
        const errorValidacion = validarCampo(campo, valor);
        if (errorValidacion) {
            return renderPerfil(res, usuario, { error: errorValidacion, status: 400 });
        }

        // 2. Comprobar duplicados en email o username
        if (campo === 'email' || campo === 'username') {
            const [duplicados] = await db.query(
                `SELECT id_usuario FROM Usuario WHERE ${campo} = ? AND id_usuario <> ?`,
                [valor, idUsuario]
            );
            if (duplicados.length > 0) {
                const mensaje = campo === 'email'
                    ? 'Ese correo electrónico ya está registrado por otro usuario.'
                    : 'Ese nombre de usuario ya está en uso.';
                return renderPerfil(res, usuario, { error: mensaje, status: 409 });
            }
        }

        // 3. Encriptar contraseña
        if (campo === 'password') {
            valor = await bcrypt.hash(valor, 10);
        }

        // 4. Actualizar en BD
        await db.query(`UPDATE Usuario SET ${campo} = ? WHERE id_usuario = ?`, [valor, idUsuario]);

        console.log(`✅ Usuario ${idUsuario} actualizó su ${campo}`);

        return res.redirect(`/perfil?ok=${campo}`);

    } catch (error) {
        if (error.code === 'ER_DUP_ENTRY') {
            const usuario = await buscarUsuarioPorId(idUsuario).catch(() => null);
            if (usuario) {
                return renderPerfil(res, usuario, { error: 'Ese valor ya está en uso por otro usuario.', status: 409 });
            }
        }
        console.error('❌ Error al actualizar el perfil:', error.message);
        return res.status(500).send('Error interno del servidor al actualizar el perfil');
    }
};

// ==========================================
// GET /perfil/general
// ==========================================
const obtenerPerfilGeneral = async (req, res) => {
    try {
        const usuario = await buscarUsuarioPorId(obtenerIdSesion(req));
        if (!usuario) {
            return req.session.destroy(() => res.redirect('/login'));
        }
        return res.render('perfil-general', { usuario, exito: null, error: null });
    } catch (error) {
        console.error('❌ Error al cargar perfil general:', error.message);
        return res.status(500).send('Error interno');
    }
};

// ==========================================
// POST /perfil/preferencias/idioma
// ==========================================
const actualizarIdioma = async (req, res) => {
    const idUsuario = obtenerIdSesion(req);

    if (!idUsuario) {
        return res.status(401).json({ ok: false, error: 'Usuario no autenticado' });
    }

    const { idioma } = req.body;

    if (!idioma) {
        return res.status(400).json({ ok: false, error: 'El idioma es obligatorio' });
    }

    try {
        await db.query(
            `INSERT INTO configuracion (id_usuario, idioma)
             VALUES (?, ?)
             ON DUPLICATE KEY UPDATE idioma = VALUES(idioma)`,
            [idUsuario, idioma]
        );

        console.log(`✅ Idioma actualizado a '${idioma}' para el usuario ${idUsuario}`);
        return res.json({ ok: true, mensaje: 'Idioma actualizado correctamente', idioma });
    } catch (error) {
        console.error('❌ Error al actualizar el idioma:', error.message);
        return res.status(500).json({ ok: false, error: 'Error al actualizar el idioma en la base de datos' });
    }
};

// ==========================================
// POST /perfil/cuenta/actualizar (Modal Global)
// ==========================================
const actualizarCuentaModal = async (req, res) => {
    const idUsuario = obtenerIdSesion(req);

    try {
        const email = String(req.body.email || '').trim().toLowerCase();
        const telefono = String(req.body.telefono || '').trim();
        const username = String(req.body.username || '').trim();
        const biografia = String(req.body.biografia || '').trim();
        const passwordActual = String(req.body.password_actual || '');
        const nuevaPassword = String(req.body.password || '');

        if (!email || !/^[^\s@]+@[^\s@]+\.[^\s@]+$/.test(email)) {
            return res.status(400).json({ success: false, message: 'El correo electrónico no tiene un formato válido.' });
        }

        if (username && !/^[\p{L}\p{N}_. -]{3,50}$/u.test(username)) {
            return res.status(400).json({ success: false, message: 'El nombre de usuario debe tener entre 3 y 50 caracteres válidos.' });
        }

        // Comprobar duplicados de email o username
        const [duplicados] = await db.query(
            'SELECT email, username FROM Usuario WHERE (email = ? OR (username = ? AND ? <> "")) AND id_usuario <> ?',
            [email, username, username, idUsuario]
        );
        if (duplicados.length > 0) {
            const repetidoEmail = duplicados.some(u => u.email === email);
            return res.status(409).json({
                success: false,
                message: repetidoEmail ? 'Ese correo ya está en uso.' : 'Ese nombre de usuario ya está en uso.'
            });
        }

        let nuevoHash = null;

        // Si el usuario quiere cambiar su contraseña, exigir y verificar la actual
        if (nuevaPassword.length > 0) {
            if (!passwordActual) {
                return res.status(400).json({ success: false, message: 'Debes ingresar tu contraseña actual para poder cambiarla.' });
            }

            const passwordRegex = /^(?=.*[A-Za-z])(?=.*\d)[A-Za-z\d@$!%*#?&.]{8,}$/;
            if (!passwordRegex.test(nuevaPassword)) {
                return res.status(400).json({
                    success: false,
                    message: 'La nueva contraseña debe tener al menos 8 caracteres, una letra y un número.'
                });
            }

            const [rows] = await db.query('SELECT password FROM Usuario WHERE id_usuario = ?', [idUsuario]);
            if (rows.length === 0) {
                return res.status(404).json({ success: false, message: 'Usuario no encontrado.' });
            }

            const coincide = await bcrypt.compare(passwordActual, rows[0].password);
            if (!coincide) {
                return res.status(400).json({ success: false, message: 'La contraseña actual es incorrecta.' });
            }

            nuevoHash = await bcrypt.hash(nuevaPassword, 10);
        }

        if (nuevoHash) {
            await db.query(
                'UPDATE Usuario SET email = ?, telefono = ?, username = ?, biografia = ?, password = ? WHERE id_usuario = ?',
                [email, telefono || null, username || null, biografia || null, nuevoHash, idUsuario]
            );
        } else {
            await db.query(
                'UPDATE Usuario SET email = ?, telefono = ?, username = ?, biografia = ? WHERE id_usuario = ?',
                [email, telefono || null, username || null, biografia || null, idUsuario]
            );
        }

        // Sincronizar sesión
        if (req.session.user) {
            req.session.user.email = email;
            req.session.user.telefono = telefono || null;
            req.session.user.username = username || null;
            req.session.user.biografia = biografia || null;
        }

        req.session.save(() => {
            res.json({ success: true, message: 'Datos de cuenta actualizados correctamente.' });
        });
    } catch (error) {
        console.error('❌ Error al actualizar cuenta desde modal:', error.message);
        res.status(500).json({ success: false, message: 'Error interno al actualizar la cuenta.' });
    }
};

// ==========================================
// POST /perfil/verificar-password (Paso 1)
// ==========================================
const verificarPasswordActual = async (req, res) => {
    const idUsuario = obtenerIdSesion(req);
    try {
        const passwordActual = String(req.body.password_actual || '');
        if (!passwordActual) {
            return res.status(400).json({ success: false, message: 'Ingresa tu contraseña actual.' });
        }

        const [rows] = await db.query('SELECT password FROM Usuario WHERE id_usuario = ?', [idUsuario]);
        if (rows.length === 0) {
            return res.status(404).json({ success: false, message: 'Usuario no encontrado.' });
        }

        const coincide = await bcrypt.compare(passwordActual, rows[0].password);
        if (!coincide) {
            return res.status(400).json({ success: false, message: 'La contraseña actual es incorrecta.' });
        }

        return res.json({ success: true, message: 'Contraseña verificada. Ahora ingresa tu nueva contraseña.' });
    } catch (error) {
        console.error('❌ Error al verificar contraseña actual:', error.message);
        return res.status(500).json({ success: false, message: 'Error interno al verificar la contraseña.' });
    }
};

// ==========================================
// POST /perfil/cambiar-password (Paso 2)
// ==========================================
const cambiarPasswordModal = async (req, res) => {
    const idUsuario = obtenerIdSesion(req);
    try {
        const passwordActual = String(req.body.password_actual || '');
        const nuevaPassword = String(req.body.nueva_password || '');
        const confirmarPassword = String(req.body.confirmar_password || '');

        const [rows] = await db.query('SELECT password FROM Usuario WHERE id_usuario = ?', [idUsuario]);
        if (rows.length === 0) {
            return res.status(404).json({ success: false, message: 'Usuario no encontrado.' });
        }

        // Revalidar la contraseña actual en servidor por seguridad
        const coincide = await bcrypt.compare(passwordActual, rows[0].password);
        if (!coincide) {
            return res.status(400).json({ success: false, message: 'La contraseña actual es incorrecta.' });
        }

        const passwordRegex = /^(?=.*[A-Za-z])(?=.*\d)[A-Za-z\d@$!\%*#?&.]{8,}$/;
        if (!passwordRegex.test(nuevaPassword)) {
            return res.status(400).json({
                success: false,
                message: 'La nueva contraseña debe tener al menos 8 caracteres, una letra y un número.'
            });
        }

        if (nuevaPassword !== confirmarPassword) {
            return res.status(400).json({ success: false, message: 'Las contraseñas nuevas no coinciden.' });
        }

        const nuevoHash = await bcrypt.hash(nuevaPassword, 10);
        await db.query('UPDATE Usuario SET password = ? WHERE id_usuario = ?', [nuevoHash, idUsuario]);

        return res.json({ success: true, message: '¡Contraseña actualizada correctamente!' });
    } catch (error) {
        console.error('❌ Error al cambiar contraseña:', error.message);
        return res.status(500).json({ success: false, message: 'Error interno al actualizar la contraseña.' });
    }
};

module.exports = {
    obtenerPerfil,
    actualizarPerfil,
    actualizarCuentaModal,
    verificarPasswordActual,
    cambiarPasswordModal,
    obtenerPerfilGeneral,
    actualizarIdioma
};