# Feature 1.3.1 Mobile — 登入與聊天 TDD 測試規格

> **版本**：1.0.0
> **建立日期**：2026-12-28
> **測試階段**：RED Phase（尚未實作）
> **測試數量**：Backend 4、Shared 6、Mobile 登入 9、Mobile 聊天 18
> **依賴**：Feature 1.3.1 Backend + Web ✅
> **後續**：Feature 1.3.3 Mobile（訊息操作）、Feature 1.4.2 Mobile（貼圖與主題）

---

## 一、範圍

**包含**
- Google / GitHub 登入、登出、未登入時導向登入頁
- 對話列表、聊天室：讀取、送出文字、即時接收、歷史訊息、已讀、輸入中、在線狀態
- 移除 Expo 範本頁（`explore`、`modal`、範本首頁）

**不包含**
- Magic Link：後端沒有這個功能，現有的 mobile 程式一定會丟錯，先移除入口
- 好友頁、建立對話與群組管理、個人資料編輯、推播通知
- 長按選單與滑動回覆（1.3.3）、傳送貼圖與儀式（1.4.2 / Phase 5）
  - 收到這些訊息時仍要看得懂，見 TC-M-C-06

---

## 二、現況問題

以下都已對照目前程式碼確認。現有的 mobile 測試全過，是因為它們 mock 了後端。

| # | 問題 | 影響 |
|---|------|------|
| P-1 | 正式環境的 cookie 叫 `__Secure-better-auth.session_token`，`backend/src/lib/auth.ts` 只找 `better-auth.session_token` | **Web 也受影響**：正式環境的 GraphQL 與 Socket.io 會把所有人當成未登入 |
| P-2 | 後端沒有啟用 `@better-auth/expo` 的 server plugin | App 拿不到登入後的 cookie，登入無法完成 |
| P-3 | Mobile 用 `Authorization: Bearer` 和 `auth.token`，後端只認 cookie | GraphQL 與 socket 一律未登入 |
| P-4 | Mobile 的 socket 事件（`messageReceived`、`joinConversation`…）後端都沒有 | 收不到任何即時訊息 |
| P-5 | `GET_ME` 等查詢使用 `displayName`、`avatarUrl`，schema 是 `name`、`image` | 查詢一定失敗 |
| P-6 | Callback 頁要求網址帶 `code`，實際回傳的是 `cookie` | 登入成功也可能顯示失敗 |

---

## 三、設計決策（2026-12-28 確認）

| # | 決策 | 理由 |
|---|------|------|
| D-1 | Mobile 改用 TanStack Query，移除 Apollo Client | Web 已經這樣做，查詢與快取更新才能共用；Mobile 的 Apollo 目前沒有任何畫面使用 |
| D-2 | 把 GraphQL 操作、型別、訊息快取更新抽到 `shared/chat/`，Web 改為引用 | Shared-First 規則。`graphqlFetch` 由各平台傳入 |
| D-3 | 登入憑證只由 Better Auth 保存；GraphQL 與 socket 以 `authClient.getCookie()` 帶 `Cookie` header | 只留一份憑證，不會不同步 |
| D-4 | Callback 頁只負責導回首頁，不處理網址上的 `cookie` | 避免別人用惡意連結把用戶登入到他的帳號 |
| D-5 | 底部分頁先只有 Chats 與 Profile（登出放這裡） | Friends 分頁等好友功能 Mobile 版 |
| D-6 | P-1 另開 PR 先修 | 影響正式環境的 Web，不該等 Mobile 完成 |

實作時同步更新 SDD：`docs/architecture/mobile.md` 第三至六節（目前寫 Apollo 與 Authorization header）。

---

## 四、測試環境

| 層 | 工具 | 規則 |
|----|------|------|
| Backend | `bun:test` | 使用 `ping_test` |
| Shared | Vitest（由 `frontend` 執行），契約測試用 `bun:test` | 純函式，不 mock |
| Mobile | Jest + React Native Testing Library | 只 mock 邊界：`fetch`、`socket.io-client`、`expo-*`。不 mock `graphqlFetch` 或自己的 hook，才抓得到 P-3 到 P-5 這類問題 |

**契約測試**：TC-S-M-06 用後端真正的 schema 驗證每一個共用查詢，防止欄位或回傳型別再次對不上。

---

## 五、Backend（`backend/tests/`）

### TC-B-M-01：兩種 cookie 名稱都能驗證（P-1）
- **輸入**：`better-auth.session_token=…` 與 `__Secure-better-auth.session_token=…`
- **期望**：`verifySession` 與 `verifySessionFromCookie` 都回傳正確的 userId
- **邊界**：兩者同時存在 → 以 `__Secure-` 為準；名稱只是相似（`x-better-auth.session_token`）→ `null`

