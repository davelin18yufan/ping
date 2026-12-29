/**
 * Names and labels of every ritual, shared by web and mobile.
 * Icons, colors and animations live in each app.
 */

import type { RitualTypeId } from "./types"

export interface RitualText {
    /** Backend MessageType string */
    readonly id: "SONIC_PING" | RitualTypeId
    /** Chinese display name (used in picker and settings) */
    readonly zh: string
    /** Conversation list preview label, e.g. "[Apology]" */
    readonly previewLabel: string
    /** Default in-chat event label when the current user sent it */
    readonly labelOwn: string
    /** Default in-chat event label when someone else sent it */
    readonly labelOther: (name: string) => string
    /** Group conversation override for labelOwn (omit = use labelOwn) */
    readonly groupLabelOwn?: string
    /** Group conversation override for labelOther (omit = use labelOther) */
    readonly groupLabelOther?: (name: string) => string
}

export const RITUAL_TEXTS: readonly RitualText[] = [
    {
        id: "SONIC_PING",
        zh: "Sonic Ping",
        previewLabel: "[Sonic Ping]",
        labelOwn: "You sent a Sonic Ping",
        labelOther: (n) => `${n} sent a Sonic Ping`,
    },
    {
        id: "APOLOGY",
        zh: "道歉",
        previewLabel: "[Apology]",
        labelOwn: "你道歉了",
        labelOther: (n) => `${n} 說對不起`,
        groupLabelOther: (n) => `${n} 道歉了`,
    },
    {
        id: "CELEBRATE",
        zh: "恭喜",
        previewLabel: "[Celebrate]",
        labelOwn: "你恭喜了對方",
        labelOther: (n) => `${n} 恭喜你`,
        groupLabelOwn: "你恭喜大家",
        groupLabelOther: (n) => `${n} 說恭喜`,
    },
    {
        id: "TAUNT",
        zh: "嗆聲",
        previewLabel: "[Taunt]",
        labelOwn: "你嗆了對方",
        labelOther: (n) => `${n} 嗆了你`,
        groupLabelOwn: "你嗆聲了",
        groupLabelOther: (n) => `${n} 嗆聲了`,
    },
    {
        id: "LONGING",
        zh: "思念",
        previewLabel: "[Miss you]",
        labelOwn: "你想對方了",
        labelOther: (n) => `${n} 想你了`,
        groupLabelOwn: "你想大家了",
        groupLabelOther: (n) => `${n} 想大家了`,
    },
    {
        id: "QUESTION",
        zh: "疑問",
        previewLabel: "[Hey?]",
        labelOwn: "你問: 幹嘛？",
        labelOther: (n) => `${n} 問: 幹嘛？`,
        groupLabelOwn: "你問了",
        groupLabelOther: (n) => `${n} 問了`,
    },
    {
        id: "REJECTION",
        zh: "拒絕",
        previewLabel: "[Rejected]",
        labelOwn: "你拒絕了",
        labelOther: (n) => `${n} 拒絕了`,
        groupLabelOwn: "你拒絕了",
        groupLabelOther: (n) => `${n} 拒絕了`,
    },
]

/** O(1) map from ritual id → Chinese name */
export const RITUAL_ZH_MAP = new Map<string, string>(RITUAL_TEXTS.map((r) => [r.id, r.zh]))

/** Type-guard: is this a ritual the user can pick? SONIC_PING has its own button. */
export function isRitualForm(id: string): id is RitualTypeId {
    return id !== "SONIC_PING" && RITUAL_ZH_MAP.has(id)
}
