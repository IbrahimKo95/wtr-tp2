import express from "express";
import cors from "cors";
import { Server } from "socket.io";
import type { Participant } from "./types.js";

const app = express();
app.use(cors());

const PORT = Number(process.env.PORT) || 4000;
const server = app.listen(PORT, () => console.log(`http://localhost:${PORT}`));

const io = new Server(server, {
  cors: { origin: "*" },
});

const ROOMS = ["salle-1", "salle-2", "salle-3"];
const participants = new Map<string, Participant>();

function getPseudo(auth: { pseudo?: string }): string {
  return String(auth.pseudo ?? "").trim();
}

function sendPresence(room: string) {
  const pseudos = [...participants.values()]
    .filter((p) => p.room === room)
    .map((p) => p.pseudo);
  io.to(room).emit("room:presence", pseudos);
}

io.use((socket, next) => {
  const pseudo = getPseudo(socket.handshake.auth);
  if (!pseudo) {
    return next(new Error("Pseudo manquant"));
  }
  if (participants.has(pseudo)) {
    return next(new Error("Pseudo déjà pris"));
  }
  next();
});

io.on("connection", (socket) => {
  const participant: Participant = { pseudo: getPseudo(socket.handshake.auth), room: null };
  participants.set(participant.pseudo, participant);
  socket.emit("rooms", ROOMS);

  socket.on("room:join", (room: string) => {
    if (!ROOMS.includes(room) || room === participant.room) {
      return;
    }
    const oldRoom = participant.room;
    if (oldRoom) {
      socket.leave(oldRoom);
      participant.room = null;
      sendPresence(oldRoom);
    }
    socket.join(room);
    participant.room = room;
    socket.emit("room:joined", room);
    sendPresence(room);
  });

  socket.on("disconnect", () => {
    participants.delete(participant.pseudo);
    if (participant.room) {
      sendPresence(participant.room);
    }
  });
});
