# Poker Chip Table

A Texas Hold'em chip tracker for in-person games. Deal real cards; the app handles chips, blinds, turns, betting and pots.

## Start a table

You need [Node.js](https://nodejs.org/en/download) 18 or newer, installed once (free). Nothing else to install.

**One command** (Terminal on Mac or Linux, Command Prompt on Windows):

```bash
npx github:evnwa16/poker-chip-table
```

**Or download and double-click:**

1. [Download the ZIP](https://github.com/evnwa16/poker-chip-table/archive/refs/heads/main.zip) and unzip it.
2. Double-click **Start Poker Table** (`.command` on Mac, `.bat` on Windows; on Linux run `npm start` in the folder).
   - Mac, first time only: if it says it can't be opened, right-click it and choose **Open**, or go to System Settings → Privacy & Security → **Open Anyway**.
   - Windows, first time only: on "Windows protected your PC", click **More info → Run anyway**, and allow Node.js on private networks if the firewall asks.

The table screen opens in your browser (press **F** for full screen). Players scan its QR code with their phones on the same Wi-Fi; the first phone to join is the host. Keep the window open while you play and close it to stop. Starting again while it's running just reopens the table screen.

## Features

- **Players and chips:** add players, set starting stacks, buy-ins and cash-outs, sit out, remove.
- **Full No-Limit Hold'em betting:** fold, check, call, bet, raise and all-in, with correct turn order (heads-up included), the big blind's option, minimum raises, and short all-ins that don't reopen raising.
- **Side pots:** main and side pots are worked out automatically, unmatched bets go back, and ties split, with the odd chip going to the first winner left of the button.
- **Raise panel:** a chip-stack slider (0–400% of the pot), x2/x3/x4 and ½ pot/¾ pot/Pot presets, a box for typing an exact amount, and +/− buttons.
- **Table view:** a dark portrait table with nameplates, dealer/blind badges, action bubbles, a face-down board that flips as each street is dealt, chips that slide into the pot and over to the winner, and a winner burst.
- **Stats:** chips, net win/loss, hands won and played, chips won, and biggest pot for each player.
- **Undo, reset menu and hand log.**
- **Multiplayer:** the host laptop runs a small server; players scan a QR code, join from their phones' browsers (no accounts, no app) and act on their own turn. Every device updates live.

## Files

| File | What it is |
| --- | --- |
| `index.html` | The whole app: table, controls, menu and syncing |
| `engine.js` | The poker rules as pure functions over a JSON game state |
| `actions.js` | Every table action and who may do it (the host phone, a player's own seat, the TV's recovery menu). Server-side |
| `server.js` | The table server: serves the app, holds the shared table, applies actions and pushes live updates. Node built-ins only |
| `Start Poker Table.command` / `.bat` | Double-click launchers for Mac and Windows |
| `tests/` | Rule tests (with 3,000 random games that check no chips appear or disappear) and permission tests |

## How it works

No `npm install`: there are no dependencies. From the folder, `npm start` does the same as the launchers.

The server prints two links and opens the first:

- **Table screen:** `http://localhost:3000/tv?key=…`. Open it on the laptop and put it where everyone can see it. It shows the table and takes no actions. Click the faint **gear** in its top-right corner for the recovery menu (choose a new host, kick, new game) if the host's phone is gone.
- **Phones:** scan the QR code on the table screen. The **first phone to join is the host**: it plays its own seat and also deals, picks winners, kicks and changes blinds (the host can hand the role to someone else). Everyone else just plays their own seat.
- **Players:** `http://<laptop's Wi-Fi address>:3000/`. This is what the QR code in the menu opens. Phones must be on the same Wi-Fi. Each player types a name and taps **Join**, and controls only their own seat, on their turn.

Each `npm start` opens a new, empty table. The table is still saved in `data/table.json` as you play; to pick it back up after a crash, start with `RESUME=1 npm start`.

Opening `index.html` straight from disk still works as a one-device game (pass the device around), saved in that browser.

**Tests:** `npm test`.

### Settings

| Variable | Default | What it does |
| --- | --- | --- |
| `PORT` | `3000` | Port to listen on |
| `HOST` | `::` | Address to bind (all interfaces, IPv4 and IPv6, so phones can reach it) |
| `PUBLIC_URL` | `http://<Wi-Fi IP>:PORT/` | The link in the QR code. Set it if the laptop has several networks, or when hosting online |
| `HOST_KEY` | random, saved in `data/host-key` | Fix the table-screen key yourself |
| `RESUME` | off | `1` reopens the saved table instead of starting a new one |
| `DATA_DIR` | `./data` (`~/.poker-chip-table` via npx) | Where the table is saved |
| `OPEN` | on | `0` stops it opening the table screen in the browser |

### Phones can't connect?

Some Wi-Fi networks (schools, offices, hotels, guest networks) stop devices from reaching each other, so phones time out. Use a free Cloudflare tunnel instead. It gives the game a public https link that works from any network, mobile data included:

```bash
brew install cloudflared
npm run online
```

The QR code then uses the tunnel link. The link changes each time you start it. Anyone with it can join as a player; only the table-screen link opens the recovery menu.

If the QR code shows the wrong address, set **QR opens the wrong page?** in the menu, or start with `PUBLIC_URL=http://192.168.1.20:3000 npm start`.

### Hosting it online

`server.js` runs on any Node host (Render, Fly.io, a VPS). Set `PUBLIC_URL` to the site's https address and `HOST_KEY` to a long random string, and give it a persistent disk for `DATA_DIR`. It holds one table per server. The game traffic is plain HTTP, so put it behind HTTPS when it's on the internet.
