# first-browser-use

An AI-powered browser automation script using Playwright and OpenAI API that takes a URL and task description, then autonomously explores and interacts with web pages.

## Setup

Install dependencies:

```bash
bun install
```

Set your OpenAI API key in `.env` file:

```
OPENAI_API_KEY=your-api-key-here
```

## Usage

```bash
bun index.ts <URL> <task>
```

### Examples

```bash
# Search on Google
bun index.ts https://google.com "Search for TypeScript"

# Explore news site
bun index.ts https://news.ycombinator.com "Check the top 3 articles"

# Explore documentation site
bun index.ts https://bun.sh "Find the documentation page and locate the API reference"
```

## How It Works

1. Navigate to the specified URL
2. Extract page elements (links, buttons, input fields)
3. Send current page state and task to OpenAI API
4. AI decides the next action (click, input, etc.)
5. Execute the action and move to next step
6. Repeat until task is completed (max 10 steps)

## Tech Stack

- [Bun](https://bun.com) - JavaScript runtime
- [Playwright](https://playwright.dev) - Browser automation
- [OpenAI API](https://platform.openai.com) - AI decision engine
