# Feature 1.4.2: Sticker Packs + App Theme Engine — TDD Test Framework

> **Architect**: Created 2026-04-05
> **Branch**: `feature/1.4.2-stickers-themes`
> **Dependencies**: Feature 1.3.3 (Message Actions) ✅
> **Test counts**: 9 Backend (TC-S-01 to TC-S-09) + 9 Theme Backend (TC-T-01 to TC-T-09) + 8 Frontend (TC-F-S-01 to TC-F-S-08) + 9 Theme Frontend (TC-F-T-01 to TC-F-T-09)

---

## 0. Scope & Out-of-Scope

### In-Scope (this document)

| System | Component | Notes |
|--------|-----------|-------|
| Sticker Packs | `StickerPack` + `Sticker` Prisma models | New tables, migration required |
| Sticker Packs | `stickerPacks` GraphQL query | Returns packs + stickers ordered by `sortOrder` |
| Sticker Packs | `sendSticker` GraphQL mutation | `MessageType.STICKER`, stores `stickerId` FK |
| Sticker Packs | `StickerPickerButton` web component | Opens GIF grid picker popover |
| Sticker Packs | `MessageBubble` STICKER render branch | Inline GIF, no full-screen overlay |
| Theme Engine | `User.themeSlug` Prisma field | DB-persisted global preference |
| Theme Engine | `updateUserTheme` GraphQL mutation | Validates slug against registered list |
| Theme Engine | `ThemeProvider` React context | Sets `data-theme` on `<html>` |
| Theme Engine | `ThemeSlot` component | Renders nothing when theme has no slot effect |
| Theme Engine | `ThemeSelector` UI | Highlights active theme, triggers mutation |
| Theme Engine | `ParticleSystem` canvas | `mode="rise"` and `mode="swarm"`, visibility pause, `prefers-reduced-motion` |

### Out-of-Scope

- Emoji Reactions (`MessageReaction` model) — separate sub-feature within 1.4.2, tested separately
- Mobile (`react-native-fast-image` GIF, NativeWind ThemeSelector) — separate document `Feature-1.4.2-Mobile-TDD-Tests.md`
- Image upload (`imageUrl`-based messages) — Feature 1.4.3
- Sticker search / sticker pack purchase — future phase

---

## 1. Prisma Schema Changes (Design Reference for Tests)

### 1.1 New Models

```prisma
model StickerPack {
  id          String    @id @default(uuid())
  slug        String    @unique           // e.g. "banter-pack"
  name        String                     // e.g. "Banter Pack"
  description String?
  coverUrl    String                     // URL to the cover thumbnail GIF
  sortOrder   Int       @default(0)
  isActive    Boolean   @default(true)
  createdAt   DateTime  @default(now())

  stickers    Sticker[]
}

model Sticker {
  id          String      @id @default(uuid())
  packId      String
  slug        String                     // e.g. "banter-angry"
  name        String                     // e.g. "Angry Face"
  url         String                     // Absolute URL to the GIF asset
  sortOrder   Int         @default(0)
  createdAt   DateTime    @default(now())

  pack        StickerPack @relation(fields: [packId], references: [id], onDelete: Cascade)
  messages    Message[]

  @@unique([packId, slug])
  @@index([packId, sortOrder])
}
```

### 1.2 Modified Models

```prisma
model User {
  // existing fields...
  themeSlug   String?   // "frost" | "amber" | "pine" | null (null = frost default)
}

model Message {
  // existing fields...
  stickerId   String?   // FK to Sticker.id, set only when messageType = STICKER
  sticker     Sticker?  @relation(fields: [stickerId], references: [id], onDelete: SetNull)
}
```

### 1.3 Enum Changes

```prisma
enum MessageType {
  TEXT
  IMAGE
  SONIC_PING
  APOLOGY
  CELEBRATE
  TAUNT
  LONGING
  QUESTION
  REJECTION
  STICKER    // NEW
}
```

---

## 2. GraphQL API Contract (Design Reference for Tests)

### 2.1 New Types

```graphql
type StickerPack {
  id:          ID!
  slug:        String!
  name:        String!
  description: String
  coverUrl:    String!
  sortOrder:   Int!
  stickers:    [Sticker!]!
}

type Sticker {
  id:        ID!
  packId:    ID!
  slug:      String!
  name:      String!
  url:       String!
  sortOrder: Int!
}
```

### 2.2 Modified Types

```graphql
# User gains a nullable themeSlug
type User {
  # ... existing fields
  themeSlug: String   # "frost" | "amber" | "pine" | null
}

# Message gains optional sticker field
type Message {
  # ... existing fields
  sticker: Sticker    # null unless messageType = STICKER
}
```

### 2.3 New Query

