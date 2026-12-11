import { Page, type HasHead, type HeadDefinition } from "@midasjs/core";
import { Plan } from "./plan.js";

@Page({ view: "./pricing.page.html" })
export class PricingPage implements HasHead {
  readonly plans: readonly Plan[] = [
    new Plan("starter", "Starter", null, ["Static pages", "Sitemap"]),
    new Plan("pro", "Pro", 12, ["Everything in Starter", "Islands", "Priority support"]),
  ];

  head(): HeadDefinition {
    return {
      title: "Pricing | Midas Basics",
      description: "Plans for the Midas Basics example, rendered as a static page with a sign-up island.",
      canonical: "/pricing",
      structuredData: {
        "@context": "https://schema.org",
        "@type": "Product",
        name: "Midas Basics",
        offers: this.plans.map((plan) => ({ "@type": "Offer", name: plan.name, price: plan.monthly ?? 0, priceCurrency: "USD" })),
      },
    };
  }
}
