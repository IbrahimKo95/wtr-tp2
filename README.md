# WTR TP2 - Sondages en direct

Dépôt : https://github.com/IbrahimKo95/wtr-tp2

## Lancement

```bash
docker compose up --build -d
```

- Participant : http://localhost:3000
- Animateur : http://localhost:3000/animateur.html

Token de test de l'animateur : `animateur-secret` (variable `ADMIN_TOKEN`, voir `.env.example`).

## Événements socket.io

Namespace `/` (participants, `auth: { pseudo }`)

| Nom | Sens | Données |
|---|---|---|
| `rooms` | serveur → client | `string[]` |
| `room:join` | client → serveur | `room: string` |
| `room:joined` | serveur → client | `room: string` |
| `room:presence` | serveur → salle | `string[]` (pseudos) |
| `poll:open` | serveur → salle | `{ poll: Poll, results: Record<string, number> }` |
| `vote` | client → serveur | `{ pollId: number, choice: string }`, ack `{ ok: boolean, error?: string }` |
| `poll:results` | serveur → salle | `{ poll: Poll, results: Record<string, number> }` |
| `poll:closed` | serveur → salle | `{ poll: Poll, results: Record<string, number> }` |

Namespace `/admin` (animateur, `auth: { token }`)

| Nom | Sens | Données |
|---|---|---|
| `rooms` | serveur → client | `string[]` |
| `poll:open` | client → serveur | `{ room: string, question: string, choices: string[] }`, ack `{ ok: boolean, error?: string }` |
| `poll:close` | client → serveur | `room: string`, ack `{ ok: boolean, error?: string }` |
| `poll:results` | serveur → client | `{ poll: Poll, results: Record<string, number> }` |
| `admin:stats` | serveur → client | `{ room: string, present: number, voted: number }[]` |


## Avancement

- Terminés : F1 à F10, B3
- Non faits : B1, B2, B4