```graphql
"""
Get all active sticker packs with their stickers.
Packs ordered by sortOrder ASC. Stickers within each pack ordered by sortOrder ASC.
Requires authentication.
"""
stickerPacks: [StickerPack!]!
```

### 2.4 New Mutations

```graphql
"""
Send a sticker message to a conversation.
Validates: stickerId exists, user is a conversation participant, conversation not soft-deleted.
Persists as Message with messageType=STICKER and stickerId FK.
Broadcasts message:new via Socket.io.
content field is null for STICKER messages.
"""
sendSticker(conversationId: ID!, stickerId: ID!): Message!

"""
Update the current user's global visual theme.
Valid slugs: "frost", "amber", "pine".
Invalid slug returns BAD_USER_INPUT.
"""
updateUserTheme(themeSlug: String!): User!
```

### 2.5 Valid Theme Slugs

The backend maintains a compile-time set of registered slugs:

```typescript
const VALID_THEME_SLUGS = new Set(["frost", "amber", "pine"])
```

---

## 3. Backend Test Specifications

### Test File Location

```
/backend/tests/integration/stickers-and-themes.spec.ts
```

### Test Runner & Helpers (Follow Existing Pattern)

```typescript
import { describe, test, expect, beforeEach, afterEach } from "bun:test"
import { PrismaClient } from "@generated/prisma/client"
import { createTestPrismaClient } from "@tests/fixtures/prisma"
import { executeGraphQL, parseGraphQLResponse } from "@tests/fixtures/graphql"
```

### Fixtures

```typescript
const USER_ALICE = { id: "st-alice", email: "st-alice@test.com", name: "Alice" }
const USER_BOB   = { id: "st-bob",   email: "st-bob@test.com",   name: "Bob"   }
const USER_CAROL = { id: "st-carol", email: "st-carol@test.com", name: "Carol" }

// Seed sticker pack — matches "Banter Pack" seeded data
const BANTER_PACK_SEED = {
  id: "pack-banter",
  slug: "banter-pack",
  name: "Banter Pack",
  coverUrl: "https://assets.ping.app/stickers/banter/cover.gif",
  sortOrder: 0,
  isActive: true,
}

const STICKER_ANGRY_SEED = {
  id: "sticker-angry",
  packId: "pack-banter",
  slug: "banter-angry",
  name: "Angry Face",
  url: "https://assets.ping.app/stickers/banter/angry.gif",
  sortOrder: 0,
}

const STICKER_WAVE_SEED = {
  id: "sticker-wave",
  packId: "pack-banter",
  slug: "banter-wave",
  name: "Wave",
  url: "https://assets.ping.app/stickers/banter/wave.gif",
  sortOrder: 1,
}
```

---

### TC-S-01: `stickerPacks` query returns all active packs with stickers ordered by sortOrder

**Category**: Happy Path — Query
**Setup**: Seed `BANTER_PACK_SEED` with `STICKER_WAVE_SEED` (sortOrder=1) and `STICKER_ANGRY_SEED` (sortOrder=0). Seed `USER_ALICE` and create session.
**Input**:

```graphql
query {
  stickerPacks {
    id
    slug
    name
    coverUrl
    stickers {
      id
      slug
      sortOrder
    }
  }
}
```

**Expected Output**:
- `data.stickerPacks` is an array with length 1.
- First pack has `slug = "banter-pack"` and `name = "Banter Pack"`.
- `stickers` array has length 2.
- `stickers[0].slug = "banter-angry"` (sortOrder 0 comes first).
- `stickers[1].slug = "banter-wave"` (sortOrder 1 comes second).
- `errors` is undefined.

**DB Assertion**: None required beyond the response check.

---

### TC-S-02: `stickerPacks` requires authentication

**Category**: Auth Guard
**Setup**: No session cookie.
**Input**: Same query as TC-S-01 but with no `Authorization` / session header.
**Expected Output**:
- `errors` is defined and non-empty.
- `errors[0].extensions.code = "UNAUTHENTICATED"`.
- `data.stickerPacks` is null or absent.

---

### TC-S-03: `stickerPacks` does not return packs where `isActive = false`

**Category**: Edge Case — Soft-disabled pack
**Setup**: Seed `BANTER_PACK_SEED` with `isActive: false`. Seed `USER_ALICE` and create session.
**Input**: Same query as TC-S-01.
**Expected Output**:
- `data.stickerPacks` is an empty array `[]`.
- `errors` is undefined.

---

### TC-S-04: `sendSticker` happy path — creates STICKER message with correct fields

**Category**: Happy Path — Mutation
**Setup**:
1. Seed `USER_ALICE` and `USER_BOB`.
2. Seed `BANTER_PACK_SEED` + `STICKER_ANGRY_SEED`.
3. Create ONE_TO_ONE conversation between Alice and Bob.
4. Create Alice's session token.

