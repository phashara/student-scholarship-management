import React, { useEffect, useState } from 'react';
import { ImagePlus, Trash2, UploadCloud } from 'lucide-react';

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
      <p className="mt-0.5 text-xs text-[#6C6C70]">
        ถ่ายภาพหรือบันทึกหน้าจอสลิปให้เห็นยอดเงิน วันเวลา และเลขที่รายการ ระบบจะย่อขนาดให้อัตโนมัติ
      </p>

      <div className="mt-2">
        <label
          htmlFor="slip"
          className={`flex cursor-pointer flex-col items-center justify-center rounded-2xl border-2 border-dashed px-4 py-6 text-center transition ${
            disabled
              ? 'cursor-not-allowed border-[#E5E5EA] bg-[#F2F2F7] opacity-60'
              : file
                ? 'border-[#34C759]/50 bg-[#F2FFF5]/60 hover:bg-[#F2FFF5]'
                : 'border-[#C7C7CC] bg-[#FAFAFA] hover:border-[#007AFF] hover:bg-[#F0F7FF]/50'
          }`}
        >
          {file ? (
            <ImagePlus className="h-7 w-7 text-[#248A3D]" />
          ) : (
            <UploadCloud className="h-7 w-7 text-[#007AFF]" />
          )}
          <span className="mt-2 text-sm font-semibold text-[#1C1C1E]">
            {file ? 'เปลี่ยนภาพสลิปการโอนเงิน' : 'คลิกเพื่อเลือกภาพสลิปการโอนเงิน'}
          </span>
          <span className="mt-0.5 text-xs text-[#6C6C70]">
            รองรับไฟล์ JPG หรือ PNG
          </span>
          <input
            id="slip"
            type="file"
            accept="image/jpeg,image/png"
            disabled={disabled}
            onChange={handle}
            className="sr-only"
          />
        </label>
      </div>

      {preview && file && (
        <div className="mt-3 flex flex-col gap-3 rounded-2xl border border-[#E5E5EA] bg-[#FAFAFA] p-3 sm:flex-row sm:items-center">
          <img
            src={preview}
            alt="ตัวอย่างสลิปที่เลือก"
            className="h-44 w-full rounded-xl border border-[#E5E5EA] bg-white object-contain sm:h-32 sm:w-32 sm:shrink-0"
          />
          <div className="min-w-0 flex-1">
            <p className="truncate text-sm font-medium text-[#1C1C1E]">{file.name}</p>
            <p className="mt-0.5 text-xs text-[#6C6C70] tabular-nums">
              {(file.size / 1024).toFixed(1)} KB · {file.type}
            </p>
            {!disabled && (
              <button
                type="button"
                onClick={() => onChange(null)}
                className="mt-2 inline-flex items-center gap-1 rounded-lg border border-[#FF3B30]/30 bg-white px-2.5 py-1 text-xs font-medium text-[#FF3B30] transition hover:bg-[#FFF5F5]"
              >
                <Trash2 className="h-3.5 w-3.5" />
                <span>ลบภาพนี้</span>
              </button>
            )}
          </div>
        </div>
      )}

      {(localError || error) && (
        <p className="mt-2 text-xs font-medium text-[#FF3B30]">{localError || error}</p>
      )}
    </div>
  );
};
