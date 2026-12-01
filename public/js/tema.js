(() => {
    const claveTema = 'mifuturo-tema';
    const temasValidos = ['claro', 'oscuro'];

    const guardarTema = (tema) => {
        if (!temasValidos.includes(tema)) {
            return false;
        }

        document.documentElement.dataset.theme = tema;
        try {
            localStorage.setItem(claveTema, tema);
            return true;
        } catch (error) {
            console.error('No se pudo guardar la preferencia de tema.', error);
            return false;
        }
    };

    let temaGuardado = 'claro';
    try {
        temaGuardado = localStorage.getItem(claveTema) || 'claro';
    } catch (error) {
        console.error('No se pudo leer la preferencia de tema.', error);
    }

    if (!temasValidos.includes(temaGuardado)) {
        temaGuardado = 'claro';
    }

    document.documentElement.dataset.theme = temaGuardado;

    const conectarPreferencias = () => {
        const formulario = document.getElementById('formPreferenciasTema');
        const selectorTema = formulario && formulario.querySelector('[name="tema"]');
        const estado = document.getElementById('estadoPreferenciasTema');

        if (!formulario || !selectorTema || !estado) {
            return;
        }

        selectorTema.value = temaGuardado;
        selectorTema.addEventListener('change', () => {
            const guardado = guardarTema(selectorTema.value);
            estado.textContent = guardado
                ? 'Tema guardado en este dispositivo.'
                : 'No se pudo guardar el tema en este dispositivo.';
            estado.className = guardado
                ? 'small text-end mt-2 text-success'
                : 'small text-end mt-2 text-danger';
        });

        formulario.addEventListener('submit', (event) => {
            event.preventDefault();
            const guardado = guardarTema(selectorTema.value);
            estado.textContent = guardado
                ? 'Tema guardado en este dispositivo.'
                : 'No se pudo guardar el tema en este dispositivo.';
            estado.className = guardado
                ? 'small text-end mt-2 text-success'
                : 'small text-end mt-2 text-danger';
        });
    };

    if (document.readyState === 'loading') {
        document.addEventListener('DOMContentLoaded', conectarPreferencias, { once: true });
    } else {
        conectarPreferencias();
    }
})();
