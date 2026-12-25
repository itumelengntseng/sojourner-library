# The reading room: free private test build

This runs the reading room on your own phone or PC. It costs nothing, needs no
online accounts, and nobody else can reach it unless you choose to let a phone
on your own Wi-Fi in.

It now holds three whole books, about 237,000 words: Sojourner: The Ledger (28 chapters), Seriti, Book One (30 chapters, working title) and The Sojourner in Harlem, Book One, Figments edition (12 chapters). Chapter one of each is free to read without signing in; the rest needs a reader account.

## What it does

- **Locks the books.** Every page is encrypted with AES-256-GCM. The key sits in `data/keys/master.key` on your device only.
- **Opens one page at a time.** A page is unlocked only for a signed-in reader, or for anyone on the free first pages.
- **Scrambles the text.** Each reader session gets one of 16 reading fonts with the letters shuffled. The screen shows your words; copy and paste gives gibberish.
- **Marks every copy.** Some spaces become no-break spaces and some approved twin words swap (somebody / someone), in a pattern only one reader has. Faint chain lines behind the page spell the reader's mark too.
- **Holds the gate.** 3 devices per reader, one reading at a time, a pace limit, and an automatic pause if an account reads faster than a person can.
- **Traces leaks.** Paste a leaked passage into the desk and it tells you whose copy it was.

## Install, once

**Android (Termux):**

```
pkg install python python-cryptography
pip install fonttools
```

**Windows (PowerShell):**

```
py -m pip install fonttools cryptography
```

## Run it

**On your phone:** save reading-room-lab.zip to your Downloads folder first, then in Termux:

```
termux-setup-storage
pkg install unzip
cd ~
unzip -o ~/storage/downloads/reading-room-lab.zip
cd reading-room-lab
```

`termux-setup-storage` asks once for permission to see your files: tap Allow. If the zip saved under another name, `ls ~/storage/downloads` shows it.

**Then, on phone or PC,** inside the reading-room-lab folder:

```
python lab/prepare.py
python lab/server.py setup
python lab/server.py add "Test Reader" test@example.com testpass123
python lab/server.py run
```

On Windows, write `py` where it says `python`.

Then open **http://127.0.0.1:8737** in your browser. Your desk is at **http://127.0.0.1:8737/desk**.

To test from your phone while the room runs on your PC, use `python lab/server.py run --lan`, then open the PC's Wi-Fi address with `:8737` on the phone. Only do this on a network you trust.

## Try to break it

1. Read the free pages without signing in, then turn to page 4: it asks you to sign in.
2. Sign in as your test reader and read on.
3. Select text and copy it into a note: you get gibberish.
4. Paste that gibberish into **Trace a leak** on the desk: it names your test reader.
5. Tap Next very fast: after a few pages it asks you to slow down.
6. Sign in on a fourth browser: it refuses.

## Your books

To load new drafts, put the manuscript files in a folder called `manuscripts` (The Ledger as Markdown, Seriti and Figments as Word files, with the same names as before) and run `python lab/import_books.py manuscripts books`, then `python lab/prepare.py`. Before a new edition replaces a book, `python lab/import_books.py edition <file> books --check` says what would change (chapters added, removed, renamed, reworded or moved, and whether the free chapters move) and writes nothing. Your author's notes (About this draft, Revision notes, the contents list) stay out of the reader's text.


Each book is a folder in `books/` with a `book.json` and its chapters as `.md` files, one chapter per file, with `## Chapter title` at the top. After any change, run `python lab/prepare.py` again. Your readers and keys stay.

**Glossary:** each book folder has a `glossary.json`. It starts empty. Add your words and meanings under "words", like `"seriti": "<your meaning>"`, then run `prepare.py`. Readers see those words with a dotted underline and tap one to read your meaning.

## Before real readers

- **Word swaps:** `swaps.json` holds example twin words from your Ledger draft. Approve or remove each pair, because they change your prose for some readers.
- **Keep `data/` private.** It holds your key and your readers. Never upload it.
- **This build is for testing on your own device.** Putting it online needs HTTPS and proper hosting first.

The reading font is Literata and the label type is Archivo, both under the SIL Open Font License (`fonts/Literata-OFL.txt`, `fonts/Archivo-OFL.txt`). The room serves both itself, so it needs no internet.

## The look (Plinth)

- **Front room** (`/`): the shelf is the whole page. Each book is a flat field of its own colour (`book.json` "colour"), with a museum label under it: title, author, chapters.
- **Book page** (`/book?b=<slug>`): one decision on one screen: Read chapter one free, Start reading, or Continue at page N.
- **Reading page** (`/read?book=<slug>`): calm paper in Literata, faint chain lines, and a Paper / Day / Night button.
- **Your room** (`/room`): a signed-in reader's books with progress, and their devices (2 of 3) with Remove (one a week). Their place in each book is kept by the room, so it follows them to another device.
- **Desk** (`/desk`): museum-label type; on a phone the readers table stacks. It holds: readers (pause, clear devices, accessible mode), holdings (own / borrow until a date / none, per book), the Pulse (where readers stop, by chapter), add a reader, trace a leak, and recent activity.
- **Both ways** (`/saga`): the saga in the order it happens or the order it was written (`saga.json`, yours to fill in). The last page of a book opens the next in the reader's order.
- **Quote cards**: on the reading page, Quote → select up to 280 characters → a card image with the title, your name and "Read chapter one free in Chainline". 10 a month per reader, each logged with their mark.
- **Accessible mode**: switched on per reader at the desk, for readers who use a screen reader: real text, a mark at every space, the same gate.
- **Backups**: `python lab/server.py backup <folder>` zips `data/` without the master key (`--with-key` to include it; keep that zip offline). `python lab/server.py check-backup <zip> [--key <offline master.key>]` proves a backup restores, without touching `data/`, and says in counts whether the room has moved on since (for the newest backup, the desk's Backups line then says so too: "Checked today 14:02: it restores; the room had moved on since (…), so back up again."); `python lab/server.py restore <zip> --key <offline master.key>` restores one into a room that has no data yet (it refuses any room that has). Going online: see `DEPLOY.md`.

`python chainline/tests/test_room.py --shots <folder>` also saves a 375px screenshot of each page.
