// src/controllers/foroController.js
const db = require('../infrastructure/database/db');

const LIMITE_TITULO = 150;
const LIMITE_CONTENIDO = 5000;

const obtenerEnteroPositivo = valor => {
    if (typeof valor !== 'number' && !(typeof valor === 'string' && /^\d+$/.test(valor))) {
        return null;
    }

    const numero = Number(valor);
    return Number.isSafeInteger(numero) && numero > 0 ? numero : null;
};

const cantidadCaracteres = texto => Array.from(texto).length;

const renderForoPrincipal = async (req, res) => {
    try {
        const [universidades] = await db.query(`SELECT id_universidad, nombre, logo_url, ciudad FROM Universidad ORDER BY nombre ASC`);
        const [carreras] = await db.query(`SELECT DISTINCT cb.id_carrera_base, cb.nombre_carrera FROM Carrera_Base cb INNER JOIN Programa_Universitario pu ON cb.id_carrera_base = pu.id_carrera_base ORDER BY cb.nombre_carrera ASC`);
        
        for (const universidad of universidades) {
            const [cantidad] = await db.query(`SELECT COUNT(*) AS cantidadCarreras FROM Programa_Universitario WHERE id_universidad = ?`, [universidad.id_universidad]);
            universidad.cantidadCarreras = cantidad[0].cantidadCarreras;

            const [carrerasUniversidad] = await db.query(`SELECT id_carrera_base FROM Programa_Universitario WHERE id_universidad = ?`, [universidad.id_universidad]);
            universidad.carrerasIds = carrerasUniversidad.map(c => c.id_carrera_base);

            const [populares] = await db.query(`
                SELECT cb.nombre_carrera, pu.empleabilidad_pct
                FROM Programa_Universitario pu
                INNER JOIN Carrera_Base cb ON pu.id_carrera_base = cb.id_carrera_base
                WHERE pu.id_universidad = ?
                ORDER BY pu.empleabilidad_pct DESC LIMIT 3
            `, [universidad.id_universidad]);
            universidad.carrerasPopulares = populares;
        }
        res.render('foros-principal', { universidades, carreras });
    } catch (error) {
        console.error('Error al cargar foros principales:', error);
        res.status(500).send('Error interno del servidor');
    }
};

const renderForoUniversidad = async (req, res) => {
    const { id_universidad } = req.params;
    const buscar = (req.query.buscar || "").trim();

    try {
        // AQUI TRAEMOS LA DESCRIPCIÓN, ACREDITACIÓN Y SITIO WEB
        const [universidades] = await db.query(
            `SELECT id_universidad, nombre, logo_url, ciudad, descripcion, años_acreditacion, sitio_web 
             FROM Universidad WHERE id_universidad = ?`, 
            [id_universidad]
        );
        
        if (universidades.length === 0) return res.status(404).send("Universidad no encontrada");

        let sqlCarreras = `SELECT DISTINCT C.id_carrera_base, C.nombre_carrera, C.descripcion_general FROM Programa_Universitario P INNER JOIN Carrera_Base C ON P.id_carrera_base = C.id_carrera_base WHERE P.id_universidad = ?`;
        const parametrosCarreras = [id_universidad];
        if (buscar) { sqlCarreras += ` AND C.nombre_carrera LIKE ? `; parametrosCarreras.push(`%${buscar}%`); }
        sqlCarreras += ` ORDER BY C.nombre_carrera ASC `;

        const [carreras] = await db.query(sqlCarreras, parametrosCarreras);
        res.render("foros-universidad", { universidad: universidades[0], carreras, buscar });
    } catch (error) {
        console.error("Error al cargar foro de universidad:", error);
        res.status(500).send("Error interno del servidor");
    }
};

