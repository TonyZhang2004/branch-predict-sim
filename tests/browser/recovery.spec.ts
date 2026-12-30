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
  test(`live timeline reveals only elapsed work with ${policy}`, async ({ page }) => {
    await openBranchDemo(page, policy);
    await page.getByText("Cycle timeline", { exact: true }).click();
    const table = page.getByRole("table", { name: "Cycle timeline" });
    const headers = table.locator("thead th");
    const resolution = table.locator("th[data-resolution]");
    const target = table.locator("tbody tr").filter({ hasText: /0x0C\s*ADDI/ });

    await advance(page, 2);
    await expect(headers).toHaveCount(3);
    await expect(resolution).toHaveCount(0);
    await expect(table.locator('td[data-trace="pending"]')).toContainText("IF");

    await advance(page, 1);
    await expect(headers).toHaveCount(4);
    await expect(resolution).toContainText("3");
    if (policy === "Always taken") {
      const decode = target.locator("td").nth(2);
      await expect(decode).toHaveAttribute("data-trace", "kept");
      await expect(decode).toContainText("ID");
      await expect(table.locator("td[data-flushed]")).toHaveCount(0);
    } else {
      await expect(table.locator("td[data-flushed]")).toHaveCount(2);
      await expect(target).toHaveCount(0);
      await advance(page, 1);
      await expect(target.locator('td[data-trace="recovered"]')).toContainText("IF");
      await advance(page, 4);
      await expect(target.locator('td[data-trace="recovered"]')).toContainText([
        "IF",
        "ID",
        "EX",
        "MEM",
        "WB",
      ]);
      await expect(resolution).toContainText("3");
    }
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
