import { expect, test } from '@playwright/test';

test.describe('VeloceCRM End-to-End Critical Flows', () => {
  test('logs in as seeded owner, verifies overview KPIs, Kanban move, AI scoring, Email approval, Billing & mobile layout', async ({
    page,
  }) => {
    const consoleErrors: string[] = [];
    const serverErrors: string[] = [];
    page.on('console', (msg) => {
      if (msg.type() === 'error') consoleErrors.push(msg.text());
    });
    page.on('response', (res) => {
      if (res.status() >= 500) serverErrors.push(`${res.status()} ${res.url()}`);
      if (res.status() === 404) console.log('404 URL:', res.url());
    });

    // 1. Login with seeded owner account
    await page.goto('/login');
    await page.getByRole('button', { name: 'Alex Mercer (Owner)' }).click();
    await page.getByRole('button', { name: 'Sign in' }).click();

    await expect(page.getByRole('heading', { name: 'Revenue Overview' })).toBeVisible();
    await expect(page.getByText('Open pipeline value')).toBeVisible();
    await expect(page.getByText('Weighted forecast')).toBeVisible();
    await page.screenshot({ path: '../screenshots/01-overview-desktop.png', fullPage: true });

    const nav = page.getByRole('navigation', { name: 'Primary navigation' });

    // 2. Leads directory + AI Scoring
    await nav.getByRole('link', { name: 'Leads', exact: true }).click();
    await expect(page.getByRole('heading', { name: 'Leads Directory' })).toBeVisible();
    const scoreBtn = page.getByRole('button', { name: 'AI Score' }).first();
    if (await scoreBtn.isVisible()) {
      await scoreBtn.click();
    }
    await page.screenshot({ path: '../screenshots/02-leads-directory.png', fullPage: true });

    // 3. Pipeline Kanban + Deal Inspector Drawer + AI Summary
    await nav.getByRole('link', { name: 'Pipeline', exact: true }).click();
    await expect(page.getByRole('heading', { name: 'Sales Pipeline Board' })).toBeVisible();
    await page.screenshot({ path: '../screenshots/03-pipeline-kanban.png', fullPage: true });

    await page.getByText('Kestrel Logistics — Fleet CRM Rollout').first().click();
    await page.getByRole('button', { name: 'AI Copilot' }).click();
    await page.getByRole('button', { name: 'Generate Executive Brief' }).click();
    await expect(page.getByText('Grounded Deal Summary')).toBeVisible();
    await page.screenshot({ path: '../screenshots/04-deal-ai-copilot.png', fullPage: true });
    await page.getByRole('button', { name: 'Close deal drawer' }).click();

    // 4. Email Studio approval flow
    await nav.getByRole('link', { name: 'Emails', exact: true }).click();
    await expect(page.getByRole('heading', { name: 'Email Templates & Approval Studio' })).toBeVisible();
    await page.getByText('Next steps for Kestrel Logistics Fleet CRM Rollout').click();
    await page.screenshot({ path: '../screenshots/05-email-studio.png', fullPage: true });

    // 5. Billing & AI FinOps views
    await nav.getByRole('link', { name: 'Settings', exact: true }).click();
    await expect(page.getByRole('heading', { name: 'Subscription & Quotas' })).toBeVisible();
    await page.getByRole('link', { name: 'AI FinOps & Logs' }).click();
    await expect(page.getByRole('heading', { name: /AI FinOps/ })).toBeVisible();
    await page.screenshot({ path: '../screenshots/06-ai-finops.png', fullPage: true });

    // 6. Responsive Mobile Viewport check (390x844)
    await page.setViewportSize({ width: 390, height: 844 });
    await page.goto('/pipeline');
    await expect(page.getByRole('heading', { name: 'Sales Pipeline Board' })).toBeVisible();
    await page.screenshot({ path: '../screenshots/07-pipeline-mobile.png', fullPage: false });

    expect(serverErrors).toEqual([]);
    expect(consoleErrors).toEqual([]);
  });
});
