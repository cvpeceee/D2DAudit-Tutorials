# D2D Audit — Product Tutorials

**D2D Audit** is a compliance automation platform in the same category as Vanta and Drata. Map a control once and it satisfies SOC 2, ISO 27001, HIPAA, GDPR, PCI DSS, the EU AI Act and more. Evidence is collected automatically from cloud, identity and code tools and chained so it can't be quietly changed. Cloud exposures and attack paths are prioritised, auditors get their own portal, and a public trust center lets customers verify your proof.

[![Watch D2D Audit in 3:33](media/poster.jpg)](https://cvpeceee.github.io/D2DAudit-Tutorials/)

▶ **[Watch the video with chapters and captions](https://cvpeceee.github.io/D2DAudit-Tutorials/)** · 🧭 **[Step-by-step walkthrough](https://cvpeceee.github.io/D2DAudit-Tutorials/walkthrough.html)** · 🔒 **[Security](https://cvpeceee.github.io/D2DAudit-Tutorials/security.html)** · 📚 **[Docs](https://cvpeceee.github.io/D2DAudit-Tutorials/docs.html)** · 🚀 **[Open the live demo](https://d2d-audit-web.onrender.com/)**

[![Open in GitHub Codespaces](https://github.com/codespaces/badge.svg)](https://codespaces.new/cvpeceee/D2DAudit-Tutorials)

## Chapters

| # | Chapter | Starts | Clip |
|---|---------|--------|------|
| 1 | [Audit-ready in minutes](https://cvpeceee.github.io/D2DAudit-Tutorials/#t=0.0) | 0:00 | [clip](media/clips/01-welcome.mp4) |
| 2 | [Map once, comply everywhere](https://cvpeceee.github.io/D2DAudit-Tutorials/#t=37.79) | 0:38 | [clip](media/clips/02-controls.mp4) |
| 3 | [See risk like an attacker](https://cvpeceee.github.io/D2DAudit-Tutorials/#t=102.5) | 1:42 | [clip](media/clips/03-risk.mp4) |
| 4 | [Audit day, minus the panic](https://cvpeceee.github.io/D2DAudit-Tutorials/#t=126.53) | 2:07 | [clip](media/clips/04-audit.mp4) |
| 5 | [Earn trust, faster](https://cvpeceee.github.io/D2DAudit-Tutorials/#t=156.2) | 2:36 | [clip](media/clips/05-trust.mp4) |
| 6 | [Try it yourself](https://cvpeceee.github.io/D2DAudit-Tutorials/#t=204.29) | 3:24 | [clip](media/clips/06-next.mp4) |

## Live demo

<https://d2d-audit-web.onrender.com/> runs the full D2D Audit web app in your browser with the fictional **Harborline** example workspace. No sign-up is needed; click **Sign in** as the demo admin. Nothing you type is uploaded.

## Open in GitHub Codespaces

[![Open in GitHub Codespaces](https://github.com/codespaces/badge.svg)](https://codespaces.new/cvpeceee/D2DAudit-Tutorials)

1. Click the badge above (or **Code → Codespaces → Create codespace on main**).
2. The codespace uses a small Python image and starts a static web server on port **8080** (`python -m http.server 8080`).
3. The tutorial site opens in a preview tab labelled **Tutorials**. If it doesn't, open the **Ports** panel and click the globe icon next to port 8080.

To run it locally instead, run `python -m http.server 8080` in this folder and browse to <http://localhost:8080/>.

## What's in this repository

| Path | What it is |
|------|------------|
| `index.html` | Video player with captions, chapter navigation and a per-feature clip gallery (GitHub Pages) |
| `walkthrough.html` | Step-by-step walkthrough with screenshots and deep links into the live demo |
| `security.html` | Plain-language summary of security controls; the security tutorial video will be published here |
| `docs.html`, `docs/` | Public overviews of the features, architecture and database design |
| `media/d2d-super-app-tutorial.mp4` | Full tutorial, 1080p H.264/AAC (3:33, 29.2 MB) |
| `media/d2d-super-app-tutorial.vtt` | English captions (WebVTT) |
| `media/chapters.vtt`, `media/tutorial-chapters.json` | Chapter markers and manifest |
| `media/clips/`, `media/shots/` | One short clip per chapter and the walkthrough screenshots (when published) |
| `.devcontainer/` | Opens in GitHub Codespaces and serves the site automatically |

This repository contains only tutorial media, documentation excerpts and static pages. It does not include D2D Audit source code. It is published automatically from the product's build pipeline, so changes made here directly will be overwritten.

## About the video

- Narration uses the Microsoft neural voice `en-US-AndrewMultilingualNeural`. Captions are timed from the voice's word boundaries.
- Footage is recorded from the D2D Audit demo build, which uses example data only.
- The background music is generated procedurally, so there are no licensing concerns.
- Video generated: 2026-11-22T01:02:36Z.
