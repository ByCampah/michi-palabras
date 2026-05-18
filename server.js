// server.js - Versión Unificada Multijugador & IA v1.4.0
const express = require("express");
const http = require("http");
const { Server } = require("socket.io");
const fs = require("fs");
const path = require("path");

const app = express();
const server = http.createServer(app);
const io = new Server(server);

app.use(express.static("public"));

// --- CARGAR EL DICCIONARIO ---
let diccionario = new Set();
try {
  const data = fs.readFileSync("diccionario.txt", "utf8");
  data.split("\n").forEach((palabra) => {
    const limpia = palabra
      .trim()
      .toUpperCase()
      .normalize("NFD")
      .replace(/[\u0300-\u036f]/g, "");
    if (limpia) diccionario.add(limpia);
  });
  console.log(
    `=== CONFIGURACIÓN ===\n📖 Diccionario cargado con ${diccionario.size} palabras.`,
  );
} catch (error) {
  console.log(
    "⚠️ Crítico: No se encontró diccionario.txt. El árbitro y el bot no funcionarán.",
  );
}

const DISTRIBUCION_LETRAS = [
  { letra: "A", puntos: 1, cantidad: 12 },
  { letra: "E", puntos: 1, cantidad: 12 },
  { letra: "O", puntos: 1, cantidad: 9 },
  { letra: "I", puntos: 1, cantidad: 6 },
  { letra: "S", puntos: 1, cantidad: 6 },
  { letra: "N", puntos: 1, cantidad: 5 },
  { letra: "R", puntos: 1, cantidad: 5 },
  { letra: "U", puntos: 1, cantidad: 5 },
  { letra: "L", puntos: 1, cantidad: 4 },
  { letra: "T", puntos: 1, cantidad: 4 },
  { letra: "D", puntos: 2, cantidad: 5 },
  { letra: "G", puntos: 2, cantidad: 2 },
  { letra: "C", puntos: 3, cantidad: 4 },
  { JS: "B", letra: "B", puntos: 3, cantidad: 2 },
  { letra: "M", puntos: 3, cantidad: 2 },
  { letra: "P", puntos: 3, cantidad: 2 },
  { letra: "H", puntos: 4, cantidad: 2 },
  { letra: "F", puntos: 4, cantidad: 1 },
  { letra: "V", puntos: 4, cantidad: 1 },
  { letra: "Y", puntos: 4, cantidad: 1 },
  { letra: "CH", puntos: 5, cantidad: 1 },
  { letra: "LL", puntos: 8, cantidad: 1 },
  { letra: "RR", puntos: 8, cantidad: 1 },
  { letra: "Ñ", puntos: 8, cantidad: 1 },
  { letra: "J", puntos: 8, cantidad: 1 },
  { letra: "X", puntos: 8, cantidad: 1 },
  { letra: "Z", puntos: 10, cantidad: 1 },
];

const casillerosEspeciales = {
  tp: [0, 7, 14, 105, 119, 210, 217, 224],
  dp: [16, 28, 32, 42, 48, 56, 64, 70, 154, 160, 168, 176, 182, 192, 196, 208],
  tl: [20, 24, 76, 80, 84, 88, 136, 140, 144, 148, 200, 204],
  dl: [
    3, 11, 36, 38, 45, 52, 59, 92, 96, 98, 102, 108, 116, 122, 126, 128, 132,
    165, 172, 179, 186, 188, 213, 221,
  ],
  centro: [112],
};

const salas = {};

function crearBolsa() {
  let bolsa = [];
  DISTRIBUCION_LETRAS.forEach((item) => {
    for (let i = 0; i < item.cantidad; i++) {
      bolsa.push({ letra: item.letra, puntos: item.puntos });
    }
  });
  return bolsa.sort(() => Math.random() - 0.5);
}

function emitirEstadoSala(nombreSala) {
  if (!salas[nombreSala]) return;
  const sala = salas[nombreSala];
  io.to(nombreSala).emit("estado-partida", {
    jugadores: sala.jugadores,
    turnoActual: sala.ordenTurnos[sala.turnoIndex] || null,
    fichasRestantes: sala.bolsaDeFichas.length,
  });
}

function avanzarTurnoSala(nombreSala) {
  const sala = salas[nombreSala];
  if (!sala) return;

  sala.turnoIndex = (sala.turnoIndex + 1) % sala.ordenTurnos.length;
  emitirEstadoSala(nombreSala);

  const idSiguiente = sala.ordenTurnos[sala.turnoIndex];
  if (idSiguiente === "MICHI-BOT-ID") {
    setTimeout(() => {
      ejecutarTurnoBot(nombreSala);
    }, 2000);
  }
}

