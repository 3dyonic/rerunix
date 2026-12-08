---
generated: "By open-ds from the scheme. Do not edit by hand."
sidebar_position: 11
title: "Voice and tone"
description: "Rerunix: How the product speaks: the words in every component."
---

# Voice and tone

How the product speaks: the words in every component.

## The five answers

| Question | Answer | Why |
| --- | --- | --- |
| Which kinds of copy does it need? | Labels, messages and articles | Articles are the product; the UI copy must match them. |
| How many tones does it use? | One | Rerunix reports results. One plain tone everywhere, so a result never sounds friendlier than its runs. |
| How is the voice defined? | Principles and examples | Editors work from principles and examples, not word lists. |
| How does it sound? | Plain and direct | No theater: say what ran and what it showed, in plain words, with no warmth that the evidence did not earn. |
| Where do the words matter most? | Articles and guides | Most words are in articles and guides. |

## Tokens

Each token points to another token. Values live only on primitives, below.

| Token | Points to |
| --- | --- |
| `content.action.commit` |  |
| `content.action.cancel` |  |
| `content.action.destroy` |  |
| `content.action.retry` |  |
| `content.action.empty-action` |  |

## When to use what

| Situation | Use | Not | Why |
| --- | --- | --- | --- |
| A button label | A plain verb that names the result | A warm or clever label | Plain words: the label says exactly what will happen. Example: “Copy pin line” |
| The words of an error | Say what failed, in which run, and the next step | An apology with no detail | People need the failing run to decide; the detail is the help. Example: “Run 42 failed the lock check on task 2. Re-run task 2.” |
| A success message | Name what passed and the check that passed it | Praise | A pass is only worth what checked it. Example: “Pass: 9 of 9 checks, by the lock and data-loss checks.” |
| An empty state | Say what is missing and the one step that fills it | An invitation with no next step | Plain and useful: a gap in evidence is a fact, not a mood. Example: “No runs yet. Run the four checks.” |
| A confirmation question | Say what changes and what cannot be undone | Soft reassurance | A plain account lets people decide without error. Example: “Unpin sql-migration-guard? PRs already merged keep their record.” |
| A first visit | One sentence: what the skill does and how many runs back it | A welcome line | People arrive fresh for a few minutes; the claim and its backing come first. Example: “Checks a SQL migration for table locks and data loss. 12 runs back this page.” |
