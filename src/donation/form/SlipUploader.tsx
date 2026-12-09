import React, { useEffect, useState } from 'react';

type Props = {
  file: File | null;
  onChange: (file: File | null) => void;
  error?: string;
  disabled?: boolean;
};

const ACCEPTED = ['image/jpeg', 'image/png'];

export const SlipUploader: React.FC<Props> = ({ file, onChange, error, disabled }) => {
  const [preview, setPreview] = useState<string | null>(null);
  const [localError, setLocalError] = useState<string | null>(null);

  useEffect(() => {
    if (!file) {
      setPreview(null);
      return undefined;
    }
    const url = URL.createObjectURL(file);
    setPreview(url);
    return () => URL.revokeObjectURL(url);
  }, [file]);

  const handle = (event: React.ChangeEvent<HTMLInputElement>) => {
    const picked = event.target.files?.[0] || null;
    setLocalError(null);
    if (!picked) {
      onChange(null);
      return;
    }
    // The server checks the actual bytes; this only spares the donor an upload
    // that was never going to be accepted.
    if (!ACCEPTED.includes(picked.type)) {
      setLocalError('รับเฉพาะไฟล์รูปภาพ JPG หรือ PNG');
      onChange(null);
      return;
    }
    onChange(picked);
  };

  return (
    <div>
      <label htmlFor="slip" className="block text-sm font-medium text-[#1C1C1E]">
        สลิปการโอนเงิน <span className="text-[#FF3B30]">*</span>
      </label>
      <p className="mt-1 text-xs text-[#6C6C70]">
        ถ่ายภาพหรือบันทึกหน้าจอสลิปให้เห็นยอดเงิน วันเวลา และเลขที่รายการ ระบบจะย่อขนาดให้อัตโนมัติ
      </p>
      <input
        id="slip"
        type="file"
        accept="image/jpeg,image/png"
        disabled={disabled}
        onChange={handle}
        className="mt-2 block w-full rounded-lg border border-[#C7C7CC] bg-white px-3 py-2 text-sm file:mr-3 file:rounded-md file:border-0 file:bg-[#F2F2F7] file:px-3 file:py-1.5 file:text-sm disabled:opacity-60"
      />
      {preview && (
        <img
          src={preview}
          alt="ตัวอย่างสลิปที่เลือก"
          className="mt-3 max-h-64 rounded-lg border border-[#E5E5EA] object-contain"
        />
      )}
      {(localError || error) && (
        <p className="mt-2 text-sm text-[#FF3B30]">{localError || error}</p>
      )}
    </div>
  );
};