### TC-B-M-02：正式環境設定下的 cookie 名稱與驗證一致（P-1）
- **操作**：以 `NODE_ENV=production` 啟動子程序，取得 Better Auth 實際使用的 cookie 名稱，再交給後端解析
- **期望**：解析得到憑證。名稱從 Better Auth 讀取，不寫死，套件改名時測試會失敗

### TC-B-M-03：接受 app 的登入請求（P-2）
- **操作**：`POST /api/auth/sign-in/social`，帶 `expo-origin: ping://`、不帶 `Origin`
- **期望**：200，回傳 Google 或 GitHub 的授權網址
- **邊界**：`expo-origin: evil://` → 403；`callbackURL` 不在 `trustedOrigins` → 403

### TC-B-M-04：Socket 以 header 帶 cookie 連線
- **期望**：有效 → 收到 `authenticated`；沒有、過期或亂填 → `connect_error` 且訊息含 `Unauthorized`

---

## 六、Shared（`shared/chat/`，測試放 `frontend/tests/unit/chat/`，TC-S-M-06 放 `backend/tests/integration/`）

### TC-S-M-01：新訊息加入快取
- **期望**：出現在正確的對話，順序由舊到新，不影響其他對話
- **邊界**：同一個 id 收到兩次（自己送出的回應 + socket 廣播）→ 只出現一次；該對話還沒載入 → 不出錯

### TC-S-M-02：更新對話列表
- **期望**：更新最後一則訊息，未讀 +1，該對話移到最前面，釘選的對話仍在最上方
- **邊界**：正在看的對話、自己送出的訊息 → 未讀不增加；列表中沒有這個對話 → 重新載入列表

### TC-S-M-03：取代暫時訊息
- **做法**：暫時訊息放在 `chatStore`，不放進 query 快取，重新載入訊息時才不會遺失
- **操作**：送出後，伺服器回應、socket 廣播以任意順序到達
- **期望**：能辨認暫時訊息對應的正式訊息。兩種順序都只顯示一則（在 `chat-room.spec.tsx` 驗證）

### TC-S-M-04：預覽文字
- **期望**：文字原樣；圖片 `[Image]`；貼圖 `[Sticker]`；儀式用標籤；群組加上傳送者名字
- **邊界**：已刪除、`content` 為 null、不認得的 `messageType` → 有替代文字，不得空白

### TC-S-M-05：時間格式
- **期望**：今天 `HH:mm`、昨天 `Yesterday`、更早 `M/D`
- **邊界**：跨午夜、跨年、裝置時區不是 UTC

### TC-S-M-06：查詢符合後端 schema（P-5）
- **操作**：以後端 schema 對每個共用查詢執行 GraphQL `validate`
- **期望**：沒有錯誤

---

## 七、Mobile 登入（`mobile/tests/integration/auth.spec.tsx`）

### TC-M-L-01：未登入導向登入頁
- **期望**：開啟 `/`、`/chats/abc`、`/profile` 都到登入頁，看不到受保護的內容
- **邊界**：登入狀態確認中 → 停在啟動畫面，不閃過登入頁

### TC-M-L-02：已登入直接進入對話列表
- **邊界**：已登入時開啟登入頁 → 導向對話列表

### TC-M-L-03：Google 與 GitHub 登入
- **操作**：點擊按鈕，瀏覽器回傳成功
- **期望**：session 更新後進入對話列表；進行中按鈕停用，連點只送出一次

### TC-M-L-04：用戶關閉瀏覽器
- **期望**：留在登入頁，按鈕恢復可用，**不顯示錯誤**

### TC-M-L-05：登入失敗
- **期望**：顯示看得懂的訊息與重試方式。例：連不到伺服器 → `Can't reach Ping. Check your connection and try again.`
- **不得**出現 `Failed to fetch` 等原始錯誤

### TC-M-L-06：請求帶有憑證（P-3）
- **期望**：GraphQL 的 `fetch` 與 socket 連線都帶 `Cookie`，且不含 `Authorization`
- **邊界**：沒有憑證時不建立 socket 連線

### TC-M-L-07：登出
- **期望**：呼叫登出 API、中斷 socket、清空查詢快取與草稿、回到登入頁
- **邊界**：離線時登出 → 本機資料仍要清除；換帳號登入 → 看不到前一個帳號的對話

### TC-M-L-08：Session 失效
- **操作**：GraphQL 回傳 `UNAUTHENTICATED`，或 socket 回傳 `Unauthorized`
- **期望**：清除本機資料並回到登入頁；多個請求同時失敗也只處理一次
- **邊界**：網路錯誤或 500 → **不可**登出

### TC-M-L-09：Callback 頁（P-6、D-4）
- **期望**：導回 `/`，再由登入狀態決定去向；忽略網址上的 `cookie` 與 `code`
- **邊界**：帶 `error` → 回登入頁並顯示一般錯誤訊息，不直接顯示網址內的文字

---

## 八、Mobile 聊天

