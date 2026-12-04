import express from "express";
import cors from "cors";
import { Server } from "socket.io";
import type { Participant, Poll, Vote } from "./types.js";

const app = express();
app.use(cors());

const PORT = Number(process.env.PORT) || 4000;
const server = app.listen(PORT, () => console.log(`http://localhost:${PORT}`));

const io = new Server(server, {
  cors: { origin: "*" },
});
const admin = io.of("/admin");

const ROOMS = ["salle-1", "salle-2", "salle-3"];
const participants = new Map<string, Participant>();
const polls: Poll[] = [];
const votes: Vote[] = [];

type Ack = (res: { ok: boolean; error?: string }) => void;

function getPseudo(auth: { pseudo?: string }): string {
  return String(auth.pseudo ?? "").trim();
}

function sendPresence(room: string) {
  const pseudos = [...participants.values()]
    .filter((p) => p.room === room)
    .map((p) => p.pseudo);
  io.to(room).emit("room:presence", pseudos);
  sendStats();
}

function sendStats() {
  const stats = ROOMS.map((room) => {
    const poll = getOpenPoll(room);
    return {
      room,
      present: [...participants.values()].filter((p) => p.room === room).length,
      voted: poll ? votes.filter((v) => v.pollId === poll.id).length : 0,
    };
  });
  admin.emit("admin:stats", stats);
}

function sendResults(poll: Poll) {
  const data = { poll, results: getResults(poll) };
  io.to(poll.room).emit("poll:results", data);
  admin.emit("poll:results", data);
  sendStats();
}

function getOpenPoll(room: string): Poll | undefined {
  return polls.find((p) => p.room === room && p.open);
}

function getResults(poll: Poll): Record<string, number> {
  const results: Record<string, number> = {};
  for (const choice of poll.choices) {
    results[choice] = votes.filter((v) => v.pollId === poll.id && v.choice === choice).length;
  }
  return results;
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
    const poll = getOpenPoll(room);
    if (poll) {
      socket.emit("poll:open", { poll, results: getResults(poll) });
    }
  });

  socket.on("vote", (data: { pollId: number; choice: string }, ack: Ack) => {
    const poll = polls.find((p) => p.id === data.pollId);
    if (!poll || !poll.open) {
      return ack({ ok: false, error: "Sondage clos" });
    }
    if (participant.room !== poll.room) {
      return ack({ ok: false, error: "Vous n'êtes pas dans la salle du sondage" });
    }
    if (!poll.choices.includes(data.choice)) {
      return ack({ ok: false, error: "Choix inconnu" });
    }
    if (votes.some((v) => v.pollId === poll.id && v.pseudo === participant.pseudo)) {
      return ack({ ok: false, error: "Vous avez déjà voté" });
    }
    votes.push({ pollId: poll.id, pseudo: participant.pseudo, choice: data.choice });
    ack({ ok: true });
    sendResults(poll);
  });

  socket.on("disconnect", () => {
    participants.delete(participant.pseudo);
    if (participant.room) {
      sendPresence(participant.room);
    }
  });
});

admin.use((socket, next) => {
  const token = socket.handshake.auth.token;
  if (!token || token !== process.env.ADMIN_TOKEN) {
    return next(new Error("Token invalide"));
  }
  next();
});

admin.on("connection", (socket) => {
  socket.emit("rooms", ROOMS);
  sendStats();

  socket.on("poll:open", (data: { room: string; question: string; choices: string[] }, ack: Ack) => {
    const question = String(data.question ?? "").trim();
    const choices = (data.choices ?? []).map((c) => String(c).trim()).filter((c) => c !== "");
    if (!ROOMS.includes(data.room)) {
      return ack({ ok: false, error: "Salle inconnue" });
    }
    if (!question) {
      return ack({ ok: false, error: "Question manquante" });
    }
    if (choices.length < 2 || choices.length > 4) {
      return ack({ ok: false, error: "Il faut entre 2 et 4 choix" });
    }
    if (new Set(choices).size !== choices.length) {
      return ack({ ok: false, error: "Choix en double" });
    }
    if (getOpenPoll(data.room)) {
      return ack({ ok: false, error: "Un sondage est déjà ouvert dans cette salle" });
    }
    const poll: Poll = { id: polls.length + 1, room: data.room, question, choices, open: true };
    polls.push(poll);
    io.to(poll.room).emit("poll:open", { poll, results: getResults(poll) });
    admin.emit("poll:results", { poll, results: getResults(poll) });
    ack({ ok: true });
    sendStats();
  });

  socket.on("poll:close", (room: string, ack: Ack) => {
    const poll = getOpenPoll(room);
    if (!poll) {
      return ack({ ok: false, error: "Aucun sondage ouvert dans cette salle" });
    }
    poll.open = false;
    io.to(room).emit("poll:closed", { poll, results: getResults(poll) });
    admin.emit("poll:results", { poll, results: getResults(poll) });
    ack({ ok: true });
    sendStats();
  });
});
