import type { Metadata } from "next";
import { FormPage } from "@/components/forms/form-page";
import { opportunityForm } from "@/lib/forms";
import { routes } from "@/lib/routes";
import { buildMetadata } from "@/lib/seo";

export const metadata: Metadata = buildMetadata({
    title: "انشر فرصة",
    description: "انشر اختبارات أو تجربة أداء أو وظيفة في كرة السلة، بعد المراجعة.",
    path: routes.postOpportunity,
    // Per-visitor / form page: never indexed (Stage 4), matching its sitemap exclusion.
    noIndex: true,
});

export default function Page() {
    return <FormPage def={opportunityForm} />;
}
