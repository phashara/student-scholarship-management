import React from 'react';
import { Award, ArrowUp, CheckCircle2, FileText, Heart, Sparkles, X } from 'lucide-react';

/**
 * 100% code-rendered SVG mascot: a friendly smiling scholarship box dressed in
 * the authentic Naresuan University Thai academic gown (ครุยวิทยฐานะ ม.นเรศวร —
 * white sheer robe with black/gold/grey/orange trim bands, no mortarboard cap)
 * and a sky-blue Faculty of Social Sciences chest pin.
 */
export const SmilingBoxMascot: React.FC<{ className?: string }> = ({ className = 'h-40 w-40' }) => (
  <svg
    viewBox="0 0 200 200"
    fill="none"
    xmlns="http://www.w3.org/2000/svg"
    className={className}
    role="img"
    aria-label="มาสคอตกล่องทุนการศึกษาชุดครุยมหาวิทยาลัยนเรศวร คณะสังคมศาสตร์"
  >
    {/* Soft ground shadow */}
    <ellipse cx="100" cy="180" rx="54" ry="9" fill="#06394D" fillOpacity="0.22" />

    {/* Sparkles */}
    <path d="M26 52L29 60L37 63L29 66L26 74L23 66L15 63L23 60L26 52Z" fill="#BAE6FD" />
    <path d="M172 42L174.5 48.5L181 51L174.5 53.5L172 60L169.5 53.5L163 51L169.5 48.5L172 42Z" fill="#FFFFFF" />
    <circle cx="168" cy="116" r="3.5" fill="#7DD3FC" />
    <circle cx="32" cy="130" r="3" fill="#E0F2FE" />

    {/* Cute box lid (no cap — authentic NU graduation style) */}
    <rect x="46" y="42" width="108" height="22" rx="9" fill="#FFFFFF" stroke="#0B5D7A" strokeWidth="3" />
    {/* Ribbon bow on top of the box */}
    <path d="M100 42C90 28 74 30 78 42H100Z" fill="#5CC2F2" stroke="#0B5D7A" strokeWidth="2.5" strokeLinejoin="round" />
    <path d="M100 42C110 28 126 30 122 42H100Z" fill="#5CC2F2" stroke="#0B5D7A" strokeWidth="2.5" strokeLinejoin="round" />
    <circle cx="100" cy="41" r="5" fill="#1683B8" stroke="#0B5D7A" strokeWidth="2" />
    {/* Lid ribbon band */}
    <rect x="91" y="42" width="18" height="22" fill="#5CC2F2" />

    {/* Main smiling box head / upper body */}
    <rect x="52" y="62" width="96" height="58" rx="14" fill="#EEF7FA" stroke="#0B5D7A" strokeWidth="3" />

    {/* Happy smiling face */}
    <circle cx="79" cy="88" r="5" fill="#1F2933" />
    <circle cx="77.5" cy="86.5" r="1.6" fill="#FFFFFF" />
    <circle cx="121" cy="88" r="5" fill="#1F2933" />
    <circle cx="119.5" cy="86.5" r="1.6" fill="#FFFFFF" />

    {/* Rosy cheeks */}
    <ellipse cx="68" cy="96" rx="7" ry="4" fill="#FDA4AF" fillOpacity="0.72" />
    <ellipse cx="132" cy="96" rx="7" ry="4" fill="#FDA4AF" fillOpacity="0.72" />

    {/* Warm smile */}
    <path d="M88 97C92 106 108 106 112 97" stroke="#1F2933" strokeWidth="3.5" strokeLinecap="round" />

    {/* NU Academic Gown (ครุยผ้าโปร่งสีขาว ม.นเรศวร) */}
    <path
      d="M52 114C40 120 34 140 38 164C44 170 60 173 100 173C140 173 156 170 162 164C166 140 160 120 148 114Z"
      fill="#FFFFFF"
      fillOpacity="0.96"
      stroke="#0B5D7A"
      strokeWidth="3"
      strokeLinejoin="round"
    />

    {/* Left & right sheer robe sleeve cuffs with NU trim (black + gold + orange + grey) */}
    <path d="M38 148L54 144L56 156L38 160Z" fill="#1F2933" />
    <path d="M38 152L54.8 148.5" stroke="#D4AF37" strokeWidth="2.2" />
    <path d="M38 155.5L55.2 152" stroke="#E87524" strokeWidth="2" />

    <path d="M162 148L146 144L144 156L162 160Z" fill="#1F2933" />
    <path d="M162 152L145.2 148.5" stroke="#D4AF37" strokeWidth="2.2" />
    <path d="M162 155.5L144.8 152" stroke="#E87524" strokeWidth="2" />

    {/* Front NU Samrot Sash Bands (แถบสำรด: ดำ-ทอง-เทา-แสด-ทอง) */}
    {/* Left sash */}
    <path d="M74 114L68 172H83L86 114Z" fill="#1F2933" />
    <line x1="76.5" y1="115" x2="71.5" y2="171" stroke="#D4AF37" strokeWidth="2.2" />
    <line x1="79.5" y1="115" x2="75" y2="171" stroke="#E87524" strokeWidth="2.2" />
    <line x1="82.5" y1="115" x2="78.5" y2="171" stroke="#9CA3AF" strokeWidth="1.8" />
    <line x1="84.8" y1="115" x2="81.2" y2="171" stroke="#D4AF37" strokeWidth="1.6" />

    {/* Right sash */}
    <path d="M126 114L132 172H117L114 114Z" fill="#1F2933" />
    <line x1="123.5" y1="115" x2="128.5" y2="171" stroke="#D4AF37" strokeWidth="2.2" />
    <line x1="120.5" y1="115" x2="125" y2="171" stroke="#E87524" strokeWidth="2.2" />
    <line x1="117.5" y1="115" x2="121.5" y2="171" stroke="#9CA3AF" strokeWidth="1.8" />
    <line x1="115.2" y1="115" x2="118.8" y2="171" stroke="#D4AF37" strokeWidth="1.6" />

    {/* Inner white shirt collar */}
    <path d="M88 114L100 128L112 114Z" fill="#EEF7FA" stroke="#0B5D7A" strokeWidth="1.8" strokeLinejoin="round" />

    {/* Faculty of Social Sciences sky-blue chest pin (เข็มวิทยฐานะสีฟ้า-ทอง อกซ้าย) */}
    <circle cx="110" cy="137" r="5.5" fill="#1683B8" stroke="#D4AF37" strokeWidth="2" />
    <circle cx="110" cy="137" r="2" fill="#FFFFFF" />

    {/* Little heart floating beside */}
    <path
      d="M158 76C158 72.5 161 70 164 70C166 70 167.5 71.2 168.5 72.8C169.5 71.2 171 70 173 70C176 70 179 72.5 179 76C179 81 168.5 87 168.5 87C168.5 87 158 81 158 76Z"
      fill="#F43F5E"
    />
  </svg>
);

