# SAMO RT Analyzer — Engineering evidence

Last checked: 2026-12-24.

**Status:** tested research prototype; not certified or production-validated.

- Offline Node.js CLI for scheduling diagnostics. Handles normalized event JSON and a documented subset of prepared QNX traceprinter text.
- Produces CPU coverage, thread state metrics, ready-to-running delays, explicit job deadline outcomes, comparisons, CSV and standalone comparison dashboard.
- Synthetic scenario fixtures and multicore stress tests; a selected native QNX 8.0.0 QEMU excerpt replay is documented separately.
- Independent repeat of `node --test` on Node 24.24.0 in a Linux scratch environment: **17 passed, 0 failed** on commit [cb5782d](https://github.com/samuelmotlagh-blip/samo-rt-analyzer/tree/cb5782d35f76c83f95d19cd643d2297401381991). No full QNX capture, physical device, or clinical validation was performed in this check.
- Skills demonstrated by the repository: JavaScript/Node.js, trace processing, time-series validation, CLI engineering, automated tests, synthetic benchmarks and realtime scheduling analysis.
- License: [MIT](LICENSE).

Sources: [README](README.md), [native replay limitations](NATIVE-WINDOW-REPLAY.md), [analysis tests](analysis.test.mjs), [phase 2 tests](phase2/phase2.test.mjs), [phase 3 tests](phase3/phase3.test.mjs).

Managed under the Samuel Motlagh GitHub account. Personal contribution and AI-assistance attribution should be confirmed before individual CV publication. This record summarizes public repository evidence only, not a claim of independent authorship, safety certification, contest placement, or regulatory compliance.
