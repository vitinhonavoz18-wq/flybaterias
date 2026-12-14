import { Clock, MapPin, Phone } from "lucide-react";
import { Logo } from "@/components/ui/Logo";
import { InstagramIcon, WhatsAppIcon } from "@/components/ui/icons";
import { site } from "@/config/site";
import { activeCampaign } from "@/config/campaigns";
import { whatsappUrl, phoneUrl, messages } from "@/lib/whatsapp";
import CookiePrefsButton from "./CookiePrefsButton";

/** Rodapé minimalista: chamada final, contato essencial e links legais. */
export default function Footer() {
  const year = new Date().getFullYear();
  const c = activeCampaign;
  return (
    <footer className="relative border-t border-white/8 bg-ink pb-28 pt-14 md:pb-10">
      <div className="container-fly">
        {/* chamada final */}
        <div data-reveal className="flex flex-col items-start justify-between gap-6 md:flex-row md:items-center">
          <p className="display max-w-xl text-[clamp(1.8rem,3.6vw,2.6rem)]">
            {c ? c.texts.finalTitle : "Seu próximo destino"} <span className="text-volt">{c ? `${c.discountPercent}% OFF em todas as baterias.` : "começa aqui."}</span>
          </p>
          <a
            href={whatsappUrl(messages.quote)}
            target="_blank"
            rel="noopener"
            data-track="quote_request"
            data-track-location="final_cta"
            data-magnetic
            className="btn btn-whatsapp w-full shrink-0 sm:w-auto"
          >
            <WhatsAppIcon className="size-5" /> {c ? c.texts.finalCta : "Solicitar meu orçamento"}
          </a>
        </div>

        <div className="hairline mt-12" />

        <div className="mt-10 grid gap-8 md:grid-cols-[1.2fr_1fr] md:items-start">
          <div>
            <Logo className="h-12 w-auto" />
            <p className="mt-4 max-w-sm text-[0.92rem] leading-relaxed text-steel">
              {site.slogan} Baterias automotivas com entrega e instalação em {site.region.label}.
            </p>
          </div>
          <ul className="grid gap-3 text-[0.92rem] text-white/80 sm:grid-cols-2">
            <li>
              <a href={whatsappUrl(messages.default)} target="_blank" rel="noopener" data-track="whatsapp_click" data-track-location="footer" className="inline-flex items-center gap-2.5 hover:text-volt">
                <WhatsAppIcon className="size-[18px] text-whatsapp" /> WhatsApp
              </a>
            </li>
            <li>
              <a href={phoneUrl()} data-track="phone_click" data-track-location="footer" className="inline-flex items-center gap-2.5 hover:text-volt">
                <Phone className="size-[18px] text-volt" /> {site.contact.phoneDisplay}
              </a>
            </li>
            <li className="inline-flex items-start gap-2.5">
              <MapPin className="mt-0.5 size-[18px] shrink-0 text-volt" />
              {site.address ? `${site.address.street}, ${site.address.district} — ${site.address.city}/${site.address.state}` : site.region.label}
            </li>
            <li className="inline-flex items-start gap-2.5">
              <Clock className="mt-0.5 size-[18px] shrink-0 text-volt" />
              {site.hours.length > 0 ? site.hours.map((h) => `${h.days}: ${h.hours}`).join(" · ") : "Horários pelo WhatsApp"}
            </li>
          </ul>
        </div>

        <div className="mt-10 flex flex-col gap-4 border-t border-white/8 pt-6 text-[0.8rem] text-steel md:flex-row md:items-center md:justify-between">
          <p>
            © {year} {site.legalName}.{site.cnpj && <> CNPJ {site.cnpj}.</>}
          </p>
          <ul className="flex flex-wrap items-center gap-x-5 gap-y-2">
            <li>
              <a href="/politica-de-privacidade/" className="hover:text-white">
                Privacidade
              </a>
            </li>
            <li>
              <a href="/termos-de-uso/" className="hover:text-white">
                Termos de uso
              </a>
            </li>
            <li>
              <CookiePrefsButton />
            </li>
            {site.social.instagram && (
              <li>
                <a href={site.social.instagram} target="_blank" rel="noopener" className="inline-flex items-center gap-1.5 hover:text-white" aria-label="Instagram da FlyBaterias">
                  <InstagramIcon className="size-4" /> Instagram
                </a>
              </li>
            )}
          </ul>
          <p>
            Desenvolvido pela{" "}
            <a href={site.developer.url} target="_blank" rel="noopener" className="font-semibold text-white/80 hover:text-volt">
              {site.developer.name}
            </a>
          </p>
        </div>
      </div>
    </footer>
  );
}