**Input**:

```graphql
mutation SendSticker($conversationId: ID!, $stickerId: ID!) {
  sendSticker(conversationId: $conversationId, stickerId: $stickerId) {
    id
    messageType
    content
    sticker {
      id
      slug
      url
    }
    sender { id }
    conversationId
  }
}
```

Variables: `{ conversationId: "<conv-id>", stickerId: "sticker-angry" }`

**Expected Output**:
- `errors` is undefined.
- `data.sendSticker.messageType = "STICKER"`.
- `data.sendSticker.content = null` (stickers have no text content).
- `data.sendSticker.sticker.id = "sticker-angry"`.
- `data.sendSticker.sticker.slug = "banter-angry"`.
- `data.sendSticker.sender.id = USER_ALICE.id`.
- `data.sendSticker.conversationId = <conv-id>`.

**DB Assertion**:

```typescript
const dbMsg = await prisma.message.findUnique({ where: { id: data.sendSticker.id } })
expect(dbMsg?.messageType).toBe("STICKER")
expect(dbMsg?.stickerId).toBe("sticker-angry")
expect(dbMsg?.content).toBeNull()
```

---

### TC-S-05: `sendSticker` — non-participant receives FORBIDDEN

**Category**: Auth Guard
**Setup**:
1. Seed `USER_ALICE`, `USER_BOB`, `USER_CAROL`.
2. Seed sticker data.
3. Create ONE_TO_ONE conversation between Alice and Bob only (Carol is not a participant).
4. Create Carol's session token.

**Input**:

```graphql
mutation SendSticker($conversationId: ID!, $stickerId: ID!) {
  sendSticker(conversationId: $conversationId, stickerId: $stickerId) { id }
}
```

Variables: `{ conversationId: "<alice-bob-conv-id>", stickerId: "sticker-angry" }`

**Expected Output**:
- `errors` is defined.
- `errors[0].extensions.code = "FORBIDDEN"`.

**DB Assertion**: No new message rows created in the conversation.

---

### TC-S-06: `sendSticker` — non-existent stickerId returns NOT_FOUND

**Category**: Validation Error
**Setup**:
1. Seed `USER_ALICE` and `USER_BOB`.
2. Create ONE_TO_ONE conversation.
3. Create Alice's session.
4. Do NOT seed any sticker data.

**Input**: `{ conversationId: "<conv-id>", stickerId: "sticker-does-not-exist" }`

**Expected Output**:
- `errors` is defined.
- `errors[0].extensions.code = "NOT_FOUND"`.

---

### TC-S-07: `sendSticker` — unauthenticated request returns UNAUTHENTICATED

**Category**: Auth Guard
**Setup**: Seed conversation and sticker but provide no session token.
**Input**: Any valid `conversationId` and `stickerId`.
**Expected Output**:
- `errors[0].extensions.code = "UNAUTHENTICATED"`.

---

### TC-S-08: `updateUserTheme` happy path — persists valid themeSlug and returns updated User

**Category**: Happy Path — Mutation
**Setup**: Seed `USER_ALICE` with no initial `themeSlug`. Create Alice's session.
**Input**:

```graphql
mutation UpdateTheme($themeSlug: String!) {
  updateUserTheme(themeSlug: $themeSlug) {
    id
    themeSlug
  }
}
```

Variables: `{ themeSlug: "amber" }`

**Expected Output**:
- `errors` is undefined.
- `data.updateUserTheme.id = USER_ALICE.id`.
- `data.updateUserTheme.themeSlug = "amber"`.

**DB Assertion**:

```typescript
const dbUser = await prisma.user.findUnique({ where: { id: USER_ALICE.id } })
expect(dbUser?.themeSlug).toBe("amber")
```

**Repeat for**: `"pine"` and `"frost"` to confirm all three valid slugs are accepted.

---

### TC-S-09: `updateUserTheme` rejects invalid slug with BAD_USER_INPUT

**Category**: Validation Error
**Setup**: Seed `USER_ALICE`. Create session.
**Input**:

Variables: `{ themeSlug: "neon-chaos" }` (not in registered list)

**Expected Output**:
- `errors` is defined.
- `errors[0].extensions.code = "BAD_USER_INPUT"`.

**DB Assertion**: `User.themeSlug` remains unchanged.

**Extreme Boundary Cases** (run as sub-tests within this test or separate tests):
- Empty string `""` — must return `BAD_USER_INPUT`.
- String of 200 characters — must return `BAD_USER_INPUT`.
- `"FROST"` (uppercase) — must return `BAD_USER_INPUT` (slugs are case-sensitive, only lowercase accepted).

---