/**
 * 100% code-built Tax Deduction Infographic Poster Modal.
 */
export const TaxDeductionPosterModal: React.FC<{ onClose: () => void }> = ({ onClose }) => (
  <div className="fixed inset-0 z-50 flex items-center justify-center overflow-y-auto bg-black/55 p-4 backdrop-blur-sm">
    <div
      role="dialog"
      aria-modal="true"
      aria-labelledby="tax-poster-title"
      className="relative my-6 w-full max-w-lg overflow-hidden rounded-[28px] bg-white shadow-2xl"
    >
      <button
        type="button"
        onClick={onClose}
        aria-label="ปิดโปสเตอร์"
        className="absolute right-4 top-4 z-10 rounded-full bg-white/20 p-2 text-white backdrop-blur-xs transition hover:bg-white/30"
      >
        <X className="h-5 w-5" />
      </button>

      {/* Poster top graphic */}
      <div className="relative overflow-hidden bg-gradient-to-br from-[#0B5D7A] via-[#126F9C] to-[#1683B8] px-6 py-7 text-white">
        <svg aria-hidden="true" className="pointer-events-none absolute inset-0 h-full w-full opacity-15" viewBox="0 0 400 200">
          <circle cx="360" cy="30" r="90" fill="#5CC2F2" />
          <circle cx="40" cy="180" r="70" fill="#BAE6FD" />
        </svg>
        <div className="relative flex items-center justify-between gap-4">
          <div>
            <span className="inline-flex items-center gap-1.5 rounded-full bg-white/15 px-3 py-1 text-xs font-semibold text-[#BAE6FD]">
              <Sparkles className="h-3.5 w-3.5" />
              <span>คณะสังคมศาสตร์ มหาวิทยาลัยนเรศวร</span>
            </span>
            <h2 id="tax-poster-title" className="mt-3 font-['Prompt',sans-serif] text-2xl font-bold leading-snug">
              ร่วมบริจาคทุนการศึกษา
              <span className="mt-1 block text-[#BAE6FD]">ลดหย่อนภาษีได้ 2 เท่า</span>
            </h2>
          </div>
          <div className="flex h-20 w-20 shrink-0 flex-col items-center justify-center rounded-2xl border-2 border-white/30 bg-white/15 text-center backdrop-blur-xs">
            <span className="font-['Prompt',sans-serif] text-3xl font-extrabold leading-none">2x</span>
            <span className="mt-1 text-[10px] font-semibold text-[#E0F2FE]">ลดหย่อนภาษี</span>
          </div>
        </div>
      </div>

      {/* Poster body */}
      <div className="space-y-4 p-6">
        <div className="rounded-2xl border border-[#1683B8]/20 bg-[#EEF7FA] p-4">
          <p className="font-['Prompt',sans-serif] text-sm font-bold text-[#0B5D7A]">
            ขั้นตอนการรับใบเสร็จเพื่อใช้สิทธิ์ลดหย่อนภาษี
          </p>
          <ul className="mt-3 space-y-2.5 text-xs leading-relaxed text-[#374151]">
            {[
              'โอนเงินเข้าบัญชีธนาคารของกองทุนทุนการศึกษา คณะสังคมศาสตร์',
              'เลือก "ต้องการลดหย่อนภาษี" ในขั้นตอนที่ 2 พร้อมกรอกเลขประจำตัวผู้เสียภาษี 13 หลัก และที่อยู่จัดส่ง',
              'คณะสังคมศาสตร์ มหาวิทยาลัยนเรศวร ออกใบเสร็จรับเงินและจัดส่งให้ตามที่อยู่ที่ท่านแจ้งไว้',
            ].map((text, idx) => (
              <li key={idx} className="flex items-start gap-2.5">
                <CheckCircle2 className="mt-0.5 h-4 w-4 shrink-0 text-[#1683B8]" />
                <span>{text}</span>
              </li>
            ))}
          </ul>
        </div>

        <div className="rounded-2xl border border-[#E5E7EB] bg-[#F5F7F9] p-4 text-xs leading-relaxed text-[#4B5563]">
          <p className="font-semibold text-[#1F2933]">กรณีไม่ประสงค์ใช้สิทธิ์ลดหย่อนภาษี</p>
          <p className="mt-1">
            ไม่ต้องกรอกเลขประจำตัวผู้เสียภาษี — คณะสังคมศาสตร์ มหาวิทยาลัยนเรศวร ออกใบเสร็จรับเงินและจัดส่งทางไปรษณีย์ให้ตามปกติ
          </p>
        </div>

        <button
          type="button"
          onClick={onClose}
          className="w-full rounded-2xl bg-[#1683B8] py-3 font-['Prompt',sans-serif] text-sm font-semibold text-white transition hover:bg-[#0B5D7A]"
        >
          เข้าใจแล้ว กลับไปกรอกข้อมูล
        </button>
      </div>
    </div>
  </div>
);

