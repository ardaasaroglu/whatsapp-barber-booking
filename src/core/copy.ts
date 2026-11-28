import { addDays, weekdayOf } from "./time";
import type { Locale } from "./types";

/**
 * Every customer-facing and barber-facing string, per language.
 * The barber's shop runs in Turkish (LOCALE=tr); the public demo defaults to English.
 *
 * WhatsApp limits these strings must respect: list row titles 24 chars, button and
 * list-button labels 20, section titles 24, footers 60.
 */

interface Calendar {
  months: string[];
  days: string[];
  daysShort: string[];
}

const TR_CAL: Calendar = {
  months: ["Ocak", "Şubat", "Mart", "Nisan", "Mayıs", "Haziran", "Temmuz", "Ağustos", "Eylül", "Ekim", "Kasım", "Aralık"],
  days: ["Pazar", "Pazartesi", "Salı", "Çarşamba", "Perşembe", "Cuma", "Cumartesi"],
  daysShort: ["Paz", "Pzt", "Sal", "Çar", "Per", "Cum", "Cmt"],
};

const EN_CAL: Calendar = {
  months: ["January", "February", "March", "April", "May", "June", "July", "August", "September", "October", "November", "December"],
  days: ["Sunday", "Monday", "Tuesday", "Wednesday", "Thursday", "Friday", "Saturday"],
  daysShort: ["Sun", "Mon", "Tue", "Wed", "Thu", "Fri", "Sat"],
};

const dayOfMonth = (date: string) => Number(date.slice(8, 10));
const monthIndex = (date: string) => Number(date.slice(5, 7)) - 1;

export interface BotCopy {
  greeting: (firstName: string | null) => string;
  pickDay: string;
  dayListFooter: string;
  dayListButton: string;
  daySection: string;
  freeCount: (n: number) => string;
  noAvailability: string;
  pickTime: string;
  freeTimesLine: (times: string) => string;
  timeListButton: string;
  timeSection: string;
  moreTimes: string;
  moreTimesDescription: (n: number) => string;
  dayUnavailable: string;
  dayFull: (day: string) => string;
  slotTaken: (time: string) => string;
  slotUnavailable: (time: string) => string;
  confirmedTitle: string;
  confirmedLines: (day: string, time: string) => string;
  replacedNote: (label: string) => string;
  alreadyYours: string;
  manageHint: string;
  activeBooking: (label: string) => string;
  changeButton: string;
  cancelButton: string;
  changeIntro: string;
  cancelled: (label: string) => string;
  alreadyCancelled: string;
  defaultCustomerName: string;
  /** Lower-case, accent-free words that wake the bot mid-conversation. */
  keywords: string[];
  /** Lower-case, accent-free phrases asking to delete the customer's data. Each language lists the other's too. */
  forgetKeywords: string[];
  forgetPrompt: string;
  forgetYes: string;
  forgetNo: string;
  forgotten: string;
  forgetKept: string;
}

