import { createRequire } from "node:module";

/** Local runs can omit Playwright. A configured Chrome must launch in CI. */
export async function launchChromium() {
  const executablePath = process.env.QA_BROWSER_EXECUTABLE || undefined;
  try {
    const { chromium } = createRequire(new URL("../../qa/package.json", import.meta.url))("playwright-core");
    return await chromium.launch({ executablePath });
  } catch (error) {
    if (executablePath) throw error;
    return null;
  }
}
