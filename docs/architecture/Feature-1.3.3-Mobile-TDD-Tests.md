# Feature 1.3.3 Mobile — 訊息操作 TDD 測試規格

> **版本**：1.0.0
> **建立日期**：2027-01-02
> **測試階段**：RED Phase（尚未實作）
> **測試數量**：Backend 9、Shared 6、Web 4、Mobile 11
> **依賴**：Feature 1.3.3 Backend + Web ✅（PR #44）、Feature 1.3.1 Mobile ✅（PR #55）
> **取代**：`Feature-1.3.3-TDD-Tests.md` 第四節（Mobile）。該節寫於 Mobile 改用 TanStack Query 之前，其中的 Apollo、`chatActionsStore` 與中文按鈕已不適用

---

## 一、範圍

**包含**
- Mobile：長按開啟操作選單、向右滑動回覆、回覆引用、複製、轉發、釘選與釘選列、刪除（為所有人收回、只對自己刪除）
- Backend：實作「只對自己刪除」，修正轉發與釘選的問題（第二節）
- Shared 與 Web：釘選、取消釘選、收回的即時更新改由 `shared/chat/` 處理，Web 也要監聽

**不包含**
- 多選：Web 的多選工具列目前沒有作用，之後另寫規格，Web 與 Mobile 一起做
- 點擊引用或釘選列後捲動到原訊息
- 傳送貼圖與儀式（Feature 1.4.2 Mobile）
- 「只對自己刪除」同步到同一用戶的其他裝置：其他裝置下次載入時才會隱藏

---

## 二、現況問題

以下都已對照目前程式碼確認。

| # | 問題 | 影響 |
|---|------|------|
| P-1 | `deleteMessage(scope: OWN)` 只回傳 `true`，沒有記錄 | Web 按「從我這裡移除」後，重新載入訊息還在 |
| P-2 | `forwardMessage` 不檢查呼叫者是否在**來源**對話 | **安全問題**：知道訊息 ID 就能讀取不屬於自己的對話內容 |
| P-3 | 轉發時只複製 `content` 與 `stickerId` | 儀式訊息變成純文字，圖片遺失 `imageUrl` |
| P-4 | 釘選 B 時，原本釘選的 A 仍保留 `pinnedAt` | 同一對話有兩則顯示為已釘選 |
| P-5 | 取消釘選任何一則都會清掉 `conversation.pinnedMessageId` | 取消 A 的釘選時，B 的釘選列也消失 |
| P-6 | 收回已釘選的訊息時，釘選不會解除 | 釘選列顯示一則空白訊息 |
| P-7 | `replyTo` 沒有 `messageType` | 引用貼圖、圖片或儀式時，引用區塊是空白 |
| P-8 | Web 沒有監聽 `message:pinned`、`message:unpinned`、`message:deleted` | 別人釘選或收回後，要重新整理才看得到 |
| P-9 | `conversations` 查詢把 `pinnedMessageId` 固定為 `null`（實作時發現） | 從對話列表取得的 `pinnedMessage` 一定是空的 |

---

## 三、設計決策（2027-01-02 確認）

| # | 決策 | 理由 |
|---|------|------|
| D-1 | 新增 `MessageHide(userId, messageId, createdAt)`，主鍵 `(userId, messageId)` | 隱藏是個人的，不能寫在 `Message` 上 |
| D-2 | 被隱藏的訊息不出現在該用戶的 `messages`、`lastMessage`、`unreadCount`、`pinnedMessage` | 四處一致，才不會在列表看得到、進去卻看不到 |
| D-3 | 別人回覆了我隱藏的訊息時，回覆的引用照常顯示 | 回覆是別人的訊息，不該因我隱藏原訊息而改變 |
| D-4 | 每個對話最多釘選一則；釘選新的會清掉其他則 | 與 `conversation.pinnedMessageId` 一致，用戶端也只需處理一則 |
| D-5 | 可轉發：`TEXT`、`STICKER`、`IMAGE`。儀式、`SONIC_PING` 與已收回的訊息不能轉發 | 儀式是對特定對象的互動，轉發後意思不對 |
| D-6 | 釘選、取消釘選、收回的快取更新放在 `shared/chat/cache.ts`，Web 與 Mobile 都使用 | Shared-First 規則 |
| D-7 | 多選延後 | 見第一節 |
| D-8 | Mobile 新增 `expo-clipboard`，並在根元件加上 `GestureHandlerRootView` | 複製與滑動手勢需要 |
| D-9 | App 介面文字使用英文，與 Mobile 其他畫面一致 | 原規格的中文按鈕已不適用 |

---

## 四、測試環境

| 範圍 | 工具 | 位置 |
|------|------|------|
| Backend | `bun:test`、測試資料庫與 Redis | `backend/tests/integration/message-actions.spec.ts` |
| Shared | Vitest | `frontend/tests/unit/chat/cache.spec.ts`、`format.spec.ts` |
| Web | Vitest + React Testing Library | `frontend/tests/` 既有的聊天測試 |
| Mobile | Jest + jest-expo + RNTL；手勢用 `react-native-gesture-handler/jest-utils` | `mobile/tests/integration/message-actions.spec.tsx` |

