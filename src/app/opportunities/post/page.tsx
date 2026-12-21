import type { Metadata } from "next";
import { FormPage } from "@/components/forms/form-page";
import { routes } from "@/lib/routes";
import { buildMetadata } from "@/lib/seo";
import { opportunityForm } from "@/lib/forms";

export const metadata: Metadata = buildMetadata({
    title: "انشر فرصة",
    description: "انشر اختبارات أو تجربة أداء أو وظيفة في كرة السلة، بعد المراجعة.",
    path: routes.postOpportunity,
});

export default function Page() {
    return <FormPage def={opportunityForm} />;
}