export interface AppCopy {
  free: string;
  blocked: string;
  now: string;
  add: string;
  block: string;
  unblock: string;
  call: string;
  cancel: string;
  confirmCancel: string;
  whatsapp: string;
  manual: string;
  blockRange: string;
  closeShop: string;
  openShop: string;
  settings: string;
  closedClosure: string;
  closedWeekly: string;
  summary: (booked: number, free: number) => string;
  bookingsCount: (n: number) => string;
  addTitle: (time: string) => string;
  nameLabel: string;
  optional: string;
  defaultName: string;
  save: string;
  dismiss: string;
  rangeTitle: string;
  rangeFrom: string;
  rangeTo: string;
  rangeSubmit: string;
  rangeHint: string;
  settingsTitle: string;
  openTime: string;
  closeTime: string;
  weeklyOff: string;
  settingsHint: string;
  added: string;
  blockedOne: string;
  rangeBlocked: (from: string, to: string) => string;
  cancelled: string;
  unblocked: string;
  shopClosed: string;
  shopOpened: string;
  settingsSaved: string;
  notifyCustomer: string;
  notifyText: (name: string, label: string) => string;
  callDisabledInDemo: string;
  pinTitle: string;
  pinLabel: string;
  pinSubmit: string;
  pinWrong: string;
  pinLocked: string;
  pinNotConfigured: string;
  pinHint: string;
  pinStays: string;
  offline: string;
  offlineSaved: (time: string) => string;
  loading: string;
  rangeConflict: (list: string) => string;
  dateStrip: string;
  closedDay: string;
  goToToday: string;
  fabLabel: string;
  searchLabel: string;
  searchPlaceholder: string;
  searchHint: (days: number) => string;
  searchEmpty: string;
  back: string;
  clearSearch: string;
  newEntry: string;
  modeBook: string;
  modeClose: string;
  dayLabel: string;
  timeLabel: string;
  rangeHelp: string;
  selectTime: string;
  closeOne: (time: string) => string;
  closeRangeLabel: (from: string, to: string) => string;
  noFreeTimes: string;
  writeWhatsApp: string;
  cancelBooking: string;
  confirmCancelBooking: string;
  openRange: string;
  rangeOpened: string;
  openHours: (from: string, to: string) => string;
  weekRange: (from: string, to: string) => string;
  weeklyOffShort: string;
  closureShort: string;
  errors: Record<"INVALID" | "TAKEN" | "PAST" | "NOT_FOUND" | "INVALID_SETTINGS" | "RANGE" | "NETWORK" | "SERVER", string>;
}

export interface DemoCopy {
  title: string;
  subtitle: string;
  customerCaption: string;
  barberCaption: string;
  toggleLabel: string;
  online: string;
  typing: string;
  simulated: string;
  inputPlaceholder: string;
  send: string;
  chipHello: string;
  helloText: string;
  chipBook: string;
  bookText: string;
  chipThanks: string;
  thanksText: string;
  chipVoice: string;
  voiceLabel: string;
  chipBarber: string;
  barberText: string;
  chipReset: string;
  barberLabel: string;
  startHint: string;
  quiet: string;
  paused: string;
  takeover: string;
  closeList: string;
  tryTitle: string;
  trySteps: string[];
  sourceLink: string;
  privacyNote: string;
  languageLabel: string;
  customerName: string;
}

export interface Copy {
  locale: Locale;
  weekdaysShort: string[];
  /** "30 Kasım Pazartesi" / "Monday 30 November" */
  dayLong: (date: string) => string;
  /** "Bugün (Cumartesi)" / "Today (Saturday)", else dayLong. Fits a 24-char list row. */
  relativeDay: (date: string, today: string) => string;
  /** "30 Kasım Pazartesi, saat 14:30" / "Monday 30 November at 14:30" */
  dateTime: (date: string, time: string) => string;
  stripLabel: (date: string, today: string) => { top: string; bottom: string };
  /** "Kasım" / "November" */
  monthName: (date: string) => string;
  /** "30 Kasım" / "30 November" */
  dayMonth: (date: string) => string;
  bot: BotCopy;
  app: AppCopy;
  demo: DemoCopy;
}

