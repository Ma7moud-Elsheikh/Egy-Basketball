import { Stagger } from "@/components/motion/stagger";
import { Button } from "@/components/ui/button";
import { CardSkeleton, EmptyState, Skeleton } from "@/components/ui/states";
import { getCompetitionDetails, getCompetitions } from "@/lib/data";
import { genderLabels } from "@/lib/labels";
import { firstParam, type SearchParams } from "@/lib/params";
import { routes } from "@/lib/routes";
import { GENDERS, type CompetitionDetails } from "@/types";
import { CompetitionCard } from "./competition-card";
import { CompetitionsFilters } from "./competitions-filters";

const byLabel = (a: { label: string }, b: { label: string }): number =>
    a.label.localeCompare(b.label, "ar", { numeric: true });

// Content of the competitions page. It reads the URL, so the page wraps it in <Suspense>.
export async function CompetitionsView({ searchParams }: { searchParams: Promise<SearchParams> }) {
    const params = await searchParams;

    // The gender comes from the URL, so it is checked against the allowed values
    const gender = GENDERS.find((item) => item === firstParam(params.gender));
    const age = firstParam(params.age);
    const governorate = firstParam(params.governorate);

    const [everything, filtered] = await Promise.all([
        getCompetitions(),
        getCompetitions({ gender, ageGroupCode: age, governorateId: governorate }),
    ]);

    const detailsList = (
        await Promise.all(filtered.map((competition) => getCompetitionDetails(competition.slug)))
    ).filter((item): item is CompetitionDetails => item !== null);

    // Filter options come from ALL competitions, so they do not disappear after filtering
    const genders = [...new Set(everything.map((item) => item.gender))].map((value) => ({
        value,
        label: genderLabels[value],
    }));
    const ages = [
        ...new Map(
            everything.flatMap((item) =>
                item.ageGroup ? [[item.ageGroup.code, item.ageGroup.label] as const] : [],
            ),
        ).entries(),
    ]
        .map(([value, label]) => ({ value, label }))
        .sort(byLabel);
    const governorates = [
        ...new Map(
            everything.flatMap((item) =>
                item.governorate ? [[item.governorate.id, item.governorate.name] as const] : [],
            ),
        ).entries(),
    ]
        .map(([value, label]) => ({ value, label }))
        .sort(byLabel);

    const hasFilters = Boolean(gender || age || governorate);

    return (
        <>
            <CompetitionsFilters
                // A new key resets the selects after every navigation
                key={`${gender ?? ""}|${age ?? ""}|${governorate ?? ""}`}
                gender={gender}
                age={age}
                governorate={governorate}
                genders={genders}
                ages={ages}
                governorates={governorates}
            />

            {detailsList.length === 0 ? (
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
