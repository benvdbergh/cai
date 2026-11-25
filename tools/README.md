# tools/

| Folder | What |
| --- | --- |
| `benchmark/` | Keyword baseline for the synthetic benchmark (D43), and the caid search runner (FEAT-014): `npm run benchmark:caid` ingests each fixture through caid, restores it from a graph backup and scores caid search against the keyword baseline (the Phase 1 exit gate). The email replay harness (FEAT-032) scores a local file and writes the score only in that directory. |
| `spikes/` | Throwaway technology checks, not engine code; `ladybug/` checks 07 · Assumptions A2 and A9, `storage-cost/` measures A3 |

Release scripts come later (G2).
