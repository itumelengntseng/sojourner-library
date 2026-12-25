# Chainline online: the Round 1 hosting plan

Round 1 is the invited room: a few dozen readers Itu has added himself, no payments. The test room already does everything Round 1 needs; going online adds four things: an address with HTTPS, a safe home for the master key, backups, and a small monthly bill. Nothing here touches the Library: the two houses share no server, database or accounts.

## The shape

```
reader's phone ──HTTPS──> Caddy (port 443, free certificate) ──> python lab/server.py run --proxy (127.0.0.1:8737)
                                                                        │
                                                                        └── /srv/chainline/data   (key, readers, locked pages, log)
```

- **One small Linux server** (a VPS) runs Caddy and the room. The room listens only on the machine itself; Caddy is the only door.
- **`--proxy`** tells the room it sits behind HTTPS: cookies are marked Secure, browsers are told to stay on HTTPS (HSTS), and the pace limit uses each visitor's real address from Caddy.
- The room needs only Python 3 with `cryptography` and `fonttools`. No database server.

## Where the master key lives

`data/keys/master.key` opens every page and makes every reader mark. Rules:

1. **On the server**, readable only by the `chainline` user (`chmod 600`, folder `chmod 700`). The room never sends it anywhere.
2. **One offline copy**, made once, on something Itu holds: a USB stick in a drawer, or an entry in his password manager. `python lab/server.py backup <folder> --with-key` makes a zip with the key; move that zip off the server and delete it there.
3. **Never** in git (the repo ignores `chainline/data/`), never in email or chat, never in the nightly backups (they leave the key out by default).
4. If the key is lost, the locked pages can be locked again from the manuscripts with `prepare.py`, but every reader mark changes, so old leaks can no longer be traced. That is why the offline copy matters.
5. If the key may have leaked: make a new one (move the old `master.key` aside, run `prepare.py`), and keep the old key offline to trace leaks of the old pages.

## Backups

- **Nightly** (`deploy/backup.cron`): `python lab/server.py backup /var/backups/chainline` writes `chainline-backup-<date>.zip` of `data/` without the key: readers (passwords are scrypt hashes), progress, holdings, quote counts, the activity log and the locked pages.
- **Off the server, weekly**: copy the newest zip somewhere else (Itu's computer with `scp`, or the provider's own backup add-on). A server can be lost whole.
- **Check a backup (any time, a few seconds)**: `python lab/server.py check-backup <zip> --key <your offline master.key>` opens the zip in a temporary folder (the live `data/` is never touched; checking the newest backup only notes when, whether it restores, and whether the room had moved on since (a yes/no and counts, never names), for the desk's Backups line) and says how many readers, reading places and log lines it holds, whether the desk password and reading fonts are in it, and whether your offline key unlocks its pages. It then compares the backup with the room as it stands, in counts only (readers added since or gone, reading places, log lines, quote cards, books and pages) and says "The room has moved on since this backup: back up again…" or "The room hasn't changed since this backup." A damaged or cut-short zip is refused plainly. Run it on the newest zip after each weekly copy off the server.
- **Restore drill (once, before readers come)**: on a fresh machine with a fresh copy of `chainline/` (no `data/` yet), run `python lab/server.py restore <zip> --key <your offline master.key>`. It runs `check-backup` first, refuses a damaged zip or a wrong key, and refuses any room that already has data (it never overwrites or deletes anything). Then run the room, sign in as a test reader, read a page, and trace it at the desk.

## Costs (approximate; check the price at signup)

| What | Roughly |
|---|---|
| Small VPS (1 vCPU, 1–2 GB RAM) at a mainstream provider | about US$4–7 a month |
| Provider's automatic server backups (optional) | about 20% of the server price |
| Domain name (if Chainline doesn't use a subdomain of one Itu already owns) | about US$10–20 a year |
| HTTPS certificate (Caddy with Let's Encrypt) | free |
| Email for sign-in | none: Round 1 readers get their password from Itu |

So Round 1 is about **US$5–10 a month**. A provider with a Johannesburg or Cape Town region keeps pages fastest for South African readers; a European region is fine too.

## Steps

Steps 1–3 need Itu (accounts, payment, DNS). The rest can be done by the build team once Itu gives it access to the server, or by Itu following them.

1. **Server**: open an account with a VPS provider and create the smallest Ubuntu LTS server. Add an SSH key (no password logins).
2. **Address**: choose the address (e.g. `read.<your domain>`), and at the domain's DNS add an **A record** pointing it to the server's IP address.
3. **Pay** for the server (and the domain, if new).
4. **Install** (as root on the server):
   ```
   apt update && apt install -y python3 python3-cryptography python3-fonttools caddy ufw
   ufw allow OpenSSH && ufw allow 80 && ufw allow 443 && ufw enable
   useradd --system --create-home --home-dir /srv/chainline chainline
   mkdir -p /var/backups/chainline && chown chainline /var/backups/chainline
   ```
5. **Copy the room** (from the repo's `chainline/` folder, without `books/` or `data/`) to `/srv/chainline`, then copy Itu's own `data/` folder (with the key) from his device into `/srv/chainline/data`. Then:
   ```
   chown -R chainline /srv/chainline && chmod 700 /srv/chainline/data/keys && chmod 600 /srv/chainline/data/keys/master.key
   ```
   (Or start fresh on the server: upload the editions, run `import_books.py edition` and `prepare.py` there, then `server.py setup` for the desk password.)
6. **Run it**: copy `deploy/chainline.service` to `/etc/systemd/system/`, `deploy/Caddyfile` to `/etc/caddy/Caddyfile` (with the real address), then
   ```
   systemctl daemon-reload && systemctl enable --now chainline && systemctl reload caddy
   ```
   Open `https://<address>`: the shelf appears; `https://<address>/desk` asks for the desk password.
7. **Backups**: copy `deploy/backup.cron` to `/etc/cron.d/chainline-backup`. Make the offline key copy (see above). Do the restore drill.
8. **New books later**: upload the edition from the Library's "Download Markdown" (or "Send to Chainline") to the server, then as the `chainline` user `python3 lab/import_books.py edition <file> books` and `python3 lab/prepare.py`, then `systemctl restart chainline`. Readers, keys and holdings stay.

## Before the first real reader

- A short privacy note on the sign-in page: what the room keeps (name, email, devices, pages read, quote counts) and why (the gate and leak tracing). South Africa's POPIA applies to readers' personal information.
- Approve or remove each word-swap pair (`swaps.json`), since they change the prose some readers see.
- The desk password is long and used only by Itu.
