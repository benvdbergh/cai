---
title: Sign-in outage post-mortem, November 18, 2026
note_kind: meeting
status: active
summary: Post-mortem of the 47-minute Gatehouse outage on November 16
related_entity_ids:
- LS-fc051a3b-4d02
- DR-0c17f485-2e79
- LQ-c8615301-be06
date: '2026-11-18'
---

# Sign-in outage post-mortem, November 18, 2026

Severity 1. On November 16 an expired certificate stopped Gatehouse sign-in for 47 minutes; no one could sign in and instrument calls to the Sample API failed.

Actions: certificate expiry alerting 30 days ahead; Infrastructure squad to add a second Gatehouse region in Q1 2027.
