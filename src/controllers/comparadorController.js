const pool = require('../infrastructure/database/db');

const renderComparador = async (req, res) => {
    try {
        const { c1, c2 } = req.query;

        // 1. Obtener todos los programas ordenados por carrera y universidad
        // (facilita comparar la misma carrera en dos universidades distintas)
        const querySelects = `
            SELECT pu.id_programa, cb.nombre_carrera, u.nombre AS uni_nombre 
            FROM Programa_Universitario pu
            INNER JOIN Universidad u ON pu.id_universidad = u.id_universidad
            INNER JOIN Carrera_Base cb ON pu.id_carrera_base = cb.id_carrera_base
            ORDER BY cb.nombre_carrera ASC, u.nombre ASC
        `;
        const [rowsSelects] = await pool.query(querySelects);
        const listaSelects = rowsSelects.map(row => ({
            id_programa: row.id_programa,
            carrera_nombre: row.nombre_carrera,
            universidad_nombre: row.uni_nombre
        }));

        // 2. Obtener las tarjetas seleccionadas
        let programas = [];

        if (c1 || c2) {
            const queryTarjetas = `
                SELECT 
                    pu.*,
                    u.nombre AS uni_nombre,
                    u.logo_url AS uni_logo,
                    cb.nombre_carrera,
                    cb.descripcion_general,
                    rp.pct_nem, rp.pct_ranking, rp.pct_m1, rp.pct_m2,
                    rp.pct_lectora, rp.pct_ciencias_historia, rp.pct_corte
                FROM Programa_Universitario pu
                INNER JOIN Universidad u ON pu.id_universidad = u.id_universidad
                INNER JOIN Carrera_Base cb ON pu.id_carrera_base = cb.id_carrera_base
                LEFT JOIN Requisitos_Programa rp ON pu.id_programa = rp.id_programa
                WHERE pu.id_programa IN (?, ?)
            `;

            const param1 = c1 || c2;
            const param2 = c2 || c1;

            const [rowsTarjetas] = await pool.query(queryTarjetas, [param1, param2]);

            // Respetar el orden elegido en los selects (c1 a la izquierda, c2 a la derecha)
            const ordenados = [];
            if (c1) {
                const p1 = rowsTarjetas.find(r => String(r.id_programa) === String(c1));
                if (p1) ordenados.push(p1);
            }
            if (c2 && String(c2) !== String(c1)) {
                const p2 = rowsTarjetas.find(r => String(r.id_programa) === String(c2));
                if (p2) ordenados.push(p2);
            }

            const formatearCLP = (valor) => {
                const num = Number(valor);
                return num > 0 ? `$${num.toLocaleString('es-CL')}` : 'Sin datos';
            };

            programas = ordenados.map(row => {
                const sueldo1 = row.sueldo_promedio_1er_ano;
                const sueldo2 = row.sueldo_promedio_2do_ano;

                return {
                    id_programa: row.id_programa,
                    universidad: {
                        nombre: row.uni_nombre,
                        logo_url: row.uni_logo || '/img/default-logo.png'
                    },
                    carrera_nombre: row.nombre_carrera,
                    descripcion: row.descripcion_general || 'Sin descripción disponible.',
                    ingresados_anual: row.ingresados_anual || 0,
                    egresados_anual: row.egresados_anual || 0,
                    salida_laboral: {
                        empleabilidad: row.empleabilidad_pct ?? null,
                        sueldo_1: formatearCLP(sueldo1),
                        sueldo_2: formatearCLP(sueldo2)
                    },
                    requisitos: {
                        nem: row.pct_nem || 0,
                        ranking: row.pct_ranking || 0,
                        m1: row.pct_m1 || 0,
                        m2: row.pct_m2 || 0,
                        lectora: row.pct_lectora || 0,
                        ciencias_historia: row.pct_ciencias_historia || 0,
                        corte: row.pct_corte || 0
                    }
                };
            });
        }

        res.render('comparador', { programas, listaSelects, c1, c2 });

    } catch (error) {
        console.error("Error cargando el comparador:", error);
        res.status(500).send("Error interno obteniendo los datos del comparador");
    }
};

module.exports = { renderComparador };