### TC-S-10: `sendSticker` — sticker from an inactive pack returns NOT_FOUND

**Category**: Extreme Boundary Case
**Setup**:
1. Seed `USER_ALICE` + `USER_BOB` + conversation.
2. Seed `BANTER_PACK_SEED` with `isActive: false`.
3. Seed `STICKER_ANGRY_SEED` linked to the inactive pack (the sticker row exists in DB, but its pack is inactive).
4. Create Alice's session.

**Expected Behavior**: The resolver must check `sticker.pack.isActive`. If the pack is inactive the sticker is treated as unavailable.

**Expected Output**:
- `errors[0].extensions.code = "NOT_FOUND"`.

**Rationale**: Prevents clients from using stickers from packs that have been administratively disabled, even if the DB row still exists.

---

### TC-S-11: `stickerPacks` — returns empty array when no packs are seeded (not an error)

**Category**: Extreme Boundary Case — Empty State
**Setup**: No sticker packs in DB. `USER_ALICE` with session.
**Expected Output**:
- `errors` is undefined.
- `data.stickerPacks = []`.

**Rationale**: The client must handle zero packs gracefully without throwing a GraphQL error.

---

### TC-S-12: `sendSticker` — stickerId = empty string returns BAD_USER_INPUT (not NOT_FOUND)

**Category**: Extreme Boundary Case — Malformed Input
**Setup**: Valid conversation, valid Alice session.
**Input**: `{ conversationId: "<conv-id>", stickerId: "" }`
**Expected Output**:
- `errors` is defined.
- `errors[0].extensions.code` is either `"BAD_USER_INPUT"` or `"NOT_FOUND"`.

**Note**: The resolver should sanitize or reject empty string IDs before hitting the database. Either error code is acceptable as long as it does not return a successful message.

---

## 4. Frontend (Web) Test Specifications

### Test File Locations

```
/frontend/tests/chats/sticker-picker-button.spec.tsx
/frontend/tests/chats/message-bubble-sticker.spec.tsx
/frontend/tests/integration/theme-provider.spec.tsx
/frontend/tests/integration/theme-selector.spec.tsx
/frontend/tests/unit/particle-system.spec.tsx
```

### Common Module Mocks (apply to all frontend tests in this feature)

```typescript
// motion/react mock (reuse existing pattern from message-bubble-wrapper.spec.tsx)
vi.mock("motion/react", () => ({
    motion: {
        div: ({ children, ...props }) => <div {...props}>{children}</div>,
        canvas: ({ children, ...props }) => <canvas {...props}>{children}</canvas>,
    },
    AnimatePresence: ({ children }) => <>{children}</>,
}))

// graphqlFetch mock
const mockGraphqlFetch = vi.fn()
vi.mock("@/lib/graphql-client", () => ({
    graphqlFetch: (...args: unknown[]) => mockGraphqlFetch(...args),
}))

// aesthetic mode mock
vi.mock("@/contexts/aesthetic-mode-context", () => ({
    useAestheticMode: () => ({ mode: "ornate", isOrnate: true, isMinimal: false }),
    AestheticModeProvider: ({ children }) => <>{children}</>,
}))
```

---

### TC-F-S-01: StickerPickerButton renders trigger with correct aria attributes

**Test file**: `sticker-picker-button.spec.tsx`
**Category**: Component Render — Happy Path

**Setup**: Render `<StickerPickerButton conversationId="conv-001" />` with `QueryClientProvider`.
Mock `graphqlFetch` to resolve with:

```typescript
{
  stickerPacks: [{
    id: "pack-banter",
    slug: "banter-pack",
    name: "Banter Pack",
    coverUrl: "https://assets.ping.app/stickers/banter/cover.gif",
    stickers: [
      { id: "sticker-angry", slug: "banter-angry", name: "Angry Face", url: "https://assets.ping.app/stickers/banter/angry.gif", sortOrder: 0 },
    ]
  }]
}
```

**Assertions**:
- `screen.getByRole("button", { name: "Send a sticker" })` is in the document.
- Button has `aria-expanded="false"` initially.
- Button has `aria-haspopup="true"`.
- No picker panel is visible before the button is clicked.

---

### TC-F-S-02: StickerPickerButton — clicking trigger opens picker with sticker grid

**Test file**: `sticker-picker-button.spec.tsx`
**Category**: Interaction — Happy Path

**Setup**: Same as TC-F-S-01.

**Steps**:
1. Click the trigger button.

**Assertions**:
- `screen.getByRole("dialog", { name: /sticker picker/i })` or `screen.getByTestId("sticker-picker-panel")` is present.
- `screen.getByRole("button", { name: "Send a sticker" })` has `aria-expanded="true"`.
- The sticker named "Angry Face" is rendered as an `<img>` with `src` matching the GIF URL.
- The pack tab/label "Banter Pack" is visible.