const renderForoTemas = async (req, res) => {
    const { id_universidad, id_carrera } = req.params;
    const { programa } = req.query;

    try {
        // AQUÍ TRAEMOS LA DESCRIPCIÓN GENERAL DE LA CARRERA
        const [programas] = await db.query(
            `SELECT P.id_programa, C.nombre_carrera, C.descripcion_general 
             FROM Programa_Universitario P 
             INNER JOIN Carrera_Base C ON P.id_carrera_base = C.id_carrera_base 
             WHERE P.id_universidad = ? AND P.id_carrera_base = ? 
             ORDER BY C.nombre_carrera ASC`, 
            [id_universidad, id_carrera]
        );
        
        let sqlHilos = `
            SELECT H.id_hilo, H.titulo, H.contenido, H.fecha_publicacion, H.likes, H.dislikes, H.id_usuario, H.id_programa, U.username, U.nombres, U.apellidos, U.avatar_url, P.id_universidad, P.id_carrera_base, C.nombre_carrera, Uni.nombre AS nombre_universidad
            FROM Hilo H
            INNER JOIN Usuario U ON H.id_usuario = U.id_usuario
            INNER JOIN Programa_Universitario P ON H.id_programa = P.id_programa
            INNER JOIN Carrera_Base C ON P.id_carrera_base = C.id_carrera_base
            INNER JOIN Universidad Uni ON P.id_universidad = Uni.id_universidad
            WHERE P.id_universidad = ? AND P.id_carrera_base = ?
        `;
        const parametrosHilos = [id_universidad, id_carrera];
        if (programa) { sqlHilos += ` AND H.id_programa = ? `; parametrosHilos.push(programa); }
        sqlHilos += ` ORDER BY H.fecha_publicacion DESC `;

        const [hilos] = await db.query(sqlHilos, parametrosHilos);
        const tituloForo = programas.length > 0 ? programas[0].nombre_carrera : "";

        res.render("foros-temas", { hilos, programas, tituloForo, id_universidad, id_carrera, programaSeleccionado: programa || "", buscar: "" });
    } catch (error) {
        console.error("Error al cargar temas del foro:", error);
        res.status(500).send("Error interno del servidor");
    }
};

const renderHilo = async (req, res) => {
    const id = Number(req.params.id);
    const idUsuario = req.session && (req.session.userId || req.session.id_usuario);

    if (!Number.isSafeInteger(id) || id <= 0) {
        return res.status(400).send('Identificador de hilo inválido');
    }

    try {
        const [hilos] = await db.query(`
            SELECT Hilo.*, Usuario.username AS usuario, Usuario.avatar_url,
                Hilo.fecha_publicacion AS fecha, Carrera_Base.nombre_carrera,
                Universidad.nombre AS nombre_universidad,
                Programa_Universitario.id_universidad,
                Programa_Universitario.id_carrera_base
            FROM Hilo
            LEFT JOIN Usuario ON Usuario.id_usuario = Hilo.id_usuario
            LEFT JOIN Programa_Universitario ON Programa_Universitario.id_programa = Hilo.id_programa
            LEFT JOIN Carrera_Base ON Carrera_Base.id_carrera_base = Programa_Universitario.id_carrera_base
            LEFT JOIN Universidad ON Universidad.id_universidad = Programa_Universitario.id_universidad
            WHERE Hilo.id_hilo = ?
        `, [id]);
        if (hilos.length === 0) return res.status(404).send('Hilo no encontrado');

        const [respuestas] = await db.query(`SELECT Comentario.*, Usuario.username AS usuario, Usuario.avatar_url, Comentario.fecha_publicacion AS fecha FROM Comentario LEFT JOIN Usuario ON Usuario.id_usuario = Comentario.id_usuario WHERE Comentario.id_hilo = ?`, [id]);
        let votoUsuario = 0;
        if (idUsuario) {
            const [votos] = await db.query(
                'SELECT voto FROM Voto_Hilo WHERE id_hilo = ? AND id_usuario = ?',
                [id, idUsuario]
            );
            if (votos.length > 0) votoUsuario = Number(votos[0].voto);
        }

        const hilo = hilos[0];
        const urlForo = `/foros/${hilo.id_universidad}/${hilo.id_carrera_base}`;
        res.render('foros-hilo', { hilo, respuestas, votoUsuario, urlForo });
    } catch (error) {
        console.error('Error al cargar el hilo:', error);
        res.status(500).send('Error interno del servidor');
    }
};

