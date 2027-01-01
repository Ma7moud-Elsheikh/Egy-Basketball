// Pure state/labels for ImageUploadField (Phase 3, 2027-01-01).
//
// A banner slot holds ONE image: uploading replaces the current one
// and publishes immediately. The field used to say «رفع صورة» either
// way and saved the pasted URL on every keystroke, so a half-typed
// link replaced the live banner character by character. These helpers
// pin the honest wording and the commit rule: the URL applies only on
// blur / explicit apply, never while typing.

/**
 * Upload button label. `immediate` = the value persists the moment it
 * changes (banner overrides), as opposed to entity forms where the
 * field is unsaved until submit.
 */
export function imageUploadButtonLabel(value: string, immediate: boolean): string {
    if (!value) return "رفع صورة من الجهاز";
    return immediate ? "استبدال البانر الحالي" : "استبدال الصورة";
}

/** Effect line shown where a change publishes immediately. */
export const IMAGE_REPLACE_EFFECT =
    "الصورة الجديدة هتحل محل الحالية فورًا لكل الزوار، ومفيش نسخة تانية محفوظة من القديمة.";

/**
 * Whether the URL draft should be committed now: only when it actually
 * differs from the saved value (trimmed). Typing alone never commits.
 */
export function shouldCommitImageUrl(
    draft: string,
    value: string,
    immediate = false,
): boolean {
    if (draft.trim() === value.trim()) return false;
    // Clearing the field must not silently delete a live banner on
    // blur: removal there goes through the confirmed delete button.
    if (immediate && draft.trim() === "" && value.trim() !== "") return false;
    return true;
}