function trCopy(): Copy {
  const c = TR_CAL;
  const dayLong = (date: string) => `${dayOfMonth(date)} ${c.months[monthIndex(date)]} ${c.days[weekdayOf(date)]}`;
  return {
    locale: "tr",
    weekdaysShort: c.daysShort,
    dayLong,
    relativeDay: (date, today) => {
      if (date === today) return `Bugün (${c.days[weekdayOf(date)]})`;
      if (date === addDays(today, 1)) return `Yarın (${c.days[weekdayOf(date)]})`;
      return dayLong(date);
    },
    dateTime: (date, time) => `${dayLong(date)}, saat ${time}`,
    stripLabel: (date, today) => ({
      top: date === today ? "Bugün" : date === addDays(today, 1) ? "Yarın" : c.daysShort[weekdayOf(date)],
      bottom: String(dayOfMonth(date)),
    }),
    monthName: (date) => c.months[monthIndex(date)],
    dayMonth: (date) => `${dayOfMonth(date)} ${c.months[monthIndex(date)]}`,
    bot: {
      greeting: (n) => (n ? `Merhaba ${n}! 👋` : "Merhaba! 👋"),
      pickDay: "Randevu için bir gün seçin.",
      dayListFooter: "Başka bir konu mu? Yazın, usta dönecek.",
      dayListButton: "Gün seç",
      daySection: "Uygun günler",
      freeCount: (n) => `${n} boş saat`,
      noAvailability: "Önümüzdeki günlerde boş saat görünmüyor. Buraya yazın, usta size dönecek.",
      pickTime: "Saat seçmek için listeye dokunun.",
      freeTimesLine: (t) => `Boş saatler: ${t}`,
      timeListButton: "Saat seç",
      timeSection: "Boş saatler",
      moreTimes: "Sonraki saatler ➡️",
      moreTimesDescription: (n) => `${n} saat daha`,
      dayUnavailable: "⚠️ Bu gün artık uygun değil.",
      dayFull: (day) => `⚠️ ${day} için boş saat kalmadı.`,
      slotTaken: (t) => `⚠️ Saat ${t} az önce doldu. Başka bir saat seçin.`,
      slotUnavailable: (t) => `⚠️ Saat ${t} artık uygun değil.`,
      confirmedTitle: "✅ Randevunuz onaylandı.",
      confirmedLines: (day, t) => `📅 ${day}\n🕑 Saat ${t}`,
      replacedNote: (label) => `Önceki randevunuz (${label}) iptal edildi.`,
      alreadyYours: "👍 Bu saat zaten sizin.",
      manageHint: "Değiştirmek veya iptal etmek için aşağıdaki düğmeleri kullanın.",
      activeBooking: (label) => `📅 Randevunuz var: ${label}`,
      changeButton: "Saati değiştir",
      cancelButton: "İptal et",
      changeIntro: "Yeni bir gün seçin. Yeni saat onaylanınca eski randevunuz kendiliğinden iptal olur.",
      cancelled: (label) => `Randevunuz iptal edildi (${label}). Yeni randevu için bir gün seçebilirsiniz.`,
      alreadyCancelled: "Bu randevu zaten iptal edilmiş.",
      defaultCustomerName: "WhatsApp müşterisi",
      keywords: ["randevu", "iptal", "degistir", "menu"],
      forgetKeywords: ["verilerimi sil", "bilgilerimi sil", "kayitlarimi sil", "delete my data"],
      forgetPrompt: "Randevularınız, adınız ve numaranız bu sistemden silinsin mi? Yaklaşan bir randevunuz varsa o da iptal olur.",
      forgetYes: "Evet, sil",
      forgetNo: "Vazgeç",
      forgotten: "🗑️ Kayıtlarınız silindi. Yeniden randevu almak için istediğiniz zaman yazabilirsiniz.",
      forgetKept: "Tamam, kayıtlarınız duruyor.",
    },
    app: {
      free: "Boş",
      blocked: "Kapalı",
      now: "Şimdi",
      add: "Ekle",
      block: "Kapat",
      unblock: "Aç",
      call: "Ara",
      cancel: "İptal",
      confirmCancel: "Emin misin?",
      whatsapp: "WhatsApp",
      manual: "Manuel",
      blockRange: "Aralık kapat",
      closeShop: "Dükkanı kapat",
      openShop: "Dükkanı aç",
      settings: "Ayarlar",
      closedClosure: "Dükkan bu gün kapalı. WhatsApp'tan randevu alınmıyor.",
      closedWeekly: "Haftalık tatil günü. Ayarlar'dan değiştirebilirsin.",
      summary: (b, f) => `${b} randevu · ${f} boş`,
      bookingsCount: (n) => `${n} randevu`,
      addTitle: (t) => `Randevu ekle · ${t}`,
      nameLabel: "Müşteri adı",
      optional: "isteğe bağlı",
      defaultName: "Müşteri",
      save: "Kaydet",
      dismiss: "Vazgeç",
      rangeTitle: "Saat aralığı kapat",
      rangeFrom: "Başlangıç",
      rangeTo: "Bitiş",
      rangeSubmit: "Aralığı kapat",
      rangeHint: "Bu saatler kapanır, WhatsApp'tan randevu alınmaz.",
      settingsTitle: "Ayarlar",
      openTime: "Açılış",
      closeTime: "Kapanış",
      weeklyOff: "Haftalık tatil günleri",
      settingsHint: "Son randevu, kapanıştan 30 dakika önce başlar.",
      added: "Randevu eklendi.",
      blockedOne: "Saat kapatıldı.",
      rangeBlocked: (from, to) => `${from} ile ${to} arası kapatıldı.`,
      cancelled: "Randevu iptal edildi.",
      unblocked: "Saat açıldı.",
      shopClosed: "Dükkan bu gün için kapatıldı.",
      shopOpened: "Dükkan bu gün için açıldı.",
      settingsSaved: "Ayarlar kaydedildi.",
      notifyCustomer: "Müşteriye haber ver",
      notifyText: (name, label) =>
        `Merhaba ${name}, randevunu (${label}) iptal etmek zorunda kaldım, kusura bakma. Yeni saat için bu sohbete "randevu" yazman yeterli.`,
      callDisabledInDemo: "Demoda arama yapılmaz.",
      pinTitle: "Giriş",
      pinLabel: "PIN",
      pinSubmit: "Giriş yap",
      pinWrong: "PIN yanlış.",
      pinLocked: "Çok fazla deneme. Biraz sonra tekrar dene.",
      pinNotConfigured: "Sunucu ayarı eksik: en az 6 haneli BARBER_PIN ve AUTH_SECRET gerekli.",
      pinHint: "PIN'inle giriş yap.",
      pinStays: "Bu telefonda bir yıl açık kalır.",
      offline: "Bağlantı yok. Tekrar deneniyor…",
      offlineSaved: (time) => `Bağlantı yok. Saat ${time} kaydı gösteriliyor.`,
      loading: "Yükleniyor…",
      rangeConflict: (list) => `Bu aralıkta randevu var: ${list}. Önce iptal etmelisin.`,
      dateStrip: "Günler",
      closedDay: "kapalı",
      goToToday: "Bugüne git",
      fabLabel: "Randevu ekle veya saat kapat",
      searchLabel: "Müşteri ara",
      searchPlaceholder: "İsim veya telefon",
      searchHint: (days) => `Önümüzdeki ${days} günün randevularında arar.`,
      searchEmpty: "Bu aramaya uyan randevu yok.",
      back: "Geri",
      clearSearch: "Temizle",
      newEntry: "Yeni",
      modeBook: "Randevu",
      modeClose: "Saat kapat",
      dayLabel: "Gün",
      timeLabel: "Saat",
      rangeHelp: "Tek saat için bir kez dokun. Aralık için başlangıca ve bitişe dokun.",
      selectTime: "Saat seç",
      closeOne: (t) => `${t} kapat`,
      closeRangeLabel: (a, b) => `${a}-${b} kapat`,
      noFreeTimes: "Bu günde boş saat yok.",
      writeWhatsApp: "WhatsApp'tan yaz",
      cancelBooking: "Randevuyu iptal et",
      confirmCancelBooking: "Emin misin? İptal et",
      openRange: "Saatleri aç",
      rangeOpened: "Saatler açıldı.",
      openHours: (a, b) => `Açık ${a}-${b}`,
      weekRange: (a, b) => `${a} - ${b}`,
      weeklyOffShort: "Haftalık tatil",
      closureShort: "Dükkan kapalı",
      errors: {
        INVALID: "Geçersiz istek.",
        TAKEN: "Bu saat dolu.",
        PAST: "Bu saat geçti.",
        NOT_FOUND: "Kayıt bulunamadı.",
        INVALID_SETTINGS: "Saatleri kontrol et.",
        RANGE: "Bitiş, başlangıçtan sonra olmalı.",
        NETWORK: "Bağlantı yok. Tekrar dene.",
        SERVER: "Sunucuda bir sorun var. Biraz sonra tekrar dene.",
      },
    },
    demo: {
      title: "WhatsApp içinde iki dokunuşla randevu",
      subtitle:
        "Canlı simülasyon. Soldaki müşteri sohbeti gerçek bot motorunu çalıştırır, sağdaki berber ekranı anında güncellenir. Hiçbir veri tarayıcınızdan çıkmaz.",
      customerCaption: "Müşteri · WhatsApp (simülasyon)",
      barberCaption: "Berber · Randevu uygulaması",
      toggleLabel: "Görünüm",
      online: "çevrimiçi",
      typing: "yazıyor…",
      simulated: "Simülasyon",
      inputPlaceholder: "Mesaj yazın",
      send: "Gönder",
      chipHello: "Merhaba",
      helloText: "Merhaba",
      chipBook: "Randevu",
      bookText: "randevu",
      chipThanks: "Teşekkürler",
      thanksText: "Teşekkürler abi 🙏",
      chipVoice: "🎤 Sesli mesaj",
      voiceLabel: "🎤 Sesli mesaj · 0:07",
      chipBarber: "Usta yazar",
      barberText: "Abi yarın biraz geç gelsen olur mu?",
      chipReset: "Sıfırla",
      barberLabel: "Usta (elle yazdı)",
      startHint: "Müşteri sizsiniz. Bir mesaj yazın ya da aşağıdaki hazır mesajlardan birine dokunun.",
      quiet: "Bot sessiz kaldı: sohbet sürüyor, mesajı usta telefonunda görür.",
      paused: "Usta sohbette. Bot kendiliğinden cevap vermez.",
      takeover: "Usta sohbete katıldı. Bot 30 dakika boyunca yalnızca açık isteklere (dokunma veya \"randevu\") cevap verir.",
      closeList: "Kapat",
      tryTitle: "Deneyin",
      trySteps: [
        "Merhaba yazın, sonra bir gün ve bir saat seçin.",
        "Randevunun sağdaki berber ekranına anında düştüğünü görün.",
        "Teşekkür edin: sohbetin ortasında bot sessiz kalır, mesajı usta görür.",
        "Usta yazar'a dokunun: bot 30 dakika kenara çekilir.",
        "Berber ekranında randevuyu iptal edip Müşteriye haber ver'e dokunun.",
      ],
      sourceLink: "Kaynak kod (GitHub)",
      privacyNote: "Demo tamamen tarayıcıda çalışır. Gerçek WhatsApp'a veya veritabanına bağlanmaz.",
      languageLabel: "Dil",
      customerName: "Arda",
    },
  };
}

