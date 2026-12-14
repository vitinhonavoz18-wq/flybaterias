import Header from "@/components/layout/Header";
import Footer from "@/components/layout/Footer";
import ContactBar from "@/components/layout/ContactBar";
import Hero from "@/components/sections/Hero";
import CampaignHero from "@/components/campaign/CampaignHero";
import VehicleAssistant from "@/components/lead/VehicleAssistant";
import { activeCampaign } from "@/config/campaigns";
import BrandMarquee from "@/components/sections/BrandMarquee";
import SelectorSection from "@/components/sections/SelectorSection";
import ProductShowcase from "@/components/sections/ProductShowcase";
import Differentials from "@/components/sections/Differentials";
import Coverage from "@/components/sections/Coverage";
import SocialProof from "@/components/sections/SocialProof";
import Faq from "@/components/sections/Faq";
import JsonLd from "@/components/seo/JsonLd";

const delay = (ms: number) => ({ ["--delay" as string]: `${ms}ms` });

/**
 * Jornada comercial objetiva:
 *  1. Topo com a bateria 3D e a oferta → 2. Bateria ideal (seletor) →
 *  3. Linhas e marcas → 4. Diferenciais → 5. Atendimento/WhatsApp →
 *  6. Dúvidas → 7. Rodapé.
 */
export default function Home() {
  const c = activeCampaign?.rules.replaceHero ? activeCampaign : null;
  return (
    <>
      <JsonLd />
      <Header />
      <main id="conteudo">
        {c?.theme === "black" ? <CampaignHero campaign={c} /> : <Hero campaign={c} />}
        <SelectorSection />

        <section id="baterias" aria-labelledby="vit-title" className="relative overflow-x-clip bg-ink/40 py-24 md:py-32">
          <div className="container-fly">
            <div className="mb-12 flex flex-col justify-between gap-6 md:flex-row md:items-end">
              <div>
                <p data-reveal className="eyebrow text-volt">Linhas e marcas</p>
                <h2 id="vit-title" data-reveal style={delay(80)} className="display mt-4 max-w-2xl text-[clamp(2.1rem,4.6vw,3.6rem)]">
                  Energia certa para cada tipo de veículo.
                </h2>
              </div>
              <p data-reveal style={delay(160)} className="lead max-w-sm">
                Convencional, EFB, AGM e utilitários: escolha a linha e consulte as opções disponíveis com quem entende.
              </p>
            </div>
            <div data-reveal style={delay(120)}>
              <ProductShowcase />
            </div>
          </div>
          <BrandMarquee />
        </section>

        <Differentials />
        <SocialProof />
        <Coverage />

        <section id="duvidas" aria-labelledby="faq-title" className="py-24 md:py-32">
          <div className="container-fly grid gap-12 lg:grid-cols-[0.8fr_1.2fr]">
            <div>
              <p data-reveal className="eyebrow text-volt">Dúvidas frequentes</p>
              <h2 id="faq-title" data-reveal style={delay(80)} className="display mt-4 text-[clamp(2.1rem,4.6vw,3.6rem)]">
                Perguntas que todo motorista faz.
              </h2>
              <p data-reveal style={delay(160)} className="lead mt-5 max-w-sm">
                Não encontrou sua resposta? Fale com a nossa equipe pelo WhatsApp.
              </p>
            </div>
            <div data-reveal style={delay(120)}>
              <Faq />
            </div>
          </div>
        </section>
      </main>
      <Footer />
      <ContactBar />
      <VehicleAssistant />
    </>
  );
}
