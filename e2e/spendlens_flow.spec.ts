import { test, expect } from "@playwright/test";
import AxeBuilder from "@axe-core/playwright";

test.describe("SpendLens Complete End-to-End User Flow", () => {
  test("complete flow: audit -> result -> share -> signup -> add sub -> import csv -> sub appears -> insight cites finding -> viewer cannot edit", async ({
    page,
    context,
  }) => {
    // -------------------------------------------------------------------------
    // Setup Fail-Safe Guards: fail on ANY console error or CSP violation
    // -------------------------------------------------------------------------
    const consoleErrors: string[] = [];
    const cspViolations: string[] = [];

    page.on("console", (msg) => {
      const text = msg.text();
      if (
        text.toLowerCase().includes("content security policy") ||
        text.toLowerCase().includes("violates the following") ||
        text.toLowerCase().includes("violates directive")
      ) {
        cspViolations.push(text);
      } else if (msg.type() === "error") {
        consoleErrors.push(text);
      }
    });

    page.on("pageerror", (err) => {
      consoleErrors.push(err.message);
    });

    // Helper to perform an axe scan and fail on any violation
    async function assertZeroAxeViolations(stepName: string) {
      expect(cspViolations, `CSP violations detected at ${stepName}: ${cspViolations.join("; ")}`).toEqual([]);
      expect(consoleErrors, `Console errors detected at ${stepName}: ${consoleErrors.join("; ")}`).toEqual([]);

      const axeResults = await new AxeBuilder({ page })
        .withTags(["wcag2a", "wcag2aa", "wcag21a", "wcag21aa"])
        .analyze();

      if (axeResults.violations.length > 0) {
        console.error(
          `[AXE VIOLATION at ${stepName}]:`,
          JSON.stringify(
            axeResults.violations.map((v) => ({
              id: v.id,
              impact: v.impact,
              description: v.description,
              nodes: v.nodes.map((n) => ({ html: n.html, failureSummary: n.failureSummary })),
            })),
            null,
            2
          )
        );
      }

      expect(axeResults.violations, `Axe accessibility violations found at ${stepName}`).toEqual([]);
    }

    // =========================================================================
    // STEP 1: Public Audit (/audit)
    // =========================================================================
    const auditRes = await page.goto("/audit");
    expect(auditRes?.status()).toBe(200);
    await page.waitForLoadState("domcontentloaded");

    // Verify CSP headers
    const auditHeaders = auditRes?.headers() || {};
    expect(auditHeaders["content-security-policy"]).toBeDefined();
    expect(auditHeaders["x-nonce"]).toBeDefined();

    // Verify Audit form header
    const auditHeading = page.getByRole("heading", { name: "Engineering AI Spend Audit", exact: true });
    await expect(auditHeading).toBeVisible();

    // Fill team size
    const teamSizeInput = page.locator("#team-size-input");
    await expect(teamSizeInput).toBeVisible();
    await teamSizeInput.fill("6");
    await expect(teamSizeInput).toHaveValue("6");

    // Select Cursor tool chip
    const cursorChip = page.getByRole("button", { name: "Cursor", exact: true });
    await expect(cursorChip).toBeVisible();
    await cursorChip.click();
    await expect(cursorChip).toHaveAttribute("aria-pressed", "true");

    // Select Claude tool chip
    const claudeChip = page.getByRole("button", { name: "Claude (Anthropic)", exact: true });
    await expect(claudeChip).toBeVisible();
    await claudeChip.click();
    await expect(claudeChip).toHaveAttribute("aria-pressed", "true");

    // Assert tool spend section is populated
    await expect(page.getByText("3. Plan & Actual Monthly Spend Details")).toBeVisible();

    // Run axe check on initial audit form
    await assertZeroAxeViolations("Step 1 - Public Audit Form");

    // Submit audit form
    const submitAuditBtn = page.getByRole("button", { name: /Run Free Audit|Evaluate/i });
    await expect(submitAuditBtn).toBeVisible();
    await submitAuditBtn.click();

    // =========================================================================
    // STEP 2: Result Visible
    // =========================================================================
    // The results hero must appear with identified reductions
    const reductionsHeader = page.getByText("Identified Monthly Reductions");
    await expect(reductionsHeader).toBeVisible({ timeout: 10000 });

    const recurringIndicator = page.getByText("/ month recurring");
    await expect(recurringIndicator).toBeVisible();

    const recommendationsHeader = page.getByRole("heading", { name: "Recommendations by Tool" });
    await expect(recommendationsHeader).toBeVisible();

    // Check axe on results view
    await assertZeroAxeViolations("Step 2 - Audit Results Visible");

    // =========================================================================
    // STEP 3: Share Link Opens
    // =========================================================================
    // Ensure the share card is visible
    const shareHeading = page.getByRole("heading", { name: "Shareable Audit Snapshot" });
    await expect(shareHeading).toBeVisible();

    // View button opens the shared report link
    const viewShareLink = page.getByRole("link", { name: "View" });
    await expect(viewShareLink).toBeVisible();
    const shareHref = await viewShareLink.getAttribute("href");
    expect(shareHref).toBeTruthy();
    expect(shareHref).toMatch(/\/results\/[a-zA-Z0-9_\-]+/);

    // Navigate to the share URL
    await page.goto(shareHref!);
    await page.waitForLoadState("domcontentloaded");

    // Verify shared audit page
    await expect(page.getByText("Verified Audit Output")).toBeVisible();
    await expect(page.getByText(/Identified Potential Savings|Total Monthly AI Spend/i).first()).toBeVisible();

    // Check axe on shared result page
    await assertZeroAxeViolations("Step 3 - Shared Audit Page");

    // =========================================================================
    // STEP 4: Sign Up (using Test Auth Mock Provider)
    // =========================================================================
    await page.goto("/signup");
    await page.waitForLoadState("domcontentloaded");

    const signupHeading = page.getByRole("heading", { name: /Create your SpendLens workspace/i });
    await expect(signupHeading).toBeVisible();

    await assertZeroAxeViolations("Step 4 - Sign Up Page");

    // Click the Test Mock Auth Provider button
    const testMockBtn = page.getByRole("button", { name: /Sign up with Test Provider/i });
    await expect(testMockBtn).toBeVisible();
    await testMockBtn.click();

    // Redirection to /overview
    await expect(page).toHaveURL(/\/overview/);
    await expect(page.getByRole("heading", { name: "Spend Overview" })).toBeVisible();

    // Check axe on Overview
    await assertZeroAxeViolations("Step 4 - Workspace Overview");

    // =========================================================================
    // STEP 5: Add Subscription
    // =========================================================================
    await page.goto("/subscriptions");
    await page.waitForLoadState("domcontentloaded");
    await expect(page.getByRole("heading", { name: "Subscriptions" })).toBeVisible();

    await assertZeroAxeViolations("Step 5 - Subscriptions List Initial");

    // Open Add Subscription sheet
    const addSubBtn = page.getByRole("button", { name: "Add Subscription" });
    await expect(addSubBtn).toBeVisible();
    await addSubBtn.click();

    // Modal sheet must be visible
    const sheetTitle = page.getByRole("heading", { name: "Add New Subscription" });
    await expect(sheetTitle).toBeVisible();

    // Fill form
    const vendorInput = page.locator("#sub-vendor");
    await expect(vendorInput).toBeVisible();
    await vendorInput.fill("Cursor");

    const planInput = page.locator("#sub-plan");
    await expect(planInput).toBeVisible();
    await planInput.fill("Business");

    const seatsInput = page.locator("#sub-seats");
    await expect(seatsInput).toBeVisible();
    await seatsInput.fill("10");

    const costInput = page.locator("#sub-cost");
    await expect(costInput).toBeVisible();
    await costInput.fill("400.00");

    // Submit subscription sheet
    const saveSubBtn = page.getByRole("button", { name: /Save Subscription/i });
    await expect(saveSubBtn).toBeVisible();
    await saveSubBtn.click();

    // Assert sheet closes and newly added subscription appears
    await expect(sheetTitle).not.toBeVisible();
    await expect(page.getByRole("cell", { name: "Cursor" }).first()).toBeVisible();

    // Check axe on Subscriptions with added item
    await assertZeroAxeViolations("Step 5 - Subscriptions Added");

    // =========================================================================
    // STEP 6: Import CSV
    // =========================================================================
    await page.goto("/import");
    await page.waitForLoadState("domcontentloaded");

    const importHeading = page.getByRole("heading", { name: "CSV Import & Ingestion" });
    await expect(importHeading).toBeVisible();

    await assertZeroAxeViolations("Step 6 - CSV Import Page");

    // Upload CSV
    const csvContent =
      "vendor,plan,seats,cost,category,frequency\n" +
      "Windsurf,Team,8,120.00,ide_assistant,monthly\n";

    const fileInput = page.locator('input[type="file"]');
    await fileInput.setInputFiles({
      name: "subscriptions.csv",
      mimeType: "text/csv",
      buffer: Buffer.from(csvContent, "utf-8"),
    });

    // Assert preview table renders the row
    await expect(page.getByText("Valid Subscriptions Ready for Ingestion")).toBeVisible();
    await expect(page.getByText("Windsurf").first()).toBeVisible();

    // Confirm and ingest
    const confirmImportBtn = page.getByRole("button", { name: /Confirm & Ingest/i });
    await expect(confirmImportBtn).toBeVisible();
    await confirmImportBtn.click();

    // Assert success banner appears
    await expect(page.getByText(/Successfully imported 1 subscriptions/i)).toBeVisible();

    // =========================================================================
    // STEP 7: Subscription Appears in List
    // =========================================================================
    await page.goto("/subscriptions");
    await page.waitForLoadState("domcontentloaded");

    // Both Cursor and imported Windsurf must be present
    await expect(page.getByRole("cell", { name: "Cursor" }).first()).toBeVisible();
    await expect(page.getByRole("cell", { name: "Windsurf" }).first()).toBeVisible();

    // =========================================================================
    // STEP 8: Insight Cites a Finding ID
    // =========================================================================
    await page.goto("/insights");
    await page.waitForLoadState("domcontentloaded");

    const insightsTitle = page.getByRole("heading", { name: "AI Spend Intelligence" });
    await expect(insightsTitle).toBeVisible();

    // Wait for the synthesized answer to finish loading
    await expect(page.getByText("Synthesizing findings through verified rules…")).not.toBeVisible({ timeout: 10000 });

    // Assert answer container is visible
    await expect(page.getByText(/100% Numbers Verified Against Rules|Deterministic Fallback Active/i)).toBeVisible();

    // Assert that a rule finding ID is cited (e.g., [RULE_...] or [find_...])
    const citationBadge = page.locator('button[title*="Click to view verified catalog evidence"]').first();
    await expect(citationBadge).toBeVisible();
    const citationText = await citationBadge.textContent();
    expect(citationText).toMatch(/\[(?:RULE_|find_)[A-Z0-9_\-]+\]/);

    // Check axe on insights
    await assertZeroAxeViolations("Step 8 - AI Insights with Rule Citations");

    // =========================================================================
    // STEP 9: Viewer Role Cannot Edit
    // =========================================================================
    // Switch to viewer role via session cookie
    const currentUrl = new URL(page.url());
    await context.addCookies([
      {
        name: "spendlens_e2e_role",
        value: "viewer",
        domain: currentUrl.hostname,
        path: "/",
      },
    ]);

    await page.goto("/subscriptions");
    await page.waitForLoadState("domcontentloaded");

    // Assert role indicator confirms viewer
    await expect(page.getByText(/Role:\s*viewer/i)).toBeVisible();

    // Assert "Add Subscription" button is completely absent for viewer
    await expect(page.getByRole("button", { name: "Add Subscription" })).toHaveCount(0);

    // Assert row edit buttons are completely absent for viewer
    await expect(page.getByRole("button", { name: /Edit Cursor/i })).toHaveCount(0);
    await expect(page.getByRole("button", { name: /Archive Cursor/i })).toHaveCount(0);

    // Check axe on viewer view
    await assertZeroAxeViolations("Step 9 - Viewer Subscriptions Restricted");

    // Final verification: 0 CSP violations, 0 console errors
    expect(cspViolations).toEqual([]);
    expect(consoleErrors).toEqual([]);
  });
});
