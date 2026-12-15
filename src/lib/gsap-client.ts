// Registers GSAP plugins once and re-exports GSAP tools.
// Import this file ONLY from Client Components (files that start with "use client").

import { useGSAP } from "@gsap/react";
import { gsap } from "gsap";
import { ScrollTrigger } from "gsap/ScrollTrigger";

gsap.registerPlugin(useGSAP, ScrollTrigger);

export { gsap, ScrollTrigger, useGSAP };