function enCopy(): Copy {
  const c = EN_CAL;
  const dayLong = (date: string) => `${c.days[weekdayOf(date)]} ${dayOfMonth(date)} ${c.months[monthIndex(date)]}`;
  return {
    locale: "en",
    weekdaysShort: c.daysShort,
    dayLong,
    relativeDay: (date, today) => {
      if (date === today) return `Today (${c.days[weekdayOf(date)]})`;
      if (date === addDays(today, 1)) return `Tomorrow (${c.days[weekdayOf(date)]})`;
      return dayLong(date);
    },
    dateTime: (date, time) => `${dayLong(date)} at ${time}`,
    stripLabel: (date, today) => ({
      top: date === today ? "Today" : date === addDays(today, 1) ? "Tmrw" : c.daysShort[weekdayOf(date)],
      bottom: String(dayOfMonth(date)),
    }),
    monthName: (date) => c.months[monthIndex(date)],
    dayMonth: (date) => `${dayOfMonth(date)} ${c.months[monthIndex(date)]}`,
    bot: {
      greeting: (n) => (n ? `Hi ${n}! 👋` : "Hi! 👋"),
      pickDay: "Pick a day for your appointment.",
      dayListFooter: "Something else? Just write, the barber will reply.",
      dayListButton: "Pick a day",
      daySection: "Open days",
      freeCount: (n) => (n === 1 ? "1 free slot" : `${n} free slots`),
      noAvailability: "No free times in the coming days. Write here and the barber will get back to you.",
      pickTime: "Tap the list to pick a time.",
      freeTimesLine: (t) => `Free times: ${t}`,
      timeListButton: "Pick a time",
      timeSection: "Free times",
      moreTimes: "Later times ➡️",
      moreTimesDescription: (n) => `${n} more`,
      dayUnavailable: "⚠️ That day is no longer available.",
      dayFull: (day) => `⚠️ ${day} is fully booked.`,
      slotTaken: (t) => `⚠️ ${t} was just taken. Please pick another time.`,
      slotUnavailable: (t) => `⚠️ ${t} is no longer available.`,
      confirmedTitle: "✅ You're booked.",
      confirmedLines: (day, t) => `📅 ${day}\n🕑 ${t}`,
      replacedNote: (label) => `Your previous booking (${label}) was cancelled.`,
      alreadyYours: "👍 That time is already yours.",
      manageHint: "Use the buttons below to change or cancel.",
      activeBooking: (label) => `📅 You have a booking: ${label}`,
      changeButton: "Change time",
      cancelButton: "Cancel",
      changeIntro: "Pick a new day. Your old booking is cancelled once the new time is confirmed.",
      cancelled: (label) => `Your booking (${label}) is cancelled. Pick a day to book again.`,
      alreadyCancelled: "That booking was already cancelled.",
      defaultCustomerName: "WhatsApp customer",
      keywords: ["book", "appointment", "cancel", "change", "reschedule", "menu"],
      forgetKeywords: ["delete my data", "erase my data", "verilerimi sil"],
      forgetPrompt: "Delete your bookings, name and number from this system? An upcoming booking is cancelled too.",
      forgetYes: "Yes, delete",
      forgetNo: "Keep them",
      forgotten: "🗑️ Your data is deleted. Write any time to book again.",
      forgetKept: "OK, nothing was deleted.",
    },
    app: {
      free: "Free",
      blocked: "Closed",
      now: "Now",
      add: "Add",
      block: "Close",
      unblock: "Open",
      call: "Call",
      cancel: "Cancel",
      confirmCancel: "Sure?",
      whatsapp: "WhatsApp",
      manual: "Manual",
      blockRange: "Close a range",
      closeShop: "Close shop",
      openShop: "Open shop",
      settings: "Settings",
      closedClosure: "The shop is closed this day. WhatsApp takes no bookings.",
      closedWeekly: "Weekly day off. You can change it in Settings.",
      summary: (b, f) => `${b} booked · ${f} free`,
      bookingsCount: (n) => (n === 1 ? "1 booking" : `${n} bookings`),
      addTitle: (t) => `Add booking · ${t}`,
      nameLabel: "Customer name",
      optional: "optional",
      defaultName: "Walk-in",
      save: "Save",
      dismiss: "Not now",
      rangeTitle: "Close a time range",
      rangeFrom: "From",
      rangeTo: "To",
      rangeSubmit: "Close the range",
      rangeHint: "These times close and WhatsApp takes no bookings for them.",
      settingsTitle: "Settings",
      openTime: "Opens",
      closeTime: "Closes",
      weeklyOff: "Weekly days off",
      settingsHint: "The last booking starts 30 minutes before closing.",
      added: "Booking added.",
      blockedOne: "Slot closed.",
      rangeBlocked: (from, to) => `Closed from ${from} to ${to}.`,
      cancelled: "Booking cancelled.",
      unblocked: "Slot opened.",
      shopClosed: "Shop closed for this day.",
      shopOpened: "Shop open again for this day.",
      settingsSaved: "Settings saved.",
      notifyCustomer: "Notify customer",
      notifyText: (name, label) =>
        `Hi ${name}, I'm sorry, I had to cancel your booking (${label}). Just write "book" in this chat to pick a new time.`,
      callDisabledInDemo: "Calls are off in the demo.",
      pinTitle: "Sign in",
      pinLabel: "PIN",
      pinSubmit: "Sign in",
      pinWrong: "Wrong PIN.",
      pinLocked: "Too many tries. Try again later.",
      pinNotConfigured: "Server setup incomplete: a 6+ digit BARBER_PIN and an AUTH_SECRET are required.",
      pinHint: "Sign in with your PIN.",
      pinStays: "Stays signed in on this phone for a year.",
      offline: "No connection. Retrying…",
      offlineSaved: (time) => `No connection. Showing the copy saved at ${time}.`,
      loading: "Loading…",
      rangeConflict: (list) => `There are bookings in this range: ${list}. Cancel them first.`,
      dateStrip: "Days",
      closedDay: "closed",
      goToToday: "Go to today",
      fabLabel: "Add a booking or close time",
      searchLabel: "Search customers",
      searchPlaceholder: "Name or phone",
      searchHint: (days) => `Looks through bookings in the next ${days} days.`,
      searchEmpty: "No bookings match.",
      back: "Back",
      clearSearch: "Clear",
      newEntry: "New",
      modeBook: "Booking",
      modeClose: "Close time",
      dayLabel: "Day",
      timeLabel: "Time",
      rangeHelp: "Tap once for one slot. For a range, tap the start and then the end.",
      selectTime: "Pick a time",
      closeOne: (t) => `Close ${t}`,
      closeRangeLabel: (a, b) => `Close ${a}-${b}`,
      noFreeTimes: "No free times this day.",
      writeWhatsApp: "Message on WhatsApp",
      cancelBooking: "Cancel booking",
      confirmCancelBooking: "Sure? Cancel it",
      openRange: "Open these times",
      rangeOpened: "Times opened.",
      openHours: (a, b) => `Open ${a}-${b}`,
      weekRange: (a, b) => `${a} - ${b}`,
      weeklyOffShort: "Weekly day off",
      closureShort: "Shop closed",
      errors: {
        INVALID: "Invalid request.",
        TAKEN: "That slot is taken.",
        PAST: "That slot has passed.",
        NOT_FOUND: "Not found.",
        INVALID_SETTINGS: "Check the hours.",
        RANGE: "The end must be after the start.",
        NETWORK: "No connection. Try again.",
        SERVER: "Something went wrong on the server. Try again shortly.",
      },
    },
    demo: {
      title: "Book a haircut in two taps, inside WhatsApp",
      subtitle:
        "A live simulation. The customer chat on the left runs the real bot engine, and the barber's schedule on the right updates instantly. Nothing leaves your browser.",
      customerCaption: "Customer · WhatsApp (simulated)",
      barberCaption: "Barber · schedule app",
      toggleLabel: "View",
      online: "online",
      typing: "typing…",
      simulated: "Simulated",
      inputPlaceholder: "Message",
      send: "Send",
      chipHello: "Hi",
      helloText: "Hi",
      chipBook: "Book",
      bookText: "book",
      chipThanks: "Thanks",
      thanksText: "Thanks mate 🙏",
      chipVoice: "🎤 Voice note",
      voiceLabel: "🎤 Voice note · 0:07",
      chipBarber: "Barber replies",
      barberText: "Hey, could you come a bit later tomorrow?",
      chipReset: "Reset",
      barberLabel: "Barber (typed by hand)",
      startHint: "You are the customer. Write a message or tap a suggestion below.",
      quiet: "The bot stays quiet: the chat is ongoing, and the barber sees this message in WhatsApp.",
      paused: "The barber is in the chat, so the bot does not reply on its own.",
      takeover: "The barber joined the chat. For 30 minutes the bot only answers explicit requests (a tap or \"book\").",
      closeList: "Close",
      tryTitle: "Try it",
      trySteps: [
        "Say hi, then pick a day and a time.",
        "Watch the booking land in the barber's schedule on the right.",
        "Say thanks: mid-conversation the bot stays quiet and the barber sees it.",
        "Tap Barber replies: the bot steps aside for 30 minutes.",
        "In the barber app, cancel the booking and tap Notify customer.",
      ],
      sourceLink: "Source on GitHub",
      privacyNote: "The demo runs entirely in your browser. It never touches real WhatsApp or a database.",
      languageLabel: "Language",
      customerName: "Alex",
    },
  };
}

export const COPY: Record<Locale, Copy> = { tr: trCopy(), en: enCopy() };
