# Planning Toolkit Lite

A lightweight, browser-based schedule review utility for construction and project controls professionals working with Primavera P6 XER exports.

## Why this project exists

Planning engineers frequently need to inspect schedule exports and compare progress updates without installing another scheduling platform. This project provides a transparent, local-first starting point for these review tasks. All computations are performed in the browser. No server, account, subscription, telemetry, or upload to a third party is required by the application.

## Features

- Read XER activity, project, and relationship records.
- Review missing predecessors/successors, high and negative total float, long remaining durations, mandatory and other constraints, duplicate IDs and activity codes.
- Flag duplicate, self, unknown-type, negative-lag, or external/missing-endpoint relationships.
- Flag activities blocked by cycles in the activity relationship graph.
- Compare two schedule exports by activity code, including additions, removals, changes to selected date fields, duration, float, physical progress, status and constraints.
- Filter, search, and export review findings in CSV format.
- Use a fully fictional water-network example to explore both review modes without sharing project data.

## Quick start

1. Download or clone this repository.
2. Open **standalone.html** in a modern desktop browser. It contains the HTML, CSS and JavaScript needed to run offline.
3. Choose **Load sample project**, or choose your own XER export and select **Run review**.
4. For update comparisons, choose **Compare updates**, select a reference XER and a current XER, then run the review.

Alternatively, launch the modular source with a local web server:

```bash
python3 -m http.server 8080
```

Open http://localhost:8080 in your browser. No Python package installation is necessary. The root index.html also works as a static GitHub Pages site.

## Development and tests

Node.js 20 or newer; no npm dependencies.

```bash
npm test
npm run build
```

The build recreates standalone.html from the modular source. Keep it committed alongside source changes.

- `src/core.mjs`: parser, audit, comparison and CSV utilities
- `src/app.mjs`: browser interaction
- `src/demo.mjs`: fictional schedule data
- `tests/core.test.mjs`: automated core unit tests

## Scope and limitations

This is an early-stage, independent review tool—not a scheduling engine, a substitute for professional review, or an official Oracle/Primavera product.

- Days are converted using a user-selected hours-per-day value (default: 8), rather than activity-specific calendars. High float and duration thresholds default to 44 days and are configurable examples, not mandated standards.
- In this tool, the float-at-or-below-zero metric is not equivalent to P6's actual critical path or longest path calculation.
- Most activity checks exclude completed activities. Start milestones are exempt from the missing-predecessor check; finish milestones are exempt from the missing-successor check.
- Missing relationship endpoints may be external ties, rather than invalid data; they are flagged for manual review. Cycle-blocked counts may include downstream activities.
- Comparisons are limited to supported TASK fields and match activity codes in one selected project per export. They do not compare WBS, costs, resources, calendars or relationship changes.
- No schedule recalculation, earned value calculations, XER modification, or official DCMA/NWC compliance certification is provided.
- The parser handles tab-delimited text with UTF-8 or a Windows-1252 fallback. Other encodings and XER export variations may require further work.
- The browser imposes an 80 MB file limit; large schedules may take time to process.

## Roadmap

- Broader real-world XER compatibility testing with synthetic or authorized anonymized files.
- Resource and cost comparisons.
- Relationship change and calendar-aware checks.
- More accessible and localized UI.

Contributions and reproducible bug reports are welcome. Never attach confidential client XER exports, credentials or proprietary information to public issues.

## License

MIT — see LICENSE. Confirm that you own or have permission to release all additional code and data contributed to this project.