---

### TC-F-S-03: StickerPickerButton — clicking a sticker fires `sendSticker` mutation and closes picker

**Test file**: `sticker-picker-button.spec.tsx`
**Category**: Mutation — Happy Path

**Setup**: Same as TC-F-S-01. `mockGraphqlFetch` for `sendSticker` resolves with `{ sendSticker: { id: "msg-sticker-001" } }`.

**Steps**:
1. Click trigger to open picker.
2. Click the "Angry Face" sticker image.

**Assertions**:
- `mockGraphqlFetch` was called with:
  - First argument: any string (the mutation document).
  - Second argument: `expect.objectContaining({ conversationId: "conv-001", stickerId: "sticker-angry" })`.
- After the click the picker panel is removed from the DOM.
- Trigger button returns to `aria-expanded="false"`.

---

### TC-F-S-04: StickerPickerButton — picker closes on Escape key

**Test file**: `sticker-picker-button.spec.tsx`
**Category**: Accessibility — Keyboard

**Setup**: Same as TC-F-S-01.

**Steps**:
1. Click trigger to open picker.
2. Confirm picker is present.
3. Press `Escape` on `document` or on the picker panel.

**Assertions**:
- Picker panel is removed from the DOM.
- Trigger button returns to `aria-expanded="false"`.

---

### TC-F-S-05: MessageBubble renders STICKER type as inline image with no full-screen overlay trigger

**Test file**: `message-bubble-sticker.spec.tsx`
**Category**: Render — STICKER message type

**Setup**: Create a mock `Message` of type `STICKER`:

```typescript
const stickerMessage: Message = {
    id: "msg-sticker-001",
    conversationId: "conv-001",
    sender: { id: "alice-id", name: "Alice", email: "alice@test.com", image: null, isOnline: true },
    content: null,
    messageType: "STICKER",
    imageUrl: null,
    sticker: {
        id: "sticker-angry",
        slug: "banter-angry",
        name: "Angry Face",
        url: "https://assets.ping.app/stickers/banter/angry.gif",
        sortOrder: 0,
    },
    createdAt: new Date().toISOString(),
    status: "SENT",
    replyTo: null,
    pinnedAt: null,
    deletedAt: null,
}
```

Render `<MessageBubble message={stickerMessage} isOwn={true} />`.

**Assertions**:
- An `<img>` element with `src` matching the sticker GIF URL is present.
- The image has `alt="Angry Face"` (uses sticker name as alt text).
- No button or overlay that would trigger a full-screen modal is present (contrast: ritual types show overlay, STICKER does not).
- The bubble does NOT render a text content area (since `content` is null).

---

### TC-F-S-06: MessageBubble STICKER — still shows context menu actions on right-click (reply, pin, delete, forward supported)

**Test file**: `message-bubble-sticker.spec.tsx`
**Category**: Interaction — STICKER shares all message actions

**Setup**: Use the `stickerMessage` fixture from TC-F-S-05. Render inside `MessageBubbleWrapper`:

```typescript
<MessageBubbleWrapper
    message={stickerMessage}
    isOwn={true}
    conversationId="conv-001"
    currentUserId="alice-id"
/>
```

**Steps**: Fire a `contextmenu` event on the wrapper.

**Assertions**:
- `screen.getByRole("menu")` is present.
- Menu contains items for at minimum: Reply, Copy is absent (no text to copy), Forward, Pin, Delete.
- Specifically, "Copy" action is NOT present (or is disabled) because `content` is null.

**Note for implementer**: The Copy action should be conditionally rendered — only shown when `message.content` is a non-empty string. A STICKER message has `content = null` so Copy must not appear.

---

### TC-F-S-07: ThemeProvider sets `data-theme` attribute on `<html>` element

**Test file**: `theme-provider.spec.tsx`
**Category**: DOM Integration — Happy Path

**Setup**:

```typescript
vi.mock("@/lib/graphql-client", () => ({
    graphqlFetch: vi.fn().mockResolvedValue({ updateUserTheme: { id: "alice", themeSlug: "amber" } }),
}))
```

Render:

```tsx
<ThemeProvider initialTheme="amber">
    <div data-testid="content">Hello</div>
</ThemeProvider>
```

**Assertions**:
- `document.documentElement.getAttribute("data-theme")` equals `"amber"`.
- The child content is rendered.
- After unmount, the `data-theme` attribute is removed or reset to the default (`"frost"`).

---

### TC-F-S-08: ThemeProvider — URL param `?theme=pine` overrides DB initial value

**Test file**: `theme-provider.spec.tsx`
**Category**: URL Override — Edge Case

