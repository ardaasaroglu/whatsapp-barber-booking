import type { Locale } from "@/core/types";

/**
 * Public privacy policy. Meta asks for one before a WhatsApp app can go Live, and in Türkiye it
 * doubles as the KVKK information notice (aydınlatma metni). Have it reviewed for your shop.
 */
const CONTENT: Record<Locale, { title: string; updated: string; sections: Array<{ heading: string; body: string }> }> = {
  tr: {
    title: "Gizlilik ve Kişisel Verilerin Korunması",
    updated: "Son güncelleme: 28 Kasım 2026",
    sections: [
      {
        heading: "Veri sorumlusu",
        body: "{shop}. Bu WhatsApp hattı ve randevu sistemi yalnızca dükkânın randevularını yönetmek için kullanılır.",
      },
      {
        heading: "Hangi verileri işliyoruz",
        body: "WhatsApp profil adınız, telefon numaranız veya WhatsApp kullanıcı kimliğiniz, randevu akışındaki mesajlarınız ve seçtiğiniz randevu tarihi ile saati.",
      },
      {
        heading: "Amaç ve hukuki sebep",
        body: "Verileriniz yalnızca randevu almak, değiştirmek ve iptal etmek için, KVKK madde 5/2-c kapsamında (sözleşmenin kurulması ve ifası) işlenir. Size pazarlama mesajı gönderilmez ve verileriniz satılmaz.",
      },
      {
        heading: "Aktarım",
        body: "Mesajlaşma WhatsApp (Meta Platforms) üzerinden yürür. Randevu kayıtları barındırma (Vercel) ve veritabanı (Neon) hizmet sağlayıcılarında, Almanya'daki sunucularda saklanır.",
      },
      {
        heading: "Saklama süresi",
        body: "Randevu kayıtları dükkânın randevu geçmişi için gerektiği kadar saklanır. Bu WhatsApp hattına “verilerimi sil” yazıp onaylarsanız randevularınız, adınız ve numaranız hemen silinir. Mesaj kimlikleri gibi teknik kayıtlar 30 gün içinde kendiliğinden silinir.",
      },
      {
        heading: "Haklarınız",
        body: "KVKK madde 11 kapsamında verilerinizin işlenip işlenmediğini öğrenme, düzeltilmesini veya silinmesini isteme haklarına sahipsiniz. Silme için “verilerimi sil” yazmanız, diğer talepleriniz için bu WhatsApp hattına yazmanız yeterlidir.",
      },
    ],
  },
  en: {
    title: "Privacy Policy",
    updated: "Last updated: 28 November 2026",
    sections: [
      {
        heading: "Who we are",
        body: "{shop}. This WhatsApp number and booking system are used only to manage the shop's appointments.",
      },
      {
        heading: "What we process",
        body: "Your WhatsApp profile name, your phone number or WhatsApp user ID, your messages in the booking flow, and the date and time you book.",
      },
      {
        heading: "Why",
        body: "Only to book, change and cancel your appointments. We send no marketing messages and never sell your data.",
      },
      {
        heading: "Processors",
        body: "Messaging runs on WhatsApp (Meta Platforms). Booking records are stored with our hosting (Vercel) and database (Neon) providers, on servers in Germany.",
      },
      {
        heading: "Retention",
        body: "Booking records are kept as long as the shop needs its appointment history. Write “delete my data” to this WhatsApp number and confirm, and your bookings, name and number are deleted at once. Technical records such as message IDs expire within 30 days.",
      },
      {
        heading: "Your rights",
        body: "You can ask what we hold about you, and have it corrected or deleted. To delete, write “delete my data”; for anything else, just write to this WhatsApp number.",
      },
    ],
  },
};

export function PrivacyPolicy({ locale, shopName }: { locale: Locale; shopName: string }) {
  const c = CONTENT[locale];
  return (
    <main className="mx-auto max-w-[680px] px-5 py-12 sm:py-16">
      <p className="text-[14px] font-semibold text-muted">{shopName}</p>
      <h1 className="mt-1 text-[30px] leading-tight font-semibold tracking-[-0.02em]">{c.title}</h1>
      <p className="mt-2 text-[14px] text-muted">{c.updated}</p>
      <div className="mt-10 flex flex-col gap-8">
        {c.sections.map((s) => (
          <section key={s.heading}>
            <h2 className="text-[18px] font-semibold">{s.heading}</h2>
            <p className="mt-2 text-[16px] leading-relaxed">{s.body.replace("{shop}", shopName)}</p>
          </section>
        ))}
      </div>
    </main>
  );
}