### 對話列表（`mobile/tests/integration/conversation-list.spec.tsx`）

**TC-M-C-01：顯示對話** — 頭像、名稱、預覽、時間、未讀數、在線狀態；釘選在最上方。邊界：未讀超過 99 → `99+`；沒有頭像 → 名字縮寫；名稱過長 → 截斷

**TC-M-C-02：載入中、空白、錯誤** — 三種狀態不同；錯誤可重試。邊界：已有資料時更新失敗 → 保留舊資料

**TC-M-C-03：下拉更新** — 重新載入，完成後指示消失

**TC-M-C-04：即時更新（P-4）** — 收到 `message:new` → 預覽、未讀、順序更新；收到 `presence:changed` → 在線狀態更新

### 聊天室（`mobile/tests/integration/chat-room.spec.tsx`）

**TC-M-C-05：顯示訊息** — 新訊息在底部，自己靠右、對方靠左，群組顯示傳送者名字，跨日有日期分隔

**TC-M-C-06：其他類型的訊息** — 儀式顯示標籤、貼圖 `[Sticker]`、圖片 `[Image]`、已刪除顯示提示。邊界：不認得的類型 → 顯示替代文字，不當掉

**TC-M-C-07：載入歷史訊息** — 捲到頂端載入下一頁，位置不跳動。邊界：連續觸發 → 只送一次；沒有更多 → 不再請求

**TC-M-C-08：送出訊息** — 立即出現並標示傳送中，輸入框清空，成功後變成已送出。邊界：只有空白 → 不能送；連點 → 只送一次；emoji 與換行保留

**TC-M-C-09：送出失敗** — 訊息標示失敗，可點擊重試，內容不遺失。邊界：重試成功 → 只有一則訊息

**TC-M-C-10：即時接收** — 收到 `message:new` 立即顯示，重複事件只顯示一次。邊界：正在看舊訊息 → 不強制捲到底，改顯示有新訊息的提示

**TC-M-C-11：已讀** — 進入聊天室且有未讀時送出一次 `markMessagesAsRead`，列表未讀歸零。邊界：app 在背景收到訊息 → 不標已讀，回到前景才標

**TC-M-C-12：輸入中** — 輸入時送 `typing:start`，停止 3 秒、送出或離開時送 `typing:stop`；收到 `typing:update` 顯示提示。邊界：不逐字送事件；一直沒收到停止 → 8 秒後自動消失

**TC-M-C-13：草稿** — 離開再回來仍在，各對話分開，送出後清除

**TC-M-C-14：沒有權限或不存在的對話** — 顯示說明與返回鈕

### 連線與生命週期（`mobile/tests/integration/realtime.spec.tsx`）

**TC-M-C-15：前景與背景** — 前景每 30 秒送 `heartbeat`；進入背景送 `user:away` 並停止；回到前景恢復並更新資料

**TC-M-C-16：重新連線** — 收到 `sync:required` 後重新載入列出的對話；斷線時顯示提示

**TC-M-C-17：事件不重複註冊** — 畫面重新掛載、重新連線後，同一事件仍只處理一次

**TC-M-C-18：無障礙與動態效果** — 按鈕都有名稱，新訊息會播報，觸控範圍至少 44pt，系統開啟「減少動態效果」時不播放動畫

---

## 九、實機驗證（自動測試無法涵蓋）

在 iOS 與 Android 各做一次：
- [ ] Google、GitHub 登入，關閉 app 再開仍保持登入
- [ ] 與 Web 互傳訊息，雙方即時收到
- [ ] 鍵盤不遮住輸入框，瀏海與底部橫條不遮住內容
- [ ] 鎖定螢幕 1 分鐘後回來，漏掉的訊息有補上
- [ ] 切換飛航模式後自動恢復連線

**前置條件**
- 手機連不到電腦的 `localhost`，`EXPO_PUBLIC_*` 要改用區網 IP 或 HTTPS 通道
- Google 登入不接受區網 IP 當作回呼網址，需要 HTTPS 通道；GitHub 沒有這個限制

---

## 十、完成標準

- [x] 本文件的自動測試全部通過，現有 Backend、Web、Mobile 測試不退步
- [x] `mobile/` 不再有 Apollo、Magic Link 與 Expo 範本頁
- [x] 樣式使用 NativeWind 與共用 design tokens，沒有 `StyleSheet.create` 或寫死的顏色（Google 標誌的品牌色除外）
- [ ] 第九節在至少一台實機完成
- [x] 更新 `mobile.md`、`MULTI_AGENT_PLAN.md`、`docs/task-board.md`

## 十一、建議順序

1. 修正 P-1（獨立 PR，TC-B-M-01、02）
2. 後端支援 app 登入（TC-B-M-03、04）
3. 抽出 `shared/chat/`，Web 測試維持全過（TC-S-M）
4. Mobile 登入（TC-M-L）
5. 對話列表與聊天室（TC-M-C）