// ========================================================
// 🔎 MOTOR ÁRBITRO DE LECTURA Y VALIDACIÓN DE PALABRAS
// ========================================================
function obtenerDatosCasilleroServidor(pos, tableroPartida) {
  return tableroPartida.find((f) => f.posicion === pos) || null;
}

function leerPalabraEnEjeServidor(posInicial, salto, tableroPartida) {
  let pos = posInicial;
  while (
    pos - salto >= 0 &&
    obtenerDatosCasilleroServidor(pos - salto, tableroPartida)
  ) {
    if (salto === 1 && pos % 15 === 0) break;
    pos -= salto;
  }
  let inicio = pos;
  let palabra = [];
  pos = inicio;
  while (pos <= 224 && obtenerDatosCasilleroServidor(pos, tableroPartida)) {
    palabra.push(obtenerDatosCasilleroServidor(pos, tableroPartida));
    if (salto === 1 && pos % 15 === 14) break;
    pos += salto;
  }
  return palabra;
}

// Procesa una jugada tentativa y devuelve si es válida, qué palabras armó y cuántos puntos da
function procesarYCalcularJugada(fichasNuevas, tableroActual) {
  // Generamos un tablero simulado agregando las fichas nuevas marcadas
  let tableroSimulado = tableroActual.map((f) => ({ ...f, esNueva: false }));
  fichasNuevas.forEach((f) => {
    tableroSimulado.push({
      posicion: f.posicion,
      letra: f.letra,
      puntos: f.puntos,
      esNueva: true,
    });
  });

  fichasNuevas.sort((a, b) => a.posicion - b.posicion);

  let esHorizontal = true;
  let filaBase = Math.floor(fichasNuevas[0].posicion / 15);
  fichasNuevas.forEach((f) => {
    if (Math.floor(f.posicion / 15) !== filaBase) esHorizontal = false;
  });

  let saltoPrincipal = esHorizontal ? 1 : 15;
  let palabrasAnotadas = [];

  // 1. Leer palabra sobre el eje principal de juego
  let palabraPrincipal = leerPalabraEnEjeServidor(
    fichasNuevas[0].posicion,
    saltoPrincipal,
    tableroSimulado,
  );
  if (palabraPrincipal.length > 1 || fichasNuevas.length === 1) {
    if (palabraPrincipal.length > 1) palabrasAnotadas.push(palabraPrincipal);
  }

  // 2. Leer palabras cruzadas generadas por cada ficha nueva
  let saltoSecundario = saltoPrincipal === 1 ? 15 : 1;
  fichasNuevas.forEach((ficha) => {
    let palabraCruzada = leerPalabraEnEjeServidor(
      ficha.posicion,
      saltoSecundario,
      tableroSimulado,
    );
    if (palabraCruzada.length > 1) palabrasAnotadas.push(palabraCruzada);
  });

  // Filtrar firmas duplicadas
  let palabrasUnicas = [];
  let firmas = new Set();
  palabrasAnotadas.forEach((pal) => {
    let firma = `${pal[0].posicion}-${pal[pal.length - 1].posicion}`;
    if (!firmas.has(firma)) {
      firmas.add(firma);
      palabrasUnicas.push(pal);
    }
  });

  if (palabrasUnicas.length === 0)
    return { esValida: false, puntosTotales: 0, strings: [] };

  // Validar TODAS las palabras contra el diccionario real
  let palabrasStrings = palabrasUnicas.map((pal) =>
    pal.map((l) => l.letra).join(""),
  );
  for (let str of palabrasStrings) {
    if (!diccionario.has(str)) {
      return {
        esValida: false,
        puntosTotales: 0,
        strings: palabrasStrings,
        falloEn: str,
      };
    }
  }

  // Calcular la matemática exacta de los puntos
  let puntosTotales = 0;
  palabrasUnicas.forEach((palabra) => {
    let multiplicadorPalabra = 1;
    let puntosEstaPalabra = 0;

    palabra.forEach((letra) => {
      let pts = letra.puntos;
      // Solo se aplican bonos si es una ficha recién colocada en este turno
      if (letra.esNueva) {
        if (casillerosEspeciales.dl.includes(letra.posicion)) pts *= 2;
        if (casillerosEspeciales.tl.includes(letra.posicion)) pts *= 3;
        if (
          casillerosEspeciales.dp.includes(letra.posicion) ||
          casillerosEspeciales.centro.includes(letra.posicion)
        )
          multiplicadorPalabra *= 2;
        if (casillerosEspeciales.tp.includes(letra.posicion))
          multiplicadorPalabra *= 3;
      }
      puntosEstaPalabra += pts;
    });
    puntosTotales += puntosEstaPalabra * multiplicadorPalabra;
  });

  if (fichasNuevas.length === 7) puntosTotales += 50;

  return {
    esValida: true,
    puntosTotales: puntosTotales,
    strings: palabrasStrings,
  };
}

