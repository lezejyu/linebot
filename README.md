# 樂澤居管委會系統 v2

社區財務報帳、機車格抽籤與社區資訊的 LINE LIFF 網頁。

- 前端：Vite + React + TypeScript + Tailwind CSS + shadcn/ui + [Animate UI](https://animate-ui.com) + Motion
- 後端：Google Apps Script（`gas/`）+ Google Sheet / Drive
- 部署：push 到 `main` 後，GitHub Actions 自動發布到 GitHub Pages
- 網址：https://lezejyu.github.io/linebot/

## 本機開發

```bash
npm install
cp .env.example .env.local   # 不填 LIFF ID 也能開，會使用測試帳號
npm run dev
```

## 新增 Animate UI 元件

```bash
npx shadcn@latest add @animate-ui/<元件名稱>
```

元件名稱可以在 animate-ui.com 各元件頁的安裝指令裡找到。

## 部署設定

在 repo 的 **Settings → Secrets and variables → Actions → Variables** 新增：

| 名稱 | 內容 |
| --- | --- |
| `VITE_LIFF_ID` | LINE Login channel 的 LIFF ID |
| `VITE_GAS_URL` | GAS 網頁應用程式網址（結尾 `/exec`） |

這兩個值不是秘密。**任何 token、密碼、Sheet ID 都不能 commit 進這個公開 repo**，一律放在 GAS 的指令碼屬性。

## 授權

Animate UI 採用 MIT + Commons Clause 授權：可以自由使用與修改，但不能把元件本身拿去販售。
