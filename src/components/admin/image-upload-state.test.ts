import { describe, expect, it } from "vitest";

import {
    IMAGE_REPLACE_EFFECT,
    imageUploadButtonLabel,
    shouldCommitImageUrl,
} from "./image-upload-state";

// Phase 3: replacing a banner says so, and a pasted URL commits on
// blur/apply only — never per keystroke.
describe("image upload field state", () => {
    it("labels the button by whether an image already exists", () => {
        expect(imageUploadButtonLabel("", true)).toBe("رفع صورة من الجهاز");
        expect(imageUploadButtonLabel("https://example.com/a.webp", true)).toBe(
            "استبدال البانر الحالي",
        );
        expect(imageUploadButtonLabel("https://example.com/a.webp", false)).toBe(
            "استبدال الصورة",
        );
        expect(IMAGE_REPLACE_EFFECT).toContain("هتحل محل الحالية فورًا لكل الزوار");
    });

    it("commits the URL only when the draft actually changed", () => {
        expect(shouldCommitImageUrl("https://example.com/a.webp", "")).toBe(true);
        expect(
            shouldCommitImageUrl(
                "https://example.com/a.webp",
                "https://example.com/a.webp",
            ),
        ).toBe(false);
        expect(
            shouldCommitImageUrl(
                "  https://example.com/a.webp  ",
                "https://example.com/a.webp",
            ),
        ).toBe(false);
    });

    it("clearing the field never silently deletes a live banner", () => {
        expect(shouldCommitImageUrl("", "https://example.com/a.webp", true)).toBe(false);
        // Entity forms (unsaved until submit) may still clear freely.
        expect(shouldCommitImageUrl("", "https://example.com/a.webp", false)).toBe(true);
    });
});
