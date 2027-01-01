import { Stagger } from "@/components/motion/stagger";
import { Button } from "@/components/ui/button";
import { CardSkeleton, EmptyState, Skeleton } from "@/components/ui/states";
import { getCompetitionDetails, getCompetitions } from "@/lib/data";
import { PaginationNav } from "@/components/ui/pagination-nav";
import { firstParam, intParam, type SearchParams } from "@/lib/params";
import { routes } from "@/lib/routes";
import { GENDERS, type CompetitionDetails } from "@/types";
import { CompetitionCard } from "./competition-card";
import { CompetitionsFilters } from "./competitions-filters";

const byLabel = (a: { label: string }, b: { label: string }): number =>
    a.label.localeCompare(b.label, "ar", { numeric: true });

const PAGE_SIZE = 24;

// Content of the competitions page. It reads the URL, so the page wraps it in <Suspense>.
export async function CompetitionsView({ searchParams }: { searchParams: Promise<SearchParams> }) {
    const params = await searchParams;

    // The gender comes from the URL, so it is checked against the allowed values
    const query = firstParam(params.q);
    const gender = GENDERS.find((item) => item === firstParam(params.gender));
    const age = firstParam(params.age);
    const governorate = firstParam(params.governorate);
    const page = intParam(firstParam(params.page), 1, 1, 1000);

    const [everything, filtered] = await Promise.all([
        getCompetitions(),
        getCompetitions({ query, gender, ageGroupCode: age, governorateId: governorate }),
    ]);

    // One page of cards at a time (146 competitions in the imported data);
    // season details are loaded only for the visible page.
    const pageItems = filtered.slice((page - 1) * PAGE_SIZE, page * PAGE_SIZE);
    const hasNext = filtered.length > page * PAGE_SIZE;
    const detailsList = (
        await Promise.all(pageItems.map((competition) => getCompetitionDetails(competition.slug)))
    ).filter((item): item is CompetitionDetails => item !== null);

    const hrefForPage = (target: number): string => {
        const search = new URLSearchParams();
        if (query) search.set("q", query);
        if (gender) search.set("gender", gender);
        if (age) search.set("age", age);
        if (governorate) search.set("governorate", governorate);
        if (target > 1) search.set("page", String(target));
        const searchString = search.toString();
        return searchString ? `${routes.competitions}?${searchString}` : routes.competitions;
    };

    // Filter options come from ALL competitions, so they do not disappear after filtering
    const genders = [...new Set(everything.map((item) => item.gender))].map((value) => ({
        value,
        label: value === "male" ? "بنين / رجال" : "بنات / سيدات",
    }));
    const ages = [
        // «كبار»: competitions with no age group (senior), when the data has any
        ...(everything.some((item) => !item.ageGroup) ? [{ value: "senior", label: "كبار" }] : []),
        ...[
            ...new Map(
                everything.flatMap((item) =>
                    item.ageGroup ? [[item.ageGroup.code, item.ageGroup.label] as const] : [],
                ),
            ).entries(),
        ]
            .map(([value, label]) => ({ value, label }))
            .sort(byLabel),
    ];
    const governorates = [
        ...new Map(
            everything.flatMap((item) =>
                item.governorate ? [[item.governorate.id, item.governorate.name] as const] : [],
            ),
        ).entries(),
    ]
        .map(([value, label]) => ({ value, label }))
        .sort(byLabel);

    const hasFilters = Boolean(query || gender || age || governorate);

    return (
        <>
            <CompetitionsFilters
                // A new key resets the selects after every navigation
                key={`${query ?? ""}|${gender ?? ""}|${age ?? ""}|${governorate ?? ""}`}
                query={query}
                gender={gender}
                age={age}
                governorate={governorate}
                genders={genders}
                ages={ages}
                governorates={governorates}
            />

            {filtered.length === 0 ? (
                <EmptyState
                    className="mt-8"
                    title={hasFilters ? "لا توجد بطولات مطابقة" : "لا توجد بطولات حالياً"}
                    description={
                        hasFilters
                            ? "جرّب تغيير الفلاتر أو مسحها لعرض كل البطولات."
                            : "ستظهر البطولات هنا فور الإعلان عنها."
                    }
                    action={
                        hasFilters ? (
                            <Button href={routes.competitions} variant="secondary">
                                مسح الفلاتر
                            </Button>
                        ) : undefined
                    }
                />
            ) : (
                <Stagger className="mt-8 grid gap-4 md:grid-cols-2 lg:grid-cols-3">
                    {detailsList.map((details) => (
                        <CompetitionCard key={details.competition.id} details={details} />
                    ))}
                </Stagger>
            )}

            <PaginationNav
                page={page}
                totalPages={Math.ceil(filtered.length / PAGE_SIZE)}
                hasNext={hasNext}
                hrefForPage={hrefForPage}
                label="صفحات البطولات"
            />
        </>
    );
}

/** Loading placeholder with the same structure as the content above. */
export function CompetitionsSkeleton() {
    return (
        <div aria-hidden="true">
            <Skeleton className="mt-6 h-28 w-full" />
            <div className="mt-8 grid gap-4 md:grid-cols-2 lg:grid-cols-3">
                <CardSkeleton />
                <CardSkeleton />
                <CardSkeleton />
            </div>
        </div>
    );
}
