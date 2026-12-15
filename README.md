# talon-flow

Two modules I took out of my TALON system: an LLM job scorer and an application tracker. They are code excerpts, not a runnable project.

**Status:** partial. The files import `model-config.mjs`, `nvidia-client.mjs` and local `logs/` and credential files that are not in this repo, so they cannot run from here. Not tested.

## What each file does
- `src/filter.mjs` scores job postings. A rule check runs first and rejects postings whose text contains certain exclusion terms (for example a clearance requirement), so those never reach the model. The rest go to an LLM that returns a ten-dimension score as JSON. A small boost is then applied from the jobs I had approved before.
- `src/crm.mjs` keeps an application tracker in a JSON file. It reads parsed Gmail results to mark an application as interview, rejected or offer, lists follow-ups that are due, and sends a weekly summary on Mondays.

## Stack
Node.js (ES modules), the Gmail API through `googleapis`, and an LLM called through a wrapper that is not included.

## Limitations
- Missing dependencies, as above.
- `crm.mjs` seeds the tracker with a fixed list of my own past applications, which would have to be replaced to reuse the code.
- The scoring prompt is written for my own profile and search.
- No tests.

## Where it fits
TALON is the self-hosted system described in [talon-activity](https://github.com/thousif3/talon-activity). Its full source is not public.