// ==========================================
// 🔥 EL CEREBRO ARTIFICIAL DEL MICHI-BOT 🔥
// ==========================================
function ejecutarTurnoBot(nombreSala) {
  const sala = salas[nombreSala];
  if (!sala) return;

  const bot = sala.jugadores["MICHI-BOT-ID"];
  const letrasBot = bot.fichas.map((f) => f.letra);

  let mejorJugada = null;

  // Estrategia de escaneo basado en diccionario para engancharse
  if (sala.fichasEnTablero.length === 0) {
    // Primera palabra del juego (Debe pisar el 112 obligatoriamente)
    for (let palabra of diccionario) {
      if (palabra.length >= 2 && palabra.length <= 7) {
        let letrasAux = [...letrasBot];
        let sePuede = true;
        for (let l of palabra) {
          let idx = letrasAux.indexOf(l);
          if (idx !== -1) letrasAux.splice(idx, 1);
          else {
            sePuede = false;
            break;
          }
        }
        if (sePuede) {
          let posInicio = 112 - Math.floor(palabra.length / 2);
          let fichasAColocar = [];
          for (let i = 0; i < palabra.length; i++) {
            let infoL = DISTRIBUCION_LETRAS.find(
              (item) => item.letra === palabra[i],
            );
            fichasAColocar.push({
              posicion: posInicio + i,
              letra: palabra[i],
              puntos: infoL ? infoL.puntos : 1,
            });
          }

          let analisis = procesarYCalcularJugada(
            fichasAColocar,
            sala.fichasEnTablero,
          );
          if (analisis.esValida) {
            mejorJugada = {
              fichas: fichasAColocar,
              puntos: analisis.puntosTotales,
              texto: analisis.strings.join(", "),
            };
            break;
          }
        }
      }
    }
  } else {
    // Ya hay letras: escanear el tablero para cruzarse de forma legal
    let fichasFijas = [...sala.fichasEnTablero].sort(() => Math.random() - 0.5);

    for (let fija of fichasFijas) {
      for (let palabra of diccionario) {
        // Filtros de longitud para regular dificultades
        if (sala.dificultadBot === "FACIL" && palabra.length > 3) continue;
        if (sala.dificultadBot === "MEDIO" && palabra.length > 5) continue;

        let idxLetra = palabra.indexOf(fija.letra);
        if (idxLetra !== -1) {
          let letrasNecesitadas =
            palabra.substring(0, idxLetra) + palabra.substring(idxLetra + 1);
          let letrasAux = [...letrasBot];
          let sePuede = true;

          for (let l of letrasNecesitadas) {
            let idx = letrasAux.indexOf(l);
            if (idx !== -1) letrasAux.splice(idx, 1);
            else {
              sePuede = false;
              break;
            }
          }

          if (sePuede) {
            let posInicio = fija.posicion - idxLetra;
            let choque = false;
            let fichasAColocar = [];

            for (let i = 0; i < palabra.length; i++) {
              let celdaDestino = posInicio + i;
              if (
                Math.floor(celdaDestino / 15) !==
                  Math.floor(fija.posicion / 15) ||
                celdaDestino < 0 ||
                celdaDestino > 224
              ) {
                choque = true;
                break;
              }

              if (celdaDestino !== fija.posicion) {
                if (
                  sala.fichasEnTablero.some((f) => f.posicion === celdaDestino)
                ) {
                  choque = true;
                  break;
                }
                let infoL = DISTRIBUCION_LETRAS.find(
                  (item) => item.letra === palabra[i],
                );
                fichasAColocar.push({
                  posicion: celdaDestino,
                  letra: palabra[i],
                  puntos: infoL ? infoL.puntos : 1,
                });
              }
            }

            if (!choque && fichasAColocar.length > 0) {
              // ¡Paso crítico! Pasamos la jugada tentativa por el árbitro estricto
              let analisis = procesarYCalcularJugada(
                fichasAColocar,
                sala.fichasEnTablero,
              );

              // Si el árbitro la aprueba (todas las palabras cruzadas existen), es viable
              if (analisis.esValida) {
                if (
                  !mejorJugada ||
                  analisis.puntosTotales > mejorJugada.puntos
                ) {
                  mejorJugada = {
                    fichas: fichasAColocar,
                    puntos: analisis.puntosTotales,
                    texto: analisis.strings.join(" y "),
                  };
                  if (sala.dificultadBot !== "DIFICIL") break; // Si no es difícil, se queda con la primera que sirva
                }
              }
            }
          }
        }
      }
      if (mejorJugada && sala.dificultadBot !== "DIFICIL") break;
    }
  }

  // APLICAR LA JUGADA DEL BOT SI ENCONTRÓ
  if (mejorJugada) {
    mejorJugada.fichas.forEach((fJugada) => {
      const idx = bot.fichas.findIndex((f) => f.letra === fJugada.letra);
      if (idx !== -1) bot.fichas.splice(idx, 1);
      sala.fichasEnTablero.push(fJugada);
    });

    bot.puntos += mejorJugada.puntos;

    for (let i = 0; i < mejorJugada.fichas.length; i++) {
      if (sala.bolsaDeFichas.length > 0)
        bot.fichas.push(sala.bolsaDeFichas.pop());
    }

    io.to(nombreSala).emit("actualizar-tablero", mejorJugada.fichas);
    io.to(nombreSala).emit("nuevo-mensaje-chat", {
      nombre: "🤖 Michi-Bot",
      texto: `Coloqué: "${mejorJugada.texto}" sumando ${mejorJugada.puntos} pts.`,
      id: "bot",
    });

    if (sala.bolsaDeFichas.length === 0 && bot.fichas.length === 0) {
      io.to(nombreSala).emit("fin-partida", sala.jugadores);
      return;
    }
    avanzarTurnoSala(nombreSala);
  } else {
    io.to(nombreSala).emit("nuevo-mensaje-chat", {
      nombre: "🤖 Michi-Bot",
      texto: `No encontré ningún cruce seguro que sea válido. Paso.`,
      id: "bot",
    });
    avanzarTurnoSala(nombreSala);
  }
}

