import { chromium } from "playwright";
import OpenAI from "openai";

async function main() {
  // コマンドライン引数を取得
  const args = process.argv.slice(2);

  if (args.length < 2) {
    console.error("使い方: bun index.ts <URL> <タスク>");
    console.error("例: bun index.ts https://example.com 'トップページを探索して主要なリンクを見つける'");
    process.exit(1);
  }

  const url = args[0];
  const task = args.slice(1).join(" ");

  console.log(`URL: ${url}`);
  console.log(`タスク: ${task}`);
  console.log("---\n");

  // OpenAI クライアントを初期化
  const openai = new OpenAI({
    apiKey: process.env.OPENAI_API_KEY,
  });

  // Playwright ブラウザを起動
  const browser = await chromium.launch({
    headless: false, // ブラウザを表示して操作を確認できるようにする
  });

  const context = await browser.newContext({
    viewport: { width: 1280, height: 720 },
  });
  const page = await context.newPage();

  try {
    // 指定されたURLに移動
    console.log(`${url} にアクセスしています...\n`);
    await page.goto(url, { waitUntil: "domcontentloaded" });
    await page.waitForTimeout(2000);

    // ページの情報を取得
    const pageInfo = await getPageInfo(page);

    console.log("=== ページ情報 ===");
    console.log(`タイトル: ${pageInfo.title}`);
    console.log(`URL: ${pageInfo.url}`);
    console.log(`リンク数: ${pageInfo.links.length}`);
    console.log(`ボタン数: ${pageInfo.buttons.length}`);
    console.log(`入力フィールド数: ${pageInfo.inputs.length}\n`);

    // AIに次のアクションを聞く
    let stepCount = 0;
    const maxSteps = 10;
    const history: string[] = []; // アクション履歴を記録
    const visitedUrls = new Set<string>(); // 訪問済みURLを記録

    while (stepCount < maxSteps) {
      stepCount++;
      console.log(`\n--- ステップ ${stepCount} ---`);

      const currentPageInfo = await getPageInfo(page);
      visitedUrls.add(currentPageInfo.url);

      const action = await decideNextAction(openai, task, currentPageInfo, stepCount, history, Array.from(visitedUrls));

      console.log(`次のアクション: ${action.type}`);
      console.log(`理由: ${action.reason}`);

      if (action.type === "done") {
        console.log("\n✓ タスク完了");
        console.log(`結果: ${action.result}`);
        break;
      }

      // 履歴に追加
      const actionDescription = `ステップ${stepCount}: ${action.type} (インデックス: ${action.index || 'N/A'}) - ${action.reason}`;
      history.push(actionDescription);

      // アクションを実行
      await executeAction(page, action);
      await page.waitForTimeout(1500);
    }

    if (stepCount >= maxSteps) {
      console.log("\n⚠ 最大ステップ数に達しました");
    }

  } catch (error) {
    console.error("エラーが発生しました:", error);
  } finally {
    await page.waitForTimeout(3000);
    await browser.close();
  }
}

// ページの情報を取得
async function getPageInfo(page: any) {
  const title = await page.title();
  const url = page.url();

  // クリック可能な要素を取得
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

// 次のアクションをAIに決めさせる
async function decideNextAction(
  openai: OpenAI,
  task: string,
  pageInfo: any,
  stepCount: number,
  history: string[],
  visitedUrls: string[]
) {
  const prompt = `あなたはブラウザ操作のエージェントです。以下のタスクを実行してください。

タスク: ${task}

現在のステップ: ${stepCount}

現在のページ情報:
- タイトル: ${pageInfo.title}
- URL: ${pageInfo.url}

これまでの訪問済みURL:
${visitedUrls.map((url, i) => `${i + 1}. ${url}`).join("\n")}

これまでのアクション履歴:
${history.length > 0 ? history.join("\n") : "なし"}

利用可能なリンク:
${pageInfo.links.map((l: any) => `[${l.index}] ${l.text} (${l.href})`).join("\n")}

利用可能なボタン:
${pageInfo.buttons.map((b: any) => `[${b.index}] ${b.text}`).join("\n")}

利用可能な入力フィールド:
${pageInfo.inputs.map((i: any) => `[${i.index}] type=${i.type} name=${i.name} placeholder=${i.placeholder}`).join("\n")}

重要:
- 同じリンクを繰り返しクリックしないでください
- 訪問済みURLに移動するリンクは避けてください
- タスクを達成するために、まだ訪問していない新しいページを探索してください

次に実行すべきアクションを以下のJSON形式で返してください:

{
  "type": "click_link" | "click_button" | "input" | "done",
  "index": 0,
  "value": "入力する値（inputの場合のみ）",
  "reason": "このアクションを選んだ理由",
  "result": "タスクが完了した場合の結果（doneの場合のみ）"
}

JSONのみを返してください。`;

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

// アクションを実行
async function executeAction(page: any, action: any) {
  try {
    if (action.type === "click_link") {
      const links = await page.$$("a");
      if (links[action.index]) {
        console.log(`リンクをクリック: インデックス ${action.index}`);
        await links[action.index].click();
        await page.waitForLoadState("domcontentloaded");
      }
    } else if (action.type === "click_button") {
      const buttons = await page.$$("button");
      if (buttons[action.index]) {
        console.log(`ボタンをクリック: インデックス ${action.index}`);
        await buttons[action.index].click();
      }
    } else if (action.type === "input") {
      const inputs = await page.$$("input, textarea");
      if (inputs[action.index]) {
        console.log(`入力: インデックス ${action.index}, 値: ${action.value}`);
        await inputs[action.index].fill(action.value);
      }
    }
  } catch (error) {
    console.error(`アクション実行エラー:`, error);
  }
}

main();
