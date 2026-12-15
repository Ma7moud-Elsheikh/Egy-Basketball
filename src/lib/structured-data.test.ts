import { describe, expect, it, vi } from "vitest";
import { getArticleBySlug, getMatchById } from "@/lib/data";
import { articleJsonLd, matchJsonLd } from "./structured-data";

// The clock is replaced with a fixed moment, because the data layer needs the Next.js runtime.
vi.mock("@/lib/time", async () => {
    const actual = await import("@/lib/cairo-time");
    return { ...actual, getNow: async () => new Date("2026-11-02T10:00:00Z") };
});

describe("matchJsonLd", () => {
    it("describes a match with its venue and coordinates", async () => {
        const match = await getMatchById("match-01");
        if (!match) throw new Error("Fixture match-01 was not found");

        const data = matchJsonLd(match);
        expect(data["@type"]).toBe("SportsEvent");
        expect(data.eventStatus).toBe("https://schema.org/EventScheduled");
        expect(data.location).toMatchObject({ "@type": "SportsActivityLocation" });
        expect(data.location).toHaveProperty("geo");
    });

    it("does not invent a location for a match without a venue", async () => {
        const match = await getMatchById("match-12");
        if (!match) throw new Error("Fixture match-12 was not found");

        expect(matchJsonLd(match)).not.toHaveProperty("location");
    });

    it("maps postponed and cancelled matches to the right event status", async () => {
        const postponed = await getMatchById("match-09");
        const cancelled = await getMatchById("match-10");
        if (!postponed || !cancelled) throw new Error("Fixture matches were not found");

        expect(matchJsonLd(postponed).eventStatus).toBe("https://schema.org/EventPostponed");
        expect(matchJsonLd(cancelled).eventStatus).toBe("https://schema.org/EventCancelled");
    });

    it("never describes people (many players are minors)", async () => {
        const match = await getMatchById("match-01");
        if (!match) throw new Error("Fixture match-01 was not found");

        expect(JSON.stringify(matchJsonLd(match))).not.toContain('"Person"');
    });
});

describe("articleJsonLd", () => {
    it("describes an article written on the platform", async () => {
        const article = await getArticleBySlug("test-news-1");
        if (!article) throw new Error("Fixture article test-news-1 was not found");

        expect(articleJsonLd(article)).toMatchObject({ "@type": "NewsArticle" });
    });

    it("returns nothing for an article from another website", async () => {
        const article = await getArticleBySlug("test-news-2");
        if (!article) throw new Error("Fixture article test-news-2 was not found");

        expect(articleJsonLd(article)).toBeNull();
    });
});
