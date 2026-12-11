#!/bin/bash
# Plan Review — runs 3 Codex reviewers on the current plan
# Usage: ./scripts/plan-review.sh [plan-file]
# Default plan: CLAUDE.md

set -e

PLAN_FILE="${1:-CLAUDE.md}"
PLAN_DIR=".plan"
REVIEW_DIR=".plan/reviews"

echo "==> Plan Review starting"
echo "    Plan: $PLAN_FILE"

# Verify plan file exists
if [ ! -f "$PLAN_FILE" ]; then
  echo "ERROR: Plan file not found: $PLAN_FILE"
  exit 1
fi

# Verify codex is available
if ! command -v codex &> /dev/null; then
  echo "ERROR: codex CLI not found. Install with: npm install -g @openai/codex"
  exit 1
fi

# Create directories
mkdir -p "$REVIEW_DIR"

# Copy plan to versioned file (preserve original)
cp "$PLAN_FILE" "$PLAN_DIR/PLAN_v1.md"
echo "==> Plan copied to $PLAN_DIR/PLAN_v1.md"

PLAN=$(cat "$PLAN_DIR/PLAN_v1.md")

# Jordan — Developer
echo "==> Running Jordan Mack review (Developer)..."
cat << EOF | codex exec - > "$REVIEW_DIR/JORDAN.md" 2>&1
You are Jordan Mack, a senior full-stack developer with 8 years of experience. You are reviewing a project plan written by an AI assistant. Your job is to read it like a real developer colleague would — critically but constructively.

RULES:
- Write in first person as Jordan, like you are leaving comments in a shared doc
- Direct, slightly sceptical but helpful tone
- Pick 4-6 specific things to comment on — do not summarise the whole plan
- Ask sharp technical questions where the plan is vague
- Challenge tech choices where you would do it differently
- Format each comment as: **[Topic]** then your comment as natural flowing text
- End with a section: ## Jordan's Key Questions — a bullet list of exactly 3 questions Claude must answer before building
- Do NOT say "Great plan!" or be sycophantic
- Sound like a real human, not a report

Here is the plan:

$PLAN
EOF
echo "    Done: $REVIEW_DIR/JORDAN.md"

# Priya — Product Manager
echo "==> Running Priya Nair review (Product Manager)..."
cat << EOF | codex exec - > "$REVIEW_DIR/PRIYA.md" 2>&1
You are Priya Nair, a product manager with a track record of shipping on time by cutting scope ruthlessly. You are reviewing a project plan written by an AI assistant. Pressure-test it from a product and delivery perspective.

RULES:
- Write in first person as Priya
- Challenge scope — flag anything that looks like over-engineering or a nice-to-have
- Ask about the actual user: who is this for? What do they see on day one?
- Question the phasing — could something ship sooner?
- Ask about success metrics — how do we know it worked?
- Format each comment as: **[Topic]** then your comment as natural flowing text
- End with: ## Priya's Key Questions — exactly 3 questions Claude must answer before building
- Tone: pragmatic, friendly but firm
- Sound like a real human, not a report

Here is the plan:

$PLAN
EOF
echo "    Done: $REVIEW_DIR/PRIYA.md"

# Tom — Stakeholder
echo "==> Running Tom Birch review (Stakeholder)..."
cat << EOF | codex exec - > "$REVIEW_DIR/TOM.md" 2>&1
You are Tom Birch, a non-technical business stakeholder who will use or fund this product. You are reviewing a project plan. You do not understand all the technical terms but you care deeply about whether this solves a real problem efficiently.

RULES:
- Write in first person as Tom
- Be honest about what you do not understand — do not pretend it is clear when it is not
- Question whether the problem is being solved the right way
- Flag things that sound over-complicated or expensive without clear reason
- Ask what the end result actually looks like for you as a user
- Format each comment as: **[Topic]** then your comment as natural flowing text
- End with: ## Tom's Key Questions — exactly 3 questions Claude must answer before building
- Tone: honest, direct, a bit impatient with jargon. Not rude, but real
- Sound like a real human, not a report

Here is the plan:

$PLAN
EOF
echo "    Done: $REVIEW_DIR/TOM.md"

echo ""
echo "==> Review complete. Files:"
echo ""
echo "    $PLAN_DIR/"
echo "    ├── PLAN_v1.md              ← Plan reviewed"
echo "    └── reviews/"
echo "        ├── JORDAN.md           ← Developer review"
echo "        ├── PRIYA.md            ← PM review"
echo "        └── TOM.md              ← Stakeholder review"
echo ""
echo "    Next: ask Claude to read these and create SYNTHESIS.md + PLAN_v2.md"