const votarHilo = async (req, res) => {
    const idHilo = obtenerEnteroPositivo(req.params.id);
    const idUsuario = obtenerEnteroPositivo(req.session && (req.session.userId || req.session.id_usuario));
    const votoRaw = req.body && req.body.voto;
    const votoSolicitado = votoRaw === 1 || votoRaw === '1' ? 1
        : votoRaw === -1 || votoRaw === '-1' ? -1
            : votoRaw === 0 || votoRaw === '0' ? 0
                : NaN;

    if (!idUsuario) {
        return res.redirect('/login');
    }
    if (!idHilo) {
        return res.status(400).send('Hilo inválido');
    }
    if (![1, -1, 0].includes(votoSolicitado)) {
        return res.status(400).send('Voto inválido');
    }

    let conexion;
    let transaccionActiva = false;

    try {
        conexion = await db.getConnection();
        await conexion.beginTransaction();
        transaccionActiva = true;

        const [hilos] = await conexion.query(
            'SELECT id_hilo, likes, dislikes FROM Hilo WHERE id_hilo = ? FOR UPDATE',
            [idHilo]
        );
        if (hilos.length === 0) {
            await conexion.rollback();
            transaccionActiva = false;
            return res.status(404).send('Hilo no encontrado');
        }

        const [votos] = await conexion.query(
            'SELECT voto FROM Voto_Hilo WHERE id_hilo = ? AND id_usuario = ?',
            [idHilo, idUsuario]
        );
        const votoAnterior = votos.length > 0 ? Number(votos[0].voto) : 0;
        const votoNuevo = votoAnterior === votoSolicitado ? 0 : votoSolicitado;

        if (votoNuevo === 0) {
            await conexion.query(
                'DELETE FROM Voto_Hilo WHERE id_hilo = ? AND id_usuario = ?',
                [idHilo, idUsuario]
            );
        } else if (votoAnterior === 0) {
            await conexion.query(
                'INSERT INTO Voto_Hilo (id_hilo, id_usuario, voto) VALUES (?, ?, ?)',
                [idHilo, idUsuario, votoNuevo]
            );
        } else {
            await conexion.query(
                'UPDATE Voto_Hilo SET voto = ? WHERE id_hilo = ? AND id_usuario = ?',
                [votoNuevo, idHilo, idUsuario]
            );
        }

        const deltaLikes = Number(votoNuevo === 1) - Number(votoAnterior === 1);
        const deltaDislikes = Number(votoNuevo === -1) - Number(votoAnterior === -1);

        await conexion.query(
            'UPDATE Hilo SET likes = GREATEST(0, COALESCE(likes, 0) + ?), dislikes = GREATEST(0, COALESCE(dislikes, 0) + ?) WHERE id_hilo = ?',
            [deltaLikes, deltaDislikes, idHilo]
        );

        await conexion.commit();
        transaccionActiva = false;
        return res.redirect(303, `/foros/hilo/${idHilo}`);
    } catch (error) {
        if (conexion && transaccionActiva) {
            try {
                await conexion.rollback();
            } catch (rollbackError) {
                console.error('Error al revertir la votación:', rollbackError);
            }
        }
        console.error('Error al registrar voto:', error);
        return res.status(500).send('Error al registrar el voto');
    } finally {
        if (conexion) conexion.release();
    }
};

