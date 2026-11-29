const db = require('../infrastructure/database/db');
const bcrypt = require('bcryptjs');
const crypto = require('crypto');

const hashToken = (token) => crypto.createHash('sha256').update(String(token)).digest('hex');

const registrarUsuario = async (req, res) => {
    try {
        const { nombres, username, email, telefono, password } = req.body;
        const usernameLimpio = (username || '').trim();
        const emailLimpio = (email || '').trim().toLowerCase();

        // Validar username
        if (!/^[a-zA-Z0-9_.-]{3,30}$/.test(usernameLimpio)) {
            return res.status(400).json({
                success: false,
                message: 'El nombre de usuario debe tener entre 3 y 30 caracteres (solo letras, números, puntos o guiones).'
            });
        }

        // MIF-108: Validación de seguridad de contraseña
        const passwordRegex = /^(?=.*[A-Za-z])(?=.*\d)[A-Za-z\d@$!%*#?&.]{8,}$/;
        if (!password || !passwordRegex.test(password)) {
            return res.status(400).json({
                success: false,
                message: 'La contraseña debe tener al menos 8 caracteres, e incluir como mínimo una letra y un número.'
            });
        }

        const [usuariosExistentes] = await db.query(
            'SELECT email, username FROM Usuario WHERE email = ? OR username = ?',
            [emailLimpio, usernameLimpio]
        );
        if (usuariosExistentes.length > 0) {
            const repetidoEmail = usuariosExistentes.some(u => u.email === emailLimpio);
            return res.status(400).json({
                success: false,
                message: repetidoEmail ? 'El correo electrónico ya está registrado.' : 'Ese nombre de usuario ya está en uso.'
            });
        }

        const salt = await bcrypt.genSalt(10);
        const hashedPassword = await bcrypt.hash(password, salt);

        await db.query(
            'INSERT INTO Usuario (nombres, username, email, telefono, password) VALUES (?, ?, ?, ?, ?)',
            [(nombres || '').trim(), usernameLimpio, emailLimpio, telefono || null, hashedPassword]
        );

        res.json({ success: true, redirect: '/login?mensaje=Cuenta creada exitosamente. Ahora puedes iniciar sesión.' });

    } catch (error) {
        console.error('❌ Error en el registro:', error.message);
        res.status(500).json({ success: false, message: 'Error interno del servidor al registrar' });
    }
};

const iniciarSesion = async (req, res) => {
    try {
        const { email, password } = req.body;
        const [usuarios] = await db.query('SELECT * FROM Usuario WHERE email = ?', [email]);

        if (usuarios.length === 0) {
            return res.status(401).json({ success: false, message: 'Correo o contraseña incorrectos.' });
        }

        const usuario = usuarios[0];

        if (usuario.estado === 'inhabilitado') {
            return res.status(403).json({ success: false, message: 'Tu cuenta ha sido inhabilitada por un administrador.' });
        }

        const contrasenaValida = await bcrypt.compare(password, usuario.password);
        if (!contrasenaValida) {
            return res.status(401).json({ success: false, message: 'Correo o contraseña incorrectos.' });
        }

        req.session.id_usuario = usuario.id_usuario;
        req.session.userId = usuario.id_usuario;
        req.session.user = {
            id_usuario: usuario.id_usuario,
            nombre: usuario.nombres,
            username: usuario.username,
            email: usuario.email,
            telefono: usuario.telefono,
            tipo_perfil: usuario.tipo_perfil,
            estado: usuario.estado
        };

        console.log(`✅ Sesión iniciada para: ${usuario.nombres} (${usuario.email}) - Rol: ${usuario.tipo_perfil}`);

        req.session.save((err) => {
            if (err) {
                return res.status(500).json({ success: false, message: 'Error interno del servidor al guardar sesión' });
            }
            res.json({ success: true, redirect: usuario.tipo_perfil === 'admin' ? '/admin' : '/foros' });
        });

    } catch (error) {
        res.status(500).json({ success: false, message: 'Error interno del servidor al iniciar sesión' });
    }
};

const cerrarSesion = (req, res) => {
    req.session.destroy((err) => {
        if (err) {
            console.error('❌ Error al cerrar sesión:', err);
            return res.status(500).send('Error al cerrar sesión');
        }
        res.clearCookie('connect.sid');
        console.log('🚪 Sesión cerrada correctamente');
        res.redirect('/login');
    });
};

const solicitarRecuperacion = async (req, res) => {
    try {
        const { email } = req.body;
        const [usuarios] = await db.query('SELECT id_usuario FROM Usuario WHERE email = ?', [email]);

        if (usuarios.length > 0) {
            const tokenPlano = crypto.randomBytes(32).toString('hex');
            const tokenHasheado = hashToken(tokenPlano);
            const expireDate = new Date(Date.now() + 60 * 60 * 1000);

            await db.query(
                'UPDATE Usuario SET reset_token = ?, reset_expires = ? WHERE id_usuario = ?',
                [tokenHasheado, expireDate, usuarios[0].id_usuario]
            );

            const resetLink = `${req.protocol}://${req.get('host')}/restablecer?token=${tokenPlano}`;
            console.log('\n=============================================');
            console.log('SIMULACION DE CORREO DE RECUPERACION');
            console.log(`Para: ${email}`);
            console.log(`Enlace de recuperacion: ${resetLink}`);
            console.log('=============================================\n');
        }

        res.render('recuperar', {
            mensaje: 'Si el correo existe, se enviaran las instrucciones de recuperacion.'
        });
    } catch (error) {
        console.error('❌ Error al solicitar recuperación:', error.message);
        res.status(500).render('recuperar', {
            error: 'No fue posible procesar la solicitud. Intenta nuevamente.'
        });
    }
};

const mostrarRestablecimiento = async (req, res) => {
    const { token } = req.query;
    if (!token) return res.redirect('/login');

    try {
        const tokenHasheado = hashToken(token);
        const [usuarios] = await db.query(
            'SELECT id_usuario FROM Usuario WHERE reset_token = ? AND reset_expires > NOW()',
            [tokenHasheado]
        );

        if (usuarios.length === 0) {
            return res.render('restablecer', {
                token: null,
                error: 'El enlace es invalido o ha expirado. Solicita uno nuevo.'
            });
        }

        res.render('restablecer', { token, error: null });
    } catch (error) {
        console.error('❌ Error al validar el token de recuperación:', error.message);
        res.status(500).render('restablecer', {
            token: null,
            error: 'No fue posible validar el enlace. Intenta nuevamente.'
        });
    }
};

const restablecerPassword = async (req, res) => {
    const { token, nuevaPassword, confirmarPassword } = req.body;
    const passwordRegex = /^(?=.*[A-Za-z])(?=.*\d)[A-Za-z\d@$!%*#?&.]{8,}$/;

    try {
        const tokenHasheado = hashToken(token || '');
        const [usuarios] = await db.query(
            'SELECT id_usuario FROM Usuario WHERE reset_token = ? AND reset_expires > NOW()',
            [tokenHasheado]
        );

        if (usuarios.length === 0) {
            return res.render('restablecer', {
                token: null,
                error: 'El enlace ha expirado. Solicita uno nuevo.'
            });
        }

        if (!passwordRegex.test(nuevaPassword || '') || nuevaPassword !== confirmarPassword) {
            return res.render('restablecer', {
                token,
                error: 'Las contrasenas deben coincidir y tener al menos 8 caracteres, una letra y un numero.'
            });
        }

        const hashedPassword = await bcrypt.hash(nuevaPassword, 10);
        await db.query(
            'UPDATE Usuario SET password = ?, reset_token = NULL, reset_expires = NULL WHERE id_usuario = ?',
            [hashedPassword, usuarios[0].id_usuario]
        );

        res.redirect('/login?mensaje=Clave actualizada correctamente');
    } catch (error) {
        console.error('❌ Error al restablecer contraseña:', error.message);
        res.status(500).render('restablecer', {
            token: null,
            error: 'No fue posible actualizar la contraseña.'
        });
    }
};

module.exports = {
    registrarUsuario,
    iniciarSesion,
    cerrarSesion,
    solicitarRecuperacion,
    mostrarRestablecimiento,
    restablecerPassword
};