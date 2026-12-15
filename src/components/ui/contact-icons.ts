import type { ComponentType } from "react";
import { ChatIcon, MailIcon, PhoneIcon } from "@/components/ui/icons";

// The icon of each contact method, shared by the footer and the contact page.
export const contactIcons: Record<"email" | "phone" | "whatsapp", ComponentType<{ className?: string }>> = {
    email: MailIcon,
    phone: PhoneIcon,
    whatsapp: ChatIcon,
};
