// src/controllers/foroController.js
const db = require('../infrastructure/database/db');

const LIMITE_TITULO = 150;
const LIMITE_CONTENIDO = 3000;
const LIMITE_RESPUESTA = 2000;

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

const actualizarVotoHilo = async (idHilo, idUsuario, votoSolicitado) => {
    let conexion;
    let transaccionActiva = false;

    try {
        conexion = await db.getConnection();
        await conexion.beginTransaction();
        transaccionActiva = true;

        const [hilos] = await conexion.query(
            'SELECT id_hilo FROM Hilo WHERE id_hilo = ? FOR UPDATE',
            [idHilo]
        );
        if (hilos.length === 0) {
            const error = new Error('Hilo no encontrado');
            error.status = 404;
            throw error;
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
        const [[conteo]] = await conexion.query(
            'SELECT likes, dislikes FROM Hilo WHERE id_hilo = ?',
            [idHilo]
        );

        await conexion.commit();
        transaccionActiva = false;
        return { ...conteo, votoUsuario: votoNuevo };
    } catch (error) {
        if (conexion && transaccionActiva) {
            try {
                await conexion.rollback();
            } catch (rollbackError) {
                console.error('Error al revertir la votación:', rollbackError);
            }
        }
        throw error;
    } finally {
        if (conexion) conexion.release();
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

    if (!idUsuario) return res.redirect('/login');
    if (!idHilo) return res.status(400).send('Hilo inválido');
    if (![1, -1, 0].includes(votoSolicitado)) return res.status(400).send('Voto inválido');

    try {
        await actualizarVotoHilo(idHilo, idUsuario, votoSolicitado);
        return res.redirect(303, `/foros/hilo/${idHilo}`);
    } catch (error) {
        if (error.status === 404) return res.status(404).send(error.message);
        console.error('Error al registrar voto:', error);
        return res.status(500).send('Error al registrar el voto');
    }
};

const responderHilo = async (req, res) => {
    const idHilo = obtenerEnteroPositivo(req.params.id);
    const contenidoRecibido = req.body && req.body.contenido;
    const contenido = typeof contenidoRecibido === 'string' ? contenidoRecibido.trim() : '';
    const usuarioId = obtenerEnteroPositivo(req.session && (req.session.userId || req.session.id_usuario));

    if (!usuarioId) return res.redirect('/login');
    if (!idHilo) return res.status(400).send('El identificador del hilo no es válido.');
    if (cantidadCaracteres(contenido) < 3 || cantidadCaracteres(contenido) > LIMITE_RESPUESTA) {
        return res.status(400).send(`La respuesta debe tener entre 3 y ${LIMITE_RESPUESTA} caracteres.`);
    }

    try {
        const [hilos] = await db.query('SELECT id_usuario, titulo FROM Hilo WHERE id_hilo = ?', [idHilo]);
        if (hilos.length === 0) return res.status(404).send('No se encontró el hilo al que intentas responder.');

        await db.query(`INSERT INTO Comentario (id_hilo, id_usuario, contenido, fecha_publicacion, likes, dislikes) VALUES (?, ?, ?, NOW(), 0, 0)`, [idHilo, usuarioId, contenido]);
        
        if (Number(hilos[0].id_usuario) !== Number(usuarioId)) {
            const mensaje = `Tienes una nueva respuesta en: "${hilos[0].titulo}"`;
            const linkDestino = `/foro/hilo/${idHilo}`;
            const [resultado] = await db.query(`INSERT INTO notificacion (id_usuario_destino, tipo_notificacion, mensaje, link_destino) VALUES (?, 'respuesta_hilo', ?, ?)`, [hilos[0].id_usuario, mensaje, linkDestino]);
            const io = req.app.get('io');
            if (io) io.to(`usuario_${hilos[0].id_usuario}`).emit('nueva_notificacion', { id: resultado.insertId, mensaje, link_destino: linkDestino });
        }
        res.redirect(`/foros/hilo/${encodeURIComponent(idHilo)}`);
    } catch (error) {
        console.error('Error al guardar comentario:', error);
        res.status(500).send('Error interno del servidor');
    }
};

const crearHilo = async (req, res) => {
    const cuerpo = req.body && typeof req.body === 'object' ? req.body : {};
    const titulo = typeof cuerpo.titulo === 'string' ? cuerpo.titulo.trim() : '';
    const contenido = typeof cuerpo.contenido === 'string' ? cuerpo.contenido.trim() : '';
    const idPrograma = obtenerEnteroPositivo(cuerpo.id_programa);
    const idUniversidad = obtenerEnteroPositivo(cuerpo.id_universidad);
    const idCarrera = obtenerEnteroPositivo(cuerpo.id_carrera);
    const usuarioId = obtenerEnteroPositivo(req.session && (req.session.userId || req.session.id_usuario));

    if (!usuarioId) {
        return res.status(401).json({ success: false, message: 'Debes iniciar sesión para crear un hilo.' });
    }

    if (cantidadCaracteres(titulo) < 5 || cantidadCaracteres(titulo) > LIMITE_TITULO) {
        return res.status(400).json({ success: false, message: `El título debe tener entre 5 y ${LIMITE_TITULO} caracteres.` });
    }
    if (cantidadCaracteres(contenido) < 10 || cantidadCaracteres(contenido) > LIMITE_CONTENIDO) {
        return res.status(400).json({ success: false, message: `El contenido del hilo debe tener entre 10 y ${LIMITE_CONTENIDO} caracteres.` });
    }
    if (!idPrograma || !idUniversidad || !idCarrera) {
        return res.status(400).json({ success: false, message: 'Selecciona un programa válido para publicar el hilo.' });
    }

    try {
        const [programas] = await db.query(
            'SELECT id_programa FROM Programa_Universitario WHERE id_programa = ? AND id_universidad = ? AND id_carrera_base = ?',
            [idPrograma, idUniversidad, idCarrera]
        );
        if (programas.length === 0) {
            return res.status(400).json({ success: false, message: 'El programa seleccionado no corresponde a esta universidad y carrera.' });
        }

        await db.query(
            `INSERT INTO Hilo (titulo, contenido, id_usuario, id_programa, fecha_publicacion, likes, dislikes) 
             VALUES (?, ?, ?, ?, NOW(), 0, 0)`,
            [titulo, contenido, usuarioId, idPrograma]
        );
        res.json({ success: true, redirect: `/foros/${idUniversidad}/${idCarrera}` });
    } catch (error) {
        console.error('❌ Error al crear el hilo:', error.message);
        res.status(500).json({ success: false, message: 'Error interno del servidor al crear el hilo.' });
    }
};

const votarForo = async (req, res) => {
    const usuarioId = obtenerEnteroPositivo(req.session && (req.session.id_usuario || req.session.userId));
    const cuerpo = req.body && typeof req.body === 'object' ? req.body : {};
    const idObj = obtenerEnteroPositivo(cuerpo.id_objetivo);
    const tipoObjetivo = cuerpo.tipo_objetivo;
    const tipoVoto = cuerpo.tipo_voto;

    if (!usuarioId) return res.status(401).json({ success: false, message: 'Debes iniciar sesión para votar.' });
    if (!['hilo', 'comentario'].includes(tipoObjetivo) || !['like', 'dislike'].includes(tipoVoto) || !idObj) {
        return res.status(400).json({ success: false, message: 'Datos de votación inválidos.' });
    }

    try {
        if (tipoObjetivo === 'hilo') {
            const votoSolicitado = tipoVoto === 'like' ? 1 : -1;
            const resultado = await actualizarVotoHilo(idObj, usuarioId, votoSolicitado);
            return res.json({
                success: true,
                likes: resultado.likes,
                dislikes: resultado.dislikes,
                votoActual: resultado.votoUsuario === 0 ? null : tipoVoto
            });
        }

        const conexion = await db.getConnection();
        let transaccionActiva = false;
        try {
            await conexion.beginTransaction();
            transaccionActiva = true;
            const [comentarios] = await conexion.query(
                'SELECT id_comentario FROM Comentario WHERE id_comentario = ? FOR UPDATE',
                [idObj]
            );
            if (comentarios.length === 0) {
                await conexion.rollback();
                transaccionActiva = false;
                return res.status(404).json({ success: false, message: 'Comentario no encontrado.' });
            }

            const [existentes] = await conexion.query(
                `SELECT id_voto, tipo_voto FROM Voto_Foro
                 WHERE id_usuario = ? AND tipo_objetivo = 'comentario' AND id_objetivo = ?`,
                [usuarioId, idObj]
            );
            let votoActual = tipoVoto;
            if (existentes.length === 0) {
                await conexion.query(
                    `INSERT INTO Voto_Foro (id_usuario, tipo_objetivo, id_objetivo, tipo_voto)
                     VALUES (?, 'comentario', ?, ?)`,
                    [usuarioId, idObj, tipoVoto]
                );
            } else if (existentes[0].tipo_voto === tipoVoto) {
                await conexion.query('DELETE FROM Voto_Foro WHERE id_voto = ?', [existentes[0].id_voto]);
                votoActual = null;
            } else {
                await conexion.query(
                    'UPDATE Voto_Foro SET tipo_voto = ? WHERE id_voto = ?',
                    [tipoVoto, existentes[0].id_voto]
                );
            }

            const [conteos] = await conexion.query(
                `SELECT
                    SUM(CASE WHEN tipo_voto = 'like' THEN 1 ELSE 0 END) AS likes,
                    SUM(CASE WHEN tipo_voto = 'dislike' THEN 1 ELSE 0 END) AS dislikes
                 FROM Voto_Foro
                 WHERE tipo_objetivo = 'comentario' AND id_objetivo = ?`,
                [idObj]
            );
            const likes = Number(conteos[0].likes) || 0;
            const dislikes = Number(conteos[0].dislikes) || 0;
            await conexion.query(
                'UPDATE Comentario SET likes = ?, dislikes = ? WHERE id_comentario = ?',
                [likes, dislikes, idObj]
            );
            await conexion.commit();
            transaccionActiva = false;
            return res.json({ success: true, likes, dislikes, votoActual });
        } catch (error) {
            if (transaccionActiva) {
                try {
                    await conexion.rollback();
                } catch (rollbackError) {
                    console.error('Error al revertir la votación del comentario:', rollbackError);
                }
            }
            throw error;
        } finally {
            conexion.release();
        }
    } catch (error) {
        if (error.status === 404) {
            return res.status(404).json({ success: false, message: error.message });
        }
        console.error('Error al registrar voto:', error);
        res.status(500).json({ success: false, message: 'Error interno al registrar el voto.' });
    }
};

module.exports = { renderForoPrincipal, renderForoUniversidad, renderForoTemas, renderHilo, responderHilo, crearHilo, votarHilo, votarForo };
