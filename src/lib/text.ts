/**
 * Normalizes text so Arabic search is forgiving.
 * "أحمد" and "احمد", "مدرسة" and "مدرسه", or text with diacritics all become comparable.
 * Use it on BOTH the stored text and the user's query before comparing.
 */
export function normalizeSearchText(input: string): string {
    return input
        .normalize("NFKC")
        .replace(/[\u064B-\u065F\u0670]/g, "") // Arabic diacritics (tashkeel)
        .replace(/\u0640/g, "") // Tatweel (elongation)
        .replace(/[\u0623\u0625\u0622\u0671]/g, "\u0627") // Alef variants -> plain alef
        .replace(/\u0649/g, "\u064A") // Alef maqsura -> ya
        .replace(/\u0629/g, "\u0647") // Ta marbuta -> ha
        .replace(/\u0624/g, "\u0648") // Hamza on waw -> waw
        .replace(/\u0626/g, "\u064A") // Hamza on ya -> ya
        .replace(/[\u0660-\u0669]/g, (digit) => String(digit.charCodeAt(0) - 0x0660)) // Arabic-Indic digits
        .replace(/[\u06F0-\u06F9]/g, (digit) => String(digit.charCodeAt(0) - 0x06f0)) // Persian digits
        .toLowerCase()
        .replace(/\s+/g, " ")
        .trim();
}

/** Arabic-Indic (٠١٢٣) and Persian (۰۱۲۳) digits -> ASCII digits. */
export function normalizeDigits(input: string): string {
    return input
        .replace(/[\u0660-\u0669]/g, (digit) => String(digit.charCodeAt(0) - 0x0660))
        .replace(/[\u06F0-\u06F9]/g, (digit) => String(digit.charCodeAt(0) - 0x06f0));
}
