# Findora AI — Design System & UX Architecture

> **Design Ethos:** Forensic Precision Meets Warm Campus Trust.  
> Findora AI should feel like an intelligent, disciplined investigative workbench—combining the clarity of an analytical dossier, the restraint of modern telemetry software, and the reassurance of a privacy-first campus recovery platform.

---

## 1. Visual Direction & Restraint Rules

- **Primary Theme:** Deep Navy / Obsidian Charcoal (`#070B14` canvas, `#0D1322` elevated panels, `#131B2E` interactive surfaces).
- **Primary Signal Accent:** Forensic Cyan (`#22D3EE` / `#06B6D4`) for active investigation streams, verified signals, and primary focus rings.
- **Secondary Signal Accent:** Electric Blue (`#3B82F6`) for candidate matching and navigation active states.
- **Restrained AI Highlight:** Precision Violet (`#8B5CF6`) reserved strictly for AI agent execution badges, embedding vectors, and reasoning annotations.
- **Semantic Status Palette:**
  - Verified / Match Support: Emerald (`#10B981`)
  - Caution / Missing Information: Amber (`#F59E0B`)
  - Conflict / Rejected / Escalated: Rose (`#F43F5E`)
- **Strict Visual Restraint:**
  - Maximum 1 subtle ambient radial glow per viewport (landing hero only).
  - No neon rainbow gradients, no glassmorphism blur spam, no decorative stock imagery.
  - Hairline `1px` borders (`rgba(148, 163, 184, 0.14)`) establish structure and hierarchy rather than heavy drop shadows.

---

## 2. Typography Scale

Loaded cleanly via Google Fonts with system fallbacks:
- **Display & Headings:** `Space Grotesk` (`500`, `600`, `700`) — tight tracking (`-0.025em`) for sharp architectural authority.
- **UI & Prose:** `Inter` (`400`, `500`, `600`) — high legibility in dense evidence panels and forms.
- **Forensic Telemetry & IDs:** `JetBrains Mono` (`400`, `500`) — tabular numerals (`font-variant-numeric: tabular-nums`) for investigation IDs (`INV-2026-0419`), match indices (`84 / 100`), timestamps, perceptual hashes, and latency metrics.

| Token | Role | Size / Line-Height | Tracking | Weight |
| :--- | :--- | :--- | :--- | :--- |
| `display-xl` | Landing Hero H1 | `clamp(2.25rem, 4.5vw, 3.75rem)` / `1.06` | `-0.03em` | `700` |
| `heading-lg` | Page Title | `1.625rem` (`26px`) / `1.2` | `-0.02em` | `600` |
| `heading-md` | Workspace Section | `1.125rem` (`18px`) / `1.3` | `-0.015em` | `600` |
| `body-md` | Standard UI / Narrative | `0.9375rem` (`15px`) / `1.55` | `0` | `400` |
| `body-sm` | Secondary Metadata | `0.8125rem` (`13px`) / `1.45` | `0` | `400` |
| `mono-xs` | Forensic IDs & Badges | `0.75rem` (`12px`) / `1.3` | `0.02em` | `500` |

---

## 3. Color Tokens (CSS Custom Properties)

```css
--bg-canvas: #070B14;
--bg-surface: #0D1322;
--bg-elevated: #131B2E;
--bg-inset: #090E1A;
--border-subtle: rgba(148, 163, 184, 0.14);
--border-strong: rgba(148, 163, 184, 0.26);
--border-focus: rgba(34, 211, 238, 0.55);

--text-primary: #F1F5F9;
--text-secondary: #94A3B8;
--text-muted: #64748B;

--accent-cyan: #22D3EE;
--accent-blue: #3B82F6;
--accent-violet: #8B5CF6;
--status-emerald: #10B981;
--status-amber: #F59E0B;
--status-rose: #F43F5E;
```

---

## 4. Spacing, Grid & Layout Architecture

