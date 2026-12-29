import { DEFAULT_GROUP_RITUAL_LABELS, resolveRitualLabels } from "@shared/chat/ritualLabels"
import { RITUAL_TEXTS } from "@shared/chat/rituals"
import { describe, expect, it } from "vitest"

describe("ritual labels", () => {
    it("uses the group wording even when only one side has it", () => {
        const labels = resolveRitualLabels([], true)
        expect(labels.APOLOGY?.labelOther("Bob")).toBe("Bob 道歉了")
        expect(labels.APOLOGY?.labelOwn).toBe("你道歉了")
    })

    it("keeps the direct wording outside groups", () => {
        expect(resolveRitualLabels([], false).APOLOGY?.labelOther("Bob")).toBe("Bob 說對不起")
    })

    it("has a group label for every ritual, so settings are never blank", () => {
        for (const { id } of RITUAL_TEXTS) {
            expect(DEFAULT_GROUP_RITUAL_LABELS[id]?.labelOwn).toBeTruthy()
            expect(DEFAULT_GROUP_RITUAL_LABELS[id]?.labelOther("Bob")).toContain("Bob")
        }
    })

    it("prefers labels set by the user", () => {
        const custom = { ritualType: "APOLOGY", labelOwn: "sorry", labelOther: "{name}: sorry" }
        expect(resolveRitualLabels([custom], true).APOLOGY?.labelOther("Bob")).toBe("Bob: sorry")
    })
})