**Setup**: Mock `window.location.search = "?theme=pine"`. Render `<ThemeProvider initialTheme="amber">`.

**Assertions**:
- `document.documentElement.getAttribute("data-theme")` equals `"pine"` (URL param wins).
- The underlying `initialTheme` prop value `"amber"` is overridden for this session.

---

### TC-F-S-09: ThemeSlot renders nothing when current theme has no definition for that slot name

**Test file**: `theme-provider.spec.tsx`
**Category**: ThemeSlot — Empty Slot

**Setup**: Render inside `ThemeProvider` with `initialTheme="frost"`:

```tsx
<ThemeProvider initialTheme="frost">
    <ThemeSlot name="particles">
        <div data-testid="particle-canvas">Particles</div>
    </ThemeSlot>
</ThemeProvider>
```

The `"frost"` theme has no particle slot (it is the plain default with no ambient canvas effects).

**Assertions**:
- `screen.queryByTestId("particle-canvas")` is **null** (ThemeSlot renders nothing when the active theme does not define that slot).

---

### TC-F-S-10: ThemeSlot renders children when the active theme defines that slot

**Test file**: `theme-provider.spec.tsx`
**Category**: ThemeSlot — Slot Active

**Setup**: Render inside `ThemeProvider` with `initialTheme="amber"` (Amber theme defines a `"particles"` slot):

```tsx
<ThemeProvider initialTheme="amber">
    <ThemeSlot name="particles">
        <div data-testid="particle-canvas">Particles</div>
    </ThemeSlot>
</ThemeProvider>
```

**Assertions**:
- `screen.getByTestId("particle-canvas")` is in the document.

---

### TC-F-S-11: ThemeSelector — highlights the currently active theme and calls `updateUserTheme` on selection

**Test file**: `theme-selector.spec.tsx`
**Category**: UI Component — Happy Path

**Setup**: Render `<ThemeSelector currentTheme="frost" />` with `QueryClientProvider`.
Mock `graphqlFetch` to resolve with `{ updateUserTheme: { id: "alice", themeSlug: "amber" } }`.

**Assertions**:
- Three theme option buttons are present: "Frost", "Amber", "Pine".
- The "Frost" button has an `aria-pressed="true"` or a `data-active="true"` attribute (indicating it is the active theme).
- Click the "Amber" button.
- `mockGraphqlFetch` was called with variables `expect.objectContaining({ themeSlug: "amber" })`.
- After mutation resolves, the "Amber" button becomes the active selection.

---

### TC-F-S-12: ParticleSystem canvas — `prefers-reduced-motion: reduce` prevents canvas render entirely

**Test file**: `particle-system.spec.tsx`
**Category**: Accessibility — Reduced Motion

**Setup**:

```typescript
// Mock matchMedia to report prefers-reduced-motion: reduce
Object.defineProperty(window, "matchMedia", {
    writable: true,
    value: (query: string) => ({
        matches: query === "(prefers-reduced-motion: reduce)",
        media: query,
        onchange: null,
        addListener: vi.fn(),
        removeListener: vi.fn(),
        addEventListener: vi.fn(),
        removeEventListener: vi.fn(),
        dispatchEvent: vi.fn(),
    }),
})
```

Render `<ParticleSystem mode="rise" />`.

**Assertions**:
- No `<canvas>` element is mounted in the DOM (the component must bail out entirely when `prefers-reduced-motion: reduce` is active).
- No JavaScript animation loop is started (verify by checking that `requestAnimationFrame` was not called — mock `window.requestAnimationFrame = vi.fn()` before render and assert `.not.toHaveBeenCalled()`).

---

### TC-F-S-13: ParticleSystem canvas — is absolutely positioned and has `pointer-events: none`

**Test file**: `particle-system.spec.tsx`
**Category**: Layout — Non-blocking Canvas

**Setup**: Standard matchMedia mock that returns `false` for `prefers-reduced-motion`. Render `<ParticleSystem mode="swarm" />`.

**Assertions**:
- A `<canvas>` element is in the DOM.
- The canvas has inline style or computed style `position: absolute`.
- The canvas has style `pointer-events: none`.

**Rationale**: The canvas must never intercept clicks or pointer events intended for UI elements beneath it.

---

### TC-F-S-14: ParticleSystem canvas — pauses when `document.visibilityState` becomes hidden

**Test file**: `particle-system.spec.tsx`
**Category**: Performance — Visibility Pause (Extreme Boundary)

**Setup**: Mock `requestAnimationFrame` as a controllable spy. Render `<ParticleSystem mode="rise" />`.

**Steps**:
1. Confirm animation loop is running (raf spy was called at least once).
2. Fire `document` `visibilitychange` event after setting `document.visibilityState = "hidden"`.
3. Call `vi.clearAllMocks()` on the raf spy to reset the call count.
4. Advance timers by a meaningful interval.

