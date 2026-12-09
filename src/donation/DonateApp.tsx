import React from 'react';

// Placeholder shell. The donor form lands in Task 14, the admin routes in Task 16.
// This entry deliberately reads no student data: it must never subscribe to
// `public_applications` (see spec section 7.9).
export const DonateApp: React.FC = () => {
  return (
    <main className="mx-auto max-w-3xl px-4 py-16">
      <h1 className="text-2xl font-semibold">ร่วมบริจาคเพื่อทุนการศึกษา</h1>
      <p className="mt-3 text-[#3C3C43]">ระบบรับบริจาคกำลังอยู่ระหว่างการพัฒนา</p>
    </main>
  );
};