// ========================================================
// 🔌 GESTIÓN DE CONEXIONES SOCKET.IO
// ========================================================
io.on("connection", (socket) => {
  console.log("Jugador conectado al Scrabble: " + socket.id);

  socket.on("unirse-sala", (datos) => {
    const nombreSala = datos.sala.toUpperCase();
    const nombreJugador = datos.nombre;
    const modoIA = datos.modoIA || false;

    if (!salas[nombreSala]) {
      salas[nombreSala] = {
        bolsaDeFichas: crearBolsa(),
        jugadores: {},
        ordenTurnos: [],
        turnoIndex: 0,
        fichasEnTablero: [],
        modoBotActivo: modoIA,
        dificultadBot: datos.dificultad || "MEDIO",
      };
    }

    const sala = salas[nombreSala];
    socket.join(nombreSala);
    socket.salaActual = nombreSala;

    let fichasJugador = [];
    for (let i = 0; i < 7; i++) {
      if (sala.bolsaDeFichas.length > 0)
        fichasJugador.push(sala.bolsaDeFichas.pop());
    }

    sala.ordenTurnos.push(socket.id);
    sala.jugadores[socket.id] = {
      id: socket.id,
      nombre: nombreJugador,
      puntos: 0,
      fichas: fichasJugador,
    };

    if (modoIA && !sala.jugadores["MICHI-BOT-ID"]) {
      let fichasBot = [];
      for (let i = 0; i < 7; i++) {
        if (sala.bolsaDeFichas.length > 0)
          fichasBot.push(sala.bolsaDeFichas.pop());
      }
      sala.jugadores["MICHI-BOT-ID"] = {
        id: "MICHI-BOT-ID",
        nombre: `Michi-Bot [${sala.dificultadBot}]`,
        puntos: 0,
        fichas: fichasBot,
      };
      sala.ordenTurnos.push("MICHI-BOT-ID");
    }

    socket.emit("sala-unida", {
      sala: nombreSala,
      tablero: sala.fichasEnTablero,
    });
    socket.emit("recibir-fichas", fichasJugador);
    emitirEstadoSala(nombreSala);
  });

  socket.on("jugar-palabra", (datosJugada) => {
    if (!socket.salaActual) return;
    const sala = salas[socket.salaActual];
    if (socket.id !== sala.ordenTurnos[sala.turnoIndex]) return;

    // Pasamos la jugada del humano por el mismo árbitro unificado
    let verificacion = procesarYCalcularJugada(
      datosJugada.fichas,
      sala.fichasEnTablero,
    );

    if (!verificacion.esValida) {
      socket.emit(
        "jugada-invalida",
        `¡Movimiento ilegal! La palabra "${verificacion.falloEn || "formada"}" no está en el diccionario o tus cruces son inválidos.`,
      );
      return;
    }

    // Si es válida, descontar fichas del atril y asentarlas al tablero
    let mano = sala.jugadores[socket.id].fichas;
    datosJugada.fichas.forEach((fJugada) => {
      const index = mano.findIndex((f) => f.letra === fJugada.letra);
      if (index !== -1) mano.splice(index, 1);
      sala.fichasEnTablero.push(fJugada);
    });

    // Asignar el puntaje real calculado por el backend
    sala.jugadores[socket.id].puntos += verificacion.puntosTotales;
    io.to(socket.salaActual).emit("actualizar-tablero", datosJugada.fichas);

    // === 📢 NUEVA MEJORA MULTIJUGADOR: ANUNCIO EN EL CHAT GENERAL ===
    // Armamos el texto uniendo las palabras que se formaron en la grilla
    let textoPalabras = verificacion.strings.join(" y ");
    io.to(socket.salaActual).emit("nuevo-mensaje-chat", {
      nombre: "⚖️ Árbitro",
      texto: `<strong>${sala.jugadores[socket.id].nombre}</strong> colocó: "${textoPalabras}" sumando ${verificacion.puntosTotales} pts.`,
      id: "sistema", // Usamos el ID de sistema o uno neutral para que resalte en el chat
    });
    // ===============================================================

    let nuevasFichas = [];
    for (let i = 0; i < datosJugada.fichas.length; i++) {
      if (sala.bolsaDeFichas.length > 0) {
        let f = sala.bolsaDeFichas.pop();
        nuevasFichas.push(f);
        mano.push(f);
      }
    }

    socket.emit("reponer-fichas", nuevasFichas);

    if (sala.bolsaDeFichas.length === 0 && mano.length === 0) {
      io.to(socket.salaActual).emit("fin-partida", sala.jugadores);
      return;
    }

    avanzarTurnoSala(socket.salaActual);
  });

  socket.on("enviar-mensaje-chat", (textoMensaje) => {
    if (!socket.salaActual || !salas[socket.salaActual]) return;
    const sala = salas[socket.salaActual];
    const jugador = sala.jugadores[socket.id];
    if (jugador) {
      io.to(socket.salaActual).emit("nuevo-mensaje-chat", {
        nombre: jugador.nombre,
        texto: textoMensaje,
        id: socket.id,
      });
    }
  });

  socket.on("cambiar-fichas", (fichasACambiar) => {
    if (!socket.salaActual) return;
    const sala = salas[socket.salaActual];
    if (socket.id !== sala.ordenTurnos[sala.turnoIndex]) return;

    let mano = sala.jugadores[socket.id].fichas;
    fichasACambiar.forEach((fC) => {
      const index = mano.findIndex((f) => f.letra === fC.letra);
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
    socket.emit("reponer-fichas", nuevasFichas);
    avanzarTurnoSala(socket.salaActual);
  });

  socket.on("pasar-turno", () => {
    if (!socket.salaActual) return;
    const sala = salas[socket.salaActual];
    if (socket.id !== sala.ordenTurnos[sala.turnoIndex]) return;
    avanzarTurnoSala(socket.salaActual);
  });

  socket.on("disconnect", () => {
    if (socket.salaActual && salas[socket.salaActual]) {
      const sala = salas[socket.salaActual];
      delete sala.jugadores[socket.id];
      sala.ordenTurnos = sala.ordenTurnos.filter((id) => id !== socket.id);
      if (sala.turnoIndex >= sala.ordenTurnos.length) sala.turnoIndex = 0;

      if (
        sala.ordenTurnos.length === 0 ||
        (sala.ordenTurnos.length === 1 &&
          sala.ordenTurnos[0] === "MICHI-BOT-ID")
      ) {
        delete salas[socket.salaActual];
      } else {
        emitirEstadoSala(socket.salaActual);
      }
    }
  });
});

const PORT = process.env.PORT || 3000;
server.listen(PORT, () =>
  console.log(`Servidor de Scrabble Avanzado v1.4.0 en puerto ${PORT}`),
);
