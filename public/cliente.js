const socket = io();

// --- MOTOR DE AUDIO ---
const sonidoFicha = new Audio('/sonidos/ficha.mp3');
const sonidoError = new Audio('/sonidos/error.mp3');
const sonidoTurno = new Audio('/sonidos/turno.mp3');
const sonidoChat = new Audio('/sonidos/chat.mp3');

let estaMutado = false; 

function reproducirSonido(audio) {
    if (estaMutado) return; 
    audio.currentTime = 0; 
    audio.play().catch(e => console.log("Sonido bloqueado por el navegador."));
}
// ----------------------

const pantallaLobby = document.getElementById('pantalla-lobby');
const inputNombre = document.getElementById('input-nombre');
const inputSala = document.getElementById('input-sala');
const btnEntrarSala = document.getElementById('btn-entrar-sala');
const btnJugarIA = document.getElementById('btn-jugar-ia'); // NUEVO: Botón IA
const selectDificultad = document.getElementById('select-dificultad'); // NUEVO: Select dificultad
const errorLobby = document.getElementById('error-lobby');

const pantallaJuego = document.getElementById('pantalla-juego');
const estadoConexion = document.getElementById('estado-conexion');
const tablero = document.getElementById('tablero');
const atril = document.getElementById('atril');
const btnJugar = document.getElementById('btn-jugar');
const btnCambiar = document.getElementById('btn-cambiar'); 
const btnPasar = document.getElementById('btn-pasar');
const btnVolumen = document.getElementById('btn-volumen'); 

const listaJugadores = document.getElementById('lista-jugadores');
const textoTurno = document.getElementById('texto-turno');
const contadorBolsa = document.getElementById('bolsa-contador');
const msjAlerta = document.getElementById('mensaje-alerta'); 

const inputChat = document.getElementById('input-chat');
const btnEnviarChat = document.getElementById('btn-enviar-chat');
const chatMensajes = document.getElementById('chat-mensajes');

let miTurno = false; 

btnVolumen.addEventListener('click', () => {
    estaMutado = !estaMutado;
    if (estaMutado) {
        btnVolumen.innerText = "🔇 Sonido: OFF";
        btnVolumen.classList.add('mutado');
    } else {
        btnVolumen.innerText = "🔊 Sonido: ON";
        btnVolumen.classList.remove('mutado');
    }
});

// EVENTO MULTIJUGADOR CLÁSICO
btnEntrarSala.addEventListener('click', () => {
    const nombre = inputNombre.value.trim();
    const sala = inputSala.value.trim();

    if (!nombre || !sala) {
        errorLobby.innerText = "Tenés que poner tu nombre y una sala.";
        reproducirSonido(sonidoError);
        return;
    }
    socket.emit('unirse-sala', { nombre: nombre, sala: sala, modoIA: false });
});

// NUEVO: EVENTO PARA JUGAR CONTRA LA PC
btnJugarIA.addEventListener('click', () => {
    const nombre = inputNombre.value.trim();
    const dif = selectDificultad.value;

    if (!nombre) {
        errorLobby.innerText = "Tenés que poner tu nombre para desafiar a la PC.";
        reproducirSonido(sonidoError);
        return;
    }

    // Generamos un código de sala ramdon secreto para la partida vs PC
    const salaSecretaPC = "BOT-" + Math.floor(Math.random() * 10000);
    
    socket.emit('unirse-sala', { 
        nombre: nombre, 
        sala: salaSecretaPC, 
        modoIA: true, 
        dificultad: dif 
    });
});

