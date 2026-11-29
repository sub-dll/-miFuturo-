const crypto = require('crypto');
const db = require('../infrastructure/database/db');

const REGIONES_CHILE = [
    'Arica y Parinacota', 'Tarapacá', 'Antofagasta', 'Atacama', 'Coquimbo',
    'Valparaíso', 'Metropolitana de Santiago', "O'Higgins", 'Maule', 'Ñuble',
    'Biobío', 'La Araucanía', 'Los Ríos', 'Los Lagos', 'Aysén', 'Magallanes'
];

// Validar dominios institucionales educativos comunes en Chile (.cl universitarios, .edu, etc.)
const esCorreoInstitucional = (email) => {
    const regex = /^[^\s@]+@([a-z0-9-]+\.)*(edu|edu\.cl|uct\.cl|alu\.uct\.cl|ufro\.cl|ufromail\.cl|udec\.cl|uchile\.cl|uc\.cl|usach\.cl|usm\.cl|pucv\.cl|uv\.cl|utalca\.cl|uach\.cl|ubiobio\.cl|ucsc\.cl|uautonoma\.cl|unab\.cl|udd\.cl|udp\.cl|uai\.cl|uandes\.cl|ust\.cl|santotomas\.cl|inacapmail\.cl|duocuc\.cl|aiep\.cl)$/i;
    return regex.test((email || '').trim());
};

// 1. Listado público de mentores verificados con filtros
const renderListadoMentores = async (req, res) => {
    try {
        const idUniversidad = Number.parseInt(req.query.universidad, 10) || null;
        const idCarrera = Number.parseInt(req.query.carrera, 10) || null;
        const region = typeof req.query.region === 'string' ? req.query.region.trim() : '';

        const condiciones = ['M.verificado = 1', "U.estado = 'activo'"];
        const params = [];

        if (idUniversidad) {
            condiciones.push('M.id_universidad = ?');
            params.push(idUniversidad);
        }
        if (idCarrera) {
            condiciones.push('M.id_carrera_base = ?');
            params.push(idCarrera);
        }
        if (region) {
            condiciones.push('M.region = ?');
            params.push(region);
        }

        const [mentores] = await db.query(`
            SELECT
                M.id_mentor, M.region, M.anio_ingreso, M.biografia, M.disponibilidad, M.verificado,
                U.nombres, U.apellidos, U.username, U.avatar_url,
                Uni.nombre AS nombre_universidad, Uni.logo_url AS uni_logo,
                C.nombre_carrera
            FROM Mentor_Perfil M
            INNER JOIN Usuario U ON M.id_usuario = U.id_usuario
            INNER JOIN Universidad Uni ON M.id_universidad = Uni.id_universidad
            INNER JOIN Carrera_Base C ON M.id_carrera_base = C.id_carrera_base
            WHERE ${condiciones.join(' AND ')}
            ORDER BY M.fecha_creacion DESC
        `, params);

        const [universidades] = await db.query('SELECT id_universidad, nombre FROM Universidad ORDER BY nombre ASC');
        const [carreras] = await db.query('SELECT id_carrera_base, nombre_carrera FROM Carrera_Base ORDER BY nombre_carrera ASC');

        res.render('mentores', {
            mentores,
            universidades,
            carreras,
            regiones: REGIONES_CHILE,
            filtros: { universidad: idUniversidad || '', carrera: idCarrera || '', region }
        });
    } catch (error) {
        console.error('❌ Error al listar mentores:', error);
        res.status(500).send('Error interno al cargar los mentores.');
    }
};

// 2. Perfil público de un mentor verificado
const renderPerfilMentor = async (req, res) => {
    try {
        const idMentor = Number.parseInt(req.params.id, 10);
        if (!Number.isInteger(idMentor) || idMentor <= 0) {
            return res.status(400).send('Identificador de mentor inválido.');
        }

        const [rows] = await db.query(`
            SELECT
                M.*,
                U.nombres, U.apellidos, U.username, U.avatar_url,
                Uni.nombre AS nombre_universidad, Uni.ciudad AS uni_ciudad, Uni.logo_url AS uni_logo,
                C.nombre_carrera
            FROM Mentor_Perfil M
            INNER JOIN Usuario U ON M.id_usuario = U.id_usuario
            INNER JOIN Universidad Uni ON M.id_universidad = Uni.id_universidad
            INNER JOIN Carrera_Base C ON M.id_carrera_base = C.id_carrera_base
            WHERE M.id_mentor = ? AND M.verificado = 1
        `, [idMentor]);

        if (rows.length === 0) {
            return res.status(404).send('Mentor no encontrado o aún no verificado.');
        }

        res.render('mentor-perfil', { mentor: rows[0] });
    } catch (error) {
        console.error('❌ Error al cargar perfil de mentor:', error);
        res.status(500).send('Error interno al cargar el perfil del mentor.');
    }
};

// 3. Vista de postulación / verificación de mentor (requiere sesión)
const renderPostularMentor = async (req, res) => {
    try {
        const usuarioId = req.session.id_usuario || req.session.userId;
        const [miPerfil] = await db.query('SELECT * FROM Mentor_Perfil WHERE id_usuario = ?', [usuarioId]);
        const [universidades] = await db.query('SELECT id_universidad, nombre FROM Universidad ORDER BY nombre ASC');
        const [carreras] = await db.query('SELECT id_carrera_base, nombre_carrera FROM Carrera_Base ORDER BY nombre_carrera ASC');

        res.render('mentor-postular', {
            miPerfil: miPerfil[0] || null,
            universidades,
            carreras,
            regiones: REGIONES_CHILE
        });
    } catch (error) {
        console.error('❌ Error al cargar vista de postulación:', error);
        res.status(500).send('Error interno al cargar el formulario de mentor.');
    }
};

