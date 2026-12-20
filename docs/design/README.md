# Design docs

Larger changes start with a written design. This folder is where those documents live.

## Layout

- Spec: `YYYY-MM-DD-<topic>-design.md` — what is built and why, the options rejected, the risks.
- Plan: `YYYY-MM-DD-<topic>.md` — the ordered tasks that implement the spec.

## Rules

- Read the spec for an area before changing it; if you change the design, update the spec in the same pull request.
- Add a spec (and a plan, for work of more than a few tasks) before a larger change, and link it from the pull request.
- Keep code comments self-contained. A comment explains the constraint in place and does not point into this folder.
- Write these documents in English.