socket.on('sala-unida', (datos) => {
    pantallaLobby.classList.add('oculto');
    pantallaJuego.classList.remove('oculto');
    
    // Si es una sala contra el bot, lo aclaramos en la UI
    if (datos.sala.startsWith("BOT-")) {
        estadoConexion.innerText = `🤖 Modo Solitario vs PC`;
    } else {
        estadoConexion.innerText = `🟢 Sala: ${datos.sala}`;
    }

    if (datos.tablero) {
        datos.tablero.forEach(ficha => {
            const casillero = document.getElementById(`celda-${ficha.posicion}`);
            if(casillero) {
                casillero.innerHTML = ''; 
                const divFichaFija = document.createElement('div');
                divFichaFija.classList.add('ficha', 'ficha-fija');
                divFichaFija.innerHTML = `${ficha.letra}<span class="puntos-ficha">${ficha.puntos}</span>`;
                divFichaFija.draggable = false; 
                divFichaFija.dataset.letra = ficha.letra;
                divFichaFija.dataset.puntos = ficha.puntos;
                casillero.appendChild(divFichaFija);
            }
        });
    }
});

btnEnviarChat.addEventListener('click', () => {
    const msj = inputChat.value.trim();
    if (msj) {
        socket.emit('enviar-mensaje-chat', msj);
        inputChat.value = ''; 
    }
});

inputChat.addEventListener('keypress', (e) => {
    if (e.key === 'Enter') btnEnviarChat.click();
});

socket.on('nuevo-mensaje-chat', (datos) => {
    const divMsj = document.createElement('div');
    divMsj.classList.add('mensaje');
    
    if (datos.id === socket.id) {
        divMsj.classList.add('mensaje-mio');
    } else {
        reproducirSonido(sonidoChat);
    }
    
    if (datos.id === 'sistema' || datos.id === 'bot') {
        divMsj.style.color = '#ffaa00';
        divMsj.style.fontStyle = 'italic';
        divMsj.innerHTML = `<strong>${datos.nombre}</strong> ${datos.texto}`;
    } else {
        divMsj.innerHTML = `<strong>${datos.nombre}</strong> ${datos.texto}`;
    }

    chatMensajes.appendChild(divMsj);
    chatMensajes.scrollTop = chatMensajes.scrollHeight;
});

const casillerosEspeciales = {
    tp: [0, 7, 14, 105, 119, 210, 217, 224],
    dp: [16, 28, 32, 42, 48, 56, 64, 70, 154, 160, 168, 176, 182, 192, 196, 208],
    tl: [20, 24, 76, 80, 84, 88, 136, 140, 144, 148, 200, 204],
    dl: [3, 11, 36, 38, 45, 52, 59, 92, 96, 98, 102, 108, 116, 122, 126, 128, 132, 165, 172, 179, 186, 188, 213, 221],
    centro: [112]
};

function mostrarError(mensaje) {
    msjAlerta.innerText = mensaje;
    reproducirSonido(sonidoError); 
    setTimeout(() => { msjAlerta.innerText = ""; }, 4000);
}

function crearTablero() {
    const totalCasilleros = 15 * 15; 
    for (let i = 0; i < totalCasilleros; i++) {
        const casillero = document.createElement('div');
        casillero.classList.add('casillero');
        casillero.id = `celda-${i}`; 

        if (casillerosEspeciales.tp.includes(i)) { casillero.classList.add('tp'); casillero.innerText = 'TP'; }
        else if (casillerosEspeciales.dp.includes(i)) { casillero.classList.add('dp'); casillero.innerText = 'DP'; }
        else if (casillerosEspeciales.tl.includes(i)) { casillero.classList.add('tl'); casillero.innerText = 'TL'; }
        else if (casillerosEspeciales.dl.includes(i)) { casillero.classList.add('dl'); casillero.innerText = 'DL'; }
        else if (casillerosEspeciales.centro.includes(i)) { casillero.classList.add('centro'); casillero.innerText = '★'; }

        casillero.addEventListener('dragover', (e) => { e.preventDefault(); });
        casillero.addEventListener('drop', (e) => {
            e.preventDefault();
            const idFicha = e.dataTransfer.getData('text/plain');
            const ficha = document.getElementById(idFicha);
            if (ficha && !casillero.querySelector('.ficha')) {
                ficha.classList.remove('seleccionada');
                casillero.appendChild(ficha);
                reproducirSonido(sonidoFicha); 
            }
        });
        tablero.appendChild(casillero);
    }
}

