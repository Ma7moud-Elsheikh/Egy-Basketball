import type { Metadata } from "next";
import { FormPage } from "@/components/forms/form-page";
import { directoryForm } from "@/lib/forms";
import { routes } from "@/lib/routes";
import { buildMetadata } from "@/lib/seo";

export const metadata: Metadata = buildMetadata({
    title: "سجّل نفسك في الدليل",
    description: "تسجيل المدربين والحكام والإداريين والأندية والأكاديميات والملاعب في الدليل، بعد المراجعة.",
    path: routes.register,
    // Per-visitor / form page: never indexed (Stage 4), matching its sitemap exclusion.
    noIndex: true,
});

export default function Page() {
    return <FormPage def={directoryForm} />;
}