/**
 * 100% code-built full-width bottom campaign poster (SUT-style composition
 * adapted to NU SocSci sky-blue palette, zero image files).
 */
export const CampaignBottomPoster: React.FC<{ onOpenTaxPoster: () => void }> = ({ onOpenTaxPoster }) => (
  <section className="relative mt-10 overflow-hidden rounded-[28px] border border-[#1683B8]/25 bg-gradient-to-br from-[#0B5D7A] via-[#126F9C] to-[#1683B8] p-6 text-white shadow-md sm:p-9">
    {/* Pure SVG geometric background */}
    <svg
      aria-hidden="true"
      className="pointer-events-none absolute inset-0 h-full w-full opacity-15"
      viewBox="0 0 800 300"
      fill="none"
    >
      <circle cx="700" cy="40" r="140" stroke="#FFFFFF" strokeWidth="1.5" />
      <circle cx="700" cy="40" r="95" stroke="#BAE6FD" strokeWidth="1.5" strokeDasharray="6 6" />
      <circle cx="110" cy="270" r="110" fill="#5CC2F2" fillOpacity="0.35" />
      <path d="M0 240 Q 220 190 420 250 T 800 220" stroke="#FFFFFF" strokeWidth="1.5" strokeOpacity="0.4" />
    </svg>

    <div className="relative flex flex-col items-center justify-between gap-6 lg:flex-row">
      <div className="max-w-2xl text-center lg:text-left">
        <div className="flex flex-wrap items-center justify-center gap-2 lg:justify-start">
          <span className="inline-flex items-center gap-1.5 rounded-full bg-white/15 px-3 py-1 text-xs font-semibold text-[#E0F2FE]">
            <Heart className="h-3.5 w-3.5 text-[#FDA4AF]" />
            <span>ร่วมสร้างโอกาสทางการศึกษา</span>
          </span>
          <span className="inline-flex items-center gap-1 rounded-full bg-white px-3 py-1 text-xs font-bold text-[#0B5D7A]">
            ลดหย่อนภาษีได้ 2 เท่า
          </span>
        </div>

        <h2 className="mt-3 font-['Prompt',sans-serif] text-2xl font-bold leading-snug sm:text-3xl">
          ทุกน้ำใจของท่าน คืออนาคตของนิสิตคณะสังคมศาสตร์
        </h2>
        <p className="mt-2.5 text-sm leading-relaxed text-white/90">
          เงินบริจาคทุกบาทถูกจัดสรรผ่านคณะกรรมการพิจารณาทุนการศึกษาอย่างโปร่งใส
          เพื่อช่วยเหลือนิสิตที่มีความตั้งใจเรียนแต่ขาดแคลนทุนทรัพย์ ให้สำเร็จการศึกษาได้อย่างภาคภูมิใจ
        </p>

        <div className="mt-6 flex flex-wrap items-center justify-center gap-3 lg:justify-start">
          <a
            href="#top"
            className="inline-flex items-center justify-center gap-2 rounded-full bg-white px-5 py-3 font-['Prompt',sans-serif] text-sm font-bold text-[#0B5D7A] shadow-sm transition hover:bg-[#EEF7FA]"
          >
            <ArrowUp className="h-4 w-4" />
            <span>ร่วมบริจาคทุนการศึกษา</span>
          </a>
          <a
            href="../#announcements-awarded"
            className="inline-flex items-center justify-center gap-2 rounded-full border border-white/35 bg-white/12 px-5 py-3 font-['Prompt',sans-serif] text-sm font-semibold text-white backdrop-blur-xs transition hover:bg-white/20"
          >
            <Award className="h-4 w-4 text-[#BAE6FD]" />
            <span>ดูประกาศรายชื่อผู้ได้รับทุน</span>
          </a>
          <button
            type="button"
            onClick={onOpenTaxPoster}
            className="inline-flex items-center justify-center gap-1.5 rounded-full border border-white/25 px-4 py-3 text-xs font-semibold text-[#E0F2FE] transition hover:bg-white/15"
          >
            <FileText className="h-4 w-4" />
            <span>ดูโปสเตอร์สิทธิ์ลดหย่อนภาษี</span>
          </button>
        </div>
      </div>

      {/* Smiling Box Mascot on right */}
      <div className="shrink-0">
        <div className="rounded-3xl border border-white/20 bg-white/10 p-3 backdrop-blur-xs">
          <SmilingBoxMascot className="h-36 w-36 sm:h-44 sm:w-44" />
        </div>
      </div>
    </div>
  </section>
);