atril.addEventListener('dragover', (e) => { e.preventDefault(); });
atril.addEventListener('drop', (e) => {
    e.preventDefault();
    const idFicha = e.dataTransfer.getData('text/plain');
    const ficha = document.getElementById(idFicha);
    
    if (ficha) {
        const fichaDestino = e.target.closest('.ficha');
        if (fichaDestino && fichaDestino.parentNode === atril && fichaDestino !== ficha) {
            atril.insertBefore(ficha, fichaDestino); 
        } else {
            atril.appendChild(ficha); 
        }
        reproducirSonido(sonidoFicha); 
    }
});

socket.on('estado-partida', (estado) => {
    const eraMiTurno = miTurno;
    miTurno = (estado.turnoActual === socket.id);
    
    if (!eraMiTurno && miTurno) {
        reproducirSonido(sonidoTurno);
    }

    btnJugar.classList.toggle('btn-apagado', !miTurno);
    btnCambiar.classList.toggle('btn-apagado', !miTurno); 
    btnPasar.classList.toggle('btn-apagado', !miTurno);

    contadorBolsa.innerText = `🎒 Fichas en bolsa: ${estado.fichasRestantes}`;

    if (miTurno) {
        textoTurno.innerText = "¡ES TU TURNO!";
        textoTurno.className = "turno-mio";
    } else {
        const jugadorTurno = estado.jugadores[estado.turnoActual];
        textoTurno.innerText = `Turno de: ${jugadorTurno ? jugadorTurno.nombre : '...'}`;
        textoTurno.className = "";
        document.querySelectorAll('.ficha.seleccionada').forEach(f => f.classList.remove('seleccionada'));
    }

    listaJugadores.innerHTML = '';
    for (const id in estado.jugadores) {
        const j = estado.jugadores[id];
        const li = document.createElement('li');
        li.innerText = `${j.nombre}: ${j.puntos} pts`;
        if (id === socket.id) li.style.color = '#ffaa00'; 
        listaJugadores.appendChild(li);
    }
});

socket.on('recibir-fichas', (fichas) => {
    atril.innerHTML = ''; 
    fichas.forEach((ficha, index) => { crearFichaHtml(ficha, index, 'inicial'); });
});

socket.on('reponer-fichas', (nuevasFichas) => {
    nuevasFichas.forEach((ficha, index) => { crearFichaHtml(ficha, index, Date.now()); });
});

function crearFichaHtml(ficha, index, prefijo) {
    const divFicha = document.createElement('div');
    divFicha.classList.add('ficha');
    divFicha.id = `ficha-${prefijo}-${index}`; 
    divFicha.innerHTML = `${ficha.letra}<span class="puntos-ficha">${ficha.puntos}</span>`;
    divFicha.dataset.letra = ficha.letra;
    divFicha.dataset.puntos = ficha.puntos;
    divFicha.draggable = true; 
    
    divFicha.addEventListener('dragstart', (e) => {
        if (!miTurno) { e.preventDefault(); return; }
        e.dataTransfer.setData('text/plain', e.target.id);
    });

    divFicha.addEventListener('dragover', (e) => {
        if (divFicha.parentNode === atril) e.preventDefault();
    });

    divFicha.addEventListener('click', () => {
        if (!miTurno) return;
        if (divFicha.parentNode === atril) {
            divFicha.classList.toggle('seleccionada');
            reproducirSonido(sonidoFicha); 
        }
    });

    atril.appendChild(divFicha);
}

