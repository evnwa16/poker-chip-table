# Poker Chip Table

A Texas Hold'em chip tracker for in-person games. Deal real cards; the app handles chips, blinds, turns, betting and pots.

## Features

- **Players and chips:** add players, set starting stacks, buy-ins and cash-outs, sit out, remove.
- **Full No-Limit Hold'em betting:** fold, check, call, bet, raise and all-in, with correct turn order (heads-up included), the big blind's option, minimum raises, and short all-ins that don't reopen raising.
- **Side pots:** main and side pots are worked out automatically, unmatched bets go back, and ties split, with the odd chip going to the first winner left of the button.
- **Raise panel:** a chip-stack slider (0–400% of the pot), x2/x3/x4 and ½ pot/¾ pot/Pot presets, a box for typing an exact amount, and +/− buttons.
- **Table view:** a dark portrait table with nameplates, dealer/blind badges, action bubbles, a face-down board that flips as each street is dealt, street titles and a winner burst.
- **Stats:** chips, net win/loss, hands won and played, chips won, and biggest pot for each player.
- **Undo, reset menu and hand log.**
- **Multiplayer (on claude.ai):** players scan a QR code, join from their phones and act on their own turn; every device updates live.

## Files

| File | What it is |
| --- | --- |
| `index.html` | The whole app: table, controls, menu and syncing |
| `engine.js` | The poker rules as pure functions over a JSON game state |
| `tests/engine.test.js` | Rule tests plus 3,000 random games that check no chips appear or disappear |

## Running it

- **On claude.ai:** the app is published as a Claude artifact. Shared multiplayer, the QR join and live updates only work there, because they use the artifact's shared database and user sign-in.
- **Locally:** open `index.html` in a browser. It runs as a one-device game (pass the device around) and saves to that browser.
- **Tests:** `npm test` (needs Node.js; no dependencies).

## Multiplayer setup (claude.ai)

1. Open the artifact and use **Share** to invite each player's email as an **Editor** (or share with your organization as **Contributor** on a Team plan). A public link only lets people watch.
2. On the host laptop, open the QR code (top right). Players scan it, sign in to Claude, and tap **Join**.
3. Only the page owner hosts: deals, awards pots and changes chips. Players control only their own seat, on their turn.
