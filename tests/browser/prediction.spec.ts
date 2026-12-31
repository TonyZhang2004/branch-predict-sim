import { expect, type Page, test } from "@playwright/test";

function button(page: Page, name: string) {
  return page.getByRole("button", { name, exact: true });
}

async function openBranchDemo(page: Page) {
  await page.goto("./");
  await page.getByRole("combobox", { name: "Program" }).selectOption({ label: "Branch demo" });
  const prediction = page.getByRole("combobox", { name: "Prediction" });
  await expect(prediction.locator("option:checked")).toHaveText("Wait");
  return prediction;
}

for (const width of [1440, 768, 390]) {
  for (const policy of ["Always taken", "Always not taken"]) {
    test(`Branch demo with ${policy} at ${width}px`, async ({ page }) => {
      await page.setViewportSize({ width, height: 844 });
      if (width === 390) await page.emulateMedia({ reducedMotion: "reduce" });
      const prediction = await openBranchDemo(page);
      await prediction.selectOption({ label: policy });
      const hit = policy === "Always taken";
      const step = button(page, "Step");
      const fetch = page.locator('[data-stage="IF"]');
      const decode = page.locator('[data-stage="ID"]');
      const execute = page.locator('[data-stage="EX"]');
      const pipeline = page.getByRole("region", { name: "Pipeline", exact: true });

      await step.click();
      await step.click();
      await expect(fetch).toContainText(hit ? /0x0C\s*ADDI.*Pending/s : /0x04\s*ADDI.*Pending/s);
      await expect(decode).toContainText(/0x00\s*BNE/);

      await step.click();
      await expect(page.getByText("Cycle 3", { exact: true })).toBeVisible();
      await expect(execute).toContainText(/0x00\s*BNE.*Taken/s);
      if (hit) {
        await expect(fetch).toContainText("End");
        await expect(decode).toContainText(/0x0C\s*ADDI.*Keep/s);
        await expect(pipeline.getByText("Correct prediction")).toBeVisible();
        await expect(pipeline).toContainText("0x0C already in decode");
        await expect(pipeline).toContainText("No flush");
        await expect(pipeline).not.toContainText("Next fetch 0x0C");
      } else {
        await expect(fetch).toContainText(/0x08\s*ADDI.*Flushed/s);
        await expect(decode).toContainText(/0x04\s*ADDI.*Flushed/s);
        for (const stage of [fetch, decode, execute]) {
          await expect(stage).toBeInViewport({ ratio: 0.99 });
        }
        await expect(pipeline.getByText("Misprediction")).toBeVisible();
        await expect(pipeline).toContainText("Next fetch 0x0C");
        await expect(pipeline).toContainText("+2 cycles");
      }
      const pageWidth = await page.evaluate(() => document.documentElement.scrollWidth);
      expect(pageWidth).toBeLessThanOrEqual(width);

      await decode.press("ArrowRight");
      await expect(page.getByRole("main")).toBeFocused();
      await expect(page.getByText("Cycle 4", { exact: true })).toBeVisible();
      await expect(page.locator('[data-stage="MEM"]')).toContainText(/0x00\s*BNE/);
      await expect(decode).not.toContainText("0x");
      if (hit) {
        await expect(execute).toContainText(/0x0C\s*ADDI/);
        await expect(execute).not.toContainText(/Pending|Keep/);
      } else {
        await expect(fetch).toContainText(/0x0C\s*ADDI/);
        await expect(execute).not.toContainText("0x");
      }

      const finish = hit ? 6 : 8;
      for (let cycle = 5; cycle <= finish; cycle++) await step.click();
      await expect(page.getByText(`Cycle ${finish}`, { exact: true })).toBeVisible();
      await expect(page.getByText("Complete", { exact: true })).toBeVisible();
      await expect(page.locator('[data-register="x1"]')).toHaveText(/x1\s*1/);
      await expect(page.locator('[data-register="x2"]')).toHaveText(/x2\s*0/);
      await expect(page.locator('[data-register="x3"]')).toHaveText(/x3\s*0/);
      await expect(page.locator('[data-register="x4"]')).toHaveText(/x4\s*1/);
    });
  }
}