function obtenerDatosCasillero(pos) {
    if (pos < 0 || pos > 224) return null;
    const casillero = document.getElementById(`celda-${pos}`);
    const ficha = casillero.querySelector('.ficha');
    if (!ficha) return null;
    return { posicion: pos, letra: ficha.dataset.letra, puntos: parseInt(ficha.dataset.puntos), esNueva: !ficha.classList.contains('ficha-fija'), casilleroElement: casillero };
}

function leerPalabraEnEje(posInicial, salto) {
    let pos = posInicial;
    while (pos - salto >= 0 && obtenerDatosCasillero(pos - salto)) {
        if (salto === 1 && pos % 15 === 0) break; 
        pos -= salto;
    }
    let inicio = pos;
    let palabra = [];
    pos = inicio;
    while (pos <= 224 && obtenerDatosCasillero(pos)) {
        palabra.push(obtenerDatosCasillero(pos));
        if (salto === 1 && pos % 15 === 14) break; 
        pos += salto;
    }
    return palabra;
}

btnJugar.addEventListener('click', () => {
    if (!miTurno) return;
    
    let fichasJugadas = [];
    for (let i = 0; i < 225; i++) {
        const datos = obtenerDatosCasillero(i);
        if (datos && datos.esNueva) fichasJugadas.push(datos);
    }

    if (fichasJugadas.length === 0) return mostrarError("¡Pará un poco, no pusiste ninguna ficha nueva en el tablero!");

    const tableroVacio = document.querySelectorAll('.ficha-fija').length === 0;

    if (tableroVacio) {
        if (!fichasJugadas.some(f => f.posicion === 112)) return mostrarError("¡La primera palabra del juego tiene que pasar por la estrella del centro (★)!");
    } else {
        let tocaFija = false;
        fichasJugadas.forEach(f => {
            const p = f.posicion;
            const vecinos = [p-1, p+1, p-15, p+15];
            vecinos.forEach(v => {
                if (v >= 0 && v <= 224) {
                    if (Math.abs((p % 15) - (v % 15)) <= 1) {
                        const datosV = obtenerDatosCasillero(v);
                        if (datosV && !datosV.esNueva) tocaFija = true;
                    }
                }
            });
        });
        if (!tocaFija) return mostrarError("¡Tus letras tienen que estar pegadas a una ficha ya puesta!");
    }

    fichasJugadas.sort((a,b) => a.posicion - b.posicion);
    let esHorizontal = true, esVertical = true;
    let filaBase = Math.floor(fichasJugadas[0].posicion / 15);
    let colBase = fichasJugadas[0].posicion % 15;

    fichasJugadas.forEach(f => {
        if (Math.floor(f.posicion / 15) !== filaBase) esHorizontal = false;
        if (f.posicion % 15 !== colBase) esVertical = false;
    });

    if (!esHorizontal && !esVertical && fichasJugadas.length > 1) return mostrarError("Las letras tienen que estar en una sola línea.");

    msjAlerta.innerText = "";
    let palabrasAnotadas = [];
    let saltoPrincipal = esHorizontal ? 1 : 15;
    if (fichasJugadas.length === 1) saltoPrincipal = 1; 

    let palabraPrincipal = leerPalabraEnEje(fichasJugadas[0].posicion, saltoPrincipal);
    if (palabraPrincipal.length > 1 || fichasJugadas.length === 1) {
        if (palabraPrincipal.length > 1) palabrasAnotadas.push(palabraPrincipal);
    }

    let saltoSecundario = saltoPrincipal === 1 ? 15 : 1;
    fichasJugadas.forEach(ficha => {
        let palabraCruzada = leerPalabraEnEje(ficha.posicion, saltoSecundario);
        if (palabraCruzada.length > 1) palabrasAnotadas.push(palabraCruzada);
    });

    let palabrasUnicas = [];
    let firmas = new Set();
    palabrasAnotadas.forEach(pal => {
        let firma = `${pal[0].posicion}-${pal[pal.length-1].posicion}`;
        if (!firmas.has(firma)) { firmas.add(firma); palabrasUnicas.push(pal); }
    });

    if (palabrasUnicas.length === 0) return mostrarError("No formaste ninguna palabra válida.");

    let puntosJugada = 0;
    let palabrasStrings = [];

    palabrasUnicas.forEach(palabra => {
        let multiplicadorPalabra = 1;
        let puntosEstaPalabra = 0;
        let palabraEnTexto = ""; 

        palabra.forEach(letra => {
            palabraEnTexto += letra.letra; 

            let pts = letra.puntos;
            if (letra.esNueva) {
                if (letra.casilleroElement.classList.contains('dl')) pts *= 2;
                if (letra.casilleroElement.classList.contains('tl')) pts *= 3;
                if (letra.casilleroElement.classList.contains('dp') || letra.casilleroElement.classList.contains('centro')) multiplicadorPalabra *= 2;
                if (letra.casilleroElement.classList.contains('tp')) multiplicadorPalabra *= 3;
            }
            puntosEstaPalabra += pts;
        });

        palabrasStrings.push(palabraEnTexto);
        puntosJugada += (puntosEstaPalabra * multiplicadorPalabra);
    });

    if (fichasJugadas.length === 7) puntosJugada += 50;

    const datosAEnviar = fichasJugadas.map(f => ({ posicion: f.posicion, letra: f.letra, puntos: f.puntos }));
    socket.emit('jugar-palabra', { fichas: datosAEnviar, puntos: puntosJugada, palabrasAComprobar: palabrasStrings });
});

