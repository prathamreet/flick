# Product

<!-- impeccable:product-schema 1 -->

## Platform

android

## Stack

Expo (React Native) — chosen with the user for fast Android performance, native MediaStore gallery access via Expo MediaLibrary, and local testing without Android Studio (Expo Go on phone + web/unit tests locally).

## Users

An Android phone owner with a backlog of ~10,000+ gallery images who wants to triage and delete unwanted photos quickly with one-handed gestures instead of tediously tapping checkboxes in a grid.

## Product Purpose

**Flick** turns photo cleanup into a fast, focused card-triage flow: swipe left to mark a photo for deletion, swipe right to keep it, work through manageable sessions (e.g., 50 photos per batch), and review the session's marked photos before confirming final deletion on the device.

## Positioning

Unlike standard gallery grid apps that require slow multi-select tapping or full-cloud cleaners that push subscriptions, Flick is local-first, offline-capable, and built around high-speed swipe sessions with an explicit end-of-session review gate so users move fast without accidental permanent loss.

## Operating Context

- Primary usage is one-handed on an Android phone (portrait orientation, compact screens, dark or mixed indoor ambient light).
- Users sort large existing libraries (10,000+ photos) in short bursts (a few minutes at a time), picking up where they left off across sessions.
- Deletion uses Android MediaStore batch confirmation at the end of a session rather than interrupting every swipe.
- Local testing on the development machine runs without Android Studio (unit/logic tests and web preview/Expo Go).

## Capabilities and Constraints

- **Core swipe mechanic:** Swipe left to mark for deletion, swipe right to keep, with tap/button fallback and instant Undo for the previous swipe.
- **End-of-session review:** After each batch (e.g., 50 photos, configurable), show all left-swiped photos in a review grid where any photo can be rescued back to "Keep" before confirming OS deletion.
- **10k-scale performance & progress:** Paginated loading from device MediaLibrary (never loading 10,000 URIs into memory at once), persisted triage progress (so kept/reviewed photos aren't re-shown), and simple filtering/slicing (All Photos, Screenshots, Recent/Oldest, or by Album) to break up huge libraries.
- **No backend / no account / no cloud upload:** Everything stays strictly on-device.
- **Undecided / deferred unless needed:** Duplicate/blur AI detection, cloud sync, video trimming.

## Brand Commitments

- **Name:** Flick

## Product Principles

1. **Speed without anxiety:** Swiping must feel instant and responsive, while actual deletion waits behind the end-of-session review.
2. **Respect 10k scale:** Memory, pagination, and persisted progress must handle 10,000+ assets smoothly without lag or losing where the user stopped.
3. **One-handed clarity:** Primary actions, undo, and session progress live comfortably within thumb reach on Android.
4. **Simple, minimal surface (YAGNI):** Every screen serves the triage loop—Start/Pick scope, Swipe Deck, Session Review—nothing extra.

## Accessibility & Inclusion

- Honor Android touch-target minimums (48×48 dp) and provide accessible button equivalents alongside swipe gestures for Keep, Delete, and Undo.
- Support Android system font scaling (`sp`), edge-to-edge safe-area insets, and light/dark system themes.