test("switching policy cancels speculation and replay clears the 4× flush history", async ({
  page,
}) => {
  await page.clock.install({ time: new Date("2026-01-01T12:00:00Z") });
  const prediction = await openBranchDemo(page);
  await page.clock.pauseAt(new Date("2026-01-01T12:01:00Z"));
  await prediction.selectOption({ label: "Always taken" });
  await button(page, "4×").click();
  await button(page, "Play").click();
  await page.clock.runFor(250);
  await expect(page.locator('[data-stage="IF"]')).toContainText("Pending");
  await prediction.selectOption({ label: "Always not taken" });
  await page.clock.runFor(1000);
  await expect(page.getByText("Cycle 0", { exact: true })).toBeVisible();
  await expect(button(page, "4×")).toHaveAttribute("aria-pressed", "true");

  await button(page, "Play").click();
  await page.clock.runFor(1750);
  await expect(page.getByText("Complete", { exact: true })).toBeVisible();
  await expect(page.getByRole("region", { name: "Pipeline", exact: true })).toContainText(
    "Misprediction",
  );
  await page.getByText("Cycle timeline", { exact: true }).click();
  const rows = page.getByRole("table", { name: "Cycle timeline" }).locator("tbody tr");
  await expect(rows).toHaveCount(4);
  await expect(rows.locator("td[data-flushed]")).toHaveCount(2);
  for (const pc of ["0x04", "0x08"]) {
    const row = rows.filter({ hasText: pc });
    await expect(row.locator("td").nth(2)).toHaveAttribute("data-flushed");
    await expect(row.locator("td[data-flushed] ~ td")).toHaveText(["", "", "", "", ""]);
  }

  await button(page, "Replay").click();
  await expect(rows).toHaveCount(1);
  await expect(page.locator('[data-register="x4"]')).toHaveText(/x4\s*0/);
  await page.clock.runFor(500);
  await expect(rows.locator("td[data-flushed]")).toHaveCount(2);
});

test("Countdown keeps the forwarding label, branch identities and timeline legible on phones", async ({
  page,
}) => {
  await page.setViewportSize({ width: 390, height: 844 });
  await page.goto("./");
  const policy = page.getByRole("combobox", { name: "Prediction" });
  // Native type-ahead picks the first matching option even when arrows open the menu.
  await policy.press("a");
  await expect(policy.locator("option:checked")).toHaveText("Always taken");
  await expect(page.getByText("Cycle 0", { exact: true })).toBeVisible();
  const step = button(page, "Step");
  for (let i = 1; i <= 9; i++) await step.click();

  await expect(page.getByText("MEM forwards x1 = 0")).toBeInViewport({ ratio: 0.99 });
  await expect(page.locator('[data-stage="IF"]')).toContainText(/0x08 BNE.*Flushed/s);
  await expect(page.locator('[data-stage="EX"]')).toContainText(/0x08 BNE.*Not taken/s);
  await expect(page.getByRole("status")).toContainText(
    /Misprediction at 0x08.*2 flushed.*Next fetch 0x0C/,
  );
  await expect(page.locator('[data-speculation="flushed"]').first()).toHaveCSS(
    "animation-name",
    "none",
  );

  for (let i = 10; i <= 14; i++) await step.click();
  await expect(page.getByRole("status")).toContainText(
    /Complete, cycle 14.*8 retired.*2 cycles lost/,
  );
  await expect(page.locator('[data-stage="WB"]')).toBeInViewport({ ratio: 0.99 });
  await page.getByText("Cycle timeline", { exact: true }).click();
  const timeline = page.getByRole("table", { name: "Cycle timeline" });
  await expect(timeline.locator("td[data-flushed]")).toHaveCount(2);
  const branches = timeline.locator("tbody tr").filter({ hasText: "0x08 BNE" });
  await expect(branches).toHaveCount(4);
  await expect(branches.locator("td[data-flushed]")).toHaveCount(1);
  await expect(branches.last().locator("td[data-flushed]")).toContainText("IF");
  expect(await page.evaluate(() => document.documentElement.scrollWidth)).toBe(390);
});
