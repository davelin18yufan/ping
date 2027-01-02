# 即時通訊應用 MVP 版本 - React Native Mobile App 規格書 (Ping)

## 一、技術棧總覽（Mobile App）

- Framework: React Native 0.8+（建議使用 Expo managed workflow，便於快速開發與部署）
- 狀態管理: TanStack Store（全局狀態，如聊天未讀、輸入狀態）
- GraphQL 客戶端: TanStack Query + `graphqlFetch`
- WebSocket: Socket.io-client
- 認證: Better Auth Client（使用 @better-auth/react + @better-auth/expo 插件）
- 安全儲存: expo-secure-store（儲存 session / token）
- 推送通知: Firebase Cloud Messaging (FCM) 整合 Expo Notifications
- UI 組件: React Native 原生組件 + Tailwind-rn 或 NativeWind（與 Web 風格統一）
- 圖片處理: expo-image-picker、expo-image-manipulator
- 深層連結: Expo Linking（處理 OAuth callback）

## 二、專案結構

```
mobile/
├── app/                  # Expo Router 路由
│   ├── _layout.tsx       # Providers、登入守衛、啟動畫面、Socket 連線
│   ├── (tabs)/           # Chats、Profile（需登入）
│   ├── chats/[id].tsx    # 聊天室（需登入）
│   └── auth/             # login、callback
├── components/           # ui/ 共用元件、auth/ 登入圖示、chat/ 列表與聊天室
├── hooks/                # useRealtime、useMarkAsRead、useTyping
├── graphql/              # TanStack Query 的 query options
├── lib/
│   ├── auth.ts           # Better Auth client，唯一保存登入資料的地方
│   ├── config.ts         # 伺服器網址
│   ├── graphqlClient.ts  # 帶 Cookie 的 graphqlFetch
│   ├── messages.ts       # 送出訊息與回覆，以及將新訊息放進快取
│   ├── messageActions.ts # 訊息操作：可用選項、釘選、刪除、轉發、複製
│   ├── realtime.ts       # Socket 事件處理
│   ├── session.ts        # queryClient、登出與清除使用者資料
│   ├── socket.ts         # Socket.io 連線
│   └── theme.ts          # 導覽列顏色
└── stores/               # TanStack Store（草稿、連線狀態）

shared/
├── chat/                 # 型別、GraphQL 操作、快取更新、文字格式
└── graphql/client.ts     # Web 與 Mobile 共用的 GraphQL client
```

## 三、認證規格（Better Auth + Expo）

- `@better-auth/expo` 將 session 存在 expo-secure-store，App 其他地方不另存 token
- Providers：Google、GitHub
- 流程：點擊按鈕 → 開啟系統瀏覽器 → 登入完成 → deep link（`ping://`）回 App → 建立 session
- 登入守衛：`app/_layout.tsx` 使用 `Stack.Protected`，確認 session 前維持啟動畫面
- `auth/callback` 只負責導向，不使用也不顯示網址中的 `cookie`、`code` 或錯誤文字
- 登出：斷開 Socket，並清除 session、query 快取與草稿。離線時仍會清除本機資料
- GraphQL 回傳 `UNAUTHENTICATED` 或 Socket 回傳 `Unauthorized` 時清除 session。網路錯誤與 5xx 不會登出

## 四、GraphQL（TanStack Query）

- 使用 `shared/graphql/client.ts` 的 `createGraphQLFetch`，不使用 Apollo
- 認證：送出 `authClient.getCookie()` 取得的 `Cookie` header，不使用 `Authorization`
- 重試：網路與伺服器錯誤最多重試 2 次，GraphQL 錯誤不重試

## 五、Socket.io Client 配置

- 登入後連線，以 `extraHeaders` 送出同一個 `Cookie`；沒有 session 就不連線
- 事件在 socket 建立時註冊一次（`lib/realtime.ts`），不在畫面中註冊
- 前景每 30 秒送 `heartbeat`；進入背景送 `user:away`；回到前景時恢復連線並重新載入資料
- 網路切換時由 Socket.io 自動重連；伺服器主動斷線時 5 秒後重試
- 收到 `sync:required` 時重新載入對話與訊息
- 收到 `message:pinned`、`message:unpinned`、`message:deleted` 時以 `shared/chat/cache.ts` 的函式只更新那則訊息與對話的釘選，不重新載入（與 Web 相同）
- 未送達的訊息放在 `chatStore.outgoing`，不放進 query 快取，重新載入時才不會遺失

## 六、導航結構（Expo Router）

- Root Stack
  - 未登入：`auth/login`
  - 已登入：底部分頁 Chats、Profile（登出在 Profile）；`chats/[id]` 疊在分頁上方

### 樣式

