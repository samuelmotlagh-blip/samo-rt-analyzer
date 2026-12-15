# Verified local replay: QNX 8.0.0 native scheduler excerpt (2026-12-14)

Own instrumented QNX 8.0.0 guest, QEMU 11.1.0 x86-64 TCG, one virtual CPU, Windows host, native boot-overlapping lab capture 2026-12-04. This is native guest software data, not a physical or controlled workload benchmark. CLI checkout was unchanged. The original KEV, vendor export and raw selected event rows are not distributed. Use your own authorized capture to reproduce the pipeline.

## Reproduce locally from the lab capture on the SDK-equipped Windows host
PowerShell, with Paths adjusted for a judge's own capture:
```powershell
$format = 't:%t CPU:%02C %-16Z:%-18z'
& $traceprinter -n -p $format -f $capture | Set-Content -Encoding utf8NoBOM vendor-export.txt
node select-traceprinter-window.mjs vendor-export.txt 4100000 4200000 selected-window.txt
node cli.mjs traceprinter selected-window.txt
node cli.mjs csv traceprinter selected-window.txt
```

Known lab capture SHA-256 `23bc6628a9b21516660f7d389bdccddd3f72d186eadc8cfc0671653a56e94473`; this replay's UTF-8 Windows export SHA-256 `368370b76b9f5e3d749cce884120cef31f520467fb5ff4e5574f3cf7d63f377a`; excerpt SHA-256 `81f42ce2c4ceefed9d82b25dff5f44296d83d2aedca2c39fb2723eedcfb4faf4`. A different capture has its own bounds and hashes.

## What was observed
- Vendor traceprinter 1.02 and unmodified Analyzer CLI both exited 0 on the disclosed path; CSV CLI exited 0 with 45 lines (header plus 44 slices).
- A deliberately selected contiguous [4,100,000, 4,200,000) µs presentation window, from a set of candidate window probes. All 294 vendor event lines in the selected span were kept (export lines 43,497–43,790, including non-thread categories); 112 were THREAD records. No interpolation or internal deletion of ambiguous records was used. CLI ignores non-thread metadata, and the reported span is based on the retained scheduling events, not the requested bounds.
- 96,208 µs of observed scheduling window; 44 closed slices; 36 observed ready-to-running delays (2–1143 µs); 237 µs unknown; one unclosed run. Thread tracing alone cannot infer idle/CPU utilization or make deadline claims.
- Full prepared text remains rejected at the first unsupported THREAD event; full normalized copy remains rejected on repeated running observations. The adjacent 4.2s–4.3s probe also exits 1 on an unsupported record. This proves a bounded native excerpt workflow, not broad raw capture compatibility, independent timing accuracy, or native acceptance at scale. Keep full replay limitation in demo and submission copy.

