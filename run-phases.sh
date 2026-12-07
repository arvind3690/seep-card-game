#!/usr/bin/env bash
# Runs every phase in docs/PHASES.md one after another with Claude Code, each in a fresh session.
# Progress is tracked in docs/PROGRESS.md, so you can stop (Ctrl+C) and re-run: finished phases are skipped.
#
# Usage (from the repo root):   bash run-phases.sh            # all phases 0..7
#                               bash run-phases.sh 3          # start from phase 3
set -uo pipefail

START=${1:-0}
LAST=7
MAX_ATTEMPTS=3            # tries per phase before the script stops and asks you to look
PROGRESS=docs/PROGRESS.md
mkdir -p logs docs
[ -f "$PROGRESS" ] || printf "# Build progress\n\n" > "$PROGRESS"

command -v claude >/dev/null || { echo "Claude Code (claude) is not installed."; exit 1; }
command -v pnpm  >/dev/null || { echo "pnpm not found. Run: corepack enable"; exit 1; }
docker info >/dev/null 2>&1 || { echo "Docker is not running. Start Docker Desktop first."; exit 1; }

phase_done() { grep -q "^PHASE $1: DONE" "$PROGRESS"; }

for ((n=START; n<=LAST; n++)); do
  if phase_done "$n"; then echo "✓ Phase $n already done — skipping"; continue; fi

  for ((attempt=1; attempt<=MAX_ATTEMPTS; attempt++)); do
    echo "▶ Phase $n — attempt $attempt  (log: logs/phase-$n.log)"
    PROMPT="You are running unattended as part of an automated build. Nobody will answer questions, so never ask; decide using CLAUDE.md and docs/RULES.md and record the decision in docs/DECISIONS.md.

1. Read CLAUDE.md, docs/RULES.md, docs/PHASES.md and docs/PROGRESS.md.
2. Do PHASE $n from docs/PHASES.md completely. If docs/PROGRESS.md shows earlier partial work on PHASE $n, continue from where it stopped instead of starting over.
3. Run install, lint, typecheck and tests (plus anything in that phase's 'Done when' list) and fix every failure. Never weaken docs/RULES.md or delete tests to make things pass.
4. Commit your work with a clear message. Do NOT git push.
5. Update docs/PROGRESS.md: add a short section for PHASE $n listing what was built, what was verified, and any known gaps.
6. Only if every item in PHASE $n's 'Done when' list is truly met, add this exact line on its own at the end of docs/PROGRESS.md:
PHASE $n: DONE
If something is still failing, do not add that line; instead write under PHASE $n what is left so the next run can continue."

    claude -p "$PROMPT" \
      --permission-mode acceptEdits \
      --allowedTools "Bash,Read,Edit,Write,Glob,Grep" \
      2>&1 | tee -a "logs/phase-$n.log"

    if phase_done "$n"; then echo "✓ Phase $n complete"; break; fi
    echo "… Phase $n not marked done yet"
  done

  if ! phase_done "$n"; then
    echo "✗ Phase $n still not done after $MAX_ATTEMPTS attempts. Check logs/phase-$n.log and docs/PROGRESS.md,"
    echo "  fix or guide it in an interactive 'claude' session, then re-run: bash run-phases.sh $n"
    exit 1
  fi
done

echo "🎉 All phases complete. Review the commits, then: git push"
