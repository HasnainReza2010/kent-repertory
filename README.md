# Kent Repertory

Bilingual (Bangla/English) homeopathic repertorization web app built on J.T. Kent's Repertory.
Plain Node.js backend + plain HTML/CSS/vanilla JS frontend. Zero npm dependencies, no build step.

## Run locally

Requires Node.js LTS (installed in Termux with `pkg install nodejs-lts git`).

```sh
node server.js
```

Then open `http://localhost:3000` on the phone. Check `http://localhost:3000/api/health`.

## Test

```sh
node --test
```

## Docs

- `docs/kent-repertory-rag.md` — product PRD (Kent's Repertory RAG)
- `docs/Morshed Holistic Care dev proposal.md` — future scope only, not built now
- `docs/ROADMAP.md` — phases and "Done when" criteria
- `docs/DECISIONS.md` — decisions and open questions

Agent rules live in `AGENTS.md`; task skills live in `.opencode/skills/`.
