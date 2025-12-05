# first-browser-use

PlaywrightとOpenAI APIを使って、URLと指示を受け取り、自動的にWebページを探索的に操作するスクリプトです。

## セットアップ

依存パッケージをインストール:

```bash
bun install
```

`.env`ファイルにOpenAI APIキーを設定:

```
OPENAI_API_KEY=your-api-key-here
```

## 使い方

```bash
bun index.ts <URL> <タスク>
```

### 実行例

```bash
# Googleで検索
bun index.ts https://google.com "TypeScriptについて検索する"

# ニュースサイトを探索
bun index.ts https://news.ycombinator.com "トップ記事を3つ確認する"

# ドキュメントサイトを探索
bun index.ts https://bun.sh "ドキュメントページを探してAPIリファレンスを見つける"
```

## 仕組み

1. 指定されたURLにアクセス
2. ページ上の要素（リンク、ボタン、入力フィールド）を取得
3. OpenAI APIに現在のページ状態とタスクを送信
4. AIが次に実行すべきアクション（クリック、入力など）を決定
5. アクションを実行して次のステップへ
6. タスクが完了するまで繰り返し（最大10ステップ）

## 技術スタック

- [Bun](https://bun.com) - JavaScriptランタイム
- [Playwright](https://playwright.dev) - ブラウザ自動化
- [OpenAI API](https://platform.openai.com) - AI判断エンジン
