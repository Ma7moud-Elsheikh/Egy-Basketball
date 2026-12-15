import type { JsonLdObject } from "@/lib/structured-data";

type JsonLdProps = {
    /** One object, or several objects that are combined into a single graph. */
    data: JsonLdObject | readonly (JsonLdObject | null)[];
};

// Renders structured data (JSON-LD) for search engines.
// The text is escaped so that content coming from the backend can never close the <script> tag.
export function JsonLd({ data }: JsonLdProps) {
    const payload = Array.isArray(data)
        ? { "@context": "https://schema.org", "@graph": data.filter(Boolean) }
        : { "@context": "https://schema.org", ...data };

    const json = JSON.stringify(payload).replace(/</g, "\\u003c");

    return <script type="application/ld+json" dangerouslySetInnerHTML={{ __html: json }} />;
}
