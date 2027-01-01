import { expect, type Page, test } from "@playwright/test";

async function openBranchDemo(page: Page, policy: string) {
  await page.goto("./");
  await page.getByRole("combobox", { name: "Program" }).selectOption({ label: "Branch demo" });
  await page.getByRole("combobox", { name: "Prediction" }).selectOption({ label: policy });
}

async function advance(page: Page, cycles: number) {
  const step = page.getByRole("button", { name: "Step", exact: true });
  for (let i = 0; i < cycles; i++) await step.click();
}

for (const policy of ["Always taken", "Always not taken"]) {
  test(`the matrix reveals only elapsed work with ${policy}`, async ({ page }) => {
    await openBranchDemo(page, policy);
    const table = page.getByRole("table", { name: "Stage history" });
    const headers = table.locator("th[data-cycle]");
    const target = table.locator('td[data-pc="0x0C"]');
    const flushed = table.locator('td[data-trace="flushed"]');
    const costs = table.locator("tfoot td[data-cycle]");
    const hit = policy === "Always taken";

    await advance(page, 2);
    await expect(headers).toHaveText(["1", "2"]);
    await expect(flushed).toHaveCount(0);
    await expect(costs).toHaveText(["", ""]);
    await expect(table.locator('tr[data-stage="IF"] td[data-cycle="2"]')).toHaveAttribute(
      "data-trace",
      "pending",
    );
    await expect(target).toHaveCount(hit ? 1 : 0);

    await advance(page, 1);
    await expect(headers).toHaveText(["1", "2", "3"]);
    await expect(costs.last()).toHaveText(hit ? "+0" : "+2");
    if (hit) {
      await expect(table.locator('tr[data-stage="ID"] td[data-cycle="3"]')).toHaveAttribute(
        "data-trace",
        "kept",
      );
      await expect(flushed).toHaveCount(0);
    } else {
      await expect(flushed).toHaveCount(2);
      await expect(target).toHaveCount(0);
      await advance(page, 1);
      await expect(target).toHaveAttribute("data-trace", "recovered");
    }

    await advance(page, hit ? 3 : 4);
    // The target address enters each stage exactly once on the correct path.
    await expect(target).toHaveCount(5);
    const first = hit ? 2 : 4;
    expect(
      await target.evaluateAll((cells) => cells.map((c) => Number(c.getAttribute("data-cycle")))),
    ).toEqual([first, first + 1, first + 2, first + 3, first + 4]);
    await expect(costs.nth(2)).toHaveText(hit ? "+0" : "+2");
  });
}

test("the completed Branch demo compares both write-backs on one mobile timeline", async ({
  page,
}) => {
  await page.setViewportSize({ width: 390, height: 844 });
  await openBranchDemo(page, "Always taken");
  const summary = page.locator("summary").filter({ hasText: "Recovery trace" });
  const trace = page.locator("details").filter({ has: summary });
  await advance(page, 5);
  await expect(summary).not.toBeVisible();
  await advance(page, 1);
  await summary.click();

  const table = trace.getByRole("table", { name: "Recovery trace" });
  await expect(table.locator("thead th")).toHaveCount(9);
  await expect(table.locator("th[data-resolution]")).toContainText("3");
  await expect(trace).toContainText("Correct prediction");
  await expect(trace).toContainText("Write-back in cycle 6");
  await expect(trace).toContainText("Misprediction");
  await expect(trace).toContainText("Write-back in cycle 8");
  await expect(trace).toContainText("+2 cycles");
  const targets = table.locator("tbody tr").filter({ hasText: /0x0C\s*ADDI/ });
  await expect(targets).toHaveCount(2);
  await expect(targets.first().locator("td").nth(5)).toContainText("WB");
  await expect(targets.last().locator("td").nth(7)).toContainText("WB");
  for (const width of [320, 390, 768, 1440]) {
    await page.setViewportSize({ width, height: 844 });
    const overflow = await table
      .locator("th, td")
      .evaluateAll((cells) =>
        cells
          .filter((cell) => cell.scrollWidth > cell.clientWidth + 1)
          .map((cell) => cell.textContent),
      );
    expect(overflow).toEqual([]);
    expect(await page.evaluate(() => document.documentElement.scrollWidth)).toBeLessThanOrEqual(
      width,
    );
  }

  await page.getByRole("button", { name: "Reset" }).click();
  await expect(summary).not.toBeVisible();
  await expect(table).not.toBeVisible();
});
