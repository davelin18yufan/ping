# Feature 1.4.1 修正：回到前景後恢復上線 — TDD 測試規格

## 一、問題

App 或瀏覽器分頁進入背景時送出 `user:away`，伺服器立即刪除 `user:online:{id}` 並廣播離線。回到前景時，如果連線沒有中斷，用戶端只送 `heartbeat`；伺服器只延長 TTL，不廣播，所以其他人會一直看到離線，直到重新連線。

TTL 過期（35 秒沒有 heartbeat）後再送 `heartbeat` 也有同樣的問題。

## 二、修正

`heartbeat` 以單一 Redis 指令寫入並取得舊值：`SET user:online:{id} "true" EX 35 GET`。

- 舊值為空（用戶原本離線）→ 向用戶所屬的對話廣播 `presence:changed { isOnline: true }`
- 舊值存在（用戶原本在線）→ 只延長 TTL，不廣播

單一指令可避免多台裝置同時送 `heartbeat` 時重複廣播。用戶端不需修改。

不在本次範圍：

- 多台裝置時，其中一台送 `user:away` 會讓其他仍在前景的裝置也顯示離線
- TTL 自然過期時伺服器不會廣播離線

## 三、Backend 測試案例（`backend/tests/integration/socket.spec.ts`）

| 編號    | 情境                                                        | 預期                                                                    |
| ------- | ----------------------------------------------------------- | ----------------------------------------------------------------------- |
| TC-P-01 | B 送 `user:away` 後再送 `heartbeat`                         | A 收到 `presence:changed { userId: B, isOnline: true }`，含 `timestamp` |
| TC-P-02 | B 的 `user:online` key 已過期（以刪除模擬）後送 `heartbeat` | A 收到 `isOnline: true`                                                 |
| TC-P-03 | B 在線時送 `heartbeat`                                      | A 不會收到任何 B 的 `presence:changed`                                  |
| TC-P-04 | B 送 `user:away` 後再送 `heartbeat`                         | `user:online:{B}` 為 `"true"`，TTL 在 1 至 35 秒之間                    |
| TC-P-05 | B 送 `user:away` 後連續送兩次 `heartbeat`                   | A 只收到一次 `isOnline: true`                                           |
| TC-P-06 | B 的兩台裝置在 `user:away` 後同時送 `heartbeat`             | A 只收到一次 `isOnline: true`                                           |
| TC-P-07 | 與 B 沒有共同對話的 C                                       | 收不到 B 恢復上線的事件                                                 |
| TC-P-08 | 沒有任何對話的用戶在 `user:away` 後送 `heartbeat`           | 不報錯，`user:online` 為 `"true"`，連線仍正常                           |
| TC-P-09 | 恢復上線後 GraphQL `me { isOnline }`                        | 回傳 `true`                                                             |

## 四、Web 與 Mobile

不需修改。兩端已處理 `presence:changed`（`shared/chat/cache.ts` 的 `updatePresence`），既有測試涵蓋收到事件後更新畫面。

## 五、完成標準

- [x] TC-P-01 ~ 09 先失敗（TC-P-03、04、08、09 在修正前可能已通過，屬於防止退步的測試），修正後全部通過
- [x] 既有 Backend 測試不退步
- [x] 更新 `Feature-1.3.1-SDD.md` §6.4
