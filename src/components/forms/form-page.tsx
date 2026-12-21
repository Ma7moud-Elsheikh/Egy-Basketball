import { RegistrationForm } from "./registration-form";
import type { RegistrationFormDef } from "@/lib/forms";

// Shared shell for every registration page: title, honest description of
// what happens with the data, then the form itself.
export function FormPage({ def }: { def: RegistrationFormDef }) {
    return (
        <main className="mx-auto max-w-3xl px-4 py-8 sm:px-6 lg:px-8">
            <h1 className="font-display text-4xl sm:text-5xl">{def.title}</h1>
            <p className="mt-3 max-w-2xl leading-8 text-ink-muted">{def.description}</p>
            <div className="mt-8">
                <RegistrationForm def={def} />
            </div>
        </main>
    );
}