- **Base Spacing Unit:** `4px` (`0.25rem`), structured around `12px`, `16px`, `24px`, `32px`, `48px`, `72px` rhythm.
- **Public Landing Layout:** Full-bleed dark canvas with `max-w-7xl` (`1280px`) centered container, asymmetric 12-column editorial grid (`7 cols` value proposition + `5 cols` interactive live investigation dossier preview).
- **Authenticated App Shell:**
  - **Desktop (`>= 1024px`):** Fixed `248px` left investigation rail + `56px` sticky top command bar (Active Scenario / Search / Notifications / Role badge) + fluid workbench canvas (`max-w-[1440px]`).
  - **Tablet / Mobile (`< 1024px`):** Collapsible slide-over drawer rail + sticky compact header + single-column stacked evidence panels with `44px` minimum touch targets.

---

## 5. User Journeys (Core & Flagship Flows)

### Journey A: Lost Item Owner ("Maya Chen — Lost Sony WH-1000XM5")
1. Lands on **Landing Page**, clicks **Report Lost Item** (or **Explore Demo Investigation**).
2. Submits item description, optional photo, campus zone (`Engineering Quad`), approximate timestamp, and **Private Ownership Clues** (e.g., *"Serial ends in 7842; inside right earcup has tiny silver star mark"*).
3. Redirected to **AI Detective Workspace** (`INV-2026-0419`), watching `VisionDetective`, `SemanticDetective`, `ContextDetective`, and `MatchIntelligenceAgent` inspect signals and rank candidate found items.
4. Opens **Match Discovery** to inspect side-by-side photo comparison, decomposed score components (`Visual 88`, `Semantic 81`, `Category 100`, `Location 85`, `Brand 100`, `Time 92`), conflicts, and missing fields.
5. Completes **Verification Center** challenge without ever leaking private clues to the finder, then schedules a safe campus handover in **Recovery Management**.

### Journey B: Good-Samaritan Finder ("Jordan Patel — Found Headphones in Main Library")
1. Clicks **Report Found Item** with photo, custody status (`Held at Main Library Desk`), and safe handover preference.
2. Does *not* see private owner clues; receives notification when claimant passes verification and confirms mutual handover.

### Journey C: Campus Moderator
1. Reviews flagged high-value claims, duplicate submissions, failed verification lockouts (3/3 attempts), and immutable audit logs in the **Moderator Console**.

---

## 6. Reusable Component Hierarchy

1. **Shell & Navigation:** `AppShell`, `SidebarNav`, `TopCommandBar`, `DemoModeBanner`
2. **Forensic Data Displays:**
   - `MatchIndexGauge` — circular/linear evidence index (`0–100`) with non-calibrated disclaimer badge and Low/Medium/High confidence band
   - `ScoreComponentBreakdown` — weighted horizontal signal bars showing present vs. missing-data-redistributed modalities
   - `SignalList` — categorized `Supporting`, `Conflicting`, and `Missing Information` rows
   - `AgentNodeCard` — agent icon, role, status (`queued`, `running`, `completed`, `retrying`, `failed`), duration ms, execution engine tag (`local-deterministic` / `gemini-multimodal` / `demo-replay`)
   - `InvestigationTimeline` — chronological vertical forensic log with expandable structured evidence JSON
   - `CampusZoneDiagram` — clean interactive SVG/spatial adjacency matrix of campus zones showing walking-time compatibility
3. **Resilience & State Primitives:** `PanelSkeleton`, `EmptyInvestigationState`, `ErrorNotice`, `PrivacyShieldBadge`

---

## 7. Accessibility, Motion & Honesty Commitments

- **Keyboard & Screen Reader:** Skip-to-content link, semantic `<header>`, `<nav>`, `<main>`, `<aside>`, `aria-current="page"`, focus-visible cyan outlines (`2px solid #22D3EE`), `4.5:1+` contrast on all body/label text.
- **Reduced Motion:** Respects `@media (prefers-reduced-motion: reduce)` and Framer Motion `<MotionConfig reducedMotion="user">`.
- **Honest Demo Labeling:** During Phase 1 (before Phase 3/5 backend APIs are connected), all interactive investigation traces and metrics on the client are explicitly marked **`DEMO MODE — SYNTHETIC SCENARIO`** with zero fabricated claims of live production AI calls.
