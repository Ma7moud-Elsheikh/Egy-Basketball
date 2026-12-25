import { Suspense } from "react";
import { StatsPageView } from "@/components/stats/stats-page-view";

export function generateStaticParams() {
    return [{ slug: "u14-cairo-finals" }];
}

async function View({ params }: { params: Promise<{ slug: string }> }) {
    const { slug } = await params;
    return <StatsPageView slug={slug} />;
}

export default function StatsSlugPage({
    params,
}: {
    params: Promise<{ slug: string }>;
}) {
    return (
        <Suspense fallback={null}>
            <View params={params} />
        </Suspense>
    );
}