const responderHilo = async (req, res) => {
    const idHilo = obtenerEnteroPositivo(req.params.id);
    const contenidoRecibido = req.body && req.body.contenido;
    const contenido = typeof contenidoRecibido === 'string' ? contenidoRecibido.trim() : '';
    const usuarioId = obtenerEnteroPositivo(req.session && (req.session.userId || req.session.id_usuario));

    if (!usuarioId) return res.redirect('/login');
    if (!idHilo) return res.status(400).send('El identificador del hilo no es válido.');
    if (!contenido) return res.status(400).send('La respuesta no puede estar vacía ni contener solo espacios.');
    if (cantidadCaracteres(contenido) > LIMITE_CONTENIDO) {
        return res.status(400).send(`La respuesta no puede superar los ${LIMITE_CONTENIDO} caracteres.`);
    }

    try {
        const [hilos] = await db.query('SELECT id_usuario, titulo FROM Hilo WHERE id_hilo = ?', [idHilo]);
        if (hilos.length === 0) return res.status(404).send('No se encontró el hilo al que intentas responder.');

        await db.query(`INSERT INTO Comentario (id_hilo, id_usuario, contenido, fecha_publicacion, likes, dislikes) VALUES (?, ?, ?, NOW(), 0, 0)`, [idHilo, usuarioId, contenido]);
        
        if (hilos.length > 0 && Number(hilos[0].id_usuario) !== Number(usuarioId)) {
            const mensaje = `Tienes una nueva respuesta en: "${hilos[0].titulo}"`;
            const linkDestino = `/foro/hilo/${idHilo}`;
            const [resultado] = await db.query(`INSERT INTO notificacion (id_usuario_destino, tipo_notificacion, mensaje, link_destino) VALUES (?, 'respuesta_hilo', ?, ?)`, [hilos[0].id_usuario, mensaje, linkDestino]);
            const io = req.app.get('io');
            if (io) io.to(`usuario_${hilos[0].id_usuario}`).emit('nueva_notificacion', { id: resultado.insertId, mensaje, link_destino: linkDestino });
        }
        res.redirect(`/foros/hilo/${idHilo}`);
    } catch (error) {
        console.error('Error al guardar comentario:', error);
        res.status(500).send('Error interno del servidor');
    }
};

const crearHilo = async (req, res) => {
    const cuerpo = req.body && typeof req.body === 'object' ? req.body : {};
    const { titulo: tituloRecibido, contenido: contenidoRecibido } = cuerpo;
    const idPrograma = obtenerEnteroPositivo(cuerpo.id_programa);
    const idUniversidad = obtenerEnteroPositivo(cuerpo.id_universidad);
    const idCarrera = obtenerEnteroPositivo(cuerpo.id_carrera);
    const usuarioId = obtenerEnteroPositivo(req.session && (req.session.userId || req.session.id_usuario));

    if (!usuarioId) {
        return res.redirect('/login');
    }

    if (typeof tituloRecibido !== 'string' || typeof contenidoRecibido !== 'string') {
        return res.status(400).send('El título y el contenido del hilo son obligatorios.');
    }
    const titulo = tituloRecibido.trim();
    const contenido = contenidoRecibido.trim();
    if (!titulo) return res.status(400).send('El título del hilo no puede estar vacío ni contener solo espacios.');
    if (!contenido) return res.status(400).send('El contenido del hilo no puede estar vacío ni contener solo espacios.');
    if (cantidadCaracteres(titulo) > LIMITE_TITULO) {
        return res.status(400).send(`El título no puede superar los ${LIMITE_TITULO} caracteres.`);
    }
    if (cantidadCaracteres(contenido) > LIMITE_CONTENIDO) {
        return res.status(400).send(`El contenido no puede superar los ${LIMITE_CONTENIDO} caracteres.`);
    }
    if (!idPrograma || !idUniversidad || !idCarrera) {
        return res.status(400).send('Selecciona un programa válido para publicar el hilo.');
    }

    try {
        const [programas] = await db.query(
            'SELECT id_programa FROM Programa_Universitario WHERE id_programa = ? AND id_universidad = ? AND id_carrera_base = ?',
            [idPrograma, idUniversidad, idCarrera]
        );
        if (programas.length === 0) {
            return res.status(400).send('El programa seleccionado no corresponde a esta universidad y carrera.');
        }

        await db.query(
            `INSERT INTO Hilo (titulo, contenido, id_usuario, id_programa, fecha_publicacion, likes, dislikes) 
             VALUES (?, ?, ?, ?, NOW(), 0, 0)`,
            [titulo, contenido, usuarioId, idPrograma]
        );
        res.redirect(`/foros/${idUniversidad}/${idCarrera}`);
    } catch (error) {
        console.error('❌ Error al crear el hilo:', error.message);
        res.status(500).send('Error interno del servidor al crear el hilo');
    }
};

module.exports = { renderForoPrincipal, renderForoUniversidad, renderForoTemas, renderHilo, responderHilo, crearHilo, votarHilo };