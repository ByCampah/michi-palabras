const express = require('express');
const http = require('http');
const { Server } = require('socket.io');
const fs = require('fs');

const app = express();
const server = http.createServer(app);
const io = new Server(server);

app.use(express.static('public'));

let diccionario = new Set();
try {
    const data = fs.readFileSync('diccionario.txt', 'utf8');
    data.split('\n').forEach(palabra => {
        const limpia = palabra.trim().toUpperCase().normalize("NFD").replace(/[\u0300-\u036f]/g, "");
        if (limpia) diccionario.add(limpia);
    });
    console.log(`📖 Diccionario cargado con ${diccionario.size} palabras.`);
} catch (error) {
    console.log("⚠️ No se encontró diccionario.txt. El juego dejará pasar cualquier palabra.");
}

const DISTRIBUCION_LETRAS = [
    { letra: 'A', puntos: 1, cantidad: 12 }, { letra: 'E', puntos: 1, cantidad: 12 },
    { letra: 'O', puntos: 1, cantidad: 9 },  { letra: 'I', puntos: 1, cantidad: 6 },
    { letra: 'S', puntos: 1, cantidad: 6 },  { letra: 'N', puntos: 1, cantidad: 5 },
    { letra: 'R', puntos: 1, cantidad: 5 },  { letra: 'U', puntos: 1, cantidad: 5 },
    { letra: 'L', puntos: 1, cantidad: 4 },  { letra: 'T', puntos: 1, cantidad: 4 },
    { letra: 'D', puntos: 2, cantidad: 5 },  { letra: 'G', puntos: 2, cantidad: 2 },
    { letra: 'C', puntos: 3, cantidad: 4 },  { letra: 'B', puntos: 3, cantidad: 2 },
    { letra: 'M', puntos: 3, cantidad: 2 },  { letra: 'P', puntos: 3, cantidad: 2 },
    { letra: 'H', puntos: 4, cantidad: 2 },  { letra: 'F', puntos: 4, cantidad: 1 },
    { letra: 'V', puntos: 4, cantidad: 1 },  { letra: 'Y', puntos: 4, cantidad: 1 },
    { letra: 'CH', puntos: 5, cantidad: 1 }, { letra: 'LL', puntos: 8, cantidad: 1 },
    { letra: 'RR', puntos: 8, cantidad: 1 }, { letra: 'Ñ', puntos: 8, cantidad: 1 },
    { letra: 'J', puntos: 8, cantidad: 1 },  { letra: 'X', puntos: 8, cantidad: 1 },
    { letra: 'Z', puntos: 10, cantidad: 1 }
];

const salas = {};

function crearBolsa() {
    let bolsa = [];
    DISTRIBUCION_LETRAS.forEach(item => {
        for (let i = 0; i < item.cantidad; i++) {
            bolsa.push({ letra: item.letra, puntos: item.puntos });
        }
    });
    return bolsa.sort(() => Math.random() - 0.5);
}

function emitirEstadoSala(nombreSala) {
    if (!salas[nombreSala]) return;
    const sala = salas[nombreSala];
    io.to(nombreSala).emit('estado-partida', { 
        jugadores: sala.jugadores, 
        turnoActual: sala.ordenTurnos[sala.turnoIndex] || null, 
        fichasRestantes: sala.bolsaDeFichas.length 
    });
}

function avanzarTurnoSala(nombreSala) {
    const sala = salas[nombreSala];
    if (sala && sala.ordenTurnos.length > 0) {
        sala.turnoIndex = (sala.turnoIndex + 1) % sala.ordenTurnos.length;
        emitirEstadoSala(nombreSala);
    }
}

