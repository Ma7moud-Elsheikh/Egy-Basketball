// Public-text sanitization (Stage 3 data integrity, 2026-12-31).
//
// Free-text fields that get published (an approved opportunity's title
// and description) must never carry a phone number or email address to
// the public page, whatever the submitter typed into the description.
// The dashboard keeps the original for review; only the public
// projection is sanitized, and the dashboard warns when a description
// contains contact details so the reviewer sees what will be removed.
//
// Pure module: used by the server public read and the dashboard UI.

import { normalizeDigits } from "./text";

export const REDACTED = "[بيانات تواصل محذوفة]";

// Egyptian mobile in its written forms: 01xxxxxxxxx, +20/0020 prefix,
// spaces/dashes/dots between digit groups, Arabic-Indic digits (after
// normalization). Also any long digit run (10+ digits) that reads as a
// phone number even without the Egyptian prefix.
const PHONE_PATTERN =
    /(?:\+?20|0020)?[\s.-]?0?1[0125](?:[\s.-]?\d){8}\b|\b\d(?:[\s.-]?\d){9,14}\b/g;
const EMAIL_PATTERN = /[^\s@]+@[^\s@]+\.[^\s@]+/g;
// wa.me / whatsapp links embed the number in the URL.
const WHATSAPP_LINK_PATTERN = /(?:https?:\/\/)?(?:wa\.me|api\.whatsapp\.com\/send\?phone=)[^\s]*/gi;

export function containsContactDetails(text: string): boolean {
    const normalized = normalizeDigits(text);
    return (
        new RegExp(PHONE_PATTERN.source).test(normalized) ||
        new RegExp(EMAIL_PATTERN.source).test(normalized) ||
        new RegExp(WHATSAPP_LINK_PATTERN.source, "i").test(normalized)
    );
}

/** Removes phone numbers, emails and WhatsApp links from public text. */
export function sanitizePublicText(text: string): string {
    return normalizeDigits(text)
        .replace(WHATSAPP_LINK_PATTERN, REDACTED)
        .replace(EMAIL_PATTERN, REDACTED)
        .replace(PHONE_PATTERN, REDACTED)
        .replace(/[ \t]{2,}/g, " ")
        .trim();
}
