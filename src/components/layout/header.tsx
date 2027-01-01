import { Suspense } from "react";
import { filterNavByAvailability, footerNav, headerNav, moreNav } from "@/config/navigation";
import { getDataAvailability } from "@/lib/data";
import { Logo } from "./logo";
import { MainNav } from "./main-nav";

// Sticky glass header with the logo, the main navigation and the search button.
// The account icon from the design is added later, when authentication exists.
export async function Header() {
    const availability = await getDataAvailability();
    const items = filterNavByAvailability(headerNav, availability);
    const moreItems = filterNavByAvailability(moreNav, availability);
    const mobileItems = filterNavByAvailability(footerNav, availability);

    return (
        <header className="glass-strong sticky top-0 z-50">
            <div className="mx-auto flex h-16 max-w-7xl items-center gap-2 px-3 min-[400px]:gap-4 min-[400px]:px-4 sm:px-6 lg:h-20 lg:px-6 xl:gap-5">
                <Logo priority />
                {/* The navigation reads the current path, so it sits in its own Suspense boundary */}
                <Suspense fallback={null}>
                    <MainNav items={items} moreItems={moreItems} mobileItems={mobileItems} />
                </Suspense>
            </div>
        </header>
    );
}