io.on('connection', (socket) => {
    console.log('Un jugador se conectó a la red: ' + socket.id);

    socket.on('unirse-sala', (datos) => {
        const nombreSala = datos.sala.toUpperCase();
        const nombreJugador = datos.nombre;

        if (!salas[nombreSala]) {
            salas[nombreSala] = {
                bolsaDeFichas: crearBolsa(),
                jugadores: {},
                ordenTurnos: [],
                turnoIndex: 0,
                fichasEnTablero: [] 
            };
        }

        const sala = salas[nombreSala];
        socket.join(nombreSala);
        socket.salaActual = nombreSala; 

        let fichasJugador = [];
        for (let i = 0; i < 7; i++) {
            if (sala.bolsaDeFichas.length > 0) fichasJugador.push(sala.bolsaDeFichas.pop());
        }

        sala.ordenTurnos.push(socket.id);
        sala.jugadores[socket.id] = { id: socket.id, nombre: nombreJugador, puntos: 0, fichas: fichasJugador };

        socket.emit('sala-unida', { sala: nombreSala, tablero: sala.fichasEnTablero });
        socket.emit('recibir-fichas', fichasJugador);
        emitirEstadoSala(nombreSala);
        
        // Avisar en el chat que alguien entró
        io.to(nombreSala).emit('nuevo-mensaje-chat', {
            nombre: '🤖 Árbitro',
            texto: `${nombreJugador} entró a la sala.`,
            id: 'sistema'
        });
    });

    // NUEVO: RECIBIR Y REPARTIR MENSAJES DE CHAT
    socket.on('enviar-mensaje-chat', (textoMensaje) => {
        if (!socket.salaActual || !salas[socket.salaActual]) return;
        const sala = salas[socket.salaActual];
        const jugador = sala.jugadores[socket.id];
        
        if (jugador) {
            io.to(socket.salaActual).emit('nuevo-mensaje-chat', {
                nombre: jugador.nombre,
                texto: textoMensaje,
                id: socket.id // Sirve para saber si el mensaje es nuestro o de otro
            });
        }
    });

    socket.on('jugar-palabra', (datosJugada) => {
        if (!socket.salaActual) return;
        const sala = salas[socket.salaActual];
        if (socket.id !== sala.ordenTurnos[sala.turnoIndex]) return;

        if (diccionario.size > 0) {
            let palabraInvalida = null;
            for (let palabraStr of datosJugada.palabrasAComprobar) {
                if (!diccionario.has(palabraStr)) { palabraInvalida = palabraStr; break; }
            }
            if (palabraInvalida) {
                socket.emit('jugada-invalida', `¡Fantasma! La palabra "${palabraInvalida}" no existe.`);
                return; 
            }
        }

        let mano = sala.jugadores[socket.id].fichas;
        datosJugada.fichas.forEach(fJugada => {
            const index = mano.findIndex(f => f.letra === fJugada.letra);
            if (index !== -1) mano.splice(index, 1);
            sala.fichasEnTablero.push(fJugada); 
        });

        sala.jugadores[socket.id].puntos += datosJugada.puntos; 
        io.to(socket.salaActual).emit('actualizar-tablero', datosJugada.fichas);

        let nuevasFichas = [];
        for (let i = 0; i < datosJugada.fichas.length; i++) {
            if (sala.bolsaDeFichas.length > 0) {
                let f = sala.bolsaDeFichas.pop();
                nuevasFichas.push(f);
                mano.push(f);
            }
        }
        
        socket.emit('reponer-fichas', nuevasFichas);

        if (sala.bolsaDeFichas.length === 0 && mano.length === 0) {
            let puntosExtra = 0;
            for (let id in sala.jugadores) {
                if (id !== socket.id) {
                    let puntosSobrantes = sala.jugadores[id].fichas.reduce((acc, f) => acc + f.puntos, 0);
                    sala.jugadores[id].puntos -= puntosSobrantes;
                    puntosExtra += puntosSobrantes;
                }
            }
            sala.jugadores[socket.id].puntos += puntosExtra;
            io.to(socket.salaActual).emit('fin-partida', sala.jugadores);
            return; 
        }

        avanzarTurnoSala(socket.salaActual); 
    });

    socket.on('cambiar-fichas', (fichasACambiar) => {
        if (!socket.salaActual) return;
        const sala = salas[socket.salaActual];
        if (socket.id !== sala.ordenTurnos[sala.turnoIndex]) return;
        
        let mano = sala.jugadores[socket.id].fichas;
        fichasACambiar.forEach(fC => {
            const index = mano.findIndex(f => f.letra === fC.letra);
            if (index !== -1) mano.splice(index, 1);
            sala.bolsaDeFichas.push({ letra: fC.letra, puntos: fC.puntos }); 
        });
        
        sala.bolsaDeFichas.sort(() => Math.random() - 0.5);

        let nuevasFichas = [];
        for (let i = 0; i < fichasACambiar.length; i++) {
            if (sala.bolsaDeFichas.length > 0) {
                let f = sala.bolsaDeFichas.pop();
                nuevasFichas.push(f);
                mano.push(f);
            }
        }
        socket.emit('reponer-fichas', nuevasFichas);
        
        // Avisar en el chat
        io.to(socket.salaActual).emit('nuevo-mensaje-chat', {
            nombre: '🤖 Árbitro',
            texto: `${sala.jugadores[socket.id].nombre} cambió sus fichas.`,
            id: 'sistema'
        });

        avanzarTurnoSala(socket.salaActual);
    });

    socket.on('pasar-turno', () => {
        if (!socket.salaActual) return;
        const sala = salas[socket.salaActual];
        if (socket.id !== sala.ordenTurnos[sala.turnoIndex]) return;
        avanzarTurnoSala(socket.salaActual);
    });

    socket.on('disconnect', () => {
        console.log('Jugador desconectado: ' + socket.id);
        if (socket.salaActual && salas[socket.salaActual]) {
            const sala = salas[socket.salaActual];
            const jugador = sala.jugadores[socket.id];
            
            if (jugador) {
                io.to(socket.salaActual).emit('nuevo-mensaje-chat', {
                    nombre: '🤖 Árbitro',
                    texto: `${jugador.nombre} abandonó la sala.`,
                    id: 'sistema'
                });
            }

            delete sala.jugadores[socket.id];
            sala.ordenTurnos = sala.ordenTurnos.filter(id => id !== socket.id);
            if (sala.turnoIndex >= sala.ordenTurnos.length) sala.turnoIndex = 0;
            
            if (sala.ordenTurnos.length === 0) {
                delete salas[socket.salaActual];
            } else {
                emitirEstadoSala(socket.salaActual);
            }
        }
    });
});

const PUERTO = process.env.PORT || 3000;
server.listen(PUERTO, () => console.log(`Servidor en http://localhost:${PUERTO}`));