import type { Metadata } from "next";
import { FormPage } from "@/components/forms/form-page";
import { returnToBasketForm } from "@/lib/forms";
import { routes } from "@/lib/routes";
import { buildMetadata } from "@/lib/seo";

export const metadata: Metadata = buildMetadata({
    title: "ارجع للباسكت",
    description: "سجّل للعب المجتمعي والعودة إلى كرة السلة في منطقتك.",
    path: routes.returnToBasket,
    // Per-visitor / form page: never indexed (Stage 4), matching its sitemap exclusion.
    noIndex: true,
});

export default function Page() {
    return <FormPage def={returnToBasketForm} />;
}
