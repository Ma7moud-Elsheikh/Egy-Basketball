import { siteConfig } from "@/config/site";

export type ContactMethod = {
    id: "email" | "phone" | "whatsapp";
    label: string;
    /** The text shown to visitors. */
    value: string;
    /** The link that opens the mail app, the dialer or WhatsApp. */
    href: string;
};

const EMAIL_PATTERN = /^[^\s@]+@[^\s@]+\.[^\s@]+$/;
const PHONE_PATTERN = /^\+?[\d\s()-]{6,20}$/;

/**
 * The contact methods that are filled in `siteConfig.contact` AND look valid.
 * Empty or malformed values are skipped, so the site never shows a broken contact link.
 */
export function getContactMethods(): ContactMethod[] {
    const { email, phone, whatsapp } = siteConfig.contact;
    const methods: ContactMethod[] = [];

    if (email && EMAIL_PATTERN.test(email)) {
        methods.push({ id: "email", label: "البريد الإلكتروني", value: email, href: `mailto:${email}` });
    }
    if (phone && PHONE_PATTERN.test(phone)) {
        methods.push({
            id: "phone",
            label: "الهاتف",
            value: phone,
            href: `tel:${phone.replace(/[^\d+]/g, "")}`,
        });
    }
    if (whatsapp && PHONE_PATTERN.test(whatsapp)) {
        methods.push({
            id: "whatsapp",
            label: "واتساب",
            value: whatsapp,
            href: `https://wa.me/${whatsapp.replace(/\D/g, "")}`,
        });
    }

    return methods;
}
