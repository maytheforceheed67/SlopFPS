# Sore Loser

A 3D first-person card shooter for two. Lose the point, pick a card. Play the solo run, a bot, or a friend online with custom rules.

## Put it online

[![Deploy to Render](https://render.com/images/deploy-to-render-button.svg)](https://render.com/deploy?repo=https://github.com/maytheforceheed67/SlopFPS)

Sign in to Render, press the button and approve. After a few minutes you get an address ending in `onrender.com`. Send it to a friend and play.

`render.yaml` holds the settings: free plan, Singapore. Every push to `main` updates the live game.
The free plan sleeps after 15 minutes without players and takes about a minute to wake up.

GitHub Pages will not work for online play, because it cannot run `server.js`.

## Run it on your own computer

It needs Node.js 18 or newer (https://nodejs.org) and nothing else.

- **Windows:** double-click `start-windows.bat`. If Windows asks about the firewall, allow it.
- **Mac or Linux:** open a terminal in this folder and run `node server.js`.

Leave the window open while you play. It prints the addresses to use.

## Play a friend

1. Press **Play a friend**, then **Open a table**.
2. Send your friend the link or the four-letter code.
3. Set the rules and press **Start the match**.

### On the same Wi-Fi

Your friend opens the "same Wi-Fi" address the server printed, such as `http://192.168.1.20:8080`.

### Over the internet, just for tonight

A Cloudflare quick tunnel gives your computer a temporary public address. No account needed.

1. Install it. Windows: `winget install Cloudflare.cloudflared`. Mac: `brew install cloudflared`.
2. With the server running, open a second terminal: `cloudflared tunnel --url http://localhost:8080`
3. Open the `trycloudflare.com` address it prints, open a table there and use **Copy link**.

The address stops working when you close that terminal, and it is a new one next time.

## Good to know

- To use another port: `PORT=9000 node server.js` (Windows: `set PORT=9000` first).
- The server only passes messages between the two players and saves nothing.
- Each player's own game decides when they were hit, so this is made for friends. It does not stop cheating.
- If someone's connection drops, their seat is held for 25 seconds.
- `public/index.html` is the whole game. `server.js` serves it and connects the players.
