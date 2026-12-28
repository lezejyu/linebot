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

不填 `VITE_GAS_URL` 時會使用瀏覽器內的模擬後端（資料存在 localStorage），可以完整試用登記、邀請等流程。網址加上 `?mockUser=阿美` 可以切換成另一個測試帳號。

## GAS 後端部署（用社區公用 Google 帳號操作）

1. 到 [script.google.com](https://script.google.com) 建立新專案，把 `gas/` 裡的每個檔案各建一個同名的指令碼檔案貼上。
2. 專案設定 → 指令碼屬性，新增：
   - `LINE_LOGIN_CHANNEL_ID`：LINE Login channel 的 Channel ID
   - `CHANNEL_ACCESS_TOKEN`：Messaging API channel 的 access token
   - `ADMIN_USER_IDS`：系統管理員的 LINE userId（登記頁最下方會顯示自己的 LINE ID）
   - `DEVELOPER_LINE_USER_ID`：開發者的 LINE userId
3. 在編輯器選 `setup` 執行一次，授權後會建立「樂澤居系統資料」試算表。
4. 部署 → 新增部署作業 → 網頁應用程式；執行身分選「我」，存取權選「所有人」。
5. 把網頁應用程式網址（結尾 `/exec`）設成 GitHub 的 `VITE_GAS_URL` 變數，重新部署前端。

目前的部署（deploymentId 不是秘密）：`AKfycbxSjXGeg_IULzD6K4k-9RXFx8ByttAbeT9exmaNLSj--aXWaW7tQ7L6XT7fnE61cluA`

修改 GAS 程式後，用 clasp 更新同一個部署，網址才會維持不變。不要另外建立新部署：

```bash
npx clasp push
npx clasp update-deployment AKfycbxSjXGeg_IULzD6K4k-9RXFx8ByttAbeT9exmaNLSj--aXWaW7tQ7L6XT7fnE61cluA --description "說明"
```

後端邏輯的測試：`npm run test:gas`（以模擬的 GAS 服務在 Node 執行）。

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
