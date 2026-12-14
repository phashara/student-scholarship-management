import React from 'react';
import { Award, ArrowUp, CheckCircle2, Eye, FileText, Heart, Sparkles, X } from 'lucide-react';
import type { DonationVisitorStats } from './types';

/**
 * 100% code-rendered SVG mascot: a friendly smiling scholarship box dressed in
 * the authentic Naresuan University Thai academic gown (ครุยวิทยฐานะ ม.นเรศวร):
 * white sheer robe with symmetrical trim bands (Gold -> Grey -> NU Orange ->
 * thick Black center -> NU Orange -> Grey -> Gold) on the front sashes,
 * upper sleeves, cuffs, and bottom hem, plus twin silver NU chest pins.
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
    <ellipse cx="100" cy="184" rx="56" ry="8" fill="#06394D" fillOpacity="0.22" className="mascot-shadow" />

    {/* Sparkles */}
    <path d="M24 48L27 56L35 59L27 62L24 70L21 62L13 59L21 56L24 48Z" fill="#BAE6FD" className="mascot-sparkle-1" />
    <path d="M174 38L176.5 44.5L183 47L176.5 49.5L174 56L171.5 49.5L165 47L171.5 44.5L174 38Z" fill="#FFFFFF" className="mascot-sparkle-2" />
    <circle cx="170" cy="110" r="3.5" fill="#7DD3FC" className="mascot-sparkle-1" />
    <circle cx="30" cy="126" r="3" fill="#E0F2FE" className="mascot-sparkle-2" />

    <g className="mascot-body">
    {/* Animated tilting head + lid + expressive face */}
    <g className="mascot-head">
      {/* Cute box lid with sky-blue Faculty of Social Sciences bow (no cap) */}
      <rect x="48" y="38" width="104" height="20" rx="8" fill="#FFFFFF" stroke="#0B5D7A" strokeWidth="2.8" />
      <path d="M100 38C91 25 76 27 80 38H100Z" fill="#5CC2F2" stroke="#0B5D7A" strokeWidth="2.4" strokeLinejoin="round" />
      <path d="M100 38C109 25 124 27 120 38H100Z" fill="#5CC2F2" stroke="#0B5D7A" strokeWidth="2.4" strokeLinejoin="round" />
      <circle cx="100" cy="37" r="4.5" fill="#1683B8" stroke="#0B5D7A" strokeWidth="2" />
      <rect x="92" y="38" width="16" height="20" fill="#5CC2F2" />

      {/* Smiling box head */}
      <rect x="54" y="56" width="92" height="54" rx="14" fill="#EEF7FA" stroke="#0B5D7A" strokeWidth="2.8" />

      {/* Happy eyes (with gentle blink) */}
      <g className="mascot-eyes">
        <circle cx="80" cy="80" r="4.8" fill="#1F2933" />
        <circle cx="78.5" cy="78.5" r="1.5" fill="#FFFFFF" />
        <circle cx="120" cy="80" r="4.8" fill="#1F2933" />
        <circle cx="118.5" cy="78.5" r="1.5" fill="#FFFFFF" />
      </g>

      {/* Rosy cheeks */}
      <ellipse cx="69" cy="88" rx="6.5" ry="3.8" fill="#FDA4AF" fillOpacity="0.72" />
      <ellipse cx="131" cy="88" rx="6.5" ry="3.8" fill="#FDA4AF" fillOpacity="0.72" />

      {/* Warm smile */}
      <path d="M89 89C93 97 107 97 111 89" stroke="#1F2933" strokeWidth="3.3" strokeLinecap="round" className="mascot-smile" />
    </g>

    {/* NU Academic Gown — White sheer robe body & sleeves */}
    <path
      d="M54 106C40 112 31 132 34 162L55 160L57 176H143L145 160L166 162C169 132 160 112 146 106Z"
      fill="#FFFFFF"
      fillOpacity="0.97"
      stroke="#0B5D7A"
      strokeWidth="2.8"
      strokeLinejoin="round"
    />

    {/* Inner white uniform shirt + buttons */}
    <rect x="86" y="108" width="28" height="64" fill="#F8FAFC" />
    <path d="M88 108L100 118L112 108Z" fill="#E2E8F0" stroke="#94A3B8" strokeWidth="1.2" strokeLinejoin="round" />
    <circle cx="100" cy="128" r="1.8" fill="#94A3B8" />
    <circle cx="100" cy="140" r="1.8" fill="#94A3B8" />
    <circle cx="100" cy="152" r="1.8" fill="#94A3B8" />

    {/* Upper-arm bands (Gold -> Grey -> Orange -> Black -> Orange -> Grey -> Gold) */}
    {/* Left upper sleeve */}
    <g transform="rotate(-14 45 130)">
      <rect x="33" y="122" width="24" height="14" rx="1.5" fill="#E5C130" />
      <rect x="33" y="123.6" width="24" height="10.8" fill="#9EA4AA" />
      <rect x="33" y="125.2" width="24" height="7.6" fill="#F26522" />
      <rect x="33" y="127" width="24" height="4" fill="#18181B" />
    </g>
    {/* Right upper sleeve */}
    <g transform="rotate(14 155 130)">
      <rect x="143" y="122" width="24" height="14" rx="1.5" fill="#E5C130" />
      <rect x="143" y="123.6" width="24" height="10.8" fill="#9EA4AA" />
      <rect x="143" y="125.2" width="24" height="7.6" fill="#F26522" />
      <rect x="143" y="127" width="24" height="4" fill="#18181B" />
    </g>

    {/* Sleeve cuffs (Gold -> Grey -> Orange -> Black -> Orange -> Grey -> Gold) */}
    <g transform="rotate(-5 44 156)">
      <rect x="34" y="150" width="21" height="11" rx="1" fill="#E5C130" />
      <rect x="34" y="151.3" width="21" height="8.4" fill="#9EA4AA" />
      <rect x="34" y="152.6" width="21" height="5.8" fill="#F26522" />
      <rect x="34" y="154.1" width="21" height="2.8" fill="#18181B" />
    </g>
    <g transform="rotate(5 156 156)">
      <rect x="145" y="150" width="21" height="11" rx="1" fill="#E5C130" />
      <rect x="145" y="151.3" width="21" height="8.4" fill="#9EA4AA" />
      <rect x="145" y="152.6" width="21" height="5.8" fill="#F26522" />
      <rect x="145" y="154.1" width="21" height="2.8" fill="#18181B" />
    </g>

    {/* Bottom hem trim (left & right panels matching photo) */}
    <rect x="57" y="165" width="32" height="11" fill="#E5C130" />
    <rect x="57" y="166.3" width="32" height="8.4" fill="#9EA4AA" />
    <rect x="57" y="167.6" width="32" height="5.8" fill="#F26522" />
    <rect x="57" y="169.1" width="32" height="2.8" fill="#18181B" />

    <rect x="111" y="165" width="32" height="11" fill="#E5C130" />
    <rect x="111" y="166.3" width="32" height="8.4" fill="#9EA4AA" />
    <rect x="111" y="167.6" width="32" height="5.8" fill="#F26522" />
    <rect x="111" y="169.1" width="32" height="2.8" fill="#18181B" />

    {/* Front Vertical Sashes — Gold -> Grey -> NU Orange -> Thick Black Center -> NU Orange -> Grey -> Gold */}
    {/* Left sash */}
    <rect x="69" y="106" width="20" height="70" fill="#E5C130" />
    <rect x="71" y="106" width="16" height="70" fill="#9EA4AA" />
    <rect x="73" y="106" width="12" height="70" fill="#F26522" />
    <rect x="76" y="106" width="6" height="70" fill="#18181B" />

    {/* Right sash */}
    <rect x="111" y="106" width="20" height="70" fill="#E5C130" />
    <rect x="113" y="106" width="16" height="70" fill="#9EA4AA" />
    <rect x="115" y="106" width="12" height="70" fill="#F26522" />
    <rect x="118" y="106" width="6" height="70" fill="#18181B" />

    {/* Twin silver NU chest pins on both sashes (matching photo) */}
    <circle cx="79" cy="126" r="4.2" fill="#E5E7EB" stroke="#6B7280" strokeWidth="1.2" />
    <circle cx="79" cy="126" r="1.8" fill="#FFFFFF" />
    <circle cx="121" cy="126" r="4.2" fill="#E5E7EB" stroke="#6B7280" strokeWidth="1.2" />
    <circle cx="121" cy="126" r="1.8" fill="#FFFFFF" />
    </g>

    {/* Little heart floating beside */}
    <path
      d="M158 70C158 66.5 161 64 164 64C166 64 167.5 65.2 168.5 66.8C169.5 65.2 171 64 173 64C176 64 179 66.5 179 70C179 75 168.5 81 168.5 81C168.5 81 158 75 158 70Z"
      fill="#F43F5E"
      className="mascot-heart"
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