// 4. Enviar postulación y generar código de verificación institucional
const postularMentor = async (req, res) => {
    try {
        const usuarioId = req.session.id_usuario || req.session.userId;
        const { id_universidad, id_carrera_base, region, correo_institucional, anio_ingreso, biografia, disponibilidad } = req.body;

        const correoLimpio = (correo_institucional || '').trim().toLowerCase();

        if (!id_universidad || !id_carrera_base || !region || !correoLimpio) {
            return res.status(400).json({ success: false, message: 'Completa todos los campos obligatorios.' });
        }

        if (!esCorreoInstitucional(correoLimpio)) {
            return res.status(400).json({
                success: false,
                message: 'Debes usar un correo institucional universitario válido (ej: @alu.uct.cl, @ufromail.cl, @udec.cl, @uc.cl).'
            });
        }

        // Verificar que otro usuario no use el mismo correo institucional
        const [duplicado] = await db.query(
            'SELECT id_mentor FROM Mentor_Perfil WHERE correo_institucional = ? AND id_usuario <> ?',
            [correoLimpio, usuarioId]
        );
        if (duplicado.length > 0) {
            return res.status(400).json({ success: false, message: 'Ese correo institucional ya está asociado a otro mentor.' });
        }

        const codigo = String(crypto.randomInt(100000, 999999));

        const [existente] = await db.query('SELECT id_mentor, verificado FROM Mentor_Perfil WHERE id_usuario = ?', [usuarioId]);

        if (existente.length > 0) {
            await db.query(`
                UPDATE Mentor_Perfil
                SET id_universidad = ?, id_carrera_base = ?, region = ?, correo_institucional = ?,
                    anio_ingreso = ?, biografia = ?, disponibilidad = ?, codigo_verificacion = ?, verificado = 0
                WHERE id_usuario = ?
            `, [id_universidad, id_carrera_base, region, correoLimpio, anio_ingreso || null, (biografia || '').trim(), (disponibilidad || '').trim(), codigo, usuarioId]);
        } else {
            await db.query(`
                INSERT INTO Mentor_Perfil
                    (id_usuario, id_universidad, id_carrera_base, region, correo_institucional, anio_ingreso, biografia, disponibilidad, codigo_verificacion, verificado)
                VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?, 0)
            `, [usuarioId, id_universidad, id_carrera_base, region, correoLimpio, anio_ingreso || null, (biografia || '').trim(), (disponibilidad || '').trim(), codigo]);
        }

        console.log('\n=============================================');
        console.log('VERIFICACIÓN DE MENTOR INSTITUCIONAL');
        console.log(`Correo institucional: ${correoLimpio}`);
        console.log(`Código de verificación: ${codigo}`);
        console.log('=============================================\n');

        res.json({
            success: true,
            message: 'Código enviado a tu correo institucional (revisa la consola del servidor en entorno local).'
        });
    } catch (error) {
        console.error('❌ Error al postular como mentor:', error);
        res.status(500).json({ success: false, message: 'Error interno al guardar tu postulación.' });
    }
};

// 5. Confirmar código de verificación y activar rol mentor
const verificarCodigoMentor = async (req, res) => {
    try {
        const usuarioId = req.session.id_usuario || req.session.userId;
        const codigoIngresado = (req.body.codigo || '').trim();

        const [rows] = await db.query(
            'SELECT id_mentor, codigo_verificacion FROM Mentor_Perfil WHERE id_usuario = ?',
            [usuarioId]
        );

        if (rows.length === 0) {
            return res.status(404).json({ success: false, message: 'Primero debes completar tus datos de postulación.' });
        }

        if (!codigoIngresado || rows[0].codigo_verificacion !== codigoIngresado) {
            return res.status(400).json({ success: false, message: 'Código incorrecto. Revisa tu correo institucional.' });
        }

        await db.query(
            'UPDATE Mentor_Perfil SET verificado = 1, codigo_verificacion = NULL WHERE id_mentor = ?',
            [rows[0].id_mentor]
        );

        // Ascender rol a mentor (sin degradar si el usuario es admin)
        await db.query(
            "UPDATE Usuario SET tipo_perfil = 'mentor' WHERE id_usuario = ? AND tipo_perfil <> 'admin'",
            [usuarioId]
        );

        if (req.session.user && req.session.user.tipo_perfil !== 'admin') {
            req.session.user.tipo_perfil = 'mentor';
        }

        req.session.save(() => {
            res.json({
                success: true,
                message: '¡Cuenta verificada! Ya eres Mentor Verificado en miFuturo.',
                redirect: `/mentores/${rows[0].id_mentor}`
            });
        });
    } catch (error) {
        console.error('❌ Error al verificar código de mentor:', error);
        res.status(500).json({ success: false, message: 'Error interno al verificar el código.' });
    }
};

module.exports = {
    renderListadoMentores,
    renderPerfilMentor,
    renderPostularMentor,
    postularMentor,
    verificarCodigoMentor
};