- 一律使用 NativeWind class 與共享 token。顏色是 CSS 變數，會跟著系統的淺色／深色模式
- `metro.config.js` 的 `inlineRem: 16` 讓尺寸與 Web 相同

## 七、推送通知規格（Expo Notifications + FCM）

- 首次啟動請求通知權限
- 取得 device token 上傳至後端（可擴展存到 User 模型）
- 通知類型：新訊息、好友邀請
- 前景：應用內 Toast
- 背景/關閉：系統通知，點擊導航到對應對話

## 八、主要畫面規格

**LoginScreen**
- 顯示 App Logo
- 多個 OAuth 按鈕（Google、GitHub、Apple 等）
- 可選 Magic Link 輸入框
- 載入狀態與錯誤提示

**ConversationListScreen**
- FlatList 顯示對話列表
- 項目：頭像、名稱、最後訊息預覽、時間、未讀徽章、在線狀態
- 下拉刷新 + 即時更新（Subscription）
- 空狀態提示

**ChatRoomScreen**
- 反向 FlatList 顯示訊息
- 無限向上滾動載入歷史
- 訊息泡泡（左右對齊、狀態圖示）
- 輸入框 + 發送按鈕 + 圖片上傳按鈕
- 顯示對方輸入中提示
- 自動滾動到底部 + 鍵盤避讓
- 長按訊息 → 底部選單（Reply、Copy、Forward、Pin / Unpin、Delete / Remove for me，依訊息類型與狀態）；螢幕閱讀器用 `accessibilityActions` 開啟
- 向右滑超過 60pt → 回覆並輕震；回覆列在輸入框上方，每個對話各自保存
- 頂部釘選列（一個對話一則）；刪除對話框在 24 小時內提供「Delete for everyone」
- 手勢需要根元件的 `GestureHandlerRootView`；複製使用 `expo-clipboard`

**FriendListScreen / FriendRequestScreen / UserSearchScreen**
- FlatList 顯示列表
- 支援搜尋、接受/拒絕/刪除操作
- 即時在線狀態更新

**ProfileScreen**
- 顯示頭像、名稱、email
- 編輯名稱、上傳頭像
- 登出按鈕

## 九、圖片處理與顯示

- 上傳：expo-image-picker 選擇 + expo-image-manipulator 壓縮後上傳
- 顯示：expo-image（支援快取、佔位、漸進載入）
- 限制同後端：5MB、自動壓縮

## 十、平台特定需求

**iOS（最低 iOS 13）**
- Info.plist 配置相機、相簿、通知權限
- Apple Sign In 必備（App Store 審核要求）

**Android（最低 API 26）**
- AndroidManifest 配置權限
- FCM google-services.json

## 十一、效能與離線支援

- FlatList 優化：getItemLayout、windowSize、keyExtractor
- 離線快取：最近對話與訊息（TanStack Query 快取）
- 離線時顯示狀態，網路恢復自動同步

## 十二、非功能性需求

- App 啟動時間 < 3s
- 離線操作佇列與自動重連
- Bundle 大小目標 < 30MB（使用 Hermes 引擎）
- 測試：Jest + Detox E2E

## 十三、部署與開發建議

- 使用 Expo EAS Build 進行 iOS/Android 建置
- 開發時 Expo Go 快速預覽
- 深層連結測試：expo-dev-client 自訂建置

### 實機測試（Expo Go）

手機連不到電腦的 `localhost`，要改用電腦的區網 IP（以下以 `<IP>` 表示）。手機與電腦須在同一個 Wi-Fi。

1. `backend/.env`：`BETTER_AUTH_URL="http://<IP>:3000"`
2. `mobile/.env`：`EXPO_PUBLIC_API_URL`、`GRAPHQL_URL`、`SOCKET_URL`、`AUTH_URL` 的 `localhost` 改為 `<IP>`
3. 另建一個測試用的 GitHub OAuth App，callback 為 `http://<IP>:3000/api/auth/callback/github`，並將它的 ID 與 secret 填入 `backend/.env`
4. 啟動後端：在 `backend/` 執行 `bun run dev`
5. 啟動 App：在 `mobile/` 執行 `pnpm start --clear`（改過 `.env` 必須清快取），再用 Expo Go 掃描 QR code

**注意**
- Expo Go 的版本必須支援 SDK 54；Android 可從 `expo.dev/go` 選擇版本
- Google 登入不接受區網 IP，需要 HTTPS 通道
- 測試期間，Web 從 `localhost` 登入會失敗，因為登入會回到 `<IP>`；測試帳號可改用 `bun run db:dev-session alice`
- 開發模式的 `/dev/login/*` 不需密碼，區網內的人都能使用，只在信任的網路測試
- 測完將兩個 `.env` 改回 `localhost`