**Assertions**:
- After the `visibilitychange` to `"hidden"`, `requestAnimationFrame` is not called again.
- When `document.visibilityState` is set back to `"visible"` and another `visibilitychange` event fires, the animation loop resumes (raf spy is called again).

---

## 5. Summary Table

### Backend Tests (in `/backend/tests/integration/stickers-and-themes.spec.ts`)

| Test ID | Name | Category |
|---------|------|----------|
| TC-S-01 | `stickerPacks` returns active packs ordered by sortOrder | Happy Path |
| TC-S-02 | `stickerPacks` requires authentication | Auth Guard |
| TC-S-03 | `stickerPacks` excludes inactive packs | Edge Case |
| TC-S-04 | `sendSticker` creates STICKER message with stickerId FK | Happy Path |
| TC-S-05 | `sendSticker` non-participant receives FORBIDDEN | Auth Guard |
| TC-S-06 | `sendSticker` unknown stickerId returns NOT_FOUND | Validation |
| TC-S-07 | `sendSticker` unauthenticated returns UNAUTHENTICATED | Auth Guard |
| TC-S-08 | `updateUserTheme` valid slug persists and returns User | Happy Path |
| TC-S-09 | `updateUserTheme` invalid slug returns BAD_USER_INPUT | Validation |
| TC-S-10 | `sendSticker` sticker in inactive pack returns NOT_FOUND | Extreme Boundary |
| TC-S-11 | `stickerPacks` empty state returns `[]` not an error | Extreme Boundary |
| TC-S-12 | `sendSticker` empty string stickerId returns error | Extreme Boundary |

### Frontend (Web) Tests

| Test ID | Name | File |
|---------|------|------|
| TC-F-S-01 | StickerPickerButton renders trigger with aria attrs | `sticker-picker-button.spec.tsx` |
| TC-F-S-02 | Clicking trigger opens picker with sticker grid | `sticker-picker-button.spec.tsx` |
| TC-F-S-03 | Clicking sticker fires mutation and closes picker | `sticker-picker-button.spec.tsx` |
| TC-F-S-04 | Escape key closes picker | `sticker-picker-button.spec.tsx` |
| TC-F-S-05 | MessageBubble STICKER renders inline GIF, no overlay | `message-bubble-sticker.spec.tsx` |
| TC-F-S-06 | MessageBubble STICKER context menu — Copy absent, others present | `message-bubble-sticker.spec.tsx` |
| TC-F-S-07 | ThemeProvider sets `data-theme` on `<html>` | `theme-provider.spec.tsx` |
| TC-F-S-08 | URL param `?theme=pine` overrides DB initial value | `theme-provider.spec.tsx` |
| TC-F-S-09 | ThemeSlot renders nothing when theme has no slot | `theme-provider.spec.tsx` |
| TC-F-S-10 | ThemeSlot renders children when theme defines slot | `theme-provider.spec.tsx` |
| TC-F-S-11 | ThemeSelector highlights active theme, fires mutation | `theme-selector.spec.tsx` |
| TC-F-S-12 | ParticleSystem: `prefers-reduced-motion: reduce` prevents canvas | `particle-system.spec.tsx` |
| TC-F-S-13 | ParticleSystem: absolutely positioned, pointer-events none | `particle-system.spec.tsx` |
| TC-F-S-14 | ParticleSystem: pauses on tab hidden, resumes on visible | `particle-system.spec.tsx` |

---

## 6. Extreme Boundary Case Catalog

The following cases cover the most unusual or adversarial inputs. Each is referenced in the test cases above.

| # | System | Case | Expected Behavior |
|---|--------|------|-------------------|
| B-1 | Theme | `themeSlug = ""` (empty string) | `BAD_USER_INPUT` |
| B-2 | Theme | `themeSlug = "FROST"` (wrong case) | `BAD_USER_INPUT` — slugs are case-sensitive |
| B-3 | Theme | `themeSlug` is 200-char string | `BAD_USER_INPUT` |
| B-4 | Sticker | `sendSticker` on conversation where requester has been removed | `FORBIDDEN` |
| B-5 | Sticker | `stickerId` pointing to sticker in inactive pack | `NOT_FOUND` |
| B-6 | Sticker | `stickerPacks` when DB has zero pack rows | Empty array `[]`, no GraphQL error |
| B-7 | Theme | `updateUserTheme` then immediate `me` query — themeSlug matches | DB round-trip, no cache divergence |
| B-8 | Canvas | `ParticleSystem` rendered with `prefers-reduced-motion: reduce` | No canvas element mounted, no rAF calls |
| B-9 | Canvas | Tab hidden mid-animation | rAF loop pauses; resumes on tab visible |

