import type { Metadata } from "next";
import { FormPage } from "@/components/forms/form-page";
import { venueForm } from "@/lib/forms";
import { routes } from "@/lib/routes";
import { buildMetadata } from "@/lib/seo";

export const metadata: Metadata = buildMetadata({
    title: "سجّل ملعبك أو أكاديميتك",
    description: "أضف ملعبك أو أكاديميتك إلى دليل Egy Basketball، بعد المراجعة.",
    path: routes.registerVenue,
    // Per-visitor / form page: never indexed (Stage 4), matching its sitemap exclusion.
    noIndex: true,
});

export default function Page() {
    return <FormPage def={venueForm} />;
}