/**
 * Compact institutional visitor counter bar (today / this month / all-time)
 * displayed at the bottom of the donation portal above the footer.
 */
export const VisitorStatsBar: React.FC<{ stats: DonationVisitorStats | null }> = ({ stats }) => {
  const fmt = (n: number | undefined) => (typeof n === 'number' ? n.toLocaleString('th-TH') : '—');
  return (
    <section
      aria-label="สถิติผู้เข้าชมหน้าบริจาค"
      className="mt-6 rounded-2xl border border-[#DCEBF4] bg-white px-5 py-4 shadow-xs"
    >
      <div className="flex flex-col items-center justify-between gap-4 sm:flex-row">
        <div className="flex items-center gap-2.5 text-[#0B5D7A]">
          <div className="flex h-9 w-9 items-center justify-center rounded-xl bg-[#EEF7FA] text-[#1683B8]">
            <Eye className="h-4 w-4" />
          </div>
          <div>
            <p className="font-['Prompt',sans-serif] text-sm font-bold text-[#1F2933]">ผู้เข้าชม</p>
            <p className="text-[11px] text-[#6B7280]">สถิติการเข้าชมหน้าบริจาคทุนการศึกษา</p>
          </div>
        </div>

        <div className="grid w-full grid-cols-3 divide-x divide-[#E5E7EB] sm:w-auto sm:min-w-[340px]">
          <div className="px-4 text-center">
            <p className="text-[11px] font-medium text-[#6B7280]">วันนี้</p>
            <p className="mt-0.5 font-['Prompt',sans-serif] text-lg font-bold tabular-nums text-[#0B5D7A]">
              {fmt(stats?.today)}
            </p>
          </div>
          <div className="px-4 text-center">
            <p className="text-[11px] font-medium text-[#6B7280]">เดือนนี้</p>
            <p className="mt-0.5 font-['Prompt',sans-serif] text-lg font-bold tabular-nums text-[#1683B8]">
              {fmt(stats?.month)}
            </p>
          </div>
          <div className="px-4 text-center">
            <p className="text-[11px] font-medium text-[#6B7280]">ทั้งหมด</p>
            <p className="mt-0.5 font-['Prompt',sans-serif] text-lg font-bold tabular-nums text-[#1F2933]">
              {fmt(stats?.total)}
            </p>
          </div>
        </div>
      </div>
    </section>
  );
};
