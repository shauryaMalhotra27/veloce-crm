# VeloceCRM — UI/UX Architecture & Visual Specification

**Design Direction:** *Precision Slate & Cobalt Revenue Desk* — crisp, high-density, high-clarity B2B revenue workbench modeled for rapid sales triage without clutter, decorative shadows, or template bloat.  
**Accessibility Target:** WCAG 2.1 Level AA

---

## 1. Visual Identity & Design Tokens

### 1.1 Color Palette (Light-First Precision Desk + Optional Dark Mode Ready)
| Token | Hex | Role | Contrast Check |
| :--- | :--- | :--- | :--- |
| `--bg-canvas` | `#F8FAFC` | Application viewport background | Base canvas |
| `--bg-surface` | `#FFFFFF` | Cards, Kanban columns, drawers, tables | >= 14:1 with `#0F172A` |
| `--bg-rail` | `#0F172A` | Left navigation rail & primary dark ink | Deep Slate |
| `--border-hairline` | `#E2E8F0` | 1px structural borders & table dividers | Subtle crisp framing |
| `--text-primary` | `#0F172A` | Headings, deal titles, numerical KPIs | 17.4:1 on `#FFFFFF` |
| `--text-secondary` | `#475569` | Subtitles, metadata, timestamps | 6.8:1 on `#FFFFFF` |
| `--accent-primary` | `#2563EB` | Primary CTAs, active stage borders, links | 5.17:1 with white text |
| `--accent-ai` | `#4F46E5` | AI Copilot triggers, grounded badge accents | Distinct from Cobalt |
| `--status-won` | `#059669` | Closed Won, HOT lead tier (`#ECFDF5` bg) | > 4.5:1 dark text pair |
| `--status-warn` | `#D97706` | Due today, WARM lead tier (`#FFFBEB` bg) | > 4.5:1 dark text pair |
| `--status-danger` | `#DC2626` | Overdue task, Closed Lost, quota alert (`#FEF2F2` bg) | > 4.5:1 dark text pair |

### 1.2 Typography & Numerics
- **UI & Headings:** `Plus Jakarta Sans` (weights `500`, `600`, `700`) — geometric warmth with crisp table legibility.
- **Financial & Telemetry Numerics:** `JetBrains Mono` (`font-variant-numeric: tabular-nums`) for deal amounts (`$48,000`), AI scores (`86/100`), conversion percentages (`34.2%`), and token costs (`$0.0014`).
- **Type Scale:** `24px/32px` Page Title, `16px/24px` Section Title, `14px/20px` Body/Table Cell, `12px/16px` Metadata/Badges (strictly sentence case unless standard acronym like `CRM`, `CSV`, `AI`).

---

## 2. Layout Architecture & Navigation Shell

```text
+------------------------------------------------------------------------------+
| [V] VeloceCRM | Org: Northstar Studio v | [ Search Ctrl+K ] | [+ New] [Bell] |
+------------+-----------------------------------------------------------------+
| Overview   |  Pipeline Board               [Filter: All Reps v] [+ Add Deal] |
| Leads      |  +------------+ +------------+ +------------+ +------------+    |
| Pipeline   |  | Lead In    | | Qualified  | | Proposal   | | Closed Won |    |
| Contacts   |  | 3 · $42k   | | 4 · $96k   | | 2 · $74k   | | 3 · $94k   |    |
| Companies  |  +------------+ +------------+ +------------+ +------------+    |
| Tasks (3)  |  | [Acme $18k]| | [Kestrel]  | | [Aurelia]  | | [Harbor]   |    |
| Emails     |  |  86 HOT    | |  $48k 82%  | |  $52k 65%  | |  $32k WON  |    |
| Analytics  |  +------------+ +------------+ +------------+ +------------+    |
|------------|                                                                 |
| Settings   |       [Slide-Over Drawer on Card Click: Timeline + AI Brief]    |
+------------+-----------------------------------------------------------------+
```

### Responsive Breakpoints
| Breakpoint | Width | Layout Adaptation |
| :--- | :--- | :--- |
| **Desktop** | `>= 1280px` | Expanded 240px left rail, 4-column KPI strip, full horizontal Kanban board + 480px slide-over Deal Inspector |
| **Tablet** | `768px–1279px` | Collapsed 64px icon-only rail with hover tooltips, 2-column KPI grid, horizontal scroll-snap Kanban columns |
| **Mobile** | `< 768px` | Bottom navigation bar (`Overview`, `Leads`, `Pipeline`, `Tasks`, `More`), stacked stage accordion view on Pipeline (replaces drag-and-drop with tap-to-move Stage selector), full-screen sheets for Deal Inspector |

---

## 3. Page-by-Page Screen Specifications

