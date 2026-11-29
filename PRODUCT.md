# Product

<!-- impeccable:product-schema 1 -->

## Platform

android

## Stack

Expo (React Native + local Kotlin module `flick-trash`) — chosen with the user for fast Android performance, direct Android `MediaStore` keyset queries and Recycle Bin requests (`createTrashRequest` / `MANAGE_MEDIA`), plus web preview and Node unit tests locally.

## Users

An Android phone owner with a backlog of ~10,000+ photos and videos who wants to clean folders quickly with one-handed gestures instead of tediously tapping checkboxes in a grid.

## Product Purpose

**Flick** turns photo and video cleanup into a focused three-stage flow: pick a folder in the **Folder Browser**, swipe through untriaged cards in the **Swipe Deck** (swipe left to toss into the persistent **Trash Bucket**, swipe right to keep), and review or rescue items inside the **Trash Bucket** before confirming one batch move to the Android Recycle Bin.

## Positioning

Unlike standard gallery grid apps that require slow multi-select tapping or full-cloud cleaners that push subscriptions, Flick is strictly offline, local-first, and pairs high-speed swiping with a persistent cross-folder Trash Bucket and native Android Recycle Bin safety—never permanently deleting files.

## Operating Context

- Primary usage is one-handed on an Android phone (portrait orientation, compact screens, dark or mixed indoor ambient light).
- Users clean large existing libraries (10,000+ photos & videos) folder by folder across multiple sessions without losing kept or bucketed state on app backgrounding or restart.
- Left-swiped items wait safely in a persistent Trash Bucket across folders until the user taps **Trash Bucket** or exits, avoiding per-swipe OS trash popups.
- Local verification runs without Android Studio (TypeScript checks, Node unit/perf/config tests, and Metro web preview).

## Capabilities and Constraints

- **Core swipe mechanic:** Swipe left to queue into **Trash Bucket**, swipe right to **Keep**, with accessible dock buttons and in-deck **Undo Keep**.
- **Persistent Trash Bucket & Rescue (`BucketSheet`):** View all queued left-swiped items across folders, tap any thumbnail to rescue it back to the deck, tap **Rescue All**, or tap **Move N to Recycle Bin** via Android `MediaStore.createTrashRequest` (or zero-popup `IS_TRASHED = 1` when optional *Manage Media* is granted on Android 12+).
- **Folder Browser & Progress:** Lists `All Media`, MediaStore folders (including `0`-item finished folders), SAF-picked custom folders (**Browse Phone Folder...**), **Set Done** completion toggles, and **Review Again** to re-inspect previously kept items per folder.
- **10k-scale performance & sharded storage:** Keyset-paginated Android MediaStore loading (`(DATE_MODIFIED, _ID)`), sharded `AsyncStorage` Bucket chunks, per-folder kept persistence, sort filters (`Newest`/`Oldest`), and media type filters (`Photos & Videos`, `Photos Only`, `Videos Only`).
- **No backend / no account / no cloud upload / no backup leakage:** Everything stays strictly on-device (`allowBackup: false`).
- **Undecided / deferred unless needed:** Duplicate/blur AI detection, cloud sync, video trimming.

## Brand Commitments

- **Name:** Flick

## Product Principles

1. **Speed without anxiety:** Swiping feels instant without OS modal interruptions, while every left-swiped item remains inspectable and rescuable in the Trash Bucket before Recycle Bin confirmation.
2. **Respect 10k scale:** Keyset pagination, memory-aware image caching, and sharded persistence handle 10,000+ photos & videos smoothly without stalling past page boundaries.
3. **One-handed clarity:** Primary **Trash**, **Undo**, and **Keep** actions live comfortably within thumb reach, with folder scope and **Bin (N)** pinned at the top.
4. **Simple, minimal surface (YAGNI):** Every view serves the cleanup loop—Folder Browser, Swipe Deck, Trash Bucket, Settings—nothing extra.

## Accessibility & Inclusion

- Honor Android touch-target minimums (48×48 dp) and provide accessible button equivalents alongside swipe gestures for Keep, Delete, and Undo.
- Support Android system font scaling (`sp`), edge-to-edge safe-area insets, and light/dark system themes.
