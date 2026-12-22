import { artworkForSeed } from "@/components/ui/entity-artwork";
import { PageBanner } from "@/components/ui/page-banner";
import { RegistrationForm } from "./registration-form";
import type { RegistrationFormDef } from "@/lib/forms";

// Shared shell for every registration page: title, honest description of
// what happens with the data, then the form itself.
export function FormPage({ def }: { def: RegistrationFormDef }) {
    return (
        <main className="mx-auto max-w-3xl px-4 py-8 sm:px-6 lg:px-8">
            <PageBanner
                image={artworkForSeed(def.title)}
                title={def.title}
                description={def.description}
            />
            <div className="mt-8">
                <RegistrationForm def={def} />
            </div>
        </main>
    );
}