---

## 7. Implementation Notes for Developers

### Backend Developer

1. **Migration order**: Add `themeSlug` to `User` first (simple nullable string field, no enum constraint in DB — validation is code-level). Then add `StickerPack`, `Sticker` models. Then add `STICKER` to `MessageType` enum and `stickerId` to `Message`.
2. **`sendSticker` resolver**: Check participant membership using the same pattern as `sendMessage` in `conversations.ts`. Fetch sticker with `include: { pack: true }`. Reject if `!sticker` or `!sticker.pack.isActive`.
3. **`stickerPacks` resolver**: `prisma.stickerPack.findMany({ where: { isActive: true }, orderBy: { sortOrder: "asc" }, include: { stickers: { orderBy: { sortOrder: "asc" } } } })`.
4. **`updateUserTheme` resolver**: Validate `VALID_THEME_SLUGS.has(themeSlug)` before DB write. Use `throw new GraphQLError("...", { extensions: { code: "BAD_USER_INPUT" } })`.
5. **Socket.io**: `sendSticker` must broadcast `message:new` with the same payload shape as `sendMessage`, so existing frontend Socket.io listeners continue to work without modification.

### Frontend Developer

1. **`ThemeProvider`**: Read `initialTheme` prop (from `me` query) but also check `new URLSearchParams(window.location.search).get("theme")` at mount. URL param wins. Apply `document.documentElement.setAttribute("data-theme", resolvedTheme)`. On unmount, reset to `"frost"`.
2. **`ThemeSlot`**: Accept a `name` prop and a `themes` config (or consume from ThemeContext). Render `children` only if `activeTheme.slots.includes(name)` is true.
3. **`ParticleSystem`**: First check `window.matchMedia("(prefers-reduced-motion: reduce)").matches` — if true, return `null` (no canvas). Subscribe to `document.addEventListener("visibilitychange", ...)` to pause/resume the rAF loop. The canvas element must have `style={{ position: "absolute", pointerEvents: "none" }}`.
4. **`MessageBubble` STICKER branch**: When `message.messageType === "STICKER"`, render `<img src={message.sticker.url} alt={message.sticker.name} />`. Do not render a full-screen overlay trigger (no `onClick` that opens a modal). Omit the Copy action from the context menu when `message.content` is null.
5. **Shared type updates** (`/shared/types/`): Add `STICKER` to `MessageType` union. Add `sticker?: StickerInfo | null` to `Message` interface. Add `themeSlug?: string | null` to `User` interface.

---

## 8. File Inventory Expected After Implementation

### Backend

| File | Change |
|------|--------|
| `backend/prisma/schema.prisma` | Add `StickerPack`, `Sticker` models; add `STICKER` enum value; add `stickerId` to `Message`; add `themeSlug` to `User` |
| `backend/prisma/migrations/<timestamp>_feature_1_4_2/migration.sql` | Generated migration |
| `backend/src/graphql/schema.ts` | Add `StickerPack`, `Sticker` types; `stickerPacks` query; `sendSticker` + `updateUserTheme` mutations; `themeSlug` on User; `sticker` on Message |
| `backend/src/graphql/resolvers/stickers.ts` | New resolver file: `stickerPacks`, `sendSticker` |
| `backend/src/graphql/resolvers/user.ts` | Add `updateUserTheme` mutation; add `themeSlug` to User type resolver |
| `backend/src/graphql/resolvers/index.ts` | Export `stickersResolvers` |
| `backend/tests/integration/stickers-and-themes.spec.ts` | New test file (this document) |

### Frontend (Web)

| File | Change |
|------|--------|
| `frontend/src/components/chats/StickerPickerButton.tsx` | New component |
| `frontend/src/components/chats/MessageBubble.tsx` | Add STICKER render branch |
| `frontend/src/components/theme/ThemeProvider.tsx` | New component |
| `frontend/src/components/theme/ThemeSlot.tsx` | New component |
| `frontend/src/components/theme/ThemeSelector.tsx` | New component |
| `frontend/src/components/theme/ParticleSystem.tsx` | New component |
| `frontend/src/types/conversations.ts` | Add `STICKER` to MessageType, add `sticker` field |
| `shared/types/user.ts` (or equivalent) | Add `themeSlug` to User |
| `frontend/tests/chats/sticker-picker-button.spec.tsx` | New test file |
| `frontend/tests/chats/message-bubble-sticker.spec.tsx` | New test file |
| `frontend/tests/integration/theme-provider.spec.tsx` | New test file |
| `frontend/tests/integration/theme-selector.spec.tsx` | New test file |
| `frontend/tests/unit/particle-system.spec.tsx` | New test file |
