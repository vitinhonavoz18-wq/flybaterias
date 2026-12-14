import { site } from "@/config/site";
import { getFaq } from "@/config/faq";
import { enabledBrands } from "@/config/catalog";

/** Dados estruturados (LocalBusiness + FAQ) — apenas com informações confirmadas. */
export default function JsonLd() {
  const business: Record<string, unknown> = {
    "@context": "https://schema.org",
    "@type": "AutoPartsStore",
    "@id": `${site.url}/#empresa`,
    name: site.name,
    slogan: site.slogan,
    description: site.description,
    url: `${site.url}/`,
    logo: `${site.url}/brand/flybaterias-logo.png`,
    image: `${site.url}/og-image.jpg`,
    areaServed: [
      { "@type": "City", name: "Salvador", containedInPlace: { "@type": "State", name: "Bahia" } },
      { "@type": "AdministrativeArea", name: "Região Metropolitana de Salvador" },
      ...site.region.confirmedAreas.map((a) => ({ "@type": "Place", name: a })),
    ],
    knowsAbout: ["Baterias automotivas", "Entrega e instalação de baterias", "Troca de bateria automotiva no local", "Baterias EFB", "Baterias AGM", "Baterias Start-Stop"],
    brand: enabledBrands().map((b) => ({ "@type": "Brand", name: b.name })),
  };
  if (!site.contact.isPlaceholder) {
    business.telephone = site.contact.phone;
    business.contactPoint = {
      "@type": "ContactPoint",
      telephone: site.contact.phone,
      contactType: "sales",
      areaServed: "BR-BA",
      availableLanguage: "pt-BR",
      url: `https://wa.me/${site.contact.whatsapp}`,
    };
  }
  if (site.address) {
    business.address = {
      "@type": "PostalAddress",
      streetAddress: site.address.street,
      addressLocality: site.address.city,
      addressRegion: site.address.state,
      postalCode: site.address.postalCode,
      addressCountry: "BR",
    };
    if (site.address.lat && site.address.lng) business.geo = { "@type": "GeoCoordinates", latitude: site.address.lat, longitude: site.address.lng };
  }
  // Somente perfis confirmados como oficiais
  const sameAs = [site.social.instagramVerified ? site.social.instagram : null, site.social.facebook, site.social.googleBusiness].filter(Boolean);
  if (sameAs.length) business.sameAs = sameAs;
  if (site.paymentMethods.length) business.paymentAccepted = site.paymentMethods.join(", ");

  const faq = {
    "@context": "https://schema.org",
    "@type": "FAQPage",
    mainEntity: getFaq().map((f) => ({ "@type": "Question", name: f.q, acceptedAnswer: { "@type": "Answer", text: f.a } })),
  };
  const website = {
    "@context": "https://schema.org",
    "@type": "WebSite",
    "@id": `${site.url}/#site`,
    name: site.name,
    url: `${site.url}/`,
    inLanguage: "pt-BR",
    publisher: { "@id": `${site.url}/#empresa` },
  };

  return (
    <script
      type="application/ld+json"
      dangerouslySetInnerHTML={{ __html: JSON.stringify([business, website, faq]).replace(/</g, "\\u003c") }}
    />
  );
}
