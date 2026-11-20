---
title: Event log store
note_kind: entity
status: active
summary: Append-only store of every change; feeds Audit Trail and Lumen
entity_id: LS-e371e841-480f
---

# Event log store

Append-only store of every change made through the Sample API and the application. Audit Trail reads it to show history; Lumen search index is rebuilt from it; Insights would read it. Retention: 10 years for Enterprise, 2 years otherwise. Run by the Infrastructure squad.
