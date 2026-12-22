# Two houses, one repo

This repo holds two separate products by Itumeleng Ntseng. They share one road between them and nothing else.

| | **The Library** · `library/` | **Chainline** · `chainline/` |
|---|---|---|
| Who it's for | Itu, plus anyone he hands a card to | Readers |
| What it is | Back of house: where the books are kept, drafted and managed | Shopfront: where readers come in and read |
| Inside | Halls, timed loans, the reading ledger, the family wall, the Harlem timeline, the Writer's Room, the Pitch Room | Front room, free first chapters, the reading page, the author's desk with leak tracing |
| Built with | Next.js + Supabase, on Vercel (root directory `library`) | Python test room on Itu's own phone or PC for now; online later |
| Tests | `cd library && npm test` | `python chainline/tests/test_room.py` |

## The road between them: an edition

A book moves one way only, from the Library to Chainline, as an **edition**. An edition is the Markdown file the Writer's Room makes with "Download Markdown": front matter, then `# Title`, then `## Chapter` headings. "Send to Chainline" (beside it) downloads a zip with the edition and its Chainline card (colour, subtitle, blurb, free chapters); the import takes either.

```
python chainline/lab/import_books.py edition the-ledger-for-chainline-2026-12-22.zip chainline/books
python chainline/lab/prepare.py
```

Re-importing an edition replaces that book's chapters. Its book card (colour, blurb, free pages) is kept, unless the zip brings a new card from the Library.

Chainline never writes back to the Library. Reader data stays in each house: Chainline readers are not Library card holders.

## What stays off GitHub

Manuscripts, editions and Chainline's keys and reader data are git-ignored: `chainline/books/`, `chainline/data/`, `chainline/manuscripts/` and `editions/*.md`. The build team works on placeholder text only. The real books live on Itu's own devices and in his Library.

## For the build team

Start with `docs/PROMPT.md`, then `docs/STATE.md` and `docs/BACKLOG.md`.
