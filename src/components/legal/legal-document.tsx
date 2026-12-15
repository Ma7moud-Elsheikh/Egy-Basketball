export type LegalSection = {
    title: string;
    paragraphs?: readonly string[];
    items?: readonly string[];
};

// Renders a legal text (privacy policy, terms): numbered sections with paragraphs and bullet lists.
export function LegalDocument({ sections }: { sections: readonly LegalSection[] }) {
    return (
        <div className="flex flex-col gap-8">
            {sections.map((section, index) => (
                <section key={section.title} aria-labelledby={`legal-${index + 1}`}>
                    <h2 id={`legal-${index + 1}`} className="text-xl font-bold">
                        <span className="font-score text-brand">{index + 1}.</span> {section.title}
                    </h2>

                    {section.paragraphs?.map((paragraph) => (
                        <p key={paragraph} className="mt-3 leading-8 text-ink-soft">
                            {paragraph}
                        </p>
                    ))}

                    {section.items ? (
                        <ul className="mt-3 flex list-disc flex-col gap-2 ps-6 leading-8 text-ink-soft marker:text-brand">
                            {section.items.map((item) => (
                                <li key={item}>{item}</li>
                            ))}
                        </ul>
                    ) : null}
                </section>
            ))}
        </div>
    );
}