Mobile 沿用 1.3.1 的做法：只假造邊界（`fetch`、`socket.io-client`、`expo-*`），不 mock 自己的程式。

---

## 五、Backend（`backend/tests/integration/message-actions.spec.ts`）

**TC-B-A-01：只對自己刪除（P-1、D-1）** — Alice 對 Bob 的訊息執行 `deleteMessage(scope: OWN)` → 回傳 `true`；Alice 的 `messages` 不再包含它，Bob 的仍有。邊界：重複執行 → 仍回傳 `true`，不報錯；不在對話中 → `FORBIDDEN`；訊息不存在 → `NOT_FOUND`

**TC-B-A-02：隱藏後列表一致（D-2）** — Alice 隱藏對話中最新的一則 → Alice 的 `lastMessage` 改為前一則，`unreadCount` 不計入它；Bob 不受影響。邊界：隱藏全部訊息 → `lastMessage` 為 `null`；對話列表的排序也不計入被隱藏的訊息

**TC-B-A-03：隱藏已釘選的訊息（D-2）** — Alice 隱藏釘選中的訊息 → Alice 的 `pinnedMessage` 為 `null`，Bob 的仍是那則（`conversations` 查詢也要正確，P-9）

**TC-B-A-04：回覆的引用不受隱藏影響（D-3）** — Alice 隱藏 Bob 的訊息 M，Bob 回覆 M → Alice 看得到 Bob 的回覆，且 `replyTo.id` 為 M

**TC-B-A-05：轉發要求在來源對話中（P-2）** — Carol 不在 Alice 與 Bob 的對話，轉發其中的訊息到自己的對話 → `FORBIDDEN`，目標對話沒有新訊息

**TC-B-A-06：可轉發的類型（P-3、D-5）** — 轉發圖片 → 新訊息為 `IMAGE` 且保留 `imageUrl`；轉發貼圖 → `STICKER`；轉發文字 → `TEXT`。邊界：儀式或 `SONIC_PING` → `BAD_USER_INPUT`；已收回 → `BAD_USER_INPUT`

**TC-B-A-07：釘選新訊息會取代舊的（P-4、D-4）** — 釘選 A 後再釘選 B → A 的 `pinnedAt` 為 `null`，B 有值，`pinnedMessage` 為 B。邊界：重複釘選 B → 不變，不報錯

**TC-B-A-08：取消釘選非目前釘選的訊息（P-5）** — B 為目前釘選，對 A 執行 `unpinMessage` → `pinnedMessage` 仍為 B

**TC-B-A-09：收回已釘選的訊息（P-6）、引用帶類型（P-7）** — 收回釘選中的訊息 → `pinnedAt` 為 `null`，`pinnedMessage` 為 `null`，仍廣播 `message:deleted`。另外，回覆貼圖訊息時 `replyTo.messageType` 為 `STICKER`

---

## 六、Shared（`shared/chat/`，測試放 `frontend/tests/unit/chat/`）

**TC-S-A-01：釘選（D-4）** — `applyPinned(pages, messageId, pinnedAt)` → 該則有 `pinnedAt`，同對話其他則清除。邊界：訊息不在快取中 → 其他則仍清除，不報錯；不修改原物件

**TC-S-A-02：取消釘選** — `applyUnpinned(pages, messageId)` → 只清除該則。邊界：不在快取中 → 回傳相同資料

**TC-S-A-03：收回（P-6）** — `applyRetracted(pages, messageId)` → `content` 為 `null`、設定 `deletedAt`、清除 `pinnedAt`；引用它的回覆，其 `replyTo.deletedAt` 也設定

**TC-S-A-04：隱藏** — `removeMessage(pages, messageId)` → 從所有頁移除。邊界：頁變空時保留該頁與游標，分頁才不會錯亂

**TC-S-A-05：找出釘選的訊息** — `findPinnedMessage(messages, conversation)` → 優先使用快取中 `pinnedAt` 有值的訊息，否則用 `conversation.pinnedMessage`；兩者都沒有 → `null`

**TC-S-A-06：引用預覽（P-7）** — `getReplyPreview(replyTo)` → 文字顯示內容；貼圖 `[Sticker]`、圖片 `[Image]`、儀式顯示其名稱；已收回 `Message deleted`。邊界：超長內容截斷到 80 字元，不切開 emoji

---

## 七、Web（`frontend/tests/`）

**TC-W-A-01：即時釘選（P-8）** — 收到 `message:pinned` → 快取以 `applyPinned` 更新，釘選列出現，不重新載入；`message:unpinned` → 釘選列消失

**TC-W-A-02：即時收回（P-8）** — 收到 `message:deleted` → 訊息顯示已收回，不重新載入

**TC-W-A-03：只對自己刪除（P-1）** — 選「從我這裡移除」成功後，訊息立即從畫面消失。邊界：失敗 → 訊息保留並顯示錯誤

