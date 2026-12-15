import type { Metadata } from "next";
import Link from "next/link";
import { Suspense } from "react";
import {
    PlayerProfileContent,
    PlayerProfileSkeleton,
} from "@/components/players/player-profile-content";
import { ArrowLeftIcon } from "@/components/ui/icons";
import { siteConfig } from "@/config/site";
import { getPlayerProfile } from "@/lib/data";
import { routes } from "@/lib/routes";
import { buildMetadata, notFoundMetadata } from "@/lib/seo";

// PRIVACY:
// - A hidden player gets exactly the same metadata as an unknown id (getPlayerProfile returns null for both).
// - Player pages stay out of search engines until the client approves indexing them.
export async function generateMetadata({
    params,
}: {
    params: Promise<{ id: string }>;
}): Promise<Metadata> {
    const { id } = await params;

    const profile = await getPlayerProfile(id);
    if (!profile) return notFoundMetadata();

    return buildMetadata({
        title: profile.fullName,
        description: `${profile.fullName}، لاعب في ${profile.entries[0].team.name}.`,
        path: routes.player(profile.personId),
        noIndex: !siteConfig.seo.indexPlayerPages,
    });
}

// The route params are passed down as a promise and read inside <Suspense>,
// so the back link below can be prerendered while the player streams in.
export default function PlayerPage({ params }: { params: Promise<{ id: string }> }) {
    return (
        <main className="mx-auto max-w-4xl px-4 py-8 sm:px-6 lg:px-8">
            <Link
                href={routes.players}
                className="mb-6 inline-flex min-h-11 items-center gap-1.5 text-sm font-medium text-ink-muted transition-colors hover:text-brand"
            >
                {/* The "forward" arrow turned around points back in a right-to-left layout */}
                <ArrowLeftIcon className="size-4 rotate-180" />
                العودة إلى اللاعبين
            </Link>

            <Suspense fallback={<PlayerProfileSkeleton />}>
                <PlayerProfileContent params={params} />
            </Suspense>
        </main>
    );
}
