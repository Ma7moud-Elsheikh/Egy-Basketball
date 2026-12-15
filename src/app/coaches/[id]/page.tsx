import type { Metadata } from "next";
import Link from "next/link";
import { Suspense } from "react";
import {
    CoachProfileContent,
    CoachProfileSkeleton,
} from "@/components/coaches/coach-profile-content";
import { CoachStructuredData } from "@/components/seo/page-structured-data";
import { ArrowLeftIcon } from "@/components/ui/icons";
import { getCoachProfile } from "@/lib/data";
import { coachRoleLabels } from "@/lib/labels";
import { routes } from "@/lib/routes";
import { buildMetadata, notFoundMetadata } from "@/lib/seo";

export async function generateMetadata({
    params,
}: {
    params: Promise<{ id: string }>;
}): Promise<Metadata> {
    const { id } = await params;

    const profile = await getCoachProfile(id);
    if (!profile) return notFoundMetadata();

    // Assignments are sorted with the newest season first
    const [latest] = profile.assignments;

    return buildMetadata({
        title: profile.fullName,
        description: `${profile.fullName}، ${coachRoleLabels[latest.role]} في ${latest.team.name}.`,
        path: routes.coach(profile.personId),
    });
}

// The route params are passed down as a promise and read inside <Suspense>,
// so the back link below can be prerendered while the coach streams in.
export default function CoachPage({ params }: { params: Promise<{ id: string }> }) {
    return (
        <main className="mx-auto max-w-4xl px-4 py-8 sm:px-6 lg:px-8">
            <Link
                href={routes.coaches}
                className="mb-6 inline-flex min-h-11 items-center gap-1.5 text-sm font-medium text-ink-muted transition-colors hover:text-brand"
            >
                {/* The "forward" arrow turned around points back in a right-to-left layout */}
                <ArrowLeftIcon className="size-4 rotate-180" />
                العودة إلى المدربين
            </Link>

            <Suspense fallback={<CoachProfileSkeleton />}>
                <CoachProfileContent params={params} />
            </Suspense>

            <Suspense fallback={null}>
                <CoachStructuredData params={params} />
            </Suspense>
        </main>
    );
}