**TC-W-A-04：引用非文字訊息（P-7）** — 回覆貼圖時，引用區塊顯示 `[Sticker]`

---

## 八、Mobile（`mobile/tests/integration/message-actions.spec.tsx`）

**TC-M-A-01：開啟操作選單** — 長按訊息 → 底部選單出現，背景變暗且不可操作；點背景或按 Android 返回鍵 → 關閉。邊界：傳送中或失敗的訊息 → 不開啟（失敗的只能重試）；螢幕閱讀器可透過訊息的 `accessibilityActions` 開啟

**TC-M-A-02：依訊息狀態顯示的選項（D-5）**

| 訊息 | 選項 |
|------|------|
| 自己的文字 | Reply、Copy、Forward、Pin、Delete |
| 別人的文字 | Reply、Copy、Forward、Pin、Remove for me |
| 貼圖、圖片 | 同上，但沒有 Copy |
| 儀式、`SONIC_PING` | Reply、Pin、Remove for me |
| 已收回 | Remove for me |
| 已釘選 | Pin 改為 Unpin |

**TC-M-A-03：滑動回覆** — 向右滑超過 60pt 放開 → 進入回覆，震動一次，氣泡彈回原位。邊界：剛好 60pt → 不觸發；向左 → 不觸發；垂直位移超過 30pt → 視為捲動；已收回的訊息 → 不觸發、不震動；系統開啟「減少動態效果」→ 不播放彈回動畫

**TC-M-A-04：回覆** — 輸入框上方出現回覆列，顯示對方名字與 `getReplyPreview`，可按 X 取消。送出 → 使用 `replyToMessage`，傳送中的訊息已顯示引用，成功後回覆列消失。邊界：回覆狀態各對話分開，離開再回來仍在；送出失敗後重試仍是回覆；被回覆的訊息在此期間被收回 → 回覆列顯示 `Message deleted`，仍可送出

**TC-M-A-05：氣泡中的引用** — 有 `replyTo` 的訊息在內容上方顯示引用：名字與預覽，配色與 Web 相同：別人的用 primary、自己的用 muted（Web 的實作與測試如此，與 `Feature-1.3.3-TDD-Tests.md` TC-F-A6 相反）

**TC-M-A-06：複製** — 選 Copy → 呼叫 `Clipboard.setStringAsync(content)`，顯示 `Copied`，選單關閉。邊界：複製失敗 → 顯示 `Couldn't copy`

**TC-M-A-07：轉發** — 選 Forward → 顯示對話清單（不含目前對話）；選一個 → 送出 `forwardMessage`，顯示 `Forwarded to <name>`。邊界：連點 → 只送一次；失敗 → 顯示錯誤並留在清單；沒有其他對話 → 顯示說明

**TC-M-A-08：釘選與釘選列（D-4）** — 選 Pin → 送出 `pinMessage`，聊天室頂部出現釘選列，顯示 `getReplyPreview` 格式的內容；釘選列可取消釘選。邊界：已有釘選時釘選另一則 → 釘選列換成新的；失敗 → 顯示錯誤，畫面還原

**TC-M-A-09：刪除** — 自己 24 小時內的訊息，選 Delete → 確認視窗有 `Delete for everyone`、`Remove for me`、`Cancel`。超過 24 小時只有 `Remove for me`。選 Remove for me → 訊息立即消失，失敗時恢復並顯示錯誤。邊界：Delete for everyone 連點 → 只送一次；後端回傳超過時限 → 顯示 `This message can no longer be deleted for everyone`

**TC-M-A-10：即時更新（D-6）** — 收到 `message:pinned`、`message:unpinned`、`message:deleted` → 以共用函式更新，不重新載入整個對話。邊界：事件屬於未開啟的對話 → 只更新快取，不報錯；重複事件 → 結果相同

**TC-M-A-11：無障礙** — 選單為 modal，開啟時焦點移到第一個選項，關閉後回到原訊息；選項觸控範圍至少 44pt 且有名稱；Delete 使用 destructive 顏色；圖示只用 `lucide-react-native`

---

## 九、實機驗證（自動測試無法涵蓋）

在 iOS 與 Android 各做一次：
- [ ] 長按與滑動手感，滑動時列表不會同時捲動
- [ ] 震動回饋
- [ ] 複製後可貼到其他 app
- [ ] 與 Web 同時開啟：在一端釘選、收回，另一端立即更新

---

## 十、完成標準

- [ ] 本文件的自動測試全部通過，現有 Backend、Web、Mobile 測試不退步
- [ ] Migration 可套用在現有資料上
- [ ] 樣式使用 NativeWind 與共用 design tokens，沒有 `StyleSheet.create` 或寫死的顏色
- [ ] 第九節在至少一台實機完成
- [ ] 更新 `mobile.md`、`MULTI_AGENT_PLAN.md`、`docs/task-board.md`

---

## 十一、建議順序

1. Backend：P-2（安全問題）、P-1、P-3 ~ P-7，含 migration
2. Shared 與 Web：第六、七節
3. Mobile：TC-M-A-01 ~ 11
