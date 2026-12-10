import { describe, expect, it } from "vitest";
import { failureCodeLabel } from "@/features/settings/components/sections/CacheSection";
import { translate } from "@/lib/i18n/translations";

describe("a failure's code in the settings list", () => {
    const dutch = (label: Parameters<typeof translate>[1]) => translate("nl", label);

    it("is shown in words for the codes a person can act on", () => {
        expect(failureCodeLabel("INCONCLUSIVE", (l) => l)).toBe("Will be tried again");
        expect(failureCodeLabel("ACOUSTID_REJECTED", (l) => l)).toBe("Refused by AcoustID");
        expect(failureCodeLabel("DAMAGED", dutch)).toBe("Beschadigd bestand");
    });

    it("keeps a code it has no words for, and shows nothing for none", () => {
        expect(failureCodeLabel("HTTP_503", (l) => l)).toBe("HTTP_503");
        expect(failureCodeLabel(null, (l) => l)).toBe("");
    });
});
