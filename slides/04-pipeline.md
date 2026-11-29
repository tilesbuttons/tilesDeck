---
theme: inverse   # dark slide in a light deck, light in a dark one
tile: 1-1
title: The pipeline
---

# The pipeline

Push to `main` → GitHub Actions tests and builds → GitHub Pages serves the deck.

The whole run targets **under one minute**.

```mermaid
flowchart LR
  Push --> Test --> Build --> Pages
```
