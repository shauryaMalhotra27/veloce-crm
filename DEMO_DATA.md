# Demonstration Data & Sample Workspace — VeloceCRM

Running `npm run db:seed` in `backend/` initializes **Northstar Digital Studio** (Pro Plan) plus a secondary workspace **Apex Advisory Partners** (Free Plan) to demonstrate multi-org switching and tenant isolation.

## Seeded Demo Accounts (Local Development Only)

> **Security Note:** These accounts exist strictly in local/demo seed data. Replace passwords and secrets before any internet-facing deployment.

| Name | Email | Role | Password |
|---|---|---|---|
| Alex Mercer | `alex.mercer@northstar.io` | `OWNER` (also `ADMIN` in Apex Advisory) | `DemoUser123!` |
| Priya Nair | `priya.nair@northstar.io` | `MANAGER` | `DemoUser123!` |
| Marcus Cole | `marcus.cole@northstar.io` | `REP` | `DemoUser123!` |
| Elena Rostova | `elena.rostova@northstar.io` | `VIEWER` | `DemoUser123!` |

*(On the `/login` screen, use the **Quick-fill seeded demo account** buttons for one-click access.)*

## Included Sample Records
- **6 Companies:** Kestrel Logistics, Aurelia FinTech, Bluepeak Health, Veridian Retail, Cinder Robotics, Harborline Media
- **12 Leads:** Scored (`HOT`, `WARM`, `COLD`), unscored, and converted examples across Web Form, Referral, LinkedIn, Outbound, and CSV Import
- **8 Contacts & 10 Deals:** Distributed across all 7 Kanban pipeline stages (`Lead In` through `Closed Won` / `Closed Lost`)
- **10 Tasks, 8+ Activities, 4 Email Templates, 3 Email Drafts, and 3 AI Execution Logs**