1. **Authentication (`/login`, `/register`):** Clean split panel: left compact workspace value summary + live seeded demo credentials button (`Fill Demo Owner / Rep`); right validated email/password form with inline Zod field feedback.
2. **Executive Revenue Overview (`/`):**
   - **Top KPI Row (4 cards):** Open Pipeline Value (`$248,500`), Weighted Forecast (`$134,200`), Won This Month (`$38,000`), Overdue Follow-Ups (`3`).
   - **Primary Visual Row (2-col 65/35):** Recharts Area/Bar chart (Monthly Won vs Weighted Pipeline) + Today's Priority Task Queue with 1-click Complete checkbox.
   - **Secondary Row:** Top AI-Scored Hot Leads (`aiScore >= 75`) with quick `Draft Follow-up` and `Convert` buttons.
3. **Leads Directory (`/leads`) & CSV Import Wizard (`/leads/import`):**
   - Filter bar (Status pills, AI Score Tier `HOT`/`WARM`/`COLD`, Owner, Search input).
   - Data table displaying Name/Email, Company, Est. Value, AI Score Pill (clickable tooltip showing `positiveSignals` & `riskFactors`), Source, Status, and Quick Actions (`Score AI`, `Convert`, `Edit`).
   - `/leads/import`: 3-step stepper (**1. Upload CSV -> 2. Map Columns & Dedupe Rule -> 3. Progress Bar & Row Error CSV Download**).
4. **Kanban Sales Pipeline (`/pipeline`):**
   - Column headers show stage color bar, stage name, deal count, gross total, and weighted total.
   - Deal cards display Title, Company, Formatted Amount, Close Date badge (red if overdue), Owner avatar, and keyboard-accessible `Move stage...` menu (`aria-label` per card).
   - Clicking any card opens the **480px Right Slide-Over Deal Inspector** with 3 tabs: **Timeline** (log notes/calls, view stage moves), **Tasks** (add/complete follow-up), and **AI Copilot** (1-click **Generate Executive Brief** + **Draft Follow-Up Email**).
   - Moving a deal into `Closed Lost` triggers a focused confirmation modal capturing `lostReason`.
5. **Contact & Company 360° Views (`/contacts/[id]`, `/companies/[id]`):**
   - Left summary card (contact metadata, lifecycle stage, **AI Customer Brief** card with timestamp and `Refresh Brief` action); right unified timeline + linked deals + quick email composer.
6. **Follow-Up Tasks (`/tasks`):**
   - Segmented tabs (`Overdue`, `Due Today`, `Upcoming`, `Completed`), bulk filter by assignee, inline task completion with instant toast & optimistic count decrement.
7. **Email Templates & Approval Studio (`/emails`):**
   - Split view: Templates gallery (with variable chip inserter `{{first_name}}`, `{{company_name}}`) and Drafts/Sent queue.
   - AI-generated drafts display an amber **"AI Draft — Review Before Sending"** banner, editable subject/body, grounded source note chips, and explicit **"Approve & Send"** primary CTA.
8. **Analytics (`/analytics`):**
   - Date range selector (`7d`, `30d`, `90d`, `12m`), Stage Conversion Funnel bar chart, Lead Source ROI chart, Rep Leaderboard table, and AI Usage vs Won Revenue summary.
9. **Settings: Team, Pipeline, Billing & AI FinOps (`/settings/*`):**
   - **Team:** Invite modal, role dropdown (`ADMIN`, `MANAGER`, `REP`, `VIEWER`), seat meter (`4 / 10 seats`).
   - **Billing:** 3-tier comparison grid (`Free`, `Pro`, `Team`), usage progress bars (Seats, Leads, Monthly AI Tokens), `Upgrade Plan` action (Stripe Checkout or Sandbox upgrade), and downloadable invoice history table.
   - **AI Usage:** Token & USD cost chart, prompt version breakdown (`crm.lead_score@v1.2.0`), and full `AiExecutionLog` audit table showing `providerMode` (`LIVE_GEMINI` / `SANDBOX`).

---

## 4. State Handling & Accessibility Guarantees

### Loading, Empty, Error & Success States
- **Loading:** Layout-matched skeleton rows and Kanban column skeletons (`aria-busy="true"`). AI buttons transition to labeled spinner (`"Analyzing 8 timeline events..."`).
- **Empty:** Action-oriented empty states (e.g., *"No deals in Proposal Sent yet. Drag a deal here or create a new opportunity."*).
- **Error:** Inline field errors below inputs, dismissible alert banners with `Retry` action and `requestId` reference for API failures, and clear quota-limit callout linking directly to `/settings/billing`.
- **Success:** Non-intrusive bottom-right `aria-live="polite"` toast notifications (`"Deal moved to Negotiation"`, `"Follow-up email approved and sent"`).

### Accessibility Checklist
- Minimum `44x44px` touch targets on mobile buttons and checkboxes.
- Every icon-only button (`Close Drawer`, `Move Card`, `Refresh AI`) has explicit `aria-label`.
- Kanban board provides full non-pointer alternative via `<select>` / action menu on each card so keyboard-only and screen-reader users can move deals between stages effortlessly.
- Modals and Slide-over Drawers trap focus (`Escape` to close, restore focus to trigger element).
