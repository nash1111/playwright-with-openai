import { chromium } from "playwright";
import OpenAI from "openai";

async function main() {
  // Get command line arguments
  const args = process.argv.slice(2);

  if (args.length < 2) {
    console.error("Usage: bun index.ts <URL> <task>");
    console.error("Example: bun index.ts https://example.com 'Explore the homepage and find main links'");
    process.exit(1);
  }

  const url = args[0];
  const task = args.slice(1).join(" ");

  console.log(`URL: ${url}`);
  console.log(`Task: ${task}`);
  console.log("---\n");

  // Initialize OpenAI client
  const openai = new OpenAI({
    apiKey: process.env.OPENAI_API_KEY,
  });

  // Launch Playwright browser
  const browser = await chromium.launch({
    headless: false, // Show browser to see the automation in action
  });

  const context = await browser.newContext({
    viewport: { width: 1280, height: 720 },
  });
  const page = await context.newPage();

  try {
    // Navigate to the specified URL
    console.log(`Accessing ${url}...\n`);
    await page.goto(url, { waitUntil: "domcontentloaded" });
    await page.waitForTimeout(2000);

    // Get initial page information
    const pageInfo = await getPageInfo(page);

    console.log("=== Page Information ===");
    console.log(`Title: ${pageInfo.title}`);
    console.log(`URL: ${pageInfo.url}`);
    console.log(`Links: ${pageInfo.links.length}`);
    console.log(`Buttons: ${pageInfo.buttons.length}`);
    console.log(`Input fields: ${pageInfo.inputs.length}\n`);

    // Ask AI for next actions
    let stepCount = 0;
    const maxSteps = 10;
    const history: string[] = []; // Track action history
    const visitedUrls = new Set<string>(); // Track visited URLs

    while (stepCount < maxSteps) {
      stepCount++;
      console.log(`\n--- Step ${stepCount} ---`);

      const currentPageInfo = await getPageInfo(page);
      visitedUrls.add(currentPageInfo.url);

      const action = await decideNextAction(openai, task, currentPageInfo, stepCount, history, Array.from(visitedUrls));

      console.log(`Next action: ${action.type}`);
      console.log(`Reason: ${action.reason}`);

      if (action.type === "done") {
        console.log("\n✓ Task completed");
        console.log(`Result: ${action.result}`);
        break;
      }

      // Add to history
      const actionDescription = `Step ${stepCount}: ${action.type} (index: ${action.index || 'N/A'}) - ${action.reason}`;
      history.push(actionDescription);

      // Execute the action
      await executeAction(page, action);
      await page.waitForTimeout(1500);
    }

    if (stepCount >= maxSteps) {
      console.log("\n⚠ Reached maximum step count");
    }

  } catch (error) {
    console.error("An error occurred:", error);
  } finally {
    await page.waitForTimeout(3000);
    await browser.close();
  }
}

// Get page information
async function getPageInfo(page: any) {
  const title = await page.title();
  const url = page.url();

  // Get clickable elements
  const links = await page.evaluate(() => {
    return Array.from(document.querySelectorAll("a")).map((a: HTMLAnchorElement, i: number) => ({
      index: i,
      text: a.textContent?.trim().substring(0, 100) || "",
      href: a.href,
    })).filter(l => l.text).slice(0, 20);
  });

  const buttons = await page.evaluate(() => {
    return Array.from(document.querySelectorAll("button")).map((btn: HTMLButtonElement, i: number) => ({
      index: i,
      text: btn.textContent?.trim().substring(0, 100) || "",
      type: btn.type,
    })).filter(b => b.text).slice(0, 20);
  });

  const inputs = await page.evaluate(() => {
    return Array.from(document.querySelectorAll("input, textarea")).map((input, i: number) => {
      const el = input as HTMLInputElement | HTMLTextAreaElement;
      return {
        index: i,
        type: (el as HTMLInputElement).type || 'textarea',
        name: el.name,
        placeholder: (el as HTMLInputElement).placeholder || '',
      };
    }).slice(0, 10);
  });

  return { title, url, links, buttons, inputs };
}

// Ask AI to decide the next action
async function decideNextAction(
  openai: OpenAI,
  task: string,
  pageInfo: any,
  stepCount: number,
  history: string[],
  visitedUrls: string[]
) {
  const prompt = `You are a browser automation agent. Please complete the following task.

Task: ${task}

Current step: ${stepCount}

Current page information:
- Title: ${pageInfo.title}
- URL: ${pageInfo.url}

Previously visited URLs:
${visitedUrls.map((url, i) => `${i + 1}. ${url}`).join("\n")}

Action history so far:
${history.length > 0 ? history.join("\n") : "None"}

Available links:
${pageInfo.links.map((l: any) => `[${l.index}] ${l.text} (${l.href})`).join("\n")}

Available buttons:
${pageInfo.buttons.map((b: any) => `[${b.index}] ${b.text}`).join("\n")}

Available input fields:
${pageInfo.inputs.map((i: any) => `[${i.index}] type=${i.type} name=${i.name} placeholder=${i.placeholder}`).join("\n")}

Important:
- Do not click the same link repeatedly
- Avoid navigating to already visited URLs
- Explore new pages that haven't been visited yet to achieve the task

Return the next action to execute in the following JSON format:

{
  "type": "click_link" | "click_button" | "input" | "done",
  "index": 0,
  "value": "value to input (only for input type)",
  "reason": "reason for choosing this action",
  "result": "result when task is completed (only for done type)"
}

Return only JSON.`;

  const response = await openai.chat.completions.create({
    model: "gpt-4o-mini",
    messages: [{ role: "user", content: prompt }],
    temperature: 0.7,
  });

  const content = response.choices[0].message.content || "";
  const jsonMatch = content.match(/\{[\s\S]*\}/);

  if (!jsonMatch) {
    throw new Error("Invalid response from AI");
  }

  return JSON.parse(jsonMatch[0]);
}

// Execute the action
async function executeAction(page: any, action: any) {
  try {
    if (action.type === "click_link") {
      const links = await page.$$("a");
      if (links[action.index]) {
        console.log(`Clicking link: index ${action.index}`);
        await links[action.index].click();
        await page.waitForLoadState("domcontentloaded");
      }
    } else if (action.type === "click_button") {
      const buttons = await page.$$("button");
      if (buttons[action.index]) {
        console.log(`Clicking button: index ${action.index}`);
        await buttons[action.index].click();
      }
    } else if (action.type === "input") {
      const inputs = await page.$$("input, textarea");
      if (inputs[action.index]) {
        console.log(`Inputting: index ${action.index}, value: ${action.value}`);
        await inputs[action.index].fill(action.value);
      }
    }
  } catch (error) {
    console.error(`Action execution error:`, error);
  }
}

main();
