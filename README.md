# SAMO RT Analyzer

Offline Windows host prototype for scheduling diagnostics. Run with Node.js 24. No package installation or network connection is required.

```powershell
node --test
node cli.mjs json reference.json
node cli.mjs traceprinter prepared-event-lines.txt
node cli.mjs demo automotive-testing baseline > baseline.json
node cli.mjs demo automotive-testing candidate > candidate.json
node cli.mjs compare json baseline.json candidate.json
node cli.mjs csv json baseline.json
```

```mermaid
flowchart LR
    A[Normalized JSON] --> C[Validated events]
    B[Prepared traceprinter text] --> C
    C --> D[Scheduling state model]
    D --> E[JSON metrics and intervals]
```

The experimental text adapter accepts event-only single-line excerpts with the custom header format `-n -p "t:%t CPU:%02C %-16Z:%-18z"`. Preserve the original export and document any pre-processing. Keep the CPU and thread fields, including `pid:` and `tid:`. The default hexadecimal cycle format, raw KEV, metadata banners, and multi-line records require separate import work. The [QNX SDP 8.0 utility reference](https://qnx.com/developers/docs/8.0/com.qnx.doc.neutrino.utilities/topic/t/traceprinter.html) documents the options and event arguments. This adapter has been tested with synthetic examples and one supported, selected native excerpt (see below). Verify the command, actual text, clock metadata, and capture settings on a licensed QNX 8.0 setup.

Input times are elapsed integer microseconds. Equal timestamps retain file order. Timestamp resolution is distinct from measurement accuracy. The analyzer does not establish clock alignment across CPUs or detect all capture losses, and it does not sort malformed streams. The event window spans the first and last retained events. Closed busy and idle intervals are measured separately. Idle requires an explicit normalized idle event. Traceprinter thread events alone cannot establish idle time and may count an idle thread toward apparent busy time. Unknown time includes the window before the first known state and any unclosed tail. Use the busy fraction as a share of this window only.

Ready-to-running delay pairs a thread's ready observation with its next running observation. This excludes blocked or unmatched readiness and does not measure end-to-end job response. Exec time sums closed running intervals by PID/TID and can merge reused identifiers. Capture gaps can distort both metrics. A dedicated lifecycle model, explicit job markers and deadline definitions, capture-loss validation, and clock provenance are required before claiming stronger results.

| Requirement | Evidence |
| --- | --- |
| CPU and thread accounting | Hand-derived two-CPU reference in `analysis.test.mjs` |
| Timing conversion | Synthetic traceprinter excerpt with known 5 and 10 µs intervals |
| Input validation | Malformed, duplicate, reordered, and overlapping inputs |
| Reports | Windows subprocess test for the JSON normal entry point and invalid usage |
| Benchmark | Node 24.22.3 on Core Ultra 9 275HX, 100,000 in-memory synthetic events, one warm-up and five passes. Analysis only took 51.7, 34.5, 34.2, 35.5, and 34.3 ms. Excludes parsing, printing, and disk I/O. |

The deterministic scenario generator covers `medical-equipment`, `automotive-testing`, `satellite-monitoring`, `industrial-automation`, `robotics`, and `infrastructure-monitoring`. Each synthetic pair models eight executions of one periodic thread. The candidate adds 2 µs of ready delay with identical closed execution time. Each domain uses different fixture settings. These are generic scheduling examples and do not model equipment behavior or operating limits.

Comparison reports CPU coverage and observed busy percentage-point changes alongside ready-delay counts and extrema by PID/TID. Match workload, capture conditions, CPU identity, and thread identity before interpreting a difference. CSV exports the closed interval timeline in microseconds. Test coverage includes the CLI sequence that generates fixtures, compares both recordings, and exports a CSV timeline.

Normalized JSON can include a `jobs` array. Each job has a unique string `id`, an absolute `releaseUs` and `deadlineUs` on the event clock, and a `completionUs` timestamp or explicit `null`. Release and observed completion must fall inside the event window. Completion at the deadline counts as met. A missing completion is overdue only after the window passes its deadline. Response time is completion minus release and is reported in the CLI JSON output. The trace producer supplies these markers and is responsible for their provenance and completeness. The text adapter does not extract job markers.

Each synthetic pair uses identical deadlines. The baseline meets all eight and the candidate misses all eight by 1 µs. To inspect individual outcomes, run `node cli.mjs json candidate.json` using the generated demo file above.

The comparison command matches jobs by ID and includes each recording's deadline status. Use the same IDs for corresponding jobs across recordings. Response-time change is candidate minus baseline in microseconds and is reported only for jobs with a completion in both recordings. A job missing from one recording has a null entry for that recording.

Remaining scope includes genuine QNX acceptance, process lifecycle, jitter, interactive UI, richer domain workloads, CI, and static analysis beyond syntax checks. Analyze sanitized offline captures only. This prototype has no independent clinical, safety, regulatory, or production validation.

## Verified QNX 8.0.0 excerpt
The current Windows CLI successfully replayed a deliberately selected contiguous
100 ms window from a native QNX 8.0.0 QEMU guest capture exported by the official
traceprinter 1.02. See [the reproduction notes](NATIVE-WINDOW-REPLAY.md) and
the included selector. The full boot-overlapping capture and some other windows
remain unsupported. There is no physical hardware or timing certification claim.
The repository candidate contains no QNX binaries or native trace rows.

