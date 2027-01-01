import { expect, test, type Page } from "@playwright/test";

async function loopExit(page: Page) {
  await page.goto("./");
  await page.getByRole("combobox", { name: "Prediction" }).selectOption({ label: "Two-bit" });
  const step = page.getByRole("button", { name: "Step", exact: true });
  for (let n = 0; n < 11; n++) await step.click();
}

test("only hovering links the program and the stage matrix", async ({ page }) => {
  await loopExit(page);
  const line = page.locator('.program li[data-pc="0x08"] .source-line');
  const matrix = page.locator(".matrix-grid");
  const highlighted = page.locator("[data-hover]");
  await expect(highlighted).toHaveCount(0);
  await expect(page.locator(".workspace")).not.toContainText(
    /retired|instruction[s]?\b|accuracy|resolved|misses/i,
  );
  const normal = await line.evaluate((el) => getComputedStyle(el).backgroundColor);
  await line.hover();
  await expect(line).not.toHaveCSS("background-color", normal);
  const visits = matrix.locator('td[data-pc="0x08"]');
  await expect(matrix.locator("td[data-hover]")).toHaveCount(await visits.count());
  await line.click();
  await page.locator("h1").hover();
  await expect(highlighted).toHaveCount(0);
  await expect(line).toHaveCSS("background-color", normal);
  const execution = matrix.locator('tr[data-stage="EX"] td[data-cycle="11"] button');
  await execution.click();
  await expect(line).toHaveAttribute("data-hover", "true");
  await expect(matrix.locator("td[data-hover]")).toHaveCount(3);
  await expect(matrix.locator('tr[data-stage="WB"] td[data-cycle="11"]')).not.toHaveAttribute(
    "data-hover",
  );
  await page.locator("h1").hover();
  await expect(highlighted).toHaveCount(0);
  await expect(matrix.locator("td[data-pc] button").first()).toHaveCSS(
    "background-color",
    "rgba(0, 0, 0, 0)",
  );
});

test("all three menus reserve space on both sides of the arrow", async ({ page }) => {
  await page.goto("./");
  await page
    .getByRole("combobox", { name: "Prediction" })
    .selectOption({ label: "Always not taken" });
  for (const width of [1024, 768, 390, 320]) {
    await page.setViewportSize({ width, height: 844 });
    const geometry = await page.locator(".picker").evaluateAll((pickers) =>
      pickers.map((picker) => {
        const select = picker.querySelector("select")!;
        const box = select.getBoundingClientRect();
        const arrow = picker.querySelector("svg")!.getBoundingClientRect();
        return {
          edge: box.right - arrow.right,
          gap: arrow.left - (box.right - parseFloat(getComputedStyle(select).paddingRight)),
          center: Math.abs(box.top + box.height / 2 - arrow.top - arrow.height / 2),
        };
      }),
    );
    expect(geometry).toHaveLength(3);
    for (const { edge, gap, center } of geometry) {
      expect(edge).toBeGreaterThanOrEqual(9);
      expect(gap).toBeGreaterThanOrEqual(8);
      expect(center).toBeLessThan(1);
    }
  }
});

test("the selection outline crosses every horizontal rule after resizing", async ({ page }) => {
  await loopExit(page);
  const divider = page.getByRole("separator", { name: "Program width" });
  const program = page.locator(".program");
  const before = await program.boundingBox();
  await divider.press("ArrowRight");
  expect((await program.boundingBox())!.width).toBeGreaterThan(before!.width);
  const matrix = page.locator(".matrix-grid");
  for (const width of [1127, 768, 320]) {
    await page.setViewportSize({ width, height: 844 });
    await page.getByRole("button", { name: "Inspect cycle 10", exact: true }).click();
    const selected = matrix.locator('th[aria-current="step"]');
    await expect(selected).toHaveText("10");
    const image = await matrix.screenshot({ scale: "css" });
    // Check actual pixels along the sides, including intersections with row dividers.
    const edges = await selected.evaluate(async (th, png) => {
      const canvas = document.createElement("canvas");
      const img = new Image();
      img.src = "data:image/png;base64," + png;
      await img.decode();
      canvas.width = img.width;
      canvas.height = img.height;
      const ctx = canvas.getContext("2d")!;
      ctx.drawImage(img, 0, 0);
      const pixels = ctx.getImageData(0, 0, img.width, img.height).data;
      const rect = th.getBoundingClientRect();
      const x0 = th.closest("table")!.getBoundingClientRect().left;
      const color = getComputedStyle(th).backgroundColor.match(/\d+/g)!.map(Number);
      return [rect.left - x0, rect.right - x0].map((x) => {
        for (let col = Math.round(x) - 3; col <= Math.round(x) + 3; col++) {
          let contiguous = true;
          for (let y = 1; y < img.height - 1; y++) {
            const base = (y * img.width + col) * 4;
            if (!color.every((v, i) => pixels[base + i] === v)) {
              contiguous = false;
              break;
            }
          }
          if (contiguous) return true;
        }
        return false;
      });
    }, image.toString("base64"));
    expect(edges).toEqual([true, true]);
  }
});
