# Tideline performance profile

- Generated: 2026-11-27T13:04:42.498Z
- Build: Vite optimized production preview
- Browser: Chromium 159.0.8154.6
- OS: Windows_NT 10.0.26200 (x64)
- CPU: AMD Ryzen 7 5825U with Radeon Graphics          (16 logical cores)
- Installed memory: 31.40 GiB
- Viewport: 1440 × 900 at device scale 1
- Match: 180 s, spawn interval 30 s, profiling health fixture 1000000; observed 183.54 s
- Average frame rate: 16.99 FPS (target 60; **not met**)
- p95 frame interval: 66.7 ms
- Entity count: max 6, average 2.8 across 35 samples
- Post-GC heap change from cycle 1 to 5: 0.67 MiB; monotonic: true

## Five lifecycle memory cycles

| Cycle | Post-GC JavaScript heap |
| --- | ---: |
| 1 | 6.58 MiB |
| 2 | 6.88 MiB |
| 3 | 7.01 MiB |
| 4 | 7.10 MiB |
| 5 | 7.25 MiB |

## Limitations

The 60 FPS target was not met in this headless Chromium run (16.99 average FPS); profile GPU/compositor details and repeat in the target interactive environment before drawing a general device-performance conclusion. Single local reference machine and Chromium build; the profiling URL raises player health to 1,000,000 only to keep the 180-second simulation alive. RAF timing includes browser scheduling and compositor effects. Heap values are post-GC JavaScript heap, not total GPU/process memory. Entity counts are sampled once per five seconds. Post-GC heap increased monotonically by 701,864 bytes over five short cycles; this does not prove a leak, but no plateau was observed and longer profiling is warranted.
