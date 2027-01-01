import { Suspense } from "react";
import { artworkForSeed } from "@/components/ui/entity-artwork";
import { PageBanner } from "@/components/ui/page-banner";
import { RegistrationForm } from "./registration-form";
import type { RegistrationFormDef } from "@/lib/forms";
import { getPublicBannerOverrides } from "@/lib/server/content";
import { bannerSlotByKey } from "@/lib/banner-slots";

// Shared shell for every registration page: title, honest description of
// what happens with the data, then the form itself. The header image is
// the dashboard banner override for this form's service slot
// (def.bannerKey, from lib/banner-slots.ts) when one is saved, else
// the built-in artwork — the same image the home service card shows.
async function FormPageContent({ def }: { def: RegistrationFormDef }) {
    const overrides = await getPublicBannerOverrides();
    return (
        <main className="mx-auto max-w-3xl px-4 py-8 sm:px-6 lg:px-8">
            <PageBanner
                image={
                    overrides[def.bannerKey] ??
                    bannerSlotByKey(def.bannerKey)?.defaultImage ??
                    artworkForSeed(def.title)
                }
                title={def.title}
                description={def.description}
            />
            <div className="mt-8">
                <RegistrationForm def={def} />
            </div>
        </main>
    );
}

export function FormPage({ def }: { def: RegistrationFormDef }) {
    return (
        <Suspense fallback={<main className="mx-auto max-w-3xl px-4 py-8" />}>
            <FormPageContent def={def} />
        </Suspense>
    );
}