socket.on('jugada-invalida', (mensaje) => { mostrarError(mensaje); });

btnCambiar.addEventListener('click', () => {
    if (!miTurno) return;
    const seleccionadas = atril.querySelectorAll('.ficha.seleccionada');
    if (seleccionadas.length === 0) return mostrarError("Hacé clic en las fichas del atril que quieras cambiar.");

    let fichasAEnviar = [];
    seleccionadas.forEach(f => {
        fichasAEnviar.push({ letra: f.dataset.letra, puntos: parseInt(f.dataset.puntos) });
        f.remove(); 
    });

    msjAlerta.innerText = "";
    socket.emit('cambiar-fichas', fichasAEnviar);
});

btnPasar.addEventListener('click', () => {
    if (!miTurno) return;
    msjAlerta.innerText = ""; 
    socket.emit('pasar-turno');
});

socket.on('actualizar-tablero', (fichasJugadas) => {
    fichasJugadas.forEach(ficha => {
        const casillero = document.getElementById(`celda-${ficha.posicion}`);
        if(casillero) {
            casillero.innerHTML = ''; 
            const divFichaFija = document.createElement('div');
            divFichaFija.classList.add('ficha', 'ficha-fija');
            divFichaFija.innerHTML = `${ficha.letra}<span class="puntos-ficha">${ficha.puntos}</span>`;
            divFichaFija.draggable = false; 
            divFichaFija.dataset.letra = ficha.letra;
            divFichaFija.dataset.puntos = ficha.puntos;
            casillero.appendChild(divFichaFija);
        }
    });
});

socket.on('fin-partida', (jugadoresFinales) => {
    document.getElementById('modal-fin').classList.remove('oculto');
    const ranking = Object.values(jugadoresFinales).sort((a, b) => b.puntos - a.puntos);
    const ulRanking = document.getElementById('ranking-final');
    ulRanking.innerHTML = '';
    
    ranking.forEach((j, index) => {
        const li = document.createElement('li');
        li.innerText = `${index + 1}º - ${j.nombre}: ${j.puntos} pts`;
        if (index === 0) li.classList.add('ganador-item'); 
        ulRanking.appendChild(li);
    });

    btnJugar.classList.add('btn-apagado');
    btnCambiar.classList.add('btn-apagado');
    btnPasar.classList.add('btn-apagado');
});

document.getElementById('btn-reiniciar').addEventListener('click', () => {
    window.location.reload(); 
});

crearTablero();