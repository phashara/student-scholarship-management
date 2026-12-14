import React from 'react';
import { Award, ArrowUp, CheckCircle2, FileText, Heart, Sparkles, X } from 'lucide-react';

/**
 * 100% code-rendered SVG mascot: a friendly smiling scholarship gift box
 * wearing a graduation cap, styled in NU SocSci sky-blue tones.
 */
export const SmilingBoxMascot: React.FC<{ className?: string }> = ({ className = 'h-40 w-40' }) => (
  <svg
    viewBox="0 0 200 200"
    fill="none"
    xmlns="http://www.w3.org/2000/svg"
    className={className}
    role="img"
    aria-label="มาสคอตกล่องทุนการศึกษาคณะสังคมศาสตร์"
  >
    {/* Soft glow & shadow */}
    <ellipse cx="100" cy="176" rx="52" ry="10" fill="#06394D" fillOpacity="0.22" />

    {/* Floating sparkles */}
    <path d="M30 62L33 70L41 73L33 76L30 84L27 76L19 73L27 70L30 62Z" fill="#BAE6FD" />
    <path d="M168 48L170.5 54.5L177 57L170.5 59.5L168 66L165.5 59.5L159 57L165.5 54.5L168 48Z" fill="#FFFFFF" />
    <circle cx="164" cy="112" r="4" fill="#7DD3FC" />
    <circle cx="36" cy="128" r="3.5" fill="#E0F2FE" />

    {/* Graduation cap tilted slightly on top */}
    <g transform="rotate(-6 100 56)">
      <polygon points="100,26 148,44 100,62 52,44" fill="#1F2933" stroke="#0B5D7A" strokeWidth="2.5" strokeLinejoin="round" />
      <path d="M74 52V66C74 71 86 75 100 75C114 75 126 71 126 66V52" fill="#2D3B48" />
      {/* Tassel */}
      <path d="M100 44L138 52V74" stroke="#7DD3FC" strokeWidth="3" strokeLinecap="round" strokeLinejoin="round" />
      <circle cx="138" cy="77" r="4.5" fill="#BAE6FD" />
      <circle cx="100" cy="44" r="3.5" fill="#5CC2F2" />
    </g>

    {/* Cute box lid */}
    <rect x="44" y="72" width="112" height="22" rx="9" fill="#FFFFFF" stroke="#0B5D7A" strokeWidth="3" />
    {/* Ribbon across lid */}
    <rect x="91" y="72" width="18" height="22" fill="#5CC2F2" />

    {/* Main box body */}
    <rect x="50" y="92" width="100" height="74" rx="16" fill="#EEF7FA" stroke="#0B5D7A" strokeWidth="3" />
    {/* Vertical ribbon stripe */}
    <rect x="91" y="92" width="18" height="74" fill="#BAE6FD" fillOpacity="0.65" />

    {/* Cute arms */}
    <path d="M50 122C38 122 33 114 36 106" stroke="#0B5D7A" strokeWidth="4" strokeLinecap="round" />
    <path d="M150 122C162 122 167 114 164 106" stroke="#0B5D7A" strokeWidth="4" strokeLinecap="round" />

    {/* Happy smiling face */}
    <circle cx="78" cy="122" r="5" fill="#1F2933" />
    <circle cx="76.5" cy="120.5" r="1.6" fill="#FFFFFF" />
    <circle cx="122" cy="122" r="5" fill="#1F2933" />
    <circle cx="120.5" cy="120.5" r="1.6" fill="#FFFFFF" />

    {/* Rosy cheeks */}
    <ellipse cx="67" cy="130" rx="7" ry="4" fill="#FDA4AF" fillOpacity="0.7" />
    <ellipse cx="133" cy="130" rx="7" ry="4" fill="#FDA4AF" fillOpacity="0.7" />

    {/* Big warm smile */}
    <path d="M88 131C92 140 108 140 112 131" stroke="#1F2933" strokeWidth="3.5" strokeLinecap="round" />

    {/* Little heart badge */}
    <path
      d="M156 84C156 80.5 159 78 162 78C164 78 165.5 79.2 166.5 80.8C167.5 79.2 169 78 171 78C174 78 177 80.5 177 84C177 89 166.5 95 166.5 95C166.5 95 156 89 156 84Z"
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
