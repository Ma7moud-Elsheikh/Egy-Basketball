import Link from "next/link";
import { Card } from "@/components/ui/card";
import { EntityArtwork } from "@/components/ui/entity-artwork";
import { BannerOverride } from "@/components/ui/banner-override";
import { TeamLogo } from "@/components/ui/team-logo";
import { SectionHeading } from "@/components/ui/section-heading";
import { EmptyState } from "@/components/ui/states";
import { zoneBannerKey } from "@/lib/banner-slots";
import { zoneBannerByGovernorateName } from "@/lib/cinematic-banners";
import { getClubRegions, getCompetitions, getZones } from "@/lib/data";
import { generatedZoneImageBySlug } from "@/lib/data/generated-image-map";
import { getCompetitionFactLabels } from "@/lib/labels";
import { routes } from "@/lib/routes";
import type { CompetitionView } from "@/types";

function CompetitionLinks({ competitions }: { competitions: readonly CompetitionView[] }) {
    return (
        <ul className="mt-3 flex flex-col gap-1">
            {competitions.map((competition) => (
                <li key={competition.id}>
                    <Link
                        href={routes.competition(competition.slug)}
                        className="flex min-h-11 flex-wrap items-center gap-x-3 gap-y-1 rounded-chip px-3 py-2 transition-colors hover:bg-white/10"
                    >
                        <TeamLogo team={competition} className="size-9" />
                        <span className="font-medium">{competition.name}</span>
                        <span className="text-sm text-ink-muted">
                            {getCompetitionFactLabels(competition).join(" · ")}
                        </span>
                    </Link>
                </li>
            ))}
        </ul>
    );
}

// Zones (المناطق): regional competitions grouped by governorate, derived
// from the imported data only. Zone officials/contacts and venues are not
// shown because that data has not been supplied yet (see docs/GAP_VS_CLIENT.md).
export async function ZonesView() {
    const [zones, international, distribution] = await Promise.all([
        getZones(),
        getCompetitions({ scope: "international" }),
        // Same de-duplicated displayed-clubs list as the clubs page, so
        // the distribution below sums exactly to the displayed total.
        getClubRegions(),
    ]);

    return (
        <div className="mt-8 flex flex-col gap-12">
            {zones.length === 0 ? (
                <EmptyState
                    title="لا توجد مناطق لعرضها حالياً"
                    description="ستظهر هنا بطولات المناطق فور توفر بياناتها."
                />
            ) : (
                <section aria-labelledby="zones-title">
                    <SectionHeading id="zones-title" title="بطولات المناطق" />
                    {distribution.total > 0 ? (
                        <div className="mt-2">
                            <p className="text-sm text-ink-muted">
                                إجمالي الأندية المعروضة {distribution.total} نادٍ، موزعة حسب المنطقة
                                كما تظهر على بطاقة النادي
                                {distribution.unknownCount > 0
                                    ? `، منها ${distribution.unknownCount} غير محدد المنطقة لسه في المصدر`
                                    : ""}
                                . مجموع التوزيع = الإجمالي.
                            </p>
                            <ul className="mt-2 flex flex-wrap gap-2 text-sm">
                                {distribution.regions.map((region) => (
                                    <li
                                        key={region.label}
                                        className="rounded-chip bg-white/10 px-3 py-1"
                                    >
                                        {region.label} ({region.count})
                                    </li>
                                ))}
                                {distribution.unknownCount > 0 ? (
                                    <li className="rounded-chip bg-white/10 px-3 py-1">
                                        غير محدد ({distribution.unknownCount})
                                    </li>
                                ) : null}
                            </ul>
                        </div>
                    ) : null}
                    <div className="mt-4 grid gap-4 lg:grid-cols-2">
                        {zones.map((zone) => (
                            <Card key={zone.governorate.id} variant="solid" className="p-5">
                                <BannerOverride
                                    overrideKey={zoneBannerKey(zone.governorate.slug)}
                                    className="mb-4 h-36 w-full rounded-card"
                                >
                                    <EntityArtwork
                                        seed={zone.governorate.name}
                                        src={
                                            zoneBannerByGovernorateName[zone.governorate.name] ??
                                            generatedZoneImageBySlug[zone.governorate.slug]
                                        }
                                        label={zone.governorate.name}
                                        className="mb-4 h-36 w-full"
                                        sizes="(min-width: 1024px) 600px, 100vw"
                                    />
                                </BannerOverride>
                                <div className="flex flex-wrap items-baseline justify-between gap-2">
                                    <h3 className="text-xl font-bold">{zone.governorate.name}</h3>
                                    <p className="text-sm text-ink-muted">
                                        {zone.competitions.length > 0
                                            ? `${zone.competitions.length} بطولة منطقة`
                                            : "بطولات المنطقة قيد التسجيل"}
                                        {zone.clubsCount > 0
                                            ? ` · ${zone.clubsCount} نادٍ مسجل`
                                            : ""}
                                    </p>
                                </div>
                                {zone.competitions.length > 0 ? (
                                    <CompetitionLinks competitions={zone.competitions} />
                                ) : (
                                    <p className="mt-3 text-sm leading-7 text-ink-muted">
                                        أندية المنطقة مسجلة عندنا، وبطولاتها هتظهر هنا أول ما تتسجل
                                        في الداش بورد.
                                    </p>
                                )}
                                {zone.clubsCount > 0 ? (
                                    <Link
                                        href={`${routes.clubs}?governorate=${encodeURIComponent(zone.governorate.id)}`}
                                        className="mt-3 inline-flex min-h-11 items-center rounded-chip bg-white/10 px-4 text-sm font-medium transition-colors hover:bg-white/15"
                                    >
                                        أندية {zone.governorate.name}
                                    </Link>
                                ) : null}
                            </Card>
                        ))}
                    </div>
                </section>
            )}

            {international.length > 0 ? (
                <section aria-labelledby="international-title">
                    <SectionHeading id="international-title" title="بطولات دولية و3×3" />
                    <Card variant="solid" className="mt-4 p-5">
                        <CompetitionLinks competitions={international} />
                    </Card>
                </section>
            ) : null}
        </div>
    );
}
